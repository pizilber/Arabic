// What he studies today: which steps a lesson has, and which items are in each.
import { arKey } from '../course/clips.js';
import { SHORT, days, short } from '../course/content.js';
import { LONG, SPANS, awake, fromBefore, sentences, within } from '../course/length.js';
import { currentDay, dayDone, dayOpen, due, fresh, maySay, partDone, state, today } from '../course/srs.js';
import { progress } from '../phone/store.js';
import { isAskable } from '../recordings/studio.js';
import { count } from '../ui/html.js';
import { blend, forSession, weave } from '../words/choose.js';

export const GROW = 4; // new longer sentences a day
const SAY = 3; // one question of so many goes from Hebrew to Arabic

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

/** A sentence or a form the other way round: he is asked in Hebrew, and says it in Arabic. */
export const turn = (x) => ({ ...x, say: true, ask: x.he });

/**
 * Sentences and forms for him to say, n at most: those that are due, and in between some that he was never asked to say
 * before, the short ones first. He understands all of them by ear. here: what the lesson has already.
 */
function toSay(n, here, t) {
  if (n < 1) return [];
  const taken = new Set(here.map(arKey));
  const pick = (kind, all) => {
    const fresh = all.filter((x) => !state(x.id, true) && maySay(x.id, t));
    const fits = (x) => !taken.has(arKey(x)) && isAskable(x);
    return weave(due([kind], t, true), fresh)
      .map(turn)
      .filter(fits);
  };
  const byLength = sentences().sort((a, b) => a.len - b.len);
  const lines = pick('s', byLength).filter((x) => awake(x) && x.len <= LONG);
  const drills = days.flatMap((d) => d.drill);
  const forms = pick('w', drills).slice(0, Math.max(Math.round(n / 3), n - lines.length));
  return blend(forms, lines.slice(0, n - forms.length));
}
/**
 * Spreads them over the lesson, as many as it lacks to a third. The words have brought some of their own, and the drill
 * stays as it is, because its forms explain each other.
 */
function addToSay(steps, t) {
  const all = steps.flatMap((s) => s.items);
  const byEar = all.filter((x) => !x.say).length;
  const say = toSay(Math.round(byEar / (SAY - 1)) - (all.length - byEar), all, t);
  const open = steps.filter((s) => s.type !== 'words' && s.type !== 'drill');
  let rest = open.reduce((n, s) => n + s.items.length, 0);
  for (const s of open) {
    const some = say.splice(0, Math.round((say.length * s.items.length) / rest));
    rest -= s.items.length;
    s.items = blend(s.items, some);
  }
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
const toSaySeconds = (x) => 7 + 2 * (x.len ?? 1);
function minutes(steps) {
  const all = steps.flatMap((s) => s.items.map((x) => (x.say ? toSaySeconds(x) : SECONDS[s.type](x))));
  return Math.max(1, Math.round(all.reduce((sum, n) => sum + n, 0) / 60));
}

/**
 * steps: [{ type, items, day }], in their order: review, words, drill, new, grow, story. Between the items by ear stand
 * those that he is to say. day: the new day that is studied, if one is open.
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
  const forms = due(['w']).slice(0, day ? 4 : 6);
  const reviews = due(['s'])
    .filter(awake)
    .slice(0, day ? 8 : 14)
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
  addToSay(steps, t);
  const part = storyPart(t);
  if (part) add('story', [part]);
  return { day, waiting: next && !day ? next : null, steps, minutes: minutes(steps) };
}

// "12 חזרות, 10 משפטים קצרים, 11 שאלות מעברית לערבית"
const NAMES = {
  drill: (s) => `${s.items.length} ${s.day.what ?? 'מילים עם סיומות'}`,
  review: (s) => count(s.items.length, 'חזרה אחת', 'חזרות'),
  new: (s) => count(s.items.length, 'משפט קצר אחד', 'משפטים קצרים'),
  grow: (s) => count(s.items.length, 'משפט אחד ארוך יותר', 'משפטים ארוכים יותר'),
  story: (s) => `קטע ${s.items[0].n} מהסיפור`,
  words: (s) => count(s.items.length, 'מילה אחת', 'מילים'),
};
export function planText({ steps }) {
  const byEar = steps.map((s) => ({ ...s, items: s.items.filter((x) => !x.say) })).filter((s) => s.items.length);
  const say = steps.flatMap((s) => s.items).filter((x) => x.say).length;
  const all = byEar.map((s) => NAMES[s.type](s));
  if (say) all.push(count(say, 'שאלה אחת מעברית לערבית', 'שאלות מעברית לערבית'));
  return all.join(', ');
}
