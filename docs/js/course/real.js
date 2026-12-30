// Recordings of real Palestinian speakers that come with the app. A speaker is not always clear, so they are heard only
// in the passages for reading, where he sees the words. Whatever he learns is said by Google. Their keys begin with
// real: and Google's with ar:
import { note, settings } from '../phone/store.js';

export const real = new Map(); // recording key: { f: file, he: who is speaking, by: name to credit }
export const people = {};

export async function loadReal() {
  try {
    const j = await (await fetch('data/voices.json')).json();
    Object.assign(people, j.people);
    // The other keys are whole parts of the interviews (talk:) and pieces of single sentences (cut:), from when they
    // were also studied by ear.
    // skipReal: words for which he has chosen Google
    for (const [key, c] of Object.entries(j.clips)) {
      if (!key.startsWith('real:') || settings.skipReal.includes(`ar:${key.slice(5)}`)) continue;
      real.set(key, { f: c.f, ...j.people[c.p] });
    }
  } catch (e) {
    note('voices', e.message); // everything else still works
  }
}
