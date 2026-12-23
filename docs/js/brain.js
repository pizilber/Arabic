// What the language model is asked to do: judge an answer, explain, double-check a recording.
import { think } from './gemini.js';
import { week, bare } from './content.js';

const LEARNER = `The learner is a native Hebrew speaker who is training his ear for spoken Palestinian Arabic (urban, Jerusalem area). He knows about 1000 words on their own but struggles to catch them inside a sentence. Address him in the masculine singular. He listens hands-free, often with housework or traffic around him, so expect running water, noise, pauses and half sentences in his recordings.`;

const SPOKEN = `Everything you write in Hebrew is read aloud to him. Use short natural spoken Hebrew, without parentheses, quotation marks, slashes, lists or emojis, and never write Arabic in Hebrew letters.`;

const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    heard: { type: 'string', description: 'What he said, word for word, in Hebrew' },
    kind: { type: 'string', enum: ['answer', 'dont_know', 'repeat', 'again', 'slow', 'translate', 'next', 'question', 'pause', 'stop', 'noise'] },
    score: { type: 'integer', enum: [0, 1, 2] },
    say: { type: 'string', description: 'Hebrew feedback to read aloud, or an empty string' },
  },
  required: ['heard', 'kind', 'score', 'say'],
};

const JUDGE = `You are the examiner in a listening app. ${LEARNER}
He has just heard an Arabic item without seeing it, and the recording holds what he said next, in Hebrew. Decide whether he understood it.

First write what he said in "heard". Then choose "kind":
- answer: he says what he understood, even a guess or a few words
- dont_know: he says he did not understand or does not know
- repeat: he only says the Arabic aloud, without its meaning
- again: he wants to hear it once more
- slow: he wants to hear it slowly
- translate: he asks for the meaning
- next: he wants to move on
- question: he asks about a word, the grammar, the pronunciation or the situation
- pause, stop: he wants to pause, or to finish for today
- noise: no clear speech, or he is talking to someone else

For an answer, choose "score":
- 2: the meaning is right. Paraphrases, other word order, a missing filler word or a near synonym still count
- 1: the main idea is there, but a fact is missing or wrong: who, whose, when, how many, yes or no
- 0: the meaning is wrong, or only an unrelated word was caught
For any other kind the score is 0.

Give the benefit of the doubt when his recording is noisy, but never invent words he did not say.

"say": with score 2 an empty string. With score 1 or 0, at most 14 Hebrew words that name exactly what he missed or mixed up. The app plays the full translation right after, so do not repeat it and do not praise. For any other kind, an empty string.
${SPOKEN}`;

const list = (f) => (f ?? []).map((x) => `${x.ar} = ${x.he}`).join('; ');

export function judge(item, wav, { signal, tries = 0 } = {}) {
  let about;
  if (item.kind === 'p') {
    about = `He heard this passage: ${item.s.map((x) => x.ar).join(' ')}\nMeaning: ${item.s.map((x) => x.he).join(' ')}\nHe was then asked in Hebrew: ${item.q}\nA good answer: ${item.a}\nJudge only whether he answered the question. Partial lists count as 1.`;
  } else if (item.kind === 'w') {
    about = `He heard one word form: ${item.ar}\nMeaning: ${item.he}\nThe point of the drill is the attached ending, so the right word with the wrong person or a missing ending is 1.`;
  } else {
    about = `He heard: ${item.ar}\nMeaning: ${item.he}\nForms worth noticing: ${list(item.f)}`;
  }
  return think('judge', { system: JUDGE, prompt: `${about}\n${tries ? 'He heard it more than once.\n' : ''}His recording follows.`, wavs: [{ wav }], schema: JUDGE_SCHEMA, signal, timeout: 12000 });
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
${SPOKEN}`;

export function explain({ text, wav, item, signal }) {
  const known = Object.entries(week.gloss).map(([a, h]) => `${a}=${h.split('.')[0]}`).join(', ');
  const about = item ? `He is asking while working on this ${item.kind === 'w' ? 'form' : 'sentence'}: ${item.ar ?? item.s.map((x) => x.ar).join(' ')}\nMeaning: ${item.he ?? item.s.map((x) => x.he).join(' ')}\nCourse notes: ${item.n ?? ''} ${list(item.f)}\n` : '';
  return think('explain', {
    system: EXPLAIN, schema: PARTS, signal, timeout: 40000, level: 'low',
    prompt: `This week he is learning attached endings.\nWords he knows: ${known}\n${about}${text ? `His question: ${text}` : 'His question is in the recording.'}`,
    wavs: wav ? [{ wav }] : [],
  });
}

const CHECK = {
  type: 'array',
  items: { type: 'object', properties: { i: { type: 'integer' }, heard: { type: 'string' }, same: { type: 'boolean' } }, required: ['i', 'heard', 'same'] },
};

// Returns the clips whose words differ from the text they should say
export async function checkClips(list) {
  const out = await think('judge', {
    system: `You proofread recordings of spoken Palestinian Arabic. For each recording write in Arabic script what is actually said ("heard"), then compare it with the expected text, word by word. "same" is false only if a word is missing, added, cut off or replaced by a different word. Differences in accent, vowels, spelling, or how ق, ة and ث are pronounced do not matter.`,
    prompt: `Expected texts:\n${list.map((c, i) => `${i}: ${c.text}`).join('\n')}\nThe recordings follow in the same order.`,
    wavs: list.map((c, i) => ({ label: `Recording ${i}:`, wav: c.wav })), schema: CHECK, timeout: 60000,
  });
  const plain = (s) => bare(s).replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\u0621-\u064A ]/g, ' ').split(/\s+/).filter(Boolean).join('');
  // small differences are the transcriber's spelling, not the speaker's
  return (Array.isArray(out) ? out : []).filter((r) => {
    if (!r || r.same !== false || !list[r.i] || !r.heard) return false;
    const a = plain(r.heard), b = plain(list[r.i].text);
    return distance(a, b) > 0.2 * Math.max(a.length, b.length);
  });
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
