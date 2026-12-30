// The road: how far he has come, how long the sentences are, what needs more practice, and all the weeks.
import { itemClips } from '../course/clips.js';
import { byId, weeks } from '../course/content.js';
import { SPANS, rung, sentences, setSpan } from '../course/length.js';
import { currentDay, currentWeek, dayDone, dayOpen, state } from '../course/srs.js';
import { stats } from '../course/stats.js';
import { progress, settings } from '../phone/store.js';
import { prepare } from '../recordings/need.js';
import { playItem } from '../recordings/play-item.js';
import { ar, count, esc } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { fold, rows, section, segments, soft } from '../ui/parts.js';
import { levels } from '../words/choose.js';
import { soundsWrong } from './sounds-wrong.js';

// Weeks that are still to be written, by their number
const AHEAD = [
  [3, 'עבר', 'شُفِت، شُفْنا، شافوا'],
  [4, 'עוד על שלילה', 'ما كانِش، مِش، فِشّ'],
  [5, 'מילים שנבלעות', 'عَالبَيْت، بِالشُّغُل، هَالبِنْت'],
  [6, 'פועל עם סיומת', 'شُفْتْها، سِمْعوني، جيب لي'],
  [7, 'עתיד ורצון', 'رَح، بِدّي، كان بِدّي'],
  [8, 'חזרה גדולה', 'كُلّ إِشي مَع بَعْض'],
];
const sentencesOf = (n) => count(n, 'משפט אחד', 'משפטים');

export function roadPage(app) {
  const draw = () => {
    const st = stats();
    const now = currentWeek();
    const ahead = AHEAD.filter(([n]) => n > weeks.at(-1).week);
    app.innerHTML = `<h1>המסלול</h1>
      ${soFar(st)}
      ${howLong()}
      ${st.weak.length ? section('צריך עוד חזרה', rows(st.weak.slice(0, 12), weakRow)) : ''}
      <section>${weeks.map((w) => weekRows(w, w === now)).join('')}</section>
      ${section('השבועות הבאים', rows(ahead, aheadRow))}`;
  };
  app.onclick = async (e) => {
    const play = e.target.closest('[data-play]');
    const fix = e.target.closest('[data-fix]');
    const span = +e.target.closest('[data-span]')?.dataset.span;
    if (play) playItem(itemClips(byId.get(play.dataset.play))[0]);
    if (fix) soundsWrong(byId.get(fix.dataset.fix));
    if (span && span !== progress.span) {
      await setSpan(span);
      prepare();
      const y = scrollY;
      draw();
      scrollTo(0, y);
    }
  };
  draw();
}

// ---------- so far ----------
function soFar(st) {
  const lessons = new Set(progress.log.map((l) => l.d)).size;
  const minutes = progress.log.reduce((n, l) => n + l.min, 0);
  const heard = `<p>בשמיעה: שמעת ${sentencesOf(st.seen)} מתוך ${st.total}. ${st.firstTime} מהם הבנת כבר בשמיעה ראשונה, ואת ${st.now} אתה מבין היום.</p>${soft(`${count(lessons, 'יום לימוד אחד', 'ימי לימוד')}, ${count(minutes, 'דקה', 'דקות')} בסך הכול.`)}`;
  const nothing = '<p>אחרי ההאזנה הראשונה תראה כאן כמה משפטים אתה מבין, ומה עוד צריך חזרה.</p>';
  return `<section class="gap-s" style="margin-top:14px">${st.heard ? heard : nothing}${saidSoFar()}${readSoFar()}${wordsSoFar('להבין', levels())}${wordsSoFar('לומר', levels(true))}</section>`;
}
// The sentences of the lessons that he was asked in Hebrew, and what he could say the last time
function saidSoFar() {
  const asked = sentences().map((x) => state(x.id, true));
  const last = asked.filter((it) => it?.n).map((it) => it.h.at(-1));
  const can = last.filter((score) => score >= 1.5).length;
  return last.length ? soft(`מעברית לערבית: ידעת לומר ${can} מתוך ${sentencesOf(last.length)}.`) : '';
}
// Reading is counted apart from listening, and what he understood from the text alone apart from what he had also heard
function readSoFar() {
  const marks = sentences()
    .map((x) => progress.reads[x.id])
    .filter((v) => v > 0);
  if (!marks.length) return '';
  const full = marks.filter((v) => v === 1).length;
  const said = Object.values(progress.tells).filter((v) => v === 1).length;
  const more = marks.length > full ? `, ועוד ${marks.length - full} בעזרת השמיעה` : '';
  const tells = said ? ` ${sentencesOf(said)} ידעת גם לומר בערבית.` : '';
  return soft(`בקריאה: הבנת ${sentencesOf(full)} מהכתוב${more}.${tells}`);
}
// The two directions of the words are counted apart
const wordsSoFar = (direction, [, learning, familiar, known]) =>
  learning + familiar + known
    ? soft(`מילים, ${direction}: ${known} ידועות, ${familiar} מוכרות, ${learning} בלמידה.`)
    : '';

