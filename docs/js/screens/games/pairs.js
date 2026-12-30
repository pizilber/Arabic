// Pairs: every word to its meaning, five at a time. By ear alone, or with the writing.
import { itemClips } from '../../course/clips.js';
import { saveSettings, settings } from '../../phone/store.js';
import { player } from '../../recordings/player.js';
import { isRecorded, studio } from '../../recordings/studio.js';
import { arIn, count, esc } from '../../ui/html.js';
import { icon } from '../../ui/icons.js';
import { segments } from '../../ui/parts.js';
import { bank } from '../../words/bank.js';
import { TOO_FEW, pool, shuffle } from './pool.js';

const SIZE = 5;
const BOARDS = 3;

export function pairs(on) {
  // no two words with the same meaning on one board
  const seen = new Set();
  const list = pool(isRecorded, SIZE * BOARDS)
    .filter((w) => !seen.has(w.he) && seen.add(w.he))
    .slice(0, SIZE * BOARDS);
  if (list.length < SIZE) return void on.empty(TOO_FEW);
  studio.want(list.map((w) => itemClips(w)[0]));
  const boards = Math.floor(list.length / SIZE);
  let b = -1;
  let bad = 0;
  let sides = null; // the words in the order of each side: { ar, he }
  let hot = {}; // the id that is chosen on each side
  let gone = new Set(); // ids of the pairs that he has found
  let timer = 0;

  const draw = () => {
    const byEar = settings.pairs === 'ear';
    const tile = (w, side) => {
      const found = gone.has(w.id);
      const look = found ? 'y' : hot[side] === w.id ? 'on' : '';
      const arabic = byEar && !found ? icon('ear') : arIn(w.ar);
      return `<button data-side="${side}" data-id="${esc(w.id)}" class="${look}" ${found ? 'disabled' : ''}>${side === 'he' ? esc(w.he) : arabic}</button>`;
    };
    const how = segments('איך', 'data-m', [
      ['ear', 'רק בשמיעה', byEar],
      ['text', 'עם הכתב', !byEar],
    ]);
    const lines = sides.ar.map((w, k) => tile(w, 'ar') + tile(sides.he[k], 'he'));
    on.box.innerHTML = `${how}<div class="pairs">${lines.join('')}</div>`;
  };
  const show = () => {
    if (++b >= boards) {
      return on.end(bad ? `${count(bad, 'טעות אחת', 'טעויות')} ב-${boards} לוחות.` : 'בלי אף טעות.');
    }
    const words = list.slice(b * SIZE, (b + 1) * SIZE);
    sides = { ar: shuffle(words), he: shuffle(words) };
    hot = {};
    gone = new Set();
    on.at(b, boards);
    draw();
  };

  const right = (id, side) => {
    gone.add(id);
    hot = {};
    if (side === 'he') player.cue('good').catch(() => {});
    draw();
    if (gone.size < SIZE) return;
    clearTimeout(timer);
    timer = setTimeout(show, 1100);
  };
  // The sound stays chosen, only the wrong meaning is let go
  const wrong = () => {
    bad++;
    on.miss(bank.get(hot.ar));
    player.cue('miss').catch(() => {});
    const { he } = hot;
    delete hot.he;
    draw();
    on.box.querySelector(`[data-side=he][data-id="${CSS.escape(he)}"]`)?.classList.add('n');
  };
  on.app.onclick = async (e) => {
    const how = e.target.closest('[data-m]');
    const tile = e.target.closest('[data-side]');
    if (how) {
      await saveSettings({ pairs: how.dataset.m });
      return draw();
    }
    if (!tile || tile.disabled) return;
    const { side, id } = tile.dataset;
    hot[side] = id;
    if (side === 'ar') on.say(bank.get(id));
    if (!hot.ar || !hot.he) return draw();
    if (hot.ar === hot.he) right(id, side);
    else wrong();
  };
  show();
  return () => clearTimeout(timer);
}
