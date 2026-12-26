// The course: sentences, stories and word forms, plus the text each recording needs.
import { real } from './real.js';

export const bare = (s) => s.replace(/[\u064B-\u0652\u0670]/g, '');
export const WORD = /[\u0621-\u064A\u064B-\u0652\u0670]+/g;
export const letters = (s) => (s.match(/[\u0621-\u064A\u05D0-\u05EA]/g) ?? []).length;

export const weeks = []; // in the order of study
export const days = []; // the days of all weeks, one after the other
export const talks = []; // real interviews, sentence by sentence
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
    for (const x of d.drill) byId.set(x.id, Object.assign(x, { kind: 'w', day: d, base: x.b && { ar: x.b } }));
    d.s.forEach((x, k) => {
      byId.set(x.id, Object.assign(x, { kind: 's', day: d, n1: k + 1 }));
      for (const f of x.f) byId.set(f.id, Object.assign(f, { kind: 'f', of: x }));
    });
    d.part = week.story.p[i];
  });
  week.story.p.forEach((p, i) => {
    byId.set(p.id, Object.assign(p, { n: i + 1, kind: 'p', day: week.days[i], of: week.story }));
    for (const x of p.s) byId.set(x.id, Object.assign(x, { kind: 'l', part: p }));
  });
  return week;
}

// Its sentences are studied and reviewed like all others, only the voice is that of the speaker herself
export async function loadTalk(n) {
  const talk = await (await fetch(`data/talk${n}.json`)).json();
  talks.push(talk);
  gloss = { ...gloss, ...talk.gloss };
  talk.p.forEach((p, i) => {
    byId.set(p.id, Object.assign(p, { n: i + 1, kind: 'p', whole: `talk:${p.id}`, of: talk }));
    p.s.forEach((x, k) => {
      byId.set(x.id, Object.assign(x, { kind: 's', part: p, n1: k + 1 }));
      for (const f of x.f) byId.set(f.id, Object.assign(f, { kind: 'f', of: x }));
    });
  });
  return talk;
}

// A recording is identified by what it says, so repeated forms share one and edited text gets a new one.
// k: a word cut out of the interview itself, which is only right next to its own sentence.
export const arKey = (c) => c.k ?? 'ar:' + (c.t ?? bare(c.ar));
export const heKey = (t) => 'he:' + t;
// who: a present-tense verb, whose first sound says who is doing it. Such a recording is checked for exactly that.
const ar = (c, size) => ({ key: arKey(c), lang: 'ar', text: c.t ?? bare(c.ar), size, ...(c.v && size === 'word' ? { who: c.v, full: c.v === 'he' ? c.ar.replace('بي', 'بِي') : c.ar } : {}) });
const he = (t, size) => ({ key: heKey(t), lang: 'he', text: t, size });

// The bare word behind a form, only where a real speaker recorded it
const bases = (d) => [...new Set(d.drill.map((x) => x.b).filter(Boolean))].map((b) => ar({ ar: b }, 'word')).filter((c) => real.has(c.key));

export const PHRASES = () => Object.values(phrases).map((t) => he(t, 'long'));

// Recordings for one day, most needed first
export function dayClips(d) {
  return [
    ...d.s.map((x) => ar(x, 'long')), ...d.s.map((x) => he(x.he, 'long')),
    ...d.drill.map((x) => ar(x, 'word')), ...bases(d), ...d.s.flatMap((x) => x.f).map((f) => ar(f, 'word')),
    ...PHRASES(), he(d.intro, 'long'),
    ...d.drill.map((x) => he(x.he, 'word')), ...d.s.flatMap((x) => x.f).map((f) => he(f.he, 'word')),
    ...d.part.s.map((x) => ar(x, 'long')), he(d.part.q, 'long'), he(d.part.a, 'long'), ...d.part.s.map((x) => he(x.he, 'long')),
  ];
}
export function talkClips(p) {
  const f = p.s.flatMap((x) => x.f), whole = { key: p.whole, lang: 'ar', text: p.id, size: 'long' };
  return [
    ...(real.has(p.whole) ? [whole] : []), ...p.s.map((x) => ar(x, 'long')), ...p.s.map((x) => he(x.he, 'long')),
    ...f.map((x) => ar(x, 'word')), ...f.map((x) => he(x.he, 'word')), he(p.intro, 'long'), he(p.q, 'long'), he(p.a, 'long'),
  ];
}
// ask: a word that he is asked in Hebrew, with a clarification where the Hebrew has two meanings
export const itemClips = (x) => { const size = 'wfvo'.includes(x.kind) ? 'word' : 'long'; return [ar(x, size), he(x.ask ?? x.he, size)]; };

// Words of a passage as single recordings, for tapping while reading
export function wordClip(token) {
  const t = bare(token);
  return { key: 'ar:' + t, lang: 'ar', text: t, size: 'word' };
}
export const wordClips = (lines) => lines.flatMap((x) => [...x.ar.matchAll(WORD)].map((m) => wordClip(m[0]))).filter((c) => c.text.length > 1);
export const meaning = (token) => gloss[bare(token)] ?? '';
