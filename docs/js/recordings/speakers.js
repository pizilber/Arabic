// Recordings of real speakers come with the app. They are only copied to the phone, one after the other.
import { real } from '../course/real.js';
import { clips, kv, note } from '../phone/store.js';

export class Speakers {
  got = {}; // recording key: the file that is on the phone
  coming = new Set(); // keys of those on their way, in the order of this line
  line = [];
  carrying = false;

  constructor(studio) {
    this.studio = studio;
  }

  async load() {
    this.got = (await kv.get('real')) ?? {};
  }

  /** When the app opens: takes away what is out of use, and fetches what was replaced. */
  async tidy() {
    // A speaker who was taken out of the app is taken off the phone too. Up to version 15 speakers were also heard in
    // the lessons, in the place of Google, and their recordings were kept under ar: like all others. Google now records
    // those texts itself
    const { have } = this.studio;
    const gone = Object.keys(this.got).filter((key) => key.startsWith('ar:') || (real.size && !real.has(key)));
    for (const key of gone) {
      await clips.del(key);
      have.delete(key);
      delete this.got[key];
    }
    if (gone.length) await this.save();
    // a recording that was replaced by a better one stays in use until that one is here
    const old = [...real].filter(([key, r]) => have.has(key) && this.got[key] !== r.f);
    const clipsOf = await Promise.all(old.map(([key]) => clips.get(key)));
    this.bring(clipsOf.filter(Boolean));
  }
  save() {
    return kv.set('real', this.got);
  }

  /** front: before all others. */
  async bring(list, front = false) {
    const keys = new Set(list.map((c) => c.key));
    const add = list.filter((c) => !this.coming.has(c.key));
    for (const c of add) this.coming.add(c.key);
    if (front) {
      const first = this.line.filter((c) => keys.has(c.key));
      const rest = this.line.filter((c) => !keys.has(c.key));
      this.line = [...add, ...first, ...rest];
    } else {
      this.line = [...this.line, ...add];
    }
    if (this.carrying || !this.line.length) return;
    this.carrying = true;
    const lost = await this.carry();
    this.carrying = false;
    await this.save();
    this.studio.changed();
    // not in the app after all: Google records it
    const byGoogle = (c) => (c.size === 'word' ? { ...c, key: `ar:${c.text}` } : c);
    if (lost.length) this.studio.want(lost.map(byGoogle));
  }

  // Goes through the line. Returns those whose file is missing
  async carry() {
    const lost = [];
    let failed = 0;
    for (let c, n = 1; (c = this.line.shift()); n++) {
      const file = real.get(c.key)?.f;
      try {
        if (!(await this.copy(c, file))) lost.push(c);
        failed = 0;
      } catch (e) {
        note('voices', `${file} ${e.message}`);
        failed++;
      }
      this.coming.delete(c.key);
      // no connection: the rest waits for the next time that recordings are prepared
      if (failed === 3) {
        this.line = [];
        this.coming.clear();
      }
      if (n % 25 === 0) {
        await this.save();
        this.studio.changed();
      }
    }
    return lost;
  }
  // Returns false when the file is not on the site
  async copy(c, file) {
    const r = await fetch(`voices/${file}`);
    if (!r.ok) {
      real.delete(c.key);
      return false;
    }
    const wav = await r.blob();
    const rec = { key: c.key, lang: 'ar', text: c.text, say: c.text, size: c.size, at: Date.now(), real: file, wav };
    await clips.set(c.key, rec);
    this.got[c.key] = file;
    this.studio.have.add(c.key);
    return true;
  }
}
