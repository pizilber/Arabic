// The course: weeks, days, sentences, stories and interviews, as they come from docs/data.
//
// Everything that can be studied or read is an item with an id and a kind:
//   w  a form of a drill        s  a sentence of a lesson       f  a form that is explained after a sentence
//   p  a passage                l  a sentence of a passage      x  an example sentence of the word bank
//   v  a word of the bank       o  the same word, asked in Hebrew and said in Arabic (words/meanings.js)
// say: he is asked in Hebrew (ask), and says it in Arabic. So is every o, and in a lesson also some w and s (turn in
// lesson/plan.js).
// ar: Arabic with vowels, he: its meaning, t: the text for the recording when it is not simply "ar" without vowels,
// len: how many words.
import { bare, wordCount } from './arabic.js';

// The lesson of a day is made of sentences of up to so many words. Its longer ones come later, step by step (length.js)
export const SHORT = 3;
export const short = (d) => d.s.filter((x) => x.len <= SHORT);

export const weeks = []; // in the order of study
export const days = []; // the days of all weeks, one after the other
export const talks = []; // real interviews, for reading
export const byId = new Map();
export let phrases = {}; // what the app itself says
let gloss = {};

const load = async (name) => (await fetch(`data/${name}.json`)).json();
const add = (x, more) => byId.set(x.id, Object.assign(x, more));

export async function loadWeek(n) {
  const week = await load(`week${n}`);
  weeks.push(week);
  if (week.phrases) phrases = week.phrases;
  gloss = { ...gloss, ...week.gloss };
  week.days.forEach((d, i) => {
    days.push(Object.assign(d, { n: i + 1, week, part: week.story.p[i] }));
    for (const x of d.drill) add(x, { kind: 'w', day: d, base: x.b });
    for (const x of d.s) {
      add(x, { kind: 's', day: d, len: wordCount(x.ar) });
      for (const f of x.f) add(f, { kind: 'f', of: x });
    }
  });
  week.story.p.forEach((p, i) => {
    add(p, { n: i + 1, kind: 'p', day: week.days[i], of: week.story });
    for (const x of p.s) add(x, { kind: 'l', part: p, len: wordCount(x.ar) });
  });
  return week;
}

/**
 * Fluent speech, to be read and heard at the same time, in the voice of the speaker herself. None of it is studied by
 * ear.
 */
export async function loadTalk(n) {
  const talk = await load(`talk${n}`);
  talks.push(talk);
  gloss = { ...gloss, ...talk.gloss };
  talk.p.forEach((p, i) => {
    add(p, { n: i + 1, kind: 'p', of: talk });
    for (const x of p.s) add(x, { kind: 'l', part: p, len: wordCount(x.ar), k: `real:${bare(x.ar)}` });
  });
  return talk;
}

/** What a word in a text means, or nothing when no meaning is kept for it. */
export const meaning = (token) => gloss[bare(token)] ?? '';
