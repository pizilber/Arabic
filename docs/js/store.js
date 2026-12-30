// Everything the app remembers lives in this phone's browser storage and nowhere else.
import { VERSION } from './version.js';
let dbp;
function db() {
  dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('arabic', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('clips'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  return dbp;
}
async function run(store, mode, fn) {
  const t = (await db()).transaction(store, mode), q = fn(t.objectStore(store));
  return new Promise((ok, no) => {
    t.oncomplete = () => ok(q?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}
const table = (name) => ({
  get: (k) => run(name, 'readonly', (s) => s.get(k)),
  set: (k, v) => run(name, 'readwrite', (s) => s.put(v, k)),
  del: (k) => run(name, 'readwrite', (s) => s.delete(k)),
  keys: () => run(name, 'readonly', (s) => s.getAllKeys()),
  all: () => run(name, 'readonly', (s) => s.getAll()),
  clear: () => run(name, 'readwrite', (s) => s.clear()),
});
export const kv = table('kv');
export const clips = table('clips');

// How much room the app takes on the phone, and what takes it. How much is left on the phone itself a browser does not tell a site
export async function room() {
  const by = { ar: 0, he: 0, real: 0 }, like = {};
  for (const c of await clips.all()) {
    const kind = c.real ? 'real' : c.lang, size = c.wav?.size ?? 0, l = (like[`${kind} ${c.size}`] ??= { n: 0, sum: 0 });
    by[kind] += size;
    l.n++;
    l.sum += size;
  }
  const kept = by.ar + by.he + by.real, est = await navigator.storage?.estimate?.().catch(() => null), all = Math.max(kept, est?.usage ?? 0);
  // what a recording that is still to come will take, by the ones like it
  const guess = (kind, size) => { const l = like[`${kind} ${size}`]; return l?.n > 4 ? l.sum / l.n : kind === 'real' ? 8e3 : size === 'word' ? 45e3 : 15e4; };
  return { by, all, other: all - kept, guess, safe: await navigator.storage?.persisted?.().catch(() => null) };
}

const DEFAULTS = {
  key: '', voice: null, style: '', heVoice: 'Charon', heSpeech: 'auto', mode: 'voice',
  rate: 1, slow: 0.75, mic: '', clean: false, awake: true, vowels: false, ready: false, claudeKey: '', skipReal: [], newWords: 6, newSay: 4, earWords: 8, pairs: 'ear', mixRead: true, knowsWords: false,
  background: true, remind: false, tidy: false, tidyDays: 60,
};
const EMPTY = { items: {}, span: 3, since: 0, reads: {}, days: {}, parts: {}, log: [], asks: [], voices: {}, voiceNotes: {}, words: {}, want: {}, say: {}, wantSay: {}, tells: {}, best: {}, roots: { read: {} } };
// span: how many words a sentence may have by now, since: when he last chose that himself (srs.js).
// words and say: how well he knows each word, from Arabic and to Arabic. reads and tells: the same for sentences on the page.
// roots: the stories he has read, the last ones he saw (seen), how many words of his own there were then (base, own), and when he last asked for more

export const settings = { ...DEFAULTS };
export const progress = structuredClone(EMPTY);

// Until version 15 long sentences came from the first day on. What he heard then does not say how long they may be now
const take = (saved) => Object.assign(progress, structuredClone(EMPTY), saved?.items && !saved.span ? { since: Date.now() } : {}, saved);
export async function loadState() {
  Object.assign(settings, DEFAULTS, await kv.get('settings'));
  take(await kv.get('progress'));
}
export function saveSettings(patch = {}) {
  Object.assign(settings, patch);
  return kv.set('settings', { ...settings });
}
export const saveProgress = () => kv.set('progress', structuredClone(progress));

// words: his own lists, which are kept apart from the progress
export function exportProgress(words) {
  return JSON.stringify({ app: 'arabic', v: 2, at: new Date().toISOString(), progress, words }, null, 1);
}
export async function importProgress(text) {
  const d = JSON.parse(text);
  if (d.app !== 'arabic' || !d.progress?.items) throw new Error('bad file');
  take(d.progress);
  await saveProgress();
  await kv.set('bank', d.words ?? []);
  return d.words ?? [];
}

// Rolling technical log the user can copy when something misbehaves. Never contains a key.
// The background worker keeps its own, because each side saves the whole list
const LOG_MAX = 400, LOG = globalThis.document ? 'log' : 'log.bg';
let lines = null, timer = 0;
export async function note(kind, data = '') {
  lines ??= (await kv.get(LOG)) ?? [];
  const text = typeof data === 'string' ? data : JSON.stringify(data);
  lines.push(`${new Date().toISOString().slice(5, 19)} ${kind} ${text}`.slice(0, 400));
  if (lines.length > LOG_MAX) lines.splice(0, lines.length - LOG_MAX);
  clearTimeout(timer);
  timer = setTimeout(() => kv.set(LOG, [...lines]), 800);
}
export async function readLog() {
  lines ??= (await kv.get('log')) ?? [];
  const s = settings, bg = (await kv.get('log.bg')) ?? [];
  const head = { v: VERSION, ua: navigator.userAgent, voice: s.voice?.id, mode: s.mode, mic: s.mic ? 'chosen' : 'default', clean: s.clean, he: s.heSpeech, brain: s.claudeKey ? 'claude' : 'gemini', takes: Object.fromEntries(Object.entries((await kv.get('ear')) ?? {}).map(([k, l]) => [k, l.length])), clips: (await clips.keys()).length };
  const text = [JSON.stringify(head), ...lines, ...(bg.length ? ['in the background:', ...bg.slice(-120)] : [])].join('\n');
  return [s.key, s.claudeKey].filter(Boolean).reduce((t, k) => t.replaceAll(k, '[key]'), text);
}
