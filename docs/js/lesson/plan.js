// What he studies today: which steps a lesson has, and which items are in each.
import { SHORT, days, short } from '../course/content.js';
import { SPANS, awake, fromBefore, sentences, within } from '../course/length.js';
import { currentDay, dayDone, dayOpen, due, fresh, partDone, state, today } from '../course/srs.js';
import { progress } from '../phone/store.js';
import { count } from '../ui/html.js';
import { forSession } from '../words/choose.js';

export const GROW = 4; // new longer sentences a day

// The days whose lesson he had before today
const behind = (t) => days.filter((d) => dayDone(d) && short(d).every((x) => (state(x.id).from ?? 0) < t));

/**
 * The longer sentences of today: a few of the days behind him. They are made of the same words, and often of whole
 * short sentences. Half of them have the length that he has just come to, and the others are shorter: the lessons go
 * on, and every day leaves some of those behind.
 */
export function ripe(t = today()) {
  const long = (x) => x.len > SHORT;
  const begun = sentences().filter((x) => state(x.id)?.from === t);
  const lesson = currentDay() || begun.some((x) => !long(x));
  const n = Math.max(0, (lesson ? GROW : 2 * GROW) - begun.filter(long).length);

  const open = behind(t)
    .flatMap((d) => d.s)
    .filter((x) => long(x) && within(x) && (!state(x.id) || fromBefore(x)));
  const before = SPANS[SPANS.indexOf(progress.span) - 1];
  const top = open.filter((x) => x.len > before);
  const rest = open.filter((x) => !(x.len > before));
  const half = Math.max(Math.ceil(n / 2), n - rest.length);
  return [...top.slice(0, half), ...rest].slice(0, n).sort((a, b) => a.len - b.len);
}

// A passage of the story is several sentences in a row, so it is only for reading until he follows sentences of any
// length. Then one a day
function storyPart(t) {
  if (progress.span < SPANS.at(-1)) return null;
  const heardToday = (d) => partDone(d.part) && today(progress.parts[d.part.id].at) === t;
  if (days.some(heardToday)) return null;
  const parts = behind(t).map((d) => d.part);
  return parts.find((p) => !partDone(p)) ?? null;
}

// Seconds for each piece, with a moment to think
const newSentence = (x) => 9 + 3 * x.len;
const SECONDS = {
  words: () => 8,
  drill: () => 8,
  review: (x) => 6 + 1.5 * (x.len ?? 1),
  new: newSentence,
  grow: newSentence,
  story: () => 90,
};
function minutes(steps) {
  const all = steps.flatMap((s) => s.items.map((x) => SECONDS[s.type](x)));
  return Math.max(1, Math.round(all.reduce((sum, n) => sum + n, 0) / 60));
}

/**
 * steps: [{ type, items, day }], in their order: review, words, drill, new, grow, story. day: the new day that is
 * studied, if one is open.
 * waiting: the day that opens tomorrow. early: he wants to begin with it already now.
 */
export function plan({ early = false } = {}) {
  const t = today();
  const next = currentDay();
  const day = next && (early || dayOpen(next, t)) ? next : null;
  const steps = [];
  const add = (type, items, more) => {
    if (items.length) steps.push({ type, ...more, items });
  };
  const forms = due(['w']).slice(0, 6);
  const reviews = due(['s'])
    .filter(awake)
    .slice(0, day ? 12 : 20)
    .sort((a, b) => a.len - b.len);
  add('review', [...forms, ...reviews]);
  // the words come just before the sentences that need them
  add('words', forSession());
  if (day) {
    const drill = day.drill.filter((x) => !state(x.id));
    add('drill', drill, { day });
    add('new', fresh(day), { day });
  }
  add('grow', ripe(t));
  const part = storyPart(t);
  if (part) add('story', [part]);
  return { day, waiting: next && !day ? next : null, steps, minutes: minutes(steps) };
}

// "10 משפטים קצרים, 12 חזרות"
const NAMES = {
  drill: (s) => `${s.items.length} ${s.day.what ?? 'מילים עם סיומות'}`,
  review: (s) => count(s.items.length, 'חזרה אחת', 'חזרות'),
  new: (s) => count(s.items.length, 'משפט קצר אחד', 'משפטים קצרים'),
  grow: (s) => count(s.items.length, 'משפט אחד ארוך יותר', 'משפטים ארוכים יותר'),
  story: (s) => `קטע ${s.items[0].n} מהסיפור`,
  words: (s) => count(s.items.length, 'מילה אחת', 'מילים'),
};
export const planText = (p) => p.steps.map((s) => NAMES[s.type](s)).join(', ');
