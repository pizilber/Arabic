// The course: sentences, stories and word forms, plus the text each recording needs.
import { real } from './real.js';

export const bare = (s) => s.replace(/[\u064B-\u0652\u0670]/g, '');
export const WORD = /[\u0621-\u064A\u064B-\u0652\u0670]+/g;
export const letters = (s) => (s.match(/[\u0621-\u064A\u05D0-\u05EA]/g) ?? []).length;
export const words = (s) => (s.match(WORD) ?? []).length;

// The lesson of a day is made of sentences of up to so many words. Its longer ones come later, step by step (srs.js)
export const SHORT = 3;
export const short = (d) => d.s.filter((x) => x.len <= SHORT);

export const weeks = []; // in the order of study
export const days = []; // the days of all weeks, one after the other
export const talks = []; // real interviews, for reading
export const byId = new Map();
export let phrases = {}; // what the app itself says
let gloss = {};

export async function loadWeek(n) {
  const week = await (await fetch(`data/week${n}.json`)).json();
  weeks.push(week);
  if (week.phrases) phrases = week.phrases;
  gloss = { ...gloss, ...week.gloss };
  week.days.forEach((d, i) => {
    days.push(Object.assign(d, { n: i + 1, week }));
    for (const x of d.drill) byId.set(x.id, Object.assign(x, { kind: 'w', day: d, base: x.b }));
    d.s.forEach((x) => {
      byId.set(x.id, Object.assign(x, { kind: 's', day: d, len: words(x.ar) }));
      for (const f of x.f) byId.set(f.id, Object.assign(f, { kind: 'f', of: x }));
    });
    d.part = week.story.p[i];
  });
  week.story.p.forEach((p, i) => {
    byId.set(p.id, Object.assign(p, { n: i + 1, kind: 'p', day: week.days[i], of: week.story }));
    for (const x of p.s) byId.set(x.id, Object.assign(x, { kind: 'l', part: p, len: words(x.ar) }));
  });
  return week;
}

// Fluent speech, to be read and heard at the same time, in the voice of the speaker herself. None of it is studied by ear
export async function loadTalk(n) {
  const talk = await (await fetch(`data/talk${n}.json`)).json();
  talks.push(talk);
  gloss = { ...gloss, ...talk.gloss };
  talk.p.forEach((p, i) => {
    byId.set(p.id, Object.assign(p, { n: i + 1, kind: 'p', of: talk }));
    for (const x of p.s) byId.set(x.id, Object.assign(x, { kind: 'l', part: p, len: words(x.ar), k: `real:${bare(x.ar)}` }));
  });
  return talk;
}

// A recording is identified by what it says, so repeated forms share one and edited text gets a new one.
// k: a sentence of an interview, which is heard only as it was spoken.
export const arKey = (c) => c.k ?? 'ar:' + (c.t ?? bare(c.ar));
export const heKey = (t) => 'he:' + t;
// who: a present-tense verb, whose first sound says who is doing it. Such a recording is checked for exactly that. In the bank v only says that it is a verb.
const ar = (c, size) => ({ key: arKey(c), lang: 'ar', text: c.t ?? bare(c.ar), size, ...(typeof c.v === 'string' && size === 'word' ? { who: c.v, full: c.v === 'he' ? c.ar.replace('بي', 'بِي') : c.ar } : {}) });
const he = (t, size) => ({ key: heKey(t), lang: 'he', text: t, size });

// The words behind the forms of a drill, each once
const bases = (d) => [...new Map(d.drill.filter((x) => x.base).map((x) => [x.base.ar, ar(x.base, 'word')])).values()];

export const PHRASES = () => Object.values(phrases).map((t) => he(t, 'long'));

// Recordings for the lesson of one day, most needed first
export function dayClips(d) {
  const s = short(d), f = s.flatMap((x) => x.f);
  return [
    ...s.map((x) => ar(x, 'long')), ...s.map((x) => he(x.he, 'long')),
    ...d.drill.map((x) => ar(x, 'word')), ...bases(d), ...f.map((x) => ar(x, 'word')),
    ...PHRASES(), he(d.intro, 'long'),
    ...d.drill.map((x) => he(x.he, 'word')), ...f.map((x) => he(x.he, 'word')),
  ];
}
// One of its longer sentences, with the forms that are explained after it
export const longClips = (x) => [ar(x, 'long'), he(x.he, 'long'), ...x.f.map((f) => ar(f, 'word')), ...x.f.map((f) => he(f.he, 'word'))];
// A passage of the story, with its question
export const partClips = (p) => [...p.s.map((x) => ar(x, 'long')), he(p.q, 'long'), he(p.a, 'long'), ...p.s.map((x) => he(x.he, 'long'))];
export const talkClips = (p) => p.s.map((x) => ar(x, 'long'));
// ask: a word that he is asked in Hebrew, with a clarification where the Hebrew has two meanings
export const itemClips = (x) => { const size = 'wfvo'.includes(x.kind) ? 'word' : 'long'; return [ar(x, size), he(x.ask ?? x.he, size)]; };

// A single word that he taps while reading. x: its sentence. In a passage, of the story or of an interview, the word is said by a real speaker
// where there is one. Among the sentences of the lessons it is said by Google, like everything that he learns
export function wordClip(token, x) {
  const t = bare(token), key = `real:${t}`;
  return { key: x.kind === 'l' && real.has(key) ? key : `ar:${t}`, lang: 'ar', text: t, size: 'word' };
}
export const wordClips = (lines) => lines.flatMap((x) => [...x.ar.matchAll(WORD)].map((m) => wordClip(m[0], x))).filter((c) => c.text.length > 1);
export const meaning = (token) => gloss[bare(token)] ?? '';
