// Writes the import lines of every module anew, from the names that it uses. After a function was moved or a new one is
// used, only this has to run. The unit tests get theirs too.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { Linter } from 'eslint';
import globals from 'globals';
import { ROOT, exported, modules, pathFrom } from './modules.mjs';

const known = { ...globals.browser, ...globals.serviceworker, ...globals.node };
// a name of ours is ours, even where the browser has one like it
for (const name of exported.keys()) delete known[name];
const settings = {
  languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: known },
  rules: { 'no-undef': 'error' },
};
const linter = new Linter();

const OURS = /^import (?:\{[^}]*\} from )?'(\.\.?\/[^']*)';\n/gm;
const COMMENT = /^(?:\/\/.*\n|\/\*[\s\S]*?\*\/\n)*/;
// a long line may since have been broken into several
const squeezed = (text) => text.replace(/[\s,]+/g, '');
const trouble = [];

/** isOurs(path): is this import one of those that are written here? */
function renew(path, isOurs) {
  const text = readFileSync(path, 'utf8');
  const rest = text.replace(OURS, (line, from) => (isOurs(from) ? '' : line));
  const [comment] = COMMENT.exec(rest);
  const others = /^(?:import [\s\S]*?;\n)*/.exec(rest.slice(comment.length))[0];
  const body = rest.slice(comment.length + others.length).replace(/^\n+/, '');

  const needed = new Map();
  for (const message of new Set(linter.verify(rest, settings).map((m) => m.message))) {
    const name = /^'(.+?)' is not defined/.exec(message)?.[1];
    const [home] = exported.get(name) ?? [];
    if (home) needed.set(home, (needed.get(home) ?? new Set()).add(name));
    else trouble.push(`${path.slice(ROOT.length)}: ${message}`);
  }
  const lines = [...needed]
    .map(([home, names]) => [pathFrom(path, home.path), [...names].sort().join(', ')])
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([from, names]) => `import { ${names} } from '${from}';\n`);
  const now = `${comment}${others}${lines.join('')}\n${body}`;
  if (squeezed(now) === squeezed(text)) return;
  writeFileSync(path, now);
  console.log(`written: ${path.slice(ROOT.length)}`);
}

for (const { path } of modules) renew(path, () => true);
const unit = `${ROOT}tests/unit/`;
for (const f of readdirSync(unit)) if (f.endsWith('.test.mjs')) renew(unit + f, (from) => from.includes('/docs/'));
if (trouble.length) console.log(trouble.join('\n'));
process.exitCode = trouble.length ? 1 : 0;
