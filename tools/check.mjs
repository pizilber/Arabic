// Is the code still in order? No module imports another in a circle, every name has one home and is used somewhere,
// every button is answered, and the lists of files are up to date.
import { readFileSync, readdirSync } from 'node:fs';
import { outdated } from './files.mjs';
import { ROOT, exported, importsOf, modules, pathFrom } from './modules.mjs';

const trouble = [];
const byPath = new Map(modules.map((m) => [m.path, m]));

// ---------- imports ----------
for (const m of modules) {
  for (const { names, path } of importsOf(m)) {
    const from = byPath.get(path);
    if (!from) trouble.push(`${m.name}: there is no ${pathFrom(m.path, path)}`);
    for (const n of names) {
      if (!exported.get(n)?.includes(from)) trouble.push(`${m.name}: ${from?.name} does not export ${n}`);
    }
  }
}

// ---------- circles ----------
const done = new Set();
function visit(m, way = []) {
  if (way.includes(m)) {
    const circle = [...way.slice(way.indexOf(m)), m].map((x) => x.name);
    trouble.push(`imports in a circle: ${circle.join(' → ')}`);
    return;
  }
  if (done.has(m)) return;
  for (const { path } of importsOf(m)) if (byPath.has(path)) visit(byPath.get(path), [...way, m]);
  done.add(m);
}
modules.forEach((m) => visit(m));

// ---------- names ----------
const scripts = (dir) =>
  readdirSync(ROOT + dir, { recursive: true })
    .filter((f) => /\.(mjs|py)$/.test(f))
    .map((f) => readFileSync(`${ROOT}${dir}/${f}`, 'utf8'));
const others = ['tests', 'ear', 'content'].flatMap(scripts);
const imported = new Set(modules.flatMap((m) => importsOf(m).flatMap((i) => i.names)));
for (const [name, homes] of exported) {
  if (homes.length > 1) trouble.push(`${name} has more than one home: ${homes.map((m) => m.name).join(', ')}`);
  const word = new RegExp(`(?<![\\w$])${name.replace('$', '\\$')}(?![\\w$])`);
  if (!imported.has(name) && !others.some((t) => word.test(t))) {
    trouble.push(`${homes[0].name}: nobody uses ${name} from outside`);
  }
}

// ---------- buttons ----------
// What data-act says is answered in the same file, in one that uses it, or for every sheet in ui/overlay.js
const BUTTON = /\b(?:button|iconButton)\(\s*'(\w+)'|data-act="(\w+)"/g;
const forms = (act) => [
  `=== '${act}'`, // if (act === 'x')
  `data-act=${act}\\]`, // closest('[data-act=x]')
  `^\\s+(?:async )?${act}(?:\\(.*\\) \\{|: |,$)`, // { x() {…}, x: …, x, }
  `[{,] ${act}: `,
];
const overlay = modules.find((m) => m.name === 'js/ui/overlay.js');
for (const m of modules) {
  const users = modules.filter((other) => importsOf(other).some((i) => i.path === m.path));
  const answers = [m, overlay, ...users].map((x) => x.text).join('\n');
  const acts = new Set([...m.text.matchAll(BUTTON)].map(([, a, b]) => a ?? b));
  for (const act of acts) {
    if (!new RegExp(forms(act).join('|'), 'm').test(answers)) {
      trouble.push(`${m.name}: nobody answers the button ${act}`);
    }
  }
}

for (const { path } of outdated()) {
  trouble.push(`${path.slice(ROOT.length)}: the list of files is old. Run npm run fix`);
}

if (trouble.length) console.log(trouble.join('\n'));
else console.log(`${modules.length} modules in order`);
process.exitCode = trouble.length ? 1 : 0;
