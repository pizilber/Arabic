// The whole bank: every word, by level and by what he types.
import { bare } from '../course/arabic.js';
import { $, count } from '../ui/html.js';
import { button, header, iconButton, rows, segments, soft, wayBack } from '../ui/parts.js';
import { bank } from '../words/bank.js';
import { lead } from '../words/meanings.js';
import { LEVELS, book, level } from '../words/schedule.js';
import { addWord } from './own-words.js';
import { wordRow, wordSheet } from './word-sheet.js';

const PAGE = 60; // rows at first, and then more
const simple = (s) => bare(s).replace(/[أإآ]/g, 'ا');

export function wordList(app) {
  let query = '';
  let only = -1; // a level, or -1 for all
  let most = PAGE;
  let say = false; // the level in which direction

  const rowsNow = () => {
    const t = simple(query.trim());
    const cardOf = (w) => (say ? lead(w).id : w.id);
    const fits = (w) =>
      (only < 0 || level(cardOf(w), say) === only) &&
      (!t || simple(w.ar).includes(t) || simple(w.x ?? '').includes(t) || w.he.includes(t));
    const due = (w) => book(say)[cardOf(w)]?.due ?? 1e9;
    const list = [...bank.values()].filter(fits).sort((a, b) => due(a) - due(b));
    $('#found').innerHTML = `${soft(count(list.length, 'מילה אחת', 'מילים'))}
      ${rows(list.slice(0, most), (w) => wordRow(w, say))}
      ${list.length > most ? button('more', 'להציג עוד') : ''}`;
  };
  const press = (attribute, chosen) => {
    for (const b of app.querySelectorAll(`[${attribute}]`)) b.setAttribute('aria-pressed', b === chosen);
    most = PAGE;
    rowsNow();
  };

  const directions = [
    ['', 'להבין', true],
    ['1', 'לומר', false],
  ];
  const all = ['הכול', ...LEVELS].map((name, i) => [i - 1, name, i === 0]);
  app.innerHTML = `${header(wayBack('#/words', 'חזרה למילים'), 'כל המילים', iconButton('add', 'plus', 'להוסיף מילה'))}
    <div class="gap"><input type="search" id="find" placeholder="חיפוש בעברית או בערבית" aria-label="חיפוש" autocomplete="off">
    ${segments('כיוון', 'data-w', directions)}
    ${segments('רמת ידיעה', 'data-l', all)}<div id="found"></div></div>`;
  $('#find').oninput = (e) => {
    query = e.target.value;
    most = PAGE;
    rowsNow();
  };
  app.onclick = (e) => {
    const direction = e.target.closest('[data-w]');
    const byLevel = e.target.closest('[data-l]');
    const word = e.target.closest('[data-word]');
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (direction) {
      say = !!direction.dataset.w;
      press('data-w', direction);
    }
    if (byLevel) {
      only = +byLevel.dataset.l;
      press('data-l', byLevel);
    }
    if (word) wordSheet(word.dataset.word, rowsNow, say);
    if (act === 'add') addWord(rowsNow);
    if (act === 'more') {
      most += 100;
      rowsNow();
    }
  };
  rowsNow();
}
