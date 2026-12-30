// Building a sentence out of its words. Every second one is asked in Hebrew, and heard only when it is done.
import { bare, tokens } from '../../course/arabic.js';
import { byId } from '../../course/content.js';
import { settings } from '../../phone/store.js';
import { player } from '../../recordings/player.js';
import { arIn, esc } from '../../ui/html.js';
import { icon } from '../../ui/icons.js';
import { button, soft, two } from '../../ui/parts.js';
import { bank, idOf } from '../../words/bank.js';
import { SOON, isSmall, sentencesToPlay, shuffle } from './pool.js';

const SENTENCES = 8;
const wordsOf = (x) => tokens(x.ar).map(bare);

export function build(on) {
  const fits = (x) => wordsOf(x).length > 2 && wordsOf(x).length < 9;
  const list = sentencesToPlay(fits).slice(0, SENTENCES);
  if (list.length < 4) return void on.empty(SOON);
  const strangers = shuffle([...byId.values()].filter((x) => x.kind === 's').flatMap(wordsOf));
  let i = -1;
  let first = 0; // right at the first try
  let now = null; // the sentence that he builds
  const draw = () => {
    on.box.innerHTML = view(now);
  };
  const sound = (rate) => {
    if (!now.say || now.done) on.say(now.x, rate);
  };
  const show = () => {
    if (++i >= list.length) return on.end(`${first} מתוך ${list.length} בניסיון ראשון.`);
    const x = list[i];
    const want = wordsOf(x);
    // two words that were not said, unless it is long enough already
    const more = want.length < 7 ? 2 : 0;
    const others = strangers.filter((t) => !want.includes(t)).slice(i * 2, i * 2 + more);
    now = {
      x,
      want,
      tiles: shuffle([...want, ...others]),
      put: [], // the numbers of the tiles that he has chosen
      tries: 0,
      done: false,
      say: i % 2 === 1, // asked in Hebrew
      order: false, // the right words in another order
    };
    on.at(i, list.length);
    draw();
    on.hush();
    sound();
  };

  const finish = () => {
    if (!now.tries) first++;
    now.done = true;
    const piece = now;
    player
      .cue('good')
      .then(() => {
        if (piece.say && now.done) sound();
      })
      .catch(() => {});
  };
  const check = () => {
    const { want, tiles, put, say } = now;
    if (put.length < want.length) return;
    const chosen = put.map((k) => tiles[k]);
    const wrongAt = chosen.findIndex((t, n) => t !== want[n]);
    if (wrongAt < 0) return finish();
    // from Hebrew another order may be just as good, so with the right words it is not a mistake
    now.order = say && [...chosen].sort().join() === [...want].sort().join();
    if (!now.order && ++now.tries === 1) missedWords(chosen);
    now.put = put.slice(0, wrongAt); // what is right up to the first mistake stays
    player
      .cue('miss')
      .then(() => {
        if (!now.done) sound(settings.slow);
      })
      .catch(() => {});
  };
  // Those that he has not chosen at all
  const missedWords = (chosen) => {
    for (const t of now.want.filter((t, n) => chosen[n] !== t && !chosen.includes(t))) {
      const w = bank.get(idOf(t));
      if (w && !isSmall(w)) on.miss(w, now.say);
    }
  };
  const solve = () => {
    const left = now.tiles.map((_, k) => k);
    const take = (t) =>
      left.splice(
        left.findIndex((k) => now.tiles[k] === t),
        1,
      )[0];
    now.put = now.want.map(take);
    now.done = true;
  };

  on.app.onclick = (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    const add = e.target.closest('[data-on]')?.dataset.on;
    const off = e.target.closest('[data-off]')?.dataset.off;
    if (act === 'say') sound();
    if (act === 'slow') sound(settings.slow);
    if (act === 'next') return show();
    if (now.done) return;
    if (act === 'see') {
      solve();
      sound();
      draw();
    }
    if (add && now.put.length < now.want.length) {
      now.put.push(+add);
      on.hush();
      check();
      draw();
    }
    if (off) {
      now.put = now.put.filter((k) => k !== +off);
      draw();
    }
  };
  show();
}

function view({ x, tiles, put, tries, done, say, order }) {
  const chip = (k, attribute) => `<button ${attribute}="${k}" class="${done ? 'y' : ''}">${arIn(tiles[k])}</button>`;
  const built = put.map((k) => chip(k, 'data-off')).join('');
  const chips = tiles.map((_, k) => (put.includes(k) ? '' : chip(k, 'data-on'))).join('');
  const sounds = two(
    button('say', `${icon('again')} שוב`, 'small wide'),
    button('slow', `${icon('slow')} לאט`, 'small wide'),
  );
  const open = `<div class="chips" lang="ar" dir="rtl">${chips}</div>${tries || order ? button('see', 'להראות את הסדר', 'quiet') : ''}`;
  const otherOrder = '<p class="soft" style="text-align:center">כל המילים נכונות. במשפט המקורי הסדר אחר.</p>';
  return `<div class="ask">${say && !done ? soft('איך אומרים את זה?') : ''}<h2>${done || say ? esc(x.he) : 'מה שמעת?'}</h2></div>
    ${order && !done ? otherOrder : ''}
    <div class="built" lang="ar" dir="rtl">${built || '<span class="soft" lang="he">הקש על המילים לפי הסדר</span>'}</div>
    ${say && !done ? '' : sounds}
    ${done ? button('next', 'הלאה', 'main') : open}`;
}
