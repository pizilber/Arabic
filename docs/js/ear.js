// Knows the few words of a lesson in his own voice, on the phone itself: what he says is compared with recordings that he made of
// each word. Nothing is sent anywhere, and the answer is there a moment after the word.
import { kv } from './store.js';
import { VoiceNet, picture, RATE, HOP, FFT, SEES } from './voicenet.js';
import { Spotter, FLOOR, USUAL, match, apart } from './spotter.js';

export const WORDS = [
  { id: 'okay', he: 'אוקיי', what: 'לשמוע את התשובה' }, { id: 'again', he: 'שוב', what: 'לשמוע עוד פעם' },
  { id: 'stop', he: 'עצור', what: 'לעצור הכול' }, { id: 'go', he: 'המשך', what: 'להמשיך אחרי עצירה' },
  { id: 'right', he: 'צדקתי', what: 'ידעתי' }, { id: 'almost', he: 'בערך', what: 'חלק מזה' }, { id: 'wrong', he: 'טעיתי', what: 'לא ידעתי' },
  { id: 'ask', he: 'שאלה', what: 'לשאול על מה ששמעת', extra: true },
];
export const TAKES = 3; // how many times he says each word at first
const MOST = 9; // and how many recordings of a word are kept, when he adds some in another place

const BEFORE = SEES / 2, AFTER = 20; // frames of 10 ms that are heard along with a word, before and after it

let net = null;
export const loadNet = async () => (net ??= await VoiceNet.load('vendor/ear/voice.f16'));
export const useNet = (n) => { net = n; };

// A recorded word as rows of numbers, one for every 80 ms. x: sound, a and b: where the word begins and ends in it
export function shape(x, a, b) {
  const from = a - BEFORE * HOP, n = Math.max(SEES, Math.floor((Math.min(x.length, b + AFTER * HOP) - from - FFT) / HOP) + 1), y = new Float32Array((n - 1) * HOP + FFT), g = USUAL / loudness(x, a, b);
  for (let i = Math.max(0, -from), k = Math.max(0, from); i < y.length && k < x.length; i++, k++) y[i] = x[k] * g;
  return net.run(picture(y).map((v) => Math.max(v, FLOOR) / 10 + 2), n).map((r) => net.unit(r));
}
export function loudness(x, a, b) {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.max(1e-6, Math.sqrt(s / Math.max(1, b - a)));
}

// ---------- his recordings ----------
const NET = 1; // the version of the network. The rows of another one cannot be compared with those of this one
let takes = {}; // for every word: { x, a, b, loud, rows, net, at }

export async function loadTakes() { takes = (await kv.get('ear')) ?? {}; }
export const has = (id) => (takes[id]?.length ?? 0) >= TAKES;
export const enrolled = () => WORDS.every((w) => w.extra || has(w.id));
export const recordedAt = () => Math.max(0, ...Object.values(takes).flat().map((t) => t.at));
const save = () => kv.set('ear', takes);

// Before a lesson: the network, and the rows of recordings that were made with an older one
export async function openEar() {
  await loadNet();
  const old = Object.values(takes).flat().filter((t) => t.net !== NET);
  for (const t of old) Object.assign(t, { rows: shape(Float32Array.from(t.x, (v) => v / 32767), t.a, t.b), net: NET });
  if (old.length) await save();
}

// A recording to keep: the word, and as much around it as "shape" needs
export function take({ x, a, b }) {
  const from = Math.max(0, a - BEFORE * HOP), near = x.subarray(from, b + AFTER * HOP + FFT);
  return { x: Int16Array.from(near, (v) => Math.max(-1, Math.min(1, v)) * 32767), a: a - from, b: b - from, loud: loudness(x, a, b), rows: shape(x, a, b), net: NET, at: Date.now() };
}
// fresh: recordings for each word. add: next to those that are there, otherwise in their place
export async function keepTakes(fresh, add) {
  for (const [id, l] of Object.entries(fresh)) takes[id] = add ? [...(takes[id] ?? []), ...l].slice(-MOST) : l;
  await save();
}

const rowsOf = (all) => Object.fromEntries(Object.entries(all).filter(([, l]) => l.length).map(([id, l]) => [id, l.map((t) => t.rows)]));
// Listens for his words, or only for one of them. vad: the microphone's
export async function spotter(vad, only = null) {
  await openEar();
  const all = only ? { [only]: takes[only] ?? [] } : takes, loud = Object.values(all).flat().map((t) => t.loud).sort((a, b) => a - b);
  return new Spotter(net, vad, rowsOf(all), USUAL / (loud[loud.length >> 1] ?? USUAL));
}

// How far a new recording is from others, the nearest first
export function compare(rows, among) {
  const far = (t) => match(rows.map((r) => t.map((u) => apart(u, r))), t.length).d;
  return Object.entries(rowsOf(among)).map(([id, l]) => ({ id, d: Math.min(...l.map(far)) })).sort((p, q) => p.d - q.d);
}

// Something that the app says, as rows. Null when it is so long that nobody would take it for one of his words
export function shapeOf({ pcm, sr }) {
  const x = Float32Array.from({ length: Math.floor((pcm.length * RATE) / sr) - 1 }, (_, i) => { const t = (i * sr) / RATE, k = Math.floor(t); return pcm[k] + (t - k) * ((pcm[k + 1] ?? 0) - pcm[k]); });
  const level = Array.from({ length: Math.floor(x.length / HOP) }, (_, i) => loudness(x, i * HOP, (i + 1) * HOP)), loud = Math.max(...level) * 0.08, a = level.findIndex((v) => v > loud) * HOP, b = (level.findLastIndex((v) => v > loud) + 1) * HOP;
  return a < 0 || b - a > 1.3 * RATE ? null : shape(x, a, b);
}
