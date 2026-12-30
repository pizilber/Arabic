// The stories about roots (docs/data/roots.json): which words they are about, and which he has read. The text comes
// from content/roots.txt.
import { progress, saveProgress } from '../phone/store.js';
import { bank } from '../words/bank.js';
import { level, started } from '../words/schedule.js';
import { today } from './srs.js';

const ENOUGH = 30; // new words …
const PAUSE = 21; // … and days since the last stories, before the app offers to ask for more

// at: the day of the last stories, words: how many words the app had then, types: [[name, about]], s: the stories
let data = { at: '', words: 0, types: [], s: [] };
const byWord = new Map(); // the stories of each word
const ownCount = () => [...bank.values()].filter((w) => w.own).length;

export async function loadRoots() {
  const j = await (await fetch('data/roots.json')).json();
  data = { ...j, s: j.s.filter((s) => wordsOfStory(s).every((id) => bank.has(id))) };
  byWord.clear();
  for (const s of data.s) for (const id of wordsOfStory(s)) byWord.set(id, [...storiesOf(id), s]);
  // new stories have come: from here on the words that he adds are counted again
  if (progress.roots.base === data.at) return;
  Object.assign(progress.roots, { base: data.at, own: ownCount() });
  await saveProgress();
}

/**
 * All stories: { id, t: type, h: title, w: the words it is about, m: others in it, p: paragraphs, add: words that are
 * not in the bank, src, at }.
 */
export const stories = () => data.s;
export const storyTypes = () => data.types;
export const lastStories = () => data.at;
export const wordsOfStory = (s) => [...s.w, ...s.m];
export const storiesOf = (id) => byWord.get(id) ?? [];
export const isRead = (s) => !!progress.roots.read[s.id];

/** What he has not read yet: words that he has met before the others, and the newest stories first. */
export function waiting() {
  const met = (s) => !started() || s.w.some((id) => level(id));
  const order = new Map(data.s.map((s, i) => [s, [met(s) ? 0 : 1, -Date.parse(s.at), i]]));
  const compare = (a, b) => {
    const [p, q] = [order.get(a), order.get(b)];
    const i = p.findIndex((v, k) => v !== q[k]);
    return p[i] - q[i];
  };
  return data.s.filter((s) => !isRead(s)).sort(compare);
}
/** Stories that came since his last visit to the tab. */
export const unseen = () => !!data.s.length && progress.roots.seen !== data.at;

/** How many words came after the last stories, in the app and in his own lists. */
export function newWords() {
  if (progress.roots.base !== data.at) return 0;
  const own = ownCount();
  return Math.max(0, bank.size - own - data.words) + Math.max(0, own - progress.roots.own);
}
/**
 * Is it time to ask for more? Returns how many new words there are, or 0. He is told so only in the tab, and on the
 * first screen after the lesson.
 */
export function timeToAsk(now = Date.now()) {
  const n = newWords();
  const longAgo = now - Date.parse(data.at) >= PAUSE * 864e5;
  const notAsked = today(now) - (progress.roots.asked ?? 0) >= PAUSE;
  return data.s.length && n >= ENOUGH && longAgo && notAsked ? n : 0;
}
