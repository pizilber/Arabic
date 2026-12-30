// Plays random lessons against a version of the app, in virtual time: a random past, a random lesson, and a learner who
// says and presses whatever comes to his mind. The microphone and the connection fail now and then. What happened is
// written down as text, one file a lesson.
//   node tests/sim/lessons.mjs DOCS FROM TO FOLDER
import { writeFileSync } from 'node:fs';
import { openApp } from './app.mjs';
import { installClock } from './clock.mjs';
import { installFiles, installPage, installSound, installStorage, recording } from './phone.mjs';
import { dice, inOrder, random } from './random.mjs';
import { deafNet, pretendMic, recordedWords } from './voice.mjs';

const [docs, from, to, folder] = process.argv.slice(2);
const DAY = 864e5;
const START = Date.UTC(2026, 11, 23, 17, 0);

// ---------- the phone ----------
const clock = installClock(START);
const shelves = installStorage();
installPage();
let trace = [];
const say = (...x) => {
  const words = x.map((v) => (typeof v === 'string' ? v : JSON.stringify(v)));
  trace.push(`${Math.round(clock.since())} ${words.join(' ')}`);
};
process.on('unhandledRejection', (e) => say('REJECTED', String(e?.message ?? e)));
installSound((name, rate) => say('SOUND', name, rate));

// ---------- the connection ----------
let net = random(1);
const answer = (text) => ({
  ok: true,
  status: 200,
  json: async () => ({ steps: [{ type: 'model_output', content: [{ type: 'text', text }] }] }),
});
const EXPLANATION = JSON.stringify({
  heard: 'מה זה',
  parts: [
    { lang: 'he', text: 'זה ככה.' },
    { lang: 'ar', text: 'بعد الشغل' },
    { lang: 'he', text: 'וזה הכול.' },
  ],
});
const heardAs = (roll) => (roll < 0.25 ? '' : roll < 0.6 ? 'מה זה' : 'מה זאת');
async function google(url, { body, signal }) {
  const { model, response_format: form } = JSON.parse(body);
  const wait = 200 + net() * 2500;
  const roll = net();
  await new Promise((ok, no) => {
    const timer = setTimeout(ok, wait);
    const stop = () => {
      clearTimeout(timer);
      no(signal.reason);
    };
    signal?.addEventListener('abort', stop, { once: true });
  });
  if (roll < 0.1) throw new TypeError('no connection');
  if (roll < 0.15) return { ok: false, status: 503, json: async () => ({ error: { message: 'overloaded' } }) };
  if (model.includes('transcribe')) return answer(roll < 0.25 ? '' : 'מה זה');
  if (form?.schema?.properties?.text) return answer(JSON.stringify({ text: heardAs(roll) }));
  return answer(EXPLANATION);
}

// ---------- the app ----------
const version = openApp(docs);
installFiles(google, version.root);
const app = await version.take(
  ...['Session', 'WORDS', 'arKey', 'bank', 'byId', 'days', 'flip', 'heKey', 'loadCourse', 'loadState', 'loadTakes'],
  ...['mic', 'phrases', 'player', 'progress', 'settings', 'studio', 'today', 'useNet'],
);
const { player, progress, settings, studio } = app;
await app.loadState();
Object.assign(settings, { ready: true, key: 'k', voice: { id: 'v', name: 'Kira' } });
await app.loadCourse();
app.useNet(deafNet);
const nothingYet = structuredClone(progress);
const usual = structuredClone(settings);

// nothing is recorded ahead, and what is asked for comes after a moment
Object.assign(studio, { run() {}, drift() {} });
(studio.speakers ?? studio).bring = () => {}; // before version 19 the studio itself did it
studio.want = (list) => {
  const arrive = (c) => {
    shelves.clips.set(c.key, recording(c.key, 0.4 + (number(c.key) % 100) / 60));
    studio.have.add(c.key);
  };
  for (const c of list) setTimeout(() => arrive(c), 700);
};

const items = [...app.byId.values()];
const kind = (k) => items.filter((x) => x.kind === k);
const POOL = {
  forms: kind('w'),
  sentences: kind('s'),
  passages: kind('p').filter((p) => !p.of.who),
  words: [...app.bank.values()].filter((w) => !w.lit && !w.one).slice(0, 120),
};
/** The same number for the same text. */
const number = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------- a random past ----------
function past({ upTo, pick, some, rnd, chance }) {
  Object.assign(progress, structuredClone(nothingYet), { span: pick([3, 4, 5, 99]) });
  Object.assign(settings, structuredClone(usual), {
    mode: chance(0.75) ? 'voice' : 'quiet',
    knowsWords: chance(0.7),
    heSpeech: 'auto',
  });
  const t = app.today();
  for (const x of some([...POOL.forms, ...POOL.sentences], 40)) {
    const h = [pick([0, 1, 1.5, 2])];
    progress.items[x.id] = {
      b: upTo(5),
      due: t + upTo(4) - 2,
      n: 1 + upTo(3),
      ok: 1,
      h,
      last: clock.now() - DAY,
      from: t - 3,
    };
  }
  for (const x of some(POOL.words, 30)) {
    progress.words[x.id] = { s: 1 + rnd() * 20, d: 5, at: t - 5, due: t - 1, n: 2, l: 0, first: t - 9 };
  }
}

