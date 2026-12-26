// The words tab: the cards of the day in both directions, the way to the games, the whole bank, and one word up close.
import { settings, progress, saveProgress, note } from './store.js';
import { bare, itemClips, arKey } from './content.js';
import { today } from './srs.js';
import { bank, LEVELS, level, levels, started, bankClips, dueWords, freshWords, freshSay, newLeft, round, forSession, choices, grade, know, sooner, example, metUses, inSentences, readList, card, addOwn, dropOwn, ways, lead, near, differ, hint } from './bank.js';
import { playItem, soundsWrong } from './reader.js';
import { studio } from './studio.js';
import { real } from './real.js';
import { prepare } from './need.js';
import { origin } from './origin.js';
import { GAMES } from './games.js';
import { storiesOf } from './roots.js';
import { $, esc, ar, arIn, mixed, icon, star, sheet, closeSheet, toast, count } from './ui.js';

export const inDays = (n) => (n <= 0 ? 'עוד מעט' : n === 1 ? 'מחר' : n === 2 ? 'יומיים' : n < 30 ? `${n} ימים` : n < 45 ? 'חודש' : n < 75 ? 'חודשיים' : n < 330 ? `${Math.round(n / 30)} חודשים` : 'שנה');
const comes = (m) => { const n = m.due - today(); return n <= 0 ? 'חוזרת היום' : n === 1 ? 'חוזרת מחר' : `חוזרת בעוד ${inDays(n)}`; };
const bars = (l) => `<i class="lvl l${l}" title="${LEVELS[l]}"><b></b><b></b><b></b></i>`;
export const wordRow = (w, say = false) => `<button class="row" data-word="${esc(w.id)}"><span>${ar(w.ar)}<small>${esc(w.he)}</small></span>${bars(level(say ? lead(w).id : w.id, say))}</button>`;
// a literary word that people also say, most of them from the interviews, and what is said more often every day
export const literary = (w) => (w?.lit ? `<p class="soft">מילה ספרותית שנאמרת גם בדיבור.${w.lit === '-' ? '' : ` ביום-יום אומרים יותר <bdi lang="ar" dir="rtl">${esc(w.lit)}</bdi>.`}</p>` : '');
// The other words that say the same, what sets them apart, and words that share only one of the meanings
export function otherWays(w) {
  const more = ways(w).filter((x) => x !== w).slice(0, 3), note = differ(w), close = near(w);
  return `${more.length ? `<div class="ways"><span class="soft">אומרים גם</span>${more.map((x) => `<button data-way="${esc(x.id)}" aria-label="לשמוע">${icon('play')}${arIn(x.ar)}</button>`).join('')}</div>` : ''}${note ? `<p class="soft">${mixed(note)}</p>` : ''}${close.length ? `<p class="soft">קרובות: ${close.map((x) => `${arIn(x.ar)} (${esc(x.he)})`).join(', ')}</p>` : ''}`;
}
const audible = (x) => studio.have.has(arKey(x)) || real.has(arKey(x));

