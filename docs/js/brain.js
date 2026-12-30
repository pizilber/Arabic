// What the language model is asked to do: answer his questions, and double-check a recording.
import { think, transcribe } from './gemini.js';
import { askClaude, claudeOn, claudeOk, claudeFailed } from './claude.js';
import { weeks, bare } from './content.js';
import { currentWeek } from './srs.js';

// Claude when he has given a key for it, otherwise Gemini. When Claude cannot answer, Gemini does, so the session goes on
async function reason(opt) {
  if (claudeOn()) {
    try {
      const out = await askClaude(opt);
      claudeOk();
      return out;
    } catch (e) { if (opt.signal?.aborted) throw e; claudeFailed(e.kind); }
  }
  return think('explain', opt);
}

const LEARNER = `The learner is a native Hebrew speaker who is training his ear for spoken Palestinian Arabic (urban, Jerusalem area). He knows about 1000 words on their own but struggles to catch them inside a sentence. Address him in the masculine singular. He listens hands-free, often with housework or traffic around him, so expect running water, noise, pauses and half sentences in his recordings.`;

const SPOKEN = `Everything you write in Hebrew is read aloud to him. Use short natural spoken Hebrew, without parentheses, quotation marks, slashes, lists or emojis, and never write Arabic in Hebrew letters.`;

const list = (f) => (f ?? []).map((x) => `${x.ar} = ${x.he}`).join('; ');

// Names and grammar are hard to catch
const HINTS = ['מה ההבדל', 'איך אומרים', 'מה הפירוש', 'סיומת', 'שורש', 'פועל', 'זכר', 'נקבה', 'ספרותית', 'מדוברת', 'ראמי', 'מוניר', "ח'אלד", 'עמאן', 'שכם'];
const plain = (s) => s.replace(/[^\u05D0-\u05EA\u0621-\u064Aa-zA-Z0-9]+/g, ' ').trim();

// What he asked, written down by two different listeners at the same time. Never waits long for the slower one.
// Returns one or two different transcripts
export function hear(wav, signal) {
  return new Promise((ok, no) => {
    const got = [null, null];
    let left = 2, timer = 0, error = null;
    const finish = () => {
      clearTimeout(timer);
      const [a, b] = got;
      if (a === null && b === null) return no(error);
      ok([a, b].filter((t, i, all) => t && all.findIndex((x) => x && plain(x) === plain(t)) === i));
    };
    ['hear', 'hear2'].forEach((role, i) => transcribe(role, wav, { hints: HINTS, signal }).then((t) => {
      got[i] = t;
      if (--left === 0) finish();
      else timer = setTimeout(finish, 2500);
    }, (e) => { error = i === 0 || !error ? e : error; if (--left === 0 || signal?.aborted) finish(); }));
  });
}

const PARTS = {
  type: 'object',
  properties: {
    heard: { type: 'string', description: 'His question in Hebrew, cleaned up' },
    parts: {
      type: 'array', minItems: 1, maxItems: 5,
      items: { type: 'object', properties: { lang: { type: 'string', enum: ['he', 'ar'] }, text: { type: 'string' } }, required: ['lang', 'text'] },
    },
  },
  required: ['heard', 'parts'],
};

const EXPLAIN = `You are a patient teacher of spoken Palestinian Arabic. ${LEARNER}
Answer his question in Hebrew, in at most 45 words. Say the answer first.
Return "parts" in the order they should be heard. A part with lang "he" is spoken by a Hebrew voice. A part with lang "ar" is spoken by a Palestinian voice: put there only a word or a short sentence worth hearing, in Palestinian dialect and Arabic script, without vowel marks, six words at most, no more than two such parts.
Prefer words he already knows. Describe Palestinian usage, not Standard Arabic. If you are not sure, say so instead of guessing.
His question was written down by speech recognition: Arabic words may appear in Hebrew letters or slightly wrong. Work out from the item which word he means. A slash separates two versions of the same question.
${SPOKEN}`;

// A real question, to see that a new key works. Returns how long the answer took
export async function tryClaude(key) {
  const t0 = Date.now();
  await askClaude({ key, system: EXPLAIN, schema: PARTS, prompt: 'His question: מה ההבדל בין بعد ל-بعدين?' });
  claudeOk();
  return Date.now() - t0;
}

