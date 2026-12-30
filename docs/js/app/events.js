// What happens around the app: a new version, the phone turns to something else, the connection comes back.
import { inSession } from '../lesson/screen.js';
import { goOn } from '../phone/background.js';
import { keepOffer } from '../phone/install.js';
import { note, settings } from '../phone/store.js';
import { prepare } from '../recordings/need.js';
import { studio } from '../recordings/studio.js';
import { paintFrames } from '../ui/frames.js';
import { closeSheet, sheetOpen } from '../ui/overlay.js';
import { VERSION } from '../version.js';
import { hash, isRunning, route } from './router.js';

let checked = Date.now();
/** A new version replaces the running one as soon as nothing is being studied. */
async function update() {
  const quiet = () => !document.hidden && !inSession() && !sheetOpen();
  if (!quiet() || Date.now() - checked < 60000) return;
  checked = Date.now();
  try {
    const text = await (await fetch('js/version.js', { cache: 'no-cache' })).text();
    const newest = +/VERSION = (\d+)/.exec(text)?.[1];
    const busy = inSession() || /^#\/(setup|ask|voice)/.test(location.hash);
    if (newest > VERSION && !busy) location.reload();
  } catch {
    /* offline */
  }
}

// He comes back: the background worker may have recorded in the meantime. He leaves: it goes on with what is still
// missing
async function visibility() {
  if (!isRunning()) return;
  if (document.hidden) {
    if (await studio.more()) goOn();
    return;
  }
  await studio.sync();
  if (!inSession()) prepare();
}

// Chrome offers it early, and only once
function installPrompt(e) {
  keepOffer(e);
  if (hash() === '#/' && !inSession() && settings.ready) route();
}

/** From the first moment on, so that trouble is written down, and a new version can mend a broken one. */
export function watchEvents() {
  addEventListener('error', (e) => note('error', `${e.message} ${e.filename?.split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', (e) => note('reject', String(e.reason?.stack ?? e.reason)));
  document.addEventListener('visibilitychange', update);
  document.addEventListener('visibilitychange', visibility);
  addEventListener('hashchange', route);
  addEventListener('popstate', () => {
    if (inSession()) route();
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetOpen()) closeSheet();
  });
  addEventListener('online', () => {
    if (!isRunning()) return;
    studio.retry();
    prepare();
  });
  addEventListener('beforeinstallprompt', installPrompt);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintFrames);
}
