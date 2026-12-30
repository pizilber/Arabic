// Knows the few words of a lesson in his own voice, on the phone itself: what he says is compared with recordings that
// he made of each word. Nothing is sent anywhere, and the answer is there a moment after the word.
import { kv } from '../phone/store.js';
import { Spotter, USUAL, between, forNet } from './spotter.js';
import { FFT, HOP, RATE, SEES, VoiceNet, picture } from './voicenet.js';

export const WORDS = [
  { id: 'okay', he: 'אוקיי', what: 'לשמוע את התשובה' },
  { id: 'again', he: 'שוב', what: 'לשמוע עוד פעם' },
  { id: 'stop', he: 'עצור', what: 'לעצור הכול' },
  { id: 'go', he: 'המשך', what: 'להמשיך אחרי עצירה' },
  { id: 'right', he: 'צדקתי', what: 'ידעתי' },
  { id: 'almost', he: 'בערך', what: 'חלק מזה' },
  { id: 'wrong', he: 'טעיתי', what: 'לא ידעתי' },
  { id: 'ask', he: 'שאלה', what: 'לשאול על מה ששמעת', extra: true },
];
export const TAKES = 3; // how many times he says each word at first
const MOST = 9; // how many recordings of a word are kept, when he adds some in another place
const NET = 1; // the version of the network. The rows of another one cannot be compared with those of this one

let net = null;
export async function loadNet() {
  net ??= await VoiceNet.load('vendor/ear/voice.f16');
  return net;
}
export function useNet(n) {
  net = n;
}

// ---------- from sound to rows ----------
// Frames of 10 ms that are heard along with a word, before and after it
const BEFORE = SEES / 2;
const AFTER = 20;

export function loudness(x, a, b) {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.max(1e-6, Math.sqrt(s / Math.max(1, b - a)));
}
/** A recorded word as rows of numbers, one for every 80 ms. x: sound, a and b: where the word begins and ends in it. */
export function shape(x, a, b) {
  const from = a - BEFORE * HOP;
  const to = Math.min(x.length, b + AFTER * HOP);
  const n = Math.max(SEES, Math.floor((to - from - FFT) / HOP) + 1);
  const y = new Float32Array((n - 1) * HOP + FFT);
  const gain = USUAL / loudness(x, a, b);
  for (let i = Math.max(0, -from); i < y.length && from + i < x.length; i++) y[i] = x[from + i] * gain;
  return net.run(forNet(picture(y)), n).map((r) => net.unit(r));
}
/** Something that the app says, as rows. Null when it is so long that nobody would take it for one of his words. */
export function shapeOf({ pcm, sr }) {
  const x = Float32Array.from({ length: Math.floor((pcm.length * RATE) / sr) - 1 }, (_, i) => {
    const t = (i * sr) / RATE;
    const k = Math.floor(t);
    return pcm[k] + (t - k) * ((pcm[k + 1] ?? 0) - pcm[k]);
  });
  const levels = Array.from({ length: Math.floor(x.length / HOP) }, (_, i) => loudness(x, i * HOP, (i + 1) * HOP));
  const loud = Math.max(...levels) * 0.08;
  const a = levels.findIndex((v) => v > loud) * HOP;
  const b = (levels.findLastIndex((v) => v > loud) + 1) * HOP;
  return a < 0 || b - a > 1.3 * RATE ? null : shape(x, a, b);
}

// ---------- his recordings ----------
let takes = {}; // for every word: [{ x, a, b, loud, rows, net, at }]
const allTakes = () => Object.values(takes).flat();

export async function loadTakes() {
  takes = (await kv.get('ear')) ?? {};
}
const save = () => kv.set('ear', takes);

export const has = (id) => (takes[id]?.length ?? 0) >= TAKES;
/** Has he recorded all the words that a lesson needs? */
export const enrolled = () => WORDS.every((w) => w.extra || has(w.id));
export const recordedAt = () => Math.max(0, ...allTakes().map((t) => t.at));

/** A recording to keep: the word, and as much around it as "shape" needs. */
export function take({ x, a, b }) {
  const from = Math.max(0, a - BEFORE * HOP);
  const near = x.subarray(from, b + AFTER * HOP + FFT);
  const small = Int16Array.from(near, (v) => Math.max(-1, Math.min(1, v)) * 32767);
  return {
    x: small,
    a: a - from,
    b: b - from,
    loud: loudness(x, a, b),
    rows: shape(x, a, b),
    net: NET,
    at: Date.now(),
  };
}
/** fresh: { word: recordings }. add: next to those that are there, otherwise in their place. */
export async function keepTakes(fresh, add) {
  for (const [id, l] of Object.entries(fresh)) {
    takes[id] = add ? [...(takes[id] ?? []), ...l].slice(-MOST) : l;
  }
  await save();
}

/** Before a lesson: the network, and the rows of recordings that were made with an older one. */
export async function openEar() {
  await loadNet();
  const old = allTakes().filter((t) => t.net !== NET);
  for (const t of old) {
    const x = Float32Array.from(t.x, (v) => v / 32767);
    Object.assign(t, { rows: shape(x, t.a, t.b), net: NET });
  }
  if (old.length) await save();
}

// ---------- comparing ----------
const rowsOf = (all) =>
  Object.entries(all)
    .filter(([, l]) => l.length)
    .map(([id, l]) => [id, l.map((t) => t.rows)]);

/** Listens for his words, or only for one of them. vad: the microphone's. */
export async function spotter(vad, only = null) {
  await openEar();
  const mine = only ? { [only]: takes[only] ?? [] } : takes;
  const loud = Object.values(mine)
    .flat()
    .map((t) => t.loud)
    .sort((a, b) => a - b);
  const usual = loud[loud.length >> 1] ?? USUAL;
  return new Spotter(net, vad, Object.fromEntries(rowsOf(mine)), USUAL / usual);
}
/** How far a new recording is from those of each word, the nearest first: [{ id, d }]. */
export const compareTakes = (rows, among) =>
  rowsOf(among)
    .map(([id, l]) => ({ id, d: Math.min(...l.map((t) => between(rows, t))) }))
    .sort((a, b) => a.d - b.d);
