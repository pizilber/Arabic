// Finds his words in the endless sound of the microphone. It does not wait for silence, because next to a running tap there is none:
// twelve times a second it asks whether what was just heard ends like one of his recordings, from its beginning to its end.
// The numbers here were set on recordings of ten people who had no part in the training of the network, with a real tap: see ear/measure.mjs
import { picture, HOP, FFT, BANDS, SEES, STEP } from './voicenet.js';
import { Vad } from './vad.js';

export const FLOOR = 51; // decibels, for a voice at the usual loudness. What is softer counts as silence, in his recordings and now alike
export const USUAL = 0.05; // that loudness
const FRAME = Vad.FRAME, KEEP = 24, LONG = 120; // rows and frames that are remembered: two and four seconds
const LIMIT = 0.36, NOISY = 0.14; // how far a word may be from his recordings, and how much further when the background is loud
const CLEAR = 0.3, SOON = 2, LATE = 6; // so near that there is nothing to wait for. Otherwise so many rows are waited, when he is silent, and when he still speaks
const AKIN = 0.65; // so near to his recordings that something can be that word, when he can hardly mean the one that is nearer
const SAME = 1.35, TWIN = 0.35; // how much nearer a word must be to his recordings than to what the app has just said, unless that is the same word
const middle = (k) => ((k * STEP + SEES / 2) * HOP + FFT / 2) / FRAME, row = (f) => ((f * FRAME - FFT / 2) / HOP - SEES / 2) / STEP; // of row k, in frames, and back
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Spotter {
  heard = 0; // frames so far
  p = []; // for each of the last frames, how likely it holds speech, and how loud it is
  levels = [];
  loud = 0.004;
  rest = new Float32Array(0); // samples that wait for a whole window
  pic = []; // and rows of the picture that wait for a whole step
  state = {};
  k = -1; // the number of the last row
  used = -1; // the last row that has been part of an answer
  dip = null; // a word that is coming closer
  others = []; // what the app has just said
  said = []; // and how near the last rows come to it

  // words: { id: [recording, …] }, each recording a list of rows. gain: what brings his voice to the usual loudness
  constructor(net, vad, words, gain = 1) {
    Object.assign(this, { net, vad, gain, first: gain, voice: (USUAL / gain) ** 2 });
    this.words = Object.entries(words).flatMap(([id, l]) => l.map((rows) => ({ id, rows, cost: [] })));
  }

  // What the app has just said, as rows like those of his recordings. He may well say it after the app, and that is no command
  against(list) {
    this.others = list.filter((rows) => this.words.every((w) => nearest(rows, w.rows) > TWIN)).map((rows) => ({ rows, cost: [] }));
    this.said = [];
  }

  // Forget what is in the air, because it was the app itself: a word counts only when it begins from now on, give or take a row
  clear() { this.used = row(this.heard) - 1; this.dip = null; }

  // frame: 512 samples. deaf: it is the app that speaks. as: { word: another one }, for words that he can hardly mean now. What sounds like
  // both is the other one. Returns { id, d } for one of his words, { near } for something like one, or null. by: the word that was nearer
  push(frame, deaf = false, as = null) {
    let s = 0;
    for (let i = 0; i < FRAME; i++) s += frame[i] * frame[i];
    s /= FRAME;
    this.level = Math.sqrt(s);
    this.loud = Math.max(this.level, this.loud * 0.995);
    this.lift = clamp(0.06 / this.loud, 1, 10);
    const p = this.vad.prob(this.lift === 1 ? frame : frame.map((v) => v * this.lift));
    this.p.push(p);
    this.levels.push(this.level);
    if (this.p.length > LONG) { this.p.shift(); this.levels.shift(); }
    this.heard++;
    if (deaf) this.clear();
    // he may stand closer today, or have another earphone
    if (p > 0.7 && !deaf) { this.voice += (s - this.voice) * 0.03; this.gain = clamp(USUAL / Math.sqrt(this.voice), this.first / 4, this.first * 4); }
    const x = new Float32Array(this.rest.length + FRAME);
    x.set(this.rest);
    for (let i = 0; i < FRAME; i++) x[this.rest.length + i] = frame[i] * this.gain;
    const n = Math.max(0, Math.floor((x.length - FFT) / HOP) + 1);
    if (n) this.pic.push(...picture(x.subarray(0, (n - 1) * HOP + FFT)));
    this.rest = x.slice(n * HOP);
    const ready = Math.floor(this.pic.length / BANDS / STEP) * STEP;
    if (!ready) return null;
    let out = null;
    for (const r of this.net.next(this.state, Float32Array.from(this.pic.splice(0, ready * BANDS), (v) => Math.max(v, FLOOR) / 10 + 2), ready)) out = this.row(this.net.unit(r), as) ?? out;
    return deaf ? null : out;
  }

  // How loud it is when nobody speaks: three out of four moments are louder
  get still() { return [...this.levels].sort((a, b) => a - b)[this.levels.length >> 2] ?? 0; }

  // And next to his voice: 0 in a quiet room, 1 beside an open tap
  get noise() { return clamp((this.still * this.gain - 0.08 * USUAL) / (0.4 * USUAL), 0, 1); }

  row(r, as) {
    const best = new Map(), keep = (l, x) => { l.push(x); if (l.length > KEEP) l.shift(); }, near = (w) => { keep(w.cost, w.rows.map((t) => apart(t, r))); return match(w.cost, w.rows.length); };
    this.k++;
    keep(this.said, Math.min(9, ...this.others.map((w) => near(w).d)));
    for (const w of this.words) {
      const { d, n } = near(w);
      if (!(best.get(w.id)?.d <= d)) best.set(w.id, { id: w.id, d, from: this.k - n + 1, k: this.k });
    }
    const meant = (w) => (best.get(as?.[w.id])?.d < AKIN ? { ...w, id: as[w.id], by: w.id } : w), l = [...best.values()].map(meant).sort((p, q) => p.d - q.d);
    const [a] = l, b = l.find((w) => w.id !== a.id), limit = LIMIT + NOISY * this.noise;
    if (!a) return null;
    if (a.d < limit + 0.07 && a.from > this.used && a.d < (b?.d ?? 9) * 0.92 && !(this.dip?.d <= a.d)) this.dip = { ...a, limit };
    const w = this.dip;
    if (!w) return null;
    // As close as can be: it counts as soon as he is silent. Otherwise it may be a piece of a longer word, which comes closer once it is complete
    const silent = (n) => this.p.slice(-n).every((v) => v < 0.5);
    if (this.k < w.k + (w.d > CLEAR ? (silent(4) ? SOON : LATE) : silent(2) ? 0 : LATE)) return null;
    this.dip = null;
    if (!this.alone(w)) return null;
    this.used = w.k + 2; // the last row stands some way before the end of the word, and the next one cannot begin earlier
    if (Math.min(...this.said.slice(w.k - this.k - 3)) < SAME * w.d) return null;
    return w.d < w.limit ? w : { near: w.id, d: w.d, by: w.by };
  }

  // The frames of a word: its first row is centred on its beginning, and the last one some way before its end
  span({ from, k }) { return [middle(from) - 2, middle(k) + 8]; }

  // Was it a word by itself, and not a piece of something longer?
  alone(w) {
    const [a, z] = this.span(w), zero = this.heard - this.p.length;
    const part = (s, e) => this.p.slice(clamp(Math.round(s) - zero, 0, LONG), clamp(Math.round(e) - zero, 0, LONG)), mean = (l) => (l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0);
    return mean(part(a - 8, a)) < 0.7 && mean(part(z + 2, this.heard)) < 0.7 && mean(part(a, z)) > (w.d < 0.2 ? 0.1 : 0.25); // and a voice, not only water
  }
}

