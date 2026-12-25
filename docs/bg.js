// Runs while the app is closed, for a few minutes, whenever Chrome wakes it: a reminder on a day without study,
// and recordings for the coming days. It never writes the progress or the settings, because the app may be open too.
import { loadState, settings, kv, note } from './js/store.js';
import { loadReal } from './js/real.js';
import { days } from './js/content.js';
import { loadCourse, prepare, studiedToday, planText } from './js/need.js';
import { plan, today } from './js/srs.js';
import { setOwn, dueWords } from './js/bank.js';
import { studio } from './js/studio.js';
import { count } from './js/ui.js';

const MINUTES = 1.7; // a recording that has begun may take another minute
const HOME = new URL('./', self.location).href;
const windows = async () => (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => c.url.startsWith(HOME));
let course = null, working = null;

async function remind(last) {
  const h = new Date().getHours(), t = today();
  if (!settings.remind || h < 9 || h > 21 || last?.reminded === t || studiedToday(t) || Notification.permission !== 'granted') return last?.reminded;
  if ((await windows()).some((c) => c.visibilityState === 'visible')) return last?.reminded;
  const p = plan(), words = dueWords(t).length + dueWords(t, true).length;
  if (!p.steps.length && !words) return last?.reminded;
  await self.registration.showNotification('השיעור בערבית מחכה', {
    body: p.steps.length ? `${planText(p)}. בערך ${count(p.minutes, 'דקה', 'דקות')}.` : `${count(words, 'מילה אחת מחכה', 'מילים מחכות')} לחזרה.`,
    tag: 'study', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', lang: 'he', dir: 'rtl',
  });
  return t;
}

async function work() {
  const last = await kv.get('bg');
  await loadState();
  if (!settings.ready || !settings.key) return;
  course ??= loadReal().then(loadCourse);
  try { await course; } catch (e) { course = null; throw e; }
  if (!days.length) return;
  setOwn(await kv.get('bank'));
  await studio.init();
  const reminded = await remind(last), had = studio.have.size;
  await kv.set('bg', { ...last, at: Date.now(), made: 0, reminded });
  if (!settings.background) return;
  studio.trouble = null; // it may have been put right in the app since the last time
  studio.deadline = Date.now() + MINUTES * 6e4;
  prepare();
  await studio.rest();
  await kv.set('bg', { at: Date.now(), made: studio.have.size - had, reminded });
  await new Promise((ok) => setTimeout(ok, 1000)); // the log is saved with a short delay
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('periodicsync', (e) => {
  if (e.tag !== 'study') return;
  working ??= work().catch((x) => note('bg.fail', String(x.stack ?? x))).finally(() => { working = null; });
  e.waitUntil(working);
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [c] = await windows();
    if (c) await c.focus(); else await self.clients.openWindow(HOME);
  })());
});
