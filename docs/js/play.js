// The session screen: a blank tile that fills in once you have answered.
import { settings, progress } from './store.js';
import { Session } from './session.js';
import { $, esc, ar, icon, star, tappable, toast, trouble, count } from './ui.js';
import { arKey } from './content.js';
import { origin } from './origin.js';
import { example, ways, hint } from './bank.js';
import { today, within } from './srs.js';
import { wordRow, wordSheet, otherWays } from './words.js';
import { player } from './player.js';
import { soundsWrong, wordTap } from './reader.js';
import { WORDS } from './ear.js';

const WHAT = { words: 'מילה מהמאגר', drill: 'מילה', review: 'חזרה', new: 'משפט חדש', grow: 'משפט ארוך יותר', retry: 'עוד סיבוב', story: 'סיפור' };
// After a lesson that has shown that he is ready for longer sentences
const longer = (n) => (n > 9 ? 'מהפעם הבאה יבואו משפטים בכל אורך, וגם קטעים מהסיפור.' : `מהפעם הבאה יבואו גם משפטים של ${n} מילים.`);

export let session = null;

export function begin(plan, leave) {
  session = new Session(plan);
  const s = session, app = $('#app');
  document.body.classList.add('full');
  app.innerHTML = `<div class="top"><button class="icon" data-k="quit" aria-label="לסיים">${icon('close')}</button>
    <div class="prog"><div class="meter"><i style="width:0"></i></div><span class="soft" id="pos"></span></div>
    <button class="icon" data-k="slow" aria-label="לשמוע לאט">${icon('slow')}</button></div>
    <div class="stage" id="stage"><div class="sign"><div class="in" id="face"></div></div><div class="under"><button class="icon prev" data-k="back" aria-label="למשפט הקודם" hidden>${icon('prev')}</button><div class="status" id="status" aria-live="polite"></div><button class="icon flag" data-k="flag" aria-label="ההקלטה נשמעת לא נכון" hidden>${icon('flag')}</button></div></div>
    <div class="cmds" id="keys"></div>`;
  let sig = '', word = '', wordT = 0;
  const draw = () => {
    const v = s.view;
    if (v.phase === 'done') return s.quit ? out(s, leave) : finish(s, leave);
    const it = v.item, stage = $('#stage'), phase = v.paused ? 'wait' : { intro: 'play', ask: 'play', start: 'wait', wait: v.voice ? 'listen' : 'wait', mark: v.voice ? 'listen' : 'wait' }[v.phase] ?? v.phase;
    if (!stage) return;
    stage.className = `stage ${phase}`;
    $('.sign', stage).className = `sign ${v.shown && v.score === 0 ? 'r' : (v.shown && v.score >= 1.5) || (phase === 'listen' && !v.shown) ? 't' : ''}`;
    $('.meter i').style.width = `${v.total ? (100 * Math.max(0, v.at - (v.phase === 'intro' ? 0 : 1))) / v.total : 0}%`;
    $('#pos').textContent = v.at ? `${v.at} מתוך ${v.total}` : '';
    const face = faceOf(v);
    if (face !== sig) { $('#face').innerHTML = sig = face; $('#face').scrollTop = 0; }
    $('#status').innerHTML = word || statusOf(v, s.mine);
    const keys = keysOf(v, s.mine);
    if ($('#keys').dataset.sig !== keys) { $('#keys').dataset.sig = keys; $('#keys').innerHTML = keys; }
    $('.flag', stage).hidden = !v.shown || !!v.reply || it?.kind === 'p';
    $('.prev', stage).hidden = !it || v.at < 2 || it.kind === 'p' || v.paused;
    $('.top [data-k=slow]', app).style.visibility = it && !v.paused && it.kind !== 'p' && (it.kind !== 'o' || v.shown) ? '' : 'hidden';
  };
  s.addEventListener('view', draw);
  s.addEventListener('level', (e) => $('#stage')?.style.setProperty('--l', e.detail.s ? Math.min(1, 0.25 + e.detail.l * 7) : Math.min(0.25, e.detail.l * 4)));
  // what was heard, for a moment
  s.addEventListener('word', (e) => {
    const w = WORDS.find((x) => x.id === e.detail);
    word = w ? `<b class="turq">${esc(w.he)}</b>` : '<b>לא בטוח ששמעתי</b><span class="soft">אפשר להגיד שוב, או להקיש</span>';
    clearTimeout(wordT);
    wordT = setTimeout(() => { word = ''; if (session === s) draw(); }, w ? 700 : 2200);
    draw();
  });
  app.onclick = (e) => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    const k = b.dataset.k;
    if (k === 'flag') { s.do('stop'); return soundsWrong(s.view.item); }
    if (k === 'quit') return quit();
    s.do(k);
  };
  draw();
  s.start().catch((e) => { console.error(e); toast('משהו השתבש. הפרטים ביומן התקלות.'); leave(); });
}

