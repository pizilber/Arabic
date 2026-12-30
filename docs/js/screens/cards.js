// A round of cards, in both directions. A card opens in two steps, he says how hard it was, and that decides when it
// comes back.
import { bare } from '../course/arabic.js';
import { itemClips } from '../course/clips.js';
import { origin } from '../course/origin.js';
import { today } from '../course/srs.js';
import { progress, saveProgress, settings } from '../phone/store.js';
import { playItem } from '../recordings/play-item.js';
import { isRecorded, studio } from '../recordings/studio.js';
import { $, ar, count, esc } from '../ui/html.js';
import { icon, star } from '../ui/icons.js';
import { button, link, progressBar, rows, section, soft, wayBack, wordPicture } from '../ui/parts.js';
import { bank } from '../words/bank.js';
import { freshWords, round } from '../words/choose.js';
import { hint, ways } from '../words/meanings.js';
import { LEVELS, book, choices, grade, level, wish } from '../words/schedule.js';
import { example } from '../words/uses.js';
import { soundsWrong } from './sounds-wrong.js';
import { inDays, literary, otherForm, otherWays, wordRow, wordSheet } from './word-sheet.js';

const GRADES = [
  [1, 'קשה מאוד', 'n'],
  [2, 'קשה', ''],
  [3, 'בינוני', ''],
  [4, 'קל', 'y'],
];
const NOT_READY = 'ההקלטה עוד לא מוכנה, אז הפעם מהכתב';

// A card of kind "o" goes from Hebrew to Arabic
const isSay = (card) => card.kind === 'o';
const wordOf = (card) => card.w ?? card;

/** again(): another round. */
export function cards(app, again) {
  const began = Date.now();
  const marks = new Map(); // card: the first grade that it got
  let queue = round();
  if (!queue.length) queue = freshWords(6);
  let done = 0;
  let card = null; // the one on the screen …
  let open = false; // … its answer is seen …
  let peek = false; // … or only the writing, or its first letter
  let drawn = ''; // the face as it stands there
  let prev = null; // for the way back: { card, was, want, queue, done, mark }
  let ctl = null;
  let waits = false; // for its recording

  const play = async (x, rate = 1) => {
    ctl?.abort();
    ctl = new AbortController();
    try {
      await playItem(itemClips(x)[0], { rate, signal: ctl.signal });
    } catch {
      /* the next sound began */
    }
  };

  // ---------- the screen ----------
  const draw = () => {
    const total = done + queue.length;
    const ready = isRecorded(card);
    waits = !open && !isSay(card) && !ready;
    $('.meter i', app).style.width = `${(100 * done) / total}%`;
    $('#pos').textContent = `${done + 1} מתוך ${total}`;
    $('.stage', app).className = `stage ${open ? '' : 'wait'}`;
    const face = open ? openFace(card) : isSay(card) ? hebrewFace(card, peek) : soundFace(card, peek || !ready, ready);
    if (face !== drawn) {
      $('#face').innerHTML = face;
      $('#face').scrollTop = 0;
      drawn = face;
    }
    $('.prev', app).hidden = !prev;
    $('.flag', app).hidden = !open || !ready;
    $('#keys').className = `keys ${!open && isSay(card) ? 'pair' : ''}`;
    $('#keys').innerHTML = open ? gradeKeys(card) : isSay(card) ? hebrewKeys() : soundKeys();
  };
  const show = () => {
    [card] = queue;
    open = peek = false;
    if (!card) return finish();
    ctl?.abort();
    draw();
    if (!isRecorded(card)) studio.want([itemClips(card)[0]], { front: true });
    else if (!isSay(card)) play(card);
  };
  // the recording of a card that was waiting for it has arrived
  const news = () => {
    if (!card || !waits || !isRecorded(card)) return;
    draw();
    play(card);
  };

  // ---------- marks ----------
  const mark = async (g) => {
    const say = isSay(card);
    const { id } = card;
    const was = book(say)[id];
    prev = { card, was: was ? { ...was } : null, want: wish(say)[id], queue: [...queue], done, mark: marks.get(card) };
    grade(id, g, today(), say);
    if (!marks.has(card)) marks.set(card, g);
    queue = queue.slice(1);
    // very hard: once more in this round, after a few others
    if (g === 1) queue.splice(Math.min(4, queue.length), 0, card);
    else done++;
    show();
    await saveProgress();
  };
  const back = async () => {
    const { was, want } = prev;
    const { id } = prev.card;
    const say = isSay(prev.card);
    if (was) book(say)[id] = was;
    else delete book(say)[id];
    if (want) wish(say)[id] = want;
    if (prev.mark) marks.set(prev.card, prev.mark);
    else marks.delete(prev.card);
    ({ queue, done } = prev);
    prev = null;
    show();
    open = true;
    draw();
    await saveProgress();
  };

  // ---------- the end ----------
  let logged = false;
  const log = () => {
    if (logged || !marks.size) return;
    logged = true;
    const min = Math.max(1, Math.round((Date.now() - began) / 60000));
    progress.log.push({ d: today(), at: began, min, n: 0, words: marks.size, ok: 0, of: 0 });
    saveProgress();
  };
  const finish = () => {
    log();
    waits = false;
    document.body.classList.remove('full');
    app.innerHTML = summary(marks);
  };

  const actions = {
    say: () => play(card),
    slow: () => play(card, settings.slow),
    ex: () => play(example(wordOf(card))),
    text() {
      peek = !peek;
      draw();
    },
    open() {
      open = true;
      draw();
      if (isSay(card)) play(card);
    },
    back,
    wrong() {
      ctl?.abort();
      soundsWrong(wordOf(card));
    },
    more: again,
  };
  app.onclick = (e) => {
    const word = e.target.closest('[data-word]');
    const other = e.target.closest('[data-way]');
    const g = e.target.closest('[data-g]');
    if (word) return wordSheet(word.dataset.word);
    if (other) return play(bank.get(other.dataset.way));
    if (g) return mark(+g.dataset.g);
    actions[e.target.closest('[data-act]')?.dataset.act]?.();
  };

  document.body.classList.add('full');
  app.innerHTML = frame();
  studio.addEventListener('change', news);
  show();
  return () => {
    ctl?.abort();
    studio.removeEventListener('change', news);
    log();
  };
}

