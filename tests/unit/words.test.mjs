// The word bank: which words there are, when each comes back, and how a word is asked in Hebrew.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { DAY, fixture, pretendTime } from './setup.mjs';
import { WORD } from '../../docs/js/course/arabic.js';
import { arKey, heKey, itemClips } from '../../docs/js/course/clips.js';
import { byId, days } from '../../docs/js/course/content.js';
import { loadCourse } from '../../docs/js/course/load.js';
import { today } from '../../docs/js/course/srs.js';
import { progress, settings } from '../../docs/js/phone/store.js';
import { bankAhead } from '../../docs/js/recordings/need-words.js';
import { studio } from '../../docs/js/recordings/studio.js';
import { bank, idOf, setOwn, wordsIn } from '../../docs/js/words/bank.js';
import { dueWords, forSession, freshSay, freshWords, newLeft, round } from '../../docs/js/words/choose.js';
import { differ, flip, hint, lead, near, senses, ways } from '../../docs/js/words/meanings.js';
import { gaps, next } from '../../docs/js/words/memory.js';
import { readList } from '../../docs/js/words/own.js';
import { grade, know, level, sooner } from '../../docs/js/words/schedule.js';

const HEBREW = /[\u05D0-\u05EA]/;
const ARABIC = /[\u0600-\u06FF]/;
await loadCourse();
const word = (id) => bank.get(id);
const ids = (list) => list.map((w) => w.id);
beforeEach(() => {
  setOwn([]);
  Object.assign(progress, { items: {}, parts: {}, days: {}, words: {}, want: {}, say: {}, wantSay: {} });
});

// The reference comes from ts-fsrs, the published implementation. Each step: days since the last answer, the answer,
// stability, difficulty, days until the next
test('words are scheduled like the published FSRS-6', () => {
  for (const steps of fixture('fsrs')) {
    let w = null;
    for (const [days, answer, stability, difficulty] of steps) {
      w = next(w, answer, days);
      assert.ok(Math.abs(w.s - stability) < 1e-3 * Math.max(1, stability), `${w.s} ${stability}`);
      assert.ok(Math.abs(w.d - difficulty) < 1e-3, `${w.d} ${difficulty}`);
    }
  }
});

test('an easier answer always brings a longer gap', () => {
  const words = [null, { s: 0.2, d: 6 }, { s: 5, d: 5 }, { s: 200, d: 1 }];
  for (const w of words) {
    for (const days of [0, 1, 7, 90]) {
      const [again, hard, good, easy] = gaps(w, days);
      assert.ok(again === 0 && hard >= 1 && hard < good && good < easy, `${hard} ${good} ${easy}`);
    }
  }
});

test('every word has its Hebrew, and can be recorded', () => {
  for (const w of bank.values()) {
    assert.ok(w.ar && w.he, w.id);
    assert.ok(!ARABIC.test(w.he) && !HEBREW.test(w.ar + (w.x ?? '')), w.id);
    const [arabic, hebrew] = itemClips(w);
    assert.equal(arabic.size, 'word');
    assert.ok(arabic.key.startsWith('ar:') && hebrew.key === `he:${w.he}`);
    if (w.l === 1) assert.ok(w.ex && w.exhe, w.id);
  }
});

test('every form in the texts leads to a word that exists', () => {
  for (const x of byId.values()) {
    if (x.kind === 's' || x.kind === 'l') {
      for (const form of x.ar.match(WORD)) assert.ok(idOf(form) === null || bank.has(idOf(form)), form);
    }
  }
  assert.equal(idOf('عالشغل'), 'شغل');
  assert.equal(idOf('لازم'), 'لازم');
  assert.equal(idOf('معنا'), 'مع');
  assert.equal(idOf('رامي'), null);
});

