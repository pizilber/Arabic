// Drives any version of the app: finds what it exports, wherever that stands in its files.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function modulesIn(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(path).isDirectory()) return modulesIn(path);
    return name.endsWith('.js') ? [path] : [];
  });
}

/** docs: the folder of the site. */
export function openApp(docs) {
  const texts = modulesIn(`${docs}/js`).map((path) => [path, readFileSync(path, 'utf8')]);
  const moduleOf = async (name) => {
    const declared = new RegExp(`^export (async function|function|const|let|class) ${name}\\b`, 'm');
    const found = texts.filter(([, text]) => declared.test(text));
    if (found.length !== 1) throw new Error(`${name} is exported ${found.length} times`);
    return import(pathToFileURL(found[0][0]).href);
  };
  return {
    root: pathToFileURL(`${docs}/`),
    /** An object with these exports, which always holds what they are at the moment. */
    async take(...names) {
      const out = {};
      for (const name of names) {
        const module = await moduleOf(name);
        Object.defineProperty(out, name, { get: () => module[name], enumerable: true });
      }
      return out;
    },
  };
}
