// The page of the app without a browser: jsdom draws nothing, but it knows every button. Together with clock.mjs a
// whole day of study takes a second.
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const DOCS = new URL('../../docs/', import.meta.url);

/** Puts the page of the app in place of the window that Node does not have. Returns the window. */
export function installWindow(docs = DOCS) {
  const html = readFileSync(new URL('index.html', docs), 'utf8');
  // a console of its own: what jsdom cannot do, such as saving a file, is no error here
  const dom = new JSDOM(html, {
    url: 'https://example.org/Arabic/',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
  });
  const { window } = dom;
  for (const name of ['document', 'location', 'history', 'HTMLElement', 'Element', 'Node', 'getComputedStyle']) {
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: window[name] });
  }
  for (const name of ['addEventListener', 'removeEventListener']) globalThis[name] = window[name].bind(window);
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      onLine: true,
      userAgent: 'test',
      permissions: { query: async () => ({ state: 'denied' }) },
      clipboard: { writeText: async (text) => void (window.copied = text) },
      mediaDevices: { enumerateDevices: async () => [] },
    },
  });
  globalThis.scrollY = 0;
  globalThis.scrollTo = () => {};
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  globalThis.CSS = { escape: (s) => s.replace(/["\\\]]/g, '\\$&') };
  window.Element.prototype.scrollIntoView = () => {};
  // "choose a file" gets window.file, a text
  const press = window.HTMLElement.prototype.click;
  window.HTMLInputElement.prototype.click = function () {
    if (this.type !== 'file') return press.call(this);
    Object.defineProperty(this, 'files', { value: [{ text: async () => window.file ?? '' }] });
    this.onchange?.();
  };
  return window;
}

/** What stands on the screen, in a form that can be compared: spaces and the order of attributes do not count. */
export function outline(node) {
  if (node.nodeType === 3) return node.data.replace(/\s+/g, ' ').trim();
  if (node.nodeType !== 1) return '';
  const attributes = [...node.attributes]
    .map((a) => [a.name, tidy(a)])
    .filter(([, v]) => v !== null)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => ` ${k}="${v}"`);
  const inside = [...node.childNodes].map(outline).filter(Boolean).join('');
  const state = node.value !== undefined && /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName) ? `{${node.value}}` : '';
  return `<${node.tagName.toLowerCase()}${attributes.join('')}>${state}${inside}</>`;
}
function tidy({ name, value }) {
  if (name === 'class') return value.split(/\s+/).filter(Boolean).sort().join(' ') || null;
  if (name === 'style') {
    return (
      value
        .split(';')
        .map((s) => s.trim().replace(/\s*:\s*/, ':'))
        .filter(Boolean)
        .sort()
        .join(';') || null
    );
  }
  return value.replace(/\s+/g, ' ');
}
