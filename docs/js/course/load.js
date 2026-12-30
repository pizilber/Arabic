// Loads everything that he studies: the weeks, the interviews, and the word bank.
// A new week or interview gets a line here. The files it needs are added to sw.js by tools/files.mjs.
import { note } from '../phone/store.js';
import { loadBank } from '../words/bank.js';
import { card } from '../words/own.js';
import { loadTalk, loadWeek, talks } from './content.js';

/** Words that only the stories about roots bring (docs/data/roots.json). */
export let relatives = [];

/**
 * The course as it is on this phone. The first week is enough to go on with when the rest is not here yet.
 * whole: all of it is here. joined: a word of his own list became a word of the lessons, which has to be saved.
 */
export async function loadCourse() {
  await loadWeek(1);
  await loadTalk(1).catch((e) => note('talk', e.message));
  const stories = fetch('data/roots.json')
    .then((r) => r.json())
    .catch(() => ({ s: [] }));
  try {
    await loadWeek(2);
    await loadTalk(2);
    const joined = await loadBank();
    const added = (await stories).s.flatMap((s) => s.add ?? []);
    relatives = added.map(([ar, he]) => ({ ...card(ar, he), kind: 'v' }));
    return { whole: talks.length === 2, joined };
  } catch (e) {
    note('course', e.message);
    return { whole: false, joined: false };
  }
}