// 0 the same, about 1 nothing in common
export const apart = (t, r) => { let c = 1; for (let i = 0; i < r.length; i++) c -= t[i] * r[i]; return c; };
// The nearest that a recording comes anywhere in other rows
function nearest(other, rows) {
  const cost = other.map((r) => rows.map((t) => apart(t, r)));
  return Math.min(...cost.map((_, i) => match(cost.slice(0, i + 1), rows.length).d));
}

// The best way to lay a recording of n rows over the last moments, which may be faster or slower. cost: for each moment the distance to
// every row of the recording. Returns the distance and how many moments it took
export function match(cost, n) {
  const least = Math.max(1, Math.floor(n * 0.6)), most = Math.min(cost.length, Math.ceil(n * 1.7));
  let col = new Float64Array(n + 1).fill(1e9), best = { d: 9, n: 1 };
  col[0] = 0;
  // backwards, from the end of both. So all beginnings are tried in one pass
  for (let j = 1; j <= most; j++) {
    const c = cost[cost.length - j], next = new Float64Array(n + 1).fill(1e9);
    for (let i = 1; i <= n; i++) { const v = c[n - i]; next[i] = Math.min(col[i - 1] + 2 * v, col[i] + v, next[i - 1] + v); }
    col = next;
    if (j >= least && col[n] / (n + j) < best.d) best = { d: col[n] / (n + j), n: j };
  }
  return best;
}
