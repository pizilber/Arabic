// The recordings: which of them are on the phone, which are still to be made, and when the next request to Google goes
// out.
//
//   queue  what he needs today and tomorrow, and before it what he is waiting for right now (now)
//   far    what he will need only later. One group at a time, when nothing else waits, from what is left of the quota
//
// What is needed, and in which order, is decided in need.js. How many requests there are stands in quota.js, how one is
// made in make.js. Recordings of real speakers do not come from Google, they are only copied (speakers.js).
import { ApiError, nextReset } from '../ai/google.js';
import { arKey, heKey } from '../course/clips.js';
import { real } from '../course/real.js';
import { clips, kv, note, settings } from '../phone/store.js';
import { proofread, recordGroup } from './make.js';
import { Quota } from './quota.js';
import { Speakers } from './speakers.js';

const LANGS = ['ar', 'he'];
// Trouble that ends all work until he has done something about it, and trouble that passes by itself
const STOPS = ['key', 'credit', 'nofree', 'missing', 'blocked'];
const PASSES = ['net', 'busy', 'slow'];
const TRIES = 3; // a text that Google has refused so often is left alone
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

class Studio extends EventTarget {
  have = new Set(); // keys of the recordings on the phone
  queue = { ar: [], he: [] };
  far = { ar: [], he: [] };
  busy = { ar: false, he: false }; // the queue is being worked on
  afloat = { ar: null, he: null }; // keys of the far group that is being made
  hold = { ar: 0, he: 0 }; // no requests until then
  trouble = null; // { lang, kind, message }
  tries = new Map(); // how often a text was refused
  timers = {};
  // Between two requests that can wait. Google also counts by the minute, and what he asks for has to find room
  gap = 30000;
  sent = { ar: 0, he: 0 }; // when the last request was sent
  checks = new Set(); // recordings that are still being proofread
  deadline = 0; // the background worker has only a few minutes
  quota = new Quota();
  speakers = new Speakers(this);

  async init() {
    this.have = new Set(await clips.keys());
    await this.speakers.load();
    Object.assign(this.hold, await kv.get('hold'));
    await this.quota.load();
    await this.speakers.tidy();
  }
  /** Back in the app: the background worker may have recorded in the meantime. */
  async sync() {
    this.have = new Set(await clips.keys());
    const open = (c) => c.redo || !this.have.has(c.key);
    for (const lang of LANGS) {
      this.queue[lang] = this.queue[lang].filter(open);
      this.far[lang] = this.far[lang].filter(open);
    }
    Object.assign(this.hold, await kv.get('hold'));
    await this.quota.reload();
    this.changed();
  }
  changed() {
    this.dispatchEvent(new Event('change'));
  }

  // ---------- what is there, and why something is not ----------
  /** Those that are not on the phone, each once. */
  missing(list) {
    const seen = new Set(this.have);
    return list.filter((c) => !seen.has(c.key) && seen.add(c.key));
  }
  waiting(lang) {
    return this.queue[lang].length;
  }
  heldUntil(lang) {
    return this.hold[lang] > Date.now() ? this.hold[lang] : 0;
  }
  /**
   * Until when the quota of the day is used up, or 0. Shorter holds, after a lost connection or too many requests in
   * one minute, pass by themselves.
   */
  over(lang = 'ar') {
    return this.hold[lang] > Date.now() + 9e4 ? this.hold[lang] : 0;
  }
  /** Why an Arabic recording will not arrive now. Those of real speakers do not depend on Google. */
  stuck(key) {
    if (real.has(key)) return '';
    return this.trouble?.kind ?? (this.over() ? 'quota' : '');
  }
  able(lang) {
    return !!settings.key && (lang === 'he' || !!settings.voice);
  }
  late() {
    return !!this.deadline && Date.now() > this.deadline;
  }

