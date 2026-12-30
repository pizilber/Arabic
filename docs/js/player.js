// Playback: Arabic clips, Hebrew speech, cues, and staying alive while the screen is locked.
import { clips, settings, note } from './store.js';
import { chime, encodeWav, noiseBed } from './wav.js';
import { heKey } from './content.js';
import { studio } from './studio.js';

const wavUrl = (x, sr) => URL.createObjectURL(new Blob([encodeWav(x, sr)], { type: 'audio/wav' }));
const CUES = {
  listen: [[660, 0, 0.13], [880, 0.1, 0.2]],
  good: [[784, 0, 0.1], [1175, 0.08, 0.2]],
  part: [[587, 0, 0.12], [659, 0.1, 0.2]],
  miss: [[392, 0, 0.13], [311, 0.11, 0.22]],
  stop: [[660, 0, 0.12], [440, 0.1, 0.24]],
  go: [[440, 0, 0.12], [660, 0.1, 0.24]],
  next: [[523, 0, 0.12]],
  what: [[330, 0, 0.09], [330, 0.13, 0.12]],
};

export const aborted = () => new DOMException('stopped', 'AbortError');
export function sleep(ms, signal) {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(aborted());
    const t = setTimeout(done, ms);
    function stop() { clearTimeout(t); no(aborted()); }
    function done() { signal?.removeEventListener('abort', stop); ok(); }
    signal?.addEventListener('abort', stop, { once: true });
  });
}

class Player {
  el = new Audio();
  ding = new Audio();
  bed = null;
  cues = {};
  phone = { ok: null, voice: null, mute: false };
  interrupted = null; // set by a session: a phone call or an unplugged earphone stopped the sound
  sounds = 0; // that are playing right now
  still = 0; // since when there are none

  // Something of the app can be heard, or was a moment ago. The end of a sound reaches the ear a little later than the phone says
  get audible() { return this.sounds > 0 || performance.now() - this.still < 200; }
  sound(on) { this.sounds += on ? 1 : -1; if (!on) this.still = performance.now(); }

  constructor() {
    this.el.preload = 'auto';
    this.el.preservesPitch = true;
  }

  // Plays to the end. Rejects with AbortError when the signal fires.
  url(src, { rate = 1, signal, el = this.el } = {}) {
    return new Promise((ok, no) => {
      if (signal?.aborted) return no(aborted());
      let guard = 0, on = true;
      const turn = (el.turn = (el.turn ?? 0) + 1), quiet = () => { if (on) this.sound(on = false); };
      el.quiet?.(); // what it was playing until now
      el.quiet = quiet;
      this.sound(true);
      const clean = () => {
        quiet();
        clearTimeout(guard);
        signal?.removeEventListener('abort', stop);
        if (el.turn === turn) el.onended = el.onerror = el.onloadedmetadata = el.onpause = null;
      };
      const end = () => { clean(); ok(true); };
      const stop = () => { clean(); if (el.turn === turn) el.pause(); no(aborted()); };
      const fail = (e) => { clean(); note('play.fail', e?.message ?? el.error?.message ?? ''); ok(false); };
      el.onended = end;
      el.onerror = () => fail();
      el.onpause = () => { if (!el.ended && el.currentTime < (el.duration || 1e9) - 0.05) this.interrupted?.('clip'); };
      // some phones drop "ended" while locked; the guard moves things along
      el.onloadedmetadata = () => { guard = setTimeout(end, ((el.duration || 5) / rate) * 1000 + 2500); };
      signal?.addEventListener('abort', stop, { once: true });
      el.src = src;
      el.playbackRate = rate;
      el.play().catch((e) => { if (e.name !== 'AbortError') fail(e); });
    });
  }

  async blob(b, opt) {
    const u = URL.createObjectURL(b);
    try { return await this.url(u, opt); } finally { setTimeout(() => URL.revokeObjectURL(u), 500); }
  }

  // false when there is no recording
  async clip(key, opt = {}) {
    const c = await clips.get(key);
    if (!c) return false;
    return this.blob(c.wav, opt);
  }

  cue(name, signal) {
    this.cues[name] ??= wavUrl(chime(CUES[name]), 24000);
    return this.url(this.cues[name], { signal, el: this.ding });
  }