function frame() {
  return `${progressBar(wayBack('#/words', 'לסיים', 'close'), 0, '')}
    <div class="stage"><div class="sign"><div class="in" id="face"></div></div><div class="under"><button class="icon prev" data-act="back" aria-label="לתקן את הקודמת" hidden>${icon('prev')}</button><div class="status"></div><button class="icon flag" data-act="wrong" aria-label="ההקלטה נשמעת לא נכון" hidden>${icon('flag')}</button></div></div>
    <div class="keys" id="keys"></div>`;
}

// ---------- the faces of a card ----------
function levelText(card) {
  const say = isSay(card);
  if (!book(say)[card.id]) return say ? 'בפעם הראשונה בכיוון הזה' : 'מילה חדשה';
  return wish(say)[card.id] ? 'פספסת אותה לאחרונה' : LEVELS[level(card.id, say)];
}
const heardAgain = (inside) =>
  `<button data-act="say" aria-label="לשמוע שוב" style="display:block;width:100%">${inside}</button>`;
const source = (card) => `<p class="src">${esc(origin(card))}</p>`;

// From Arabic: only the sound. text: also the writing
const soundFace = (card, text, ready) =>
  `${source(card)}${text ? ar(card.ar) : heardAgain(star)}${soft(ready ? esc(levelText(card)) : NOT_READY)}`;
// From Hebrew: the question. letter: also the first letter
function hebrewFace(card, letter) {
  const w = wordOf(card);
  const many = ways(w).length > 1 ? 'יש יותר ממילה אחת. מספיקה אחת.' : 'איך אומרים את זה?';
  return `<p class="src">מעברית לערבית. ${esc(levelText(card))}</p>${wordPicture(card)}<p class="asked">${esc(card.he)}</p>${hint(w) ? soft(esc(hint(w))) : ''}${soft(many)}${letter ? ar(`${bare(card.ar)[0]}…`) : ''}`;
}
function openFace(card) {
  const w = wordOf(card);
  const x = example(w);
  const sentence =
    x && `<button class="ex" data-act="ex">${icon('play')}<span>${ar(x.ar)}<small>${esc(x.he)}</small></span></button>`;
  return `${source(card)}${wordPicture(card)}${heardAgain(ar(card.ar))}<p class="he"><b>${esc(card.he)}</b></p>
    ${isSay(card) ? otherWays(w) : ''}${otherForm(card)}${literary(card)}
    ${sentence ?? ''}`;
}

const key = (act, name, label, cls = '') =>
  `<button data-act="${act}" class="${cls}">${icon(name)}<span>${label}</span></button>`;
const REVEAL = key('open', 'yes', 'לגלות', 'y');
const hebrewKeys = () => key('text', 'text', 'האות הראשונה') + REVEAL;
const soundKeys = () => key('say', 'again', 'שוב') + key('slow', 'slow', 'לאט') + key('text', 'text', 'הכתב') + REVEAL;
function gradeKeys(card) {
  const days = choices(card.id, today(), isSay(card));
  const one = ([g, label, cls]) =>
    `<button data-g="${g}" class="${cls}"><span>${label}</span><small>${inDays(days[g - 1])}</small></button>`;
  return GRADES.map(one).join('');
}

function summary(marks) {
  const hard = [...marks].filter(([, g]) => g <= 2).map(([card]) => card);
  const easy = count(marks.size - hard.length, 'אחת לא הייתה קשה', 'לא היו קשות');
  const how = `<p>עברת על ${count(marks.size, 'מילה אחת', 'מילים')}${hard.length ? `. ${easy}` : ', בלי אף מילה קשה'}.</p>`;
  return `<div class="gap"><h1>${marks.size ? 'סיימת סיבוב' : 'אין עוד מילים'}</h1>
    ${marks.size ? how : ''}
    ${
      hard.length
        ? section(
            'היו קשות',
            rows(hard, (card) => wordRow(wordOf(card), isSay(card))),
          )
        : ''
    }
    ${round().length ? button('more', 'עוד סיבוב', 'main') : ''}${link('#/words', 'חזרה למילים')}</div>`;
}