  // ---------- what is to be recorded ----------
  /** The standing order of work, by need. What he is waiting for right now stays ahead of it. */
  plan(soon, far) {
    const need = this.missing([...soon, ...far]);
    const near = new Set(soon.map((c) => c.key));
    this.speakers.bring(need.filter((c) => real.has(c.key)));
    for (const lang of LANGS) {
      const now = this.queue[lang].filter((c) => c.now || c.redo);
      const first = new Set(now.map((c) => c.key));
      const refused = (c) => this.tries.get(c.key) >= TRIES;
      const mine = need.filter((c) => c.lang === lang && !real.has(c.key) && !refused(c) && !first.has(c.key));
      this.queue[lang] = [...now, ...mine.filter((c) => near.has(c.key))];
      this.far[lang] = mine.filter((c) => !near.has(c.key));
      this.run(lang);
    }
    this.changed();
  }
  /** front: jump the line. now: he is waiting for it at this moment. quick: and it takes nothing else along. */
  want(list, { front = false, now = front, quick = false } = {}) {
    const need = this.missing(list);
    this.speakers.bring(
      need.filter((c) => real.has(c.key)),
      front,
    );
    for (const lang of LANGS) {
      const mine = need.filter((c) => c.lang === lang && !real.has(c.key));
      if (!mine.length) continue;
      const add = now ? mine.map((c) => ({ ...c, now: 1, quick })) : mine;
      const here = this.queue[lang];
      const among = (l) => (c) => l.some((q) => q.key === c.key);
      this.queue[lang] = front
        ? [...add, ...here.filter((c) => !among(add)(c))]
        : [...here, ...add.filter((c) => !among(here)(c))];
      this.run(lang);
    }
    this.changed();
  }
  /** all: he wants whatever can be recorded today, also from what is kept for later in the day. */
  retry(all = false) {
    this.trouble = null;
    this.hold = { ar: 0, he: 0 };
    kv.set('hold', this.hold);
    if (all) {
      this.sent = { ar: 0, he: 0 };
      this.quota.useAll();
    }
    for (const lang of LANGS) this.run(lang);
    this.changed();
  }
  done(lang, keys) {
    const open = (c) => !keys.has(c.key);
    this.queue[lang] = this.queue[lang].filter(open);
    this.far[lang] = this.far[lang].filter(open);
  }

