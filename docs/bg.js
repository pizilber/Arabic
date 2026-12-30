// Runs while the app is closed, for a few minutes, whenever Chrome wakes it: a reminder on a day without study, and
// whatever is still to be recorded. It also goes on recording right after he leaves the app.
// It never writes the progress or the settings, because the app may be open too.
import { days } from './js/course/content.js';
import { loadCourse } from './js/course/load.js';
import { loadReal } from './js/course/real.js';
import { studiedToday, today } from './js/course/srs.js';
import { plan, planText } from './js/lesson/plan.js';
import { kv, loadState, note, settings } from './js/phone/store.js';
import { prepare } from './js/recordings/need.js';
import { studio } from './js/recordings/studio.js';
import { count } from './js/ui/html.js';
import { setOwn } from './js/words/bank.js';
import { dueWords } from './js/words/choose.js';

const MINUTES = 1.7; // a recording that has begun may take another minute
const HOME = new URL('./', self.location).href;
const windows = async () => {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return all.filter((c) => c.url.startsWith(HOME));
};
const open = async () => (await windows()).some((c) => c.visibilityState === 'visible');

/** Returns the day of the last reminder: today, or the one before. */
async function remind(last) {
  const t = today();
  const hour = new Date().getHours();
  const allowed = settings.remind && hour >= 9 && hour <= 21 && Notification.permission === 'granted';
  if (!allowed || last?.reminded === t || studiedToday(t) || (await open())) return last?.reminded;
  const p = plan();
  const words = dueWords(t).length + dueWords(t, true).length;
  if (!p.steps.length && !words) return last?.reminded;
  const lesson = `${planText(p)}. בערך ${count(p.minutes, 'דקה', 'דקות')}.`;
  await self.registration.showNotification('השיעור בערבית מחכה', {
    body: p.steps.length ? lesson : `${count(words, 'מילה אחת מחכה', 'מילים מחכות')} לחזרה.`,
    tag: 'study',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    lang: 'he',
    dir: 'rtl',
  });
  return t;
}

let course = null;
async function loadOnce() {
  course ??= loadReal().then(loadCourse);
  try {
    await course;
  } catch (e) {
    course = null;
    throw e;
  }
}

/** left: he has just left the app, so there is nothing to remind him of. Returns true when there is more to do. */
async function work(left) {
  if (left && (await open())) return false; // he is back, and as long as the app is open it records by itself
  const last = await kv.get('bg');
  await loadState();
  if (!settings.ready || !settings.key) return false;
  await loadOnce();
  if (!days.length) return false;
  setOwn(await kv.get('bank'));
  await studio.init();
  const reminded = left ? last?.reminded : await remind(last);
  const had = studio.have.size;
  await kv.set('bg', { ...last, at: Date.now(), made: 0, reminded });
  if (!settings.background || (await open())) return false;
  studio.trouble = null; // it may have been put right in the app since the last time
  studio.deadline = Date.now() + MINUTES * 6e4;
  prepare();
  await studio.rest();
  await kv.set('bg', { at: Date.now(), made: studio.have.size - had, reminded });
  await new Promise((ok) => setTimeout(ok, 1000)); // the log is saved with a short delay
  return studio.more();
}

// Chrome gives it about three minutes. If that was not enough it says so by failing, and then Chrome wakes it again a
// few minutes later, twice at most
let working = null;
async function wake(e, left) {
  working ??= work(left)
    .catch((x) => note('bg.fail', String(x.stack ?? x)))
    .finally(() => {
      working = null;
    });
  const more = await working;
  if (more && !e.lastChance) throw new Error('more to record');
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'study') e.waitUntil(wake(e));
});
self.addEventListener('sync', (e) => {
  if (e.tag === 'record') e.waitUntil(wake(e, true));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const show = async () => {
    const [app] = await windows();
    if (app) await app.focus();
    else await self.clients.openWindow(HOME);
  };
  e.waitUntil(show());
});
