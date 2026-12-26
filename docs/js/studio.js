// Makes the recordings: groups texts into few requests, cuts them, checks them, keeps them on the phone.
import { clips, kv, note, settings, saveSettings } from './store.js';
import { speak, usage, nextReset, MODELS, ApiError } from './gemini.js';
import { splitRecording, polish, encodeWav } from './wav.js';
import { letters } from './content.js';
import { checkClips, checkWho } from './brain.js';
import { real } from './real.js';

// How many texts go into one request: at first, at most, and when he is waiting for it. Google counts requests and not words,
// so the fuller the better, as long as the daily quota is a small one
const LIMIT = { word: 10, long: 8 }, MOST = { word: 20, long: 14 }, ASKED = { word: 10, long: 5 }, LETTERS = 420, SMALL = 20;
const QUOTA = 10, KEPT = 3; // requests a day until the real number is known, and how many of them are kept for what he asks for
const NIGHT = 13 * 36e5; // the last hours before the quota starts again. In Israel: from 9 in the evening until 10 in the morning
const PAUSE = ' <long pause>\n';

class Studio extends EventTarget {
  have = new Set();
  queue = { ar: [], he: [] };
  // What he will need only later. One group at a time, when nothing else waits, from what is left of the daily quota
  far = { ar: [], he: [] };
  afloat = { ar: null, he: null }; // the group of far recordings that is being made
  busy = { ar: false, he: false };
  hold = { ar: 0, he: 0 };
  trouble = null;
  tries = new Map();
  timers = {};
  got = {}; // recordings of real speakers that are already on the phone
  coming = new Set(); // and those on their way, in the order of this line
  line = [];
  carrying = false;
  cap = {}; // requests a day, as far as is known: { n, over }. Learned when Google says that the quota is over, on the day "over"
  reach = {}; // how many texts went well in one request, by language and kind
  eager = 0; // until when nothing is kept, because he asked for everything now
  gap = 30000; // between two requests that can wait. Google also counts by the minute, and what he asks for has to find room
  sent = { ar: 0, he: 0 }; // when the last request was sent
  checks = new Set(); // second listenings that are still going on
  deadline = 0; // the background worker has only a few minutes

