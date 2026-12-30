// How the app hears that he speaks, and which of his words it was.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { random } from '../sim/random.mjs';
import { bytes, fixture, speech } from './setup.mjs';
import { Cutter, FRAME } from '../../docs/js/voice/cutter.js';
import { compareTakes, shape, shapeOf, take, useNet } from '../../docs/js/voice/ear.js';
import { Spotter, apart, forNet } from '../../docs/js/voice/spotter.js';
import { Vad } from '../../docs/js/voice/vad.js';
import { FFT, HOP, SEES, STEP, VoiceNet, picture } from '../../docs/js/voice/voicenet.js';

const RATE = 16000;
const VAD = 'vendor/vad/silero16k.bin';
const WEIGHTS = 'vendor/ear/voice.f16';
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`);

test('speech detection matches the original model', () => {
  const vad = new Vad(bytes(VAD));
  const x = speech();
  fixture('vad').forEach((p, i) => near(vad.prob(x.slice(i * 512, i * 512 + 512)), p, 1e-4, `frame ${i}`));
});

// The reference comes from the code that the weights were trained with
test('the voice network gives the numbers it was trained to give, also for endless sound', async () => {
  const { from, rows } = fixture('ear');
  const slow = new VoiceNet(bytes(WEIGHTS));
  const quick = await new VoiceNet(bytes(WEIGHTS)).quicken();
  assert.ok(quick.core && !slow.core);
  const n = SEES + STEP * (rows.length - 1);
  const pic = forNet(picture(speech().subarray(from, from + (n - 1) * HOP + FFT)));
  for (const net of [slow, quick]) {
    const whole = net.run(pic, n);
    assert.equal(whole.length, rows.length);
    const state = {};
    const bits = [];
    for (let i = 0, k = 0; i < n; i += k) {
      k = Math.min(n - i, STEP * (1 + (i % 3)));
      bits.push(...net.next(state, pic.subarray(i * 32, (i + k) * 32), k));
    }
    assert.deepEqual(bits, whole);
    whole.forEach((row, i) => net.unit(row).forEach((v, j) => near(v, rows[i][j], 0.004, `row ${i}`)));
  }
});

// ---------- his words ----------
// Words out of the sentence stand for his. Where each of them is, in seconds
const PART = { one: [0.76, 1.15], two: [1.26, 1.72], three: [1.72, 2.4], short: [0.48, 0.74] };
const vad = new Vad(bytes(VAD));
const net = await new VoiceNet(bytes(WEIGHTS)).quicken();
useNet(net);
const sentence = speech();
const rnd = random(7);

// speed: said a little faster, and therefore also higher
function say(id, speed = 1, loud = 1) {
  const [a, b] = PART[id].map((t) => t * RATE);
  const n = Math.floor((b - a) / speed);
  return Float32Array.from({ length: n }, (_, i) => {
    const t = a + i * speed;
    const k = Math.floor(t);
    const value = sentence[k] + (t - k) * (sentence[k + 1] - sentence[k]);
    return loud * value * Math.min(1, i / 160, (n - i) / 160);
  });
}
// The words one after the other in a quiet room, as the frames that the microphone gives
function room(words, gap = 1.1) {
  const silence = (seconds) => new Array(Math.ceil(seconds * RATE)).fill(0);
  const sound = [...words.flatMap((w) => [...silence(gap), ...w]), ...silence(1)];
  const x = Float32Array.from(sound, (v) => v + (rnd() - 0.5) * 4e-4);
  return Array.from({ length: Math.floor(x.length / FRAME) }, (_, i) => x.subarray(i * FRAME, (i + 1) * FRAME));
}
function cutOut(id, speed) {
  vad.reset();
  const cutter = new Cutter(vad);
  return room([say(id, speed)])
    .map((f) => cutter.push(f))
    .filter((w) => w?.sure);
}

const SPEEDS = [0.94, 1, 1.07];
const cuts = Object.keys(PART).flatMap((id) => SPEEDS.map((speed) => ({ id, speed, found: cutOut(id, speed) })));
const takes = {}; // id: his recordings of the word
for (const { id, found } of cuts) (takes[id] ??= []).push(take(found[0]));
const rowsOf = (id) => takes[id].map((t) => t.rows);
const all = Object.fromEntries(Object.keys(takes).map((id) => [id, rowsOf(id)]));

// What is heard in these frames. deaf(frame number): the app itself can be heard. as: what a word means at this moment
function hear(words, frames, { deaf = () => false, as = null, others = null } = {}) {
  vad.reset();
  const spotter = new Spotter(net, vad, words, 1);
  if (others) spotter.others = others.map((rows) => ({ rows, cost: [] }));
  return frames
    .map((f, i) => spotter.push(f, deaf(i), as))
    .filter(Boolean)
    .map((r) => (r.id ?? `(${r.near})`) + (r.by ? ` by ${r.by}` : ''));
}
// Rows that lie near to the word "two", or a little further from it
const beside = (by) =>
  rowsOf('two').map((rows) =>
    rows.map((row) => net.unit(Float32Array.from(row, (v, i) => v + net.mean[i] + (rnd() - 0.5) * by))),
  );
const NEAR = beside(0.3);
const FURTHER = beside(0.75);
// The word "two" in a recording of the app
function saidByTheApp() {
  const sr = 24000;
  const [a, b] = PART.two.map((t) => t * RATE);
  const pcm = Float32Array.from({ length: ((b - a) / RATE + 0.6) * sr }, (_, i) => {
    const t = a + (i / sr - 0.3) * RATE;
    return t < a || t > b ? 0 : sentence[Math.floor(t)] * 0.6;
  });
  return shapeOf({ sr, pcm });
}

test('a word is cut out of the silence once, and whole', () => {
  for (const { id, speed, found } of cuts) {
    assert.equal(found.length, 1, id);
    const ms = (found[0].b - found[0].a) / 16;
    const real = ((PART[id][1] - PART[id][0]) * 1000) / speed;
    assert.ok(ms > real * 0.6 && ms < real + 220, `${id}: ${ms} of ${real}`);
  }
});

test('what is kept of a recording is enough for another version of the network', () => {
  for (const { x, a, b, rows } of Object.values(takes).flat()) {
    const again = shape(
      Float32Array.from(x, (v) => v / 32767),
      a,
      b,
    );
    again.forEach((row, i) => assert.ok(apart(row, rows[i]) < 0.01));
    assert.ok(x.length < 30000);
  }
});

test('a recording is nearest to the others of the same word', () => {
  for (const [id, list] of Object.entries(takes)) {
    for (const one of list) {
      const others = { ...takes, [id]: list.filter((t) => t !== one) };
      assert.equal(compareTakes(one.rows, others)[0].id, id);
    }
  }
});

test('his words are found in endless sound, each of them once', () => {
  const order = 'two one three short one one short two three short short one short'.split(' ');
  const line = order.map((id, i) => say(id, 0.95 + (i % 7) * 0.02, [1, 0.5, 1.6, 1, 0.7, 1.3, 1][i % 7]));
  assert.deepEqual(hear(all, room(line)), order);
  // what the app says itself is not his
  assert.deepEqual(hear(all, room(line), { deaf: () => true }), []);
  // he answers at once, when the app has just stopped speaking
  for (const id of ['two', 'one', 'three']) {
    const deaf = (i) => i * FRAME < 0.4 * RATE;
    assert.deepEqual(hear(all, room([say(id)], 0.45), { deaf }), [id]);
  }
});

test('nothing is found in silence, or in the middle of a sentence', () => {
  assert.deepEqual(hear(all, room([])), []);
  assert.deepEqual(hear(all, room([sentence])), []);
  assert.equal(shapeOf({ sr: RATE, pcm: sentence }), null); // nor is a whole sentence of the app ever one of his words
});

test('what the app has just said is no command when he repeats it', () => {
  const said = saidByTheApp();
  const heard = (others) => hear({ near: NEAR }, room([say('two', 1.02)]), { others }).length;
  assert.equal(heard([]), 1);
  assert.equal(heard([said]), 0);
  assert.equal(heard([rowsOf('three')[0]]), 1);
  // but a word of his own stays one, also when the app says it
  const spotter = new Spotter(net, vad, { one: rowsOf('one') }, 1);
  spotter.against([rowsOf('one')[1]]);
  assert.equal(spotter.others.length, 0);
  spotter.against([said]);
  assert.equal(spotter.others.length, 1);
});

test('a word that he can hardly mean now is the other one, if it sounds like both', () => {
  const heard = (okay, as) =>
    hear({ okay, wrong: NEAR, again: rowsOf('short') }, room([say('two', 1.02), say('short')]), { as });
  const as = { wrong: 'okay' };
  assert.deepEqual(heard(FURTHER, null), ['wrong', 'again']);
  assert.deepEqual(heard(FURTHER, as), ['okay by wrong', 'again']);
  assert.deepEqual(heard(rowsOf('three'), as), ['wrong', 'again']);
});
