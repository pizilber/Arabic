// His own lists of words: reading a file, a single new word, and taking a word out again.
import { plain } from '../course/arabic.js';
import { today } from '../course/srs.js';
import { progress, saveProgress } from '../phone/store.js';
import { bank, growOwn, hebrewWords, idOf, ownWords, saveOwn, setOwn } from './bank.js';
import { know } from './schedule.js';

const HEBREW = /[\u05D0-\u05EA]/;
const ARABIC = /[\u0621-\u064A]/;
const SEPARATORS = ['\t', '=', ';', ' – ', ' - '];
const tidyCell = (s) =>
  s
    .replace(/<[^>]*>|\[sound:[^\]]*\]|&nbsp;/g, ' ')
    .replace(/^["'\s]+|["'\s]+$/g, '')
    .replace(/\s+/g, ' ');

/**
 * A list of words as text: one word a line, Arabic and Hebrew with a tab, "=" or ";" between them. Anki exports look
 * like this too.
 */
export function readList(text) {
  if (/^\s*\{/.test(text)) return readBackup(text);
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const separator = SEPARATORS.find((s) => line.includes(s)) ?? '\t';
    const cells = line.split(separator).map(tidyCell).filter(Boolean);
    const ar = cells.find((x) => ARABIC.test(x) && !HEBREW.test(x));
    const he = cells.find((x) => HEBREW.test(x) && !ARABIC.test(x));
    if (ar && he) out.push(card(ar, he));
  }
  return out;
}
function readBackup(text) {
  const j = JSON.parse(text);
  if (j.app !== 'arabic' || !Array.isArray(j.words)) throw new Error('not a word list');
  return j.words.filter((w) => w.ar && w.he && w.id);
}

/**
 * A word that is only spelled like one of the bank, and means something else, is a word of its own. text: "كلب – كلاب"
 * has two forms.
 */
export function card(text, he) {
  const [ar, x] = text.split(/\s*[–/،]\s*/);
  const known = bank.get(idOf(ar));
  const means = hebrewWords(he);
  const same = known && hebrewWords(known.he).some((t) => means.includes(t));
  return { id: same ? known.id : `m:${plain(ar)}`, ar, he, ...(x && x !== ar ? { x } : {}) };
}

/** how: "know" for words he already knows, "learn" for new ones. */
export async function addOwn(list, how) {
  const t = today();
  const fresh = growOwn(list);
  // the checks are spread over the coming weeks, in no special order
  if (how === 'know') {
    const span = Math.max(14, Math.ceil(fresh.length / 20));
    const mixed = fresh.map((id) => [Math.random(), id]).sort(([a], [b]) => a - b);
    mixed.forEach(([, id], i) => know(id, 1 + (i % span), t));
  }
  await saveOwn();
  await saveProgress();
  return { all: list.length, fresh: fresh.length };
}

export async function dropOwn(id) {
  setOwn(ownWords().filter((w) => w.id !== id));
  for (const book of [progress.words, progress.want, progress.say, progress.wantSay]) delete book[id];
  await saveOwn();
  await saveProgress();
}
