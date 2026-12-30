// What is recorded ahead, and in which order.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY, data, rising } from './setup.mjs';
import { WORD } from '../../docs/js/course/arabic.js';
import { dayClips, itemClips, longClips, partClips, talkClips, wordClip } from '../../docs/js/course/clips.js';
import { byId, days, short, talks } from '../../docs/js/course/content.js';
import { loadCourse } from '../../docs/js/course/load.js';
import { today } from '../../docs/js/course/srs.js';
import { progress, settings } from '../../docs/js/phone/store.js';
import { bankClips } from '../../docs/js/recordings/need-words.js';
import { everything, prepare } from '../../docs/js/recordings/need.js';
import { studio } from '../../docs/js/recordings/studio.js';
import { bank } from '../../docs/js/words/bank.js';
import { card } from '../../docs/js/words/own.js';
import { grade } from '../../docs/js/words/schedule.js';
import { example } from '../../docs/js/words/uses.js';

await loadCourse();
settings.ready = true;
const t = today();
const key = (x) => itemClips(x)[0].key;
const wordsOf = (list) => list.flatMap((x) => x.ar.match(WORD).map((w) => wordClip(w, x).key));
const passages = talks.flatMap((x) => x.p);
const sentences = days.flatMap((d) => d.s);

// Two days are behind him, and he has begun with some words, one of which comes back only in two weeks
for (const d of days.slice(0, 2)) {
  progress.days[d.id] = { start: t - 1 };
  for (const x of [...short(d), ...d.drill]) {
    progress.items[x.id] = { b: 3, due: t + 9, n: 1, ok: 1, h: [2], last: Date.now() - DAY, from: t - 1 };
  }
}
progress.span = 4;
const withExample = [...bank.values()].filter((w) => w.ex && example(w)?.kind === 'x');
const [later, never] = [withExample[3], withExample.at(-1)];
for (const w of [...withExample.slice(0, 3), later]) grade(w.id, 3, t - 1);
progress.words[later.id].due = t + 14;

// The keys of what is asked for: soon, and at some time
function asked() {
  const { plan } = studio;
  let lists = null;
  studio.plan = (...l) => (lists = l.map((list) => list.map((c) => c.key)));
  prepare();
  studio.plan = plan;
  return lists;
}
const [soon, far] = asked();
const all = new Set([...soon, ...far]);

test('nothing is recorded before the app is set up', () => {
  settings.ready = false;
  assert.equal(asked(), null);
  settings.ready = true;
});

test('first the lessons of today and tomorrow, with everything that he hears next to them', () => {
  const long = [...days[0].s, ...days[1].s].filter((x) => x.len === 4);
  assert.ok(long.length >= 8);
  const passage = partClips(days[2].part).filter((c) => c.lang === 'ar');
  const lessons = [...dayClips(days[2]), ...dayClips(days[3]), ...long.slice(0, 8).flatMap(longClips)];
  for (const c of [...lessons, ...passage, ...bankClips()]) assert.ok(soon.includes(c.key), c.key);
  assert.ok(soon.indexOf(key(long[0])) > soon.indexOf(key(short(days[2]).at(-1))));
  // what is longer than he has come to, and the interviews, can wait
  for (const x of sentences.filter((x) => x.len === 5)) assert.ok(!soon.includes(key(x)), x.id);
  for (const c of passages.flatMap(talkClips)) assert.ok(all.has(c.key) && !soon.includes(c.key), c.key);
});

test('whatever can be heard is recorded in the end', () => {
  const missing = (keys) => keys.filter((k) => !all.has(k));
  const items = [...byId.values()].filter((x) => x.ar);
  const words = [...bank.values()];
  const added = data('roots').s.flatMap((s) => s.add ?? []);
  assert.deepEqual(missing([...items, ...words, ...words.map(example).filter(Boolean)].map(key)), []);
  assert.deepEqual(
    missing(wordsOf([...sentences, ...days.flatMap((d) => d.part.s), ...passages.flatMap((p) => p.s)])),
    [],
  );
  assert.deepEqual(missing(added.map(([ar, he]) => key({ ...card(ar, he), kind: 'v' }))), []);
  assert.equal(new Set(everything().map((c) => c.key)).size, all.size);
});

test('what can wait stands in the order in which he will need it', () => {
  const place = (keys) => Math.min(...keys.filter((k) => !soon.includes(k)).map((k) => far.indexOf(k)));
  const day = (n) => place(dayClips(days[n]).map((c) => c.key));
  const order = [place([key(example(later))]), day(4), day(6), day(9)];
  assert.deepEqual(order, rising(order));
  const ofLength = (test) => place(sentences.filter((x) => test(x.len)).map(key));
  assert.ok(ofLength((n) => n === 5) < ofLength((n) => n > 7));
  assert.ok(place(wordsOf(days[2].s)) < day(6));
  assert.ok(place([key(example(never))]) > day(6));
});
