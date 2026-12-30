// A second model listens to new recordings: is every word there, and is each verb about the right person?
import { bare, distance } from '../course/arabic.js';
import { think } from './think.js';

const listOf = (properties) => ({
  type: 'array',
  items: {
    type: 'object',
    properties: { i: { type: 'integer' }, ...properties },
    required: ['i', ...Object.keys(properties)],
  },
});
const ask = async (system, prompt, list, schema) => {
  const wavs = list.map((c, i) => ({ label: `Recording ${i}:`, wav: c.wav }));
  const out = await think('check', { system, prompt, wavs, schema, timeout: 60000 });
  return (Array.isArray(out) ? out : []).filter((r) => list[r?.i]);
};

// ---------- sentences ----------
const PROOFREAD = `You proofread recordings of spoken Palestinian Arabic. For each recording write in Arabic script what is actually said ("heard"), then compare it with the expected text, word by word. "same" is false only if a word is missing, added, cut off or replaced by a different word, or if a verb begins differently, such as تتوفر instead of بتتوفر or بتعرف instead of بيعرف. In "heard" write the first sounds of every verb exactly as they are said, even when they do not match the expected text. Differences in accent, vowels, spelling, or how ق, ة and ث are pronounced do not matter.`;
const VERDICT = listOf({ heard: { type: 'string' }, same: { type: 'boolean' } });

const wordsOf = (s) =>
  bare(s)
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\u0621-\u064A ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
// Small differences are the transcriber's spelling, not the speaker's, except where they change who is meant
function differs(expected, heard, same) {
  const want = wordsOf(expected);
  const got = wordsOf(heard);
  const a = got.join('');
  const b = want.join('');
  if (same === false && distance(a, b) > 0.2 * Math.max(a.length, b.length)) return true;
  return got.length === want.length && want.some((w, i) => otherStart(w, got[i]));
}

/** list: [{ text, wav }]. Returns those whose words differ from the text that they should say: [{ i, heard }]. */
export async function checkClips(list) {
  const expected = list.map((c, i) => `${i}: ${c.text}`).join('\n');
  const prompt = `Expected texts:\n${expected}\nThe recordings follow in the same order.`;
  const verdicts = await ask(PROOFREAD, prompt, list, VERDICT);
  return verdicts.filter((r) => r.heard && differs(list[r.i].text, r.heard, r.same));
}

/** بتتوفر against تتوفر, بتعرف against بيعرف: the same verb, about someone else. */
export function otherStart(want, got) {
  [want, got] = [want, got].map((w) => w.replace(/^بن/, 'من')); // both are "we"
  // in shorter words one letter makes another word
  if (want === got || Math.min(want.length, got.length) < 4) return false;
  if (want.length === got.length) {
    const who = /[بتينما]/;
    const at = [...want].findIndex((c, i) => c !== got[i]);
    return at < 2 && want.slice(at + 1) === got.slice(at + 1) && who.test(want[at]) && who.test(got[at]);
  }
  const [long, short] = want.length > got.length ? [want, got] : [got, want];
  return long.slice(1) === short && /[بت]/.test(long[0]) && /[بتين]/.test(short[0]);
}

// ---------- single verbs ----------
const WHO = { I: 'אני', you: 'אתה או היא', he: 'הוא או הם', we: 'אנחנו' };
const PERSON = listOf({ who: { type: 'string', enum: [...Object.keys(WHO), 'unsure'] } });
const WHO_SPEAKS = `You listen closely to spoken Palestinian Arabic. Each recording holds one present-tense verb, sometimes with a short word before or after it. Decide from the beginning of the verb alone who is doing it:
- I: ba-, as in bashrab, ba'ul
- you: bti- or bit-, as in btishrab, bit'ul. "She" sounds the same and is also "you"
- he: bi- or byi-, as in bishrab, bi'ul. "They" begins the same way and is also "he"
- we: mni-, min- or bni-, as in mnishrab, min'ul
- unsure: the beginning cannot be made out
The difference between ba- and bi- is one short vowel, so listen to it again before you answer. What the verb means does not matter.`;

/** list: [{ who, wav }]. Is the first sound that of the right person? The listener is not told what to expect. */
export async function checkWho(list) {
  const answers = await ask(WHO_SPEAKS, 'The recordings follow. Answer for each one.', list, PERSON);
  const wrong = answers.filter((r) => WHO[r.who] && r.who !== list[r.i].who);
  return wrong.map((r) => ({ i: r.i, heard: `נשמע כמו ${WHO[r.who]}` }));
}