test('new words follow the lessons', () => {
  const order = freshWords();
  const first = wordsIn(days[0].s[0]).map(word);
  for (const w of first.filter((x) => !x.l)) assert.ok(order.indexOf(w) < 8, w.ar);
  // common words that he does not meet in the lessons come after those that he does
  assert.ok(order.findIndex((w) => w.l === 1) > 20);
  assert.ok(order.findIndex((w) => w.l === 2) > order.findLastIndex((w) => w.l === 1));
  // a later day is not given away
  const now = new Set([...days[0].s, ...days[0].part.s].flatMap(wordsIn));
  const later = days[6].s.flatMap(wordsIn).filter((id) => !now.has(id) && !word(id).l);
  assert.ok(later.length && later.every((id) => !order.includes(word(id))));
});

test('so many new words a day, and one that he already knew does not count', (t) => {
  const { later } = pretendTime(t);
  const day = today();
  const [learned, known, hard] = freshWords();
  assert.equal(newLeft(), settings.newWords);
  grade(learned.id, 3);
  grade(known.id, 4);
  assert.equal(newLeft(), settings.newWords - 1);
  assert.equal(level(learned.id), 1);
  assert.equal(level(known.id), 2);
  assert.equal(progress.words[known.id].due, day + 8);
  // very hard: again today, and after a right answer tomorrow
  grade(hard.id, 1);
  assert.deepEqual(ids(dueWords()), [hard.id]);
  grade(hard.id, 3);
  assert.ok(progress.words[hard.id].due > day);
  assert.equal(dueWords().length, 0);
  later(DAY);
  assert.equal(newLeft(), settings.newWords);
  assert.equal(round().filter((w) => !progress.words[w.id]).length, settings.newWords);
});

test('a word that he asked for comes first, whether he has studied it or not', () => {
  const [old] = wordsIn(byId.get('w1.d1.s4')).filter((id) => !word(id).l);
  const other = freshWords(40).at(-1);
  know(old, 20);
  assert.equal(dueWords().length, 0);
  sooner(old);
  assert.deepEqual(ids(dueWords()), [old]);
  sooner(other.id);
  assert.equal(freshWords()[0], other);
  grade(other.id, 2);
  assert.ok(!progress.want[other.id]);
});

// ---------- his own words, and the way from Hebrew ----------
const OWN = { إيش: 'מה?', اسم: 'שם', هناك: 'שם', حط: 'שם' };
const addOwnWords = () => setOwn(Object.entries(OWN).map(([ar, he]) => ({ id: `m:${ar}`, ar, he })));

test('two words for one meaning are one card, and either is enough', () => {
  addOwnWords();
  assert.deepEqual(ids(ways(word('m:إيش'))), ['شو', 'm:إيش']);
  assert.match(differ(word('شو')), /إيش/);
  assert.equal(hint(word('شو')), '');
  // the common one leads, unless he only knows the other
  know('m:إيش', 20);
  assert.equal(lead(word('شو')).id, 'm:إيش');
  know('شو', 20);
  assert.equal(lead(word('m:إيش')).id, 'شو');
});

test('one Hebrew word with three meanings is three cards, and each question says which one', () => {
  addOwnWords();
  assert.ok(word('إسم').mine && !word('m:اسم')); // his own spelling of a word that is already there
  for (const w of ['إسم', 'm:هناك', 'm:حط'].map(word)) {
    assert.deepEqual(ways(w), [w]);
    assert.ok(hint(w));
    assert.equal(flip(w).ask, `שם, ${hint(w)}`);
    assert.deepEqual(near(w), []);
  }
});

test('he is asked to say only what he understands well', () => {
  addOwnWords();
  know('m:إيش', 20);
  know('شو', 20);
  assert.deepEqual(ids(freshSay()), ['شو']);
  know('m:هناك', 20);
  grade('إسم', 3);
  assert.deepEqual(ids(freshSay()).sort(), ['m:هناك', 'شو'].sort());
});

