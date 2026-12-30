// The texts for the comparison between a real speaker and Google (screens/compare.js).
import { note, progress } from '../phone/store.js';
import { real } from './real.js';

let all = [];
export async function loadCompare() {
  try {
    all = await (await fetch('data/compare.json')).json();
  } catch (e) {
    note('compare', e.message);
  }
}
/** The keys of the two recordings. */
export const speakerKey = (x) => 'real:' + x.t;
export const googleKey = (x) => 'cmp:' + x.t;
/** Those whose speaker is there: [{ t: text, ar, he, g: group, size, look: what to listen for }]. */
export const comparisons = () => all.filter((x) => real.has(speakerKey(x)));
/** How many he has not marked yet. */
export const compareLeft = () => comparisons().filter((x) => progress.voices[x.t] === undefined).length;
