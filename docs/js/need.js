// What has to be recorded, in the order in which he will need it. The app and its background worker both go by this list.
import { settings, progress, kv, note } from './store.js';
import { days, talks, byId, dayClips, longClips, partClips, talkClips, itemClips, wordClip, wordClips, loadWeek, loadTalk, SHORT, WORD } from './content.js';
import { currentDay, partDone, due, ripe, awake, state, today, SPANS, GROW } from './srs.js';
import { bankClips, bankAhead, loadBank, started, card } from './bank.js';
import { studio } from './studio.js';
import { count } from './ui.js';

const NEAR = 2; // days
let relatives = []; // words that only the stories about roots bring

// Everything that can be heard in the app, in the order in which he is likely to ask for it. Each recording with the number of days until then
function ahead() {
  const out = [], on = (day, clips) => { for (const c of clips) out.push([day, c]); }, later = (day) => Math.max(NEAR, day), PAST = NEAR + 0.4;
  const now = currentDay(), at = now ? days.indexOf(now) : days.length, step = (x) => SPANS.findIndex((n) => x.len <= n), here = SPANS.indexOf(progress.span);
  const soon = ripe(), rest = [], parts = days.map((d) => d.part).filter((p) => !partDone(p));
  // what comes back by tomorrow
  on(0, due(['w', 's'], today() + 1).filter((x) => x.kind === 'w' || awake(x)).flatMap((x) => [x, ...(x.f ?? [])]).flatMap(itemClips));
  days.forEach((d, i) => {
    // the lesson, the passage that he reads next to it, and all their single words, which he can tap there. He may read again what is behind him
    const n = i - at, his = (day, clips) => on(n < 0 ? PAST : n < NEAR ? n + day : n + 0.2 + day, clips), story = partClips(d.part);
    his(0, dayClips(d));
    his(0.9, story.filter((c) => c.lang === 'ar'));
    on(later(n) + 0.3, wordClips([...d.s, ...d.part.s]));
    on(later(n) + 8, story);
    for (const x of d.s) if (x.len > SHORT && state(x.id)) on(PAST, longClips(x)); else if (x.len > SHORT && !soon.includes(x)) rest.push({ x, n: Math.max(0, n + 1), up: Math.max(0, step(x) - here) });
  });
  // the longer sentences: those of today, those of tomorrow, and then step after step
  for (const x of soon) on(0.6, longClips(x));
  rest.sort((a, b) => a.up - b.up || a.n - b.n).forEach(({ x, n, up }, i) => on(up || n > 1 || i >= GROW ? later(Math.max(n, i / GROW)) + 0.2 : 1.6, longClips(x)));
  if (here === SPANS.length - 1) parts.forEach((p, i) => on(i < NEAR ? i + 0.7 : i + 0.2, partClips(p)));
  on(NEAR + 0.5, talks.flatMap((t) => t.p).flatMap((p) => [...talkClips(p), ...wordClips(p.s)]));
  if (started()) on(0.5, bankClips());
  for (const [day, c] of bankAhead()) out.push([later(day), c]);
  on(NEAR + 0.3, relatives);
  return out.sort(([a], [b]) => a - b);
}
// The next two days come first. All the rest follows out of what the daily quota can spare
export function prepare() {
  if (!settings.ready) return;
  const all = ahead(), part = (near) => all.filter(([day]) => day < NEAR === near).map(([, c]) => c);
  studio.plan(part(true), part(false));
}
export const everything = () => ahead().map(([, c]) => c);

// What no lesson and no word uses: a sentence that was replaced, a correction or an explanation that was said once.
// keep: says of a recording that something else still needs it
export async function tidy(keep, date = new Date().toDateString()) {
  if (!settings.tidy || (await kv.get('tidy')) === date) return;
  await kv.set('tidy', date);
  const used = new Set(everything().map((c) => c.key));
  for (const x of byId.values()) for (const [t] of (x.ar ?? '').matchAll(WORD)) used.add(wordClip(t, x).key); // words he tapped in a text
  await studio.tidy((key) => used.has(key) || keep(key), settings.tidyDays);
}

// The course as it is on this phone. The first week is enough to go on with when the rest is not here yet
export async function loadCourse() {
  await loadWeek(1);
  await loadTalk(1).catch((e) => note('talk', e.message));
  const roots = fetch('data/roots.json').then((r) => r.json()).catch(() => ({ s: [] }));
  try {
    await loadWeek(2);
    await loadTalk(2);
    const joined = await loadBank();
    relatives = (await roots).s.flatMap((s) => s.add ?? []).map(([a, he]) => itemClips({ ...card(a, he), kind: 'v' })[0]);
    return { whole: talks.length === 2, joined };
  } catch (e) { note('course', e.message); return { whole: false, joined: false }; }
}
// "10 משפטים קצרים, 12 חזרות"
const STEP = {
  drill: (s) => `${s.items.length} ${s.day.what ?? 'מילים עם סיומות'}`, review: (s) => count(s.items.length, 'חזרה אחת', 'חזרות'),
  new: (s) => count(s.items.length, 'משפט קצר אחד', 'משפטים קצרים'), grow: (s) => count(s.items.length, 'משפט אחד ארוך יותר', 'משפטים ארוכים יותר'),
  story: (s) => `קטע ${s.items[0].n} מהסיפור`, words: (s) => count(s.items.length, 'מילה אחת', 'מילים'),
};
export const planText = (p) => p.steps.map((s) => STEP[s.type](s)).join(', ');
export const studiedToday = (t) => progress.log.some((l) => l.d === t);
