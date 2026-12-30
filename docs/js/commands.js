// Listens for his words for as long as a lesson lasts, and says which one it was. A word counts only where it means something, and
// only when it sounds like his own recordings of it, so that he can think aloud, or talk to someone, without the lesson running on.
import { mic } from './mic.js';
import { player, sleep } from './player.js';
import { clips, note } from './store.js';
import { decodeAudio } from './wav.js';
import { spotter, shapeOf } from './ear.js';
import { USUAL } from './spotter.js';

// Frames of sound from which one sound can be judged, and after which it is certain that nothing comes back: soon in a quiet room, later elsewhere
const JUDGE = 14, SOON = 40, SURE = 90;

export class Commands {
  // With the loudspeaker the app would hear itself, so there it listens only between the sounds. When for a while nothing of what it says
  // has come back, he wears earphones, and then he can also cut in
  aloud = true;
  clean = 0; // for so many frames nothing has come back
  times = 0; // and so many sounds in a row have
  own = { all: 0, voice: 0, power: 0 }; // the frames of the sound that is playing, how many of them hold a voice, and what they add up to

  // live(): the words that mean something right now. as(): { word: what he means instead }, for words that he can hardly mean right now.
  // heard(id): he said one of them. near(id): it was like one of them, but not enough. each(level, speaking): for the picture.
  // lost(): the microphone is gone
  constructor({ live, as, heard, near, each, lost }) { Object.assign(this, { live, as, heard, near, each, lost }); }

  async start() {
    await mic.start();
    this.ear = await spotter(mic.vad);
    mic.follow((f) => this.frame(f), () => this.again());
  }

  stop() { this.over = true; mic.stop(); }

  // keys: the recordings that he is about to hear. When he says one of them after the app, that is no command, even if it sounds a little like one
  async against(keys) {
    const turn = (this.turn = {}), list = [];
    await sleep(300); // the sound comes first
    for (const k of keys) {
      const c = await clips.get(k), bytes = c && new Uint8Array(await c.wav.arrayBuffer());
      if (this.turn !== turn || this.over) return;
      try { const rows = bytes && shapeOf(decodeAudio(bytes, c.wav.type)); if (rows) list.push(rows); } catch { /* it cannot be read, so nor can it be heard */ }
    }
    this.ear.against(list);
  }

  // The phone took the microphone away, for a call perhaps. One more try, and then the buttons are left
  async again() {
    if (this.over) return;
    mic.stop();
    try { await this.start(); if (this.over) mic.stop(); } catch (e) { note('mic.fail', `${e.name} ${e.message}`); this.lost(); }
  }

  // How much of the sound that is playing comes back through the microphone: 0 nothing, 1 as loud as his own voice
  get back() { return (Math.sqrt(Math.max(0, this.own.power / this.own.all - 1.5 * this.ear.still ** 2)) * this.ear.gain) / USUAL; }
  get leaks() { return this.own.voice > this.own.all * 0.08 || this.back > 0.1; }

  frame(f) {
    const { own, ear } = this, audible = player.audible, deaf = audible && this.aloud, w = ear.push(f, deaf, this.as()), p = ear.p.at(-1), power = ear.level ** 2;
    if (audible) {
      own.all++;
      own.power += power;
      if (p > 0.5) own.voice++;
      if (this.aloud && this.clean + own.all > SOON && !this.leaks && (this.clean + own.all > SURE || (!own.voice && this.back < 0.03))) this.aloud = false;
    } else if (own.all) {
      // once may have been his own voice, when he began to speak before the sound was over
      if (own.all > JUDGE && this.leaks) { this.clean = 0; if (++this.times > 1) this.aloud = true; } else { this.clean += own.all; this.times = 0; }
      this.own = { all: 0, voice: 0, power: 0 };
    }
    this.each?.(ear.level * ear.lift, !deaf && p > 0.5);
    if (!w) return;
    this.own = { all: 0, voice: 0, power: 0 }; // that was he, and not the app
    this.times = 0;
    const id = w.id ?? w.near, live = this.live().includes(id);
    note('word', `${id}${!live ? ' (not now)' : w.id ? '!' : '?'} ${w.d.toFixed(2)}${w.by ? ` by ${w.by}` : ''}, noise ${ear.noise.toFixed(1)}, ${this.aloud ? 'aloud' : 'earphone'}`);
    if (!live) return;
    if (w.id) this.heard(w.id); else if (!audible) this.near?.(w.near);
  }
}
