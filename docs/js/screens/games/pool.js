// What the games are made of: words he has met, sentences he has heard, and wrong answers that are not too easy.
import { bare, distance } from '../../course/arabic.js';
import { byId } from '../../course/content.js';
import { within } from '../../course/length.js';
import { state } from '../../course/srs.js';
import { progress } from '../../phone/store.js';
import { isRecorded } from '../../recordings/studio.js';
import { bank, wordsIn } from '../../words/bank.js';
import { freshWords } from '../../words/choose.js';
import { senses } from '../../words/meanings.js';
import { example } from '../../words/uses.js';

export const SOON = 'המשחק הזה נבנה ממשפטים שכבר שמעת, ושאינם ארוכים מדי. הוא ייפתח אחרי השיעור הבא.';
export const TOO_FEW = 'עוד אין מספיק מילים.';

export const shuffle = (list) =>
  list
    .map((x) => [Math.random(), x])
    .sort(([a], [b]) => a - b)
    .map(([, x]) => x);
export const isSmall = (w) => w.l === 2; // too small a word to ask for
const metWords = () =>
  Object.keys(progress.words)
    .map((id) => bank.get(id))
    .filter(Boolean);

/** Words he has met, the shaky ones first. When there are not enough yet, also the next new ones. */
export function pool(test, least = 16) {
  const good = (w) => !isSmall(w) && test(w);
  const shaky = (w) => (progress.want[w.id] ? 0.5 : progress.words[w.id].s) * (0.3 + Math.random());
  const met = metWords()
    .filter(good)
    .map((w) => [shaky(w), w])
    .sort(([a], [b]) => a - b)
    .map(([, w]) => w);
  if (met.length >= least) return met;
  return [
    ...met,
    ...freshWords()
      .filter(good)
      .slice(0, least - met.length),
  ];
}

/**
 * Sentences he has already studied, so that a game never gives away a new one, and none that is still too long for him.
 */
export function sentencesToPlay(test = () => true) {
  const heard = [...byId.values()].filter((x) => x.kind === 's' && state(x.id));
  const examples = metWords()
    .filter((w) => w.ex)
    .map(example)
    .filter((x) => x?.kind === 'x');
  return shuffle([...heard, ...examples].filter((x) => within(x) && isRecorded(x) && test(x)));
}
/** The word of a sentence that needs practice most. */
export function target(x) {
  const need = (w) => (progress.want[w.id] ? 0 : (progress.words[w.id]?.s ?? 8)) + Math.random() * 12;
  const words = wordsIn(x)
    .map((id) => bank.get(id))
    .filter((w) => !isSmall(w))
    .map((w) => [need(w), w]);
  return words.sort(([a], [b]) => a - b)[0]?.[1];
}

/**
 * Wrong answers for a word: the same kind of word, some of them close in sound. not: ids of words that would also be
 * right.
 */
export function wrongAnswers(w, n, not = new Set()) {
  const spelling = bare(w.ar);
  const means = senses(w.he);
  const fits = (o) =>
    o !== w &&
    !isSmall(o) &&
    !!o.v === !!w.v &&
    !o.ar.includes(' ') &&
    !not.has(o.id) &&
    !senses(o.he).some((s) => means.includes(s));
  const all = shuffle([...bank.values()].filter(fits));
  const known = all.filter((o) => progress.words[o.id]);
  const from = known.length > 30 ? known : all;
  const far = (o) => {
    const other = bare(o.ar);
    return distance(spelling, other) / Math.max(spelling.length, other.length);
  };
  const close = from
    .slice(0, 60)
    .map((o) => [far(o), o])
    .sort(([a], [b]) => a - b)
    .slice(0, n - 1)
    .map(([, o]) => o);
  return [...close, ...from.filter((o) => !close.includes(o))].slice(0, n);
}
