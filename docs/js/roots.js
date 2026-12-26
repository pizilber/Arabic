// The roots tab: short stories about words of the bank, for pleasure only. Reading here changes nothing in the reviews.
import { progress, saveProgress } from './store.js';
import { itemClips } from './content.js';
import { today } from './srs.js';
import { bank, level, started, senses, card, addOwn, sooner } from './bank.js';
import { playItem } from './reader.js';
import { studio } from './studio.js';
import { real } from './real.js';
import { prepare } from './need.js';
import { wordRow, wordSheet } from './words.js';
import { $, esc, ar, arIn, mixed, icon, fold, sheet, closeSheet, toast, count } from './ui.js';

const ENOUGH = 30, PAUSE = 21; // new words, and days since the last stories, before the app offers to ask for more

let data = { at: '', words: 0, types: [], s: [] };
const about = new Map(); // the stories of each word
const mine = () => [...bank.values()].filter((w) => w.own);

export async function loadRoots() {
  const j = await (await fetch('data/roots.json')).json();
  data = { ...j, s: j.s.filter((s) => [...s.w, ...s.m].every((id) => bank.has(id))) };
  about.clear();
  for (const s of data.s) for (const id of [...s.w, ...s.m]) about.set(id, [...(about.get(id) ?? []), s]);
  // new stories have come: from here on the words that he adds are counted again
  const r = progress.roots;
  if (r.base !== data.at) { Object.assign(r, { base: data.at, own: mine().length }); await saveProgress(); }
}

export const storiesOf = (id) => about.get(id) ?? [];
const isRead = (s) => !!progress.roots.read[s.id];
// What he has not read yet: words that he has met before the others, and the newest stories first
export function waiting() {
  const met = (s) => !started() || s.w.some((id) => level(id)), place = new Map(data.s.map((s, i) => [s, [met(s) ? 0 : 1, -Date.parse(s.at), i]]));
  return data.s.filter((s) => !isRead(s)).sort((a, b) => { const [p, q] = [place.get(a), place.get(b)], i = p.findIndex((v, k) => v !== q[k]); return p[i] - q[i]; });
}
// Stories that came since his last visit to the tab
export const unseen = () => !!data.s.length && progress.roots.seen !== data.at;

// How many words came after the last stories, in the app and in his own lists
export const newWords = () => (progress.roots.base !== data.at ? 0 : Math.max(0, bank.size - mine().length - data.words) + Math.max(0, mine().length - progress.roots.own));
// Is it time to ask for more? He is told so only here, and on the first screen after the lesson of the day
export function timeToAsk(now = Date.now()) {
  const n = newWords();
  return data.s.length && n >= ENOUGH && now - Date.parse(data.at) >= PAUSE * 864e5 && today(now) - (progress.roots.asked ?? 0) >= PAUSE ? n : 0;
}

const kind = (s) => data.types[s.t][0];
// What its words mean, in full when there is room for it
const means = (s) => { const he = s.w.map((id) => bank.get(id).he), t = he.join(' · '); return t.length > 28 ? he.map((h) => senses(h)[0]).join(' · ') : t; };
const row = (s, note = kind(s)) => `<a class="row to" href="#/roots/${s.id}"><span>${mixed(s.h)}<small>${esc(note)}</small></span>${arIn(bank.get(s.w[0]).ar)}<i class="dot ${isRead(s) ? 'y' : ''}"></i></a>`;

