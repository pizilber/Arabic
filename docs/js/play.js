// The session screen: a blank tile that fills in once you have answered.
import { settings } from './store.js';
import { Session } from './session.js';
import { $, esc, ar, icon, star, sheet, closeSheet, toast, trouble, count } from './ui.js';
import { arKey } from './content.js';
import { origin } from './origin.js';
import { player } from './player.js';
import { soundsWrong } from './reader.js';

const WHAT = { drill: 'מילה', review: 'חזרה', new: 'משפט חדש', retry: 'עוד סיבוב', story: 'סיפור', talk: 'ריאיון אמיתי' };

export let session = null;

export function begin(plan, leave) {
  session = new Session(plan);
  const s = session, app = $('#app');
  document.body.classList.add('full');
  app.innerHTML = `<div class="top"><button class="icon" data-k="stop" aria-label="לסיים">${icon('close')}</button>
    <div class="prog"><div class="meter"><i style="width:0"></i></div><span class="soft" id="pos"></span></div>
    <button class="icon" data-k="toggle" aria-label="לעצור או להמשיך" id="tog">${icon('pause')}</button></div>
    <div class="stage" id="stage"><div class="sign"><div class="in" id="face"></div></div><div class="under"><button class="icon prev" data-k="back" aria-label="למשפט הקודם" hidden>${icon('prev')}</button><div class="status" id="status" aria-live="polite"></div><button class="icon flag" data-k="wrong" aria-label="ההקלטה נשמעת לא נכון" hidden>${icon('flag')}</button></div></div>
    <div class="keys five" id="keys"></div>`;
  let sig = '';
  const draw = () => {
    const v = s.view;
    if (v.phase === 'done') return finish(s, leave);
    const it = v.item, stage = $('#stage'), phase = v.paused ? 'wait' : v.phase === 'intro' || v.phase === 'ask' ? 'play' : v.phase === 'start' ? 'wait' : v.phase;
    if (!stage) return;
    stage.className = `stage ${phase}`;
    $('.sign', stage).className = `sign ${v.phase === 'listen' && !v.paused ? 't' : v.shown && v.result?.score === 0 ? 'r' : v.shown && v.result?.score >= 1.5 ? 't' : ''}`;
    $('.meter i').style.width = `${v.total ? (100 * Math.max(0, v.at - (v.phase === 'intro' ? 0 : 1))) / v.total : 0}%`;
    $('#pos').textContent = v.at ? `${v.at} מתוך ${v.total}` : '';
    $('#tog').innerHTML = icon(v.paused ? 'play' : 'pause');
    const face = faceOf(v);
    if (face !== sig) { $('#face').innerHTML = sig = face; $('#face').scrollTop = 0; }
    $('#status').innerHTML = statusOf(v);
    const keys = keysOf(v);
    if ($('#keys').dataset.sig !== keys) { $('#keys').dataset.sig = keys; $('#keys').innerHTML = keys; }
    $('.flag', stage).hidden = !v.shown || !!v.reply || it?.kind === 'p';
    $('.prev', stage).hidden = !it || v.at < 2 || it.kind === 'p';
  };
  s.addEventListener('view', draw);
  s.addEventListener('level', (e) => $('#stage')?.style.setProperty('--l', e.detail.s ? Math.min(1, 0.25 + e.detail.l * 7) : Math.min(0.25, e.detail.l * 4)));
  app.onclick = (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const k = b.dataset.k;
    if (k === 'wrong') { s.do('pause'); return soundsWrong(s.view.item); }
    if (k === 'stop') return confirmStop(s);
    s.do(k);
  };
  draw();
  s.start().catch((e) => { console.error(e); toast('משהו השתבש. הפרטים ביומן התקלות.'); leave(); });
}

function confirmStop(s) {
  if (s.view.phase === 'done') return;
  s.do('pause');
  sheet(`<h2>לסיים עכשיו?</h2><p>מה שכבר עברת נשמר, ומה שנשאר יחכה לפעם הבאה.</p><div class="two"><button class="btn main" data-act="go">להמשיך</button><button class="btn" data-act="end">לסיים</button></div>`,
    (a) => { closeSheet(); s.do(a === 'end' ? 'stop' : 'resume'); });
}

