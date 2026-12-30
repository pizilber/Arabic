// Plays the Arabic of any item outside a lesson. If it is not on the phone yet it is recorded first, and he is told
// meanwhile.
import { real } from '../course/real.js';
import { settings } from '../phone/store.js';
import { until } from '../time.js';
import { when } from '../ui/html.js';
import { trouble } from '../ui/messages.js';
import { hideToast, toast } from '../ui/overlay.js';
import { player } from './player.js';
import { studio } from './studio.js';

/** Returns false when it could not be played. */
export async function playItem(clip, { rate = 1, signal } = {}) {
  if (!studio.have.has(clip.key) && !(await fetchNow(clip, signal))) return false;
  return player.clip(clip.key, { rate: rate * settings.rate, signal });
}

async function fetchNow(clip, signal) {
  const comesWithTheApp = real.has(clip.key);
  const held = !comesWithTheApp && studio.over();
  if (held) {
    toast(`נגמרה מכסת ההקלטות להיום. ממשיך ${when(held)}.`);
    return false;
  }
  if (!navigator.onLine) {
    toast(trouble('net'));
    return false;
  }
  toast(comesWithTheApp ? 'טוען…' : 'מקליט…', 15000);
  studio.want([clip], { front: true });
  await until(() => studio.have.has(clip.key) || studio.stuck(clip.key), 25000, signal);
  hideToast();
  if (studio.have.has(clip.key)) return true;
  toast(whyLate(studio.stuck(clip.key)));
  return false;
}
/** why: what the studio says about a recording that does not arrive. */
function whyLate(why) {
  if (why === 'quota') return 'נגמרה מכסת ההקלטות להיום.';
  return why ? trouble(why) : 'ההקלטה מתעכבת. נסה שוב עוד רגע.';
}
