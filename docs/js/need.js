// What has to be recorded, in the order in which he will need it. The app and its background worker both go by this list.
import { settings, progress, kv, note } from './store.js';
import { days, talks, byId, dayClips, talkClips, wordClip, loadWeek, loadTalk, WORD } from './content.js';
import { currentDay, partDone } from './srs.js';
import { bankClips, allBankClips, loadBank, started } from './bank.js';
import { studio } from './studio.js';
import { count } from './ui.js';

// The lessons, with the words of today between the first one and the rest
function lessons() {
  const at = days.indexOf(currentDay() ?? days.at(-1)), next = days.slice(at), parts = talks.flatMap((t) => t.p).filter((p) => !partDone(p)), out = [];
  for (let first = true; next.length || parts.length; first = false) {
    out.push(...next.splice(0, 1).flatMap(dayClips), ...parts.splice(0, 1).flatMap(talkClips));
    if (first && started()) out.push(...bankClips());
  }
  return [...out, ...days.slice(0, at).flatMap(dayClips)];
}
// Lessons first. The words of the coming weeks follow, out of what is left of the daily quota
export function prepare() { if (settings.ready) studio.plan(lessons(), allBankClips()); }

// All the recordings that the lessons and the words can ask for
export const everything = () => [...days.flatMap(dayClips), ...talks.flatMap((t) => t.p).flatMap(talkClips), ...allBankClips()];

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
  try { await loadWeek(2); await loadTalk(2); return { whole: talks.length === 2, joined: await loadBank() }; } catch (e) { note('course', e.message); return { whole: false, joined: false }; }
}
// "5 משפטים חדשים, 12 חזרות"
const STEP = {
  drill: (s) => `${s.items.length} ${s.day.what ?? 'מילים עם סיומות'}`, review: (s) => count(s.items.length, 'חזרה אחת', 'חזרות'),
  new: (s) => count(s.items.length, 'משפט חדש אחד', 'משפטים חדשים'), story: (s) => `קטע ${s.items[0].n} מהסיפור`,
  talk: (s) => `חלק ${s.part.n} מריאיון אמיתי`, words: (s) => count(s.items.length, 'מילה אחת', 'מילים'),
};
export const planText = (p) => p.steps.map((s) => STEP[s.type](s)).join(', ');
export const studiedToday = (t) => progress.log.some((l) => l.d === t);
