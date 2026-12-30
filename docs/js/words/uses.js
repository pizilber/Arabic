// Words inside sentences: where a word appears, which sentence he can remember it by, and whether he understood it
// there.
import { wordCount } from '../course/arabic.js';
import { byId } from '../course/content.js';
import { within } from '../course/length.js';
import { partDone, state } from '../course/srs.js';
import { progress } from '../phone/store.js';
import { perBank, wordsIn } from './bank.js';

const all = perBank(() => {
  const uses = new Map();
  for (const x of byId.values()) {
    // not the sentences of the interviews, which are only for reading
    if (x.kind !== 's' && (x.kind !== 'l' || x.k)) continue;
    for (const id of wordsIn(x)) {
      if (!uses.has(id)) uses.set(id, []);
      uses.get(id).push(x);
    }
  }
  for (const list of uses.values()) list.sort((a, b) => a.ar.length - b.ar.length);
  return uses;
});
/** Sentences of the course in which a word appears, the short ones first. */
export const usesOf = (id) => all().get(id) ?? [];

const met = (x) => (x.kind === 'l' ? partDone(x.part) || progress.reads[x.part.id] > 0 : !!state(x.id));
/** Only those that he has already met. */
export const metUses = (id) => usesOf(id).filter(met);

/**
 * A sentence to remember the word by: one he has already met, or the one that comes with the word, if possible one that
 * is not too long for him by now. Sentences that are still ahead are not shown, because there he is to understand them
 * by himself.
 */
export function example(w) {
  const list = metUses(w.id);
  if (w.ex) list.push({ id: `${w.id}:ex`, kind: 'x', ar: w.ex, he: w.exhe, src: w.src, len: wordCount(w.ex) });
  return list.find(within) ?? list[0] ?? null;
}

/** In how many of the sentences he has heard with this word did he understand. */
export function inSentences(id) {
  const heard = usesOf(id).filter((x) => state(x.id)?.n);
  return { all: heard.length, ok: heard.filter((x) => state(x.id).h.at(-1) >= 1.5).length };
}
