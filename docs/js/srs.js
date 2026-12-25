// When each item comes back. Boxes grow the gap after a first-hearing success and shrink it after a miss.
import { progress, saveProgress } from './store.js';
import { days, talks, byId } from './content.js';
import { forSession } from './bank.js';

export const GAPS = [1, 1, 3, 7, 14, 30, 60];
const DAY = 86400000;

// A study day turns over at 3 in the morning, not at midnight
export function today(t = Date.now()) {
  const d = new Date(t - 3 * 3600000);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
}

export const state = (id) => progress.items[id];

// score: 2 understood on first hearing, 1.5 after a repeat, 1 partly, 0 not, null only heard
export function record(id, score, now = Date.now()) {
  const it = (progress.items[id] ??= { b: 0, due: 0, n: 0, ok: 0, h: [] }), first = it.n === 0, d = today(now);
  if (score === null) {
    it.due = d + 1;
  } else {
    if (score === 2) it.b = first ? 2 : Math.min(it.b + 1, GAPS.length - 1);
    else if (score === 1.5) it.b = Math.max(1, Math.min(it.b, 2));
    else if (score === 1) it.b = Math.max(0, it.b - 1);
    else it.b = 0;
    it.due = d + GAPS[it.b];
    it.n++;
    if (score === 2) it.ok++;
    it.h = [...it.h, score].slice(-12);
  }
  it.last = now;
  return it;
}

export function due(kinds, d = today()) {
  return Object.entries(progress.items)
    .filter(([id, it]) => it.due <= d && byId.has(id) && kinds.includes(byId.get(id).kind))
    .sort(([, a], [, b]) => a.b - b.b || a.due - b.due)
    .map(([id]) => byId.get(id));
}

export const partDone = (p) => !!progress.parts[p.id];
export const fresh = (d) => d.s.filter((x) => !state(x.id));
export const dayDone = (d) => !fresh(d).length && partDone(d.part);
export const currentDay = () => days.find((d) => !dayDone(d)) ?? null;
export const currentWeek = () => (currentDay() ?? days.at(-1)).week;

// The next new day opens on a new calendar day; it can still be started early by choice
export function dayOpen(d, t = today()) {
  const at = days.indexOf(d);
  if (at < 1 || progress.days[d.id]) return true;
  const before = progress.days[days[at - 1].id];
  return !!before && before.start < t;
}

// The interviews go on by one part a day, whatever day of the course it is
export function talkPart(t = today()) {
  const all = talks.flatMap((x) => x.p), p = all.find((x) => !partDone(x));
  return p && !all.some((x) => partDone(x) && today(progress.parts[x.id].at) === t) ? p : null;
}

export function plan({ early = false } = {}) {
  const t = today(), d = currentDay(), take = d && (early || dayOpen(d, t)) ? d : null;
  const steps = [];
  const words = due(['w']).slice(0, 6), reviews = due(['s']).slice(0, take ? 8 : 16);
  if (words.length + reviews.length) steps.push({ type: 'review', items: [...words, ...reviews] });
  // the words come just before the sentences that need them
  const cards = forSession();
  if (cards.length) steps.push({ type: 'words', items: cards });
  const drill = take?.drill.filter((x) => !state(x.id)) ?? [];
  if (drill.length) steps.push({ type: 'drill', day: take, items: drill });
  if (take && fresh(take).length) steps.push({ type: 'new', day: take, items: fresh(take) });
  if (take && !partDone(take.part)) steps.push({ type: 'story', day: take, items: [take.part] });
  const part = talkPart(t);
  if (part) steps.push({ type: 'talk', part, items: [...part.s.filter((x) => !state(x.id)), part] });
  const sec = { words: 12, drill: 11, review: 20, new: 46, story: 150, talk: 46 };
  return { day: take, waiting: d && !take ? d : null, steps, minutes: Math.max(1, Math.round(steps.reduce((s, x) => s + x.items.length * sec[x.type], 0) / 60)) };
}

export function openDay(d) {
  progress.days[d.id] ??= { start: today() };
  return saveProgress();
}

export function stats() {
  const all = Object.entries(progress.items).filter(([id]) => byId.get(id)?.kind === 's');
  const heard = all.filter(([, i]) => i.n);
  return {
    seen: all.length, total: [...byId.values()].filter((x) => x.kind === 's').length,
    firstTime: heard.filter(([, i]) => i.h[0] === 2).length, now: heard.filter(([, i]) => i.h.at(-1) >= 1.5).length, heard: heard.length,
    weak: heard.filter(([, i]) => i.b <= 1 && i.h.at(-1) < 2).sort(([, a], [, b]) => a.b - b.b || a.h.at(-1) - b.h.at(-1)).map(([id]) => byId.get(id)),
  };
}
