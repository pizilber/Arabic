// What a page to read looks like. page: see read-page.js.
import { SHORT, short } from '../course/content.js';
import { origin } from '../course/origin.js';
import { isInterview, partName, readMark, toldMark } from '../course/reading.js';
import { settings } from '../phone/store.js';
import { count, esc, mixed, tappable } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { button, fold, header, link, rows, soft, wayBack } from '../ui/parts.js';
import { bank, wordsIn } from '../words/bank.js';
import { level, started } from '../words/schedule.js';
import { dot } from './read-index.js';
import { wordRow } from './word-sheet.js';

const textOf = (x, tag = 'div', cls = ' class="text" lang="ar" dir="rtl"') =>
  `<${tag}${cls} data-line="${x.id}">${tappable(x.ar, settings.vowels)}</${tag}>`;
const about = (x) => (x.n ? soft(mixed(x.n)) : ''); // the note of a sentence
const bar = (...buttons) => `<div class="bar" style="margin-top:6px">${buttons.join('')}</div>`;
const listen = (x) => button('one', icon('play'), 'small', `data-id="${x.id}" aria-label="השמעה"`);
const pressed = (act, id, label, on, color) =>
  button(act, label, `small ${on ? color : ''}`, `data-id="${id}" aria-pressed="${on}"`);

export function readView(page) {
  const { part, day, meanings } = page;
  const title = part ? `${isInterview(part) ? 'ריאיון, ' : ''}${partName(part)}` : esc(day.he);
  const vowels = button(
    'vowels',
    settings.vowels ? 'בלי ניקוד' : 'עם ניקוד',
    'small',
    `aria-pressed="${settings.vowels}"`,
  );
  const all = button('all', meanings ? 'בלי פירוש' : 'עם פירוש', 'small', `aria-pressed="${meanings}"`);
  return `${header(wayBack('#/read', 'חזרה לקריאה'), title)}
    <div class="bar" style="margin-bottom:12px">${button('play', `${icon('play')} השמעה`, 'small')}${vowels}${part ? all : ''}</div>
    ${newWords((part ?? day).s)}
    ${part ? passage(page) + question(page) : sentencesOf(page)}
    ${nextLink(page)}`;
}

function nextLink({ part, day, next }) {
  if (!next) return '';
  const week = !part && next.week !== day.week ? `שבוע ${next.week.week}, ` : '';
  const to = part ? `ל${partName(next)}` : `ל${week}יום ${next.n}`;
  return `<p style="margin-top:22px">${link(`#/read/${next.id}`, to)}</p>`;
}

// Words of this page that he has not studied yet, once he uses the cards
function newWords(lines) {
  if (!started()) return '';
  const ids = [...new Set(lines.flatMap(wordsIn))];
  const list = ids.map((i) => bank.get(i)).filter((w) => !level(w.id) && w.l !== 2);
  if (!list.length) return '';
  const learn = `${icon('cards')} להתחיל ${list.length > 1 ? 'איתן' : 'איתה'} בכרטיסים`;
  return fold(
    count(list.length, 'מילה חדשה אחת כאן', 'מילים חדשות כאן'),
    `<div class="in">${rows(list, wordRow)}${button('learnall', learn, 'small wide')}</div>`,
  );
}

// ---------- a passage ----------
function passage({ part, meanings, turned, shown }) {
  const source = `<p class="src" style="margin-bottom:6px">${esc(origin(part))}</p>`;
  if (meanings) {
    const line = (x) => `<div class="line">${textOf(x)}<p class="he">${esc(x.he)}</p>${about(x)}</div>`;
    return source + part.s.map(line).join('');
  }
  const inHebrew = (x) => `<button class="turn" lang="he" data-act="turn" data-id="${x.id}">${esc(x.he)}</button>`;
  const inArabic = (x) => textOf(x, 'span', '');
  const text = part.s.map((x) => (turned.has(x.id) && !shown.has(x.id) ? inHebrew(x) : inArabic(x)));
  return `${source}<div class="text" lang="ar" dir="rtl">${text.join(' ')}</div>`;
}
function question({ part, open }) {
  const answer = `<p>${esc(part.a)}</p><div class="bar">${readMarks(part.id)}</div>`;
  const inner = open.has('answer') ? answer : button('answer', 'להראות תשובה');
  return `<section class="gap-s" style="margin-top:20px"><h2>${esc(part.q)}</h2>${inner}</section>`;
}

// ---------- the sentences of a day ----------
function sentencesOf(page) {
  const { day, turned } = page;
  const line = (x) => (turned.has(x.id) ? fromHebrew(x, page) : fromArabic(x, page));
  const group = (title, list) => `<h2 class="part">${title}</h2>${list.map(line).join('')}`;
  const long = day.s.filter((x) => x.len > SHORT);
  return group('המשפטים הקצרים', short(day)) + group('משפטים ארוכים יותר', long);
}
function fromArabic(x, { open }) {
  const isOpen = open.has(x.id);
  const more = isOpen ? readMarks(x.id) : button('open', 'פירוש', 'small', `data-id="${x.id}"`);
  return `<div class="line"><p class="src">${esc(origin(x))}</p>${textOf(x)}
    ${isOpen ? `<p class="he">${esc(x.he)}</p>${soft(mixed(x.n))}` : ''}
    ${bar(listen(x), more)}</div>`;
}
function fromHebrew(x, { shown }) {
  const isShown = shown.has(x.id);
  const told = toldMark(x.id);
  const marks = [
    pressed('ty', x.id, 'ידעתי לומר', told === 1, 'yes'),
    pressed('tn', x.id, 'עוד לא', told === 0, 'nay'),
  ];
  const show = button('show', 'איך אומרים את זה?', 'small', `data-id="${x.id}"`);
  return `<div class="line"><p class="src">מעברית לערבית${isShown ? `. ${esc(origin(x))}` : ''}</p><p style="font-size:20px">${esc(x.he)}</p>
    ${isShown ? textOf(x) + about(x) + bar(listen(x), ...marks) : bar(show)}</div>`;
}

// Has he understood it, and how?
function readMarks(id) {
  const v = readMark(id);
  const how = `<button class="by" data-act="by" data-id="${id}" aria-label="לשנות">${dot(v)} ${v === 1 ? 'מהכתוב' : 'בעזרת השמיעה'}</button>`;
  return `${pressed('y', id, 'הבנתי', v > 0, 'yes')}${pressed('n', id, 'עוד לא', v === 0, 'nay')}${v > 0 ? how : ''}`;
}
