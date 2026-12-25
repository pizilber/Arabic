// The words tab: the cards of the day, the way to the games, the whole bank, and one word up close.
import { settings, progress, saveProgress, note } from './store.js';
import { itemClips, arKey } from './content.js';
import { today } from './srs.js';
import { bank, LEVELS, level, levels, started, bankClips, dueWords, freshWords, newLeft, round, forSession, choices, grade, know, sooner, example, metUses, inSentences, readList, entry, addOwn, dropOwn } from './bank.js';
import { playItem, soundsWrong } from './reader.js';
import { studio } from './studio.js';
import { real } from './real.js';
import { origin } from './origin.js';
import { GAMES } from './games.js';
import { $, esc, ar, icon, star, sheet, closeSheet, toast, count } from './ui.js';

export const inDays = (n) => (n <= 0 ? 'עוד מעט' : n === 1 ? 'מחר' : n === 2 ? 'יומיים' : n < 30 ? `${n} ימים` : n < 45 ? 'חודש' : n < 75 ? 'חודשיים' : n < 330 ? `${Math.round(n / 30)} חודשים` : 'שנה');
const comes = (id) => { const n = progress.words[id].due - today(); return n <= 0 ? 'חוזרת היום' : n === 1 ? 'חוזרת מחר' : `חוזרת בעוד ${inDays(n)}`; };
const bars = (l) => `<i class="lvl l${l}" title="${LEVELS[l]}"><b></b><b></b><b></b></i>`;
export const wordRow = (w) => `<button class="row" data-word="${esc(w.id)}"><span>${ar(w.ar)}<small>${esc(w.he)}</small></span>${bars(level(w.id))}</button>`;
// a literary word that people also say, most of them from the interviews, and what is said more often every day
export const literary = (w) => (w?.lit ? `<p class="soft">מילה ספרותית שנאמרת גם בדיבור.${w.lit === '-' ? '' : ` ביום-יום אומרים יותר <bdi lang="ar" dir="rtl">${esc(w.lit)}</bdi>.`}</p>` : '');
const audible = (x) => studio.have.has(arKey(x)) || real.has(arKey(x));

// ---------- the tab ----------
export function wordsHome(app, listen) {
  const draw = () => {
    const on = started(), due = dueWords().length, fresh = Math.min(newLeft(), freshWords(50).length), n = levels(), all = bank.size, ear = forSession(14);
    const now = !on ? 'כל כרטיס מתחיל בשמיעה' : due + fresh ? [due && count(due, 'מילה אחת לחזרה', 'לחזרה'), fresh && count(fresh, 'מילה חדשה אחת', 'חדשות')].filter(Boolean).join(', ') : 'אין חזרות להיום';
    app.innerHTML = `<h1>מילים</h1>
      <div class="home"><div class="sign" style="margin-top:14px"><div class="ar" lang="ar" dir="rtl">كِلْماتَك</div><p class="he">המילים שלך</p><small>${esc(now)}</small></div></div>
      <div class="gap">
      ${on ? '' : `<p>שומעים מילה, נזכרים, ומסמנים כמה היה קשה. לפי זה נקבע מתי היא תחזור, כמו ב-Anki.</p><p>אם יש לך רשימה של מילים שאתה כבר יודע, כדאי לטעון אותה קודם. כך תתחיל מהמילים החדשות באמת.</p><button class="btn main" data-act="load">לטעון רשימת מילים</button>`}
      <a class="btn ${on ? 'main' : ''}" href="#/words/cards">${icon('cards')} ${on ? (due + fresh ? 'להתחיל' : 'עוד מילים חדשות') : 'להתחיל בלי רשימה'}</a>
      ${ear.length ? `<button class="btn" data-act="ear">${icon('ear')} באוזנייה, בלי ידיים</button>` : ''}</div>
      <section><h2>משחקים</h2><div class="games">${GAMES.map((g) => `<a href="#/words/${g.id}">${icon(g.icon)}<b>${esc(g.he)}</b><span class="soft">${esc(g.what)}</span></a>`).join('')}</div></section>
      <section class="gap-s"><h2>כמה אתה יודע</h2><div class="levels" role="img" aria-label="${LEVELS.map((t, i) => `${t}: ${n[i]}`).join(', ')}">${[3, 2, 1, 0].map((i) => (n[i] ? `<i class="l${i}" style="flex-grow:${n[i] / all}"></i>` : '')).join('')}</div>
        <div class="legend">${[3, 2, 1, 0].map((i) => `<span><i class="l${i}"></i>${LEVELS[i]} <b>${n[i]}</b></span>`).join('')}</div>
        <a class="btn" href="#/words/all">כל המילים</a>${on ? '<button class="btn quiet" data-act="load">לטעון רשימת מילים</button>' : ''}</section>`;
  };
  app.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'load') loadList(draw);
    if (a === 'ear') listen(forSession(14));
  };
  studio.want(bankClips(), { front: true });
  draw();
}

