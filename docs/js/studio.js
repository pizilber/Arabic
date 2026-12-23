// Makes the recordings: groups texts into few requests, cuts them, checks them, keeps them on the phone.
import { clips, kv, note, settings } from './store.js';
import { speak, ApiError } from './gemini.js';
import { splitRecording, polish, encodeWav } from './wav.js';
import { letters } from './content.js';
import { checkClips } from './brain.js';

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

  async init() {
    this.have = new Set(await clips.keys());
    Object.assign(this.hold, await kv.get('hold'));
  }

  changed() { this.dispatchEvent(new Event('change')); }
  missing(list) { return list.filter((c, i) => !this.have.has(c.key) && list.findIndex((x) => x.key === c.key) === i); }

  // front: jump the line, for something the user is waiting for right now
  want(list, { front = false } = {}) {
    for (const lang of ['ar', 'he']) {
      const add = this.missing(list).filter((c) => c.lang === lang);
      if (!add.length) continue;
      const keys = new Set(add.map((c) => c.key));
      const rest = this.queue[lang].filter((c) => !keys.has(c.key));
      this.queue[lang] = front ? [...add, ...rest] : [...this.queue[lang], ...add.filter((c) => !this.queue[lang].some((q) => q.key === c.key))];
      this.run(lang);
    }
    this.changed();
  }

  waiting(lang) { return this.queue[lang].length; }
  heldUntil(lang) { return this.hold[lang] > Date.now() ? this.hold[lang] : 0; }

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
      if (c.redo) rec.redo = c.redo;
      await clips.set(c.key, rec);
      this.have.add(c.key);
      made.push(rec);
    }
    this.changed();
    // single words are too short to be transcribed reliably, so only sentences are checked
    if (group[0].lang === 'ar' && group[0].size === 'long') this.check(made);
  }

  // A second model listens to new Arabic sentences. Those with changed words are recorded once more, together.
  async check(made) {
    try {
      const wrong = await checkClips(await Promise.all(made.map(async (r) => ({ text: r.say, wav: await r.wav.arrayBuffer() }))));
      const again = [];
      for (const { i, heard } of wrong) {
        const r = made[i];
        note('studio.check', `expected "${r.say}" heard "${heard}"`);
        await clips.set(r.key, { ...r, doubt: heard });
        if (!r.redo) again.push({ key: r.key, lang: 'ar', text: r.text, say: r.say, size: r.size, redo: 1 });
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

  // New voice: Arabic starts over
  async forget(lang) {
    for (const k of await clips.keys()) if (k.startsWith(lang + ':')) { await clips.del(k); this.have.delete(k); }
    this.queue[lang] = [];
    this.changed();
  }
}
export const studio = new Studio();
