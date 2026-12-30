// What a lesson holds, from the first day until he has heard everything.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { DAY, pretendTime, rising } from './setup.mjs';
import { SHORT, days, weeks } from '../../docs/js/course/content.js';
import { SPANS, awake, climb, rung, setSpan, within } from '../../docs/js/course/length.js';
import { loadCourse } from '../../docs/js/course/load.js';
import { currentDay, currentWeek, due, record, state, today } from '../../docs/js/course/srs.js';
import { stats } from '../../docs/js/course/stats.js';
import { GROW, plan, ripe } from '../../docs/js/lesson/plan.js';
import { progress } from '../../docs/js/phone/store.js';

const HOUR = 36e5;
await loadCourse();
const all = days.flatMap((d) => d.s);
const nothingYet = () => ({ items: {}, parts: {}, days: {}, span: 3, since: 0 });
beforeEach(() => Object.assign(progress, nothingYet()));

const itemsOf = (p, type) => p.steps.find((s) => s.type === type)?.items ?? [];
const step = (type) => itemsOf(plan(), type);
const shape = (p) => p.steps.map((s) => `${s.type}:${s.items.length}`).join(' ');
const lengths = (list) => list.map((x) => x.len);
const hear = (list, score) => list.forEach((x, i) => record(x.id, score(i)));

// Goes through a lesson, and returns the new length if he comes to one
function study(p, score = () => 2) {
  for (const { day, items } of p.steps) {
    if (day) progress.days[day.id] ??= { start: today() };
    for (const x of items) {
      if (x.kind === 'p') progress.parts[x.id] = { at: Date.now(), score: 2 };
      else record(x.id, score(x));
    }
  }
  return climb();
}

test('two weeks of study, from short sentences to long ones', (t) => {
  const { later } = pretendTime(t);
  let p = plan();
  assert.equal(shape(p), 'drill:7 new:10');
  assert.deepEqual(lengths(itemsOf(p, 'new')), [2, 2, 2, 2, 2, 3, 3, 3, 3, 3]);
  const [, , missed, twice] = itemsOf(p, 'new');
  assert.equal(
    study(p, (x) => (x === missed ? 0 : x === twice ? 1.5 : 2)),
    0,
  ); // ten sentences do not say enough yet
  // rest until tomorrow, unless he wants more
  p = plan();
  assert.equal(shape(p), '');
  assert.equal(p.waiting.n, 2);
  assert.equal(shape(plan({ early: true })), 'drill:7 new:10');
  later(5 * HOUR);
  assert.equal(plan().day, null); // 2 in the morning is still today
  later(7 * HOUR);
  p = plan();
  assert.equal(p.day.n, 2);
  assert.equal(shape(p), 'review:2 drill:7 new:10');
  assert.deepEqual(rung(), { met: 10, clear: 8, next: 4, up: false });
  assert.equal(study(p), 4);
  assert.equal(plan({ early: true }).day.n, 3);

  // From now on a few longer ones a day, always of days that he has finished before, and one word longer when the last
  // ones are clear
  const spans = [4];
  const heard = new Set();
  for (let n = 3; n <= 10; n++) {
    later(DAY);
    p = plan();
    assert.equal(p.day, days[n - 1]);
    assert.equal(itemsOf(p, 'new').length, 10);
    assert.equal(itemsOf(p, 'story').length, 0);
    assert.ok(itemsOf(p, 'review').length <= 18);
    const more = itemsOf(p, 'grow');
    assert.equal(more.length, GROW);
    assert.deepEqual(lengths(more), rising(lengths(more)));
    for (const x of more) {
      assert.ok(x.len > SHORT && x.len <= progress.span && days.indexOf(x.day) < n - 1 && !heard.has(x), x.id);
    }
    more.forEach((x) => heard.add(x));
    if (n === 3) assert.ok(more.every((x) => x.len === 4));
    const longer = study(p);
    if (longer) {
      assert.ok(lengths(more).includes(spans.at(-1)));
      spans.push(longer);
    }
    assert.ok(plan().steps.every((s) => s.type === 'review'));
  }
  assert.ok(spans.length >= 2);
  assert.deepEqual(spans, SPANS.slice(1, spans.length + 1));
  assert.equal(currentDay(), null);
  assert.equal(currentWeek(), weeks[1]);

  // The lessons are over: more of the longer ones a day, until none is left, and at last the story, one passage a day
  let told = 0;
  for (let i = 0; i < 40; i++) {
    later(DAY);
    p = plan();
    assert.ok(itemsOf(p, 'grow').length <= 2 * GROW);
    const story = itemsOf(p, 'story');
    told += story.length;
    if (story.length) {
      assert.ok(progress.span === SPANS.at(-1) && story.length === 1 && p.steps.at(-1).type === 'story');
    }
    study(p);
  }
  assert.equal(told, 10);
  assert.equal(progress.span, SPANS.at(-1));
  assert.ok(all.filter((x) => x.len > SHORT).every((x) => state(x.id)));
  assert.deepEqual(ripe(), []);
  const { seen, total, firstTime, weak } = stats();
  assert.equal(seen, total);
  assert.equal(firstTime, total - 2);
  assert.equal(weak.length, 0);
});