// ---------- the tab ----------
export function wordsHome(app, listen) {
  const draw = () => {
    const t = today(), on = started(), due = dueWords(t).length + dueWords(t, true).length, fresh = Math.min(newLeft(t), freshWords(50).length) + Math.min(newLeft(t, true), freshSay(50).length), ear = forSession(14, true);
    const know = [['להבין', levels()], ['לומר', levels(true)]];
    const now = !on ? 'כל כרטיס מתחיל בשמיעה' : due + fresh ? [due && count(due, 'מילה אחת לחזרה', 'לחזרה'), fresh && count(fresh, 'מילה חדשה אחת', 'חדשות')].filter(Boolean).join(', ') : 'אין חזרות להיום';
    app.innerHTML = `<h1>מילים</h1>
      <div class="home"><div class="sign" style="margin-top:14px"><div class="ar" lang="ar" dir="rtl">كِلْماتَك</div><p class="he">המילים שלך</p><small>${esc(now)}</small></div></div>
      <div class="gap">
      ${on ? '' : `<p>שומעים מילה, נזכרים, ומסמנים כמה היה קשה. לפי זה נקבע מתי היא תחזור, כמו ב-Anki.</p><p>אם יש לך רשימה של מילים שאתה כבר יודע, כדאי לטעון אותה קודם. כך תתחיל מהמילים החדשות באמת.</p><button class="btn main" data-act="load">לטעון רשימת מילים</button>`}
      <a class="btn ${on ? 'main' : ''}" href="#/words/cards">${icon('cards')} ${on ? (due + fresh ? 'להתחיל' : 'עוד מילים חדשות') : 'להתחיל בלי רשימה'}</a>
      ${ear.length ? `<button class="btn" data-act="ear">${icon('ear')} באוזנייה, בלי ידיים</button>` : ''}</div>
      <section><h2>משחקים</h2><div class="games">${GAMES.map((g) => `<a href="#/words/${g.id}">${icon(g.icon)}<b>${esc(g.he)}</b><span class="soft">${esc(g.what)}</span></a>`).join('')}</div></section>
      <section class="gap-s"><h2>כמה אתה יודע</h2>
        ${know.map(([t, n]) => `<div class="know"><span>${t}</span><div class="levels" role="img" aria-label="${t}. ${LEVELS.map((l, i) => `${l}: ${n[i]}`).join(', ')}">${[3, 2, 1, 0].map((i) => (n[i] ? `<i class="l${i}" style="flex-grow:${n[i]}"></i>` : '')).join('')}</div></div>`).join('')}
        <table class="tally"><tr><td></td>${know.map(([t]) => `<th scope="col">${t}</th>`).join('')}</tr>${[3, 2, 1, 0].map((i) => `<tr><th scope="row"><i class="l${i}"></i>${LEVELS[i]}</th>${know.map(([, n]) => `<td>${n[i]}</td>`).join('')}</tr>`).join('')}</table>
        <p class="soft">להבין: מערבית לעברית. לומר: מעברית לערבית. מילה עוברת ללומר אחרי שהיא מוכרת לך בשמיעה.</p>
        <a class="btn" href="#/words/all">כל המילים</a>${on ? '<button class="btn quiet" data-act="load">לטעון רשימת מילים</button>' : ''}</section>`;
  };
  app.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'load') loadList(draw);
    if (a === 'ear') listen(forSession(14, true));
  };
  studio.want(bankClips(), { front: true, now: false });
  draw();
}

