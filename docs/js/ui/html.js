// Small helpers for the HTML of all screens.
import { WORD, bare } from '../course/arabic.js';

export const $ = (selector, root = document) => root.querySelector(selector);
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ESCAPES[c]);

/** Arabic as a line of its own, and inside a Hebrew one. */
export const ar = (s, cls = 'ar') => `<div class="${cls}" lang="ar" dir="rtl">${esc(s)}</div>`;
export const arIn = (s) => `<bdi lang="ar" dir="rtl">${esc(s)}</bdi>`;
/** Notes mix Hebrew and Arabic; each Arabic run is wrapped so that it gets its own font and direction. */
export const mixed = (s) =>
  esc(s).replace(/[\u0621-\u064A][\u0621-\u0670 ]*[\u0621-\u0670]|[\u0621-\u064A]/g, (m) => arIn(m));
/** An Arabic text whose words can be tapped one by one. */
export const tappable = (s, vowels) =>
  esc(s).replace(WORD, (m) => `<button type="button" data-w="${m}">${vowels ? m : bare(m)}</button>`);

export const count = (n, one, many) => (n === 1 ? one : `${n} ${many}`);
const clock = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' });
export const timeOf = (t) => clock.format(t);
/** "ב-10:01", or "מחר ב-10:01". */
export function when(t) {
  const isToday = new Date(t).toDateString() === new Date().toDateString();
  return `${isToday ? '' : 'מחר '}ב-${timeOf(t)}`;
}
/** "24.12" */
export const dateOf = (t) => new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' }).format(t);
