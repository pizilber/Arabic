// Reading: tap a word for its meaning and sound. What he already understands comes back in Hebrew, for him to say in Arabic.
// Also the "this recording sounds wrong" sheet.
import { settings, saveSettings, progress, saveProgress, clips } from './store.js';
import { weeks, days, talks, byId, arKey, wordClip, meaning, itemClips, bare, WORD } from './content.js';
import { currentWeek, partDone, today } from './srs.js';
import { $, esc, ar, icon, fold, mixed, tappable, sheet, closeSheet, toast, trouble, when, count } from './ui.js';
import { player } from './player.js';
import { studio, dropReal } from './studio.js';
import { real } from './real.js';
import { origin, voiceOf } from './origin.js';
import { bank, idOf, level, LEVELS, sooner, card, addOwn, wordsIn, started } from './bank.js';
import { prepare } from './need.js';
import { wordRow, wordSheet, literary } from './words.js';

// 1: understood from the text alone. 0.5: he had also played the sound. 0: not yet
const mark = (id) => progress.reads[id];
// The other direction, counted apart. 1: he said it in Arabic, 0: not yet
const told = (id) => progress.tells[id];
const LONG = 9; // words. A longer sentence is too much to say from memory

// Is a sentence asked from Hebrew to Arabic on this visit? Only after he has understood it, and never the whole page:
// one half on one day and the other half on the next. What he can already say comes half as often. i: its place on the page
export function asked(x, i, understood = mark(x.id) > 0, t = today()) {
  const k = t + i;
  return settings.mixRead && understood && (x.ar.match(WORD) ?? []).length <= LONG && k % 2 === 1 && (told(x.id) !== 1 || k % 4 === 1);
}
const dot = (v) => `<i class="dot ${{ 1: 'y', 0.5: 'h', 0: 'n' }[v] ?? ''}"></i>`;

const name = (p) => `${p.whole ? 'חלק' : 'קטע'} ${p.n}`;

export function readIndex(app) {
  const part = (p) => `<a class="row" style="color:inherit;font-weight:400;text-decoration:none" href="#/read/${p.id}"><span>${name(p)}<small>${esc(p.q)}</small></span>${dot(mark(p.id))}</a>`;
  const day = (d) => {
    const m = d.s.map((x) => mark(x.id)), y = m.filter((v) => v > 0).length, h = m.filter((v) => v === 0.5).length, o = d.s.filter((x) => told(x.id) === 1).length;
    return `<a class="row" style="color:inherit;font-weight:400;text-decoration:none" href="#/read/${d.id}"><span>יום ${d.n}: ${esc(d.he)}<small>${y ? `${y} מתוך ${m.length} מובנים בקריאה${h ? `, ${h} מהם בעזרת השמיעה` : ''}${o ? `. ${count(o, 'משפט אחד', 'משפטים')} אמרת בערבית` : ''}` : `${m.length} משפטים`}</small></span>${dot(y === m.length ? (h ? 0.5 : 1) : m.includes(0) ? 0 : undefined)}</a>`;
  };
  // this week and the interview he is in are open, the others are one line each
  const now = currentWeek(), talk = talks.find((t) => t.p.some((p) => !partDone(p))) ?? talks.at(-1), rows = (l, f) => `<div class="rows">${l.map(f).join('')}</div>`;
  const others = [
    ...weeks.filter((w) => w !== now).map((w) => fold(`שבוע ${w.week}: ${w.he}`, `<div class="in"><h3>הסיפור: ${esc(w.story.he)}</h3>${rows(w.story.p, part)}<h3>המשפטים</h3>${rows(w.days, day)}</div>`)),
    ...talks.filter((t) => t !== talk).map((t) => fold(`ריאיון אמיתי: ${t.he}`, `<div class="in"><p class="soft">${esc(t.about)}</p>${rows(t.p, part)}</div>`)),
  ];
  app.innerHTML = `<h1>קריאה</h1><p class="soft">הקש על מילה כדי לראות פירוש ולשמוע אותה.${settings.mixRead ? ' משפט שכבר הבנת חוזר בעברית, ואתה אומר אותו בערבית.' : ''}</p>
    <section><h2>הסיפור: ${esc(now.story.he)}</h2>${rows(now.story.p, part)}</section>
    ${talk ? `<section><h2>ריאיון אמיתי: ${esc(talk.he)}</h2><p class="soft">${esc(talk.about)}</p>${rows(talk.p, part)}</section>` : ''}
    <section><h2>המשפטים של שבוע ${now.week}</h2>${rows(now.days, day)}</section>
    ${others.length ? `<section><h2>עוד לקריאה</h2>${others.join('')}</section>` : ''}`;
}

