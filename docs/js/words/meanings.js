// From Hebrew to Arabic: words that say the same are one card, and a Hebrew word with two meanings is asked with a
// clarification. The meanings that need this are listed in content/meanings.txt.
import { spell } from '../course/arabic.js';
import { progress } from '../phone/store.js';
import { bank, meanings, perBank } from './bank.js';
import { level } from './schedule.js';

/** "מחיר. גם: זכות" is two meanings, and a word is asked by its first one. */
export function senses(he) {
  const inBrackets = (m) => m.replace(/[,.]/g, ' '); // a comma in brackets separates nothing
  const text = he
    .replace(/\.{2,}/g, '…')
    .replace(/\([^)]*\)/g, inBrackets)
    .replace(/גם:/g, ',');
  const clean = (t) =>
    t
      .replace(/["'?!…]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  return text.split(/[,.]/).map(clean).filter(Boolean);
}
const first = (w) => senses(w.he)[0];
// What is written in the list about this meaning of the word
const entry = (w, sense) => meanings[sense]?.find((m) => m.w.includes(spell(w.ar)));

// Words that say the same share this name. Words that are only written the same in Hebrew do not: שם is a name, there,
// and put
function nameOf(w, sense = first(w)) {
  const list = meanings[sense];
  if (!list) return sense;
  const at = list.indexOf(entry(w, sense));
  if (at >= 0) return `${sense}#${at}`;
  return list.length > 1 ? `${sense}#${spell(w.ar)}` : `${sense}#0`;
}
// For every word, all the words that say the same
const families = perBank(() => {
  const byName = new Map();
  const kin = new Map();
  for (const w of bank.values()) {
    const name = nameOf(w);
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(w);
    kin.set(w, byName.get(name));
  }
  return kin;
});
export const family = (w) => families().get(w) ?? [w];

/**
 * All the ways to say what this word says. To speak one of them is enough, so they are one card, kept under the first:
 * the one he has already said, otherwise one that he understands, the more common before the others.
 */
export function ways(w) {
  const all = family(w);
  if (all.length < 2) return all;
  const order = entry(w, first(w))?.w ?? [];
  const place = (x) => {
    const said = progress.say[x.id];
    const common = x.own ? 3 : (x.l ?? 0);
    return [said ? 0 : 1, -(said?.n ?? 0), x.lit ? 1 : 0, level(x.id) > 1 ? 0 : 1, order.indexOf(spell(x.ar)), common];
  };
  const places = new Map(all.map((x) => [x, place(x)]));
  return [...all].sort((a, b) => {
    const [p, q] = [places.get(a), places.get(b)];
    const i = p.findIndex((v, k) => v !== q[k]);
    return i < 0 ? 0 : p[i] - q[i];
  });
}
/** The word under which the card is kept. */
export const lead = (w) => ways(w)[0];

/** Words that share only one of several meanings, and that he has already met. */
export function near(w) {
  const sense = first(w);
  const all = family(w);
  const close = (x) =>
    !all.includes(x) &&
    level(x.id) &&
    senses(x.he).includes(sense) &&
    (!meanings[sense] || nameOf(x, sense) === nameOf(w));
  return [...bank.values()].filter(close).slice(0, 2);
}
/** What sets the words of one meaning apart. */
export const differ = (w) => entry(w, first(w))?.note ?? '';
/** Which of several meanings is asked for. */
export const hint = (w) => entry(w, first(w))?.hint ?? '';

/** Some words nobody would say on their own, and literary ones he need not say. */
export const sayable = (w) => !w.one && !w.lit;

const turned = new Map();
/** The same word the other way round: he starts from the Hebrew, and says it. w: the word itself. */
export function flip(w) {
  if (turned.get(w.id)?.w !== w) {
    turned.set(w.id, { ...w, kind: 'o', say: true, w, ask: [w.he, hint(w)].filter(Boolean).join(', ') });
  }
  return turned.get(w.id);
}
