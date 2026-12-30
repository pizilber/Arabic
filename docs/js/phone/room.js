// How much room the app takes on the phone, and what takes it.
import { clips } from './store.js';

const kindOf = (c) => (c.real ? 'real' : c.lang);

/**
 * by: bytes of the recordings, by kind. all: of the whole app. other: of the rest of it. safe: whether the browser
 * promises to keep it all.
 * guess(kind, size): what a recording that is still to come will take, by the ones like it.
 * How much is left on the phone itself a browser does not tell a site.
 */
export async function room() {
  const by = { ar: 0, he: 0, real: 0 };
  const like = {}; // for each kind and size of recording: how many there are, and what they take together
  for (const c of await clips.all()) {
    const size = c.wav?.size ?? 0;
    const l = (like[`${kindOf(c)} ${c.size}`] ??= { n: 0, sum: 0 });
    by[kindOf(c)] += size;
    l.n++;
    l.sum += size;
  }
  const guess = (kind, size) => {
    const l = like[`${kind} ${size}`];
    if (l?.n > 4) return l.sum / l.n;
    if (kind === 'real') return 8e3;
    return size === 'word' ? 45e3 : 15e4;
  };
  const kept = by.ar + by.he + by.real;
  const estimate = await navigator.storage?.estimate?.().catch(() => null);
  const all = Math.max(kept, estimate?.usage ?? 0);
  return { by, all, other: all - kept, guess, safe: await navigator.storage?.persisted?.().catch(() => null) };
}
