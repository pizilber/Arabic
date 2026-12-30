// Which recordings the word bank needs, and when.
import { itemClips } from '../course/clips.js';
import { today } from '../course/srs.js';
import { settings } from '../phone/store.js';
import { bank } from '../words/bank.js';
import { dueWords, freshSay, freshWords } from '../words/choose.js';
import { flip, hint } from '../words/meanings.js';
import { book, level } from '../words/schedule.js';
import { example } from '../words/uses.js';

const arabic = (x) => itemClips(x)[0];
const hebrew = (x) => itemClips(x)[1];

/** For today and tomorrow. The meanings are heard only in the hands-free lesson, which takes a few words at a time. */
export function bankClips(t = today()) {
  const fresh = freshWords(Math.max(6, settings.newWords * 2));
  const old = dueWords(t + 1).slice(0, 40);
  const say = [...dueWords(t + 1, true).slice(0, 12), ...freshSay(settings.newSay * 2)].map(flip);
  const close = [...old.slice(0, 12), ...fresh.slice(0, 4)];
  const examples = (list) => list.map(example).filter(Boolean);
  return [
    ...[...old, ...fresh, ...say, ...examples([...fresh, ...old, ...say.map((x) => x.w)])].map(arabic),
    ...[...say, ...close, ...examples(close)].map(hebrew),
  ];
}

/**
 * Every recording that the bank can ask for, each with the number of days until its word is expected: [[day, clip], …].
 * He may also look up a word before its day, most of all one that he has begun with, and then he hears its sentence
 * too.
 */
export function bankAhead(t = today()) {
  const day = new Map(); // word: days until it is expected
  const soon = (w, d) => {
    if (!(day.get(w) <= d)) day.set(w, d);
  };
  for (const say of [false, true]) {
    for (const [id, m] of Object.entries(book(say))) if (bank.has(id)) soon(bank.get(id), m.due - t);
    const open = say ? freshSay(5000) : freshWords(5000);
    const aDay = Math.max(1, say ? settings.newSay : settings.newWords);
    open.forEach((w, i) => soon(w, 1 + Math.floor(i / aDay)));
  }
  const out = [];
  for (const w of bank.values()) {
    const begun = level(w.id) || level(w.id, true);
    const d = begun ? (day.get(w) ?? 0) / 7 : (day.get(w) ?? 999);
    const items = [w, hint(w) && flip(w), example(w)].filter(Boolean);
    for (const c of items.flatMap(itemClips)) out.push([d, c]);
  }
  return out;
}
