// The reading tab: the story and the sentences of each week, and the interviews.
import { talks, weeks } from '../course/content.js';
import { partName, readMark, toldMark, understood } from '../course/reading.js';
import { currentWeek, partDone } from '../course/srs.js';
import { settings } from '../phone/store.js';
import { count, esc } from '../ui/html.js';
import { fold, rows, section, soft } from '../ui/parts.js';

export function readIndex(app) {
  // this week and the interview he is in are open, the others are one line each
  const now = currentWeek();
  const open = (p) => !understood(p.id) && !partDone(p);
  const talk = talks.find((t) => t.p.some(open)) ?? talks.at(-1);
  const others = [...weeks.filter((w) => w !== now).map(weekLine), ...talks.filter((t) => t !== talk).map(talkLine)];
  const turned = settings.mixRead ? ' משפט שכבר הבנת חוזר בעברית, ואתה אומר אותו בערבית.' : '';
  app.innerHTML = `<h1>קריאה</h1>${soft(`הקש על מילה כדי לראות פירוש ולשמוע אותה.${turned}`)}
    ${section(`הסיפור: ${esc(now.story.he)}`, rows(now.story.p, partRow))}
    ${talk ? section(`ריאיון אמיתי: ${esc(talk.he)}`, soft(esc(talk.about)) + rows(talk.p, partRow)) : ''}
    ${section(`המשפטים של שבוע ${now.week}`, rows(now.days, dayRow))}
    ${others.length ? section('עוד לקריאה', others.join('')) : ''}`;
}

const weekLine = (w) =>
  fold(
    `שבוע ${w.week}: ${w.he}`,
    `<div class="in"><h3>הסיפור: ${esc(w.story.he)}</h3>${rows(w.story.p, partRow)}<h3>המשפטים</h3>${rows(w.days, dayRow)}</div>`,
  );
const talkLine = (t) =>
  fold(`ריאיון אמיתי: ${t.he}`, `<div class="in">${soft(esc(t.about))}${rows(t.p, partRow)}</div>`);

/** A round mark. 1: full, 0.5: half, 0: red, nothing: empty. */
export const dot = (v) => `<i class="dot ${{ 1: 'y', 0.5: 'h', 0: 'n' }[v] ?? ''}"></i>`;
const row = (id, title, small, v) =>
  `<a class="row" style="color:inherit;font-weight:400;text-decoration:none" href="#/read/${id}"><span>${title}<small>${small}</small></span>${dot(v)}</a>`;

const partRow = (p) => row(p.id, partName(p), esc(p.q), readMark(p.id));
function dayRow(d) {
  const marks = d.s.map((x) => readMark(x.id));
  const yes = marks.filter((v) => v > 0).length;
  const helped = marks.filter((v) => v === 0.5).length;
  const told = d.s.filter((x) => toldMark(x.id) === 1).length;
  let text = `${marks.length} משפטים`;
  if (yes) {
    text = `${yes} מתוך ${marks.length} מובנים בקריאה`;
    if (helped) text += `, ${helped} מהם בעזרת השמיעה`;
    if (told) text += `. ${count(told, 'משפט אחד', 'משפטים')} אמרת בערבית`;
  }
  let v = marks.includes(0) ? 0 : undefined;
  if (yes === marks.length) v = helped ? 0.5 : 1;
  return row(d.id, `יום ${d.n}: ${esc(d.he)}`, text, v);
}
