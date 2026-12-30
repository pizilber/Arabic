// The word bank: the words of the lessons, common new words, and his own lists. Which words there are, and which word a
// form in a text belongs to.
//
// A word: { id, ar, he, x: another form of it, v: it is a verb, l: 1 a common word, 2 a small one, p: a picture,
//   ex and exhe: a sentence with it, one: never said alone, lit: a literary word, and what is said every day,
//   own: only from his list, mine: also on his list }
import { bare, plain, spell, tokens } from '../course/arabic.js';
import { kv, progress } from '../phone/store.js';

export const bank = new Map();
/** Hebrew meanings that more than one Arabic word has: { meaning: [{ w: spellings, hint, note }] }. */
export let meanings = {};
let forms = {}; // every form in the texts of the course, and the word it belongs to
const spelled = new Map(); // the words that come with the app, by a spelling without vowels and hamza
let own = []; // his list
const ownForms = new Map(); // the plain spelling of his own words

// What was worked out from the bank is worked out again after a change
let version = 0;
export function perBank(work) {
  let made = -1;
  let result;
  return () => {
    if (made !== version) result = work();
    made = version;
    return result;
  };
}

/** Returns true when a word of his list turned out to be a word of the lessons, which then has to be saved. */
export async function loadBank() {
  const j = await (await fetch('data/words.json')).json();
  forms = j.tok;
  meanings = j.m;
  for (const w of j.w) {
    bank.set(w.id, Object.assign(w, { kind: 'v' }));
    const s = spell(w.ar);
    spelled.set(s, [...(spelled.get(s) ?? []), w]);
  }
  const saved = await kv.get('bank');
  setOwn(saved);
  return !!saved?.some((w, i) => w.id !== own[i].id);
}

// ---------- the word behind a form ----------
/** The id of the word behind a form in a text, if it has a card. */
export const idOf = (token) => forms[bare(token)] ?? ownForms.get(bare(token)) ?? null;
export function wordsIn(x) {
  const ids = tokens(x.ar).map(idOf);
  return [...new Set(ids.filter((id) => bank.has(id)))];
}

// ---------- his own words ----------
export const ownWords = () => own;
export const saveOwn = () => kv.set('bank', own);
export function setOwn(list) {
  for (const w of own) {
    if (bank.get(w.id)?.own) bank.delete(w.id);
    else delete bank.get(w.id)?.mine;
  }
  ownForms.clear();
  own = (Array.isArray(list) ? list : []).map(sameWord);
  own.forEach(join);
  version++;
}
/** Puts more words on his list. Returns those that he has not begun to learn. */
export function growOwn(list) {
  const fresh = [];
  for (const w of list.map(sameWord)) {
    if (!own.some((o) => o.id === w.id)) {
      own.push(w);
      join(w);
    }
    if (!progress.words[w.id]) fresh.push(w.id);
  }
  return fresh;
}
function join(w) {
  const known = bank.get(w.id);
  if (known) known.mine = true;
  else bank.set(w.id, { ...w, kind: 'v', own: true });
  if (!ownForms.has(plain(w.ar))) ownForms.set(plain(w.ar), w.id);
  version++;
}

/** The Hebrew words of a meaning, without the article. */
export const hebrewWords = (he) =>
  (he.match(/[\u05D0-\u05EA]{2,}/g) ?? []).map((t) => (t.length > 2 ? t.replace(/^ה/, '') : t));
// A word of his that a later lesson teaches too becomes one word, with what he already knows about it
function sameWord(w) {
  if (!w.id.startsWith('m:')) return w;
  const he = hebrewWords(w.he);
  const known = spelled.get(spell(w.ar))?.find((b) => hebrewWords(b.he).some((t) => he.includes(t)));
  if (!known) return w;
  for (const book of [progress.words, progress.want, progress.say, progress.wantSay]) {
    if (!(w.id in book)) continue;
    book[known.id] ??= book[w.id];
    delete book[w.id];
  }
  return { ...w, id: known.id };
}
