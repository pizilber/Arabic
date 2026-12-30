// One spoken question in the sound of the microphone: it begins with his voice, and is over after a moment of silence.
import { encodeWav } from '../recordings/wav.js';
import { Vad } from './vad.js';

const FRAME_MS = 32;
const LEAD = 16; // frames that are kept from before he was noticed: half a second
const SHORTEST = 160; // milliseconds with a voice. Anything shorter was only a noise

export class Utterance {
  level = 0; // how loud it is now, for the picture
  speaking = false;
  hits = []; // for the last frames: was there a voice?
  loud = 0.004;
  time = 0; // milliseconds so far, of silence in a row, and with a voice
  quiet = 0;
  voiced = 0;
  from = 0; // the frame with which the question begins
  top = { prob: 0, level: 0 };

  /**
   * kept: frames from before. wait: how long he may take to begin. end: the silence after which it is over. max: the
   * longest question.
   */
  constructor(vad, kept, { wait = 9000, end = 1250, max = 20000 } = {}) {
    Object.assign(this, { vad, kept, wait, end, max });
  }

  /** frame: 512 samples. Returns nothing as long as it goes on, and at the end { spoke, wav, sec, level }. */
  push(frame, level) {
    this.time += FRAME_MS;
    this.loud = Math.max(level, this.loud * 0.995);
    const gain = Math.min(10, Math.max(1, 0.06 / this.loud));
    const p = this.vad.prob(gain === 1 ? frame : frame.map((v) => v * gain));
    this.kept.push(frame);
    this.level = level * gain;
    this.top = { prob: Math.max(this.top.prob, p), level: Math.max(this.top.level, level) };
    this.hits.push(p > 0.5 ? 1 : 0);
    if (this.hits.length > 6) this.hits.shift();
    return this.speaking ? this.goOn(p) : this.begin();
  }

  begin() {
    if (this.hits.reduce((a, b) => a + b, 0) >= 4) {
      this.speaking = true;
      this.quiet = this.voiced = 0;
      this.from = Math.max(0, this.kept.length - LEAD);
    } else if (this.time > this.wait) {
      return { spoke: false };
    }
    return null;
  }
  goOn(p) {
    if (p > 0.35) {
      this.quiet = 0;
      this.voiced += FRAME_MS;
    } else {
      this.quiet += FRAME_MS;
    }
    if (this.quiet >= this.end) {
      if (this.voiced >= SHORTEST) return this.cut();
      this.speaking = false;
      this.hits = [];
    }
    return (this.kept.length - this.from) * FRAME_MS > this.max ? this.cut() : null;
  }

  // Just the question, at an even loudness
  cut() {
    const frames = this.kept.slice(this.from);
    const x = new Float32Array(frames.length * Vad.FRAME);
    frames.forEach((f, i) => x.set(f, i * Vad.FRAME));
    const peak = x.reduce((most, v) => Math.max(most, Math.abs(v)), 1e-4);
    const gain = Math.min(20, 0.8 / peak);
    const wav = encodeWav(
      x.map((v) => v * gain),
      16000,
    );
    return { spoke: true, wav, sec: x.length / 16000, level: this.top.level };
  }

  /** For the log. */
  get report() {
    return { sec: +(this.time / 1000).toFixed(1), prob: +this.top.prob.toFixed(2), level: +this.top.level.toFixed(4) };
  }
}
