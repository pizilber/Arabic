// What the language model is asked to do: judge an answer, explain, double-check a recording.
import { think, transcribe } from './gemini.js';
import { askClaude, claudeOn, claudeOk, claudeFailed } from './claude.js';
import { weeks, bare } from './content.js';
import { note } from './store.js';
import { currentWeek } from './srs.js';
import { command, persons, plainHe, sameMeaning } from './intent.js';

// Claude when he has given a key for it, otherwise Gemini. When Claude cannot answer, Gemini does, so the session goes on
async function reason(role, opt) {
  if (claudeOn()) {
    try {
      const out = await askClaude(role, opt);
      claudeOk();
      return out;
    } catch (e) { if (opt.signal?.aborted) throw e; claudeFailed(e.kind); }
  }
  return think(role, opt);
}

const LEARNER = `The learner is a native Hebrew speaker who is training his ear for spoken Palestinian Arabic (urban, Jerusalem area). He knows about 1000 words on their own but struggles to catch them inside a sentence. Address him in the masculine singular. He listens hands-free, often with housework or traffic around him, so expect running water, noise, pauses and half sentences in his recordings.`;

const SPOKEN = `Everything you write in Hebrew is read aloud to him. Use short natural spoken Hebrew, without parentheses, quotation marks, slashes, lists or emojis, and never write Arabic in Hebrew letters.`;

const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['answer', 'dont_know', 'repeat', 'again', 'slow', 'translate', 'next', 'claim', 'admit', 'question', 'pause', 'stop', 'noise', 'unclear'] },
    score: { type: 'integer', enum: [0, 1, 2] },
    say: { type: 'string', description: 'Hebrew feedback to read aloud, or an empty string' },
    best: { type: 'integer', enum: [1, 2] },
    missed: { type: 'array', items: { type: 'string' }, description: 'Arabic words he missed, copied from the item' },
  },
  required: ['kind', 'score', 'say', 'best', 'missed'],
};

const JUDGE = `You are the examiner in a listening app. ${LEARNER}
He heard an Arabic item without seeing it, and then he spoke in Hebrew. You get one or two transcripts of the same recording, made separately by speech recognisers that knew nothing about the item. Decide what he wanted and, if he answered, whether he understood.

"kind":
- answer: he says what he understood, even a guess or a few words. A sentence with a different meaning is still an answer, a wrong one
- dont_know: he says he did not understand or does not know
- repeat: he only says the Arabic itself, which shows up as Hebrew letters that make no sense in Hebrew
- again: he wants to hear it once more
- slow: he wants to hear it slowly
- translate: he asks for the meaning of the whole item
- next: he wants to move on
- claim, admit: he says that his last answer was right after all, or that it was wrong
- question: he asks about a word, the grammar, the pronunciation or the situation
- pause, stop: he wants to pause, or to finish for today
- noise: fragments without sense, or words clearly meant for someone else in the room
- unclear: the two transcripts disagree on the very detail that decides the score, such as whose, who, a number, or yes and no. Not allowed with a single transcript, or when he has already been asked to repeat

For an answer, "score":
- 2: the meaning is right. Paraphrases, other word order, a missing filler word or a near synonym still count. So does any other reading that the Arabic words allow by themselves: a short sentence often leaves open whether it is "you" or "she", a man or a woman, a question or a statement
- 1: the main idea is there, but a fact is missing or wrong: who, whose, when, how many, yes or no
- 0: the meaning is wrong, or only an unrelated word was caught
For any other kind the score is 0.

Judge the transcripts as they stand. Never credit him with something that is written in neither. When there are two, compare them. What appears in both was said. Where they differ, prefer the wording that makes sense by itself, and not the one that happens to be closer to the right answer. If he corrects himself while speaking, his last version counts. One allowance: when a single word makes no sense in its place but sounds almost like the right Hebrew word, take it as a recognition slip. Personal endings (שלי, שלך, שלו, שלה, שלנו) count exactly as written.

"best": the number of the transcript that makes more sense as something he would say, 1 when there is only one.

"say": with score 2 an empty string. With score 1 or 0, at most 14 Hebrew words that name exactly what he missed or mixed up. The app plays the full translation right after, so do not repeat it and do not praise. For any other kind, an empty string.

"missed": for an answer or dont_know on a whole sentence, the Arabic words whose meaning did not come through in what he said, each copied exactly as it is written in the item, at most four, the most important first. With score 2, and for anything else, an empty list.
${SPOKEN}`;

const list = (f) => (f ?? []).map((x) => `${x.ar} = ${x.he}`).join('; ');

// Names and commands are hard to catch in isolation. The right answer is never among the hints.
const HINTS = ['שוב פעם', 'עוד פעם', 'לאט', 'הלאה', 'טעיתי', 'צדקתי', 'ידעתי', 'לא ידעתי', 'מה הפירוש', 'לא יודע', 'לא הבנתי', 'עצור', 'ראמי', 'מוניר', "ח'אלד", 'עמאן', 'שכם'];

