// The page's side of the background worker (bg.js), which prepares recordings and reminds him to study while the app is closed.
// Chrome alone decides when to wake it, and does so only for an app that was installed. Installed or not, the worker also goes on
// for a few minutes after he leaves the app, or when the connection is back.
import { settings, saveSettings, kv, note } from './store.js';

const TAG = 'study', able = () => 'serviceWorker' in navigator && 'ServiceWorkerRegistration' in globalThis && 'periodicSync' in ServiceWorkerRegistration.prototype;
let reg = null;

async function worker() {
  reg ??= await navigator.serviceWorker.register('bg.js', { type: 'module', scope: './bg/', updateViaCache: 'none' });
  // it can be put to work only once it is active
  const w = reg.active ? null : reg.installing ?? reg.waiting;
  if (w) await new Promise((ok) => { w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') ok(); }); });
  return reg;
}

// When the app opens, and when he changes his mind in the settings
export async function background() {
  if (!able()) return;
  try {
    const r = await worker();
    if (settings.background || settings.remind) await r.periodicSync.register(TAG, { minInterval: 8 * 36e5 });
    else await r.periodicSync.unregister(TAG);
  } catch (e) { note('bg', `${e.name} ${e.message}`); }
}

// He leaves the app while something is still missing
export async function goOn() {
  if (!settings.background || !('serviceWorker' in navigator) || !('SyncManager' in globalThis)) return;
  try { await (await worker()).sync.register('record'); } catch (e) { note('bg.sync', `${e.name} ${e.message}`); }
}

// state: on; off; install, when it is still an ordinary page for Chrome; none, when this browser cannot do it at all
export async function backgroundState() {
  if (!able()) return { state: 'none' };
  const p = await navigator.permissions.query({ name: 'periodic-background-sync' }).catch(() => null), last = await kv.get('bg');
  if (p?.state !== 'granted') return { state: 'install', last };
  const tags = await reg?.periodicSync.getTags().catch(() => []);
  return { state: tags?.includes(TAG) ? 'on' : 'off', last };
}

// Returns false when he, or the phone, does not allow notifications
export async function remindMe(on) {
  if (on && (!('Notification' in globalThis) || (await Notification.requestPermission()) !== 'granted')) return false;
  await saveSettings({ remind: on });
  await background();
  return true;
}