let running = null;
const halt = () => { running?.abort(); running = null; };

// Plays Arabic; records it first if it is not on the phone yet
export async function playItem(clip, { rate = 1, signal } = {}) {
  if (!studio.have.has(clip.key)) {
    const mine = real.has(clip.key), held = !mine && studio.over();
    if (held) { toast(`נגמרה מכסת ההקלטות להיום. ממשיך ${when(held)}.`); return false; }
    if (!navigator.onLine) { toast(trouble('net')); return false; }
    toast(mine ? 'טוען…' : 'מקליט…', 15000);
    studio.want([clip], { front: true });
    await player.until(() => studio.have.has(clip.key) || studio.stuck(clip.key), 25000, signal);
    $('#toast').hidden = true;
    const why = studio.stuck(clip.key);
    if (!studio.have.has(clip.key)) { toast(why === 'quota' ? 'נגמרה מכסת ההקלטות להיום.' : why ? trouble(why) : 'ההקלטה מתעכבת. נסה שוב עוד רגע.'); return false; }
  }
  return player.clip(clip.key, { rate: rate * settings.rate, signal });
}

export function readPage(app, id) {
  const p = byId.get(id), d = p ? null : days.find((x) => x.id === id);
  if (!p && !d) { location.hash = '#/read'; return; }
  const lines = p ? p.s : d.s;
  let open = new Set(), all = false;
  const played = new Set(); // sentences he heard on this visit, before saying whether he understood
  const list = p ? p.of.p : days, at = list.indexOf(p ?? d), nxt = list[at + 1];
  // Fixed for this visit, so that nothing turns around under his finger
  const turned = new Set(lines.filter((x, i) => asked(x, i, mark(p?.id ?? x.id) > 0)).map((x) => x.id)), shown = new Set();

  const draw = () => {
    app.innerHTML = `<div class="top"><a class="icon" href="#/read" aria-label="חזרה לקריאה" style="color:inherit">${icon('back')}</a>
      <h1 style="flex:1">${p ? `${p.whole ? 'ריאיון, ' : ''}${name(p)}` : esc(d.he)}</h1></div>
      <div class="bar" style="margin-bottom:12px"><button class="btn small" data-act="play">${icon('play')} השמעה</button>
        <button class="btn small" data-act="vowels" aria-pressed="${settings.vowels}">${settings.vowels ? 'בלי ניקוד' : 'עם ניקוד'}</button>
        ${p ? `<button class="btn small" data-act="all" aria-pressed="${all}">${all ? 'בלי פירוש' : 'עם פירוש'}</button>` : ''}</div>
      ${unknown()}
      ${p ? `<p class="src" style="margin-bottom:6px">${esc(origin(p))}</p>${story()}` : d.s.map(line).join('')}
      ${p ? question() : ''}
      ${nxt ? `<p style="margin-top:22px"><a class="btn" href="#/read/${nxt.id}">${p ? `ל${name(nxt)}` : `ל${nxt.week === d.week ? '' : `שבוע ${nxt.week.week}, `}יום ${nxt.n}`}</a></p>` : ''}`;
  };
  // words of this passage that he has not studied yet, once he uses the cards
  const unknown = () => {
    const l = started() ? [...new Set(lines.flatMap(wordsIn))].map((i) => bank.get(i)).filter((w) => !level(w.id) && w.l !== 2) : [];
    return l.length ? fold(count(l.length, 'מילה חדשה אחת כאן', 'מילים חדשות כאן'), `<div class="in"><div class="rows">${l.map((w) => wordRow(w)).join('')}</div><button class="btn small" data-act="learnall" style="width:100%">${icon('cards')} להתחיל ${l.length > 1 ? 'איתן' : 'איתה'} בכרטיסים</button></div>`) : '';
  };
  const story = () => (all
    ? p.s.map((x) => `<div class="line"><div class="text" lang="ar" dir="rtl" data-line="${x.id}">${tappable(x.ar, settings.vowels)}</div><p class="he">${esc(x.he)}</p>${x.n ? `<p class="soft">${mixed(x.n)}</p>` : ''}</div>`).join('')
    : `<div class="text" lang="ar" dir="rtl">${p.s.map((x) => (turned.has(x.id) && !shown.has(x.id) ? `<button class="turn" lang="he" data-act="turn" data-id="${x.id}">${esc(x.he)}</button>` : `<span data-line="${x.id}">${tappable(x.ar, settings.vowels)}</span>`)).join(' ')}</div>`);
  const line = (x) => (turned.has(x.id) ? back(x) : `<div class="line"><p class="src">${esc(origin(x))}</p><div class="text" lang="ar" dir="rtl" data-line="${x.id}">${tappable(x.ar, settings.vowels)}</div>
    ${open.has(x.id) ? `<p class="he">${esc(x.he)}</p><p class="soft">${mixed(x.n)}</p>` : ''}
    <div class="bar" style="margin-top:6px"><button class="btn small" data-act="one" data-id="${x.id}" aria-label="השמעה">${icon('play')}</button>
    ${open.has(x.id) ? marks(x.id) : `<button class="btn small" data-act="open" data-id="${x.id}">פירוש</button>`}</div></div>`);
  // from Hebrew to Arabic
  const back = (x) => `<div class="line"><p class="src">מעברית לערבית${shown.has(x.id) ? `. ${esc(origin(x))}` : ''}</p><p style="font-size:20px">${esc(x.he)}</p>
    ${shown.has(x.id) ? `<div class="text" lang="ar" dir="rtl" data-line="${x.id}">${tappable(x.ar, settings.vowels)}</div>${x.n ? `<p class="soft">${mixed(x.n)}</p>` : ''}
    <div class="bar" style="margin-top:6px"><button class="btn small" data-act="one" data-id="${x.id}" aria-label="השמעה">${icon('play')}</button>${tells(x.id)}</div>`
    : `<div class="bar" style="margin-top:6px"><button class="btn small" data-act="show" data-id="${x.id}">איך אומרים את זה?</button></div>`}</div>`;
  const tells = (i) => `<button class="btn small ${told(i) === 1 ? 'yes' : ''}" data-act="ty" data-id="${i}" aria-pressed="${told(i) === 1}">ידעתי לומר</button><button class="btn small ${told(i) === 0 ? 'nay' : ''}" data-act="tn" data-id="${i}" aria-pressed="${told(i) === 0}">עוד לא</button>`;
  const marks = (i) => `<button class="btn small ${mark(i) > 0 ? 'yes' : ''}" data-act="y" data-id="${i}" aria-pressed="${mark(i) > 0}">הבנתי</button>
    <button class="btn small ${mark(i) === 0 ? 'nay' : ''}" data-act="n" data-id="${i}" aria-pressed="${mark(i) === 0}">עוד לא</button>
    ${mark(i) > 0 ? `<button class="by" data-act="by" data-id="${i}" aria-label="לשנות">${dot(mark(i))} ${mark(i) === 1 ? 'מהכתוב' : 'בעזרת השמיעה'}</button>` : ''}`;
  const question = () => `<section class="gap-s" style="margin-top:20px"><h2>${esc(p.q)}</h2>${open.has('a') ? `<p>${esc(p.a)}</p><div class="bar">${marks(p.id)}</div>` : `<button class="btn" data-act="answer">להראות תשובה</button>`}</section>`;

  // A sentence of a passage that stands there in Hebrew: he says it, and then sees and hears it
  const turnSheet = (x) => {
    sheet(`<p class="src">מעברית לערבית</p><p style="font-size:22px;font-weight:700">${esc(x.he)}</p><button class="btn main" data-act="show">איך אומרים את זה?</button>`, () => {
      played.add(x.id);
      sheet(`<p class="src">${esc(origin(x))}</p><div class="text" lang="ar" dir="rtl">${esc(settings.vowels ? x.ar : bare(x.ar))}</div><p>${esc(x.he)}</p>${x.n ? `<p class="soft">${mixed(x.n)}</p>` : ''}
        <div class="two"><button class="btn small" data-act="again" style="width:100%">${icon('play')} שוב</button><button class="btn small" data-act="slow" style="width:100%">${icon('slow')} לאט</button></div>
        <div class="two"><button class="btn" data-act="no">עוד לא</button><button class="btn main" data-act="yes">ידעתי לומר</button></div>`, async (a) => {
        if (a === 'again' || a === 'slow') return void playItem(itemClips(x)[0], { rate: a === 'slow' ? settings.slow : 1 });
        progress.tells[x.id] = a === 'yes' ? 1 : 0;
        closeSheet();
        await saveProgress();
      }, () => { shown.add(x.id); keep(); });
      playItem(itemClips(x)[0]);
    });
  };
  const keep = () => { const y = scrollY; draw(); scrollTo(0, y); };

  const playAll = async () => {
    if (running) return halt();
    if (p) played.add(p.id);
    const c = (running = new AbortController());
    try {
      for (const x of lines) {
        const el = $(`[data-line="${x.id}"]`, app);
        el?.classList.add('on');
        played.add(x.id);
        const ok = await playItem(itemClips(x)[0], { signal: c.signal });
        el?.classList.remove('on');
        if (!ok) break;
      }
    } catch { app.querySelectorAll('.on').forEach((e) => e.classList.remove('on')); } finally { if (running === c) running = null; }
  };

  app.onclick = async (e) => {
    const w = e.target.closest('[data-w]');
    if (w) { halt(); return word(w, byId.get(w.closest('[data-line]').dataset.line), (x) => { played.add(x.id); if (p) played.add(p.id); }); }
    const row = e.target.closest('[data-word]');
    if (row) { halt(); return wordSheet(row.dataset.word, draw); }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id: i } = b.dataset;
    if (act === 'learnall') { app.querySelectorAll('.fold [data-word]').forEach((x) => sooner(x.dataset.word)); await saveProgress(); toast('הוספתי לתחילת התור של המילים החדשות.'); return; }
    if (act === 'turn') { halt(); return turnSheet(byId.get(i)); }
    if (act === 'play') return playAll();
    if (act === 'one') { halt(); played.add(i); return playItem(itemClips(byId.get(i))[0]); }
    if (act === 'vowels') await saveSettings({ vowels: !settings.vowels });
    if (act === 'all') all = !all;
    if (act === 'open') open.add(i);
    if (act === 'show') { shown.add(i); played.add(i); keep(); return void playItem(itemClips(byId.get(i))[0]); }
    if (act === 'ty' || act === 'tn') {
      const v = act === 'ty' ? 1 : 0;
      if (told(i) === v) delete progress.tells[i]; else progress.tells[i] = v;
      await saveProgress();
    }
    if (act === 'answer') open.add('a');
    if (act === 'y' || act === 'n') {
      if (act === 'y' ? mark(i) > 0 : mark(i) === 0) delete progress.reads[i]; else progress.reads[i] = act === 'n' ? 0 : played.has(i) ? 0.5 : 1;
      await saveProgress();
    }
    if (act === 'by') { progress.reads[i] = mark(i) === 1 ? 0.5 : 1; await saveProgress(); }
    keep();
  };
  draw();
  return halt;
}

