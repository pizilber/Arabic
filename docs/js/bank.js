// The word bank: the words of the lessons, common new words and his own lists. How well he knows each word, and what to study now.
// There are two directions, each with its own schedule: from Arabic he understands, and from Hebrew he says it in Arabic ("say").
import { kv, progress, saveProgress, settings } from './store.js';
import { bare, WORD, words, byId, days, talks, arKey, heKey, itemClips } from './content.js';
import { today, state, currentDay, partDone, within } from './srs.js';
import { next, gaps } from './memory.js';
import { studio } from './studio.js';

export const bank = new Map();
export const LEVELS = ['חדשה', 'בלמידה', 'מוכרת', 'ידועה'];
export const started = () => Object.keys(progress.words).length > 0;
const book = (say) => (say ? progress.say : progress.words), wish = (say) => (say ? progress.wantSay : progress.want);
const mine = new Map(); // the plain spelling of his own words
const spelled = new Map(); // the words that come with the app, by a spelling without vowels and hamza
let forms = {}; // every form in the texts of the course, and the word it belongs to
let own = [], uses = null, kin = null; // kin: for every word, all the words that say the same
let meanings = {}; // Hebrew meanings that more than one Arabic word has

const plain = (s) => bare(s).replace(/[؟!.,،\s]+/g, ' ').trim();
const spell = (s) => plain(s).replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

// Returns true when a word of his list turned out to be a word of the lessons, which then has to be saved
export async function loadBank() {
  const j = await (await fetch('data/words.json')).json();
  forms = j.tok;
  meanings = j.m;
  for (const w of j.w) {
    bank.set(w.id, Object.assign(w, { kind: 'v' }));
    const p = spell(w.ar);
    spelled.set(p, [...(spelled.get(p) ?? []), w]);
  }
  const saved = await kv.get('bank');
  setOwn(saved);
  return !!saved?.some((w, i) => w.id !== own[i].id);
}
export const saveOwn = () => kv.set('bank', own);
// A word of his that a later lesson teaches too becomes one word, with what he already knows about it
const roots = (he) => (he.match(/[\u05D0-\u05EA]{2,}/g) ?? []).map((t) => (t.length > 2 ? t.replace(/^ה/, '') : t));
function same(w) {
  const he = roots(w.he), known = w.id.startsWith('m:') && spelled.get(spell(w.ar))?.find((b) => roots(b.he).some((t) => he.includes(t)));
  if (!known) return w;
  for (const map of [progress.words, progress.want, progress.say, progress.wantSay]) if (w.id in map) { map[known.id] ??= map[w.id]; delete map[w.id]; }
  return { ...w, id: known.id };
}
export const ownWords = () => own;
export function setOwn(list) {
  for (const w of own) if (bank.get(w.id)?.own) bank.delete(w.id); else delete bank.get(w.id)?.mine;
  mine.clear();
  uses = kin = null;
  own = (Array.isArray(list) ? list : []).map(same);
  own.forEach(join);
}
function join(w) {
  const known = bank.get(w.id);
  if (known) known.mine = true; else bank.set(w.id, { ...w, kind: 'v', own: true });
  const p = plain(w.ar);
  if (!mine.has(p)) mine.set(p, w.id);
  uses = kin = null;
}