// ---------- the tab ----------
export function rootsHome(app) {
  const draw = () => {
    const q = waiting(), first = q[0], n = timeToAsk();
    app.innerHTML = `<h1>שורשים</h1>
      <div class="home"><${first ? `a href="#/roots/${first.id}"` : 'div'} class="sign" style="margin-top:14px"><div class="ar" lang="ar" dir="rtl">${first ? first.w.map((id) => esc(bank.get(id).ar)).join(' &nbsp;') : 'خَلَص'}</div><p class="he">${first ? mixed(first.h) : 'קראת את כל הסיפורים'}</p><small>${first ? esc(kind(first)) : 'אפשר לבקש עוד'}</small></${first ? 'a' : 'div'}></div>
      <div class="gap">${first ? `<a class="btn main" href="#/roots/${first.id}">${icon('roots')} לקרוא</a>` : '<button class="btn main" data-act="ask">לבקש סיפורים חדשים</button>'}
      ${first && n ? `<div class="note calm gap-s"><p>מאז הסיפורים האחרונים נוספו ${n} מילים חדשות.</p><div class="two"><button class="btn small" data-act="ask" style="width:100%">לבקש סיפורים</button><button class="btn small" data-act="later" style="width:100%">לא עכשיו</button></div></div>` : ''}</div>
      ${q.length > 1 ? `<section><h2>הבאים בתור</h2><div class="rows">${q.slice(1, 5).map((s) => row(s)).join('')}</div></section>` : ''}
      <section><h2>כל הסיפורים</h2>${data.types.map(([name, what], t) => {
        const l = data.s.filter((s) => s.t === t);
        return l.length ? fold(`${name} (${l.length})`, `<div class="in"><p class="soft">${esc(what)}</p><div class="rows">${l.map((s) => row(s, means(s))).join('')}</div></div>`, l.every(isRead)) : '';
      }).join('')}</section>
      <section class="gap-s"><p class="soft">סיפורים קצרים על מילים מהמאגר, לקריאה בלבד. הם לא משפיעים על החזרות. האחרונים נוספו ב-${new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(data.at))}.</p>
      ${first ? '<button class="btn quiet" data-act="ask">לבקש סיפורים חדשים</button>' : ''}</section>`;
  };
  app.onclick = async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'ask') askForMore(draw);
    if (a === 'later') { progress.roots.asked = today(); await saveProgress(); draw(); }
  };
  if (unseen()) { progress.roots.seen = data.at; saveProgress(); }
  draw();
}

