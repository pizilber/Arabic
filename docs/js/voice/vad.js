// On-device speech detection: a dependency-free port of Silero VAD v6 (16 kHz, MIT).
// STFT, four convolutions, one LSTM cell, one probability per 32 ms frame.
// tests/unit/voice.test.mjs checks it against reference output from the original ONNX model.

const N = 512;
const CTX = 64;
const FRAMES = 4;
const BINS = 129;

const LAYERS = [
  ['stft', 258 * 256],
  ['c1w', 128 * 129 * 3],
  ['c1b', 128],
  ['c2w', 64 * 128 * 3],
  ['c2b', 64],
  ['c3w', 64 * 64 * 3],
  ['c3b', 64],
  ['c4w', 128 * 64 * 3],
  ['c4b', 128],
  ['wih', 512 * 128],
  ['bih', 512],
  ['whh', 512 * 128],
  ['bhh', 512],
  ['fw', 128],
  ['fb', 1],
];

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

// 1-D convolution, kernel 3, padding 1, then ReLU. x is laid out [channel][time]
function conv3(x, inCh, inT, w, b, outCh, stride) {
  const outT = Math.floor((inT - 1) / stride) + 1;
  const y = new Float32Array(outCh * outT);
  for (let o = 0; o < outCh; o++) {
    const wo = o * inCh * 3;
    for (let t = 0; t < outT; t++) {
      const c = t * stride;
      let s = b[o];
      for (let i = 0; i < inCh; i++) {
        const wi = wo + i * 3;
        const xi = i * inT;
        if (c > 0) s += w[wi] * x[xi + c - 1];
        s += w[wi + 1] * x[xi + c];
        if (c + 1 < inT) s += w[wi + 2] * x[xi + c + 1];
      }
      y[o * outT + t] = s > 0 ? s : 0;
    }
  }
  return { y, t: outT };
}

export class Vad {
  static FRAME = N;

  constructor(buffer) {
    const all = new Float32Array(buffer);
    let at = 0;
    for (const [name, len] of LAYERS) {
      this[name] = all.subarray(at, at + len);
      at += len;
    }
    if (at !== all.length) throw new Error('speech detection weights are corrupt');
    this.reset();
  }

  static async load(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('speech detection weights did not load');
    return new Vad(await r.arrayBuffer());
  }

  reset() {
    this.h = new Float32Array(128);
    this.c = new Float32Array(128);
    this.ctx = new Float32Array(CTX);
  }

  // Takes 512 samples at 16 kHz, returns the probability that they contain speech
  prob(chunk) {
    const x = new Float32Array(CTX + N + 64);
    x.set(this.ctx, 0);
    x.set(chunk, CTX);
    for (let i = 0; i < 64; i++) x[CTX + N + i] = x[CTX + N - 2 - i];
    this.ctx = chunk.slice(N - CTX);

    const mag = new Float32Array(BINS * FRAMES);
    for (let f = 0; f < BINS; f++) {
      const re = f * 256;
      const im = (f + BINS) * 256;
      for (let t = 0; t < FRAMES; t++) {
        const o = t * 128;
        let a = 0;
        let b = 0;
        for (let k = 0; k < 256; k++) {
          const v = x[o + k];
          a += this.stft[re + k] * v;
          b += this.stft[im + k] * v;
        }
        mag[f * FRAMES + t] = Math.sqrt(a * a + b * b);
      }
    }

    let r = conv3(mag, 129, FRAMES, this.c1w, this.c1b, 128, 1);
    r = conv3(r.y, 128, r.t, this.c2w, this.c2b, 64, 2);
    r = conv3(r.y, 64, r.t, this.c3w, this.c3b, 64, 2);
    r = conv3(r.y, 64, r.t, this.c4w, this.c4b, 128, 1);
    const e = r.y;

    const g = new Float32Array(512);
    for (let i = 0; i < 512; i++) {
      let s = this.bih[i] + this.bhh[i];
      const w = i * 128;
      for (let j = 0; j < 128; j++) s += this.wih[w + j] * e[j] + this.whh[w + j] * this.h[j];
      g[i] = s;
    }
    let z = this.fb[0];
    for (let i = 0; i < 128; i++) {
      const c = sigmoid(g[128 + i]) * this.c[i] + sigmoid(g[i]) * Math.tanh(g[256 + i]);
      const h = sigmoid(g[384 + i]) * Math.tanh(c);
      this.c[i] = c;
      this.h[i] = h;
      if (h > 0) z += this.fw[i] * h;
    }
    return sigmoid(z);
  }
}