// ---------- cards ----------
// again: draws the screen anew
export function cards(app, again) {
  let queue = round(), done = 0, at = null, open = false, text = false, prev = null, ctl = null, sig = '';
  const began = Date.now(), marks = new Map();
  if (!queue.length) queue = freshWords(6);

  const say = async (x, rate = 1) => {
    ctl?.abort();
    ctl = new AbortController();
    try { await playItem(itemClips(x)[0], { rate, signal: ctl.signal }); } catch { /* the next sound began */ }
  };
  const face = () => {
    const x = example(at), m = progress.words[at.id], tag = !m ? 'מילה חדשה' : progress.want[at.id] ? 'פספסת אותה לאחרונה' : LEVELS[level(at.id)];
    if (!open) return `<p class="src">${esc(origin(at))}</p>${text || !audible(at) ? ar(at.ar) : `<button data-act="say" aria-label="לשמוע שוב" style="display:block;width:100%">${star}</button>`}<p class="soft">${audible(at) ? esc(tag) : 'ההקלטה עוד לא מוכנה, אז הפעם מהכתב'}</p>`;
    return `<p class="src">${esc(origin(at))}</p>${at.p ? `<div class="pic" aria-hidden="true">${at.p}</div>` : ''}<button data-act="say" aria-label="לשמוע שוב" style="display:block;width:100%">${ar(at.ar)}</button><p class="he"><b>${esc(at.he)}</b></p>
      ${at.x ? `<p class="soft">${at.v ? 'בהווה' : 'צורה נוספת'}: <bdi lang="ar" dir="rtl">${esc(at.x)}</bdi></p>` : ''}${literary(at)}
      ${x ? `<button class="ex" data-act="ex">${icon('play')}<span>${ar(x.ar)}<small>${esc(x.he)}</small></span></button>` : ''}`;
  };
  const draw = () => {
    const total = done + queue.length, gap = open ? choices(at.id) : null;
    $('.meter i', app).style.width = `${(100 * done) / total}%`;
    $('#pos').textContent = `${done + 1} מתוך ${total}`;
    $('.stage', app).className = `stage ${open ? '' : 'wait'}`;
    const f = face();
    if (f !== sig) { $('#face').innerHTML = sig = f; $('#face').scrollTop = 0; }
    $('.prev', app).hidden = !prev;
    $('.flag', app).hidden = !open || !studio.have.has(arKey(at));
    $('#keys').innerHTML = open
      ? [['1', 'קשה מאוד', 'n'], ['2', 'קשה', ''], ['3', 'בינוני', ''], ['4', 'קל', 'y']].map(([g, t, c]) => `<button data-g="${g}" class="${c}"><span>${t}</span><small>${inDays(gap[g - 1])}</small></button>`).join('')
      : `<button data-act="say">${icon('again')}<span>שוב</span></button><button data-act="slow">${icon('slow')}<span>לאט</span></button><button data-act="text">${icon('text')}<span>הכתב</span></button><button data-act="open" class="y">${icon('yes')}<span>לגלות</span></button>`;
  };
  const show = () => {
    at = queue[0];
    open = text = false;
    if (!at) return finish();
    draw();
    if (audible(at)) say(at); else studio.want([itemClips(at)[0]], { front: true });
  };
  // the recording of a card that was waiting for it has arrived
  const news = () => { if (at && !open && sig && audible(at) && sig.includes('עוד לא מוכנה')) { draw(); say(at); } };

  const mark = async (g) => {
    const w = at;
    prev = { id: w.id, was: progress.words[w.id] ? { ...progress.words[w.id] } : null, want: progress.want[w.id], queue: [...queue], done, mark: marks.get(w.id) };
    grade(w.id, g);
    if (!marks.has(w.id)) marks.set(w.id, g);
    queue = queue.slice(1);
    // very hard: once more in this round, after a few others
    if (g === 1) queue.splice(Math.min(4, queue.length), 0, w); else done++;
    show();
    await saveProgress();
  };
  const back = async () => {
    const { id, was, want } = prev;
    if (was) progress.words[id] = was; else delete progress.words[id];
    if (want) progress.want[id] = want;
    if (prev.mark) marks.set(id, prev.mark); else marks.delete(id);
    ({ queue, done } = prev);
    prev = null;
    show();
    open = true;
    draw();
    await saveProgress();
  };

  function finish() {
    log();
    document.body.classList.remove('full');
    const hard = [...marks].filter(([, g]) => g <= 2).map(([id]) => bank.get(id)), more = round().length;
    app.innerHTML = `<div class="gap"><h1>${marks.size ? 'סיימת סיבוב' : 'אין עוד מילים'}</h1>
      ${marks.size ? `<p>עברת על ${count(marks.size, 'מילה אחת', 'מילים')}${hard.length ? `. ${count(marks.size - hard.length, 'אחת לא הייתה קשה', 'לא היו קשות')}` : ', בלי אף מילה קשה'}.</p>` : ''}
      ${hard.length ? `<section><h2>היו קשות</h2><div class="rows">${hard.map(wordRow).join('')}</div></section>` : ''}
      ${more ? '<button class="btn main" data-act="more">עוד סיבוב</button>' : ''}<a class="btn" href="#/words">חזרה למילים</a></div>`;
  }
  let logged = false;
  const log = () => {
    if (logged || !marks.size) return;
    logged = true;
    progress.log.push({ d: today(), at: began, min: Math.max(1, Math.round((Date.now() - began) / 60000)), n: 0, words: marks.size, ok: 0, of: 0 });
    saveProgress();
  };

  document.body.classList.add('full');
  app.innerHTML = `<div class="top"><a class="icon" href="#/words" aria-label="לסיים" style="color:inherit">${icon('close')}</a><div class="prog"><div class="meter"><i style="width:0"></i></div><span class="soft" id="pos"></span></div></div>
    <div class="stage"><div class="sign"><div class="in" id="face"></div></div><div class="under"><button class="icon prev" data-act="back" aria-label="לתקן את הקודמת" hidden>${icon('prev')}</button><div class="status"></div><button class="icon flag" data-act="wrong" aria-label="ההקלטה נשמעת לא נכון" hidden>${icon('flag')}</button></div></div>
    <div class="keys" id="keys"></div>`;
  app.onclick = (e) => {
    const g = e.target.closest('[data-g]'), a = e.target.closest('[data-act]')?.dataset.act, w = e.target.closest('[data-word]');
    if (w) return wordSheet(w.dataset.word);
    if (g) return mark(+g.dataset.g);
    if (a === 'say') say(at);
    if (a === 'slow') say(at, settings.slow);
    if (a === 'ex') say(example(at));
    if (a === 'text') { text = !text; draw(); }
    if (a === 'open') { open = true; draw(); }
    if (a === 'back') back();
    if (a === 'wrong') { ctl?.abort(); soundsWrong(at); }
    if (a === 'more') again();
  };
  studio.addEventListener('change', news);
  show();
  return () => { ctl?.abort(); studio.removeEventListener('change', news); log(); };
}

