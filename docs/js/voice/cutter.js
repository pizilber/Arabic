// Cuts a word out of the endless sound of the microphone, where silence begins and ends it. For the recording of his
// words, which needs a quiet room. In a lesson they are found by the way they sound (spotter.js).
import { Vad } from './vad.js';

export const FRAME = Vad.FRAME;
const KEEP = 18; // frames that are kept in silence …
const MOST = 100; // … and at most
const SOON = 5; // frames of quiet after which a word may be over …
const SURE = 10; // … and surely is
const LEAD = 1; // the detector notices a word a little after it has begun

export class Cutter {
  past = [];
  hits = []; // for the last frames: was there a voice?
  loud = 0.004;
  on = false; // someone is speaking
  from = 0; // the first frame of the word in "past" …
  last = 0; // … the last one with a voice …
  voiced = 0; // … and how many have one

  constructor(vad) {
    this.vad = vad;
  }

  /**
   * frame: 512 samples. p: how likely it holds speech, when that is known already (the detector remembers what it has
   * heard, so it must not be asked twice). Returns { x, a, b, sure } when a word seems to be over: the sound, and where
   * the word begins and ends in it.
   * It comes twice: soon after the word, and again a little later, when nothing has followed.
   */
  push(frame, p = null) {
    let s = 0;
    for (let i = 0; i < frame.length; i++) s += frame[i] * frame[i];
    this.level = Math.sqrt(s / frame.length);
    this.loud = Math.max(this.level, this.loud * 0.995);
    this.gain = Math.min(10, Math.max(1, 0.06 / this.loud));
    p ??= this.vad.prob(this.gain === 1 ? frame : frame.map((v) => v * this.gain));
    this.past.push(frame);
    if (!this.on) {
      this.begin(p);
      return null;
    }
    if (p > 0.35) {
      this.last = this.past.length - 1;
      this.voiced++;
    }
    // someone talks on and on: only the end can still be a word
    if (this.past.length > MOST) {
      this.past.shift();
      this.last--;
      this.from = Math.max(0, this.from - 1);
    }
    const quiet = this.past.length - 1 - this.last;
    if (quiet !== SOON && quiet < SURE) return null;
    const sure = quiet >= SURE;
    const word = this.voiced >= 4 ? this.word(sure) : null;
    if (sure) this.over();
    return word;
  }

  begin(p) {
    this.hits.push(p > 0.5 ? 1 : 0);
    if (this.hits.length > 5) this.hits.shift();
    if (this.hits.reduce((x, y) => x + y, 0) >= 3) {
      this.on = true;
      this.last = this.past.length - 1;
      this.from = Math.max(0, this.past.length - this.hits.length + this.hits.indexOf(1) - LEAD);
      this.voiced = 3;
    } else if (this.past.length > KEEP) {
      this.past.shift();
    }
  }
  word(sure) {
    const x = new Float32Array(this.past.length * FRAME);
    this.past.forEach((f, i) => x.set(f, i * FRAME));
    return { x, a: this.from * FRAME, b: (this.last + 1) * FRAME, sure };
  }
  over() {
    this.on = false;
    this.hits = [];
    this.past = this.past.slice(-KEEP);
  }
}
