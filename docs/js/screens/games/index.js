// Games with the words of the bank. A mistake brings the word back sooner. A success changes nothing in the schedule,
// because picking one of four is easier than remembering. Each game gets "on", the table that it is played on, and
// returns a function that stops it, if it needs one.
import { itemClips } from '../../course/clips.js';
import { today } from '../../course/srs.js';
import { progress, saveProgress } from '../../phone/store.js';
import { playItem } from '../../recordings/play-item.js';
import { $, esc } from '../../ui/html.js';
import { button, link, progressBar, rows, section, wayBack } from '../../ui/parts.js';
import { lead } from '../../words/meanings.js';
import { sooner } from '../../words/schedule.js';
import { wordRow, wordSheet } from '../word-sheet.js';
import { build } from './build.js';
import { minute } from './minute.js';
import { pairs } from './pairs.js';
import { catchWord, gap, pictures } from './quiz.js';

export const GAMES = [
  { id: 'catch', icon: 'ear', he: 'תפוס את המילה', what: 'איזו מילה הייתה במשפט?', play: catchWord },
  { id: 'build', icon: 'bricks', he: 'לבנות משפט', what: 'מסדרים מילים, מהשמיעה או מהעברית', play: build },
  { id: 'pics', icon: 'pic', he: 'תמונות', what: 'ממילה לתמונה, ומתמונה למילה', play: pictures },
  { id: 'pairs', icon: 'pairs', he: 'זוגות', what: 'לכל מילה הפירוש שלה', play: pairs },
  { id: 'minute', icon: 'clock', he: 'דקה אחת', what: 'נכון או לא? כמה שיותר', play: minute },
  { id: 'gap', icon: 'gap', he: 'מילה חסרה', what: 'קוראים ומשלימים', play: gap },
];
export const isGame = (id) => GAMES.some((g) => g.id === id);

/** again(): the same game once more. */
export function game(app, id, again) {
  document.body.classList.add('full');
  app.innerHTML = `${progressBar(wayBack('#/words', 'לסיים', 'close'), 0, '')}<div class="stage" id="play"></div>`;
  const g = GAMES.find((x) => x.id === id);
  const table = new Table(app, g, again);
  const stop = g.play(table);
  return () => {
    table.hush();
    stop?.();
  };
}

class Table {
  missed = new Map(); // words that he got wrong
  began = Date.now();
  ctl = null;

  constructor(app, game, again) {
    Object.assign(this, { app, game, again, box: $('#play') });
  }

  /** Plays the Arabic of a word or a sentence. */
  async say(x, rate = 1) {
    this.hush();
    this.ctl = new AbortController();
    try {
      return await playItem(itemClips(x)[0], { rate, signal: this.ctl.signal });
    } catch {
      return false;
    }
  }
  hush() {
    this.ctl?.abort();
  }
  /** Question i of n. */
  at(i, n) {
    this.fill(i / n, i < n ? `${i + 1} מתוך ${n}` : '');
  }
  fill(share, text) {
    $('.meter i', this.app).style.width = `${100 * share}%`;
    $('#pos').textContent = text;
  }
  /** He got this word wrong. say: he was asked in Hebrew. */
  miss(w, say = false) {
    if (!w || this.missed.has(w.id)) return;
    this.missed.set(w.id, w);
    sooner(say ? lead(w).id : w.id, today() + 1, say);
    saveProgress();
  }
  /** There is nothing to play with yet. */
  empty(text) {
    this.box.innerHTML = `<p style="text-align:center">${esc(text)}</p>${link('#/words', 'חזרה למילים')}`;
  }
  /** text: how it went. */
  end(text) {
    this.hush();
    const min = Math.max(1, Math.round((Date.now() - this.began) / 60000));
    progress.log.push({ d: today(), at: this.began, min, n: 0, ok: 0, of: 0, game: this.game.id });
    saveProgress();
    document.body.classList.remove('full');
    this.app.innerHTML = `<div class="gap"><h1>${esc(this.game.he)}</h1><p style="font-size:20px">${esc(text)}</p>
      ${this.missed.size ? section('יחזרו מחר', rows([...this.missed.values()], wordRow)) : ''}
      ${button('again', 'עוד משחק', 'main')}${link('#/words', 'חזרה למילים')}</div>`;
    this.app.onclick = (e) => {
      const word = e.target.closest('[data-word]');
      if (word) wordSheet(word.dataset.word);
      if (e.target.closest('[data-act=again]')) this.again();
    };
  }
}