  async init() {
    this.have = new Set(await clips.keys());
    this.got = (await kv.get('real')) ?? {};
    Object.assign(this.hold, await kv.get('hold'));
    this.cap = (await kv.get('cap')) ?? {};
    this.reach = (await kv.get('reach')) ?? {};
    this.eager = (await kv.get('eager')) ?? 0;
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

  // The standing order of work, by need. What he is waiting for right now stays ahead of it
  plan(soon, far) {
    const need = this.missing([...soon, ...far]), keys = new Set(soon.map((c) => c.key));
    this.bring(need.filter((c) => real.has(c.key)));
    for (const lang of ['ar', 'he']) {
      const mine = need.filter((c) => c.lang === lang && !real.has(c.key) && !(this.tries.get(c.key) >= 3)), now = this.queue[lang].filter((c) => c.now || c.redo), first = new Set(now.map((c) => c.key));
      this.queue[lang] = [...now, ...mine.filter((c) => keys.has(c.key) && !first.has(c.key))];
      this.far[lang] = mine.filter((c) => !keys.has(c.key) && !first.has(c.key));
      this.run(lang);
    }
    this.changed();
  }

  // front: jump the line. now: he is waiting for it at this moment. quick: and it takes nothing else along
  want(list, { front = false, now = front, quick = false } = {}) {
    this.bring(this.missing(list).filter((c) => real.has(c.key)), front);
    for (const lang of ['ar', 'he']) {
      const add = this.missing(list).filter((c) => c.lang === lang && !real.has(c.key)).map((c) => (now ? { ...c, now: 1, quick } : c));
      if (!add.length) continue;
      const keys = new Set(add.map((c) => c.key));
      const rest = this.queue[lang].filter((c) => !keys.has(c.key));
      this.queue[lang] = front ? [...add, ...rest] : [...this.queue[lang], ...add.filter((c) => !this.queue[lang].some((q) => q.key === c.key))];
      this.run(lang);
    }
    this.changed();
  }

  // Recordings of real speakers come with the app and are only copied to the phone, one after the other
  async bring(list, front = false) {
    const keys = new Set(list.map((c) => c.key)), add = list.filter((c) => !this.coming.has(c.key));
    for (const c of add) this.coming.add(c.key);
    this.line = front ? [...add, ...this.line.filter((c) => keys.has(c.key)), ...this.line.filter((c) => !keys.has(c.key))] : [...this.line, ...add];
    if (this.carrying || !this.line.length) return;
    this.carrying = true;
    const lost = [];
    let failed = 0;
    for (let c, n = 1; (c = this.line.shift()); n++) {
      const { f } = real.get(c.key) ?? {};
      try {
        const r = await fetch(`voices/${f}`);
        if (r.ok) {
          await clips.set(c.key, { key: c.key, lang: 'ar', text: c.text, say: c.text, size: c.size, at: Date.now(), real: f, wav: await r.blob() });
          this.got[c.key] = f;
          this.have.add(c.key);
        } else { real.delete(c.key); lost.push(c); }
        failed = 0;
      } catch (e) { note('voices', `${f} ${e.message}`); failed++; }
      this.coming.delete(c.key);
      // no connection: the rest waits for the next time that recordings are prepared
      if (failed === 3) { this.line = []; this.coming.clear(); }
      if (n % 25 === 0) { await kv.set('real', this.got); this.changed(); }
    }
    this.carrying = false;
    await kv.set('real', this.got);
    this.changed();
    if (lost.length) this.want(lost); // not in the app after all: Google records it
  }

  waiting(lang) { return this.queue[lang].length; }
  heldUntil(lang) { return this.hold[lang] > Date.now() ? this.hold[lang] : 0; }
  // The quota of the day is used up. Shorter holds, after a lost connection or too many requests in one minute, pass by themselves
  over(lang = 'ar') { return this.hold[lang] > Date.now() + 9e4 ? this.hold[lang] : 0; }
  // Why an Arabic recording will not arrive now. Those of real speakers do not depend on Google.
  stuck(key) { return real.has(key) ? '' : this.trouble?.kind ?? (this.over() ? 'quota' : ''); }

  // all: he wants whatever can be recorded today, also from what is kept for later in the day
  retry(all = false) {
    this.trouble = null;
    this.hold = { ar: 0, he: 0 };
    kv.set('hold', this.hold);
    if (all) {
      this.sent = { ar: 0, he: 0 };
      kv.set('eager', this.eager = nextReset());
      for (const c of Object.values(this.cap)) delete c.over;
      kv.set('cap', this.cap);
    }
    this.run('ar');
    this.run('he');
    this.changed();
  }

  // The first in line, together with others of its kind. What he will need only later goes along, because it is one request anyway.
  // What he is waiting for comes sooner without the others, so they stay behind when it is urgent or when there are plenty of requests
  batch(q, far = []) {
    const { lang, size, now, quick } = q[0], base = LIMIT[size], most = now ? ASKED[size] : Math.max(base, this.reach[`${lang} ${size}`]?.n ?? 0), out = [];
    let sum = 0;
    for (const c of now && (quick || this.quota(lang) > SMALL) ? q.filter((x) => x.now) : [...q, ...far]) {
      if (c.size !== size || (out.length && c.alone)) continue;
      sum += letters(c.text);
      if (out.length && (out.length >= most || sum > (LETTERS * Math.max(most, base)) / base)) break;
      out.push(c);
      if (c.alone) break;
    }
    return out;
  }
  // Groups grow as long as their recordings can be cut into single words: quickly at first, and slowly after a failure
  async stretch(group, clean) {
    const { lang, size } = group[0], k = `${lang} ${size}`, n = group.length, was = this.reach[k] ?? { n: LIMIT[size] };
    if (clean ? n < was.n || was.n >= MOST[size] : n <= LIMIT[size]) return;
    this.reach[k] = clean ? { ...was, n: Math.min(MOST[size], was.n + (was.slow ? 1 : Math.ceil(was.n / 3))) } : { n: Math.max(LIMIT[size], Math.floor(n * 0.7)), slow: true };
    await kv.set('reach', this.reach);
  }
  able(lang) { return !!settings.key && (lang === 'he' || !!settings.voice); }
  done(lang, keys) {
    this.queue[lang] = this.queue[lang].filter((c) => !keys.has(c.key));
    this.far[lang] = this.far[lang].filter((c) => !keys.has(c.key));
  }

  async run(lang) {
    if (this.busy[lang] || !this.able(lang)) return;
    this.busy[lang] = true;
    try {
      while (this.queue[lang].length && this.trouble?.lang !== lang) {
        const wait = this.heldUntil(lang);
        if (wait) {
          clearTimeout(this.timers[lang]);
          this.timers[lang] = setTimeout(() => this.run(lang), Math.min(wait - Date.now() + 200, 6e5));
          break;
        }
        if (this.deadline && Date.now() > this.deadline) break;
        const q = this.queue[lang];
        if (!q[0].now && (await this.early(lang))) continue;
        const group = this.batch(q, this.far[lang].filter((c) => !this.afloat[lang]?.has(c.key))), keys = new Set(group.map((c) => c.key));
        this.sent[lang] = Date.now();
        this.changed();
        try {
          await this.alone(lang, group);
          this.done(lang, keys);
        } catch (e) {
          await this.failed(lang, group, e);
        }
        this.changed();
      }
    } finally {
      this.busy[lang] = false;
      this.changed();
    }
    this.drift(lang);
  }

  // Waits a moment if the last request was sent less than a gap ago
  async early(lang) {
    const rest = this.sent[lang] + this.gap - Date.now(), wait = rest > 0 && rest <= this.gap; // more than that: the clock was put back
    if (wait) await new Promise((ok) => setTimeout(ok, Math.min(rest, 500)));
    return wait;
  }

  // The far ones, as long as the quota has something to spare. Whatever he needs in the meantime does not wait for them
  async drift(lang) {
    const free = () => this.far[lang].length && !this.queue[lang].length && !this.trouble && !this.heldUntil(lang) && navigator.onLine !== false && !(this.deadline && Date.now() > this.deadline);
    if (this.afloat[lang] || !this.able(lang) || !free()) return;
    this.afloat[lang] = new Set();
    try {
      while (free()) {
        if (!(await this.spare(lang))) {
          clearTimeout(this.timers[`far ${lang}`]);
          this.timers[`far ${lang}`] = setTimeout(() => this.drift(lang), Math.min(nextReset() - Date.now(), 36e5));
          break;
        }
        if (await this.early(lang)) continue;
        const group = this.batch(this.far[lang]);
        this.afloat[lang] = new Set(group.map((c) => c.key));
        this.sent[lang] = Date.now();
        await this.alone(`far-${lang}`, group);
        this.done(lang, this.afloat[lang]);
        this.changed();
      }
    } catch (e) {
      const keys = this.afloat[lang], day = e instanceof ApiError && e.kind === 'day';
      note('studio.far', `${lang} ${e.kind ?? 'bug'} ${e.message}`);
      if (day) await this.learn(lang, e.limit);
      else if (!['net', 'busy', 'slow', 'minute'].includes(e.kind)) for (const k of keys) this.tries.set(k, (this.tries.get(k) ?? 0) + 1);
      // a group that failed goes to the end of the line
      this.far[lang] = [...this.far[lang].filter((c) => !keys.has(c.key)), ...this.far[lang].filter((c) => keys.has(c.key) && !(this.tries.get(c.key) >= 3))];
      clearTimeout(this.timers[`far ${lang}`]);
      this.timers[`far ${lang}`] = setTimeout(() => this.drift(lang), day ? 36e5 : 9e4);
    } finally { this.afloat[lang] = null; }
  }

  async failed(lang, group, e) {
    const kind = e instanceof ApiError ? e.kind : 'bug';
    note('studio.fail', `${lang} ${group.length} ${kind} ${e.message}`);
    if (kind === 'day') await this.learn(lang, e.limit);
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
        ...this.queue[lang].filter((c) => keys.has(c.key) && this.tries.get(c.key) < 3).map((c) => ({ ...c, alone: true })),
      ];
    }
  }

  // How many requests a day there are is only known on the day they run out: Google may say it, otherwise it is what was sent
  async learn(lang, limit) {
    const u = await usage(), n = u.n[MODELS[lang][0]] ?? 0;
    this.cap[lang] = { n: limit >= n && limit <= 1000 ? limit : n, over: u.day };
    await kv.set('cap', this.cap);
  }
  quota(lang) { return this.cap[lang]?.n ?? QUOTA; }
  // How many days these Arabic recordings will take
  toGo(list) {
    const quota = this.quota('ar'), n = ['word', 'long'].reduce((s, k) => { const r = this.reach[`ar ${k}`]; return s + Math.ceil(list.filter((c) => c.size === k).length / (r?.slow ? r.n : MOST[k])); }, 0);
    return { left: list.length, quota, days: Math.ceil(n / Math.max(1, quota - KEPT)) };
  }
  // Is there a request to spare for what he does not need today? A few are kept while he is in the app, and during the day.
  // Once he has left it in the evening they would only be lost, so everything goes, until Google says that it is over.
  // That is also how the app finds out that it has more requests than before
  async spare(lang) {
    const u = await usage(), n = u.n[MODELS[lang][0]] ?? 0, known = this.quota(lang), away = this.deadline || globalThis.document?.hidden;
    if (this.cap[lang]?.over === u.day) return false;
    return (away && nextReset() - Date.now() < NIGHT) || this.eager > Date.now() || n > known || n < Math.max(1, known - KEPT);
  }
  // Is anything missing that could be recorded right now?
  async more() {
    for (const lang of ['ar', 'he']) if (this.able(lang) && !this.trouble && !this.over(lang) && (this.queue[lang].length || (this.far[lang].length && (await this.spare(lang))))) return true;
    return false;
  }

  // The app and its background worker take turns, so that nothing is recorded twice
  async alone(name, group) {
    const work = async () => {
      const have = new Set(await clips.keys()), left = group.filter((c) => c.redo || !have.has(c.key));
      for (const c of group) if (have.has(c.key)) this.have.add(c.key);
      if (left.length) await this.make(left);
    };
    return globalThis.navigator?.locks ? navigator.locks.request(`record-${name}`, work) : work();
  }
  // Back in the app: the background worker may have recorded in the meantime
  async sync() {
    this.have = new Set(await clips.keys());
    for (const lang of ['ar', 'he']) for (const l of [this.queue, this.far]) l[lang] = l[lang].filter((c) => c.redo || !this.have.has(c.key));
    Object.assign(this.hold, await kv.get('hold'));
    this.cap = (await kv.get('cap')) ?? this.cap;
    this.reach = (await kv.get('reach')) ?? this.reach;
    this.changed();
  }
  // Until everything that can be recorded now is recorded and checked
  async rest() {
    while (this.busy.ar || this.busy.he || this.afloat.ar || this.afloat.he || this.checks.size) await new Promise((ok) => setTimeout(ok, 250));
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
      await this.stretch(group, false);
      await this.make(group.slice(0, mid));
      return this.make(group.slice(mid));
    }
    await this.stretch(group, true);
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
    if (group[0].lang === 'ar') {
      const c = group[0].size === 'long' ? this.check(made, checkClips) : this.check(made.filter((r) => r.who), checkWho);
      this.checks.add(c);
      c.finally(() => this.checks.delete(c));
    }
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
      if (again.length && await this.second()) { this.queue.ar.push(...again); this.run('ar'); }
      if (wrong.length) this.changed();
    } catch (e) { note('studio.check.fail', e.message); }
  }

  // Second takes may use two requests a day, so they never eat up a small daily quota
  async second() {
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

  // Only if he asked for it: recordings that no lesson and no word uses are deleted after so many days
  async tidy(used, days) {
    const old = Date.now() - days * 864e5, gone = (await clips.all()).filter((c) => !c.real && c.at < old && !used(c.key));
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
