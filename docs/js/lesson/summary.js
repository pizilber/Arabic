// The end of a lesson: what he understood, what comes back, and the words that he can tap.
import { arKey } from '../course/clips.js';
import { SPANS } from '../course/length.js';
import { today } from '../course/srs.js';
import { settings } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { wordRow, wordSheet } from '../screens/word-sheet.js';
import { wordTap } from '../screens/word-tap.js';
import { count, esc, tappable } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { rows, section, soft } from '../ui/parts.js';
import { book } from '../words/schedule.js';

/** After a lesson that has shown that he is ready for longer sentences. */
export const longerNext = (n) =>
  n === SPANS.at(-1)
    ? 'מהפעם הבאה יבואו משפטים בכל אורך, וגם קטעים מהסיפור.'
    : `מהפעם הבאה יבואו גם משפטים של ${n} מילים.`;

const isWord = (x) => x.kind === 'v' || x.kind === 'o';
// A word that is new today was not forgotten
const isNew = (x) => book(x.say)[x.id]?.first === today();

export function summary(app, session, leave) {
  const all = [...session.scores].filter(([x]) => x.kind !== 'p');
  const isMarked = ([, score]) => score !== null;
  const words = all.filter(([x]) => isWord(x)).filter(isMarked);
  const pieces = all.filter(([x]) => !isWord(x)); // sentences and forms
  const byEar = pieces.filter(([x]) => !x.say);
  const said = pieces.filter(([x]) => x.say).filter(isMarked);
  const unclear = ([, score]) => score < 1.5;
  const missed = pieces
    .filter(isMarked)
    .filter(unclear)
    .map(([x]) => x);
  const lost = words.filter(unclear).map(([x]) => x);
  const onlyWords = session.plan.steps.every((s) => s.type === 'words');

  const title = !session.finished ? 'עצרת באמצע' : onlyWords ? 'סיימת סיבוב' : 'סיימת להיום';
  app.innerHTML = `<div class="gap"><h1>${title}</h1>
    ${howManyPieces(all, byEar, byEar.filter(isMarked))}
    ${howManySaid(said)}
    ${howManyWords(words, lost)}
    ${session.longer ? `<p><b>${longerNext(session.longer)}</b></p>` : ''}
    ${missed.length ? section('חוזר בפעם הבאה', rows(missed, missedRow) + soft('פספסת מילה מסוימת? הקש עליה, ומשם אפשר להכניס אותה לכרטיסים.')) : ''}
    ${wordRows(
      'מילים שלא זכרת',
      lost.filter((x) => !isNew(x)),
    )}
    ${wordRows('מילים חדשות', lost.filter(isNew))}
    <button class="btn main" data-leave>${onlyWords ? 'חזרה למילים' : 'חזרה למסך הראשי'}</button></div>`;

  const find = (id) => missed.find((x) => x.id === id);
  app.onclick = (e) => {
    const play = e.target.closest('[data-play]');
    const token = e.target.closest('[data-w]');
    const word = e.target.closest('[data-word]');
    if (play) player.clip(arKey(find(play.dataset.play)), { rate: settings.rate });
    if (token) wordTap(token, find(token.closest('[data-line]').dataset.line), () => {});
    if (word) wordSheet(word.dataset.word);
    if (e.target.closest('[data-leave]')) leave();
  };
}

function howManyPieces(all, pieces, marked) {
  const right = marked.filter(([, score]) => score === 2).length;
  if (marked.length) return `<p>הבנת ${right} מתוך ${marked.length} בשמיעה ראשונה.</p>`;
  if (pieces.length) return `<p>שמעת ${count(pieces.length, 'פריט אחד', 'פריטים')}.</p>`;
  return all.length ? '' : '<p>עוד לא עברת על אף משפט.</p>';
}
function howManySaid(said) {
  const right = said.filter(([, score]) => score === 2).length;
  return said.length ? `<p>מעברית לערבית: ידעת לומר ${right} מתוך ${said.length}.</p>` : '';
}
// New words are counted apart from those that he could remember
function howManyWords(words, lost) {
  const old = words.filter(([x]) => !isNew(x)).length;
  const gone = lost.filter((x) => !isNew(x)).length;
  const fresh = lost.length - gone;
  const remembered = old ? `<p>זכרת ${old - gone} מתוך ${count(old, 'מילה אחת', 'מילים')}.</p>` : '';
  return remembered + (fresh ? `<p>${count(fresh, 'מילה חדשה אחת', 'מילים חדשות')}.</p>` : '');
}
const missedRow = (x) =>
  `<div class="row"><span><span class="text" lang="ar" dir="rtl" data-line="${x.id}">${tappable(x.ar, true)}</span><small>${esc(x.he)}</small></span><button class="icon" data-play="${x.id}" aria-label="השמעה">${icon('play')}</button></div>`;
const wordRows = (title, list) =>
  list.length
    ? section(
        title,
        rows(list, (x) => wordRow(x.w ?? x, x.say)),
      )
    : '';
