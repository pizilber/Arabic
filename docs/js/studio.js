// Makes the recordings: groups texts into few requests, cuts them, checks them, keeps them on the phone.
import { clips, kv, note, settings, saveSettings } from './store.js';
import { speak, ApiError } from './gemini.js';
import { splitRecording, polish, encodeWav } from './wav.js';
import { letters } from './content.js';
import { checkClips, checkWho } from './brain.js';
import { real } from './real.js';

const LIMIT = { word: 10, long: 8 }, MAX_LETTERS = 420;
const PAUSE = ' <long pause>\n';

class Studio extends EventTarget {
  have = new Set();
  queue = { ar: [], he: [] };
  busy = { ar: false, he: false };
  hold = { ar: 0, he: 0 };
  trouble = null;
  tries = new Map();
  timers = {};
  got = {}; // recordings of real speakers that are already on the phone
  coming = new Set();

  async init() {
    this.have = new Set(await clips.keys());
    this.got = (await kv.get('real')) ?? {};
    Object.assign(this.hold, await kv.get('hold'));
    // a speaker who was taken out of the app is taken off the phone too
    const gone = real.size ? Object.keys(this.got).filter((key) => !real.has(key)) : [];
    for (const key of gone) { await clips.del(key); this.have.delete(key); delete this.got[key]; }
    if (gone.length) await kv.set('real', this.got);
    // a real speaker replaces an older recording of the same words, which stays in use until then
    const old = await Promise.all([...real].filter(([key, r]) => this.have.has(key) && this.got[key] !== r.f).map(([key]) => clips.get(key)));
    this.bring(old.filter(Boolean));
  }

  changed() { this.dispatchEvent(new Event('change')); }
  missing(list) { const seen = new Set(this.have); return list.filter((c) => !seen.has(c.key) && seen.add(c.key)); }

  // front: jump the line, for something the user is waiting for right now
  want(list, { front = false } = {}) {
    this.bring(this.missing(list).filter((c) => real.has(c.key)));
    for (const lang of ['ar', 'he']) {
      const add = this.missing(list).filter((c) => c.lang === lang && !real.has(c.key));
      if (!add.length) continue;
      const keys = new Set(add.map((c) => c.key));
      const rest = this.queue[lang].filter((c) => !keys.has(c.key));
      this.queue[lang] = front ? [...add, ...rest] : [...this.queue[lang], ...add.filter((c) => !this.queue[lang].some((q) => q.key === c.key))];
      this.run(lang);
    }
    this.changed();
  }

  // Recordings of real speakers come with the app and are only copied to the phone
  async bring(list) {
    const todo = list.filter((c) => !this.coming.has(c.key));
    if (!todo.length) return;
    for (const c of todo) this.coming.add(c.key);
    let lost = [];
    for (const c of todo) {
      const { f } = real.get(c.key);
      try {
        const r = await fetch(`voices/${f}`);
        if (r.ok) {
          await clips.set(c.key, { key: c.key, lang: 'ar', text: c.text, say: c.text, size: c.size, at: Date.now(), real: f, wav: await r.blob() });
          this.got[c.key] = f;
          this.have.add(c.key);
        } else { real.delete(c.key); lost.push(c); }
      } catch (e) { note('voices', `${f} ${e.message}`); }
      this.coming.delete(c.key);
    }
    await kv.set('real', this.got);
    this.changed();
    if (lost.length) this.want(lost); // not in the app after all: Google records it
  }

  waiting(lang) { return this.queue[lang].length; }
  heldUntil(lang) { return this.hold[lang] > Date.now() ? this.hold[lang] : 0; }
  // Why an Arabic recording will not arrive now. Those of real speakers do not depend on Google.
  stuck(key) { return real.has(key) ? '' : this.trouble?.kind ?? (this.heldUntil('ar') ? 'quota' : ''); }

  retry() {
    this.trouble = null;
    this.hold = { ar: 0, he: 0 };
    kv.set('hold', this.hold);
    this.run('ar');
    this.run('he');
    this.changed();
  }

  batch(lang) {
    const q = this.queue[lang], size = q[0].size, out = [];
    let sum = 0;
    for (const c of q) {
      if (c.size !== size) break;
      sum += letters(c.text);
      if (out.length && (out.length >= LIMIT[size] || sum > MAX_LETTERS || c.alone || out[0].alone)) break;
      out.push(c);
    }
    return out;
  }

  async run(lang) {
    if (this.busy[lang] || !settings.key || (lang === 'ar' && !settings.voice)) return;
    this.busy[lang] = true;
    try {
      while (this.queue[lang].length && this.trouble?.lang !== lang) {
        const wait = this.heldUntil(lang);
        if (wait) {
          clearTimeout(this.timers[lang]);
          this.timers[lang] = setTimeout(() => this.run(lang), Math.min(wait - Date.now() + 200, 6e5));
          break;
        }
        const group = this.batch(lang), keys = new Set(group.map((c) => c.key));
        this.now = { lang, n: group.length };
        this.changed();
        try {
          await this.make(group);
          this.queue[lang] = this.queue[lang].filter((c) => !keys.has(c.key));
        } catch (e) {
          await this.failed(lang, group, e);
        }
        this.now = null;
        this.changed();
      }
    } finally {
      this.busy[lang] = false;
      this.changed();
    }
  }

