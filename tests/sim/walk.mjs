// Wanders through the whole app in virtual time: a learner with a random past presses whatever is on the screen. What
// can be seen, heard, sent to Google or found in the storage is written down as text.
//   node tests/sim/walk.mjs DOCS SEED STEPS FOLDER
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { openApp } from './app.mjs';
import { installWindow, outline } from './browser.mjs';
import { installClock, settle } from './clock.mjs';
import { makeGoogle, overQuota, refusal } from './google.mjs';
import { installFiles, installSound, installStorage, recording } from './phone.mjs';
import { dice, inOrder, random } from './random.mjs';
import { deafNet, pretendMic, recordedWords } from './voice.mjs';

const [docs, seedText, steps, folder] = process.argv.slice(2);
const seed = Number(seedText);
const DAY = 864e5;
const version = openApp(docs);
const luck = dice(random(seed * 7919 + 13));
const { upTo, pick, rnd, chance } = luck;
Math.random = random(seed * 104729 + 7);
const net = random(seed * 31 + 9);

// ---------- which learner this is ----------
const isNew = seed % 6 === 0; // nothing is set up yet
const diligent = seed % 2 === 0; // presses what leads on. The others press anything
const badLine = seed % 4 === 3; // Google often refuses
const allRecorded = !isNew && seed % 5 !== 4;
const noMic = seed % 10 === 9;
const noClipboard = seed % 8 === 5;

// ---------- the phone ----------
const out = [];
const say = (...x) => out.push(x.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(' '));
process.on('unhandledRejection', (e) => say('REJECTED', String(e?.message ?? e)));
process.on('uncaughtException', (e) => say('THROWN', String(e?.message ?? e)));
const clock = installClock(Date.UTC(2026, 11, 23, 17, 0) + (seed % 5) * DAY + (seed % 7) * 36e5);
const shelves = installStorage();
const window = installWindow(version.root);
window.addEventListener('error', (e) => say('PAGE ERROR', e.message));
installSound((name, rate) => say('  SOUND', name, rate));
if (noClipboard) {
  navigator.clipboard.writeText = async () => {
    throw new Error('no');
  };
}

const REFUSALS = [
  [0.09, () => 'offline'],
  [0.12, () => refusal(503, 'overloaded')],
  [0.13, () => refusal(400, 'API key not valid')],
  [0.14, () => refusal(402, 'no money')],
  [0.15, () => refusal(429, 'Quota exceeded for metric: free_tier_requests, limit: 0')],
  [0.18, () => refusal(400, 'bad field')],
  [0.2, () => refusal(429, 'Quota exceeded', { status: 'RESOURCE_EXHAUSTED', details: [{ retryDelay: '34s' }] })],
];
const google = makeGoogle({
  asked: 'מה זה אומר',
  wait: () => 150 + Math.floor(net() * 1500),
  fail(request) {
    if (!badLine) return null;
    const x = net();
    if (request.texts && x < 0.04) return overQuota(10);
    return REFUSALS.find(([limit]) => x < limit)?.[1]();
  },
  mumble: (request) => request.texts.length > 1 && net() < (badLine ? 0.25 : 0.03),
  doubt: (i, who) => (net() < 0.05 ? (who ? 'you' : 'كلام تاني خالص') : null),
});
// some recordings of speakers are missing
const number = (text) => [...text].reduce((h, c) => h + c.charCodeAt(0), 0);
const lost = (url) => /voices\/.*mp3/.test(url) && number(url) % 29 === seed % 29;
installFiles(google, version.root, lost);

