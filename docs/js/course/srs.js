// When each sentence and form of the lessons comes back, and which day of the course he is at.
// Boxes grow the gap after a first-hearing success and shrink it after a miss. The words of the bank have a schedule of
// their own (words/schedule.js).
import { progress, saveProgress } from '../phone/store.js';
import { byId, days, short } from './content.js';

const GAPS = [1, 1, 3, 7, 14, 30, 60]; // days, for each box
const DAY = 86400000;

/** The number of the day. A study day turns over at 3 in the morning, not at midnight. */
export function today(t = Date.now()) {
  const d = new Date(t - 3 * 3600000);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
}

/** All that is known about the items, by their id. say: from Hebrew to Arabic, which has a record of its own. */
export const records = (say) => (say ? progress.sayItems : progress.items);
/**
 * What is known about an item, or nothing when he has not had it yet in this direction.
 * b: box, due: day, n: answers, ok: understood at once, h: the last scores, from: the day of the first time, last: the
 * moment of the last one.
 */
export const state = (id, say = false) => records(say)[id];
/** Understood at first hearing, right away or after it had come back. it: what is known about an item. */
export const isClear = (it) => it.b > 1;

// The two directions never come on the same day, because the first one would give the second away
const saidOn = (id, d) => !!state(id, true) && today(state(id, true).last) === d;
/** May he be asked on day d to say it in Arabic? Only what he understands by ear. */
export function maySay(id, d = today()) {
  const it = state(id);
  return !!it && isClear(it) && today(it.last) < d;
}

function box(b, score, first) {
  if (score === 2) return first ? 2 : Math.min(b + 1, GAPS.length - 1);
  if (score === 1.5) return Math.max(1, Math.min(b, 2));
  if (score === 1) return Math.max(0, b - 1);
  return 0;
}
/** score: 2 understood on first hearing, 1.5 after a repeat, 1 partly, 0 not, null only heard. */
export function record(id, score, now = Date.now(), say = false) {
  const d = today(now);
  const it = (records(say)[id] ??= { b: 0, due: 0, n: 0, ok: 0, h: [] });
  it.from ??= d; // version 15 did not write it down
  if (score === null) {
    it.due = d + 1;
  } else {
    it.b = box(it.b, score, it.n === 0);
    it.due = d + GAPS[it.b];
    it.n++;
    if (score === 2) it.ok++;
    it.h = [...it.h, score].slice(-12);
  }
  it.last = now;
  return it;
}

/** What is to come back by day d, the weakest first. */
export function due(kinds, d = today(), say = false) {
  const may = (id) => (say ? maySay(id, d) : !saidOn(id, d));
  return Object.entries(records(say))
    .filter(([id, it]) => it.due <= d && byId.has(id) && kinds.includes(byId.get(id).kind) && may(id))
    .sort(([, a], [, b]) => a.b - b.b || a.due - b.due)
    .map(([id]) => byId.get(id));
}

// ---------- the days of the course ----------
export const partDone = (p) => !!progress.parts[p.id];
/** The short sentences of a day that he has not heard yet. */
export const fresh = (d) => short(d).filter((x) => !state(x.id));
export const dayDone = (d) => !fresh(d).length;
export const currentDay = () => days.find((d) => !dayDone(d)) ?? null;
export const currentWeek = () => (currentDay() ?? days.at(-1)).week;

/** The next new day opens on a new calendar day; it can still be started early by choice. */
export function dayOpen(d, t = today()) {
  const at = days.indexOf(d);
  if (at < 1 || progress.days[d.id]) return true;
  const before = progress.days[days[at - 1].id];
  return !!before && before.start < t;
}
export function openDay(d) {
  progress.days[d.id] ??= { start: today() };
  return saveProgress();
}
export const studiedToday = (t) => progress.log.some((l) => l.d === t);