const three = all.filter((x) => x.len <= SHORT);
const four = all.filter((x) => x.len === 4);
const long = all.find((x) => x.len > 7);
const moment = () => new Promise((ok) => setTimeout(ok, 5));

test('sentences get longer when most of the last ones were clear, also after hearing them again', () => {
  const missed = (i) => i % 10 < 3;
  hear(three.slice(0, 20), (i) => (missed(i) ? 0 : 2));
  assert.equal(climb(), 0);
  assert.equal(progress.span, 3);
  const again = three.slice(0, 20).filter((_, i) => missed(i));
  hear([...again, ...again], () => 2);
  assert.equal(climb(), 4);
  assert.equal(climb(), 0);
});

test('what he heard without answering says nothing', () => {
  hear(three, () => null);
  assert.equal(climb(), 0);
  assert.equal(rung().met, 0);
});

test('a long sentence from before waits, with its record, until its length has come', async () => {
  record(long.id, 0, Date.now() - 3 * DAY);
  assert.ok(!due(['s']).some(within));
  assert.equal(shape(plan()), 'drill:7 new:10');
  assert.equal(stats().weak.length, 0);
  await setSpan(SPANS.at(-1));
  assert.equal(plan().steps[0].items[0], long);
  assert.equal(stats().weak[0], long);
});

// They were heard before version 16, which did not write down the day
test('long sentences from before do not come back all at once: a few a day, as if they were new', () => {
  progress.span = 5;
  for (const x of days.slice(0, 3).flatMap((d) => d.s)) {
    record(x.id, 0, Date.now() - 5 * DAY);
    if (x.len > SHORT) delete progress.items[x.id].from;
  }
  const back = step('grow');
  assert.equal(back.length, GROW);
  assert.ok(back.every((x) => x.len > SHORT && x.len <= 5));
  assert.ok(step('review').length >= 12);
  assert.ok([...step('review'), ...stats().weak].every((x) => x.len <= SHORT));
  hear(back, () => 0);
  assert.deepEqual(ripe(), []);
  const tomorrow = due(['s'], today() + 1).filter(awake);
  for (const x of back) assert.ok(tomorrow.includes(x) && stats().weak.includes(x), x.id);
});

test('his own choice of the length holds. Only what he hears after it can change it', async () => {
  hear([...three, ...four], () => 2);
  progress.span = 4;
  assert.equal(rung().up, true);
  await moment();
  await setSpan(3);
  assert.deepEqual(rung(), { met: 0, clear: 0, next: 4, up: false });
  await moment();
  hear(three.slice(0, 12), () => 2);
  assert.equal(climb(), 4);
});
