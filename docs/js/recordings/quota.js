// How much may be recorded today, and how much goes into one request.
// Google counts requests and not words, so the fuller the better, as long as the daily quota is a small one.
import { MODELS, nextReset, usage } from '../ai/google.js';
import { letters } from '../course/arabic.js';
import { kv } from '../phone/store.js';

// How many texts go into one request: at first, at most, and when he is waiting for it
const FIRST = { word: 10, long: 8 };
const MOST = { word: 20, long: 14 };
const ASKED = { word: 10, long: 5 };
const LETTERS = 420; // in a first group, at most
const PLENTY = 20; // with more requests a day than that, nothing goes along with what he is waiting for
const UNKNOWN = 10; // requests a day until the real number is known
const KEPT = 3; // of them are kept for what he asks for
const SECOND = 2; // requests a day for second takes
// The last hours before the quota starts again. In Israel: from 9 in the evening until 10 in the morning
const NIGHT = 13 * 36e5;

export class Quota {
  // Requests a day, as far as is known: { n, over }. Learned when Google says that the quota is over, on the day "over"
  cap = {};
  reach = {}; // how many texts went well in one request, by language and kind: { n, slow }
  eager = 0; // until when nothing is kept, because he asked for everything now

  async load() {
    this.cap = (await kv.get('cap')) ?? {};
    this.reach = (await kv.get('reach')) ?? {};
    this.eager = (await kv.get('eager')) ?? 0;
  }
  /** The background worker may have learned something in the meantime. */
  async reload() {
    this.cap = (await kv.get('cap')) ?? this.cap;
    this.reach = (await kv.get('reach')) ?? this.reach;
  }

  // ---------- requests a day ----------
  perDay(lang) {
    return this.cap[lang]?.n ?? UNKNOWN;
  }
  /**
   * How many there are is only known on the day they run out: Google may say it (limit), otherwise it is what was sent.
   */
  async learn(lang, limit) {
    const { day, n } = await sentToday(lang);
    this.cap[lang] = { n: limit >= n && limit <= 1000 ? limit : n, over: day };
    await kv.set('cap', this.cap);
  }
  /** He wants whatever can be recorded today, also from what is kept for later in the day. */
  useAll() {
    this.eager = nextReset();
    for (const c of Object.values(this.cap)) delete c.over;
    kv.set('eager', this.eager);
    kv.set('cap', this.cap);
  }
  /**
   * Is there a request to spare for what he does not need today? A few are kept while he is in the app, and during the
   * day. Once he has left it (away) in the evening they would only be lost, so everything goes, until Google says that
   * it is over. That is also how the app finds out that it has more requests than before.
   */
  async spare(lang, away) {
    const { day, n } = await sentToday(lang);
    const known = this.perDay(lang);
    if (this.cap[lang]?.over === day) return false;
    if (away && nextReset() - Date.now() < NIGHT) return true;
    return this.eager > Date.now() || n > known || n < Math.max(1, known - KEPT);
  }
  /** Second takes may use only a few requests a day, so they never eat up a small daily quota. */
  async secondTake() {
    const day = new Date().toDateString();
    const used = await kv.get('redo');
    const n = used?.day === day ? used.n : 0;
    if (n >= SECOND) return false;
    await kv.set('redo', { day, n: n + 1 });
    return true;
  }

  // ---------- texts in one request ----------
  /**
   * The first in line, together with others of its kind. What he will need only later goes along, because it is one
   * request anyway. What he is waiting for comes sooner without the others, so they stay behind when it is urgent or
   * when there are plenty of requests.
   */
  group(queue, far = []) {
    const { lang, size, now, quick } = queue[0];
    const first = FIRST[size];
    const most = now ? ASKED[size] : Math.max(first, this.reach[`${lang} ${size}`]?.n ?? 0);
    const mostLetters = (LETTERS * Math.max(most, first)) / first;
    const onlyNow = now && (quick || this.perDay(lang) > PLENTY);
    const out = [];
    let sum = 0;
    for (const c of onlyNow ? queue.filter((x) => x.now) : [...queue, ...far]) {
      if (c.size !== size || (out.length && c.alone)) continue;
      sum += letters(c.text);
      if (out.length && (out.length >= most || sum > mostLetters)) break;
      out.push(c);
      if (c.alone) break;
    }
    return out;
  }
  /**
   * Groups grow as long as their recordings can be cut into single texts (clean): quickly at first, and slowly after a
   * failure.
   */
  async stretch(group, clean) {
    const { lang, size } = group[0];
    const key = `${lang} ${size}`;
    const was = this.reach[key] ?? { n: FIRST[size] };
    if (clean) {
      if (group.length < was.n || was.n >= MOST[size]) return;
      const step = was.slow ? 1 : Math.ceil(was.n / 3);
      this.reach[key] = { ...was, n: Math.min(MOST[size], was.n + step) };
    } else {
      if (group.length <= FIRST[size]) return;
      this.reach[key] = { n: Math.max(FIRST[size], Math.floor(group.length * 0.7)), slow: true };
    }
    await kv.set('reach', this.reach);
  }

  /** How many days these Arabic recordings will take. */
  toGo(list) {
    const quota = this.perDay('ar');
    const requests = (size) => {
      const r = this.reach[`ar ${size}`];
      return Math.ceil(list.filter((c) => c.size === size).length / (r?.slow ? r.n : MOST[size]));
    };
    const days = Math.ceil((requests('word') + requests('long')) / Math.max(1, quota - KEPT));
    return { left: list.length, quota, days };
  }
}

async function sentToday(lang) {
  const { day, n } = await usage();
  return { day, n: n[MODELS[lang][0]] ?? 0 };
}