// ---------- from Hebrew to Arabic ----------
// "מחיר. גם: זכות" is two meanings, and a word is asked by its first one
export const senses = (he) => he.replace(/\.{2,}/g, '…').replace(/\([^)]*\)/g, (m) => m.replace(/[,.]/g, ' ')).replace(/גם:/g, ',').split(/[,.]/).map((t) => t.replace(/["'?!…]/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
const entry = (w, h) => meanings[h]?.find((m) => m.w.includes(spell(w.ar)));
// Words that say the same share this name. Words that are only written the same in Hebrew do not: שם is a name, there, and put
function sense(w, h = senses(w.he)[0]) {
  const l = meanings[h], at = l ? l.indexOf(entry(w, h)) : -1;
  return at >= 0 ? `${h}#${at}` : l && l.length > 1 ? `${h}#${spell(w.ar)}` : l ? `${h}#0` : h;
}
function family(w) {
  if (!kin) {
    const by = new Map();
    kin = new Map();
    for (const x of bank.values()) { const k = sense(x), l = by.get(k) ?? []; l.push(x); by.set(k, l); kin.set(x, l); }
  }
  return kin.get(w) ?? [w];
}
// All the ways to say what this word says. To speak one of them is enough, so they are one card, kept under the first:
// the one he has already said, otherwise one that he understands, the more common before the others
export function ways(w) {
  const l = family(w), order = entry(w, senses(w.he)[0])?.w ?? [];
  if (l.length < 2) return l;
  const place = (x) => [progress.say[x.id] ? 0 : 1, -(progress.say[x.id]?.n ?? 0), x.lit ? 1 : 0, level(x.id) > 1 ? 0 : 1, order.indexOf(spell(x.ar)), x.own ? 3 : x.l ?? 0];
  const by = new Map(l.map((x) => [x, place(x)]));
  return [...l].sort((a, b) => { const i = by.get(a).findIndex((v, k) => v !== by.get(b)[k]); return i < 0 ? 0 : by.get(a)[i] - by.get(b)[i]; });
}
export const lead = (w) => ways(w)[0];
// Words that share only one of several meanings, and that he has already met
export function near(w) {
  const h = senses(w.he)[0], all = family(w);
  return [...bank.values()].filter((x) => !all.includes(x) && level(x.id) && senses(x.he).includes(h) && (!meanings[h] || sense(x, h) === sense(w))).slice(0, 2);
}
export const differ = (w) => entry(w, senses(w.he)[0])?.note ?? '';
export const hint = (w) => entry(w, senses(w.he)[0])?.hint ?? '';
// The same word the other way round: he starts from the Hebrew
const turned = new Map();
export function flip(w) {
  if (turned.get(w.id)?.w !== w) turned.set(w.id, { ...w, kind: 'o', w, ask: [w.he, hint(w)].filter(Boolean).join(', ') });
  return turned.get(w.id);
}
const sayable = (w) => !w.one && !w.lit;

// The word behind a form in a text, if it has a card
export const idOf = (token) => forms[bare(token)] ?? mine.get(bare(token)) ?? null;
export const wordsIn = (x) => [...new Set([...x.ar.matchAll(WORD)].map((m) => idOf(m[0])).filter((id) => bank.has(id)))];

// Sentences of the course in which a word appears, the short ones first. Not those of the interviews, which are only for reading
export function usesOf(id) {
  if (!uses) {
    uses = new Map();
    for (const x of byId.values()) if (x.kind === 's' || (x.kind === 'l' && !x.k)) for (const i of wordsIn(x)) uses.has(i) ? uses.get(i).push(x) : uses.set(i, [x]);
    for (const l of uses.values()) l.sort((a, b) => a.ar.length - b.ar.length);
  }
  return uses.get(id) ?? [];
}
const met = (x) => (x.kind === 'l' ? partDone(x.part) || progress.reads[x.part.id] > 0 : !!state(x.id));
// A sentence to remember the word by: one he has already met, or the one that comes with the word, if possible one that is not too long
// for him by now. Sentences that are still ahead are not shown, because there he is to understand them by himself
const sentence = (w) => (w.ex ? [{ id: `${w.id}:ex`, kind: 'x', ar: w.ex, he: w.exhe, src: w.src, len: words(w.ex) }] : []);
export function example(w) {
  const l = [...usesOf(w.id).filter(met), ...sentence(w)];
  return l.find(within) ?? l[0] ?? null;
}
export const metUses = (id) => usesOf(id).filter(met);
// In how many of the sentences he has heard with this word did he understand
export function inSentences(id) {
  const l = usesOf(id).filter((x) => state(x.id)?.n);
  return { all: l.length, ok: l.filter((x) => state(x.id).h.at(-1) >= 1.5).length };
}

// ---------- how well ----------
// "say" is the last argument everywhere: false for understanding, true for saying
export const level = (id, say = false) => { const m = book(say)[id]; return !m ? 0 : m.s < 7 ? 1 : m.s < 30 ? 2 : 3; };
export function levels(say = false) {
  const n = [0, 0, 0, 0];
  for (const w of bank.values()) if (!say || (sayable(w) && lead(w) === w)) n[level(w.id, say)]++;
  return n;
}
const since = (m, t) => (m ? Math.max(0, t - m.at) : 0);
export const choices = (id, t = today(), say = false) => gaps(book(say)[id] ?? null, since(book(say)[id], t));

// g: 1 very hard, 2 hard, 3 medium, 4 easy
export function grade(id, g, t = today(), say = false) {
  const m = book(say)[id] ?? null, n = next(m, g, since(m, t)), round = (x) => Math.round(x * 1000) / 1000;
  book(say)[id] = {
    s: round(n.s), d: round(n.d), at: t, due: t + choices(id, t, say)[g - 1], n: (m?.n ?? 0) + 1, l: (m?.l ?? 0) + (m && g === 1 && t > m.at ? 1 : 0),
    first: m?.first ?? t, ...(m ? (m.easy ? { easy: 1 } : {}) : g === 4 ? { easy: 1 } : {}),
  };
  delete wish(say)[id];
  return book(say)[id];
}
// Only listened to, without an answer: the schedule stays, but next time other words come first
export function listened(id, say = false) { const m = book(say)[id]; if (m) m.ear = today(); }
// He knows it already: only an occasional check. After: days until the first one
export function know(id, after = 14 + Math.floor(Math.random() * 14), t = today(), say = false) {
  book(say)[id] = { s: 20, d: 5, at: t + after - 20, due: t + after, n: 0, l: 0, first: 0 };
  delete wish(say)[id];
}
// Sooner than planned: he missed it inside a sentence, got it wrong in a game, or asked for it
export function sooner(id, day = today(), say = false) {
  const m = book(say)[id];
  if (m) m.due = Math.min(m.due, day);
  wish(say)[id] = today();
}
export function missedIn(x, tokens) {
  const here = new Set(wordsIn(x));
  const ids = [...new Set((tokens ?? []).map((t) => idOf(String(t).trim())))].filter((id) => here.has(id));
  ids.forEach((id) => sooner(id));
  return ids;
}

// ---------- what now ----------
// The two directions of a word never come on the same day, because the first one would give the second away
const turnedToday = (w, t, say) => (say ? family(w).some((x) => progress.words[x.id]?.n && progress.words[x.id].at === t) : progress.say[lead(w).id]?.at === t);
export function dueWords(t = today(), say = false) {
  const b = book(say), want = wish(say);
  return Object.entries(b).filter(([id, m]) => m.due <= t && bank.has(id)).map(([id, m]) => [bank.get(id), m]).filter(([w]) => (!say || lead(w) === w) && !turnedToday(w, t, say))
    .sort(([a, x], [c, y]) => (want[c.id] ? 1 : 0) - (want[a.id] ? 1 : 0) || x.due - y.due || x.s - y.s).map(([w]) => w);
}
// How many new words are still open for today. Words that he already knew do not count
export const newLeft = (t = today(), say = false) => Math.max(0, (say ? settings.newSay : settings.newWords) - Object.values(book(say)).filter((m) => m.first === t && !m.easy).length);

// New words, in the order in which they help: missed in a sentence, today's lesson from its short sentences on, earlier lessons and what
// he has read, his own list, common words, and small words. The interviews that he has not read yet wait until the lessons are over
export function freshWords(max = 500) {
  const out = new Set(), late = new Set();
  const add = (id) => { const w = bank.get(id); if (w && !progress.words[id]) (w.l === 2 && !progress.want[id] ? late : out).add(id); };
  Object.keys(progress.want).forEach(add);
  const now = currentDay(), at = now ? days.indexOf(now) + 1 : days.length, told = talks.flatMap((t) => t.p);
  const from = (parts) => parts.flatMap((p) => p.s).forEach((x) => wordsIn(x).forEach(add));
  if (now) from([now, now.part]);
  from([...days.slice(0, at).flatMap((d) => [d, d.part]), ...told.filter((p) => partDone(p) || progress.reads[p.id] > 0)]);
  for (const w of own) add(w.id);
  for (const w of bank.values()) if (w.l === 1) add(w.id);
  if (!now) from(told);
  return [...out, ...late].slice(0, max).map((id) => bank.get(id));
}
// Words he understands well and has never said, those that are used most in the course first
export function freshSay(max = 500, t = today()) {
  const out = new Map(), add = (w, rank) => { const x = w && lead(w); if (x && sayable(x) && !progress.say[x.id] && !turnedToday(x, t, true) && !(out.get(x) <= rank)) out.set(x, rank); };
  for (const id of Object.keys(progress.wantSay)) add(bank.get(id), -1e6);
  for (const [id, m] of Object.entries(progress.words)) if (bank.has(id) && level(id) > 1) add(bank.get(id), -usesOf(id).length * 10 - (m.n ? 5 : 0));
  return [...out].sort(([, a], [, b]) => a - b).slice(0, max).map(([w]) => w);
}

// What is due, with a new word after every three
const weave = (old, fresh) => { const a = [...old], b = [...fresh], out = []; while (a.length || b.length) { out.push(...a.splice(0, 3)); if (b.length) out.push(b.shift()); } return out; };
// Two lists as one, both spread evenly from the beginning to the end
const blend = (a, b) => [a, b].flatMap((l) => l.map((x, i) => [(i + 0.5) / l.length, x])).sort(([p], [q]) => p - q).map(([, x]) => x);

// One round of cards, in both directions. Understanding comes first: saying gets a third of the reviews, or what is left over
export function round(size = 20) {
  const t = today(), fresh = freshWords(newLeft(t)), freshOut = freshSay(newLeft(t, true)), old = dueWords(t), oldOut = dueWords(t, true);
  const room = Math.max(size - fresh.length - freshOut.length, 8), n = Math.min(oldOut.length, Math.max(Math.round(room / 3), room - old.length));
  const a = weave(old.slice(0, room - n), fresh), here = new Set(a.map(family)), other = (l) => l.filter((w) => !here.has(family(w)));
  return blend(a, weave(other(oldOut).slice(0, n), other(freshOut)).map(flip));
}
// The words of the hands-free session. He has to have started with the cards first, or a word he knows would count as new
// both: a third of them the other way round, where he hears the Hebrew
export function forSession(n = settings.earWords, both = false) {
  if (!n || !started()) return [];
  const t = today(), has = (w) => studio.have.has(arKey(w)), heard = (w) => has(w) && (settings.heSpeech === 'phone' || studio.have.has(heKey(flip(w).ask)));
  const pick = (say, most, ok) => {
    const b = book(say), fresh = (say ? freshSay(newLeft(t, true)) : freshWords(newLeft(t))).filter(ok).slice(0, Math.max(1, Math.round(most / 4)));
    return weave(dueWords(t, say).filter(ok).sort((x, y) => (b[x.id].ear ?? 0) - (b[y.id].ear ?? 0)).slice(0, most - fresh.length), fresh);
  };
  const a = pick(false, both ? n - Math.round(n / 3) : n, has), here = new Set(a.map(family));
  return blend(a, both ? pick(true, n - a.length, (w) => heard(w) && !here.has(family(w))).map(flip) : []);
}
// Recordings for today and tomorrow. The meanings are heard only in the hands-free session, which takes a few words at a time
export function bankClips(t = today()) {
  const fresh = freshWords(Math.max(6, settings.newWords * 2)), old = dueWords(t + 1).slice(0, 40), close = [...old.slice(0, 12), ...fresh.slice(0, 4)], ex = (l) => l.map(example).filter(Boolean);
  const say = [...dueWords(t + 1, true).slice(0, 12), ...freshSay(settings.newSay * 2)].map(flip);
  return [...[...old, ...fresh, ...say, ...ex([...fresh, ...old, ...say.map((x) => x.w)])].map((x) => itemClips(x)[0]), ...[...say, ...close, ...ex(close)].map((x) => itemClips(x)[1])];
}
// Every recording that the bank can ask for, each with the number of days until its word is expected.
// He may also look up a word before its day, most of all one that he has begun with, and then he hears its sentence too
export function bankAhead(t = today()) {
  const day = new Map(), soon = (w, d) => { if (!(day.get(w) <= d)) day.set(w, d); }, out = [];
  for (const say of [false, true]) {
    for (const [id, m] of Object.entries(book(say))) if (bank.has(id)) soon(bank.get(id), m.due - t);
    (say ? freshSay(5000) : freshWords(5000)).forEach((w, i) => soon(w, 1 + Math.floor(i / Math.max(1, say ? settings.newSay : settings.newWords))));
  }
  for (const w of bank.values()) {
    const begun = level(w.id) || level(w.id, true), d = begun ? (day.get(w) ?? 0) / 7 : day.get(w) ?? 999;
    for (const x of [w, hint(w) && flip(w), example(w)]) if (x) for (const c of itemClips(x)) out.push([d, c]);
  }
  return out;
}

// ---------- his own words ----------
const HE = /[\u05D0-\u05EA]/, AR = /[\u0621-\u064A]/;
// A list of words as text: one word a line, Arabic and Hebrew with a tab, "=" or ";" between them. Anki exports look like this too
export function readList(text) {
  if (/^\s*\{/.test(text)) {
    const j = JSON.parse(text);
    if (j.app !== 'arabic' || !Array.isArray(j.words)) throw new Error('not a word list');
    return j.words.filter((w) => w.ar && w.he && w.id);
  }
  const out = [], tidy = (s) => s.replace(/<[^>]*>|\[sound:[^\]]*\]|&nbsp;/g, ' ').replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' ');
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const sep = ['\t', '=', ';', ' – ', ' - '].find((s) => line.includes(s)), c = line.split(sep ?? '\t').map(tidy).filter(Boolean), a = c.find((x) => AR.test(x) && !HE.test(x)), h = c.find((x) => HE.test(x) && !AR.test(x));
    if (a && h) out.push(card(a, h));
  }
  return out;
}
// A word that is only spelled like one of the bank, and means something else, is a word of its own
export function card(a, he) {
  const [ar, x] = a.split(/\s*[–/،]\s*/), known = bank.get(idOf(ar)), means = roots(he), id = known && roots(known.he).some((t) => means.includes(t)) ? known.id : `m:${plain(ar)}`;
  return { id, ar, he, ...(x && x !== ar ? { x } : {}) };
}
// how: 'know' for words he already knows, 'learn' for new ones
export async function addOwn(list, how) {
  const t = today(), fresh = [];
  for (const w of list.map(same)) {
    if (!own.some((o) => o.id === w.id)) { own.push(w); join(w); }
    if (!progress.words[w.id]) fresh.push(w.id);
  }
  // the checks are spread over the coming weeks, in no special order
  if (how === 'know') {
    const span = Math.max(14, Math.ceil(fresh.length / 20));
    fresh.map((id) => [Math.random(), id]).sort(([a], [b]) => a - b).forEach(([, id], i) => know(id, 1 + (i % span), t));
  }
  await saveOwn();
  await saveProgress();
  return { all: list.length, fresh: fresh.length };
}
export async function dropOwn(id) {
  setOwn(own.filter((w) => w.id !== id));
  for (const map of [progress.words, progress.want, progress.say, progress.wantSay]) delete map[id];
  await saveOwn();
  await saveProgress();
}