  // ---------- Hebrew ----------
  async he(text, { signal, live = false } = {}) {
    if (!text) return true;
    if (settings.heSpeech !== 'phone' && await this.clip(heKey(text), { signal })) return true;
    if (await this.phoneSay(text, signal)) return true;
    if (live && settings.heSpeech !== 'phone' && !studio.heldUntil('he') && !studio.waiting('he') && navigator.onLine) {
      try {
        studio.want([{ key: heKey(text), lang: 'he', text, size: 'long', alone: true }], { front: true });
        await this.until(() => studio.have.has(heKey(text)), 7000, signal);
        return await this.clip(heKey(text), { signal });
      } catch (e) { if (signal?.aborted) throw e; }
    }
    // nobody spoke: leave time to read it on the screen
    if (!document.hidden) await sleep(Math.min(4500, 900 + text.length * 55), signal);
    return false;
  }

  async until(test, ms, signal) {
    for (const end = Date.now() + ms; Date.now() < end;) {
      if (test()) return true;
      await sleep(120, signal);
    }
    return false;
  }

  async hebrewVoice() {
    const s = globalThis.speechSynthesis;
    if (!s) return null;
    let v = s.getVoices();
    if (!v.length) {
      await Promise.race([new Promise((ok) => s.addEventListener('voiceschanged', ok, { once: true })), new Promise((ok) => setTimeout(ok, 1500))]);
      v = s.getVoices();
    }
    return v.find((x) => /^(he|iw|heb)([-_]|$)/i.test(x.lang)) ?? null;
  }

  // The phone's own Hebrew voice. Resolves false if it did not actually speak.
  async phoneSay(text, signal) {
    const s = globalThis.speechSynthesis;
    if (!s || this.phone.ok === false || (document.hidden && this.phone.mute)) return false;
    this.phone.voice ??= await this.hebrewVoice();
    if (!this.phone.voice) { note('he.voice', 'none on this phone'); this.phone.ok = false; return false; }
    if (signal?.aborted) throw aborted();
    return new Promise((ok, no) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = this.phone.voice;
      u.lang = 'he-IL';
      u.rate = 1.05;
      let begun = false, on = true;
      this.sound(true);
      const quiet = () => { clearTimeout(a); clearTimeout(b); if (on) this.sound(on = false); };
      const finish = (v) => { quiet(); signal?.removeEventListener('abort', stop); ok(v); };
      const stop = () => { quiet(); s.cancel(); no(aborted()); };
      const a = setTimeout(() => { if (!begun) { s.cancel(); note('he.voice', `silent, hidden=${document.hidden}`); if (document.hidden) this.phone.mute = true; finish(false); } }, 2500);
      const b = setTimeout(() => { s.cancel(); finish(begun); }, 4000 + text.length * 140);
      u.onstart = () => { begun = true; };
      u.onend = () => finish(begun);
      u.onerror = (e) => { note('he.voice', `error ${e.error}`); finish(false); };
      signal?.addEventListener('abort', stop, { once: true });
      s.cancel();
      s.speak(u);
    });
  }

  // ---------- staying alive ----------
  startBed() {
    if (!this.bed) {
      this.bed = new Audio(wavUrl(noiseBed(), 8000));
      this.bed.loop = true;
      this.bed.onpause = () => {
        if (this.bed.off) return;
        const now = Date.now(), again = now - (this.bed.hit ?? 0) < 4000;
        this.bed.hit = now;
        if (again) this.interrupted?.('bed');
        else setTimeout(() => { if (!this.bed.off) this.bed.play().catch(() => this.interrupted?.('bed')); }, 900);
      };
    }
    this.bed.off = false;
    this.bed.play().catch((e) => note('bed', e.message));
  }
  stopBed() { if (this.bed) { this.bed.off = true; this.bed.pause(); } }

  controls({ title, sub, on }) {
    const m = navigator.mediaSession;
    if (!m) return;
    m.metadata = new MediaMetadata({ title, artist: sub, artwork: [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
    for (const a of ['play', 'pause', 'stop', 'nexttrack', 'previoustrack']) {
      try { m.setActionHandler(a, on?.[a] ?? null); } catch { /* not supported here */ }
    }
  }
  playing(v) { if (navigator.mediaSession) navigator.mediaSession.playbackState = v ? 'playing' : 'paused'; }
}
export const player = new Player();
