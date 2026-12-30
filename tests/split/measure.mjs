// Cuts the recordings that make_cases.py made, and counts how often that went wrong.
import { readFileSync } from 'node:fs';
import { splitRecording } from '../../docs/js/recordings/wav.js';

const folder = new URL('./cases/', import.meta.url);
const read = (name) => readFileSync(new URL(name, folder));
const TENTH = 2400; // samples in a tenth of a second
const count = { ok: 0, wrong: 0, refused: 0, caught: 0, missed: 0 };

function isRight(parts, truth) {
  return parts.every(([a, z], i) => {
    const [from, to] = truth[i];
    const whole = a <= from + TENTH && z >= to - TENTH;
    const alone = a >= (truth[i - 1]?.[1] ?? -Infinity) - 240 && z <= (truth[i + 1]?.[0] ?? Infinity) + 240;
    return whole && alone;
  });
}

for (const { name, letters, truth, good } of JSON.parse(read('cases.json'))) {
  const b = read(`${name}.f32`);
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const parts = splitRecording(x, 24000, letters);
  let result = parts ? 'missed' : 'caught';
  if (good) result = !parts ? 'refused' : isRight(parts, truth) ? 'ok' : 'wrong';
  count[result]++;
  if (!['ok', 'caught'].includes(result)) console.log(result, name);
}
console.log(count);
