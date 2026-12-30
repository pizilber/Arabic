// Listens for his words for as long as a lesson lasts, and says which one it was. A word counts only where it means
// something, and only when it sounds like his own recordings of it, so that he can think aloud, or talk to someone,
// without the lesson running on.
import { clips, note } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { decodeAudio } from '../recordings/wav.js';
import { sleep } from '../time.js';
import { shapeOf, spotter } from './ear.js';
import { mic } from './mic.js';
import { USUAL } from './spotter.js';

// Frames of sound from which one sound can be judged, and after which it is certain that nothing comes back: soon in a
// quiet room, later elsewhere
const JUDGE = 14;
const SOON = 40;
const SURE = 90;
const NOTHING = { all: 0, voice: 0, power: 0 };

export class Commands {
  // With the loudspeaker the app would hear itself, so there it listens only between the sounds. When for a while
  // nothing of what it says has come back, he wears earphones, and then he can also cut in
  aloud = true;
  clean = 0; // for so many frames nothing has come back
  times = 0; // and so many sounds in a row have
  own = { ...NOTHING }; // the frames of the sound that is playing, how many hold a voice, and what they add up to
  ear = null;
  over = false;

  /**
   * live(): the words that mean something right now. as(): { word: what he means instead }, for words that he can
   * hardly mean right now.
   * heard(id): he said one of them. near(id): it was like one of them, but not enough. each(level, speaking): for the
   * picture.
   * lost(): the microphone is gone.
   */
  constructor({ live, as, heard, near, each, lost }) {
    Object.assign(this, { live, as, heard, near, each, lost });
  }

  async start() {
    await mic.start();
    this.ear = await spotter(mic.vad);
    mic.follow(
      (f) => this.frame(f),
      () => this.again(),
    );
  }
  stop() {
    this.over = true;
    mic.stop();
  }
  // The phone took the microphone away, for a call perhaps. One more try, and then the buttons are left
  async again() {
    if (this.over) return;
    mic.stop();
    try {
      await this.start();
      if (this.over) mic.stop();
    } catch (e) {
      note('mic.fail', `${e.name} ${e.message}`);
      this.lost();
    }
  }

  /**
   * keys: the recordings that he is about to hear. When he says one of them after the app, that is no command, even if
   * it sounds a little like one.
   */
  async against(keys) {
    const turn = {};
    this.turn = turn;
    const list = [];
    await sleep(300); // the sound comes first
    for (const k of keys) {
      const c = await clips.get(k);
      const bytes = c && new Uint8Array(await c.wav.arrayBuffer());
      if (this.turn !== turn) return;
      try {
        const rows = bytes && shapeOf(decodeAudio(bytes, c.wav.type));
        if (rows) list.push(rows);
      } catch {
        /* it cannot be read, so nor can it be heard */
      }
    }
    if (this.turn === turn && !this.over) this.ear?.against(list);
  }

  // f: 512 samples from the microphone
  frame(f) {
    const { ear } = this;
    const playing = player.audible;
    const deaf = playing && this.aloud;
    const w = ear.push(f, deaf, this.as());
    const voice = ear.p.at(-1) > 0.5;
    if (playing) this.duringSound(voice, ear.level ** 2);
    else if (this.own.all) this.afterSound();
    this.each?.(ear.level * ear.lift, !deaf && voice);
    if (w) this.word(w, playing);
  }
  word(w, playing) {
    this.own = { ...NOTHING }; // that was he, and not the app
    this.times = 0;
    const id = w.id ?? w.near;
    const live = this.live().includes(id);
    const kind = !live ? ' (not now)' : w.id ? '!' : '?';
    const by = w.by ? ` by ${w.by}` : '';
    const place = this.aloud ? 'aloud' : 'earphone';
    note('word', `${id}${kind} ${w.d.toFixed(2)}${by}, noise ${this.ear.noise.toFixed(1)}, ${place}`);
    if (!live) return;
    if (w.id) this.heard(w.id);
    else if (!playing) this.near?.(w.near);
  }

  // ---------- loudspeaker or earphones? ----------
  // How much of the sound that is playing comes back through the microphone: 0 nothing, 1 as loud as his own voice
  get back() {
    const room = 1.5 * this.ear.still ** 2; // what is heard when nobody speaks
    const more = Math.max(0, this.own.power / this.own.all - room);
    return (Math.sqrt(more) * this.ear.gain) / USUAL;
  }
  get leaks() {
    return this.own.voice > this.own.all * 0.08 || this.back > 0.1;
  }
  duringSound(voice, power) {
    const { own } = this;
    own.all++;
    own.power += power;
    if (voice) own.voice++;
    if (!this.aloud || this.leaks) return;
    const frames = this.clean + own.all;
    const silent = !own.voice && this.back < 0.03;
    if (frames > SURE || (frames > SOON && silent)) this.aloud = false;
  }
  afterSound() {
    if (this.own.all > JUDGE && this.leaks) {
      this.clean = 0;
      // once may have been his own voice, when he began to speak before the sound was over
      if (++this.times > 1) this.aloud = true;
    } else {
      this.clean += this.own.all;
      this.times = 0;
    }
    this.own = { ...NOTHING };
  }
}
