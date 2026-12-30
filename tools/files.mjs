// Writes the two lists of files that would otherwise be kept by hand: what docs/sw.js stores for use without a
// connection, and the modules that docs/index.html asks for all at once, so that the phone does not have to discover
// them one after the other. Run it after a file in docs was added, moved or removed. With --check it changes nothing,
// and fails when a list is out of date.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
// not stored: the workers themselves, the recordings of speakers (kept with all other recordings), and what only the
// system shows
const LEFT_OUT = /^(index\.html|sw\.js|bg\.js|voices\/.*|icons\/(badge|icon-maskable).*)$/;
const STORED = /\.(css|webmanifest|json|js|woff2|bin|f16|png)$/;

function filesIn(dir = '') {
  const names = readdirSync(DOCS + dir).sort();
  return names.flatMap((name) => {
    const path = dir + name;
    return statSync(DOCS + path).isDirectory() ? filesIn(`${path}/`) : [path];
  });
}

const START = 'files.mjs writes from here';
const END = 'to here';
function between(text, lines) {
  const from = text.indexOf('\n', text.indexOf(START)) + 1;
  const to = text.lastIndexOf('\n', text.indexOf(END, from)) + 1;
  if (from <= 0 || to <= 0) throw new Error('the marks are missing');
  return text.slice(0, from) + lines.map((l) => `${l}\n`).join('') + text.slice(to);
}

/** The files that are out of date, each with the text that it should have: [{ path, text }]. */
export function outdated() {
  const all = filesIn().filter((f) => STORED.test(f) && !LEFT_OUT.test(f));
  const modules = all.filter((f) => /^js\/.*\.js$/.test(f) && !f.endsWith('-worklet.js'));
  const lists = {
    'sw.js': ['./', ...all].map((f) => `  '${f}',`),
    'index.html': modules.map((f) => `<link rel="modulepreload" href="${f}">`),
  };
  return Object.entries(lists)
    .map(([name, lines]) => {
      const path = DOCS + name;
      const now = readFileSync(path, 'utf8');
      return { path, now, text: between(now, lines) };
    })
    .filter(({ now, text }) => now !== text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const old = outdated();
  if (process.argv.includes('--check')) {
    for (const { path } of old) console.log(`out of date: ${path}. Run node tools/files.mjs`);
    process.exitCode = old.length ? 1 : 0;
  } else {
    for (const { path, text } of old) writeFileSync(path, text);
    console.log(old.length ? old.map((f) => `written: ${f.path}`).join('\n') : 'nothing to change');
  }
}
