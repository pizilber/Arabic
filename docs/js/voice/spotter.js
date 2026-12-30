// Finds his words in the endless sound of the microphone. It does not wait for silence, because next to a running tap
// there is none: twelve times a second it asks whether what was just heard ends like one of his recordings, from its
// beginning to its end.
//
// The way of a sound: a frame (32 ms, 512 samples) -> rows of a picture (10 ms each) -> rows of 96 numbers (80 ms each,
// voicenet.js), which are laid over the rows of his recordings (match). The smaller the distance d, the more it sounds
// like that word.
// The numbers here were set on recordings of ten people who had no part in the training of the network, with a real
// tap: see ear/measure.mjs.
import { Vad } from './vad.js';
import { BANDS, FFT, HOP, SEES, STEP, picture } from './voicenet.js';

// In decibels, for a voice at the usual loudness. What is softer counts as silence, in his recordings and now alike
const FLOOR = 51;
export const USUAL = 0.05; // that loudness
const FRAME = Vad.FRAME;
const KEEP = 24; // rows that are remembered: two seconds
const LONG = 120; // frames that are remembered: four seconds
const LIMIT = 0.36; // how far a word may be from his recordings …
const NOISY = 0.14; // … and how much further when the background is loud
const CLEAR = 0.3; // so near that there is nothing to wait for
const SOON = 2; // otherwise so many rows are waited when he is silent …
const LATE = 6; // … and when he still speaks
// So near to his recordings that something can be that word, when he can hardly mean the one that is nearer
const AKIN = 0.65;
const SAME = 1.35; // how much nearer a word must be to his recordings than to what the app has just said …
const TWIN = 0.35; // … unless that is the same word

// Rows and frames: in which frame row k has its middle, and which row that frame belongs to
const middle = (k) => ((k * STEP + SEES / 2) * HOP + FFT / 2) / FRAME;
const rowAt = (frame) => ((frame * FRAME - FFT / 2) / HOP - SEES / 2) / STEP;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mean = (l) => (l.length ? l.reduce((x, y) => x + y, 0) / l.length : 0);

export class Spotter {
  heard = 0; // frames so far
  p = []; // for each of the last frames, how likely it holds speech …
  levels = []; // … and how loud it is
  level = 0; // of this frame
  loud = 0.004;
  lift = 1; // what makes a soft voice loud enough for the detector
  rest = new Float32Array(0); // samples that wait for a whole window
  pic = []; // rows of the picture that wait for a whole step
  state = {}; // of the network
  k = -1; // the number of the last row
  used = -1; // the last row that has been part of an answer
  coming = null; // a word that is coming closer
  others = []; // what the app has just said
  said = []; // and how near the last rows come to it

  /**
   * words: { id: [recording, …] }, each recording a list of rows. gain: what brings his voice to the usual loudness.
   */
  constructor(net, vad, words, gain = 1) {
    Object.assign(this, { net, vad, gain, first: gain, voice: (USUAL / gain) ** 2 });
    this.words = Object.entries(words).flatMap(([id, l]) => l.map((rows) => ({ id, rows, cost: [] })));
  }

  /**
   * What the app has just said, as rows like those of his recordings. He may well say it after the app, and that is no
   * command.
   */
  against(list) {
    const isHis = (rows) => this.words.some((w) => nearest(rows, w.rows) <= TWIN);
    this.others = list.filter((rows) => !isHis(rows)).map((rows) => ({ rows, cost: [] }));
    this.said = [];
  }

  /**
   * frame: 512 samples. deaf: it is the app that speaks. as: { word: another one }, for words that he can hardly mean
   * now. What sounds like both is the other one. Returns { id, d } for one of his words, { near, d } for something like
   * one, or null. by: the word that was nearer.
   */
  push(frame, deaf = false, as = null) {
    this.listen(frame, deaf);
    // Forget what is in the air when it was the app itself: a word counts only when it begins from now on, give or take
    // a row
    if (deaf) {
      this.used = rowAt(this.heard) - 1;
      this.coming = null;
    }
    let out = null;
    for (const r of this.rowsOf(frame)) out = this.judge(this.net.unit(r), as) ?? out;
    return deaf ? null : out;
  }
  // Is there a voice, and how loud is it?
  listen(frame, deaf) {
    let s = 0;
    for (let i = 0; i < FRAME; i++) s += frame[i] * frame[i];
    s /= FRAME;
    this.level = Math.sqrt(s);
    this.loud = Math.max(this.level, this.loud * 0.995);
    this.lift = clamp(0.06 / this.loud, 1, 10);
    const p = this.vad.prob(this.lift === 1 ? frame : frame.map((v) => v * this.lift));
    this.p.push(p);
    this.levels.push(this.level);
    if (this.p.length > LONG) {
      this.p.shift();
      this.levels.shift();
    }
    this.heard++;
    // he may stand closer today, or have another earphone
    if (p > 0.7 && !deaf) {
      this.voice += (s - this.voice) * 0.03;
      this.gain = clamp(USUAL / Math.sqrt(this.voice), this.first / 4, this.first * 4);
    }
  }
  // The rows of numbers that are complete with this frame
  rowsOf(frame) {
    const x = new Float32Array(this.rest.length + FRAME);
    x.set(this.rest);
    for (let i = 0; i < FRAME; i++) x[this.rest.length + i] = frame[i] * this.gain;
    const n = Math.max(0, Math.floor((x.length - FFT) / HOP) + 1);
    if (n) this.pic.push(...picture(x.subarray(0, (n - 1) * HOP + FFT)));
    this.rest = x.slice(n * HOP);
    const ready = Math.floor(this.pic.length / BANDS / STEP) * STEP;
    if (!ready) return [];
    return this.net.next(this.state, forNet(this.pic.splice(0, ready * BANDS)), ready);
  }

