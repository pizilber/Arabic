// What the unit tests share: a pretend phone for the modules of the app, and the files that they compare with.
import { readFileSync } from 'node:fs';
import { installFiles, installStorage } from '../sim/phone.mjs';

installStorage();
installFiles();

const read = (path) => readFileSync(new URL(path, import.meta.url));
/** A file of the site as an ArrayBuffer. */
export function bytes(path) {
  const b = read(`../../docs/${path}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
/** A file from docs/data. */
export const data = (name) => JSON.parse(read(`../../docs/data/${name}.json`));
/** Numbers from tests/fixtures that the code has to come to. */
export const fixture = (name) => JSON.parse(read(`../fixtures/${name}.json`));
/** One real spoken sentence, 16000 samples a second. */
export function speech() {
  const b = read('../fixtures/speech.raw');
  const samples = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return Float32Array.from(samples, (s) => s / 32768);
}

export const DAY = 864e5;
/** Nine in the evening of a day in December, for this test only. Returns later(ms), which lets time pass. */
export function pretendTime(test) {
  const real = Date.now;
  let now = new Date(2026, 11, 23, 21, 0).getTime();
  Date.now = () => now;
  test.after(() => (Date.now = real));
  return { later: (ms) => (now += ms) };
}
/** Sorted from the smallest, without touching the list. */
export const rising = (list) => [...list].sort((a, b) => a - b);
