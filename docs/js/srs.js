// When each item comes back, how long the sentences may be by now, and what to study today.
// Boxes grow the gap after a first-hearing success and shrink it after a miss.
import { progress, saveProgress } from './store.js';
import { days, byId, short, SHORT } from './content.js';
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
  const d = today(now), it = (progress.items[id] ??= { b: 0, due: 0, n: 0, ok: 0, h: [] }), first = it.n === 0;
  it.from ??= d; // the day on which he first heard it. Version 15 did not write it down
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
export const fresh = (d) => short(d).filter((x) => !state(x.id));
export const dayDone = (d) => !fresh(d).length;
export const currentDay = () => days.find((d) => !dayDone(d)) ?? null;
export const currentWeek = () => (currentDay() ?? days.at(-1)).week;

// The next new day opens on a new calendar day; it can still be started early by choice
export function dayOpen(d, t = today()) {
  const at = days.indexOf(d);
  if (at < 1 || progress.days[d.id]) return true;
  const before = progress.days[days[at - 1].id];
  return !!before && before.start < t;
}

// ---------- how long ----------
// In a long sentence the end is over before he has worked out the beginning. So he starts with two or three words, and gets one more
// word at a time, when most sentences of the length he is at are clear to him. progress.span: the longest he may hear by now, in words
export const SPANS = [SHORT, 4, 5, 6, 7, 99];
export const GROW = 4; // new longer sentences a day
const ENOUGH = 12, CLEAR = 0.8;
export const within = (x) => x.len <= progress.span;
// Long sentences that he heard before version 16 do not come back all at once when their length has come, but a few a day, like new ones
const old = (x) => x.len > SHORT && !!state(x.id) && !state(x.id).from;
export const awake = (x) => within(x) && !old(x);
const sentences = () => [...byId.values()].filter((x) => x.kind === 's');

// How he does at the length he is at. Clear: understood at first hearing, right away or after it had come back. When he has set the
// length himself only what he heard since then counts, or the app would undo his choice at once
export function rung(span = progress.span) {
  const at = SPANS.indexOf(span), all = sentences().filter((x) => x.len <= span && x.len > (SPANS[at - 1] ?? 0));
  const met = all.map((x) => state(x.id)).filter((it) => it?.n && it.last > progress.since), clear = met.filter((it) => it.b > 1).length;
  return { met: met.length, clear, next: SPANS[at + 1] ?? null, up: at < SPANS.length - 1 && met.length >= Math.min(ENOUGH, all.length) && clear >= CLEAR * met.length };
}
// After a lesson. Returns the new length, or 0
export function climb() {
  const { up, next } = rung();
  return up ? (progress.span = next) : 0;
}
export function setSpan(n) { Object.assign(progress, { span: n, since: Date.now() }); return saveProgress(); }

// The days whose lesson he had before today
const behind = (t) => days.filter((d) => dayDone(d) && short(d).every((x) => (state(x.id).from ?? 0) < t));
// Their longer sentences, a few a day. They are made of the same words, and often of whole short sentences. Half of them have the length
// that he has just come to, and the others are shorter: the lessons go on, and every day leaves some of those behind
export function ripe(t = today()) {
  const long = (x) => x.len > SHORT, begun = sentences().filter((x) => state(x.id)?.from === t), lesson = currentDay() || begun.some((x) => !long(x));
  const n = Math.max(0, (lesson ? GROW : 2 * GROW) - begun.filter(long).length), before = SPANS[SPANS.indexOf(progress.span) - 1];
  const open = behind(t).flatMap((d) => d.s).filter((x) => long(x) && within(x) && (!state(x.id) || old(x))), top = open.filter((x) => x.len > before), rest = open.filter((x) => !(x.len > before));
  return [...top.slice(0, Math.max(Math.ceil(n / 2), n - rest.length)), ...rest].slice(0, n).sort((a, b) => a.len - b.len);
}
// A passage of the story is several sentences in a row, so it is only for reading until he follows sentences of any length. Then one a day
export function storyPart(t = today()) {
  if (progress.span < SPANS.at(-1) || days.some((d) => partDone(d.part) && today(progress.parts[d.part.id].at) === t)) return null;
  return behind(t).map((d) => d.part).find((p) => !partDone(p)) ?? null;
}

export function plan({ early = false } = {}) {
  const t = today(), d = currentDay(), take = d && (early || dayOpen(d, t)) ? d : null;
  const steps = [];
  const words = due(['w']).slice(0, 6), reviews = due(['s']).filter(awake).slice(0, take ? 12 : 20).sort((a, b) => a.len - b.len);
  if (words.length + reviews.length) steps.push({ type: 'review', items: [...words, ...reviews] });
  // the words come just before the sentences that need them
  const cards = forSession();
  if (cards.length) steps.push({ type: 'words', items: cards });
  const drill = take?.drill.filter((x) => !state(x.id)) ?? [];
  if (drill.length) steps.push({ type: 'drill', day: take, items: drill });
  if (take) steps.push({ type: 'new', day: take, items: fresh(take) });
  const more = ripe(t), part = storyPart(t);
  if (more.length) steps.push({ type: 'grow', items: more });
  if (part) steps.push({ type: 'story', items: [part] });
  // seconds for each piece, with a moment to think
  const first = (x) => 9 + 3 * x.len, sec = { words: () => 8, drill: () => 8, review: (x) => 6 + 1.5 * (x.len ?? 1), new: first, grow: first, story: () => 90 };
  return { day: take, waiting: d && !take ? d : null, steps, minutes: Math.max(1, Math.round(steps.reduce((s, x) => s + x.items.reduce((n, it) => n + sec[x.type](it), 0), 0) / 60)) };
}

export function openDay(d) {
  progress.days[d.id] ??= { start: today() };
  return saveProgress();
}

export function stats() {
  const all = Object.entries(progress.items).filter(([id]) => byId.get(id)?.kind === 's');
  const heard = all.filter(([, i]) => i.n);
  return {
    seen: all.length, total: sentences().length,
    firstTime: heard.filter(([, i]) => i.h[0] === 2).length, now: heard.filter(([, i]) => i.h.at(-1) >= 1.5).length, heard: heard.length,
    weak: heard.filter(([id, i]) => i.b <= 1 && i.h.at(-1) < 2 && awake(byId.get(id))).sort(([, a], [, b]) => a.b - b.b || a.h.at(-1) - b.h.at(-1)).map(([id]) => byId.get(id)),
  };
}
