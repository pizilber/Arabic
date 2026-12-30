// How far he has come with the sentences of the lessons.
import { progress } from '../phone/store.js';
import { byId } from './content.js';
import { awake, sentences } from './length.js';

export function stats() {
  const all = Object.entries(progress.items).filter(([id]) => byId.get(id)?.kind === 's');
  const heard = all.filter(([, it]) => it.n);
  const weak = heard
    .filter(([id, it]) => it.b <= 1 && it.h.at(-1) < 2 && awake(byId.get(id)))
    .sort(([, a], [, b]) => a.b - b.b || a.h.at(-1) - b.h.at(-1));
  return {
    seen: all.length,
    total: sentences().length,
    heard: heard.length,
    firstTime: heard.filter(([, it]) => it.h[0] === 2).length,
    now: heard.filter(([, it]) => it.h.at(-1) >= 1.5).length,
    weak: weak.map(([id]) => byId.get(id)),
  };
}