// ---------- one story ----------
export function rootsStory(app, id) {
  const s = data.s.find((x) => x.id === id);
  if (!s) { location.replace('#/roots'); return; }
  if (!isRead(s)) { progress.roots.read[s.id] = today(); saveProgress(); }
  const next = waiting()[0], ids = [...s.w, ...s.m], extra = (s.add ?? []).map(([a, he]) => card(a, he));
  let ctl = null;
  const say = (w, others = []) => {
    ctl?.abort();
    ctl = new AbortController();
    const clip = itemClips(w)[0];
    // what the story still lacks is recorded in the same request, so the next taps are instant
    if (!studio.have.has(clip.key) && !real.has(clip.key) && !studio.over()) studio.want([clip, ...studio.missing(others.map((x) => itemClips(x)[0])).filter((c) => c.key !== clip.key && !real.has(c.key)).slice(0, 9)], { front: true });
    playItem(clip, { signal: ctl.signal }).catch(() => {});
  };
  const word = (w) => `<button type="button" data-say="${esc(w)}" lang="ar" dir="rtl">${esc(bank.get(w).ar)}</button>`;
  // a word keeps the prefix before it and the comma after it on its own line, and a hyphen does not end a line
  const tie = (t) => mixed(t.replace(/-(?=\S)/g, '-\u2060'));
  const text = (p) => p.split(/([^\s{]*\{[^}]+\}[^\s{]*)/).map((t, i) => { const [a, w, z] = i % 2 ? t.split(/[{}]/) : [t]; return w ? `<span class="one">${tie(a)}${word(w)}${tie(z)}</span>` : tie(a); }).join('');
  const more = (c, i) => (bank.has(c.id) ? wordRow(bank.get(c.id)) : `<div class="row"><span>${ar(c.ar)}<small>${esc(c.he)}</small></span><button class="icon" data-act="hear" data-i="${i}" aria-label="לשמוע">${icon('play')}</button><button class="btn small" data-act="add" data-i="${i}">להוסיף</button></div>`);
  const draw = () => {
    const y = scrollY;
    app.innerHTML = `<div class="top" style="margin-bottom:4px"><a class="icon" href="#/roots" aria-label="חזרה לשורשים" style="color:inherit">${icon('back')}</a><span class="soft" style="flex:1">${esc(kind(s))}</span></div>
      <h1>${mixed(s.h)}</h1>
      <div class="home"><div class="sign" style="margin:14px 0 16px"><div class="ar" lang="ar" dir="rtl">${s.w.map(word).join(' ')}</div><small>${esc(means(s))}</small></div></div>
      <div class="tale">${s.p.map((p) => `<p>${text(p)}</p>`).join('')}${s.maybe ? `<p class="soft"><b>משוער.</b> ${mixed(s.maybe)}</p>` : ''}</div>
      ${extra.length ? `<section><h2>אפשר להוסיף למאגר</h2><div class="rows">${extra.map(more).join('')}</div></section>` : ''}
      <section><h2>${ids.length > 1 ? 'המילים בסיפור' : 'המילה בסיפור'}</h2><div class="rows">${ids.map((w) => wordRow(bank.get(w))).join('')}</div></section>
      <section class="gap"><p class="src">מקורות: ${s.src.map(([n, u]) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>` : mixed(n))).join(', ')}</p>
      ${next ? `<a class="btn" href="#/roots/${next.id}"><span>הסיפור הבא: ${mixed(next.h)}</span></a>` : '<a class="btn" href="#/roots">חזרה לשורשים</a>'}</section>`;
    scrollTo(0, y);
  };
  app.onclick = async (e) => {
    const w = e.target.closest('[data-word]'), t = e.target.closest('[data-say]'), b = e.target.closest('[data-act]'), c = b && extra[+b.dataset.i];
    if (w) return wordSheet(w.dataset.word, draw);
    if (t) return say(bank.get(t.dataset.say), ids.map((x) => bank.get(x)));
    if (b?.dataset.act === 'hear') say({ ...c, kind: 'v' });
    if (b?.dataset.act === 'add') {
      await addOwn([c], 'learn');
      sooner(c.id);
      await saveProgress();
      prepare();
      toast('נוספה. היא ראשונה בתור של המילים החדשות.');
      draw();
    }
  };
  draw();
  return () => ctl?.abort();
}

// ---------- asking for more ----------
// Stories are written and checked in a chat with Claude. His own lists are only on this phone, so the request brings them along
export function request() {
  const given = new Set(data.s.flatMap((s) => (s.add ?? []).map(([a, he]) => card(a, he).id))), own = mine().filter((w) => !about.has(w.id) && !given.has(w.id)).slice(-80).reverse(), done = data.s.filter(isRead).length;
  return [
    'תוסיף סיפורים חדשים לטאב "שורשים" באפליקציית הערבית (pizilber/Arabic ב-GitHub). ההנחיות לכתיבה, ורעיונות שכבר נבדקו, נמצאים ב-content/roots.txt.',
    `קראתי ${done} מתוך ${data.s.length} סיפורים.`,
    own.length ? `אלה מילים מהרשימות שלי, שנמצאות רק בטלפון. אם יש לחלק מהן סיפור טוב, תוסיף אותן למאגר ותכתוב עליהן:\n${own.map((w) => `${w.ar} = ${w.he}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
}
function askForMore(changed) {
  const text = request(), n = text.split('\n').filter((l) => / = /.test(l)).length;
  const box = sheet(`<h2>לבקש סיפורים חדשים</h2>
    <p>הסיפורים נכתבים ונבדקים מול מילונים בצ'אט עם Claude. הכפתור מעתיק בקשה מוכנה, ומה שנשאר הוא להדביק אותה שם.</p>
    ${n ? `<p class="soft">הבקשה כוללת ${count(n, 'מילה אחת', 'מילים')} מהרשימות שלך, כי הן נמצאות רק בטלפון הזה.</p>` : ''}
    <button class="btn main" data-act="copy">להעתיק את הבקשה</button><textarea id="req" readonly hidden aria-label="הבקשה"></textarea>`, async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = $('#req', box);
      t.hidden = false;
      t.value = text;
      t.select();
      return toast('לא הצלחתי להעתיק. אפשר לסמן את הטקסט ולהעתיק ידנית.', 5000);
    }
    progress.roots.asked = today();
    await saveProgress();
    closeSheet();
    toast("הבקשה הועתקה. הדבק אותה בצ'אט עם Claude.", 5000);
    changed();
  });
}
