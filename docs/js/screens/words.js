// The words tab: the cards of the day, the way to the games, and how much he knows.
import { today } from '../course/srs.js';
import { bankClips } from '../recordings/need-words.js';
import { studio } from '../recordings/studio.js';
import { ar, count, esc } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { button, link, section, soft } from '../ui/parts.js';
import { dueWords, forSession, freshSay, freshWords, levels, newLeft } from '../words/choose.js';
import { LEVELS, started } from '../words/schedule.js';
import { GAMES } from './games/index.js';
import { loadList } from './own-words.js';

const HANDS_FREE = 14; // words in a round for the earphone

/** listen(items): begins a hands-free round. */
export function wordsHome(app, listen) {
  const draw = () => {
    app.innerHTML = view();
  };
  app.onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'load') loadList(draw);
    if (act === 'ear') listen(forSession(HANDS_FREE, true));
  };
  studio.want(bankClips(), { front: true, now: false });
  draw();
}

// How many cards wait for him today, in both directions
function waitingToday() {
  const t = today();
  const due = dueWords(t).length + dueWords(t, true).length;
  const fresh = Math.min(newLeft(t), freshWords(50).length) + Math.min(newLeft(t, true), freshSay(50).length);
  return { due, fresh };
}
function view() {
  const begun = started();
  const { due, fresh } = waitingToday();
  const parts = [due && count(due, 'מילה אחת לחזרה', 'לחזרה'), fresh && count(fresh, 'מילה חדשה אחת', 'חדשות')];
  const now = parts.filter(Boolean).join(', ') || 'אין חזרות להיום';
  const start = begun ? (due + fresh ? 'להתחיל' : 'עוד מילים חדשות') : 'להתחיל בלי רשימה';
  const handsFree = forSession(HANDS_FREE, true).length;
  const introduction = `<p>שומעים מילה, נזכרים, ומסמנים כמה היה קשה. לפי זה נקבע מתי היא תחזור, כמו ב-Anki.</p><p>אם יש לך רשימה של מילים שאתה כבר יודע, כדאי לטעון אותה קודם. כך תתחיל מהמילים החדשות באמת.</p>${button('load', 'לטעון רשימת מילים', 'main')}`;
  return `<h1>מילים</h1>
    <div class="home"><div class="sign" style="margin-top:14px">${ar('كِلْماتَك')}<p class="he">המילים שלך</p><small>${esc(begun ? now : 'כל כרטיס מתחיל בשמיעה')}</small></div></div>
    <div class="gap">
    ${begun ? '' : introduction}
    ${link('#/words/cards', `${icon('cards')} ${start}`, begun ? 'main' : '')}
    ${handsFree ? button('ear', `${icon('ear')} באוזנייה, בלי ידיים`) : ''}</div>
    ${section('משחקים', `<div class="games">${GAMES.map(gameLink).join('')}</div>`)}
    ${howMuch(begun)}`;
}
const gameLink = (g) =>
  `<a href="#/words/${g.id}">${icon(g.icon)}<b>${esc(g.he)}</b><span class="soft">${esc(g.what)}</span></a>`;

// How many words there are at each level, as a bar for each direction and as a table
function howMuch(begun) {
  const directions = [
    ['להבין', levels()],
    ['לומר', levels(true)],
  ];
  const order = [3, 2, 1, 0]; // the levels, from "known" down to "new"
  const bar = ([name, n]) => {
    const label = LEVELS.map((l, i) => `${l}: ${n[i]}`).join(', ');
    const parts = order.map((i) => (n[i] ? `<i class="l${i}" style="flex-grow:${n[i]}"></i>` : ''));
    return `<div class="know"><span>${name}</span><div class="levels" role="img" aria-label="${name}. ${label}">${parts.join('')}</div></div>`;
  };
  const head = directions.map(([name]) => `<th scope="col">${name}</th>`).join('');
  const line = (i) =>
    `<tr><th scope="row"><i class="l${i}"></i>${LEVELS[i]}</th>${directions.map(([, n]) => `<td>${n[i]}</td>`).join('')}</tr>`;
  return `<section class="gap-s"><h2>כמה אתה יודע</h2>
    ${directions.map(bar).join('')}
    <table class="tally"><tr><td></td>${head}</tr>${order.map(line).join('')}</table>
    ${soft('להבין: מערבית לעברית. לומר: מעברית לערבית. מילה עוברת ללומר אחרי שהיא מוכרת לך בשמיעה.')}
    ${link('#/words/all', 'כל המילים')}${begun ? button('load', 'לטעון רשימת מילים', 'quiet') : ''}</section>`;
}
