// Everything the app remembers lives in this phone's browser storage and nowhere else.
import { VERSION } from '../version.js';

// ---------- the two shelves: small things by name (kv), and recordings (clips) ----------
let opened;
function db() {
  opened ??= new Promise((ok, no) => {
    const r = indexedDB.open('arabic', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv');
      r.result.createObjectStore('clips');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  return opened;
}
async function run(store, mode, fn) {
  const t = (await db()).transaction(store, mode);
  const q = fn(t.objectStore(store));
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

// ---------- settings and progress ----------
const DEFAULTS = {
  // Google and Claude
  key: '',
  claudeKey: '',
  voice: null, // { id, name } of the Arabic voice
  style: '', // the instruction that is sent along with it
  heVoice: 'Charon',
  heSpeech: 'auto', // or "phone": Hebrew only in the phone's own voice
  skipReal: [], // words for which he has chosen Google and not a speaker
  // the lesson
  ready: false, // the first steps are done
  mode: 'voice', // at his own pace, or "quiet": the lesson runs on by itself
  knowsWords: false, // the words that lead a lesson have been explained to him
  rate: 1,
  slow: 0.75,
  mic: '',
  clean: false,
  awake: true,
  // words and reading
  newWords: 6,
  newSay: 4,
  earWords: 8,
  pairs: 'ear',
  mixRead: true,
  vowels: false,
  // while the app is closed, and room on the phone
  background: true,
  remind: false,
  tidy: false,
  tidyDays: 60,
};
const EMPTY = {
  // sentences and forms of the lessons, by ear (course/srs.js)
  items: {},
  sayItems: {}, // the same, when he is asked in Hebrew and says it in Arabic
  days: {}, // when each day was begun
  parts: {}, // passages of the story that he has heard
  span: 3, // how many words a sentence may have by now
  since: 0, // when he last chose that himself
  log: [], // one line for each lesson, round of cards or game
  asks: [], // his last questions, with the answers
  // sentences on the page: understood (reads), and said in Arabic (tells)
  reads: {},
  tells: {},
  // how well he knows each word, from Arabic (words) and to Arabic (say), and the words that he wants sooner
  words: {},
  want: {},
  say: {},
  wantSay: {},
  // the comparison between Google and real speakers, and the best score of a game
  voices: {},
  voiceNotes: {},
  best: {},
  // the stories he has read, the last ones he saw (seen), how many words of his own there were then (base, own), and
  // when he last asked for more
  roots: { read: {} },
};

export const settings = { ...DEFAULTS };
export const progress = structuredClone(EMPTY);

// Until version 15 long sentences came from the first day on. What he heard then does not say how long they may be now
function take(saved) {
  const old = saved?.items && !saved.span ? { since: Date.now() } : {};
  Object.assign(progress, structuredClone(EMPTY), old, saved);
}
export async function loadState() {
  Object.assign(settings, DEFAULTS, await kv.get('settings'));
  take(await kv.get('progress'));
}
export function saveSettings(patch = {}) {
  Object.assign(settings, patch);
  return kv.set('settings', { ...settings });
}
export const saveProgress = () => kv.set('progress', structuredClone(progress));

// ---------- backup ----------
/** words: his own lists, which are kept apart from the progress. */
export function exportProgress(words) {
  return JSON.stringify({ app: 'arabic', v: 2, at: new Date().toISOString(), progress, words }, null, 1);
}
/** Returns his own lists. */
export async function importProgress(text) {
  const d = JSON.parse(text);
  if (d.app !== 'arabic' || !d.progress?.items) throw new Error('bad file');
  take(d.progress);
  await saveProgress();
  await kv.set('bank', d.words ?? []);
  return d.words ?? [];
}

// ---------- the log ----------
// He can copy it when something misbehaves. It never contains a key.
// The background worker keeps its own, because each side saves the whole list
const LOG_MAX = 400;
const LOG = globalThis.document ? 'log' : 'log.bg';
let lines = null;
let timer = 0;
async function readLines() {
  const saved = lines ?? (await kv.get(LOG)) ?? [];
  return (lines ??= saved); // two notes can come before the list is read, and both belong in the same one
}
export async function note(kind, data = '') {
  await readLines();
  const text = typeof data === 'string' ? data : JSON.stringify(data);
  lines.push(`${new Date().toISOString().slice(5, 19)} ${kind} ${text}`.slice(0, 400));
  if (lines.length > LOG_MAX) lines.splice(0, lines.length - LOG_MAX);
  clearTimeout(timer);
  timer = setTimeout(() => kv.set(LOG, [...lines]), 800);
}
export async function readLog() {
  await readLines();
  const s = settings;
  const background = (await kv.get('log.bg')) ?? [];
  const takes = Object.entries((await kv.get('ear')) ?? {}).map(([word, l]) => [word, l.length]);
  const head = {
    v: VERSION,
    ua: navigator.userAgent,
    voice: s.voice?.id,
    mode: s.mode,
    mic: s.mic ? 'chosen' : 'default',
    clean: s.clean,
    he: s.heSpeech,
    brain: s.claudeKey ? 'claude' : 'gemini',
    takes: Object.fromEntries(takes),
    clips: (await clips.keys()).length,
  };
  const all = [JSON.stringify(head), ...lines];
  if (background.length) all.push('in the background:', ...background.slice(-120));
  const keys = [s.key, s.claudeKey].filter(Boolean);
  return keys.reduce((t, k) => t.replaceAll(k, '[key]'), all.join('\n'));
}