// Both listeners work at the same time. Resolves early once "enough" is satisfied by one of them,
// and never waits long for the slower one. Returns one or two different transcripts.
export function hear(wav, signal, enough = () => false) {
  return new Promise((ok, no) => {
    const got = [null, null];
    let left = 2, timer = 0, error = null;
    const finish = () => {
      clearTimeout(timer);
      const [a, b] = got;
      if (a === null && b === null) return no(error);
      ok([a, b].filter((t, i, all) => t && all.findIndex((x) => x && plainHe(x) === plainHe(t)) === i));
    };
    ['hear', 'hear2'].forEach((role, i) => transcribe(role, wav, { hints: HINTS, signal }).then((t) => {
      got[i] = t;
      if (--left === 0 || enough(t)) finish();
      else timer = setTimeout(finish, 2500);
    }, (e) => { error = i === 0 || !error ? e : error; if (--left === 0 || signal?.aborted) finish(); }));
  });
}

// Two separate steps, so that knowing the answer cannot colour what is heard.
// onHeard gets the transcript as soon as it exists.
// earlier: what was heard the first time, when he was asked to repeat because the listeners disagreed.
export async function judge(item, wav, { signal, tries = 0, onHeard, earlier = null } = {}) {
  const exact = (t) => (item.kind === 'w' || item.kind === 'v') && sameMeaning(t, item.he, item.kind === 'v');
  const order = (t) => (exact(t) ? null : command(t));
  const all = (await hear(wav, signal, (t) => !!order(t))).filter((t) => plainHe(t));
  onHeard?.(all);
  const done = (heard, kind, score = 0) => { note('judge', { id: item.id, heard, other: all.find((t) => t !== heard), kind, score, by: 'phone' }); return { heard, all, kind, score, say: '' }; };
  if (!all.length) return done('', 'noise');
  const told = all.find(order);
  if (told) return done(told, order(told));
  const right = all.find(exact);
  if (right) {
    // "his work" against "my work", "I say" against "he says": the one difference this drill is about
    const me = persons(right), clash = all.some((t) => {
      const p = exact(t) ? [] : persons(t); // "you drink" and "she drinks" can both be right
      return p.length > 0 && me.length > 0 && (p.at(-1) !== me.at(-1) || (me.length > 1 && p.length > 1 && p[0] !== me[0]));
    });
    if (!clash || item.kind === 'v') return done(right, 'answer', 2);
    return earlier ? done(right, 'answer', 1.5) : done(right, 'unclear');
  }

  let about;
  if (item.kind === 'p') {
    about = `He heard this passage: ${item.s.map((x) => x.ar).join(' ')}\nMeaning: ${item.s.map((x) => x.he).join(' ')}\nHe was then asked in Hebrew: ${item.q}\nA good answer: ${item.a}\nJudge only whether he answered the question. Partial lists count as 1.`;
  } else if (item.kind === 'w') {
    about = `He heard one word form: ${item.ar}\nMeaning: ${item.he}\n${item.day.judge ?? 'The point of the drill is the attached ending, so the right word with the wrong person or a missing ending is 1.'}`;
  } else if (item.kind === 'v') {
    about = `He heard one word: ${item.ar}\nMeaning: ${item.he}\n${item.v ? 'It is a verb in its dictionary form, literally "he did". The right verb in any tense or person, or as an infinitive, is 2.\n' : ''}One right meaning out of several is 2, and so is a close synonym. A word that is only from the same field is 0.`;
  } else {
    about = `He heard: ${item.ar}\nMeaning: ${item.he}\nForms worth noticing: ${list(item.f)}`;
  }
  const r = await reason('judge', { system: JUDGE, prompt: `${about}\n${tries ? 'He heard it more than once.\n' : ''}${earlier ? `He was asked to repeat, because the first time was unclear: ${earlier.map((t) => `"${t}"`).join(' or ')}. Decide now.\n` : ''}\n${all.map((t, i) => `Transcript ${i + 1}: "${t}"`).join('\n')}`, schema: JUDGE_SCHEMA, signal, timeout: 12000, level: 'low' });
  const heard = all[(r.best ?? 1) - 1] ?? all[0];
  note('judge', { id: item.id, heard, other: all.find((t) => t !== heard), kind: r.kind, score: r.score, say: r.say });
  // still unclear after a second try: explain it, and let it come back in the last round
  if (r.kind === 'unclear' && earlier) return { ...r, all, heard, kind: 'answer', score: 1 };
  return { ...r, all, heard, kind: r.kind === 'unclear' && all.length < 2 ? 'noise' : r.kind };
}

// A real answer with a known mark, to see that a new key works. Returns how long it took
export async function tryClaude(key) {
  const t0 = Date.now();
  await askClaude('judge', { key, system: JUDGE, schema: JUDGE_SCHEMA, patience: 25000, prompt: 'He heard: بيت خالي كبير\nMeaning: הבית של דוד שלי גדול.\n\nTranscript 1: "לדוד שלי יש בית גדול"' });
  claudeOk();
  return Date.now() - t0;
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

export function explain({ text, item, signal }) {
  const now = item?.day?.week ?? currentWeek();
  const known = weeks.filter((w) => w.week <= now.week).flatMap((w) => Object.entries(w.gloss)).map(([a, h]) => `${a}=${h.split('.')[0]}`).join(', ');
  const about = item ? `He is asking while working on this ${{ w: 'form', v: 'word' }[item.kind] ?? 'sentence'}: ${item.ar ?? item.s.map((x) => x.ar).join(' ')}\nMeaning: ${item.he ?? item.s.map((x) => x.he).join(' ')}\nCourse notes: ${item.n ?? ''} ${list(item.f)}\n` : '';
  return reason('explain', {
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
  const out = await think('judge', {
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
  const out = await think('judge', {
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
