// The course: sentences, stories and word forms, plus the text each recording needs.
import { real } from './real.js';

export const bare = (s) => s.replace(/[\u064B-\u0652\u0670]/g, '');
export const WORD = /[\u0621-\u064A\u064B-\u0652\u0670]+/g;
export const letters = (s) => (s.match(/[\u0621-\u064A\u05D0-\u05EA]/g) ?? []).length;

export let week = null;
export const byId = new Map();

export async function loadWeek(n = 1) {
  week = await (await fetch(`data/week${n}.json`)).json();
  byId.clear();
  week.days.forEach((d, i) => {
    d.n = i + 1;
    for (const x of d.drill) byId.set(x.id, Object.assign(x, { kind: 'w', day: d, base: x.b && { ar: x.b } }));
    d.s.forEach((x, k) => {
      byId.set(x.id, Object.assign(x, { kind: 's', day: d, n1: k + 1 }));
      for (const f of x.f) byId.set(f.id, Object.assign(f, { kind: 'f', of: x }));
    });
    d.part = week.story.p[i];
  });
  week.story.p.forEach((p, i) => {
    p.n = i + 1;
    p.kind = 'p';
    p.day = week.days[i];
    byId.set(p.id, p);
    for (const x of p.s) byId.set(x.id, Object.assign(x, { kind: 'l', part: p }));
  });
  return week;
}

// A recording is identified by what it says, so repeated forms share one and edited text gets a new one
export const arKey = (c) => 'ar:' + (c.t ?? bare(c.ar));
export const heKey = (t) => 'he:' + t;
const ar = (c, size) => ({ key: arKey(c), lang: 'ar', text: c.t ?? bare(c.ar), size });
const he = (t, size) => ({ key: heKey(t), lang: 'he', text: t, size });

// The bare word behind a form, only where a real speaker recorded it
const bases = (d) => [...new Set(d.drill.map((x) => x.b).filter(Boolean))].map((b) => ar({ ar: b }, 'word')).filter((c) => real.has(c.key));

export const PHRASES = () => Object.values(week.phrases).map((t) => he(t, 'long'));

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
export const itemClips = (x) => [ar(x, x.kind === 'w' || x.kind === 'f' ? 'word' : 'long'), he(x.he, 'word')];

// Words of a passage as single recordings, for tapping while reading
export function wordClip(token) {
  const t = bare(token);
  return { key: 'ar:' + t, lang: 'ar', text: t, size: 'word' };
}
export const meaning = (token) => week.gloss[bare(token)] ?? '';
