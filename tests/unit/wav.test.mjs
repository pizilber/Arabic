// Sound files, and cutting a recording of several texts into single ones.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import './setup.mjs';
import { decodeAudio, encodeWav, fromBase64, splitRecording, toBase64 } from '../../docs/js/recordings/wav.js';

test('WAV survives a round trip', () => {
  const x = Float32Array.from({ length: 5000 }, (_, i) => Math.sin(i / 9) * 0.4);
  const { sr, pcm } = decodeAudio(new Uint8Array(encodeWav(x, 24000)));
  assert.equal(sr, 24000);
  assert.equal(pcm.length, 5000);
  assert.ok(pcm.every((v, i) => Math.abs(v - x[i]) < 1e-3));
  assert.deepEqual([...fromBase64(toBase64(new Uint8Array([1, 2, 250]).buffer))], [1, 2, 250]);
});

test('a batch is cut at its long pauses and refused when unclear', () => {
  const RATE = 24000;
  const letters = [30, 22, 40];
  const tone = (n) =>
    Array.from({ length: n * 1500 }, (_, i) => Math.sin(i * 0.05) * 0.3 * (0.6 + 0.4 * Math.sin(i / 900)));
  const pause = (seconds) => new Array(Math.ceil(seconds * RATE)).fill(0.0002);
  const batch = (...pauses) => Float32Array.from(letters.flatMap((n, i) => [...tone(n), ...pause(pauses[i] ?? 0.3)]));
  assert.equal(splitRecording(batch(1.2, 1.1), RATE, letters).length, 3);
  assert.equal(splitRecording(batch(1.2, 0.2), RATE, letters), null);
  assert.equal(splitRecording(new Float32Array(RATE), RATE, [10]), null);
});
