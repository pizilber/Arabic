// A word that he taps in a text: what it means, how it sounds, and into the cards with it.
import { tokens } from '../course/arabic.js';
import { itemClips, wordClip } from '../course/clips.js';
import { meaning } from '../course/content.js';
import { voiceOf } from '../course/origin.js';
import { real } from '../course/real.js';
import { progress, saveProgress } from '../phone/store.js';
import { prepare } from '../recordings/need.js';
import { playItem } from '../recordings/play-item.js';
import { studio } from '../recordings/studio.js';
import { $, ar, esc, mixed } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { closeSheet, sheet, toast } from '../ui/overlay.js';
import { button, two } from '../ui/parts.js';
import { bank, idOf } from '../words/bank.js';
import { addOwn, card } from '../words/own.js';
import { LEVELS, level, sooner } from '../words/schedule.js';
import { literary } from './word-sheet.js';

// The other words of the passage are recorded in the same request, so the next taps are instant
function neighbours(token, item) {
  const first = wordClip(token, item);
  if (real.has(first.key)) return [first]; // comes with the app
  const lines = (item.part ?? item.day).s;
  const seen = new Set([first.text]);
  const out = [];
  for (const t of [item, ...lines].flatMap((x) => tokens(x.ar))) {
    const c = wordClip(t, item);
    if (seen.has(c.text) || c.text.length < 2) continue;
    seen.add(c.text);
    out.push(c);
  }
  const others = studio.missing(out).filter((c) => !real.has(c.key));
  return [first, ...others.slice(0, 9)];
}

/** el: the word on the screen. item: its sentence. heard(item): runs when he plays the sentence from here. */
export function wordTap(el, item, heard) {
  const token = el.dataset.w;
  const id = idOf(token);
  const known = id && progress.words[id];
  el.classList.add('on');

  const playWord = () => {
    const list = neighbours(token, item);
    const [{ key }] = list;
    if (!studio.have.has(key) && (real.has(key) || !studio.over())) studio.want(list, { front: true });
    playItem(list[0]);
  };
  const learn = async () => {
    // a word without a card becomes one of his own, with the first of its meanings
    const he = meaning(token)
      .replace(/\s*\([^)]*\)/g, '')
      .split('. ')[0];
    const own = id ? null : card(token, he);
    if (own?.he) await addOwn([own], 'learn');
    if (id || own.he) {
      sooner(id ?? own.id);
      await saveProgress();
      prepare();
      toast(known ? 'היא תחזור היום בכרטיסים.' : 'היא ראשונה בתור של המילים החדשות.');
    }
    closeSheet();
  };

  const what = known ? `${LEVELS[level(id)]}. לחזור עליה היום` : 'ללמוד את המילה';
  sheet(
    `<p class="src">הקול: ${esc(voiceOf({ k: wordClip(token, item).key }))}</p>${ar(token, 'word')}<p style="font-size:20px">${mixed(meaning(token) || 'אין פירוש שמור למילה הזאת.')}</p>${literary(bank.get(id))}
    ${two(button('w', `${icon('play')} המילה`), button('s', `${icon('play')} המשפט`))}
    ${button('learn', `${icon('cards')} ${what}`, 'small wide')}
    <div id="more">${button('he', 'פירוש המשפט', 'quiet')}</div>`,
    (act) => {
      if (act === 'w') playWord();
      if (act === 's') {
        heard(item);
        playItem(itemClips(item)[0]);
      }
      if (act === 'he') $('#more').innerHTML = `<p>${esc(item.he)}</p>`;
      if (act === 'learn') learn();
    },
    () => el.classList.remove('on'),
  );
}
