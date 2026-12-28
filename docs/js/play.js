// The session screen: a blank tile that fills in once you have answered.
import { settings, progress } from './store.js';
import { Session } from './session.js';
import { $, esc, ar, icon, star, toast, trouble, count } from './ui.js';
import { arKey } from './content.js';
import { origin } from './origin.js';
import { bank, example, ways, hint } from './bank.js';
import { today, within } from './srs.js';
import { wordRow, wordSheet, otherWays } from './words.js';
import { player } from './player.js';
import { soundsWrong } from './reader.js';

const WHAT = { words: 'מילה מהמאגר', drill: 'מילה', review: 'חזרה', new: 'משפט חדש', grow: 'משפט ארוך יותר', retry: 'עוד סיבוב', story: 'סיפור' };
// After a lesson that has shown that he is ready for longer sentences
const longer = (n) => (n > 9 ? 'מהפעם הבאה יבואו משפטים בכל אורך, וגם קטעים מהסיפור.' : `מהפעם הבאה יבואו גם משפטים של ${n} מילים.`);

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
    if (v.phase === 'done') return s.quit ? out(s, leave) : finish(s, leave);
    const it = v.item, stage = $('#stage'), phase = v.paused ? 'wait' : v.phase === 'intro' || v.phase === 'ask' ? 'play' : v.phase === 'start' ? 'wait' : v.phase;
    if (!stage) return;
    stage.className = `stage ${phase}`;
    $('.sign', stage).className = `sign ${(v.phase === 'listen' || v.phase === 'mark') && !v.paused ? 't' : v.shown && v.result?.score === 0 ? 'r' : v.shown && v.result?.score >= 1.5 ? 't' : ''}`;
    $('.meter i').style.width = `${v.total ? (100 * Math.max(0, v.at - (v.phase === 'intro' ? 0 : 1))) / v.total : 0}%`;
    $('#pos').textContent = v.at ? `${v.at} מתוך ${v.total}` : '';
    $('#tog').innerHTML = icon(v.paused ? 'play' : 'pause');
    const face = faceOf(v);
    if (face !== sig) { $('#face').innerHTML = sig = face; $('#face').scrollTop = 0; }
    $('#status').innerHTML = statusOf(v);
    const keys = keysOf(v);
    if ($('#keys').dataset.sig !== keys) { $('#keys').dataset.sig = keys; $('#keys').innerHTML = keys; $('#keys').className = `keys five ${it?.kind === 'o' ? 'say' : ''}`; }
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
    if (k === 'stop') return quit();
    s.do(k);
  };
  draw();
  s.start().catch((e) => { console.error(e); toast('משהו השתבש. הפרטים ביומן התקלות.'); leave(); });
}

// The X, or the phone's back button. Everything he has done is saved, so there is nothing to ask
export function quit() {
  if (!session || session.view.phase === 'done') return;
  session.quit = true;
  session.do('stop');
}
function out(s, leave) {
  document.body.classList.remove('full');
  session = null;
  if (s.scores.size) toast(`נשמר. אפשר להמשיך מכאן בכל זמן.${s.longer ? ` ${longer(s.longer)}` : ''}`);
  leave();
}