  async failed(lang, group, e) {
    const kind = e instanceof ApiError ? e.kind : 'bug';
    note('studio.fail', `${lang} ${group.length} ${kind} ${e.message}`);
    if (kind === 'day' || kind === 'minute') {
      this.hold[lang] = e.until;
      this.holdKind = { ...this.holdKind, [lang]: kind };
      await kv.set('hold', this.hold);
    } else if (['net', 'busy', 'slow'].includes(kind)) {
      this.hold[lang] = Date.now() + 20000;
    } else if (['key', 'credit', 'nofree', 'missing', 'blocked'].includes(kind)) {
      this.trouble = { lang, kind, message: e.message };
    } else {
      // a text the service keeps refusing must not block the rest
      const keys = new Set(group.map((c) => c.key));
      for (const c of group) this.tries.set(c.key, (this.tries.get(c.key) ?? 0) + 1);
      this.queue[lang] = [
        ...this.queue[lang].filter((c) => !keys.has(c.key)),
        ...group.filter((c) => this.tries.get(c.key) < 3).map((c) => ({ ...c, alone: true })),
      ];
    }
  }

  // One request for the whole group; if the pauses are unclear, half and half
  async make(group) {
    const said = (c) => c.say ?? c.text;
    const { pcm, sr } = await speak(group.map(said).join(PAUSE), group[0].lang);
    const cut = splitRecording(pcm, sr, group.map((c) => letters(said(c))));
    if (!cut) {
      note('studio.split', `unclear cut, ${group.length} texts, ${(pcm.length / sr).toFixed(1)} s`);
      if (group.length === 1) throw new ApiError('bad', 'silent or broken recording');
      const mid = Math.ceil(group.length / 2);
      await this.make(group.slice(0, mid));
      return this.make(group.slice(mid));
    }
    const made = [];
    for (const [i, c] of group.entries()) {
      const x = polish(pcm, sr, cut[i]);
      const rec = { key: c.key, lang: c.lang, text: c.text, say: said(c), size: c.size, sec: x.length / sr, at: Date.now(), wav: new Blob([encodeWav(x, sr)], { type: 'audio/wav' }) };
      for (const k of ['redo', 'who', 'full']) if (c[k]) rec[k] = c[k];
      await clips.set(c.key, rec);
      this.have.add(c.key);
      made.push(rec);
    }
    this.changed();
    // single words are too short to be transcribed reliably. Of those only verbs are checked, for who is meant
    if (group[0].lang === 'ar') group[0].size === 'long' ? this.check(made, checkClips) : this.check(made.filter((r) => r.who), checkWho);
  }

  // A second model listens to new Arabic recordings. What is said wrong is recorded once more, together, verbs now with all their vowels.
  async check(made, how) {
    if (!made.length) return;
    try {
      const wrong = await how(await Promise.all(made.map(async (r) => ({ text: r.say, who: r.who, wav: await r.wav.arrayBuffer() }))));
      const again = [];
      for (const { i, heard } of wrong) {
        const r = made[i];
        note('studio.check', `expected "${r.say}" heard "${heard}"`);
        await clips.set(r.key, { ...r, doubt: heard });
        if (!r.redo) again.push({ key: r.key, lang: 'ar', text: r.text, say: r.full ?? r.say, size: r.size, redo: 1, who: r.who, full: r.full });
      }
      if (again.length && await this.spare()) { this.queue.ar.push(...again); this.run('ar'); }
      if (wrong.length) this.changed();
    } catch (e) { note('studio.check.fail', e.message); }
  }

  // Second takes may use two requests a day, so they never eat up a small daily quota
  async spare() {
    const day = new Date().toDateString(), r = await kv.get('redo'), n = r?.day === day ? r.n : 0;
    if (n >= 2) return false;
    await kv.set('redo', { day, n: n + 1 });
    return true;
  }

  // The user says a recording sounds wrong: make another take, and let him choose
  async retake(key, say) {
    const old = await clips.get(key);
    const { pcm, sr } = await speak(say, old.lang);
    const cut = splitRecording(pcm, sr, [letters(say)]);
    if (!cut) throw new ApiError('bad', 'silent recording');
    const x = polish(pcm, sr, cut[0]);
    return { ...old, say, sec: x.length / sr, at: Date.now(), doubt: undefined, chosen: true, wav: new Blob([encodeWav(x, sr)], { type: 'audio/wav' }) };
  }
  async keep(rec) {
    await clips.set(rec.key, rec);
    this.have.add(rec.key);
    this.changed();
  }

  // Recordings that nothing uses any more make room after two weeks. Once a day
  async tidy(used, day = new Date().toDateString()) {
    if ((await kv.get('tidy')) === day) return;
    await kv.set('tidy', day);
    const old = Date.now() - 14 * 864e5, gone = (await clips.all()).filter((c) => !c.real && c.at < old && !used(c.key));
    for (const c of gone) { await clips.del(c.key); this.have.delete(c.key); }
    if (gone.length) note('studio.tidy', `${gone.length} recordings, ${Math.round(gone.reduce((s, c) => s + (c.wav?.size ?? 0), 0) / 1e6)} MB`);
  }

  // New voice: Arabic starts over
  async forget(lang) {
    for (const k of await clips.keys()) if ((k.startsWith(lang + ':') || (lang === 'ar' && k.startsWith('cmp:'))) && !this.got[k]) { await clips.del(k); this.have.delete(k); }
    this.queue[lang] = [];
    this.changed();
  }
}
// He prefers Google's voice for these words
export async function dropReal(key) {
  await saveSettings({ skipReal: [...settings.skipReal, key] });
  real.delete(key);
  delete studio.got[key];
  await kv.set('real', studio.got);
  await clips.del(key);
  studio.have.delete(key);
}
export const studio = new Studio();
