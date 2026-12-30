// The texts of the course (docs/data), and the recordings that they need.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { data, rising } from './setup.mjs';
import { WORD, bare } from '../../docs/js/course/arabic.js';
import { arKey, dayClips, itemClips, longClips, partClips, talkClips, wordClip } from '../../docs/js/course/clips.js';
import { SHORT, days, meaning, short, talks } from '../../docs/js/course/content.js';
import { loadCourse } from '../../docs/js/course/load.js';
import { real } from '../../docs/js/course/real.js';
import { due } from '../../docs/js/course/srs.js';
import { bank } from '../../docs/js/words/bank.js';
import { card } from '../../docs/js/words/own.js';

const HEBREW = /[\u05D0-\u05EA]/;
const ARABIC = /[\u0600-\u06FF]/;
await loadCourse();

test('a day begins with short sentences, and its lesson holds nothing else', () => {
  for (const d of days) {
    const lengths = d.s.map((x) => x.len);
    assert.deepEqual(lengths, rising(lengths));
    assert.ok(short(d).length === 10 && d.s.length > 14, d.id);
    const long = d.s.filter((x) => x.len > SHORT).map(arKey);
    assert.ok(!dayClips(d).some((c) => long.includes(c.key)));
  }
});

test('every word can be tapped for its meaning', () => {
  const texts = days.flatMap((d) => [...d.s, ...d.part.s]);
  for (const word of texts.flatMap((x) => x.ar.match(WORD))) assert.ok(meaning(word), word);
});

test('every recording the course needs is well formed', () => {
  const all = days.flatMap((d) => [dayClips(d), ...d.s.map(longClips), partClips(d.part)]).flat();
  for (const c of all) {
    assert.ok(c.text && c.key === `${c.lang}:${c.text}`);
    assert.ok(!(c.lang === 'ar' ? HEBREW : ARABIC).test(c.text), c.text);
  }
  // a verb is checked for the person it is about, and is recorded again with all its vowels
  const verbs = all.filter((c) => c.who);
  assert.ok(verbs.length > 40);
  for (const c of verbs) {
    assert.ok(c.size === 'word' && /^(I|you|he|we)$/.test(c.who) && bare(c.full) !== c.full, c.text);
  }
  // in the word bank v only says that a word is a verb, and there is no person to check
  assert.equal(itemClips({ kind: 'v', ar: 'دَرَس', he: 'למד', v: 1 })[0].who, undefined);
});

test('interviews are only for reading, each sentence as it was spoken', () => {
  const { clips } = data('voices');
  assert.ok(Object.keys(clips).every((k) => /^(real|talk|cut):/.test(k)));
  for (const p of talks.flatMap((t) => t.p)) {
    for (const [i, c] of talkClips(p).entries()) {
      assert.ok(c.key.startsWith('real:') && clips[c.key] && arKey(p.s[i]) === c.key, c.key);
    }
    for (const x of p.s) assert.ok(x.kind === 'l' && !due(['s', 'w'], 1e9).includes(x));
  }
});

test('Google says a word of the lessons, and a speaker says it where it is tapped in a passage', () => {
  const word = 'شُغُل';
  real.set('real:شغل', { f: 'x.mp3', he: 'דובר' });
  assert.equal(wordClip(word, { kind: 'l' }).key, 'real:شغل');
  assert.equal(wordClip(word, { kind: 's' }).key, 'ar:شغل');
  assert.equal(arKey({ ar: word }), 'ar:شغل');
  real.clear();
  assert.equal(wordClip(word, { kind: 'l' }).key, 'ar:شغل');
});

test('the stories of the roots tab stand on words of the bank', () => {
  const { s: stories, words, types, at } = data('roots');
  const own = [...bank.values()].filter((w) => w.own).length;
  assert.ok(words <= bank.size - own);
  assert.equal(new Set(stories.map((s) => s.id)).size, stories.length);
  for (const s of stories) {
    const ids = [...s.w, ...s.m];
    for (const id of ids) assert.ok(bank.has(id), `${s.id} ${id}`);
    const marked = [...s.p.join(' ').matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(marked)].sort(), ids.sort(), s.id);
    assert.ok(s.h && s.src.length && types[s.t] && s.at <= at, s.id);
    for (const [ar, he] of s.add ?? []) assert.ok(!bank.has(card(ar, he).id), `${s.id} ${ar}`);
  }
  assert.ok(stories.filter((s) => s.t < 5).length * 2 >= stories.length, 'at least half on the Hebrew side');
});