// ---------- how many words a sentence may have by now, and how far he is from the next length ----------
function howLong() {
  const isAll = (n) => n === SPANS.at(-1);
  const options = SPANS.map((n) => [n, isAll(n) ? 'הכול' : n, n === progress.span]);
  const next = nextLength(isAll);
  return `<section class="gap-s"><h2>כמה מילים במשפט</h2>
    ${segments('עד כמה מילים במשפט', 'data-span', options)}
    <p>${isAll(progress.span) ? 'עכשיו באים משפטים בכל אורך, וגם קטעים מהסיפור.' : atThisLength()}</p>${next ? soft(next) : ''}</section>`;
}
function atThisLength() {
  const { met, clear } = rung();
  const clearOnes = clear === 1 ? 'אחד ברור' : `${clear} ברורים`;
  const so = met ? `מתוך ${sentencesOf(met)} באורך הזה ששמעת, ${clearOnes} לך.` : '';
  return `עכשיו באים משפטים של עד ${progress.span} מילים. ${so}`;
}
function nextLength(isAll) {
  const { next } = rung();
  if (!next) return '';
  const what = isAll(next) ? 'יבואו גם הארוכים ביותר, וקטעים מהסיפור' : `יתווספו משפטים של ${next} מילים`;
  const quiet = settings.mode === 'voice' ? '' : 'כשרק מקשיבים, זה נקבע לפי הסימון "צדקתי". ';
  return `כשרובם יהיו ברורים ${what}. ${quiet}אפשר גם לבחור כאן אורך אחר.`;
}

// ---------- the weeks ----------
// What he is doing now is open, the rest is one line each
function weekRows(w, open) {
  const title = `שבוע ${w.week}: ${w.he}`;
  const list = rows(w.days, dayRow);
  return open ? section(esc(title), list) : fold(title, list, w.days.every(dayDone));
}
function dayRow(d) {
  const open = dayDone(d) || dayOpen(d) || d === currentDay();
  const dot = dayDone(d) ? 'y' : d.s.some((x) => state(x.id)) ? 'h' : '';
  return `<a class="row" style="color:inherit;font-weight:400;text-decoration:none" href="#/read/${d.id}"><span>יום ${d.n}: ${esc(d.he)}${open ? '' : '<small>נפתח בהמשך</small>'}</span><i class="dot ${dot}"></i></a>`;
}
const weakRow = (x) =>
  `<div class="row"><span>${ar(x.ar)}<small>${esc(x.he)}</small></span><button class="icon" data-play="${x.id}" aria-label="השמעה">${icon('play')}</button><button class="icon" data-fix="${x.id}" aria-label="ההקלטה נשמעת לא נכון">${icon('flag')}</button></div>`;
const aheadRow = ([n, he, forms]) =>
  `<div class="row"><span>שבוע ${n}: ${esc(he)}<small lang="ar" dir="rtl" style="font-size:20px;text-align:right">${esc(forms)}</small></span></div>`;
