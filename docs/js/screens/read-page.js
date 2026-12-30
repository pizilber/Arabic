// One page to read: a passage of the story, a part of an interview, or the sentences of a day. What it looks like
// stands in read-view.js.
import { bare } from '../course/arabic.js';
import { itemClips } from '../course/clips.js';
import { byId, days } from '../course/content.js';
import { origin } from '../course/origin.js';
import { askedInHebrew, changeHow, markRead, markTold, understood } from '../course/reading.js';
import { progress, saveProgress, saveSettings, settings } from '../phone/store.js';
import { playItem } from '../recordings/play-item.js';
import { $, ar, esc, mixed } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { closeSheet, sheet, toast } from '../ui/overlay.js';
import { button, soft, two } from '../ui/parts.js';
import { sooner } from '../words/schedule.js';
import { readView } from './read-view.js';
import { wordSheet } from './word-sheet.js';
import { wordTap } from './word-tap.js';

let running = null; // the page is read aloud
function halt() {
  running?.abort();
  running = null;
}

export function readPage(app, id) {
  const part = byId.get(id) ?? null; // a passage …
  const day = part ? null : days.find((x) => x.id === id); // … or a day
  if (!part && !day) {
    location.hash = '#/read';
    return;
  }
  const lines = (part ?? day).s;
  const known = (x) => understood(part?.id ?? x.id);
  const page = {
    part,
    day,
    next: nextPage(part, day),
    // from Hebrew to Arabic. Fixed for this visit, so that nothing turns around under his finger
    turned: new Set(lines.filter((x, i) => askedInHebrew(x, i, known(x))).map((x) => x.id)),
    shown: new Set(), // of those: he has said them, and sees them now
    open: new Set(), // sentences whose meaning he sees. "answer": of the question
    meanings: false, // the whole passage with its meaning
  };
  const played = new Set(); // what he heard on this visit, before saying whether he understood

  const draw = () => {
    app.innerHTML = readView(page);
  };
  const redraw = () => {
    const y = scrollY;
    draw();
    scrollTo(0, y);
  };
  const heard = (x) => {
    played.add(x.id);
    if (part) played.add(part.id);
  };
  const play = (x, opt) => playItem(itemClips(x)[0], opt);

  const playAll = async () => {
    if (running) return halt();
    if (part) played.add(part.id);
    const c = new AbortController();
    running = c;
    try {
      for (const x of lines) {
        const line = $(`[data-line="${x.id}"]`, app);
        line?.classList.add('on');
        played.add(x.id);
        const ok = await play(x, { signal: c.signal });
        line?.classList.remove('on');
        if (!ok) break;
      }
    } catch {
      app.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
    } finally {
      if (running === c) running = null;
    }
  };
  // A sentence of a passage that stands there in Hebrew
  const sayIt = (x) => {
    halt();
    turnSheet(x, {
      play: (opt) => play(x, opt),
      seen: () => played.add(x.id),
      closed() {
        page.shown.add(x.id);
        redraw();
      },
    });
  };

  // Each gets the id of the sentence, and is followed by drawing the page anew, unless it returns false
  const actions = {
    play() {
      playAll();
      return false;
    },
    one(i) {
      halt();
      played.add(i);
      play(byId.get(i));
      return false;
    },
    turn(i) {
      sayIt(byId.get(i));
      return false;
    },
    show(i) {
      page.shown.add(i);
      played.add(i);
      redraw();
      play(byId.get(i));
      return false;
    },
    async learnall() {
      app.querySelectorAll('.fold [data-word]').forEach((x) => sooner(x.dataset.word));
      await saveProgress();
      toast('הוספתי לתחילת התור של המילים החדשות.');
      return false;
    },
    vowels: () => saveSettings({ vowels: !settings.vowels }),
    all() {
      page.meanings = !page.meanings;
    },
    open: (i) => void page.open.add(i),
    answer: () => void page.open.add('answer'),
    y: (i) => markRead(i, true, played.has(i)),
    n: (i) => markRead(i, false),
    by: changeHow,
    ty: (i) => markTold(i, true),
    tn: (i) => markTold(i, false),
  };
  app.onclick = async (e) => {
    const word = e.target.closest('[data-w]');
    const row = e.target.closest('[data-word]');
    const b = e.target.closest('[data-act]');
    if (word || row) halt();
    if (word) return wordTap(word, byId.get(word.closest('[data-line]').dataset.line), heard);
    if (row) return wordSheet(row.dataset.word, draw);
    if (b && (await actions[b.dataset.act]?.(b.dataset.id)) !== false) redraw();
  };
  draw();
  return halt;
}

function nextPage(part, day) {
  const list = part ? part.of.p : days;
  return list[list.indexOf(part ?? day) + 1] ?? null;
}

// He says it, and then sees and hears it. play(options): the sentence. seen(): he sees the Arabic. closed(): the sheet
// is closed again
function turnSheet(x, { play, seen, closed }) {
  const speeds = two(
    button('again', `${icon('play')} שוב`, 'small wide'),
    button('slow', `${icon('slow')} לאט`, 'small wide'),
  );
  const text = settings.vowels ? x.ar : bare(x.ar);
  const act = async (a) => {
    if (a === 'again' || a === 'slow') return void play({ rate: a === 'slow' ? settings.slow : 1 });
    progress.tells[x.id] = { yes: 1, no: 0 }[a];
    closeSheet();
    await saveProgress();
  };
  sheet(
    `<p class="src">מעברית לערבית</p><p style="font-size:22px;font-weight:700">${esc(x.he)}</p>${button('show', 'איך אומרים את זה?', 'main')}`,
    () => {
      seen();
      sheet(
        `<p class="src">${esc(origin(x))}</p>${ar(text, 'text')}<p>${esc(x.he)}</p>${x.n ? soft(mixed(x.n)) : ''}
        ${speeds}${two(button('no', 'עוד לא'), button('yes', 'ידעתי לומר', 'main'))}`,
        act,
        closed,
      );
      play();
    },
  );
}
