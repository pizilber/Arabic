// What did a change do? Runs the same random lessons and walks on an older version and on the files as they are now,
// and shows where the two part ways. After a change that should alter nothing, nothing should come out.
//   node tests/compare.mjs [VERSION, the one on his phone by default] [--walks 24] [--lessons 1000]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { simulate } from './sim/run.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { walks: { type: 'string', default: '24' }, lessons: { type: 'string', default: '1000' } },
});
const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
const exists = (name) => {
  try {
    return git('rev-parse', '--verify', name);
  } catch {
    return false;
  }
};
const version = positionals[0] ?? ['origin/main', 'main'].find(exists) ?? 'HEAD';

const folder = mkdtempSync(join(tmpdir(), 'arabic-old-'));
execFileSync('tar', ['-x', '-C', folder], { input: git('archive', version, 'docs') });
const amount = { walks: Number(values.walks), lessons: Number(values.lessons), steps: 400 };
const old = await simulate(join(folder, 'docs'), amount);
const now = await simulate(join(ROOT, 'docs'), amount);
rmSync(folder, { recursive: true });

// The first line that differs, with what was done just before it
function difference(a, b) {
  const [p, q] = [a.split('\n'), b.split('\n')];
  const i = p.findIndex((line, k) => line !== q[k]);
  if (i < 0) return p.length === q.length ? null : { done: 'at the end', was: '', is: q[p.length], kind: 'longer' };
  const [was, is] = [p[i], q[i] ?? ''];
  const k = [...was].findIndex((c, n) => c !== is[n]);
  const part = (line, before, after) => line.slice(Math.max(0, k - before), k + after);
  const done = p.slice(0, i).findLast((l) => /^#|^\d+ DO/.test(l)) ?? 'at the beginning';
  const kind = [was, is].map((l) => part(l.replace(/^\d+ /, ''), 20, 30)).join('|');
  return { done: done.slice(0, 120), was: part(was, 60, 140), is: part(is, 60, 140), kind };
}

const found = new Map(); // the same change is shown once, with how often it came up
for (const [name, text] of old) {
  const d = difference(text, now.get(name) ?? '');
  if (!d) continue;
  if (found.has(d.kind)) found.get(d.kind).names.push(name);
  else found.set(d.kind, { ...d, names: [name] });
}
const all = [...found.values()].sort((a, b) => b.names.length - a.names.length);
const changed = all.reduce((n, d) => n + d.names.length, 0);
console.log(`${changed} of ${old.size} runs differ from ${version}, in ${all.length} ways`);
for (const { names, done, was, is } of all.slice(0, 12)) {
  console.log(`\n${names.length} times, first in ${names[0]}, after: ${done}\n  was: ${was}\n  is:  ${is}`);
}