// The source stands above the piece, also while he is still listening
const faceOf = (v) => (v.item && !v.reply && (v.shown || v.item.kind !== 'o') ? `<p class="src">${esc(origin(v.item))}</p>` : '') + inside(v);
function inside(v) {
  if (v.reply) return `<p class="soft">${esc(v.reply.q)}</p>${v.reply.parts.map((p) => (p.lang === 'ar' ? ar(p.text) : `<p class="he">${esc(p.text)}</p>`)).join('')}`;
  const it = v.item;
  if (!it) return v.phase === 'intro' ? `<h2>${esc(v.intro)}</h2>` : star;
  if (v.phase === 'think' && v.heard?.length) return `${star}<p class="said">שמעתי: ${v.heard.map(esc).join('<br>או: ')}</p>`;
  if (!v.shown && it.kind !== 'o') return v.phase === 'ask' || (it.kind === 'p' && v.phase === 'listen') ? `${star}<p class="he">${esc(it.q)}</p>` : star;
  if (it.kind === 'p') {
    if (v.line >= 0) return `${ar(it.s[v.line].ar)}<p class="he">${esc(it.s[v.line].he)}</p>`;
    return `<p class="soft">${esc(it.q)}</p><p class="he"><b>${esc(it.a)}</b></p>${said(v)}`;
  }
  if (it.kind === 'o') {
    if (!v.shown) return `${it.p ? `<div class="pic" aria-hidden="true">${it.p}</div>` : ''}<p class="asked">${esc(it.he)}</p>${hint(it.w) ? `<p class="soft">${esc(hint(it.w))}</p>` : ''}${ways(it.w).length > 1 ? '<p class="soft">יש יותר ממילה אחת. מספיקה אחת.</p>' : ''}`;
    return `${ar(it.ar)}<p class="he">${esc(it.he)}</p>${otherWays(it.w)}`;
  }
  if (it.kind === 'v') {
    const x = example(it);
    return `${it.p ? `<div class="pic" aria-hidden="true">${it.p}</div>` : ''}${ar(it.ar)}<p class="he">${esc(it.he)}</p>${said(v)}${x && within(x) ? `<div class="focus"><span>${ar(x.ar)}${esc(x.he)}</span></div>` : ''}`;
  }
  return `${ar(it.ar)}<p class="he">${esc(it.he)}</p>${said(v)}${it.f && it.kind === 's' ? `<div class="focus">${it.f.map((f) => `<span><bdi lang="ar">${esc(f.ar)}</bdi> ${esc(f.he)}</span>`).join('')}</div>` : ''}`;
}
const said = (v) => `${v.result?.say ? `<p class="say">${esc(v.result.say)}</p>` : ''}${v.result?.heard ? `<p class="said">אמרת: ${esc(v.result.heard)}</p>` : ''}`;

function statusOf(v) {
  if (v.paused) return `<b>בהפסקה</b><span class="soft">הקש על כל כפתור כדי להמשיך</span>`;
  const sub = v.trouble ? `<span class="red">${esc(trouble(v.trouble))}</span>` : v.type ? `<span class="soft">${v.item?.kind === 'o' ? 'מעברית לערבית' : WHAT[v.type]}</span>` : '';
  const say = v.item?.kind === 'o', main = {
    start: 'מתחילים', intro: '', play: say ? 'איך אומרים?' : v.rate < 1 ? 'לאט' : 'תקשיב', ask: 'השאלה', wait: say ? 'תגיד בערבית' : 'מה הבנת?', mark: 'ידעת? תגיד כן או לא', think: 'בודק',
    listen: v.extra ? 'שאלה? דבר עכשיו' : say ? 'תגיד בערבית' : v.item?.kind === 'p' ? 'דבר: מה התשובה?' : 'דבר: מה הבנת?',
    tell: v.reply ? '' : say ? { 2: 'ידעת', 0: 'עוד לא' }[v.result?.score] ?? 'כך אומרים' : { 2: 'נכון', 1.5: 'נכון', 1: 'חלקית', 0: v.result?.kind === 'dont_know' ? 'זה הפירוש' : 'לא בדיוק' }[v.result?.score] ?? 'זה הפירוש',
  }[v.phase] ?? '';
  return `<b>${main}</b>${sub}`;
}

