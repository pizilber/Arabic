// What has to be recorded, in the order in which he will need it. The app and its background worker both go by this
// list.
import { tokens } from '../course/arabic.js';
import { dayClips, itemClips, longClips, partClips, talkClips, wordClip, wordClips } from '../course/clips.js';
import { SHORT, byId, days, talks } from '../course/content.js';
import { SPANS, awake } from '../course/length.js';
import { relatives } from '../course/load.js';
import { currentDay, due, partDone, state, today } from '../course/srs.js';
import { GROW, ripe } from '../lesson/plan.js';
import { kv, progress, settings } from '../phone/store.js';
import { started } from '../words/schedule.js';
import { bankAhead, bankClips } from './need-words.js';
import { studio } from './studio.js';

const NEAR = 2; // days that come before all others
const PAST = NEAR + 0.4; // what is behind him comes right after them, because he may read or hear it again

/**
 * Everything that can be heard in the app, in the order in which he is likely to ask for it: [[days until then, clip],
 * …].
 */
function ahead() {
  const out = [];
  const on = (day, clips) => clips.forEach((c) => out.push([day, c]));
  // what comes back by tomorrow
  const back = due(['w', 's'], today() + 1).filter((x) => x.kind === 'w' || awake(x));
  on(0, back.flatMap((x) => [x, ...(x.f ?? [])]).flatMap(itemClips));
  lessons(on);
  longSentences(on);
  if (progress.span === SPANS.at(-1)) stories(on);
  for (const p of talks.flatMap((t) => t.p)) on(NEAR + 0.5, [...talkClips(p), ...wordClips(p.s)]);
  if (started()) on(0.5, bankClips());
  for (const [day, c] of bankAhead()) on(later(day), [c]);
  on(
    NEAR + 0.3,
    relatives.map((w) => itemClips(w)[0]),
  );
  return out.sort(([a], [b]) => a - b);
}
// Not among those of the next two days
const later = (day) => Math.max(NEAR, day);
// How many days ahead of him a day of the course is. Those behind him are below zero
function distanceTo(d) {
  const now = currentDay();
  return days.indexOf(d) - (now ? days.indexOf(now) : days.length);
}

// The lesson of each day, the passage that he reads next to it, and all their single words, which he can tap there
function lessons(on) {
  for (const d of days) {
    const n = distanceTo(d);
    const start = n < 0 ? PAST : n < NEAR ? n : n + 0.2;
    const at = (day) => (n < 0 ? PAST : start + day);
    const story = partClips(d.part);
    on(at(0), dayClips(d));
    on(
      at(0.9),
      story.filter((c) => c.lang === 'ar'),
    );
    on(later(n) + 0.3, wordClips([...d.s, ...d.part.s]));
    on(later(n) + 8, story);
    for (const x of d.s) if (x.len > SHORT && state(x.id)) on(PAST, longClips(x));
  }
}
// The longer sentences that he has not heard yet: those of today, those of tomorrow, and then length after length
function longSentences(on) {
  const soon = ripe();
  for (const x of soon) on(0.6, longClips(x));
  const step = (x) => SPANS.findIndex((n) => x.len <= n);
  const here = SPANS.indexOf(progress.span);
  const rest = days
    .flatMap((d) => d.s)
    .filter((x) => x.len > SHORT && !state(x.id) && !soon.includes(x))
    .map((x) => ({ x, n: Math.max(0, distanceTo(x.day) + 1), up: Math.max(0, step(x) - here) }))
    .sort((a, b) => a.up - b.up || a.n - b.n);
  rest.forEach(({ x, n, up }, i) => {
    const tomorrow = !up && n <= 1 && i < GROW;
    on(tomorrow ? 1.6 : later(Math.max(n, i / GROW)) + 0.2, longClips(x));
  });
}
// A passage a day, once he follows sentences of any length
function stories(on) {
  const parts = days.map((d) => d.part).filter((p) => !partDone(p));
  parts.forEach((p, i) => on(i < NEAR ? i + 0.7 : i + 0.2, partClips(p)));
}

/** The next two days come first. All the rest follows out of what the daily quota can spare. */
export function prepare() {
  if (!settings.ready) return;
  const all = ahead();
  const part = (near) => all.filter(([day]) => day < NEAR === near).map(([, c]) => c);
  studio.plan(part(true), part(false));
}
export const everything = () => ahead().map(([, c]) => c);

/**
 * Deletes what no lesson and no word uses, if he asked for it: a sentence that was replaced, a correction or an
 * explanation that was said once.
 * keep: says of a recording that something else still needs it. Once a day.
 */
export async function tidy(keep, date = new Date().toDateString()) {
  if (!settings.tidy || (await kv.get('tidy')) === date) return;
  await kv.set('tidy', date);
  const used = new Set(everything().map((c) => c.key));
  // words that he tapped in a text
  for (const x of byId.values()) for (const t of tokens(x.ar ?? '')) used.add(wordClip(t, x).key);
  await studio.tidy((key) => used.has(key) || keep(key), settings.tidyDays);
}