// ---------- cards ----------
// again: draws the screen anew
export function cards(app, again) {
  let queue = round(), done = 0, at = null, open = false, text = false, prev = null, ctl = null, sig = '';
  const began = Date.now(), marks = new Map();
  if (!queue.length) queue = freshWords(6);
  // a card of kind "o" goes from Hebrew to Arabic
  const say = () => at.kind === 'o', word = () => at.w ?? at, book = (out) => (out ? progress.say : progress.words), wish = (out) => (out ? progress.wantSay : progress.want);

  const play = async (x, rate = 1) => {
    ctl?.abort();
    ctl = new AbortController();
    try { await playItem(itemClips(x)[0], { rate, signal: ctl.signal }); } catch { /* the next sound began */ }
  };
  const picture = () => (at.p ? `<div class="pic" aria-hidden="true">${at.p}</div>` : '');
  const face = () => {
    const w = word(), x = example(w), m = book(say())[at.id], tag = !m ? (say() ? 'בפעם הראשונה בכיוון הזה' : 'מילה חדשה') : wish(say())[at.id] ? 'פספסת אותה לאחרונה' : LEVELS[level(at.id, say())];
    if (!open && say()) {
      return `<p class="src">מעברית לערבית. ${esc(tag)}</p>${picture()}<p class="asked">${esc(at.he)}</p>${hint(w) ? `<p class="soft">${esc(hint(w))}</p>` : ''}<p class="soft">${ways(w).length > 1 ? 'יש יותר ממילה אחת. מספיקה אחת.' : 'איך אומרים את זה?'}</p>${text ? `<div class="ar" lang="ar" dir="rtl">${esc(bare(at.ar)[0])}…</div>` : ''}`;
    }
    if (!open) return `<p class="src">${esc(origin(at))}</p>${text || !audible(at) ? ar(at.ar) : `<button data-act="say" aria-label="לשמוע שוב" style="display:block;width:100%">${star}</button>`}<p class="soft">${audible(at) ? esc(tag) : 'ההקלטה עוד לא מוכנה, אז הפעם מהכתב'}</p>`;
    return `<p class="src">${esc(origin(at))}</p>${picture()}<button data-act="say" aria-label="לשמוע שוב" style="display:block;width:100%">${ar(at.ar)}</button><p class="he"><b>${esc(at.he)}</b></p>
      ${say() ? otherWays(w) : ''}${at.x ? `<p class="soft">${at.v ? 'בהווה' : 'צורה נוספת'}: <bdi lang="ar" dir="rtl">${esc(at.x)}</bdi></p>` : ''}${literary(at)}
      ${x ? `<button class="ex" data-act="ex">${icon('play')}<span>${ar(x.ar)}<small>${esc(x.he)}</small></span></button>` : ''}`;
  };
  const draw = () => {
    const total = done + queue.length, gap = open ? choices(at.id, today(), say()) : null;
    $('.meter i', app).style.width = `${(100 * done) / total}%`;
    $('#pos').textContent = `${done + 1} מתוך ${total}`;
    $('.stage', app).className = `stage ${open ? '' : 'wait'}`;
    const f = face();
    if (f !== sig) { $('#face').innerHTML = sig = f; $('#face').scrollTop = 0; }
    $('.prev', app).hidden = !prev;
    $('.flag', app).hidden = !open || !studio.have.has(arKey(at));
    $('#keys').className = `keys ${!open && say() ? 'pair' : ''}`;
    const key = (act, ic, t, c = '') => `<button data-act="${act}" class="${c}">${icon(ic)}<span>${t}</span></button>`;
    $('#keys').innerHTML = open
      ? [['1', 'קשה מאוד', 'n'], ['2', 'קשה', ''], ['3', 'בינוני', ''], ['4', 'קל', 'y']].map(([g, t, c]) => `<button data-g="${g}" class="${c}"><span>${t}</span><small>${inDays(gap[g - 1])}</small></button>`).join('')
      : say() ? key('text', 'text', 'האות הראשונה') + key('open', 'yes', 'לגלות', 'y') : key('say', 'again', 'שוב') + key('slow', 'slow', 'לאט') + key('text', 'text', 'הכתב') + key('open', 'yes', 'לגלות', 'y');
  };
  const show = () => {
    at = queue[0];
    open = text = false;
    if (!at) return finish();
    ctl?.abort();
    draw();
    if (!audible(at)) studio.want([itemClips(at)[0]], { front: true }); else if (!say()) play(at);
  };
  // the recording of a card that was waiting for it has arrived
  const news = () => { if (at && !say() && !open && sig && audible(at) && sig.includes('עוד לא מוכנה')) { draw(); play(at); } };

  const mark = async (g) => {
    const x = at, out = say(), b = book(out);
    prev = { x, was: b[x.id] ? { ...b[x.id] } : null, want: wish(out)[x.id], queue: [...queue], done, mark: marks.get(x) };
    grade(x.id, g, today(), out);
    if (!marks.has(x)) marks.set(x, g);
    queue = queue.slice(1);
    // very hard: once more in this round, after a few others
    if (g === 1) queue.splice(Math.min(4, queue.length), 0, x); else done++;
    show();
    await saveProgress();
  };
  const back = async () => {
    const { x, was, want } = prev, out = x.kind === 'o';
    if (was) book(out)[x.id] = was; else delete book(out)[x.id];
    if (want) wish(out)[x.id] = want;
    if (prev.mark) marks.set(x, prev.mark); else marks.delete(x);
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
    const hard = [...marks].filter(([, g]) => g <= 2).map(([x]) => x), more = round().length;
    app.innerHTML = `<div class="gap"><h1>${marks.size ? 'סיימת סיבוב' : 'אין עוד מילים'}</h1>
      ${marks.size ? `<p>עברת על ${count(marks.size, 'מילה אחת', 'מילים')}${hard.length ? `. ${count(marks.size - hard.length, 'אחת לא הייתה קשה', 'לא היו קשות')}` : ', בלי אף מילה קשה'}.</p>` : ''}
      ${hard.length ? `<section><h2>היו קשות</h2><div class="rows">${hard.map((x) => wordRow(x.w ?? x, x.kind === 'o')).join('')}</div></section>` : ''}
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
    const g = e.target.closest('[data-g]'), a = e.target.closest('[data-act]')?.dataset.act, w = e.target.closest('[data-word]'), o = e.target.closest('[data-way]');
    if (w) return wordSheet(w.dataset.word);
    if (o) return play(bank.get(o.dataset.way));
    if (g) return mark(+g.dataset.g);
    if (a === 'say') play(at);
    if (a === 'slow') play(at, settings.slow);
    if (a === 'ex') play(example(word()));
    if (a === 'text') { text = !text; draw(); }
    if (a === 'open') { open = true; draw(); if (say()) play(at); }
    if (a === 'back') back();
    if (a === 'wrong') { ctl?.abort(); soundsWrong(word()); }
    if (a === 'more') again();
  };
  studio.addEventListener('change', news);
  show();
  return () => { ctl?.abort(); studio.removeEventListener('change', news); log(); };
}

// ---------- the whole bank ----------
export function wordList(app) {
  let q = '', only = -1, most = 60, say = false;
  const plain = (s) => s.replace(/[\u064B-\u0652\u0670]/g, '').replace(/[أإآ]/g, 'ا');
  const rows = () => {
    const t = plain(q.trim()), of = (w) => (say ? lead(w).id : w.id), book = say ? progress.say : progress.words, l = [...bank.values()].filter((w) => (only < 0 || level(of(w), say) === only) && (!t || plain(w.ar).includes(t) || plain(w.x ?? '').includes(t) || w.he.includes(t)));
    l.sort((a, b) => (book[of(a)]?.due ?? 1e9) - (book[of(b)]?.due ?? 1e9));
    $('#found').innerHTML = `<p class="soft">${count(l.length, 'מילה אחת', 'מילים')}</p><div class="rows">${l.slice(0, most).map((w) => wordRow(w, say)).join('')}</div>${l.length > most ? '<button class="btn" data-act="more">להציג עוד</button>' : ''}`;
  };
  app.innerHTML = `<div class="top"><a class="icon" href="#/words" aria-label="חזרה למילים" style="color:inherit">${icon('back')}</a><h1 style="flex:1">כל המילים</h1><button class="icon" data-act="add" aria-label="להוסיף מילה">${icon('plus')}</button></div>
    <div class="gap"><input type="search" id="find" placeholder="חיפוש בעברית או בערבית" aria-label="חיפוש" autocomplete="off">
    <div class="seg" role="group" aria-label="כיוון"><button data-w="" aria-pressed="true">להבין</button><button data-w="1" aria-pressed="false">לומר</button></div>
    <div class="seg" role="group" aria-label="רמת ידיעה">${['הכול', ...LEVELS].map((t, i) => `<button data-l="${i - 1}" aria-pressed="${i === 0}">${t}</button>`).join('')}</div><div id="found"></div></div>`;
  $('#find').oninput = (e) => { q = e.target.value; most = 60; rows(); };
  app.onclick = (e) => {
    const l = e.target.closest('[data-l]'), w = e.target.closest('[data-word]'), a = e.target.closest('[data-act]')?.dataset.act, d = e.target.closest('[data-w]');
    if (d) { say = !!d.dataset.w; most = 60; app.querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', b === d)); rows(); }
    if (l) { only = +l.dataset.l; most = 60; app.querySelectorAll('[data-l]').forEach((b) => b.setAttribute('aria-pressed', b === l)); rows(); }
    if (w) wordSheet(w.dataset.word, rows, say);
    if (a === 'more') { most += 100; rows(); }
    if (a === 'add') addWord(rows);
  };
  rows();
}

// ---------- one word ----------
// a story of the roots tab about this word, unless it is the one he is reading
const tale = (id) => { const s = storiesOf(id).find((x) => location.hash !== `#/roots/${x.id}`); return s ? `<a class="tell" href="#/roots/${s.id}">${icon('roots')} יש עליה סיפור</a>` : ''; };
// say: which of the two directions the level and the buttons are about
export function wordSheet(id, changed, say = false) {
  const w = bank.get(id), both = !w.one && !w.lit, one = say ? lead(w).id : id, m = (say ? progress.say : progress.words)[one], u = metUses(id).slice(0, 5), h = inSentences(id), x = u.length ? null : example(w), l = level(one, say);
  const line = (s, i) => `<button class="row" data-act="u${i}"><span>${ar(s.ar)}<small>${esc(s.he)}</small></span>${icon('play')}</button>`;
  const box = sheet(`<p class="src">${esc(origin(w))}</p><div style="display:flex;gap:14px;align-items:center">${w.p ? `<span class="pic" aria-hidden="true">${w.p}</span>` : ''}<span><span class="word" lang="ar" dir="rtl" style="display:block">${esc(w.ar)}</span><span style="font-size:20px">${esc(w.he)}</span></span></div>
    ${w.x ? `<p class="soft">${w.v ? 'בהווה' : 'צורה נוספת'}: <bdi lang="ar" dir="rtl">${esc(w.x)}</bdi></p>` : ''}${literary(w)}${otherWays(w)}${tale(id)}
    <div class="two"><button class="btn" data-act="say">${icon('play')} לשמוע</button><button class="btn" data-act="slow">${icon('slow')} לאט</button></div>
    ${both ? `<div class="seg" role="group" aria-label="כיוון"><button data-act="in" aria-pressed="${!say}">להבין ${bars(level(id))}</button><button data-act="out" aria-pressed="${say}">לומר ${bars(level(lead(w).id, true))}</button></div>` : ''}
    <p>${both ? '' : `${bars(l)} `}${LEVELS[l]}${m ? `, ${comes(m)}` : ''}.${!say && h.all ? ` בתוך משפטים הבנת אותה ב-${h.ok} מתוך ${h.all}.` : ''}</p>
    <div class="two"><button class="btn small" data-act="soon" style="width:100%">${m ? 'לחזור עליה היום' : 'ללמוד אותה היום'}</button><button class="btn small" data-act="know" style="width:100%">אני יודע אותה</button></div>
    ${u.length || x ? `<div class="rows">${(x ? [x] : u).map(line).join('')}</div>` : ''}
    ${w.own || w.mine ? `<button class="btn quiet" data-act="drop">${w.own ? 'למחוק מהמאגר' : 'להוציא מהרשימה שלי'}</button>` : ''}`,
  async (a) => {
    if (a === 'in' || a === 'out') return wordSheet(id, changed, a === 'out');
    if (a === 'say' || a === 'slow') return void playItem(itemClips(w)[0], { rate: a === 'slow' ? settings.slow : 1 });
    if (a[0] === 'u') return void playItem(itemClips(x ?? u[+a.slice(1)])[0]);
    if (a === 'soon') { sooner(one, today(), say); await saveProgress(); toast(m ? 'היא תחזור היום.' : 'היא ראשונה בתור של המילים החדשות.'); }
    if (a === 'know') { know(one, undefined, undefined, say); await saveProgress(); toast('סומנה כמוכרת. היא תחזור לבדיקה בעוד כשבועיים.'); }
    if (a === 'drop') { await dropOwn(id); toast('נמחקה.'); }
    closeSheet();
    changed?.();
  });
  box.addEventListener('click', (e) => { const o = e.target.closest('[data-way]'); if (o) playItem(itemClips(bank.get(o.dataset.way))[0]); });
}

function addWord(changed) {
  const box = sheet(`<h2>מילה חדשה</h2><form class="gap-s" id="nw"><label class="field"><span>בערבית</span><input type="text" id="na" lang="ar" dir="rtl" autocomplete="off" style="font-size:22px"></label><label class="field"><span>בעברית</span><input type="text" id="nh" autocomplete="off"></label><button class="btn main" type="submit">להוסיף</button></form>`);
  $('#nw', box).onsubmit = async (e) => {
    e.preventDefault();
    const a = $('#na', box).value.trim(), h = $('#nh', box).value.trim();
    if (!/[\u0621-\u064A]/.test(a) || !/[\u05D0-\u05EA]/.test(h)) return toast('צריך מילה בערבית ופירוש בעברית.');
    const w = card(a, h), known = bank.has(w.id);
    if (!known) await addOwn([w], 'learn');
    sooner(w.id);
    await saveProgress();
    prepare();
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
      prepare();
      changed?.();
    });
  };
  f.click();
}
