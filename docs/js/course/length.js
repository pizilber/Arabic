// How long the sentences may be by now.
// In a long sentence the end is over before he has worked out the beginning. So he starts with two or three words, and
// gets one more word at a time, when most sentences of the length he is at are clear to him. progress.span: the longest
// he may hear by now, in words.
import { progress, saveProgress } from '../phone/store.js';
import { SHORT, byId } from './content.js';
import { isClear, state } from './srs.js';

export const SPANS = [SHORT, 4, 5, 6, 7, 99];
const ENOUGH = 12; // so many sentences of a length have to be heard before the next one …
const CLEAR = 0.8; // … and so many of them have to be clear
/** Words. A longer sentence is too much to say from memory. */
export const LONG = 9;

export const within = (x) => x.len <= progress.span;
export const sentences = () => [...byId.values()].filter((x) => x.kind === 's');

/**
 * Heard before version 16, when long sentences came from the first day on. They do not come back all at once when their
 * length has come.
 */
export const fromBefore = (x) => x.len > SHORT && !!state(x.id) && !state(x.id).from;
/** Can it come back for a review? */
export const awake = (x) => within(x) && !fromBefore(x);

/**
 * How he does at the length he is at. Clear: understood at first hearing, right away or after it had come back. When he
 * has set the length himself only what he heard since then counts, or the app would undo his choice at once.
 */
export function rung(span = progress.span) {
  const at = SPANS.indexOf(span);
  const all = sentences().filter((x) => x.len <= span && x.len > (SPANS[at - 1] ?? 0));
  const met = all.map((x) => state(x.id)).filter((it) => it?.n && it.last > progress.since);
  const clear = met.filter(isClear).length;
  const enough = met.length >= Math.min(ENOUGH, all.length) && clear >= CLEAR * met.length;
  return { met: met.length, clear, next: SPANS[at + 1] ?? null, up: at < SPANS.length - 1 && enough };
}
/** After a lesson. Returns the new length, or 0. */
export function climb() {
  const { up, next } = rung();
  if (!up) return 0;
  progress.span = next;
  return next;
}
/** His own choice. */
export function setSpan(n) {
  Object.assign(progress, { span: n, since: Date.now() });
  return saveProgress();
}
