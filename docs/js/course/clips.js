// Which recordings an item needs. A recording is asked for by a "clip": { key, lang, text, size }.
import { bare, tokens } from './arabic.js';
import { phrases, short } from './content.js';
import { real } from './real.js';

/**
 * A recording is identified by what it says, so repeated forms share one and edited text gets a new one.
 * k: a sentence of an interview, which is heard only as it was spoken.
 */
export const arKey = (x) => x.k ?? 'ar:' + (x.t ?? bare(x.ar));
export const heKey = (text) => 'he:' + text;

const he = (text, size) => ({ key: heKey(text), lang: 'he', text, size });
function ar(x, size) {
  const clip = { key: arKey(x), lang: 'ar', text: x.t ?? bare(x.ar), size };
  // v: a present-tense verb, whose first sound says who is doing it. Such a recording is checked for exactly that
  // (ai/check.js). In the word bank v only says that a word is a verb
  if (typeof x.v !== 'string' || size !== 'word') return clip;
  return { ...clip, who: x.v, full: x.v === 'he' ? x.ar.replace('بي', 'بِي') : x.ar };
}

/** What the app itself says. */
const phraseClips = () => Object.values(phrases).map((t) => he(t, 'long'));
// The words behind the forms of a drill, each once
function bases(d) {
  const all = d.drill.filter((x) => x.base).map((x) => [x.base.ar, ar(x.base, 'word')]);
  return [...new Map(all).values()];
}

/** For the lesson of one day, most needed first. */
export function dayClips(d) {
  const sentences = short(d);
  const forms = sentences.flatMap((x) => x.f);
  return [
    ...sentences.map((x) => ar(x, 'long')),
    ...sentences.map((x) => he(x.he, 'long')),
    ...d.drill.map((x) => ar(x, 'word')),
    ...bases(d),
    ...forms.map((x) => ar(x, 'word')),
    ...phraseClips(),
    he(d.intro, 'long'),
    ...d.drill.map((x) => he(x.he, 'word')),
    ...forms.map((x) => he(x.he, 'word')),
  ];
}
/** For one of its longer sentences, with the forms that are explained after it. */
export const longClips = (x) => [
  ar(x, 'long'),
  he(x.he, 'long'),
  ...x.f.map((f) => ar(f, 'word')),
  ...x.f.map((f) => he(f.he, 'word')),
];
/** For a passage of the story, with its question. */
export const partClips = (p) => [
  ...p.s.map((x) => ar(x, 'long')),
  he(p.q, 'long'),
  he(p.a, 'long'),
  ...p.s.map((x) => he(x.he, 'long')),
];
/** For a part of an interview. */
export const talkClips = (p) => p.s.map((x) => ar(x, 'long'));

/**
 * One item: its Arabic, and its Hebrew. ask: a word that he is asked in Hebrew, with a clarification where the Hebrew
 * has two meanings.
 */
export function itemClips(x) {
  const size = 'wfvo'.includes(x.kind) ? 'word' : 'long';
  return [ar(x, size), he(x.ask ?? x.he, size)];
}

/**
 * A single word that he taps while reading. x: its sentence. In a passage, of the story or of an interview, the word is
 * said by a real speaker where there is one. Among the sentences of the lessons it is said by Google, like everything
 * that he learns.
 */
export function wordClip(token, x) {
  const t = bare(token);
  const key = `real:${t}`;
  return { key: x.kind === 'l' && real.has(key) ? key : `ar:${t}`, lang: 'ar', text: t, size: 'word' };
}
export const wordClips = (lines) =>
  lines.flatMap((x) => tokens(x.ar).map((t) => wordClip(t, x))).filter((c) => c.text.length > 1);
