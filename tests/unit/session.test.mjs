// A lesson from its first sound to its last, in virtual time: what he says, what he hears, and what is kept.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ANSWER } from '../sim/google.mjs';
import { recording } from '../sim/phone.mjs';
import { deafNet, pretendMic, recordedWords } from '../sim/voice.mjs';
import { clock, google, heard, shelves } from './session-setup.mjs';
import { arKey, heKey } from '../../docs/js/course/clips.js';
import { days, short } from '../../docs/js/course/content.js';
import { loadCourse } from '../../docs/js/course/load.js';
import { plan, turn } from '../../docs/js/lesson/plan.js';
import { Session } from '../../docs/js/lesson/session.js';
import { progress, settings } from '../../docs/js/phone/store.js';
import { everything } from '../../docs/js/recordings/need.js';
import { studio } from '../../docs/js/recordings/studio.js';
import { loadTakes, useNet } from '../../docs/js/voice/ear.js';
import { mic } from '../../docs/js/voice/mic.js';

Object.assign(settings, { key: 'k', voice: { id: 'v', name: 'Kira' }, knowsWords: true });
await loadCourse();
useNet(deafNet);
shelves.kv.set('ear', recordedWords());
await loadTakes();
pretendMic(mic, { say() {}, denied: () => false, question: () => ({ ms: 2000, spoke: true }) });
for (const { key } of everything()) {
  shelves.clips.set(key, recording(key, 1));
  studio.have.add(key);
}

const nothingYet = structuredClone(progress);
beforeEach(() => {
  Object.assign(progress, structuredClone(nothingYet));
  heard.length = 0;
});
const [day] = days;
const [one, two, three] = short(day);
const lessonOf = (...items) => new Session({ day: null, steps: [{ type: 'new', items }], minutes: 1 });

// ---------- the learner ----------
const until = (session, test) => clock.until(() => test(session.view), 60000, JSON.stringify(session.view.phase));
/** Waits until this piece is there and waits for his answer. */
const waits = (session, item) => until(session, (v) => v.phase === 'wait' && (!item || v.item === item));
const marks = (session) => until(session, (v) => v.phase === 'mark');
/** One of his words. It has to mean something at this moment. */
async function say(session, word) {
  assert.ok(session.live.includes(word), `"${word}" means nothing now`);
  await clock.pass(400); // nobody answers in no time
  session.ears.heard(word);
  await clock.pass(1);
}
// Hears a piece, asks for its answer, and marks it
async function answer(session, item, mark) {
  await waits(session, item);
  await say(session, 'okay');
  await marks(session);
  await say(session, mark);
}
/** What he hears from now until he is waited for, without the short tones. */
async function hears(then) {
  heard.length = 0;
  await then;
  return heard.filter((h) => /^(ar|he):/.test(h));
}

test('the first lesson: every piece once, and in the end once more what was not clear', async () => {
  const session = new Session(plan());
  const pieces = [];
  session.addEventListener('view', () => {
    const { item, type } = session.view;
    if (item && pieces.at(-1)?.item !== item) pieces.push({ item, type });
  });
  const over = session.start();
  const [missed, almost] = [day.drill[1], short(day)[4]];
  const expected = [...day.drill, ...short(day), missed, almost];
  for (const [i, item] of expected.entries()) {
    const first = i < expected.length - 2;
    await answer(session, item, first && item === missed ? 'wrong' : first && item === almost ? 'almost' : 'right');
  }
  await clock.pass(60000);
  await over;
  assert.deepEqual(
    pieces.map((p) => p.item),
    expected,
  );
  assert.deepEqual(new Set(pieces.map((p) => p.type)), new Set(['drill', 'new', 'retry']));
  assert.ok(session.finished);
  for (const x of [...day.drill, ...short(day)]) {
    assert.deepEqual(progress.items[x.id].h, x === missed ? [0, 2] : x === almost ? [1, 2] : [2], x.id);
  }
  const { n, ok, of } = progress.log.at(-1);
  assert.deepEqual({ n, ok, of }, { n: 17, ok: 15, of: 17 });
  assert.equal(mic.open, false);
});

test('the piece, "again" as before and then slowly, the answer, and "again" with both', async () => {
  const session = lessonOf(one, two);
  session.start();
  await waits(session, one);
  const again = async (then) => hears(say(session, 'again').then(() => then(session)));
  assert.deepEqual(await again(waits), [arKey(one)]);
  assert.deepEqual(await again(waits), [`${arKey(one)} ×0.75`]);
  assert.deepEqual(await hears(say(session, 'okay').then(() => marks(session))), [heKey(one.he)]);
  assert.deepEqual(await again(marks), [arKey(one), heKey(one.he)]);
  await say(session, 'right');
  await waits(session, two);
  assert.deepEqual(progress.items[one.id].h, [1.5]); // not quite the same as at first hearing
  session.do('quit');
});