test('each direction has a schedule of its own, and a word never comes in both on one day', (t) => {
  const { later } = pretendTime(t);
  const day = today();
  addOwnWords();
  know('m:إيش', 20);
  know('شو', 20);
  grade('إسم', 3);
  const before = structuredClone(progress.words);
  grade('شو', 3, day, true);
  assert.deepEqual(progress.words, before);
  assert.equal(level('شو', true), 1);
  assert.equal(level('شو'), 2);
  assert.equal(newLeft(day, true), settings.newSay - 1);
  assert.equal(newLeft(day), settings.newWords - 1);
  // not through the other word either
  sooner('m:إيش');
  sooner('شو');
  assert.deepEqual(dueWords(), []);
  progress.say['شو'].at--;
  assert.equal(dueWords().length, 2);
  grade('m:إيش', 3);
  sooner('شو', day, true);
  assert.deepEqual(dueWords(day, true), []);
  later(DAY);
  assert.deepEqual(ids(dueWords(day + 1, true)), ['شو']);
});

test('a round has both directions, and a meaning only once', () => {
  addOwnWords();
  for (const id of ['شو', 'm:هناك', 'm:حط']) know(id, 20);
  const cards = round();
  const inHebrew = cards.filter((x) => x.kind === 'o');
  assert.ok(inHebrew.length && inHebrew.length < cards.length);
  assert.ok(cards.slice(0, 6).some((x) => x.kind === 'o'));
  assert.equal(new Set(cards.map((x) => lead(x.w ?? x).id)).size, cards.length);
});

test('a third of the words in a lesson are asked in Hebrew, and understanding gets the places that are left', (t) => {
  t.after(() => studio.have.clear());
  const words = [...bank.values()].filter((w) => !w.lit && !w.one).slice(0, 40);
  for (const w of words) know(w.id, 0);
  for (const w of words) studio.have.add(arKey(w));
  assert.equal(forSession(8).filter((x) => x.say).length, 0); // no question is recorded yet
  assert.equal(forSession(8).length, 8);
  for (const w of words) studio.have.add(heKey(flip(w).ask));
  // what comes by ear today is not asked in Hebrew, so a few have to be free. Some of those he has said before
  for (const w of words.slice(0, 10)) know(w.id, 20);
  for (const w of words.slice(0, 7)) know(w.id, 0, today(), true);
  for (const [n, say] of [
    [1, 0],
    [3, 1],
    [8, 3],
    [14, 5],
  ]) {
    const list = forSession(n);
    assert.deepEqual([list.length, list.filter((x) => x.say).length], [n, say]);
    assert.equal(new Set(list.map((x) => lead(x.w ?? x).id)).size, n);
  }
});

test('particles that no one would say on their own, and literary words, are asked from Arabic only', () => {
  const odd = [...bank.values()].filter((w) => w.one || w.lit);
  assert.ok(odd.some((w) => w.one) && odd.some((w) => w.lit));
  for (const w of odd) know(w.id, 20);
  assert.ok(freshSay(5000).every((w) => !w.one && !w.lit));
});

test('every question can be spoken, and is recorded with its explanation', () => {
  addOwnWords();
  const keys = new Set(bankAhead().map(([, c]) => c.key));
  for (const w of bank.values()) {
    const { ask } = flip(w);
    assert.ok(!ARABIC.test(ask) && senses(w.he).length, w.id);
    assert.ok(keys.has(`he:${ask}`) && keys.has(arKey(w)), ask);
  }
});

test('a list of words is read from different files', () => {
  const read = (text) => readList(text).map((w) => [w.ar, w.he, ...(w.x ? [w.x] : [])].join(' = '));
  assert.deepEqual(read('שולחן\tطاولة\nكلب\tכלב'), ['طاولة = שולחן', 'كلب = כלב']);
  assert.deepEqual(read('#separator:tab\n<b>كتاب</b> [sound:x.mp3]\tספר&nbsp;\ttag'), ['كتاب = ספר']);
  assert.deepEqual(read('صاحب – صحاب = חבר\r\nيا ريت; הלוואי'), ['صاحب = חבר = صحاب', 'يا ريت = הלוואי']);
  assert.deepEqual(read('hello\n\nשלום'), []);
  assert.throws(() => readList('{"a":1}'));
  // a word that is already in the bank keeps its own card
  assert.equal(readList('بيت = בית')[0].id, 'بيت');
  assert.equal(readList('طاولة = שולחן')[0].id, 'm:طاولة');
});