  /** How loud it is when nobody speaks: three out of four moments are louder. */
  get still() {
    return [...this.levels].sort((a, b) => a - b)[this.levels.length >> 2] ?? 0;
  }
  /** And next to his voice: 0 in a quiet room, 1 beside an open tap. */
  get noise() {
    return clamp((this.still * this.gain - 0.08 * USUAL) / (0.4 * USUAL), 0, 1);
  }

  // One more row: has a word just ended here?
  judge(row, as) {
    const near = this.measure(row, as);
    this.consider(near);
    const w = this.coming;
    if (!w || this.mayComeCloser(w)) return null;
    this.coming = null;
    if (!this.alone(w)) return null;
    // the last row stands some way before the end of the word, and the next one cannot begin earlier
    this.used = w.k + 2;
    if (Math.min(...this.said.slice(w.k - this.k - 3)) < SAME * w.d) return null; // he repeats what the app has said
    return w.d < w.limit ? w : { near: w.id, d: w.d, by: w.by };
  }
  // How near each of his words is, the nearest first: { id, d, from: the row with which it begins, k: this row }
  measure(row, as) {
    this.k++;
    this.said = [...this.said, Math.min(9, ...this.others.map((w) => lay(w, row).d))].slice(-KEEP);
    const best = new Map();
    for (const w of this.words) {
      const { d, n } = lay(w, row);
      if (!(best.get(w.id)?.d <= d)) best.set(w.id, { id: w.id, d, from: this.k - n + 1, k: this.k });
    }
    const meant = (w) => (best.get(as?.[w.id])?.d < AKIN ? { ...w, id: as[w.id], by: w.id } : w);
    return [...best.values()].map(meant).sort((a, b) => a.d - b.d);
  }
  // Keeps the nearest word, if it is near enough, clearly nearer than another one, and nearer than it was before
  consider(list) {
    const [a] = list;
    if (!a) return;
    const other = list.find((w) => w.id !== a.id)?.d ?? 9;
    const limit = LIMIT + NOISY * this.noise;
    const good = a.d < limit + 0.07 && a.d < other * 0.92 && a.from > this.used;
    if (good && !(this.coming?.d <= a.d)) this.coming = { ...a, limit };
  }
  // As close as can be: it counts as soon as he is silent. Otherwise it may be a piece of a longer word, which comes
  // closer once it is complete
  mayComeCloser(w) {
    const silent = (n) => this.p.slice(-n).every((v) => v < 0.5);
    let wait = LATE;
    if (w.d <= CLEAR && silent(2)) wait = 0;
    else if (w.d > CLEAR && silent(4)) wait = SOON;
    return this.k < w.k + wait;
  }

  /** The frames of a word: its first row is centred on its beginning, and the last one some way before its end. */
  span({ from, k }) {
    return [middle(from) - 2, middle(k) + 8];
  }
  // Was it a word by itself, and not a piece of something longer? And a voice, not only water?
  alone(w) {
    const [a, z] = this.span(w);
    const zero = this.heard - this.p.length;
    const at = (frame) => clamp(Math.round(frame) - zero, 0, LONG);
    const voice = (from, to) => mean(this.p.slice(at(from), at(to)));
    if (voice(a - 8, a) >= 0.7 || voice(z + 2, this.heard) >= 0.7) return false;
    return voice(a, z) > (w.d < 0.2 ? 0.1 : 0.25);
  }
}

/** A picture in the form that the network was trained with. */
export const forNet = (pic) => Float32Array.from(pic, (v) => Math.max(v, FLOOR) / 10 + 2);

/** How far two rows are apart: 0 the same, about 1 nothing in common. */
export function apart(t, r) {
  let c = 1;
  for (let i = 0; i < r.length; i++) c -= t[i] * r[i];
  return c;
}
// Lays a recording over the last rows, of which "row" is the newest
function lay(w, row) {
  w.cost.push(w.rows.map((t) => apart(t, row)));
  if (w.cost.length > KEEP) w.cost.shift();
  return match(w.cost, w.rows.length);
}
/** The distance between two whole recordings. */
export const between = (rows, other) =>
  match(
    rows.map((r) => other.map((u) => apart(u, r))),
    other.length,
  ).d;
// The nearest that a recording comes anywhere in other rows
function nearest(other, rows) {
  const cost = other.map((r) => rows.map((t) => apart(t, r)));
  return Math.min(...cost.map((_, i) => match(cost.slice(0, i + 1), rows.length).d));
}

// The best way to lay a recording of n rows over the last moments, which may be faster or slower. cost: for each moment
// the distance to every row of the recording. Returns the distance d and how many moments it took, n
function match(cost, n) {
  const least = Math.max(1, Math.floor(n * 0.6));
  const most = Math.min(cost.length, Math.ceil(n * 1.7));
  let best = { d: 9, n: 1 };
  let col = new Float64Array(n + 1).fill(1e9);
  col[0] = 0;
  // backwards, from the end of both. So all beginnings are tried in one pass
  for (let j = 1; j <= most; j++) {
    const c = cost[cost.length - j];
    const next = new Float64Array(n + 1).fill(1e9);
    for (let i = 1; i <= n; i++) {
      const v = c[n - i];
      next[i] = Math.min(col[i - 1] + 2 * v, col[i] + v, next[i - 1] + v);
    }
    col = next;
    const d = col[n] / (n + j);
    if (j >= least && d < best.d) best = { d, n: j };
  }
  return best;
}
