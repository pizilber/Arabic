// Games of one question and four answers: which word was in the sentence, which one is missing, and words with
// pictures.
import { WORD, bare, tokens } from '../../course/arabic.js';
import { itemClips } from '../../course/clips.js';
import { byId } from '../../course/content.js';
import { settings } from '../../phone/store.js';
import { player } from '../../recordings/player.js';
import { isRecorded, studio } from '../../recordings/studio.js';
import { $, ar, arIn, esc } from '../../ui/html.js';
import { icon, star } from '../../ui/icons.js';
import { button, soft, two, wordPicture } from '../../ui/parts.js';
import { bank, idOf, wordsIn } from '../../words/bank.js';
import { hint } from '../../words/meanings.js';
import { SOON, isSmall, pool, sentencesToPlay, shuffle, target, wrongAnswers } from './pool.js';

const ROUNDS = 10;
const again = two(
  button('say', `${icon('again')} שוב`, 'small wide'),
  button('slow', `${icon('slow')} לאט`, 'small wide'),
);

/**
 * list: functions that each make a question when its turn comes:
 *   { ask: html, options: [{ html, right }], after: html, word: the one that is practised, sound: what is heard with
 *     the question, last: what is heard after the answer, say: he was asked in Hebrew, quick: after a right answer it
 *     goes on by itself, big: the answers are pictures }
 */
function quiz(on, list) {
  const makers = list.slice(0, ROUNDS);
  let i = -1;
  let right = 0;
  let q = null;
  let done = false; // he has answered
  let timer = 0;

  const show = () => {
    clearTimeout(timer);
    if (++i >= makers.length) return on.end(`${right} מתוך ${makers.length} נכון.`);
    q = makers[i]();
    done = false;
    on.at(i, makers.length);
    const option = (o, k) => `<button data-o="${k}">${o.html}</button>`;
    on.box.innerHTML = `<div class="ask">${q.ask}</div>
      ${q.sound ? again : ''}
      <div class="opts ${q.big ? 'pics' : ''}">${q.options.map(option).join('')}</div><div id="after" class="gap-s"></div>`;
    if (q.sound) on.say(q.sound);
  };
  const answer = (chosen) => {
    if (done) return;
    done = true;
    const ok = q.options[+chosen.dataset.o].right;
    for (const b of on.box.querySelectorAll('[data-o]')) {
      b.disabled = true;
      if (q.options[+b.dataset.o].right) b.classList.add('y');
      else if (b === chosen) b.classList.add('n');
    }
    if (ok) right++;
    else on.miss(q.word, q.say);
    on.hush();
    const sayIt = () => {
      if (done && q.last) on.say(q.last);
    };
    player
      .cue(ok ? 'good' : 'miss')
      .then(sayIt)
      .catch(() => {});
    if (ok && q.quick) {
      $('.ask', on.box).innerHTML = q.after;
      timer = setTimeout(show, q.say ? 2000 : 1200);
      return;
    }
    $('#after').innerHTML = q.after + button('next', 'הלאה', 'main');
    $('#after').scrollIntoView({ block: 'end' });
  };
  on.app.onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const option = e.target.closest('[data-o]');
    if (act === 'say') on.say(q.sound);
    if (act === 'slow') on.say(q.sound, settings.slow);
    if (act === 'next') show();
    if (option) answer(option);
  };
  show();
  return () => clearTimeout(timer);
}
// The right answer among others, in any order
const options = (list, right, html) => shuffle(list).map((x) => ({ html: html(x), right: x === right }));

// ---------- a word in a sentence ----------
export function catchWord(on) {
  const list = sentencesToPlay((x) => target(x));
  if (list.length < 5) return void on.empty(SOON);
  const question = (x) => () => {
    const w = target(x);
    const others = wrongAnswers(w, 3, new Set(wordsIn(x)));
    return {
      word: w,
      sound: x,
      last: x,
      ask: `${star}<h2>איזו מילה הייתה במשפט?</h2>`,
      options: options([w, ...others], w, (o) => esc(o.he)),
      after: marked(x, w.id),
    };
  };
  return quiz(on, list.map(question));
}
// The sentence, with this word in another colour
const marked = (x, id) => {
  const text = esc(x.ar).replace(WORD, (t) => (idOf(t) === id ? `<mark>${t}</mark>` : t));
  return `<div class="ar" lang="ar" dir="rtl">${text}</div><p>${esc(x.he)}</p>`;
};

export function gap(on) {
  const list = sentencesToPlay((x) => target(x) && tokens(x.ar).length > 2);
  if (list.length < 5) return void on.empty(SOON);
  const all = [...byId.values()].filter((x) => x.kind === 's' || x.kind === 'l').flatMap((x) => tokens(x.ar).map(bare));
  const question = (x) => () => {
    const w = target(x);
    const m = [...x.ar.matchAll(WORD)].find((t) => idOf(t[0]) === w.id);
    const said = bare(m[0]);
    const before = esc(bare(x.ar.slice(0, m.index)));
    const after = esc(bare(x.ar.slice(m.index + m[0].length)));
    return {
      word: w,
      last: x,
      ask: `<div class="ar" lang="ar" dir="rtl">${before}<span class="hole"></span>${after}</div><p>${esc(x.he)}</p>`,
      options: options([said, ...otherForms(all, w, x)], said, arIn),
      after: '',
    };
  };
  return quiz(on, list.map(question));
}
// Three forms out of the course, of other words of the same kind
function otherForms(all, w, x) {
  const used = new Set(wordsIn(x));
  const forms = [];
  for (const t of shuffle(all)) {
    const o = bank.get(idOf(t));
    if (forms.length === 3 || !o || isSmall(o) || !!o.v !== !!w.v || used.has(o.id)) continue;
    forms.push(t);
    used.add(o.id);
  }
  return forms;
}

// ---------- words and pictures ----------
const PEOPLE = /[👦👧👨👩🧑👴👵👶👰🤵👷👥👯👪]/u;
export function pictures(on) {
  const list = pool((w) => w.p && isRecorded(w));
  if (list.length < 4) return void on.empty('עוד אין מספיק מילים עם תמונה.');
  studio.want(list.slice(0, ROUNDS).map((w) => itemClips(w)[0]));
  // every second one the other way round: he sees the picture and picks the Arabic word
  return quiz(
    on,
    list.map((w, i) => () => (i % 2 ? pictureToWord(w) : wordToPicture(w))),
  );
}
function pictureToWord(w) {
  const which = hint(w) ? soft(esc(hint(w))) : '';
  return {
    word: w,
    say: true,
    quick: true,
    last: w,
    ask: `${wordPicture(w)}<h2>${esc(w.he)}</h2>${which}`,
    options: options([w, ...wrongAnswers(w, 3)], w, (o) => arIn(o.ar)),
    after: `${wordPicture(w)}${ar(w.ar)}<p>${esc(w.he)}</p>`,
  };
}
function wordToPicture(w) {
  const all = shuffle([...bank.values()].filter((o) => o.p && !isSmall(o)));
  const shown = [w];
  const isPerson = (o) => PEOPLE.test(o.p);
  for (const o of all) {
    // two people side by side would be a guess
    const twice = shown.some((x) => x.p === o.p || (isPerson(o) && isPerson(x)));
    if (shown.length < 4 && !twice) shown.push(o);
  }
  return {
    word: w,
    sound: w,
    quick: true,
    big: true,
    ask: star,
    options: options(shown, w, (o) => `<span aria-label="${esc(o.he)}">${o.p}</span>`),
    after: `${ar(w.ar)}<p>${esc(w.he)}</p>`,
  };
}
