// Arabic text: vowel signs, single words, and how far two spellings are apart.

const VOWELS = /[\u064B-\u0652\u0670]/g;
export const WORD = /[\u0621-\u064A\u064B-\u0652\u0670]+/g;

/** Without vowel signs. */
export const bare = (s) => s.replace(VOWELS, '');
/** The Arabic words of a text, one after the other, as they are written. */
export const tokens = (s) => s.match(WORD) ?? [];
export const wordCount = (s) => tokens(s).length;
/** How many letters, Arabic or Hebrew. */
export const letters = (s) => (s.match(/[\u0621-\u064A\u05D0-\u05EA]/g) ?? []).length;

/** One spelling for a word, whatever its vowels and the marks around it. */
export const plain = (s) =>
  bare(s)
    .replace(/[؟!.,،\s]+/g, ' ')
    .trim();
/** And without hamza too, because everybody writes it differently. */
export const spell = (s) =>
  plain(s)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');

/** How many letters have to be changed to get from one text to the other. */
export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    }
    row = next;
  }
  return row[b.length];
}
