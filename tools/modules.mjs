// What the modules of the app export and import. Every name is exported only once in the whole app, so a name alone
// tells where it comes from.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EXPORT = /^export (?:async function|function|const|let|class) ([\w$]+)/gm;
const IMPORT = /^import (?:\{([^}]*)\} from )?'([^']*)';$/gm;

const isModule = (path) => path.endsWith('.js') && !path.endsWith('-worklet.js');
const all = readdirSync(`${ROOT}docs/js`, { recursive: true }).filter(isModule).sort();

/** The modules in docs/js, and the background worker: [{ path, name, text }]. */
export const modules = [...all.map((f) => `js/${f}`), 'bg.js'].map((name) => {
  const path = `${ROOT}docs/${name}`;
  return { path, name, text: readFileSync(path, 'utf8') };
});

/** name: the modules that export it. */
export const exported = new Map();
for (const m of modules) {
  for (const [, name] of m.text.matchAll(EXPORT)) exported.set(name, [...(exported.get(name) ?? []), m]);
}

/** What a module imports: [{ names, path }], where path is the file that it comes from. */
export const importsOf = ({ path, text }) =>
  [...text.matchAll(IMPORT)].map(([, names = '', from]) => ({
    names: names.split(',').flatMap((n) => n.trim() || []),
    path: resolve(dirname(path), from),
  }));

/** The text of an import from one file in another. */
export function pathFrom(path, to) {
  const way = relative(dirname(path), to);
  return way.startsWith('.') ? way : `./${way}`;
}
