// The app begins here: it loads what is on the phone and the course, and then shows the first screen.
// How the code is laid out, and how to change it, stands in CLAUDE.md.
import { watchEvents } from './app/events.js';
import { run } from './app/router.js';
import { loadCourse } from './course/load.js';
import { compareLeft, loadCompare } from './course/pairs.js';
import { loadReal } from './course/real.js';
import { loadRoots } from './course/stories.js';
import { inSession } from './lesson/screen.js';
import { background } from './phone/background.js';
import { loadState, note, saveProgress } from './phone/store.js';
import { prepare, tidy } from './recordings/need.js';
import { player } from './recordings/player.js';
import { studio } from './recordings/studio.js';
import { paintFrames } from './ui/frames.js';
import { $ } from './ui/html.js';
import { loadTakes } from './voice/ear.js';
import { saveOwn } from './words/bank.js';

async function start() {
  await loadState();
  await loadTakes();
  await loadReal();
  await loadCompare();
  const { whole, joined } = await loadCourse();
  if (joined) {
    await saveOwn();
    await saveProgress();
  }
  await loadRoots().catch((e) => note('roots', e.message)); // everything else works without the stories
  await studio.init();
  run();
  prepare();
  player.phone.find();
  navigator.storage?.persist?.();
  background();
  // only when all of the course is here, or its own recordings would look unused
  if (whole) setTimeout(tidyUp, 20000);
}
function tidyUp() {
  if (inSession()) return;
  const inUse = (key) => key.startsWith('cmp:') && compareLeft() > 0;
  tidy(inUse).catch((e) => note('tidy', e.message));
}

watchEvents();
paintFrames();
try {
  await start();
} catch (e) {
  note('boot', String(e.stack ?? e));
  $('#app').innerHTML = '<h1>האפליקציה לא נטענה</h1><p>בדוק את החיבור לאינטרנט ורענן את הדף.</p>';
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => note('sw', e.message));
}
