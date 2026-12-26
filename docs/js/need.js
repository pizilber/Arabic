// What has to be recorded, in the order in which he will need it. The app and its background worker both go by this list.
import { settings, progress, kv, note } from './store.js';
import { days, talks, byId, dayClips, talkClips, itemClips, wordClip, wordClips, loadWeek, loadTalk, WORD } from './content.js';
import { currentDay, partDone } from './srs.js';
import { bankClips, bankAhead, loadBank, started, card } from './bank.js';
import { studio } from './studio.js';
import { count } from './ui.js';

const NEAR = 2; // days
let relatives = []; // words that only the stories about roots bring

// Everything that can be heard in the app, in the order in which he is likely to ask for it. Each recording with the number of days until then
function ahead() {
  const out = [], on = (day, clips) => { for (const c of clips) out.push([day, c]); }, later = (day) => Math.max(NEAR, day);
  const parts = talks.flatMap((t) => t.p), at = Math.max(0, days.indexOf(currentDay() ?? days.at(-1))), next = parts.findIndex((p) => !partDone(p));
  // a lesson, and then its single words, which he can tap while reading. What is behind him he may still read again
  const lesson = (n, clips, lines) => { on(n < 0 ? NEAR + 0.4 : n < NEAR ? n : n + 0.2, clips); on(later(n) + 0.3, wordClips(lines)); };
  days.forEach((d, i) => lesson(i - at, dayClips(d), [...d.s, ...d.part.s]));
  parts.forEach((p, i) => lesson(next < 0 ? -1 : i - next, talkClips(p), p.s));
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
export async function tidy(keep, today = new Date().toDateString()) {
  if (!settings.tidy || (await kv.get('tidy')) === today) return;
  await kv.set('tidy', today);
  const used = new Set(everything().map((c) => c.key));
  for (const x of byId.values()) for (const [t] of (x.ar ?? '').matchAll(WORD)) used.add(wordClip(t).key); // words he tapped in a text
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
// "5 משפטים חדשים, 12 חזרות"
const STEP = {
  drill: (s) => `${s.items.length} ${s.day.what ?? 'מילים עם סיומות'}`, review: (s) => count(s.items.length, 'חזרה אחת', 'חזרות'),
  new: (s) => count(s.items.length, 'משפט חדש אחד', 'משפטים חדשים'), story: (s) => `קטע ${s.items[0].n} מהסיפור`,
  talk: (s) => `חלק ${s.part.n} מריאיון אמיתי`, words: (s) => count(s.items.length, 'מילה אחת', 'מילים'),
};
export const planText = (p) => p.steps.map((s) => STEP[s.type](s)).join(', ');
export const studiedToday = (t) => progress.log.some((l) => l.d === t);
