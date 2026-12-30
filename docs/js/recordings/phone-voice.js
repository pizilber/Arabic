// The phone's own Hebrew voice, for what is not recorded yet. Some phones have none, and some fall silent while the
// screen is locked.
import { note } from '../phone/store.js';
import { aborted } from '../time.js';

export class PhoneVoice {
  voice = null;
  none = false; // there is none on this phone
  mute = false; // it does not speak while the screen is locked

  /** sound(on): is told when it begins and stops to speak. */
  constructor(sound) {
    this.sound = sound;
  }

  async find() {
    const s = globalThis.speechSynthesis;
    if (!s) return null;
    if (!s.getVoices().length) {
      const loaded = new Promise((ok) => s.addEventListener('voiceschanged', ok, { once: true }));
      await Promise.race([loaded, new Promise((ok) => setTimeout(ok, 1500))]);
    }
    return s.getVoices().find((x) => /^(he|iw|heb)([-_]|$)/i.test(x.lang)) ?? null;
  }

  /** Resolves false if it did not actually speak. */
  async say(text, signal) {
    const s = globalThis.speechSynthesis;
    if (!s || this.none || (document.hidden && this.mute)) return false;
    this.voice ??= await this.find();
    if (!this.voice) {
      note('he.voice', 'none on this phone');
      this.none = true;
      return false;
    }
    if (signal?.aborted) throw aborted();
    return new Promise((ok, no) => {
      const words = Object.assign(new SpeechSynthesisUtterance(text), { voice: this.voice, lang: 'he-IL', rate: 1.05 });
      let begun = false;
      let on = true;
      this.sound(true);
      const quiet = () => {
        clearTimeout(silent);
        clearTimeout(stuck);
        if (on) this.sound(false);
        on = false;
      };
      const finish = (spoke) => {
        quiet();
        signal?.removeEventListener('abort', stop);
        ok(spoke);
      };
      const stop = () => {
        quiet();
        s.cancel();
        no(aborted());
      };
      const silent = setTimeout(() => {
        if (begun) return;
        s.cancel();
        note('he.voice', `silent, hidden=${document.hidden}`);
        if (document.hidden) this.mute = true;
        finish(false);
      }, 2500);
      const stuck = setTimeout(
        () => {
          s.cancel();
          finish(begun);
        },
        4000 + text.length * 140,
      );
      words.onstart = () => {
        begun = true;
      };
      words.onend = () => finish(begun);
      words.onerror = (e) => {
        note('he.voice', `error ${e.error}`);
        finish(false);
      };
      signal?.addEventListener('abort', stop, { once: true });
      s.cancel();
      s.speak(words);
    });
  }
}