// The X, or the phone's back button. Everything he has done is saved, so there is nothing to ask
export function quit() {
  if (!session || session.view.phase === 'done') return;
  session.quit = true;
  session.do('quit');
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
  if (v.phase === 'think') return `${star}${v.heard?.length ? `<p class="said">שמעתי: ${v.heard.map(esc).join('<br>או: ')}</p>` : ''}`;
  if (!v.shown && it.kind !== 'o') return it.kind === 'p' && v.phase !== 'play' ? `${star}<p class="he">${esc(it.q)}</p>` : star;
  if (it.kind === 'p') {
    if (v.line >= 0) return `${ar(it.s[v.line].ar)}<p class="he">${esc(it.s[v.line].he)}</p>`;
    return `<p class="soft">${esc(it.q)}</p><p class="he"><b>${esc(it.a)}</b></p>`;
  }
  if (it.kind === 'o') {
    if (!v.shown) return `${it.p ? `<div class="pic" aria-hidden="true">${it.p}</div>` : ''}<p class="asked">${esc(it.he)}</p>${hint(it.w) ? `<p class="soft">${esc(hint(it.w))}</p>` : ''}${ways(it.w).length > 1 ? '<p class="soft">יש יותר ממילה אחת. מספיקה אחת.</p>' : ''}`;
    return `${ar(it.ar)}<p class="he">${esc(it.he)}</p>${otherWays(it.w)}`;
  }
  if (it.kind === 'v') {
    const x = example(it);
    return `${it.p ? `<div class="pic" aria-hidden="true">${it.p}</div>` : ''}${ar(it.ar)}<p class="he">${esc(it.he)}</p>${x && within(x) ? `<div class="focus"><span>${ar(x.ar)}${esc(x.he)}</span></div>` : ''}`;
  }
  return `${ar(it.ar)}<p class="he">${esc(it.he)}</p>${it.f && it.kind === 's' ? `<div class="focus">${it.f.map((f) => `<span><bdi lang="ar">${esc(f.ar)}</bdi> ${esc(f.he)}</span>`).join('')}</div>` : ''}`;
}

// mine: at his own pace
function statusOf(v, mine) {
  const say = v.item?.kind === 'o', p = v.item?.kind === 'p', soft = (t) => `<span class="soft">${t}</span>`;
  if (v.paused) return `<b>בהפסקה</b>${soft(v.voice ? 'תגיד "המשך" כשתרצה' : 'הקש "המשך" כשתרצה')}`;
  const what = v.type ? soft(say ? 'מעברית לערבית' : WHAT[v.type]) : '';
  const [main, sub] = {
    start: ['מתחילים', ''], intro: ['', ''], play: [say ? 'איך אומרים?' : v.rate < 1 ? 'לאט' : 'תקשיב', what], ask: ['השאלה', what],
    wait: [say ? 'איך אומרים?' : p ? 'מה התשובה?' : 'מה הבנת?', mine ? soft(v.voice ? 'אוקיי, שוב או עצור' : 'הקש "אוקיי" כדי לשמוע את התשובה') : what],
    tell: [v.reply ? '' : say ? 'כך אומרים' : p ? 'זו התשובה' : 'זה הפירוש', what], mark: ['צדקת?', soft('צדקתי, בערך או טעיתי')], listen: ['דבר, מה השאלה?', ''], think: ['חושב', ''],
  }[v.phase] ?? ['', ''];
  return `<b>${main}</b>${v.trouble ? `<span class="red">${esc(trouble(v.trouble))}</span>` : sub}`;
}