// The other words of the passage are recorded in the same request, so the next taps are instant
function neighbours(token, item) {
  const first = wordClip(token);
  if (real.has(first.key)) return [first]; // comes with the app
  const lines = (item.part ?? item.day).s, seen = new Set([first.text]), out = [];
  for (const t of [...item.ar.matchAll(WORD), ...lines.flatMap((x) => [...x.ar.matchAll(WORD)])].map((m) => m[0])) {
    const c = wordClip(t);
    if (!seen.has(c.text) && c.text.length > 1) { seen.add(c.text); out.push(c); }
  }
  return [first, ...studio.missing(out).filter((c) => !real.has(c.key)).slice(0, 9)];
}

function word(el, item, heard) {
  const t = el.dataset.w, id = idOf(t), known = id && progress.words[id];
  el.classList.add('on');
  sheet(`<p class="src">הקול: ${esc(voiceOf({ ar: t }))}</p><div class="word" lang="ar" dir="rtl">${esc(t)}</div><p style="font-size:20px">${mixed(meaning(t) || 'אין פירוש שמור למילה הזאת.')}</p>${literary(bank.get(id))}
    <div class="two"><button class="btn" data-act="w">${icon('play')} המילה</button><button class="btn" data-act="s">${icon('play')} המשפט</button></div>
    <button class="btn small" data-act="learn" style="width:100%">${icon('cards')} ${known ? `${LEVELS[level(id)]}. לחזור עליה היום` : 'ללמוד את המילה'}</button>
    <div id="more"><button class="btn quiet" data-act="he">פירוש המשפט</button></div>`,
  async (a) => {
    if (a === 'w') {
      const list = neighbours(t, item), { key } = list[0];
      if (!studio.have.has(key) && (real.has(key) || !studio.over())) studio.want(list, { front: true });
      playItem(list[0]);
    }
    if (a === 's') { heard(item); playItem(itemClips(item)[0]); }
    if (a === 'he') $('#more').innerHTML = `<p>${esc(item.he)}</p>`;
    if (a === 'learn') {
      const own = id ? null : card(t, meaning(t).replace(/\s*\([^)]*\)/g, '').split('. ')[0]);
      if (own?.he) await addOwn([own], 'learn');
      if (id || own.he) { sooner(id ?? own.id); await saveProgress(); prepare(); toast(known ? 'היא תחזור היום בכרטיסים.' : 'היא ראשונה בתור של המילים החדשות.'); }
      closeSheet();
    }
  }, () => el.classList.remove('on'));
}

