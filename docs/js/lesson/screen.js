// The screen of a lesson: a blank tile that fills in once he has answered. What stands on it is decided in tile.js.
import { soundsWrong } from '../screens/sounds-wrong.js';
import { $, esc } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/overlay.js';
import { progressBar } from '../ui/parts.js';
import { WORDS } from '../voice/ear.js';
import { Session } from './session.js';
import { longerNext, summary } from './summary.js';
import { colorOf, cornersOf, faceOf, keysOf, moodOf, statusOf } from './tile.js';

export let session = null; // the lesson that is going on
export const inSession = () => !!session;

/** Begins a lesson. leave(): back to where he came from. */
export function begin(plan, leave) {
  const s = new Session(plan);
  const app = $('#app');
  session = s;
  document.body.classList.add('full');
  app.innerHTML = frame();

  let drawn = ''; // the tile as it stands there
  let heard = ''; // the word that was just understood, for a moment
  let timer = 0;
  const draw = () => {
    const v = s.view;
    if (v.phase === 'done') return s.quit ? out(s, leave) : finish(s, leave);
    const stage = $('#stage');
    if (!stage) return;
    const mood = moodOf(v);
    stage.className = `stage ${mood}`;
    $('.sign', stage).className = `sign ${colorOf(v, mood)}`;
    const share = v.total ? Math.max(0, v.at - (v.phase === 'intro' ? 0 : 1)) / v.total : 0;
    $('.meter i').style.width = `${100 * share}%`;
    $('#pos').textContent = v.at ? `${v.at} מתוך ${v.total}` : '';
    const face = faceOf(v);
    if (face !== drawn) {
      $('#face').innerHTML = face;
      $('#face').scrollTop = 0;
      drawn = face;
    }
    $('#status').innerHTML = heard || statusOf(v, s.mine);
    const keys = keysOf(v, s.mine);
    if ($('#keys').dataset.sig !== keys) {
      $('#keys').dataset.sig = keys;
      $('#keys').innerHTML = keys;
    }
    const can = cornersOf(v);
    $('.flag', stage).hidden = !can.flag;
    $('.prev', stage).hidden = !can.back;
    $('.top [data-k=slow]', app).style.visibility = can.slow ? '' : 'hidden';
  };
  s.addEventListener('view', draw);
  s.addEventListener('level', ({ detail: { l, s: speaking } }) => {
    const level = speaking ? Math.min(1, 0.25 + l * 7) : Math.min(0.25, l * 4);
    $('#stage')?.style.setProperty('--l', level);
  });
  s.addEventListener('word', ({ detail: id }) => {
    const word = WORDS.find((w) => w.id === id);
    heard = word ? `<b class="turq">${esc(word.he)}</b>` : NOT_SURE;
    clearTimeout(timer);
    const forget = () => {
      heard = '';
      if (session === s) draw();
    };
    timer = setTimeout(forget, word ? 700 : 2200);
    draw();
  });
  app.onclick = (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k === 'quit') return quit();
    if (k !== 'flag') return k && s.do(k);
    s.do('stop');
    soundsWrong(s.view.item);
  };
  draw();
  s.start().catch((e) => {
    console.error(e);
    toast('משהו השתבש. הפרטים ביומן התקלות.');
    leave();
  });
}

const NOT_SURE = '<b>לא בטוח ששמעתי</b><span class="soft">אפשר להגיד שוב, או להקיש</span>';
function frame() {
  const key = (k, name, label, cls = '', more = '') =>
    `<button class="icon ${cls}" data-k="${k}" aria-label="${label}" ${more}>${icon(name)}</button>`;
  return `${progressBar(key('quit', 'close', 'לסיים'), 0, '', key('slow', 'slow', 'לשמוע לאט'))}
    <div class="stage" id="stage"><div class="sign"><div class="in" id="face"></div></div><div class="under">${key('back', 'prev', 'למשפט הקודם', 'prev', 'hidden')}<div class="status" id="status" aria-live="polite"></div>${key('flag', 'flag', 'ההקלטה נשמעת לא נכון', 'flag', 'hidden')}</div></div>
    <div class="cmds" id="keys"></div>`;
}

/** The X, or the phone's back button. Everything he has done is saved, so there is nothing to ask. */
export function quit() {
  if (!session || session.view.phase === 'done') return;
  session.quit = true;
  session.do('quit');
}
function out(s, leave) {
  document.body.classList.remove('full');
  session = null;
  if (s.scores.size) toast(`נשמר. אפשר להמשיך מכאן בכל זמן.${s.longer ? ` ${longerNext(s.longer)}` : ''}`);
  leave();
}
function finish(s, leave) {
  document.body.classList.remove('full');
  session = null;
  summary($('#app'), s, leave);
}