// The source stands above the piece, also while he is still listening
const faceOf = (v) => (v.item && !v.reply ? `<p class="src">${esc(origin(v.item))}</p>` : '') + inside(v);
function inside(v) {
  if (v.reply) return `<p class="soft">${esc(v.reply.q)}</p>${v.reply.parts.map((p) => (p.lang === 'ar' ? ar(p.text) : `<p class="he">${esc(p.text)}</p>`)).join('')}`;
  const it = v.item;
  if (!it) return v.phase === 'intro' ? `<h2>${esc(v.intro)}</h2>` : star;
  if (v.phase === 'think' && v.heard?.length) return `${star}<p class="said">שמעתי: ${v.heard.map(esc).join('<br>או: ')}</p>`;
  if (!v.shown) return v.phase === 'ask' || (it.kind === 'p' && v.phase === 'listen') ? `${star}<p class="he">${esc(it.q)}</p>` : star;
  if (it.kind === 'p') {
    if (v.line >= 0) return `${ar(it.s[v.line].ar)}<p class="he">${esc(it.s[v.line].he)}</p>`;
    return `<p class="soft">${esc(it.q)}</p><p class="he"><b>${esc(it.a)}</b></p>${said(v)}`;
  }
  return `${ar(it.ar)}<p class="he">${esc(it.he)}</p>${said(v)}${it.f && it.kind === 's' ? `<div class="focus">${it.f.map((f) => `<span><bdi lang="ar">${esc(f.ar)}</bdi> ${esc(f.he)}</span>`).join('')}</div>` : ''}`;
}
const said = (v) => `${v.result?.say ? `<p class="say">${esc(v.result.say)}</p>` : ''}${v.result?.heard ? `<p class="said">אמרת: ${esc(v.result.heard)}</p>` : ''}`;

function statusOf(v) {
  if (v.paused) return `<b>בהפסקה</b><span class="soft">הקש על כל כפתור כדי להמשיך</span>`;
  const sub = v.trouble ? `<span class="red">${esc(trouble(v.trouble))}</span>` : v.type ? `<span class="soft">${WHAT[v.type]}</span>` : '';
  const main = {
    start: 'מתחילים', intro: '', play: v.rate < 1 ? 'לאט' : 'תקשיב', ask: 'השאלה', wait: 'מה הבנת?', think: 'בודק',
    listen: v.extra ? 'שאלה? דבר עכשיו' : v.item?.kind === 'p' ? 'דבר: מה התשובה?' : 'דבר: מה הבנת?',
    tell: v.reply ? '' : { 2: 'נכון', 1.5: 'נכון', 1: 'חלקית', 0: v.result?.kind === 'dont_know' ? 'זה הפירוש' : 'לא בדיוק' }[v.result?.score] ?? 'זה הפירוש',
  }[v.phase] ?? '';
  return `<b>${main}</b>${sub}`;
}

function keysOf(v) {
  const k = (id, ic, t, c = '') => `<button data-k="${id}" class="${c}">${icon(ic)}<span>${t}</span></button>`;
  if (!v.voice) return k('again', 'again', 'שוב') + k('slow', 'slow', 'לאט') + k('translate', 'text', 'פירוש') + k('miss', 'no', 'עוד לא', 'n') + k('got', 'yes', 'הבנתי', 'y');
  const over = v.shown && !v.reply && v.result && v.result.score !== null;
  return k('again', 'again', 'שוב') + k('slow', 'slow', 'לאט') + (over ? (v.result.score < 1.5 ? k('got', 'yes', 'צדקתי', 'y') : k('miss', 'no', 'טעיתי', 'n')) : k('translate', 'text', 'פירוש')) + k('ask', 'ask', 'שאלה') + k('next', 'next', 'הבא');
}

function finish(s, leave) {
  const app = $('#app');
  document.body.classList.remove('full');
  const all = [...s.scores].filter(([it]) => it.kind !== 'p'), judged = all.filter(([, v]) => v !== null), good = judged.filter(([, v]) => v === 2).length;
  const missed = judged.filter(([, v]) => v < 1.5).map(([it]) => it);
  app.innerHTML = `<div class="gap"><h1>${s.finished ? 'סיימת להיום' : 'עצרת באמצע'}</h1>
    ${judged.length ? `<p>הבנת ${good} מתוך ${judged.length} בשמיעה ראשונה.</p>` : all.length ? `<p>שמעת ${count(all.length, 'פריט אחד', 'פריטים')}.</p>` : '<p>עוד לא עברת על אף משפט.</p>'}
    ${missed.length ? `<section><h2>חוזר בפעם הבאה</h2><div class="rows">${missed.map((it) => `<button class="row" data-play="${it.id}"><span>${ar(it.ar)}<small>${esc(it.he)}</small></span>${icon('play')}</button>`).join('')}</div></section>` : ''}
    <button class="btn main" data-leave>חזרה למסך הראשי</button></div>`;
  app.onclick = (e) => {
    const p = e.target.closest('[data-play]');
    if (p) player.clip(arKey(missed.find((x) => x.id === p.dataset.play)), { rate: settings.rate });
    if (e.target.closest('[data-leave]')) leave();
  };
  session = null;
}
export const inSession = () => !!session;
export const askStop = () => session && confirmStop(session);
