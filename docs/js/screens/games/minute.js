// One minute: he hears a word and sees a meaning. Right or not? As many as he can.
import { itemClips } from '../../course/clips.js';
import { progress, saveProgress } from '../../phone/store.js';
import { player } from '../../recordings/player.js';
import { isRecorded, studio } from '../../recordings/studio.js';
import { $, count } from '../../ui/html.js';
import { icon, star } from '../../ui/icons.js';
import { button, soft } from '../../ui/parts.js';
import { TOO_FEW, pool, wrongAnswers } from './pool.js';

const MINUTE = 60000;

export function minute(on) {
  const list = pool(isRecorded, 30);
  if (list.length < 8) return void on.empty(TOO_FEW);
  const best = progress.best.minute ?? 0;
  studio.want(list.slice(0, 40).map((w) => itemClips(w)[0]));
  let i = -1;
  let right = 0;
  let wrong = 0;
  let w = null; // the word that is heard …
  let shown = null; // … and the one whose meaning stands there
  let busy = false; // he sees the right answer after a mistake
  let end = 0;
  let clock = 0;
  let timer = 0;

  const over = async () => {
    clearInterval(clock);
    clearTimeout(timer);
    if (right > best) {
      progress.best.minute = right;
      await saveProgress();
    }
    on.end(result(right, wrong, best));
  };
  const meaningOf = (word, cls) => {
    $('#mean').textContent = word.he;
    $('#mean').className = cls;
  };
  const next = () => {
    busy = false;
    w = list[++i % list.length];
    shown = Math.random() < 0.5 ? w : wrongAnswers(w, 3)[Math.floor(Math.random() * 3)];
    meaningOf(shown, 'mean');
    on.say(w);
  };
  const begin = () => {
    on.box.innerHTML = `<div class="ask"><p id="mean" class="mean"></p></div>${button('say', `${icon('again')} שוב`, 'small wide')}<div class="opts"><button data-act="y" class="y">נכון</button><button data-act="n" class="n">לא נכון</button></div>`;
    end = Date.now() + MINUTE;
    clock = setInterval(() => {
      const left = Math.max(0, end - Date.now());
      on.fill(left / MINUTE, Math.ceil(left / 1000));
      if (left <= 0) over();
    }, 200);
    next();
  };
  const answer = (yes) => {
    if (busy) return;
    busy = true;
    if (yes === (shown === w)) {
      right++;
      return next();
    }
    wrong++;
    on.miss(w);
    meaningOf(w, 'mean red');
    player.cue('miss').catch(() => {});
    timer = setTimeout(next, 1100);
  };
  on.app.onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'go') begin();
    if (act === 'say') on.say(w);
    if (act === 'y' || act === 'n') answer(act === 'y');
  };
  const record = best ? `השיא שלך: ${best}.` : 'דקה אחת, כמה שיותר מילים.';
  on.box.innerHTML = `<div class="ask">${star}<h2>שומעים מילה ורואים פירוש. נכון או לא?</h2>${soft(record)}</div>${button('go', 'להתחיל', 'main')}`;
  return () => {
    clearInterval(clock);
    clearTimeout(timer);
  };
}

function result(right, wrong, best) {
  const mistakes = wrong ? `, ${count(wrong, 'טעות אחת', 'טעויות')}` : ' בלי טעויות';
  const isBest = right > best && best;
  const record = isBest ? ' שיא חדש!' : best ? ` השיא: ${best}.` : '';
  return `${count(right, 'תשובה נכונה אחת', 'תשובות נכונות')}${mistakes}.${record}`;
}