export function explain({ text, item, signal }) {
  const now = item?.day?.week ?? currentWeek();
  const known = weeks.filter((w) => w.week <= now.week).flatMap((w) => Object.entries(w.gloss)).map(([a, h]) => `${a}=${h.split('.')[0]}`).join(', ');
  const about = item ? `He is asking while working on this ${{ w: 'form', v: 'word' }[item.kind] ?? 'sentence'}: ${item.ar ?? item.s.map((x) => x.ar).join(' ')}\nMeaning: ${item.he ?? item.s.map((x) => x.he).join(' ')}\nCourse notes: ${item.n ?? ''} ${list(item.f)}\n` : '';
  return reason({
    system: EXPLAIN, schema: PARTS, signal, timeout: 40000, level: 'low',
    prompt: `This week he is learning ${now.focus ?? 'attached endings'}.\nWords he knows: ${known}\n${about}His question: ${text}`,
  });
}

const CHECK = {
  type: 'array',
  items: { type: 'object', properties: { i: { type: 'integer' }, heard: { type: 'string' }, same: { type: 'boolean' } }, required: ['i', 'heard', 'same'] },
};

// Returns the clips whose words differ from the text they should say
export async function checkClips(list) {
  const out = await think('check', {
    system: `You proofread recordings of spoken Palestinian Arabic. For each recording write in Arabic script what is actually said ("heard"), then compare it with the expected text, word by word. "same" is false only if a word is missing, added, cut off or replaced by a different word, or if a verb begins differently, such as تتوفر instead of بتتوفر or بتعرف instead of بيعرف. In "heard" write the first sounds of every verb exactly as they are said, even when they do not match the expected text. Differences in accent, vowels, spelling, or how ق, ة and ث are pronounced do not matter.`,
    prompt: `Expected texts:\n${list.map((c, i) => `${i}: ${c.text}`).join('\n')}\nThe recordings follow in the same order.`,
    wavs: list.map((c, i) => ({ label: `Recording ${i}:`, wav: c.wav })), schema: CHECK, timeout: 60000,
  });
  const plain = (s) => bare(s).replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u064A ]/g, ' ').split(/\s+/).filter(Boolean);
  // small differences are the transcriber's spelling, not the speaker's, except where they change who is meant
  return (Array.isArray(out) ? out : []).filter((r) => {
    if (!list[r?.i] || !r.heard) return false;
    const h = plain(r.heard), e = plain(list[r.i].text), a = h.join(''), b = e.join('');
    return (r.same === false && distance(a, b) > 0.2 * Math.max(a.length, b.length)) || (h.length === e.length && e.some((w, i) => otherStart(w, h[i])));
  });
}

// بتتوفر against تتوفر, بتعرف against بيعرف: the same verb, about someone else
export function otherStart(want, got) {
  [want, got] = [want, got].map((w) => w.replace(/^بن/, 'من')); // both are "we"
  const who = /[بتينما]/, short = Math.min(want.length, got.length);
  if (want === got || short < 4) return false; // in shorter words one letter makes another word
  if (want.length === got.length) {
    const at = [...want].findIndex((c, i) => c !== got[i]);
    return at < 2 && want.slice(at + 1) === got.slice(at + 1) && who.test(want[at]) && who.test(got[at]);
  }
  const [long, less] = want.length > got.length ? [want, got] : [got, want];
  return long.slice(1) === less && /[بت]/.test(long[0]) && /[بتين]/.test(less[0]);
}

const WHO = { I: 'אני', you: 'אתה או היא', he: 'הוא או הם', we: 'אנחנו' };
const WHO_SCHEMA = { type: 'array', items: { type: 'object', properties: { i: { type: 'integer' }, who: { type: 'string', enum: [...Object.keys(WHO), 'unsure'] } }, required: ['i', 'who'] } };

// Recordings of single verbs: is the first sound that of the right person? The listener is not told what to expect.
export async function checkWho(list) {
  const out = await think('check', {
    system: `You listen closely to spoken Palestinian Arabic. Each recording holds one present-tense verb, sometimes with a short word before or after it. Decide from the beginning of the verb alone who is doing it:
- I: ba-, as in bashrab, ba'ul
- you: bti- or bit-, as in btishrab, bit'ul. "She" sounds the same and is also "you"
- he: bi- or byi-, as in bishrab, bi'ul. "They" begins the same way and is also "he"
- we: mni-, min- or bni-, as in mnishrab, min'ul
- unsure: the beginning cannot be made out
The difference between ba- and bi- is one short vowel, so listen to it again before you answer. What the verb means does not matter.`,
    prompt: 'The recordings follow. Answer for each one.',
    wavs: list.map((c, i) => ({ label: `Recording ${i}:`, wav: c.wav })), schema: WHO_SCHEMA, timeout: 60000,
  });
  return (Array.isArray(out) ? out : []).filter((r) => list[r?.i] && WHO[r.who] && r.who !== list[r.i].who).map((r) => ({ i: r.i, heard: `נשמע כמו ${WHO[r.who]}` }));
}

export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}
