// Runs many lessons and walks side by side, each in a process of its own.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('./', import.meta.url));
const CHUNK = 50; // lessons in one process

function run(script, ...args) {
  return new Promise((ok, no) => {
    const child = spawn(process.execPath, [HERE + script, ...args.map(String)], {
      stdio: ['ignore', 'inherit', 'pipe'],
    });
    let trouble = '';
    child.stderr.on('data', (d) => (trouble += d));
    child.on('close', (code) => (code ? no(new Error(`${script} ${args.join(' ')}\n${trouble}`)) : ok()));
  });
}
async function inTurns(jobs, atOnce = availableParallelism()) {
  const line = [...jobs];
  const worker = async () => {
    while (line.length) await line.shift()();
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}

/**
 * docs: the folder of the site. lessons, walks: how many. first: the first of the walks. Returns what happened in each:
 * a map from its name to its text.
 */
export async function simulate(docs, { lessons = 0, walks = 0, steps = 250, first = 0 }) {
  const folder = mkdtempSync(join(tmpdir(), 'arabic-'));
  const jobs = [];
  for (let i = 0; i < walks; i++) jobs.push(() => run('walk.mjs', docs, first + i, steps, folder));
  for (let i = 0; i < lessons; i += CHUNK) {
    jobs.push(() => run('lessons.mjs', docs, i, Math.min(lessons, i + CHUNK), folder));
  }
  try {
    await inTurns(jobs);
    return new Map(readdirSync(folder).map((f) => [f.replace('.txt', ''), readFileSync(join(folder, f), 'utf8')]));
  } finally {
    rmSync(folder, { recursive: true });
  }
}