// ---------- what he has done so far ----------
const read = (name) => JSON.parse(readFileSync(new URL(`data/${name}.json`, version.root), 'utf8'));
const T0 = Math.floor(Date.now() / DAY);
const EMPTY = {
  ...{ items: {}, sayItems: {}, days: {}, parts: {}, reads: {}, words: {}, say: {}, want: {}, wantSay: {}, tells: {} },
  ...{ log: [], asks: [], voices: {}, voiceNotes: {}, best: {}, roots: { read: {} }, since: 0 },
};
const LEVELS = [0, 1, 1.5, 2, 2, 2];
const MARKS = [0, 0.5, 1, 1];
function past() {
  const p = { ...structuredClone(EMPTY), span: pick([3, 4, 5, 99]) };
  const days = ['week1', 'week2'].flatMap((name) => {
    const week = read(name);
    return week.days.map((d, i) => ({ ...d, part: week.story.p[i] }));
  });
  const behind = seed % 3 === 0 ? 0 : upTo(11);
  days.slice(0, behind).forEach((d, i) => {
    const day = T0 - behind + i;
    const at = Date.now() - DAY * (behind - i);
    p.days[d.id] = { start: day };
    for (const x of [...d.s, ...d.drill]) {
      if (!chance(0.95)) continue;
      p.items[x.id] = {
        b: upTo(5),
        due: T0 + upTo(6) - 2,
        n: 1 + upTo(3),
        ok: 1,
        h: [pick(LEVELS)],
        last: at,
        from: day,
      };
      if (chance(0.2)) p.sayItems[x.id] = { ...p.items[x.id], b: upTo(3), due: T0 + upTo(4) - 2, h: [pick(LEVELS)] };
    }
    if (chance(0.6)) p.parts[d.part.id] = { at, score: 2 };
    for (const x of d.s) if (chance(0.5)) p.reads[x.id] = pick(MARKS);
    p.log.push({ d: day, at, min: 8 + i, n: 20, ok: 15, of: 18 });
  });
  const known = (most, n) => ({
    s: Math.round(rnd() * most * 1000) / 1000 + 0.5,
    d: 5,
    due: T0 + upTo(9) - 3,
    n,
    l: 0,
  });
  if (chance(0.7)) {
    for (const w of read('words').w) {
      if (!chance(0.25)) continue;
      p.words[w.id] = { ...known(40, 1 + upTo(4)), at: T0 - 3, first: T0 - 10 };
      if (chance(0.3)) p.say[w.id] = { ...known(30, 2), at: T0 - 4, first: T0 - 8 };
    }
  }
  return p;
}
const OWN = { إيش: 'מה?', طاولة: 'שולחן', هناك: 'שם', حط: 'שם', عصير: 'מיץ' };
if (!isNew) {
  shelves.kv.set('settings', {
    key: 'test-key-123',
    voice: { id: 'en-us-kira-3', name: 'Kira' },
    style: '',
    ready: true,
    mode: chance(0.6) ? 'voice' : 'quiet',
    knowsWords: chance(0.7),
    claudeKey: chance(0.2) ? 'ck' : '',
    mixRead: chance(0.8),
    vowels: chance(0.3),
    background: true,
    newWords: pick([0, 3, 6]),
    newSay: pick([0, 2, 4]),
  });
  shelves.kv.set('models', []);
  if (chance(0.7)) shelves.kv.set('ear', recordedWords());
  shelves.kv.set('progress', past());
  if (chance(0.5)) {
    const words = Object.entries(OWN).map(([ar, he]) => ({ id: `m:${ar}`, ar, he }));
    shelves.kv.set('bank', words);
  }
}

// ---------- the app ----------
const app = await version.take('everything', 'mic', 'studio', 'useNet');
app.useNet(deafNet);
pretendMic(app.mic, {
  say: (what) => say(`  ${what}`),
  denied: () => noMic,
  question: () => ({ ms: 900, spoke: net() > 0.2 }),
});
await import(new URL('js/main.js', version.root).href);
if (allRecorded) {
  for (const c of app.everything()) {
    const more = { size: c.size, real: c.key.startsWith('real:') ? 'x' : undefined };
    const doubt = c.text.length === 11 ? 'משהו' : undefined;
    shelves.clips.set(c.key, { ...recording(c.key, 0.3 + (c.text.length % 40) / 20), ...more, doubt });
    app.studio.have.add(c.key);
  }
  await app.studio.sync();
}
await clock.pass(1500);

// ---------- what is on the screen ----------
let count = 0;
let before = '';
function look(what) {
  const page = outline(window.document.body);
  say(`#${++count}`, what, '|', window.location.hash, '|', Math.round(clock.since()));
  if (page !== before) say('  PAGE', page);
  before = page;
}
let sent = 0;
function lookAtRequests() {
  for (; sent < google.log.length; sent++) {
    const { path, model, texts, body } = google.log[sent];
    const short = (k, v) => (typeof v === 'string' && v.length > 3000 ? `${v.length} characters` : v);
    const print = createHash('sha1').update(JSON.stringify(inOrder(body), short) ?? '');
    say('  GOOGLE', path, model, texts ?? '', print.digest('hex').slice(0, 12));
  }
  if (!window.copied) return;
  say('  COPIED', window.copied.replace(/^.*"ua".*$/m, '').slice(0, 600));
  window.copied = '';
}

