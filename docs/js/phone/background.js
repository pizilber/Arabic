// The page's side of the background worker (bg.js), which prepares recordings and reminds him to study while the app is
// closed. Chrome alone decides when to wake it, and does so only for an app that was installed. Installed or not, the
// worker also goes on for a few minutes after he leaves the app, or when the connection is back.
import { kv, note, saveSettings, settings } from './store.js';

const TAG = 'study';
const EVERY = 8 * 36e5; // at most three times a day
const able = () =>
  'serviceWorker' in navigator &&
  'ServiceWorkerRegistration' in globalThis &&
  'periodicSync' in ServiceWorkerRegistration.prototype;

let registration = null;
async function worker() {
  const options = { type: 'module', scope: './bg/', updateViaCache: 'none' };
  registration ??= await navigator.serviceWorker.register('bg.js', options);
  // it can be put to work only once it is active
  const w = registration.active ? null : (registration.installing ?? registration.waiting);
  if (!w) return registration;
  await new Promise((ok) => {
    w.addEventListener('statechange', () => {
      if (w.state === 'activated' || w.state === 'redundant') ok();
    });
  });
  return registration;
}

/** When the app opens, and when he changes his mind in the settings. */
export async function background() {
  if (!able()) return;
  try {
    const { periodicSync } = await worker();
    if (settings.background || settings.remind) await periodicSync.register(TAG, { minInterval: EVERY });
    else await periodicSync.unregister(TAG);
  } catch (e) {
    note('bg', `${e.name} ${e.message}`);
  }
}

/** He leaves the app while something is still missing. */
export async function goOn() {
  if (!settings.background || !('serviceWorker' in navigator) || !('SyncManager' in globalThis)) return;
  try {
    await (await worker()).sync.register('record');
  } catch (e) {
    note('bg.sync', `${e.name} ${e.message}`);
  }
}

/**
 * state: on; off; install, when it is still an ordinary page for Chrome; none, when this browser cannot do it at all.
 * last: when the worker was last awake, and what it made.
 */
export async function backgroundState() {
  if (!able()) return { state: 'none' };
  const permission = await navigator.permissions.query({ name: 'periodic-background-sync' }).catch(() => null);
  const last = await kv.get('bg');
  if (permission?.state !== 'granted') return { state: 'install', last };
  const tags = await registration?.periodicSync.getTags().catch(() => []);
  return { state: tags?.includes(TAG) ? 'on' : 'off', last };
}

/** Returns false when he, or the phone, does not allow notifications. */
export async function remindMe(on) {
  if (on && !(await mayNotify())) return false;
  await saveSettings({ remind: on });
  await background();
  return true;
}
const mayNotify = async () => 'Notification' in globalThis && (await Notification.requestPermission()) === 'granted';
