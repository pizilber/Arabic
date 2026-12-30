// Turns a stretch of sound into numbers that say what was said rather than who said it or how. One row of 96 numbers
// for every 80 ms. A dependency-free port of Google's speech_embedding (Apache-2.0), the network behind openWakeWord.
// Its weights were trained further, so that a word next to a running tap gives the numbers that it gives in a quiet
// room: see vendor/ear/NOTICE. tests/unit/voice.test.mjs checks it against the numbers that came out of the training.
import { half } from '../recordings/wav.js';

export const RATE = 16000;
export const HOP = 160;
export const FFT = 512;
export const BANDS = 32;
export const SEES = 76;
export const STEP = 8; // each row looks at 76 frames of 10 ms, and the next one starts 8 frames later

// ---------- sound to picture: how loud each of 32 bands is, every 10 ms ----------
const window_ = Float64Array.from({ length: FFT }, (_, i) =>
  i < 56 || i >= 456 ? 0 : 0.5 * (1 - Math.cos((2 * Math.PI * (i - 56)) / 400)),
);
const LOG = Math.log(6.4) / 27;
const toMel = (f) => (f < 1000 ? (f * 3) / 200 : 15 + Math.log(f / 1000) / LOG);
const toHz = (m) => (m < 15 ? (m * 200) / 3 : 1000 * Math.exp((m - 15) * LOG));
const bands = (() => {
  const a = toMel(60);
  const z = toMel(3800);
  const at = Array.from({ length: BANDS + 2 }, (_, i) => toHz(a + ((z - a) * i) / (BANDS + 1)));
  return Array.from({ length: BANDS }, (_, i) => {
    const [lo, mid, hi] = at.slice(i, i + 3);
    const from = Math.ceil((lo * FFT) / RATE);
    const w = [];
    for (let k = from; (k * RATE) / FFT < hi; k++) {
      const f = (k * RATE) / FFT;
      w.push((Math.max(0, Math.min((f - lo) / (mid - lo), (hi - f) / (hi - mid))) * 2) / (hi - lo));
    }
    return { from, w };
  });
})();
const turn = Array.from({ length: FFT / 2 }, (_, i) => [
  Math.cos((2 * Math.PI * i) / FFT),
  -Math.sin((2 * Math.PI * i) / FFT),
]);
function fft(re, im) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= FFT; size <<= 1) {
    const h = size >> 1;
    const skip = FFT / size;
    for (let i = 0; i < FFT; i += size) {
      for (let k = 0; k < h; k++) {
        const [c, s] = turn[k * skip];
        const a = i + k;
        const b = a + h;
        const x = re[b] * c - im[b] * s;
        const y = re[b] * s + im[b] * c;
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}
// decibels, rows of 32. x: samples from -1 to 1
export function picture(x) {
  const rows = Math.max(0, Math.floor((x.length - FFT) / HOP) + 1);
  const out = new Float32Array(rows * BANDS);
  const re = new Float64Array(FFT);
  const im = new Float64Array(FFT);
  for (let t = 0; t < rows; t++) {
    for (let i = 0; i < FFT; i++) re[i] = x[t * HOP + i] * 32767 * window_[i];
    im.fill(0);
    fft(re, im);
    bands.forEach(({ from, w }, b) => {
      let s = 0;
      for (let k = 0; k < w.length; k++) s += w[k] * (re[from + k] ** 2 + im[from + k] ** 2);
      out[t * BANDS + b] = 10 * Math.log10(Math.max(s, 1e-3));
    });
  }
  return out;
}

// ---------- picture to numbers ----------
const act = (v) => (v > 0 ? v : v > -2 ? 0.2 * v : -0.4);
// "f": a point and its neighbours in frequency, "t": three moments. [channels in, channels out]. Between them the
// picture is halved, in time too or not
const PLAN = [
  ['f', 24, 24],
  ['t', 24, 24],
  'both',
  ['f', 24, 48],
  ['t', 48, 48],
  ['f', 48, 48],
  ['t', 48, 48],
  'bands',
  ['f', 48, 72],
  ['t', 72, 72],
  ['f', 72, 72],
  ['t', 72, 72],
  'both',
  ['f', 72, 96],
  ['t', 96, 96],
  ['f', 96, 96],
  ['t', 96, 96],
  'bands',
  ['f', 96, 96],
  ['t', 96, 96],
  ['f', 96, 96],
  ['t', 96, 96],
  'both',
  ['t', 96, 96],
];

// The inner loop in machine code, four numbers at a time: eight times as fast, so that a phone in the pocket keeps up.
// The source is voicenet.c
const CORE =
  'AGFzbQEAAAABDgFgCn9/f39/f39/f38AAg8BA2VudgZtZW1vcnkCAAIDAgEABAUBcAEBAQYIAX8BQYCIBAsHCQEFbGF5ZXIAAAq6BAG3BAUUfwF7AX8CewF9AkAgBEEBSA0AIAZBDGwhCiAAIAhBAnRqIQsgASAGQQJ0IgxqIQ0gACAIQQN0aiEOIAEgBkEDdGohDyAGIAVBAmoiEGxBAnQhEUEAIRIgBUEBSCETA0ACQCATDQAgEiAQbCEUQQAhFSAAIRYgCyEXIA4hGANAAkAgB0EBSA0AIAMgFSAUakEBaiAHbEECdGohGUEAIRogASEbIA0hHCAPIR0DQAJAAkAgBkEBTg0A/QwAAAAAAAAAAAAAAAAAAAAAIR4MAQtBACEIQQAhH/0MAAAAAAAAAAAAAAAAAAAAACIeISAgHiEhA0AgHiAYIAhq/QAAACAdIAhq/QAAAP3mAf3kASEeICAgFyAIav0AAAAgHCAIav0AAAD95gH95AEhICAhIBYgCGr9AAAAIBsgCGr9AAAA/eYB/eQBISEgCEEQaiEIIB9BBGoiHyAGSA0ACyAhICD95AEgHv3kASEeCyAZIBpBAnQiCGogHiAeIB79DQgJCgsMDQ4PAAECAwQFBgf95AEiHv0fASAe/R8AIAIgCGoqAgCSkiIiICIgIkPNzEw+lEPNzMy+ICJDAAAAwF4bICJDAAAAAF4bIAkbOAIAIBsgCmohGyAcIApqIRwgHSAKaiEdIBpBAWoiGiAHRw0ACwsgFiAMaiEWIBcgDGohFyAYIAxqIRggFUEBaiIVIAVHDQALCyAAIBFqIQAgCyARaiELIA4gEWohDiASQQFqIhIgBEcNAAsLCw==';
const ROOM = 65536; // bytes that belong to it, and so much is added at a time

export class VoiceNet {
  core = null;

  constructor(buffer) {
    const all = (this.all = half(new Uint16Array(buffer)));
    let at = 0;
    const take = (n) => all.subarray(at, (at += n));
    this.first = { w: take(24 * 9), b: take(24), g: take(24), o: take(24) };
    this.layers = PLAN.map((p) =>
      typeof p === 'string' ? { halve: p } : { kind: p[0], i: p[1], o: p[2], w: take(3 * p[1] * p[2]), b: take(p[2]) },
    );
    this.mean = take(96); // of ordinary speech
    if (at !== all.length) throw new Error('the weights of the voice network are corrupt');
  }

  static async load(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('the weights of the voice network did not load');
    return new VoiceNet(await r.arrayBuffer()).quicken();
  }

  // An old browser does not know this. Then the loop in "next" does it all
  async quicken() {
    try {
      const memory = new WebAssembly.Memory({ initial: 1 + Math.ceil((this.all.length * 4) / ROOM) });
      const { instance } = await WebAssembly.instantiate(
        Uint8Array.from(atob(CORE), (c) => c.charCodeAt(0)),
        { env: { memory } },
      );
      new Float32Array(memory.buffer, ROOM, this.all.length).set(this.all);
      this.core = { memory, layer: instance.exports.layer };
    } catch {
      this.core = null;
    }
    return this;
  }

  // One layer. first: where in x the first point of the first sum stands, far: how far the next two are
  quick({ w, b, i, o }, x, moments, W, first, far, last) {
    const { memory, layer } = this.core;
    const from = ROOM + this.all.length * 4;
    const to = from + x.length * 4;
    const n = moments * W * o;
    const lack = to + n * 4 - memory.buffer.byteLength;
    const at = (a) => ROOM + a.byteOffset - this.all.byteOffset;
    if (lack > 0) memory.grow(Math.ceil(lack / ROOM));
    new Float32Array(memory.buffer, from, x.length).set(x);
    const y = new Float32Array(memory.buffer, to, n).fill(0);
    layer(from + first * 4, at(w), at(b), to, moments, W - 2, i, o, far, last);
    return y.slice();
  }

  // Only the direction of a row counts, seen from the middle of ordinary speech
  unit(r) {
    let n = 0;
    for (let i = 0; i < r.length; i++) {
      r[i] -= this.mean[i];
      n += r[i] * r[i];
    }
    n = 1 / Math.max(1e-9, Math.sqrt(n));
    for (let i = 0; i < r.length; i++) r[i] *= n;
    return r;
  }

  // The whole of a picture at once
  run(pic, rows) {
    return this.next({}, pic, rows);
  }

  // Endless sound, a few rows at a time. state: an empty object at first. What a layer still needs of the rows before
  // is kept in it.
  // pic: rows of 32. Returns the rows of 96 that are complete with them. x is laid out [moment][band, with an empty one
  // at each end][channel]
  next(state, pic, rows) {
    let F = BANDS;
    let C = 24;
    let W = F + 2;
    let T, x;
    // the rows that were kept, and the new ones after them
    const join = (key, y, n, size) => {
      const old = state[key] ?? new Float32Array(0);
      const all = new Float32Array(old.length + n * size);
      all.set(old);
      all.set(y.subarray(0, n * size), old.length);
      return all;
    };
    {
      const { w, b, g, o } = this.first;
      const now = new Float32Array(rows * W);
      for (let t = 0; t < rows; t++) for (let f = 0; f < F; f++) now[t * W + f + 1] = pic[t * F + f];
      const p = join('first', now, rows, W);
      const n = p.length / W;
      state.first = p.slice(Math.max(0, n - 2) * W);
      T = Math.max(0, n - 2);
      x = new Float32Array(T * W * C);
      for (let t = 0; t < T; t++) {
        for (let f = 0; f < F; f++) {
          for (let c = 0, q = (t * W + f + 1) * C; c < C; c++) {
            let s = b[c];
            for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) s += w[c * 9 + k * 3 + j] * p[(t + k) * W + f + j];
            x[q + c] = act((s > 0 ? s : 0) * g[c] + o[c]);
          }
        }
      }
    }
    this.layers.forEach((l, key) => {
      if (l.halve) {
        const both = l.halve === 'both';
        if (both) {
          x = join(key, x, T, W * C);
          T = x.length / (W * C);
          state[key] = T % 2 ? x.slice((T - 1) * W * C) : null;
        }
        const T2 = both ? T >> 1 : T;
        const F2 = F >> 1;
        const W2 = F2 + 2;
        const y = new Float32Array(T2 * W2 * C);
        const d = W * C;
        for (let t = 0; t < T2; t++) {
          for (let f = 0; f < F2; f++) {
            const q = (t * W2 + f + 1) * C;
            const a = ((both ? 2 * t : t) * W + 2 * f + 1) * C;
            for (let c = 0; c < C; c++) {
              let m = Math.max(x[a + c], x[a + C + c]);
              if (both) m = Math.max(m, x[a + d + c], x[a + d + C + c]);
              y[q + c] = m;
            }
          }
        }
        x = y;
        T = T2;
        F = F2;
        W = W2;
        return;
      }
      const { w, b, i, o } = l;
      const freq = l.kind === 'f';
      const last = l === this.layers.at(-1);
      if (!freq) {
        x = join(key, x, T, W * i);
        T = x.length / (W * i);
        state[key] = x.slice(Math.max(0, T - 2) * W * i);
      }
      const T2 = freq ? T : Math.max(0, T - 2);
      const d = freq ? i : W * i;
      const y = this.core ? this.quick(l, x, T2, W, freq ? 0 : i, d, last) : new Float32Array(T2 * W * o);
      if (!this.core) {
        for (let t = 0; t < T2; t++) {
          for (let f = 0; f < F; f++) {
            const a0 = (t * W + f + (freq ? 0 : 1)) * i;
            const a1 = a0 + d;
            const a2 = a1 + d;
            const q = (t * W + f + 1) * o;
            for (let c = 0, p = 0; c < o; c++, p += 3 * i) {
              const p1 = p + i;
              const p2 = p1 + i;
              let s = b[c];
              let s1 = 0;
              for (let k = 0; k < i; k += 2) {
                s += w[p + k] * x[a0 + k] + w[p1 + k] * x[a1 + k] + w[p2 + k] * x[a2 + k];
                s1 += w[p + k + 1] * x[a0 + k + 1] + w[p1 + k + 1] * x[a1 + k + 1] + w[p2 + k + 1] * x[a2 + k + 1];
              }
              s += s1;
              y[q + c] = last ? s : act(s);
            }
          }
        }
      }
      x = y;
      T = T2;
      C = o;
    });
    return Array.from({ length: T }, (_, t) => x.slice((t * W + 1) * C, (t * W + 2) * C));
  }
}
