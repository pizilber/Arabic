// A question of his, in a lesson or on the page for it: from his voice or his text to an answer that is spoken.
import { explain } from '../ai/explain.js';
import { hear } from '../ai/listen.js';
import { arKey } from '../course/clips.js';
import { progress, saveProgress } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { studio } from '../recordings/studio.js';
import { sleep, until } from '../time.js';

/**
 * text: what he wrote, or wav: what he said. item: what he has just heard. onHeard: is told what was understood.
 * Returns { at, q, parts, id }, or null when a spoken question could not be made out.
 */
export async function ask({ text, wav, item, signal, onHeard }) {
  if (wav) {
    const versions = await hear(wav, signal);
    onHeard?.(versions);
    text = versions.join(' / ');
  }
  if (!text) return null;
  const answer = await explain({ text, item, signal });
  const parts = (answer.parts ?? []).filter((p) => p?.text && (p.lang === 'he' || p.lang === 'ar'));
  const entry = { at: Date.now(), q: answer.heard || text, parts, id: item?.id };
  progress.asks = [entry, ...progress.asks].slice(0, 60);
  await saveProgress();
  return entry;
}

/** Says an answer: Hebrew, and the Arabic examples in it, which are recorded first if need be. */
export async function sayParts(parts, signal) {
  const keyOf = (p) => arKey({ ar: p.text });
  const examples = parts.filter((p) => p.lang === 'ar');
  if (examples.length) {
    const list = examples.map((p) => ({ key: keyOf(p), lang: 'ar', text: p.text, size: 'long' }));
    studio.want(list, { front: true, quick: true });
  }
  for (const p of parts) {
    if (p.lang === 'he') {
      await player.he(p.text, { signal, live: true });
      continue;
    }
    const key = keyOf(p);
    if (!studio.have.has(key)) await until(() => studio.have.has(key) || studio.stuck(key), 15000, signal);
    await player.clip(key, { signal });
    await sleep(250, signal);
  }
}
