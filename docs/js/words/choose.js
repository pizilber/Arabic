// Which words he studies now: what is due, what is new, one round of cards, and the words inside a lesson.
import { days, talks } from '../course/content.js';
import { currentDay, partDone, today } from '../course/srs.js';
import { progress, settings } from '../phone/store.js';
import { isAskable, isRecorded } from '../recordings/studio.js';
import { bank, ownWords, wordsIn } from './bank.js';
import { family, flip, lead, sayable } from './meanings.js';
import { book, level, started, wish } from './schedule.js';
import { usesOf } from './uses.js';

/** How many words there are at each level. Of words that say the same only one counts when he is to say it. */
export function levels(say = false) {
  const n = [0, 0, 0, 0];
  for (const w of bank.values()) if (!say || (sayable(w) && lead(w) === w)) n[level(w.id, say)]++;
  return n;
}

// The two directions of a word never come on the same day, because the first one would give the second away
function turnedToday(w, t, say) {
  if (!say) return progress.say[lead(w).id]?.at === t;
  return family(w).some((x) => progress.words[x.id]?.n && progress.words[x.id].at === t);
}
/** The words that are to come back by day t. Those that he asked for come first. */
export function dueWords(t = today(), say = false) {
  const wanted = (w) => (wish(say)[w.id] ? 1 : 0);
  return Object.entries(book(say))
    .filter(([id, m]) => m.due <= t && bank.has(id))
    .map(([id, m]) => [bank.get(id), m])
    .filter(([w]) => (!say || lead(w) === w) && !turnedToday(w, t, say))
    .sort(([a, x], [b, y]) => wanted(b) - wanted(a) || x.due - y.due || x.s - y.s)
    .map(([w]) => w);
}

/** How many new words are still open for today. Words that he already knew do not count. */
export function newLeft(t = today(), say = false) {
  const begun = Object.values(book(say)).filter((m) => m.first === t && !m.easy).length;
  return Math.max(0, (say ? settings.newSay : settings.newWords) - begun);
}

/**
 * New words, in the order in which they help: missed in a sentence, today's lesson from its short sentences on, earlier
 * lessons and what he has read, his own list, common words, and small words. The interviews that he has not read yet
 * wait until the lessons are over.
 */
export function freshWords(max = 500) {
  const out = new Set();
  const late = new Set();
  const add = (id) => {
    const w = bank.get(id);
    if (w && !progress.words[id]) (w.l === 2 && !progress.want[id] ? late : out).add(id);
  };
  const from = (parts) => parts.flatMap((p) => p.s).forEach((x) => wordsIn(x).forEach(add));

  Object.keys(progress.want).forEach(add);
  const now = currentDay();
  const behind = days.slice(0, now ? days.indexOf(now) + 1 : days.length);
  const told = talks.flatMap((t) => t.p);
  if (now) from([now, now.part]);
  from(behind.flatMap((d) => [d, d.part]));
  from(told.filter((p) => partDone(p) || progress.reads[p.id] > 0));
  for (const w of ownWords()) add(w.id);
  for (const w of bank.values()) if (w.l === 1) add(w.id);
  if (!now) from(told);
  return [...out, ...late].slice(0, max).map((id) => bank.get(id));
}
/** Words he understands well and has never said, those that are used most in the course first. */
export function freshSay(max = 500, t = today()) {
  const out = new Map(); // word: its rank, the smallest first
  const add = (w, rank) => {
    const x = w && lead(w);
    if (!x || !sayable(x) || progress.say[x.id] || turnedToday(x, t, true) || out.get(x) <= rank) return;
    out.set(x, rank);
  };
  for (const id of Object.keys(progress.wantSay)) add(bank.get(id), -1e6);
  for (const [id, m] of Object.entries(progress.words)) {
    if (bank.has(id) && level(id) > 1) add(bank.get(id), -usesOf(id).length * 10 - (m.n ? 5 : 0));
  }
  return [...out]
    .sort(([, a], [, b]) => a - b)
    .slice(0, max)
    .map(([w]) => w);
}

/** What is due, with a new one after every three. */
export function weave(old, fresh) {
  const a = [...old];
  const b = [...fresh];
  const out = [];
  while (a.length || b.length) {
    out.push(...a.splice(0, 3));
    if (b.length) out.push(b.shift());
  }
  return out;
}
/** Two lists as one, both spread evenly from the beginning to the end. */
export const blend = (a, b) =>
  [a, b]
    .flatMap((l) => l.map((x, i) => [(i + 0.5) / l.length, x]))
    .sort(([p], [q]) => p - q)
    .map(([, x]) => x);
// Without the words that are in a list already, in this form or in another one that says the same
function without(list, taken) {
  const here = new Set(taken.map(family));
  return list.filter((w) => !here.has(family(w)));
}

/**
 * One round of cards, in both directions. Understanding comes first: saying gets a third of the reviews, or what is
 * left over.
 */
export function round(size = 20) {
  const t = today();
  const fresh = freshWords(newLeft(t));
  const freshOut = freshSay(newLeft(t, true));
  const old = dueWords(t);
  const oldOut = dueWords(t, true);
  const room = Math.max(size - fresh.length - freshOut.length, 8);
  const n = Math.min(oldOut.length, Math.max(Math.round(room / 3), room - old.length));
  const a = weave(old.slice(0, room - n), fresh);
  const b = weave(without(oldOut, a).slice(0, n), without(freshOut, a));
  return blend(a, b.map(flip));
}

/**
 * The words of a lesson, n at most, and only what is recorded. A third of them are asked in Hebrew, if there are so
 * many that he may be asked for. He has to have started with the cards first, or a word he knows would count as new.
 */
export function forSession(n = settings.earWords) {
  if (!n || !started()) return [];
  const t = today();
  const pick = (say, most, old, open) => {
    if (most < 1) return [];
    const some = open.slice(0, Math.max(1, Math.round(most / 4)));
    const heard = (w) => book(say)[w.id].ear ?? 0; // when he last only listened to it
    const back = [...old].sort((x, y) => heard(x) - heard(y));
    return weave(back.slice(0, most - some.length), some);
  };
  const due = dueWords(t).filter(isRecorded);
  const fresh = freshWords(newLeft(t)).filter(isRecorded);
  // understanding chooses first, and also gets the places that the other direction cannot fill
  const first = pick(false, n - Math.round(n / 3), due, fresh);
  const out = (list) => without(list, first).filter((w) => isAskable(flip(w)));
  const b = pick(true, n - first.length, out(dueWords(t, true)), out(freshSay(newLeft(t, true))));
  const a = pick(false, n - b.length, without(due, b), without(fresh, b));
  return blend(a, b.map(flip));
}