// ---------- pressing buttons ----------
const TEXTS = ['שולחן', 'بيت', 'בית', 'test-key-123', 'מה ההבדל', '', 'كلب', 'Kira', 'הערה'];
const FILES = [
  'طاولة\tשולחן\nكلب – كلاب\tכלב\nقهوة\tקפה\nيا ريت\tהלוואי',
  'שלום',
  '{"app":"arabic","v":2,"progress":{"items":{}},"words":[{"id":"m:باب","ar":"باب","he":"דלת"}]}',
  '{"app":"other"}',
];
const PLACES = [
  ...['#/', '#/settings', '#/settings', '#/words', '#/words/cards', '#/words/cards', '#/words/all', '#/words/catch'],
  ...['#/words/build', '#/words/pics', '#/words/pairs', '#/words/minute', '#/words/gap', '#/read', '#/read/w1.d1'],
  ...['#/read/w2.d3', '#/read/w1.p3', '#/read/t1.p2', '#/path', '#/roots', '#/roots/nasi', '#/compare', '#/compare'],
  ...['#/ask', '#/voice', '#/setup', '#/setup', '#/nowhere'],
];
const acts = (attribute, ...names) => names.map((n) => `[data-${attribute}=${n}]`).join();
const LEADS_ON = [
  acts('k', 'okay', 'right', 'wrong'),
  acts('act', 'open', 'next', 'go', 'early', 'more', 'y'),
  '[data-g],[data-o],[data-leave],[data-on],[data-side],[data-m],.btn.main',
].join();
// The tabs and the way back would lead away too often, and the X ends a lesson
function weight(e) {
  if (diligent && e.matches(LEADS_ON)) return 5;
  if (diligent && e.matches('[data-k=quit],a.icon')) return 0.02;
  if (e.closest('nav')) return 0.12;
  if (e.matches('[data-k=quit],[data-act=cancel],a.icon')) return 0.15;
  return e.matches('[data-sw],[data-set],[data-num]') ? 0.4 : 1;
}
function choose(elements) {
  let x = rnd() * elements.reduce((sum, e) => sum + weight(e), 0);
  return elements.find((e) => (x -= weight(e)) < 0) ?? elements.at(-1);
}
const nameOf = (e) => {
  const given = ['data-act', 'data-k', 'href', 'data-word'].map((a) => e.getAttribute(a)).find((v) => v !== null);
  return `${given ?? e.id ?? ''} ${e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)}`;
};
const fire = (e, type) => e.dispatchEvent(new window.Event(type, { bubbles: true }));

function use(e) {
  if (e.tagName === 'INPUT' && e.type === 'range') {
    e.value = String(+e.min + upTo(5) * +e.step);
    fire(e, 'input');
    fire(e, 'change');
    return `SLIDE ${e.dataset.num} ${e.value}`;
  }
  if (e.tagName === 'SELECT') {
    e.value = pick([...e.options]).value;
    fire(e, 'change');
    return `CHOOSE ${e.dataset.set} ${e.value}`;
  }
  if (/^(INPUT|TEXTAREA)$/.test(e.tagName)) {
    e.value = pick(TEXTS);
    fire(e, 'input');
    return `TYPE ${e.id} ${e.value}`;
  }
  const what = `PRESS ${e.tagName} ${nameOf(e)}`;
  e.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  return what;
}

// What can happen besides pressing a button: [up to which number, what, how]
const EVENTS = [
  [0.015, 'BACK', () => window.history.back()],
  [0.03, 'ESCAPE', () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }))],
  [0.04, 'ONLINE', () => window.dispatchEvent(new window.Event('online'))],
  [0.05, 'BESIDE THE SHEET', (sheet) => sheet && fire(sheet, 'click')],
  [0.085, 'GO', () => (window.location.hash = pick(PLACES))],
  [0.09, 'LOOK AWAY AND BACK', lookAwayAndBack],
  [0.1, 'TOMORROW', () => clock.set(Date.now() + DAY)],
];
async function lookAwayAndBack() {
  for (const hidden of [true, false]) {
    Object.defineProperty(window.document, 'hidden', { configurable: true, get: () => hidden });
    window.document.dispatchEvent(new window.Event('visibilitychange'));
    await clock.pass(300);
  }
}

async function step() {
  const box = window.document.getElementById('sheet');
  const sheet = box && !box.hidden ? box : null;
  const all = [...(sheet ?? window.document.body).querySelectorAll('a[href^="#"], button, input, select, textarea')];
  const usable = all.filter((e) => !e.closest('[hidden]') && !e.disabled);
  const button = usable.length ? choose(usable) : null;
  const inLesson = diligent && window.location.hash === '#/play';
  const roll = inLesson ? 1 : rnd();
  window.file = pick(FILES);
  const event = EVENTS.find(([limit]) => roll < limit);
  let what = 'NOTHING TO PRESS';
  if (event) {
    what = event[1];
    await event[2](sheet);
  } else if (button) {
    what = use(button);
  } else {
    window.location.hash = '#/';
  }
  await settle(4);
  look(what);
  await clock.pass(pick([30, 120, 400, 900, 1500, 2600, 7000]));
  lookAtRequests();
  look('after a while');
}

look('start');
for (let i = 0; i < Number(steps); i++) await step();
await clock.pass(3000);
for (const [k, v] of [...shelves.kv].sort(([a], [b]) => (a < b ? -1 : 1))) {
  if (k !== 'ear') say('KV', k, k === 'log' ? v.map((l) => l.slice(15)) : inOrder(v));
}
say('CLIPS', [...shelves.clips.keys()].sort());
writeFileSync(`${folder}/walk-${seed}.txt`, out.join('\n'));
process.exit(0);
