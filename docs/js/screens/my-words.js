// The page where he records the few words of a lesson in his own voice, and sees whether they are understood.
import { note, saveSettings } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { $, dateOf, esc } from '../ui/html.js';
import { icon, star } from '../ui/icons.js';
import { trouble } from '../ui/messages.js';
import { toast } from '../ui/overlay.js';
import { button, iconButton, meter, rows, soft } from '../ui/parts.js';
import { WORDS, enrolled, has, keepTakes, recordedAt, spotter } from '../voice/ear.js';
import { Enrollment } from '../voice/enroll.js';
import { mic, micTrouble } from '../voice/mic.js';

const REQUIRED = WORDS.filter((w) => !w.extra).map((w) => w.id);
const wordOf = (id) => WORDS.find((w) => w.id === id);

/** done(): he wants to go on from here. */
export function myWords(app, done) {
  let state = 'rest'; // or record, or try
  let line = ''; // what he is told
  let lit = ''; // the word that was just understood
  let litTimer = 0;
  let recording = null;
  const here = () => app.isConnected && location.hash === '#/voice';
  const draw = () => {
    if (here()) app.innerHTML = state === 'record' ? recordView(recording, line) : listView({ state, line, lit, done });
  };
  const say = (text) => {
    line = text;
    const l = $('#line', app);
    if (l) l.innerHTML = text;
  };
  const rest = () => {
    mic.stop();
    state = 'rest';
    line = lit = '';
  };
  const fail = (e) => {
    note('mic.fail', `${e.name} ${e.message}`);
    rest();
    draw();
    toast(trouble(micTrouble(e)), 5000);
  };
  const lost = () => fail(new Error('no sound'));

  // ---------- recording ----------
  // more: next to the recordings that are there
  const record = async (ids, more = false) => {
    recording = new Enrollment(ids, more, {
      next() {
        state = 'record';
        line = '';
        draw();
      },
      again: (why) => say(`<b>${why}</b>`),
      hint: say,
      level: (l) => $('#stage')?.style.setProperty('--l', l),
      done: async (fresh) => {
        mic.stop();
        await keepTakes(fresh, more);
        await saveSettings({ mode: 'voice' });
        const counts = Object.entries(fresh).map(([id, l]) => `${id} ${l.length}`);
        note('ear', counts.join(', '));
        player.cue('good').catch(() => {});
        state = 'rest';
        line = '';
        draw();
        trial();
      },
    });
    await recording.start(lost).catch(fail);
  };

  // ---------- is he understood? ----------
  const trial = async () => {
    let ear;
    try {
      await mic.start();
      ear = await spotter(mic.vad);
    } catch (e) {
      return fail(e);
    }
    if (!here()) return mic.stop();
    state = 'try';
    line = '';
    draw();
    mic.follow((f) => {
      const w = ear.push(f, player.audible);
      if (!w) return;
      lit = w.id ?? '';
      line = w.id ? '' : 'לא בטוח ששמעתי. נסה שוב, או הקלט את המילה מחדש.';
      if (w.id) player.cue('next').catch(() => {});
      clearTimeout(litTimer);
      litTimer = setTimeout(() => {
        lit = '';
        if (state === 'try') draw();
      }, 1500);
      draw();
    }, lost);
  };

  const again = (ids, more) => {
    rest();
    record(ids, more);
  };
  const actions = {
    back() {
      rest();
      if (history.length > 1) history.back();
      else location.hash = '#/';
    },
    done() {
      rest();
      done();
    },
    cancel() {
      rest();
      draw();
    },
    hush() {
      rest();
      draw();
    },
    skip: () => recording.next(),
    try: trial,
    go: () => record(REQUIRED),
    add: () => again(WORDS.map((w) => w.id).filter(has), true),
    extra: () => again(['ask']),
    one: (b) => again([b.dataset.id]),
  };
  app.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b) actions[b.dataset.act]?.(b);
  };
  draw();
  return () => {
    clearTimeout(litTimer);
    if (state !== 'rest') mic.stop();
    state = 'rest';
  };
}

function recordView({ word, at, total, more }, line) {
  return `<div class="top">${iconButton('cancel', 'close', 'לעצור')}<div class="prog">${meter(at / total)}<span class="soft">${at + 1} מתוך ${total}</span></div></div>
    <div class="stage listen" id="stage"><div class="sign t"><div class="in">${star}${soft('תגיד:')}<p class="asked">${esc(wordOf(word).he)}</p></div></div><div class="status" id="line">${line}</div></div>${more ? button('skip', 'לדלג על המילה', 'quiet') : ''}`;
}

// The words, and what can be done with them
function listView({ state, line, lit, done }) {
  const all = enrolled();
  const list = WORDS.filter((w) => !w.extra || has(w.id));
  const row = (w) =>
    `<div class="row ${lit === w.id ? 'lit' : ''}"><span><b>${esc(w.he)}</b><small>${esc(w.what)}</small></span>${has(w.id) ? button('one', 'להקליט שוב', 'small', `data-id="${w.id}"`) : ''}</div>`;
  return `<div class="top">${iconButton('back', 'back', 'חזרה')}<h1 style="flex:1">המילים שלך</h1></div>
    <div class="gap">
    ${all ? tryOut(state, line) : introduction()}
    ${rows(list, row)}
    ${all ? further(done) : done ? button('done', 'בלי מילים, רק עם כפתורים', 'quiet') : ''}</div>`;
}
function introduction() {
  return `<p>את השיעור מנהלים בשבע מילים. תגיד כל אחת שלוש פעמים, בקול רגיל, כמו שתגיד אותה באמצע שיעור. זה לוקח בערך דקה.</p>${soft('ההקלטות נשארות בטלפון, ובשיעור הוא משווה אליהן את מה שאתה אומר. כדאי להקליט במקום שקט, במרחק שבו הטלפון עומד בדרך כלל, ועם האוזניות אם אתה לומד איתן.')}
    ${button('go', `${icon('mic')} להתחיל להקליט`, 'main')}`;
}
function tryOut(state, line) {
  const trying = state === 'try';
  const about = trying
    ? 'תגיד אחת מהמילים, ותראה אם היא נדלקת.'
    : `הוקלטו ב-${dateOf(recordedAt())}. בשיעור הטלפון משווה את מה שאתה אומר להקלטות האלה, בלי Google ובלי אינטרנט.`;
  const what = trying
    ? button('hush', `${icon('pause')} לעצור את הבדיקה`)
    : button('try', `${icon('mic')} לבדוק אם אני מובן`);
  return `<p id="line">${line || about}</p>${what}`;
}
function further(done) {
  const question = `${button('extra', `${icon('ask')} להוסיף את המילה "שאלה"`)}${soft('לא חובה. אחרי שאומרים אותה אפשר לשאול בקול כל שאלה על מה ששמעת, בלי לגעת בטלפון.')}`;
  return `${done ? button('done', 'סיימתי', 'main') : ''}${button('add', `${icon('plus')} להוסיף הקלטות במקום אחר`)}${soft('אם אתה לומד גם ליד ברז פתוח או בנסיעה, כדאי להקליט שם סיבוב נוסף. ההקלטות הקודמות נשארות.')}
    ${has('ask') ? '' : question}
    ${button('go', 'להקליט את כולן מההתחלה', 'quiet')}`;
}