function lessonOf({ pick, some, rnd, chance }) {
  const day = pick(app.days);
  const steps = [];
  const either = (w) => (chance(0.5) ? app.flip(w) : w);
  const few = (list, n) => some(list, 1 + rnd() * n);
  // like turn() of the app, which version 19 did not have
  const inBoth = (list) => list.map((x) => (chance(0.4) ? { ...x, say: true, ask: x.he } : x));
  if (chance(0.5)) steps.push({ type: 'review', items: inBoth([...few(POOL.forms, 2), ...few(POOL.sentences, 2)]) });
  if (chance(0.5)) steps.push({ type: 'words', items: few(POOL.words, 4).map(either) });
  if (chance(0.5)) steps.push({ type: 'drill', day, items: day.drill.slice(0, 1 + rnd() * 7) });
  if (chance(0.6)) steps.push({ type: 'new', day, items: inBoth(few(day.s, 4)) });
  if (chance(0.3)) steps.push({ type: 'grow', items: few(POOL.sentences, 2) });
  if (chance(0.3) || !steps.length) steps.push({ type: 'story', items: [pick(POOL.passages)] });
  return { day: chance(0.7) ? day : null, steps, minutes: 5 };
}

// Recordings of everything, now and then without some of them
function record({ chance }) {
  shelves.clips.clear();
  studio.have = new Set();
  Object.assign(studio, { queue: { ar: [], he: [] }, far: { ar: [], he: [] }, trouble: null, hold: { ar: 0, he: 0 } });
  const lacking = chance(0.15) ? 0.15 : 0;
  const seen = new Set();
  const put = (key) => {
    shelves.clips.set(key, recording(key, 0.3 + (number(key) % 100) / 50));
    studio.have.add(key);
  };
  const maybe = (key) => {
    if (seen.has(key)) return;
    seen.add(key);
    if (!lacking || !chance(lacking)) put(key);
  };
  for (const x of [...items, ...POOL.words, ...POOL.words.map(app.flip)]) {
    for (const y of [x, x.base, ...(x.f ?? []), ...(x.s ?? [])]) if (y?.ar) maybe(app.arKey(y));
    for (const text of [x.he, x.ask, x.q, x.a]) if (text) maybe(app.heKey(text));
  }
  for (const text of [...Object.values(app.phrases), ...app.days.map((x) => x.intro)]) put(app.heKey(text));
}

// ---------- the lesson ----------
const VIEW = ['phase', 'stage', 'type', 'shown', 'score', 'at', 'total', 'voice', 'paused', 'trouble', 'rate', 'line'];
function writeDown(session) {
  session.addEventListener('view', () => {
    const v = session.view;
    const what = v.item ? `${v.item.kind}:${v.item.id}` : '-';
    const stands = [...VIEW, 'heard', 'intro'].map((k) => v[k] ?? null);
    say('VIEW', what, stands, v.reply ? 'reply' : '', session.live, session.as);
  });
  session.addEventListener('word', (e) => say('WORD', e.detail));
  session.addEventListener('level', (e) => say('LEVEL', e.detail));
}

const HABITS = {
  okay: 30,
  right: 22,
  almost: 10,
  wrong: 12,
  again: 14,
  stop: 5,
  go: 6,
  ask: 4,
  back: 4,
  slow: 3,
  next: 4,
};
function doSomething(session, { weighed, chance }, habits) {
  const what = weighed(habits);
  const aloud = chance(0.6);
  if (session.view.paused && chance(0.5)) {
    say('DO go');
    return session.do('go');
  }
  say('DO', what, aloud ? 'said' : 'pressed');
  if (what === 'call') return player.interrupted?.('clip');
  if (what === 'lost') return session.ears?.lost?.();
  if (!aloud || !session.ears) return session.do(what);
  if (session.live.includes(what)) return session.ears.heard(what);
  if (chance(0.1)) session.ears.near();
}

async function lesson(seed) {
  trace = [];
  clock.set(START + seed * DAY * 3);
  const luck = dice(random(seed * 7919 + 11));
  const { rnd, chance } = luck;
  net = random(seed * 31 + 5);
  const room = random(seed * 17 + 3);
  const denied = chance(0.08);
  pretendMic(app.mic, {
    say,
    denied: () => denied,
    question: () => ({ ms: 500 + room() * 5000, spoke: room() > 0.2 }),
  });
  shelves.kv.clear();
  if (chance(0.85)) shelves.kv.set('ear', recordedWords());
  await app.loadTakes();
  past(luck);
  const plan = lessonOf(luck);
  record(luck);

  const session = new app.Session(plan);
  writeDown(session);
  let over = false;
  session
    .start()
    .catch((e) => say('CRASH', String(e.stack ?? e).split('\n')[0]))
    .finally(() => (over = true));
  const slow = chance(0.3);
  const habits = { ...HABITS, toggle: 2, call: 1, quit: chance(0.15) ? 1 : 0, lost: chance(0.1) ? 1 : 0 };
  const pause = () => (chance(0.1) ? 40 + rnd() * 200 : slow ? 1500 + rnd() * 9000 : 200 + rnd() * 3500);
  const end = clock.now() + 50 * 60000;
  while (!over && clock.now() < end) {
    await clock.pass(pause());
    if (!over) doSomething(session, luck, habits);
  }
  if (!over) {
    say('STILL GOING');
    session.do('quit');
    await clock.pass(3000);
  }
  await clock.pass(2000);
  const scores = [...session.scores].map(([x, score]) => [x.kind + x.id, score]);
  say('END', over, !!session.finished, session.longer ?? null, scores);
  say('PROGRESS', inOrder(progress));
  say('LOG', shelves.kv.get('log')?.map((l) => l.slice(15)) ?? null);
  return trace.join('\n');
}

for (let seed = +from; seed < +to; seed++) writeFileSync(`${folder}/lesson-${seed}.txt`, await lesson(seed));
process.exit(0);
