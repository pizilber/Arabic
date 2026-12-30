// How well he knows each word, and when it comes back.
// There are two directions, each with its own schedule: from Arabic he understands, and from Hebrew he says it in
// Arabic. "say" is the last argument everywhere: false for understanding, true for saying.
import { today } from '../course/srs.js';
import { progress } from '../phone/store.js';
import { gaps, next } from './memory.js';

/**
 * What is known about each word: { s, d (memory.js), at: day of the last answer, due: day, n: answers, l: times lost,
 * first: day of the first one }.
 */
export const book = (say) => (say ? progress.say : progress.words);
/** The words that he wants sooner, with the day on which he asked. */
export const wish = (say) => (say ? progress.wantSay : progress.want);

export const LEVELS = ['חדשה', 'בלמידה', 'מוכרת', 'ידועה'];
export function level(id, say = false) {
  const m = book(say)[id];
  if (!m) return 0;
  return m.s < 7 ? 1 : m.s < 30 ? 2 : 3;
}
/** Has he begun with the words at all? */
export const started = () => Object.keys(progress.words).length > 0;

const since = (m, t) => (m ? Math.max(0, t - m.at) : 0);
/** Days until it comes back, for each of the four grades. */
export function choices(id, t = today(), say = false) {
  const m = book(say)[id] ?? null;
  return gaps(m, since(m, t));
}

/** g: 1 very hard, 2 hard, 3 medium, 4 easy. */
export function grade(id, g, t = today(), say = false) {
  const m = book(say)[id] ?? null;
  const { s, d } = next(m, g, since(m, t));
  const round = (x) => Math.round(x * 1000) / 1000;
  const lost = m && g === 1 && t > m.at;
  const easy = m ? m.easy : g === 4; // he knew it before he saw it here
  book(say)[id] = {
    s: round(s),
    d: round(d),
    at: t,
    due: t + choices(id, t, say)[g - 1],
    n: (m?.n ?? 0) + 1,
    l: (m?.l ?? 0) + (lost ? 1 : 0),
    first: m?.first ?? t,
    ...(easy ? { easy: 1 } : {}),
  };
  delete wish(say)[id];
  return book(say)[id];
}
/** Only listened to, without an answer: the schedule stays, but next time other words come first. */
export function listened(id, say = false) {
  const m = book(say)[id];
  if (m) m.ear = today();
}
/** He knows it already: only an occasional check. after: days until the first one. */
export function know(id, after = 14 + Math.floor(Math.random() * 14), t = today(), say = false) {
  book(say)[id] = { s: 20, d: 5, at: t + after - 20, due: t + after, n: 0, l: 0, first: 0 };
  delete wish(say)[id];
}
/** Sooner than planned: he missed it inside a sentence, got it wrong in a game, or asked for it. */
export function sooner(id, day = today(), say = false) {
  const m = book(say)[id];
  if (m) m.due = Math.min(m.due, day);
  wish(say)[id] = today();
}
