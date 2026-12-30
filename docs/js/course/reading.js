// What he understands on the page, which is counted apart from listening, and what he can already say of it in Arabic.
import { progress, saveProgress, settings } from '../phone/store.js';
import { today } from './srs.js';

/** 1: understood from the text alone. 0.5: he had also played the sound. 0: not yet. */
export const readMark = (id) => progress.reads[id];
/** The other direction. 1: he said it in Arabic, 0: not yet. */
export const toldMark = (id) => progress.tells[id];
export const understood = (id) => readMark(id) > 0;

/** Pressing the same mark once more takes it back. yes: he has understood. heard: with the help of the sound. */
export function markRead(id, yes, heard) {
  const same = yes ? understood(id) : readMark(id) === 0;
  if (same) delete progress.reads[id];
  else progress.reads[id] = !yes ? 0 : heard ? 0.5 : 1;
  return saveProgress();
}
/** From the text alone after all, or not. */
export function changeHow(id) {
  progress.reads[id] = readMark(id) === 1 ? 0.5 : 1;
  return saveProgress();
}
export function markTold(id, yes) {
  const v = yes ? 1 : 0;
  if (toldMark(id) === v) delete progress.tells[id];
  else progress.tells[id] = v;
  return saveProgress();
}

const LONG = 9; // words. A longer sentence is too much to say from memory
/**
 * Is a sentence asked from Hebrew to Arabic on this visit? Only after he has understood it, and never the whole page:
 * one half on one day and the other half on the next. What he can already say comes half as often. i: its place on the
 * page.
 */
export function askedInHebrew(x, i, known = understood(x.id), t = today()) {
  if (!settings.mixRead || !known || x.len > LONG) return false;
  const turn = t + i;
  return turn % 2 === 1 && (toldMark(x.id) !== 1 || turn % 4 === 1);
}

export const isInterview = (p) => !!p.of.who;
export const partName = (p) => `${isInterview(p) ? 'חלק' : 'קטע'} ${p.n}`;