  // ---------- the work ----------
  /** Works through the queue, and then through what is far. */
  async run(lang) {
    if (this.busy[lang] || !this.able(lang)) return;
    this.busy[lang] = true;
    try {
      while (this.queue[lang].length && this.trouble?.lang !== lang) {
        const until = this.heldUntil(lang);
        if (until) {
          this.later(lang, () => this.run(lang), Math.min(until - Date.now() + 200, 6e5));
          break;
        }
        if (this.late()) break;
        const queue = this.queue[lang];
        if (!queue[0].now && (await this.tooSoon(lang))) continue;
        const free = this.far[lang].filter((c) => !this.afloat[lang]?.has(c.key));
        const group = this.quota.group(queue, free);
        this.sent[lang] = Date.now();
        this.changed();
        try {
          await this.alone(lang, group);
          this.done(lang, new Set(group.map((c) => c.key)));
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
  /**
   * The far ones, as long as the quota has something to spare. Whatever he needs in the meantime does not wait for
   * them.
   */
  async drift(lang) {
    const free = () =>
      this.far[lang].length &&
      !this.queue[lang].length &&
      !this.trouble &&
      !this.heldUntil(lang) &&
      navigator.onLine !== false &&
      !this.late();
    if (this.afloat[lang] || !this.able(lang) || !free()) return;
    this.afloat[lang] = new Set();
    const again = (ms) => this.later(`far ${lang}`, () => this.drift(lang), ms);
    try {
      while (free()) {
        if (!(await this.spare(lang))) {
          again(Math.min(nextReset() - Date.now(), 36e5));
          break;
        }
        if (await this.tooSoon(lang)) continue;
        const group = this.quota.group(this.far[lang]);
        this.afloat[lang] = new Set(group.map((c) => c.key));
        this.sent[lang] = Date.now();
        await this.alone(`far-${lang}`, group);
        this.done(lang, this.afloat[lang]);
        this.changed();
      }
    } catch (e) {
      const kind = e instanceof ApiError ? e.kind : 'bug';
      note('studio.far', `${lang} ${kind} ${e.message}`);
      if (kind === 'day') await this.quota.learn(lang, e.limit);
      else if (kind !== 'minute' && !PASSES.includes(kind)) this.refused(this.afloat[lang]);
      this.toTheEnd(this.far, lang, this.afloat[lang]);
      again(kind === 'day' ? 36e5 : 9e4);
    } finally {
      this.afloat[lang] = null;
    }
  }
  later(name, fn, ms) {
    clearTimeout(this.timers[name]);
    this.timers[name] = setTimeout(fn, ms);
  }
  // Waits a moment if the last request was sent less than a gap ago
  async tooSoon(lang) {
    const rest = this.sent[lang] + this.gap - Date.now();
    if (rest <= 0 || rest > this.gap) return false; // more than that: the clock was put back
    await pause(Math.min(rest, 500));
    return true;
  }
  spare(lang) {
    return this.quota.spare(lang, this.deadline || globalThis.document?.hidden);
  }

  // ---------- when it does not work ----------
  async failed(lang, group, e) {
    const kind = e instanceof ApiError ? e.kind : 'bug';
    note('studio.fail', `${lang} ${group.length} ${kind} ${e.message}`);
    if (kind === 'day') await this.quota.learn(lang, e.limit);
    if (kind === 'day' || kind === 'minute') {
      this.hold[lang] = e.until;
      await kv.set('hold', this.hold);
    } else if (PASSES.includes(kind)) {
      this.hold[lang] = Date.now() + 20000;
    } else if (STOPS.includes(kind)) {
      this.trouble = { lang, kind, message: e.message };
    } else {
      // a text the service keeps refusing must not block the rest
      const keys = new Set(group.map((c) => c.key));
      this.refused(keys);
      this.toTheEnd(this.queue, lang, keys, { alone: true });
    }
  }
  refused(keys) {
    for (const k of keys) this.tries.set(k, (this.tries.get(k) ?? 0) + 1);
  }
  // Those that failed go to the end of the line, unless they were refused too often
  toTheEnd(lines, lang, keys, more = null) {
    const line = lines[lang];
    const again = line.filter((c) => keys.has(c.key) && !(this.tries.get(c.key) >= TRIES));
    lines[lang] = [...line.filter((c) => !keys.has(c.key)), ...(more ? again.map((c) => ({ ...c, ...more })) : again)];
  }

  // ---------- one request ----------
  // The app and its background worker take turns, so that nothing is recorded twice
  async alone(name, group) {
    const work = async () => {
      const here = new Set(await clips.keys());
      for (const c of group) if (here.has(c.key)) this.have.add(c.key);
      const left = group.filter((c) => c.redo || !here.has(c.key));
      if (left.length) await this.make(left);
    };
    return globalThis.navigator?.locks ? navigator.locks.request(`record-${name}`, work) : work();
  }
  async make(group) {
    const made = await recordGroup(group);
    await this.quota.stretch(group, !!made);
    if (!made) {
      const half = Math.ceil(group.length / 2);
      await this.make(group.slice(0, half));
      return this.make(group.slice(half));
    }
    for (const rec of made) {
      await clips.set(rec.key, rec);
      this.have.add(rec.key);
    }
    this.changed();
    if (group[0].lang !== 'ar') return;
    const check = this.check(made);
    this.checks.add(check);
    check.finally(() => this.checks.delete(check));
  }
  async check(made) {
    try {
      const { wrong, again } = await proofread(made);
      if (again.length && (await this.quota.secondTake())) {
        this.queue.ar.push(...again);
        this.run('ar');
      }
      if (wrong) this.changed();
    } catch (e) {
      note('studio.check.fail', e.message);
    }
  }

  // ---------- for the background worker ----------
  /** Is anything missing that could be recorded right now? */
  async more() {
    for (const lang of LANGS) {
      if (!this.able(lang) || this.trouble || this.over(lang)) continue;
      if (this.queue[lang].length || (this.far[lang].length && (await this.spare(lang)))) return true;
    }
    return false;
  }
  /** Until everything that can be recorded now is recorded and checked. */
  async rest() {
    const working = () => LANGS.some((lang) => this.busy[lang] || this.afloat[lang]) || this.checks.size;
    while (working()) await pause(250);
  }

  // ---------- single recordings ----------
  /** A recording that he has chosen. */
  async keep(rec) {
    await clips.set(rec.key, rec);
    this.have.add(rec.key);
    this.changed();
  }
  async drop(key) {
    await clips.del(key);
    this.have.delete(key);
  }
  /** Only if he asked for it: recordings that no lesson and no word uses are deleted after so many days. */
  async tidy(used, days) {
    const old = Date.now() - days * 864e5;
    const gone = (await clips.all()).filter((c) => !c.real && c.at < old && !used(c.key));
    for (const c of gone) await this.drop(c.key);
    const bytes = gone.reduce((sum, c) => sum + (c.wav?.size ?? 0), 0);
    if (gone.length) note('studio.tidy', `${gone.length} recordings, ${Math.round(bytes / 1e6)} MB`);
  }
  /** Another voice: everything in this language is recorded anew. */
  async forget(lang) {
    const mine = (k) => k.startsWith(`${lang}:`) || (lang === 'ar' && k.startsWith('cmp:'));
    for (const key of await clips.keys()) if (mine(key)) await this.drop(key);
    this.queue[lang] = [];
    this.changed();
  }
}
export const studio = new Studio();

/** Is everything there that he hears of this item? */
export const isRecorded = (item) => (item.kind === 'p' ? item.s : [item]).every((x) => studio.have.has(arKey(x)));
/** An item that he is to say, with its question. He may have chosen that the phone itself says all Hebrew. */
export const isAskable = (item) =>
  isRecorded(item) && (settings.heSpeech === 'phone' || studio.have.has(heKey(item.ask)));