// ---------- the whole bank ----------
export function wordList(app) {
  let q = '', only = -1, most = 60;
  const plain = (s) => s.replace(/[\u064B-\u0652\u0670]/g, '').replace(/[أإآ]/g, 'ا');
  const rows = () => {
    const t = plain(q.trim()), l = [...bank.values()].filter((w) => (only < 0 || level(w.id) === only) && (!t || plain(w.ar).includes(t) || plain(w.x ?? '').includes(t) || w.he.includes(t)));
    l.sort((a, b) => (progress.words[a.id]?.due ?? 1e9) - (progress.words[b.id]?.due ?? 1e9));
    $('#found').innerHTML = `<p class="soft">${count(l.length, 'מילה אחת', 'מילים')}</p><div class="rows">${l.slice(0, most).map(wordRow).join('')}</div>${l.length > most ? '<button class="btn" data-act="more">להציג עוד</button>' : ''}`;
  };
  app.innerHTML = `<div class="top"><a class="icon" href="#/words" aria-label="חזרה למילים" style="color:inherit">${icon('back')}</a><h1 style="flex:1">כל המילים</h1><button class="icon" data-act="add" aria-label="להוסיף מילה">${icon('plus')}</button></div>
    <div class="gap"><input type="search" id="find" placeholder="חיפוש בעברית או בערבית" aria-label="חיפוש" autocomplete="off">
    <div class="seg" role="group" aria-label="רמת ידיעה">${['הכול', ...LEVELS].map((t, i) => `<button data-l="${i - 1}" aria-pressed="${i === 0}">${t}</button>`).join('')}</div><div id="found"></div></div>`;
  $('#find').oninput = (e) => { q = e.target.value; most = 60; rows(); };
  app.onclick = (e) => {
    const l = e.target.closest('[data-l]'), w = e.target.closest('[data-word]'), a = e.target.closest('[data-act]')?.dataset.act;
    if (l) { only = +l.dataset.l; most = 60; app.querySelectorAll('[data-l]').forEach((b) => b.setAttribute('aria-pressed', b === l)); rows(); }
    if (w) wordSheet(w.dataset.word, rows);
    if (a === 'more') { most += 100; rows(); }
    if (a === 'add') addWord(rows);
  };
  rows();
}

