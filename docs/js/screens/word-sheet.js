// One word: as a row in a list, and up close in a sheet, with its other ways to say it, its sentences, and what to do
// with it.
import { itemClips } from '../course/clips.js';
import { origin } from '../course/origin.js';
import { today } from '../course/srs.js';
import { storiesOf } from '../course/stories.js';
import { saveProgress, settings } from '../phone/store.js';
import { playItem } from '../recordings/play-item.js';
import { ar, arIn, esc, mixed } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { closeSheet, sheet, toast } from '../ui/overlay.js';
import { button, soft, two } from '../ui/parts.js';
import { bank } from '../words/bank.js';
import { differ, lead, near, sayable, ways } from '../words/meanings.js';
import { dropOwn } from '../words/own.js';
import { LEVELS, book, know, level, sooner } from '../words/schedule.js';
import { example, inSentences, metUses } from '../words/uses.js';

export const inDays = (n) => {
  if (n <= 0) return 'עוד מעט';
  if (n === 1) return 'מחר';
  if (n === 2) return 'יומיים';
  if (n < 30) return `${n} ימים`;
  if (n < 45) return 'חודש';
  if (n < 75) return 'חודשיים';
  return n < 330 ? `${Math.round(n / 30)} חודשים` : 'שנה';
};
function comesBack(m) {
  const n = m.due - today();
  if (n <= 0) return 'חוזרת היום';
  return n === 1 ? 'חוזרת מחר' : `חוזרת בעוד ${inDays(n)}`;
}
const bars = (l) => `<i class="lvl l${l}" title="${LEVELS[l]}"><b></b><b></b><b></b></i>`;

/** say: its level when he is to say it. */
export const wordRow = (w, say = false) =>
  `<button class="row" data-word="${esc(w.id)}"><span>${ar(w.ar)}<small>${esc(w.he)}</small></span>${bars(level(say ? lead(w).id : w.id, say))}</button>`;

// ---------- what belongs to a word ----------
/** A literary word that people also say, most of them from the interviews, and what is said more often every day. */
export function literary(w) {
  if (!w?.lit) return '';
  const daily = w.lit === '-' ? '' : ` ביום-יום אומרים יותר ${arIn(w.lit)}.`;
  return soft(`מילה ספרותית שנאמרת גם בדיבור.${daily}`);
}
/** Another form of it: of a verb the present tense. */
export const otherForm = (w) => (w.x ? soft(`${w.v ? 'בהווה' : 'צורה נוספת'}: ${arIn(w.x)}`) : '');
/** The other words that say the same, what sets them apart, and words that share only one of the meanings. */
export function otherWays(w) {
  const others = ways(w).filter((x) => x !== w);
  const close = near(w);
  const say = (x) => `<button data-way="${esc(x.id)}" aria-label="לשמוע">${icon('play')}${arIn(x.ar)}</button>`;
  const also = `<div class="ways"><span class="soft">אומרים גם</span>${others.slice(0, 3).map(say).join('')}</div>`;
  const list = close.map((x) => `${arIn(x.ar)} (${esc(x.he)})`).join(', ');
  return [
    others.length ? also : '',
    differ(w) ? soft(mixed(differ(w))) : '',
    close.length ? soft(`קרובות: ${list}`) : '',
  ].join('');
}
// A story of the roots tab about this word, unless it is the one he is reading
function storyLink(id) {
  const s = storiesOf(id).find((x) => location.hash !== `#/roots/${x.id}`);
  return s ? `<a class="tell" href="#/roots/${s.id}">${icon('roots')} יש עליה סיפור</a>` : '';
}

// ---------- up close ----------
/**
 * changed(): something about it is different now. say: which of the two directions the level and the buttons are about.
 */
export function wordSheet(id, changed, say = false) {
  const w = bank.get(id);
  const card = say ? lead(w).id : id; // words that say the same share one card
  const known = book(say)[card];
  const sentences = metUses(id).slice(0, 5);
  if (!sentences.length) sentences.push(...[example(w)].filter(Boolean));
  const play = (x, rate = 1) => void playItem(itemClips(x)[0], { rate });

  const act = async (a) => {
    if (a === 'in' || a === 'out') return wordSheet(id, changed, a === 'out');
    if (a === 'say') return play(w);
    if (a === 'slow') return play(w, settings.slow);
    if (a.startsWith('u')) return play(sentences[+a.slice(1)]);
    if (a === 'soon') {
      sooner(card, today(), say);
      await saveProgress();
      toast(known ? 'היא תחזור היום.' : 'היא ראשונה בתור של המילים החדשות.');
    }
    if (a === 'know') {
      know(card, undefined, undefined, say);
      await saveProgress();
      toast('סומנה כמוכרת. היא תחזור לבדיקה בעוד כשבועיים.');
    }
    if (a === 'drop') {
      await dropOwn(id);
      toast('נמחקה.');
    }
    closeSheet();
    changed?.();
  };
  const box = sheet(sheetView(w, { say, known, sentences, l: level(card, say) }), act);
  box.addEventListener('click', (e) => {
    const other = e.target.closest('[data-way]');
    if (other) play(bank.get(other.dataset.way));
  });
}

function sheetView(w, { say, known, sentences, l }) {
  const head = `<span><span class="word" lang="ar" dir="rtl" style="display:block">${esc(w.ar)}</span><span style="font-size:20px">${esc(w.he)}</span></span>`;
  const image = w.p ? `<span class="pic" aria-hidden="true">${w.p}</span>` : '';
  const sentence = (x, i) =>
    `<button class="row" data-act="u${i}"><span>${ar(x.ar)}<small>${esc(x.he)}</small></span>${icon('play')}</button>`;
  const heard = inSentences(w.id);
  const inThem = !say && heard.all ? ` בתוך משפטים הבנת אותה ב-${heard.ok} מתוך ${heard.all}.` : '';
  const drop = w.own ? 'למחוק מהמאגר' : 'להוציא מהרשימה שלי';
  return `<p class="src">${esc(origin(w))}</p><div style="display:flex;gap:14px;align-items:center">${image}${head}</div>
    ${otherForm(w)}${literary(w)}${otherWays(w)}${storyLink(w.id)}
    ${two(button('say', `${icon('play')} לשמוע`), button('slow', `${icon('slow')} לאט`))}
    ${sayable(w) ? directions(w, say) : ''}
    <p>${sayable(w) ? '' : `${bars(l)} `}${LEVELS[l]}${known ? `, ${comesBack(known)}` : ''}.${inThem}</p>
    ${two(button('soon', known ? 'לחזור עליה היום' : 'ללמוד אותה היום', 'small wide'), button('know', 'אני יודע אותה', 'small wide'))}
    ${sentences.length ? `<div class="rows">${sentences.map(sentence).join('')}</div>` : ''}
    ${w.own || w.mine ? button('drop', drop, 'quiet') : ''}`;
}
// To understand it, and to say it, each with its level
const directions = (w, say) =>
  `<div class="seg" role="group" aria-label="כיוון"><button data-act="in" aria-pressed="${!say}">להבין ${bars(level(w.id))}</button><button data-act="out" aria-pressed="${say}">לומר ${bars(level(lead(w).id, true))}</button></div>`;