// ---------- a recording sounds wrong ----------
export async function soundsWrong(item) {
  if (!item || item.kind === 'p') { toast('אפשר לתקן משפט בודד במסך הקריאה.'); return; }
  const key = arKey(item), old = await clips.get(key);
  if (!old) return;
  if (old.real) {
    sheet(`<h2>זו הקלטה של ${esc(real.get(key)?.he ?? 'דובר אמיתי')}</h2>${ar(item.ar)}<p>אם היא לא ברורה, Google יכול להקליט את המשפט במקומה.</p>
      <div class="two"><button class="btn" data-act="old">${icon('play')} להשמיע שוב</button><button class="btn main" data-act="google">לעבור ל-Google</button></div>`, async (a) => {
      if (a === 'old') player.blob(old.wav, { rate: settings.rate });
      if (a === 'google') { closeSheet(); await dropReal(key); playItem(itemClips(item)[0]).catch(() => {}); }
    });
    return;
  }
  let take = null;
  const box = sheet(`<h2>ההקלטה נשמעת לא נכון?</h2>${ar(item.ar)}
    <label class="field"><span>הטקסט שנשלח להקלטה</span><input type="text" lang="ar" dir="rtl" id="say" value="${esc(old.say)}" style="font-size:22px"></label>
    <p class="soft">אפשר להקליט שוב כמו שזה, להוסיף ניקוד, או לשנות את הכתיב לפי השמיעה.</p>
    <div class="two"><button class="btn small" data-act="vowels" style="width:100%">להוסיף ניקוד</button><button class="btn small" data-act="old" style="width:100%">${icon('play')} ההקלטה עכשיו</button></div>
    <button class="btn main" data-act="rec">להקליט מחדש</button><div id="cmp" hidden class="gap-s"></div>`,
  async (a, b) => {
    if (a === 'vowels') $('#say').value = item.ar;
    if (a === 'old') player.blob(old.wav, { rate: settings.rate });
    if (a === 'new') player.blob(take.wav, { rate: settings.rate });
    if (a === 'keep') { await studio.keep(take); closeSheet(); toast('ההקלטה החדשה נשמרה.'); }
    if (a === 'rec') {
      b.disabled = true;
      b.textContent = 'מקליט…';
      try {
        take = await studio.retake(key, $('#say', box).value.trim() || old.say);
        const c = $('#cmp', box);
        c.hidden = false;
        c.innerHTML = `<div class="two"><button class="btn" data-act="new">${icon('play')} החדשה</button><button class="btn" data-act="old">${icon('play')} הקודמת</button></div>
          <div class="two"><button class="btn main" data-act="keep">לשמור את החדשה</button><button class="btn" data-act="close">להשאיר את הקודמת</button></div>`;
        b.classList.remove('main');
        player.blob(take.wav, { rate: settings.rate });
      } catch (e) { toast(trouble(e.kind)); }
      b.disabled = false;
      b.textContent = 'להקליט שוב';
    }
  });
}
