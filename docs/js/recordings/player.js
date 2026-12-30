// Playback: Arabic recordings, Hebrew speech, cues, and staying alive while the screen is locked.
import { heKey } from '../course/clips.js';
import { clips, note, settings } from '../phone/store.js';
import { aborted, sleep, until } from '../time.js';
import { PhoneVoice } from './phone-voice.js';
import { studio } from './studio.js';
import { chime, encodeWav, noiseBed } from './wav.js';

// Short sounds: [frequency, start, length] of each note
const CUES = {
  listen: '660 0 .13, 880 .1 .2',
  good: '784 0 .1, 1175 .08 .2',
  part: '587 0 .12, 659 .1 .2',
  miss: '392 0 .13, 311 .11 .22',
  stop: '660 0 .12, 440 .1 .24',
  go: '440 0 .12, 660 .1 .24',
  next: '523 0 .12',
  what: '330 0 .09, 330 .13 .12',
};
const notes = (cue) => cue.split(', ').map((n) => n.split(' ').map(Number));
const wavUrl = (x, sr) => URL.createObjectURL(new Blob([encodeWav(x, sr)], { type: 'audio/wav' }));

class Player {
  el = new Audio();
  ding = new Audio();
  bed = null;
  cues = {};
  phone = new PhoneVoice((on) => this.sound(on));
  interrupted = null; // set by a lesson: a phone call or an unplugged earphone stopped the sound
  sounds = 0; // that are playing right now
  still = 0; // since when there are none

  constructor() {
    this.el.preload = 'auto';
    this.el.preservesPitch = true;
  }

  /**
   * Something of the app can be heard, or was a moment ago. The end of a sound reaches the ear a little later than the
   * phone says.
   */
  get audible() {
    return this.sounds > 0 || performance.now() - this.still < 200;
  }
  sound(on) {
    this.sounds += on ? 1 : -1;
    if (!on) this.still = performance.now();
  }

  /** Plays to the end. False when that did not work. Rejects with AbortError when the signal fires. */
  url(src, { rate = 1, signal, el = this.el } = {}) {
    return new Promise((ok, no) => {
      if (signal?.aborted) return no(aborted());
      let guard = 0;
      let on = true;
      const turn = (el.turn ?? 0) + 1; // another sound may take over this element before this one is through
      el.turn = turn;
      const quiet = () => {
        if (on) this.sound(false);
        on = false;
      };
      el.quiet?.(); // what it was playing until now
      el.quiet = quiet;
      this.sound(true);
      const clean = () => {
        quiet();
        clearTimeout(guard);
        signal?.removeEventListener('abort', stop);
        if (el.turn === turn) el.onended = el.onerror = el.onloadedmetadata = el.onpause = null;
      };
      const end = () => {
        clean();
        ok(true);
      };
      const stop = () => {
        clean();
        if (el.turn === turn) el.pause();
        no(aborted());
      };
      const fail = (e) => {
        clean();
        note('play.fail', e?.message ?? el.error?.message ?? '');
        ok(false);
      };
      el.onended = end;
      el.onerror = () => fail();
      el.onpause = () => {
        if (!el.ended && el.currentTime < (el.duration || 1e9) - 0.05) this.interrupted?.('clip');
      };
      // some phones drop "ended" while locked; the guard moves things along
      el.onloadedmetadata = () => {
        guard = setTimeout(end, ((el.duration || 5) / rate) * 1000 + 2500);
      };
      signal?.addEventListener('abort', stop, { once: true });
      el.src = src;
      el.playbackRate = rate;
      el.play().catch((e) => {
        if (e.name !== 'AbortError') fail(e);
      });
    });
  }
  async blob(b, opt) {
    const u = URL.createObjectURL(b);
    try {
      return await this.url(u, opt);
    } finally {
      setTimeout(() => URL.revokeObjectURL(u), 500);
    }
  }
  /** A recording that is on the phone. False when there is none. */
  async clip(key, opt = {}) {
    const c = await clips.get(key);
    return c ? this.blob(c.wav, opt) : false;
  }
  cue(name, signal) {
    this.cues[name] ??= wavUrl(chime(notes(CUES[name])), 24000);
    return this.url(this.cues[name], { signal, el: this.ding });
  }

  /**
   * Hebrew: the recording, or the phone's own voice. live: a text that nobody could know before, so it is recorded now
   * if need be.
   */
  async he(text, { signal, live = false } = {}) {
    if (!text) return true;
    const key = heKey(text);
    const mayRecord = settings.heSpeech !== 'phone';
    if (mayRecord && (await this.clip(key, { signal }))) return true;
    if (await this.phone.say(text, signal)) return true;
    if (live && mayRecord && !studio.heldUntil('he') && !studio.waiting('he') && navigator.onLine) {
      try {
        studio.want([{ key, lang: 'he', text, size: 'long', alone: true }], { front: true });
        await until(() => studio.have.has(key), 7000, signal);
        return await this.clip(key, { signal });
      } catch (e) {
        if (signal?.aborted) throw e;
      }
    }
    // nobody spoke: leave time to read it on the screen
    if (!document.hidden) await sleep(Math.min(4500, 900 + text.length * 55), signal);
    return false;
  }

  // ---------- staying alive ----------
  /** A sound that nobody hears, so that the phone lets the app go on while the screen is locked. */
  startBed() {
    this.bed ??= this.makeBed();
    this.bed.off = false;
    this.bed.play().catch((e) => note('bed', e.message));
  }
  stopBed() {
    if (!this.bed) return;
    this.bed.off = true;
    this.bed.pause();
  }
  makeBed() {
    const bed = new Audio(wavUrl(noiseBed(), 8000));
    bed.loop = true;
    // stopped by something else: it begins again, and when it is stopped once more that was meant for the lesson
    bed.onpause = () => {
      if (bed.off) return;
      const now = Date.now();
      const again = now - (bed.hit ?? 0) < 4000;
      bed.hit = now;
      if (again) return this.interrupted?.('bed');
      setTimeout(() => {
        if (!bed.off) bed.play().catch(() => this.interrupted?.('bed'));
      }, 900);
    };
    return bed;
  }

  /** What the lock screen and the buttons of an earphone show and do. */
  controls({ title, sub, on }) {
    const m = navigator.mediaSession;
    if (!m) return;
    const artwork = [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }];
    m.metadata = new MediaMetadata({ title, artist: sub, artwork });
    for (const a of ['play', 'pause', 'stop', 'nexttrack', 'previoustrack']) {
      try {
        m.setActionHandler(a, on?.[a] ?? null);
      } catch {
        /* not supported here */
      }
    }
  }
  playing(on) {
    if (navigator.mediaSession) navigator.mediaSession.playbackState = on ? 'playing' : 'paused';
  }
}
export const player = new Player();
