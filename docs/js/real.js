// Recordings of real Palestinian speakers that come with the app. Where one exists it is used instead of Google's voice.
import { settings, note } from './store.js';

export const real = new Map(); // recording key: { f: file, he: who is speaking, by: name to credit }
export const people = {};

export async function loadReal() {
  try {
    const j = await (await fetch('data/voices.json')).json();
    Object.assign(people, j.people);
    for (const [key, c] of Object.entries(j.clips)) if (!settings.skipReal.includes(key)) real.set(key, { f: c.f, ...j.people[c.p] });
  } catch (e) { note('voices', e.message); } // the course still works, in one voice
}