function keysOf(v) {
  const k = (id, ic, t, c = '') => `<button data-k="${id}" class="${c}">${icon(ic)}<span>${t}</span></button>`;
  if (v.item?.kind === 'o') return k('again', 'again', 'שוב') + k('slow', 'slow', 'לאט') + k('translate', 'text', 'לגלות') + k('miss', 'no', 'לא ידעתי', 'n') + k('got', 'yes', 'ידעתי', 'y');
  if (!v.voice) return k('again', 'again', 'שוב') + k('slow', 'slow', 'לאט') + k('translate', 'text', 'פירוש') + k('miss', 'no', 'עוד לא', 'n') + k('got', 'yes', 'הבנתי', 'y');
  const over = v.shown && !v.reply && v.result && v.result.score !== null;
  return k('again', 'again', 'שוב') + k('slow', 'slow', 'לאט') + (over ? (v.result.score < 1.5 ? k('got', 'yes', 'צדקתי', 'y') : k('miss', 'no', 'טעיתי', 'n')) : k('translate', 'text', 'פירוש')) + k('ask', 'ask', 'שאלה') + k('next', 'next', 'הבא');
}

function finish(s, leave) {
  const app = $('#app'), word = (it) => it.kind === 'v' || it.kind === 'o';
  document.body.classList.remove('full');
  const every = [...s.scores].filter(([it]) => it.kind !== 'p'), all = every.filter(([it]) => !word(it)), judged = all.filter(([, v]) => v !== null), good = judged.filter(([, v]) => v === 2).length;
  const missed = judged.filter(([, v]) => v < 1.5).map(([it]) => it), cards = every.filter(([it, v]) => word(it) && v !== null), lost = cards.filter(([, v]) => v < 1.5).map(([it]) => it);
  // a word that is new today was not forgotten
  const isNew = (x) => (x.kind === 'o' ? progress.say : progress.words)[x.id]?.first === today(), old = cards.filter(([it]) => !isNew(it)).length, gone = lost.filter((x) => !isNew(x)), fresh = lost.filter(isNew), only = s.plan.steps.every((x) => x.type === 'words');
  const later = [...new Set([...s.words].map((id) => bank.get(id)))].filter((w) => w && !lost.includes(w)), rows = (l) => l.map((x) => wordRow(x.w ?? x, x.kind === 'o')).join('');
  app.innerHTML = `<div class="gap"><h1>${s.finished ? (only ? 'סיימת סיבוב' : 'סיימת להיום') : 'עצרת באמצע'}</h1>
    ${judged.length ? `<p>הבנת ${good} מתוך ${judged.length} בשמיעה ראשונה.</p>` : all.length ? `<p>שמעת ${count(all.length, 'פריט אחד', 'פריטים')}.</p>` : every.length ? '' : '<p>עוד לא עברת על אף משפט.</p>'}
    ${old ? `<p>זכרת ${old - gone.length} מתוך ${count(old, 'מילה אחת', 'מילים')}.</p>` : ''}${fresh.length ? `<p>${count(fresh.length, 'מילה חדשה אחת', 'מילים חדשות')}.</p>` : ''}
    ${s.longer ? `<p><b>${longer(s.longer)}</b></p>` : ''}
    ${missed.length ? `<section><h2>חוזר בפעם הבאה</h2><div class="rows">${missed.map((it) => `<button class="row" data-play="${it.id}"><span>${ar(it.ar)}<small>${esc(it.he)}</small></span>${icon('play')}</button>`).join('')}</div></section>` : ''}
    ${gone.length ? `<section><h2>מילים שלא זכרת</h2><div class="rows">${rows(gone)}</div></section>` : ''}
    ${fresh.length ? `<section><h2>מילים חדשות</h2><div class="rows">${rows(fresh)}</div></section>` : ''}
    ${later.length ? `<section><h2>מילים שהתפספסו במשפטים</h2><p class="soft">הן מחכות לך בכרטיסים של היום.</p><div class="rows">${rows(later)}</div></section>` : ''}
    <button class="btn main" data-leave>${only ? 'חזרה למילים' : 'חזרה למסך הראשי'}</button></div>`;
  app.onclick = (e) => {
    const p = e.target.closest('[data-play]');
    if (p) player.clip(arKey(missed.find((x) => x.id === p.dataset.play)), { rate: settings.rate });
    const w = e.target.closest('[data-word]');
    if (w) wordSheet(w.dataset.word);
    if (e.target.closest('[data-leave]')) leave();
  };
  session = null;
}
export const inSession = () => !!session;