test('what is marked stays marked, and only the button leads back', async () => {
  const session = lessonOf(one, two, three);
  session.start();
  await answer(session, one, 'wrong');
  await waits(session, two);
  assert.ok(!session.live.includes('right'));
  assert.deepEqual(session.as, { right: 'okay', almost: 'okay', wrong: 'okay' });
  assert.deepEqual(progress.items[one.id].h, [0]);
  session.do('right'); // a finger that is late
  await clock.pass(500);
  assert.equal(session.view.item, two);
  assert.equal(session.view.phase, 'wait');
  session.do('back');
  await waits(session, one);
  assert.equal(progress.items[one.id], undefined);
  await answer(session, one, 'right');
  await waits(session, two);
  assert.deepEqual(progress.items[one.id].h, [2]);
  session.do('quit');
});

test('after "stop" only "go" counts, and the piece is heard from its beginning', async () => {
  const session = lessonOf(one, two);
  session.start();
  await waits(session, one);
  await say(session, 'stop');
  assert.ok(session.view.paused);
  assert.deepEqual(session.live, ['go']);
  session.do('okay');
  await clock.pass(30000);
  assert.ok(session.view.paused && session.view.stage === 'ask');
  assert.deepEqual(await hears(say(session, 'go').then(() => waits(session, one))), [arKey(one)]);
  await answer(session, one, 'right');
  await waits(session, two);
  assert.deepEqual(progress.items[one.id].h, [2]); // it does not count as "again"
  session.do('quit');
});

test('a question of his is answered, and then the piece waits as before', async () => {
  const session = lessonOf(one, two);
  session.start();
  await waits(session, one);
  google.log.length = 0;
  session.do('ask');
  await until(session, (v) => v.reply);
  assert.deepEqual(session.view.reply.parts, ANSWER.parts);
  await waits(session, one);
  assert.ok(google.log.length >= 3); // two listeners, and the one that answers
  assert.equal(progress.asks.length, 1);
  await answer(session, one, 'right');
  assert.equal(session.alive, true);
  session.do('quit');
});

test('when nobody is there any more the lesson ends, and what he did is kept', async () => {
  const session = lessonOf(one, two);
  const over = session.start();
  await answer(session, one, 'right');
  await waits(session, two);
  await clock.pass(16 * 60000);
  await over;
  assert.ok(!session.finished);
  assert.deepEqual(Object.keys(progress.items), [one.id]);
});

test('from Hebrew to Arabic he hears the question in Hebrew, and what he can say is kept apart', async () => {
  const [first, second] = [turn(one), turn(two)];
  const session = lessonOf(first, second);
  const over = session.start();
  assert.deepEqual(await hears(waits(session, first)), [heKey(one.he)]);
  assert.deepEqual(await hears(say(session, 'again').then(() => waits(session, first))), [heKey(one.he)]);
  assert.deepEqual(await hears(say(session, 'okay').then(() => marks(session))), [arKey(one)]);
  assert.deepEqual(await hears(say(session, 'again').then(() => marks(session))), [arKey(one)]);
  const [form] = one.f;
  assert.deepEqual(
    await hears(say(session, 'again').then(() => marks(session))),
    [`${arKey(one)} ×0.75`, heKey(one.he), arKey(form), heKey(form.he), arKey(one)],
    'slowly, and with its parts',
  );
  await say(session, 'right');
  await waits(session, second);
  assert.deepEqual(progress.sayItems[one.id].h, [2]); // the question once more gave nothing away
  session.do('back');
  await waits(session, first);
  assert.deepEqual(progress.sayItems, {});
  await answer(session, first, 'right');
  await answer(session, second, 'wrong');
  await answer(session, second, 'right'); // in the last round
  await clock.pass(60000);
  await over;
  assert.ok(session.finished);
  assert.deepEqual([progress.sayItems[one.id].h, progress.sayItems[two.id].h], [[2], [0, 2]]);
  assert.deepEqual(progress.items, {});
});

test('when the lesson runs on by itself he has a moment to say it, and hears it twice', async () => {
  settings.mode = 'quiet';
  const session = lessonOf(turn(one), two);
  const over = session.start();
  heard.length = 0;
  await waits(session, two);
  assert.deepEqual(
    heard.filter((h) => /^(ar|he):/.test(h)),
    [heKey(one.he), arKey(one), `${arKey(one)} ×0.75`, arKey(two)],
  );
  assert.equal(progress.sayItems[one.id].n, 0); // heard, and not marked
  settings.mode = 'voice';
  session.do('quit');
  await over;
});
