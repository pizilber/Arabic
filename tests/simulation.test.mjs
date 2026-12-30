// Whatever he does, nothing breaks: random lessons and random walks through all screens.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { simulate } from './sim/run.mjs';

const DOCS = fileURLToPath(new URL('../docs', import.meta.url));
const BROKEN = /CRASH|REJECTED|THROWN|PAGE ERROR|STILL GOING/;
const NONSENSE = /\bundefined\b|\bNaN\b|\[object |\bnull</;

function check(happened, isShown) {
  for (const [name, text] of happened) {
    const lines = text.split('\n');
    const at = lines.findIndex((l) => BROKEN.test(l) || (isShown(l) && NONSENSE.test(l)));
    if (at < 0) continue;
    const bad = lines[at];
    const from = Math.max(0, bad.search(BROKEN.test(bad) ? BROKEN : NONSENSE) - 150);
    const before = lines.slice(0, at).filter((l) => !/ PAGE /.test(l));
    assert.fail(`${name}: ${bad.slice(from, from + 400)}\nbefore it:\n${before.slice(-6).join('\n').slice(0, 900)}`);
  }
}

test('random lessons come to an end, and nothing is thrown', async () => {
  const happened = await simulate(DOCS, { lessons: 400 });
  assert.equal(happened.size, 400);
  check(happened, () => false);
});

test('random walks through all screens show no nonsense, and nothing is thrown', async () => {
  const happened = await simulate(DOCS, { walks: 12, steps: 250 });
  assert.equal(happened.size, 12);
  check(happened, (line) => line.startsWith('  PAGE '));
  const places = new Set(
    [...happened.values()].flatMap((t) => [...t.matchAll(/^#\d+ .*? \| (#\/\w*)/gm)].map((m) => m[1])),
  );
  for (const place of ['play', 'words', 'read', 'path', 'roots', 'settings', 'compare', 'ask', 'voice', 'setup']) {
    assert.ok(places.has(`#/${place}`), `nobody came to ${place}`);
  }
});