// ---------- one word ----------
export function wordSheet(id, changed) {
  const w = bank.get(id), m = progress.words[id], u = metUses(id).slice(0, 5), h = inSentences(id), x = u.length ? null : example(w);
  const line = (s, i) => `<button class="row" data-act="u${i}"><span>${ar(s.ar)}<small>${esc(s.he)}</small></span>${icon('play')}</button>`;
  sheet(`<p class="src">${esc(origin(w))}</p><div style="display:flex;gap:14px;align-items:center">${w.p ? `<span class="pic" aria-hidden="true">${w.p}</span>` : ''}<span><span class="word" lang="ar" dir="rtl" style="display:block">${esc(w.ar)}</span><span style="font-size:20px">${esc(w.he)}</span></span></div>
    ${w.x ? `<p class="soft">${w.v ? 'בהווה' : 'צורה נוספת'}: <bdi lang="ar" dir="rtl">${esc(w.x)}</bdi></p>` : ''}${literary(w)}
    <div class="two"><button class="btn" data-act="say">${icon('play')} לשמוע</button><button class="btn" data-act="slow">${icon('slow')} לאט</button></div>
    <p>${bars(level(id))} ${LEVELS[level(id)]}${m ? `, ${comes(id)}` : ''}.${h.all ? ` בתוך משפטים הבנת אותה ב-${h.ok} מתוך ${h.all}.` : ''}</p>
    ${u.length || x ? `<div class="rows">${(x ? [x] : u).map(line).join('')}</div>` : ''}
    <div class="two"><button class="btn small" data-act="soon" style="width:100%">${m ? 'לחזור עליה היום' : 'ללמוד אותה היום'}</button><button class="btn small" data-act="know" style="width:100%">אני יודע אותה</button></div>
    ${w.own || w.mine ? `<button class="btn quiet" data-act="drop">${w.own ? 'למחוק מהמאגר' : 'להוציא מהרשימה שלי'}</button>` : ''}`,
  async (a) => {
    if (a === 'say' || a === 'slow') return void playItem(itemClips(w)[0], { rate: a === 'slow' ? settings.slow : 1 });
    if (a[0] === 'u') return void playItem(itemClips(x ?? u[+a.slice(1)])[0]);
    if (a === 'soon') { sooner(id); await saveProgress(); toast(m ? 'היא תחזור היום.' : 'היא ראשונה בתור של המילים החדשות.'); }
    if (a === 'know') { know(id); await saveProgress(); toast('סומנה כמוכרת. היא תחזור לבדיקה בעוד כשבועיים.'); }
    if (a === 'drop') { await dropOwn(id); toast('נמחקה.'); }
    closeSheet();
    changed?.();
  });
}

function addWord(changed) {
  const box = sheet(`<h2>מילה חדשה</h2><form class="gap-s" id="nw"><label class="field"><span>בערבית</span><input type="text" id="na" lang="ar" dir="rtl" autocomplete="off" style="font-size:22px"></label><label class="field"><span>בעברית</span><input type="text" id="nh" autocomplete="off"></label><button class="btn main" type="submit">להוסיף</button></form>`);
  $('#nw', box).onsubmit = async (e) => {
    e.preventDefault();
    const a = $('#na', box).value.trim(), h = $('#nh', box).value.trim();
    if (!/[\u0621-\u064A]/.test(a) || !/[\u05D0-\u05EA]/.test(h)) return toast('צריך מילה בערבית ופירוש בעברית.');
    const w = entry(a, h), known = bank.has(w.id);
    if (!known) await addOwn([w], 'learn');
    sooner(w.id);
    await saveProgress();
    closeSheet();
    toast(known ? 'המילה כבר במאגר. היא תבוא היום.' : 'נוספה. היא ראשונה בתור של המילים החדשות.');
    changed?.();
  };
}

// ---------- a list from a file ----------
export function loadList(changed) {
  const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,.txt,.csv,.tsv,application/json,text/*' });
  f.onchange = async () => {
    let list = [];
    try { list = readList(await f.files[0].text()); } catch (e) { note('list', e.message); }
    if (!list.length) { toast('לא מצאתי בקובץ מילים בערבית עם פירוש בעברית.', 5000); return; }
    sheet(`<h2>${count(list.length, 'מילה אחת', 'מילים')} בקובץ</h2><p>איך להתחיל איתן?</p>
      <button class="btn main" data-act="know">אני כבר יודע אותן</button><p class="soft">כל מילה תחזור לבדיקה פעם אחת בשבועות הקרובים, בערך 20 ביום. לפי התשובות יתברר מה באמת ידוע.</p>
      <button class="btn" data-act="learn">ללמוד מההתחלה</button><p class="soft">הן ייכנסו לתור של המילים החדשות.</p>`, async (a) => {
      closeSheet();
      const r = await addOwn(list, a);
      toast(`נטענו ${count(r.all, 'מילה אחת', 'מילים')}.`);
      studio.changed();
      changed?.();
    });
  };
  f.click();
}
