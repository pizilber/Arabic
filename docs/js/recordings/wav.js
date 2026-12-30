// Pure audio helpers: WAV in and out, loudness, cutting a batch recording into clips.

export function decodeAudio(bytes, mime = '') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  if (b.length > 44 && tag(0) === 'RIFF' && tag(8) === 'WAVE') {
    let o = 12;
    let sr = 24000;
    let ch = 1;
    let bits = 16;
    let fmt = 1;
    while (o + 8 <= b.length) {
      const id = tag(o);
      let size = dv.getUint32(o + 4, true);
      if (id === 'fmt ') {
        fmt = dv.getUint16(o + 8, true);
        ch = dv.getUint16(o + 10, true);
        sr = dv.getUint32(o + 12, true);
        bits = dv.getUint16(o + 22, true);
      } else if (id === 'data') {
        // streamed WAVs carry a placeholder size
        size = Math.min(size, b.length - o - 8);
        return { sr, pcm: toFloat(dv, o + 8, size, bits, ch, fmt) };
      }
      o += 8 + size + (size & 1);
    }
    throw new Error('WAV without data');
  }
  const m = /rate=(\d+)/.exec(mime);
  return { sr: m ? +m[1] : 24000, pcm: toFloat(dv, 0, b.length, 16, 1, 1) };
}

function toFloat(dv, off, size, bits, ch, fmt) {
  const step = (bits / 8) * ch;
  const n = Math.floor(size / step);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = off + i * step;
    out[i] =
      fmt === 3 ? dv.getFloat32(p, true) : bits === 16 ? dv.getInt16(p, true) / 32768 : (dv.getUint8(p) - 128) / 128;
  }
  return out;
}

export function encodeWav(pcm, sr) {
  const out = new ArrayBuffer(44 + pcm.length * 2);
  const dv = new DataView(out);
  const str = (o, s) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  dv.setUint32(4, 36 + pcm.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  str(36, 'data');
  dv.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return out;
}

export function toBase64(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(s) {
  const bin = atob(s);
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

// RMS per 10 ms and a threshold between room tone and speech
function envelope(pcm, sr) {
  const hop = Math.round(sr / 100);
  const n = Math.floor(pcm.length / hop);
  const e = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    for (let i = f * hop, z = i + hop; i < z; i++) s += pcm[i] * pcm[i];
    e[f] = Math.sqrt(s / hop);
  }
  const sorted = Float32Array.from(e).sort();
  const hi = sorted[Math.floor(n * 0.95)] || 0;
  const lo = sorted[Math.floor(n * 0.05)] || 0;
  return { hop, e, hi, thr: Math.max(hi * 0.035, Math.min(lo * 2.5, hi * 0.12), 5e-4) };
}

// Stretches of speech as [first frame, last frame + 1]; a lone click shorter than 40 ms is not speech
function voiced({ e, thr }) {
  const runs = [];
  let a = -1;
  for (let f = 0; f <= e.length; f++) {
    const on = f < e.length && e[f] > thr;
    if (on && a < 0) a = f;
    if (!on && a >= 0) {
      if (f - a >= 4) runs.push([a, f]);
      a = -1;
    }
  }
  return runs;
}

// Cuts one recording of n texts, read with long pauses between them, into n sample ranges.
// letters: length of each text. Returns null when the cut is not clear-cut.
export function splitRecording(pcm, sr, letters) {
  const n = letters.length;
  const env = envelope(pcm, sr);
  const runs = voiced(env);
  if (env.hi < 0.002 || !runs.length) return null;
  const gaps = [];
  for (let i = 1; i < runs.length; i++) gaps.push({ i, len: runs[i][0] - runs[i - 1][1] });
  const byLen = [...gaps].sort((x, y) => y.len - x.len);
  const cuts = byLen.slice(0, n - 1);
  const rest = byLen[n - 1];
  if (cuts.length < n - 1) return null;
  if (n > 1) {
    const least = cuts[n - 2].len;
    if (least < 45 || (rest && rest.len > least * 0.72)) return null;
  }
  const at = cuts.map((c) => c.i).sort((x, y) => x - y);
  const parts = [];
  const from = [0, ...at];
  const to = [...at, runs.length];
  for (let k = 0; k < n; k++) parts.push([runs[from[k]][0], runs[to[k] - 1][1]]);
  // speaking pace must be roughly even, or two texts were merged or one was cut in half
  if (n > 1) {
    const pace = parts.map(([a, b], k) => (b - a) / (letters[k] + 4));
    const mid = [...pace].sort((x, y) => x - y)[Math.floor(n / 2)];
    if (pace.some((p, k) => p < mid * (letters[k] > 8 ? 0.42 : 0.2) || p > mid * 2.4)) return null;
  }
  return parts.map(([a, b]) => [Math.max(0, (a - 7) * env.hop), Math.min(pcm.length, (b + 14) * env.hop)]);
}

// Copies a range, evens out loudness, and fades the edges so clips do not click
export function polish(pcm, sr, [a, b]) {
  const x = pcm.slice(a, b);
  const { e, thr } = envelope(x, sr);
  let s = 0;
  let k = 0;
  let peak = 0;
  for (const v of e) {
    if (v > thr) {
      s += v * v;
      k++;
    }
  }
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const rms = k ? Math.sqrt(s / k) : 0;
  const g = rms ? Math.min(Math.max(0.11 / rms, 0.3), 6, 0.97 / Math.max(peak, 1e-6)) : 1;
  const fade = Math.min(Math.round(sr * 0.012), x.length >> 1);
  for (let i = 0; i < x.length; i++) x[i] *= g * Math.min(1, i / fade, (x.length - 1 - i) / fade);
  return x;
}

// Short cues. notes: [frequency, start, length] in seconds
export function chime(notes, sr = 24000, vol = 0.16) {
  const total = Math.max(...notes.map(([, t, d]) => t + d)) + 0.05;
  const x = new Float32Array(Math.round(total * sr));
  for (const [f, t, d] of notes) {
    const o = Math.round(t * sr);
    const n = Math.round(d * sr);
    for (let i = 0; i < n; i++) {
      const u = i / sr;
      const env = Math.min(1, u / 0.012) * Math.exp((-4.2 * i) / n) * Math.min(1, (n - i) / (0.02 * sr));
      x[o + i] += vol * env * (Math.sin(2 * Math.PI * f * u) + 0.28 * Math.sin(4 * Math.PI * f * u));
    }
  }
  return x;
}

// Barely audible noise bed. Keeps the page counted as "playing" while the screen is locked
export function noiseBed(sec = 12, sr = 8000, level = 7e-4) {
  const x = new Float32Array(sec * sr);
  let r = 1234567;
  for (let i = 0; i < x.length; i++) {
    r = (r * 1103515245 + 12345) & 0x7fffffff;
    x[i] = (r / 0x3fffffff - 1) * level;
  }
  return x;
}

// Numbers that are kept in two bytes each
export function half(h) {
  return Float32Array.from(h, (v) => {
    const e = (v >> 10) & 31;
    const m = v & 1023;
    return (v & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24);
  });
}