// Every word that he can say is a button with the same name
function keysOf(v, mine) {
  const k = (id, ic, t, c = '') => `<button data-k="${id}" class="${c}">${ic ? icon(ic) : ''}<span>${t}</span></button>`, row = (c, ...b) => `<div class="${c}">${b.join('')}</div>`;
  if (v.paused) return row('one tall', k('go', 'play', 'המשך', 'main'));
  if (!v.item) return row('one', k('stop', 'pause', 'עצור'));
  const marks = row('three', k('right', 'yes', 'צדקתי', 'y'), k('almost', 'almost', 'בערך'), k('wrong', 'no', 'טעיתי', 'n'));
  return row('three low', k('again', 'again', 'שוב'), k('stop', 'pause', 'עצור'), k('ask', 'ask', 'שאלה')) + (v.stage !== 'ask' ? marks : (mine ? '' : marks) + row('one', k('okay', 'text', 'אוקיי', 'main')));
}

function finish(s, leave) {
  const app = $('#app'), word = (it) => it.kind === 'v' || it.kind === 'o';
  document.body.classList.remove('full');
  const every = [...s.scores].filter(([it]) => it.kind !== 'p'), all = every.filter(([it]) => !word(it)), judged = all.filter(([, v]) => v !== null), good = judged.filter(([, v]) => v === 2).length;
  const missed = judged.filter(([, v]) => v < 1.5).map(([it]) => it), cards = every.filter(([it, v]) => word(it) && v !== null), lost = cards.filter(([, v]) => v < 1.5).map(([it]) => it);
  // a word that is new today was not forgotten
  const isNew = (x) => (x.kind === 'o' ? progress.say : progress.words)[x.id]?.first === today(), old = cards.filter(([it]) => !isNew(it)).length, gone = lost.filter((x) => !isNew(x)), fresh = lost.filter(isNew), only = s.plan.steps.every((x) => x.type === 'words');
  const rows = (l) => l.map((x) => wordRow(x.w ?? x, x.kind === 'o')).join('');
  app.innerHTML = `<div class="gap"><h1>${s.finished ? (only ? 'סיימת סיבוב' : 'סיימת להיום') : 'עצרת באמצע'}</h1>
    ${judged.length ? `<p>הבנת ${good} מתוך ${judged.length} בשמיעה ראשונה.</p>` : all.length ? `<p>שמעת ${count(all.length, 'פריט אחד', 'פריטים')}.</p>` : every.length ? '' : '<p>עוד לא עברת על אף משפט.</p>'}
    ${old ? `<p>זכרת ${old - gone.length} מתוך ${count(old, 'מילה אחת', 'מילים')}.</p>` : ''}${fresh.length ? `<p>${count(fresh.length, 'מילה חדשה אחת', 'מילים חדשות')}.</p>` : ''}
    ${s.longer ? `<p><b>${longer(s.longer)}</b></p>` : ''}
    ${missed.length ? `<section><h2>חוזר בפעם הבאה</h2><div class="rows">${missed.map((it) => `<div class="row"><span><span class="text" lang="ar" dir="rtl" data-line="${it.id}">${tappable(it.ar, true)}</span><small>${esc(it.he)}</small></span><button class="icon" data-play="${it.id}" aria-label="השמעה">${icon('play')}</button></div>`).join('')}</div><p class="soft">פספסת מילה מסוימת? הקש עליה, ומשם אפשר להכניס אותה לכרטיסים.</p></section>` : ''}
    ${gone.length ? `<section><h2>מילים שלא זכרת</h2><div class="rows">${rows(gone)}</div></section>` : ''}
    ${fresh.length ? `<section><h2>מילים חדשות</h2><div class="rows">${rows(fresh)}</div></section>` : ''}
    <button class="btn main" data-leave>${only ? 'חזרה למילים' : 'חזרה למסך הראשי'}</button></div>`;
  app.onclick = (e) => {
    const p = e.target.closest('[data-play]'), t = e.target.closest('[data-w]');
    if (p) player.clip(arKey(missed.find((x) => x.id === p.dataset.play)), { rate: settings.rate });
    if (t) wordTap(t, missed.find((x) => x.id === t.closest('[data-line]').dataset.line), () => {});
    const w = e.target.closest('[data-word]');
    if (w) wordSheet(w.dataset.word);
    if (e.target.closest('[data-leave]')) leave();
  };
  session = null;
}
export const inSession = () => !!session;
