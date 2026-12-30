// The roots tab: short stories about words of the bank, for pleasure only. Reading here changes nothing in the reviews.
import { itemClips } from '../course/clips.js';
import { today } from '../course/srs.js';
import {
  isRead,
  lastStories,
  stories,
  storiesOf,
  storyTypes,
  timeToAsk,
  unseen,
  waiting,
  wordsOfStory,
} from '../course/stories.js';
import { progress, saveProgress } from '../phone/store.js';
import { prepare } from '../recordings/need.js';
import { playItem } from '../recordings/play-item.js';
import { studio } from '../recordings/studio.js';
import { $, ar, arIn, count, esc, mixed } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { closeSheet, sheet, toast } from '../ui/overlay.js';
import { button, fold, iconButton, link, outside, rows, section, soft, two, wayBack } from '../ui/parts.js';
import { bank } from '../words/bank.js';
import { senses } from '../words/meanings.js';
import { addOwn, card } from '../words/own.js';
import { sooner } from '../words/schedule.js';
import { wordRow, wordSheet } from './word-sheet.js';

const kindOf = (s) => storyTypes()[s.t][0];
const firstWord = (s) => bank.get(s.w[0]);
// What its words mean, in full when there is room for it
function meansOf(s) {
  const he = s.w.map((id) => bank.get(id).he);
  const text = he.join(' · ');
  return text.length > 28 ? he.map((h) => senses(h)[0]).join(' · ') : text;
}

// ---------- the tab ----------
export function rootsHome(app) {
  const draw = () => {
    app.innerHTML = homeView();
  };
  app.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'ask') askForMore(draw);
    if (act === 'later') {
      progress.roots.asked = today();
      await saveProgress();
      draw();
    }
  };
  if (unseen()) {
    progress.roots.seen = lastStories();
    saveProgress();
  }
  draw();
}

function homeView() {
  const open = waiting();
  const [first] = open;
  const askNow = first ? '' : button('ask', 'לבקש סיפורים חדשים', 'main');
  const read = first ? link(`#/roots/${first.id}`, `${icon('roots')} לקרוא`, 'main') : askNow;
  const day = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<h1>שורשים</h1>
    <div class="home">${tile(first)}</div>
    <div class="gap">${read}${first ? reminder() : ''}</div>
    ${
      open.length > 1
        ? section(
            'הבאים בתור',
            rows(open.slice(1, 5), (s) => row(s, kindOf(s))),
          )
        : ''
    }
    ${section('כל הסיפורים', storyTypes().map(typeRows).join(''))}
    <section class="gap-s">${soft(`סיפורים קצרים על מילים מהמאגר, לקריאה בלבד. הם לא משפיעים על החזרות. האחרונים נוספו ב-${day.format(new Date(lastStories()))}.`)}
    ${first ? button('ask', 'לבקש סיפורים חדשים', 'quiet') : ''}</section>`;
}
function tile(first) {
  if (!first) {
    return `<div class="sign" style="margin-top:14px">${ar('خَلَص')}<p class="he">קראת את כל הסיפורים</p><small>אפשר לבקש עוד</small></div>`;
  }
  const words = first.w.map((id) => esc(bank.get(id).ar)).join(' &nbsp;');
  return `<a href="#/roots/${first.id}" class="sign" style="margin-top:14px"><div class="ar" lang="ar" dir="rtl">${words}</div><p class="he">${mixed(first.h)}</p><small>${esc(kindOf(first))}</small></a>`;
}
function reminder() {
  const n = timeToAsk();
  if (!n) return '';
  const choice = two(button('ask', 'לבקש סיפורים', 'small wide'), button('later', 'לא עכשיו', 'small wide'));
  return `<div class="note calm gap-s"><p>מאז הסיפורים האחרונים נוספו ${n} מילים חדשות.</p>${choice}</div>`;
}
const row = (s, small) =>
  `<a class="row to" href="#/roots/${s.id}"><span>${mixed(s.h)}<small>${esc(small)}</small></span>${arIn(firstWord(s).ar)}<i class="dot ${isRead(s) ? 'y' : ''}"></i></a>`;
function typeRows([name, about], type) {
  const list = stories().filter((s) => s.t === type);
  if (!list.length) return '';
  const inner = soft(esc(about)) + rows(list, (s) => row(s, meansOf(s)));
  return fold(`${name} (${list.length})`, `<div class="in">${inner}</div>`, list.every(isRead));
}

// ---------- one story ----------
export function rootsStory(app, id) {
  const s = stories().find((x) => x.id === id);
  if (!s) {
    location.replace('#/roots');
    return;
  }
  if (!isRead(s)) {
    progress.roots.read[s.id] = today();
    saveProgress();
  }
  const [next] = waiting();
  const words = wordsOfStory(s).map((w) => bank.get(w));
  const extra = (s.add ?? []).map(([a, he]) => card(a, he)); // relatives that are not in the bank
  let ctl = null;
  const say = (w, others = []) => {
    ctl?.abort();
    ctl = new AbortController();
    const [clip] = itemClips(w);
    // what the story still lacks is recorded in the same request, so the next taps are instant
    if (!studio.have.has(clip.key) && !studio.over()) {
      const more = studio.missing(others.map((x) => itemClips(x)[0])).filter((c) => c.key !== clip.key);
      studio.want([clip, ...more.slice(0, 9)], { front: true });
    }
    playItem(clip, { signal: ctl.signal }).catch(() => {});
  };
  const draw = () => {
    const y = scrollY;
    app.innerHTML = storyView(s, { words, extra, next });
    scrollTo(0, y);
  };
  const add = async (w) => {
    await addOwn([w], 'learn');
    sooner(w.id);
    await saveProgress();
    prepare();
    toast('נוספה. היא ראשונה בתור של המילים החדשות.');
    draw();
  };
  app.onclick = (e) => {
    const word = e.target.closest('[data-word]');
    const spoken = e.target.closest('[data-say]');
    const { act, i } = e.target.closest('[data-act]')?.dataset ?? {};
    if (word) return wordSheet(word.dataset.word, draw);
    if (spoken) return say(bank.get(spoken.dataset.say), words);
    if (act === 'hear') say({ ...extra[+i], kind: 'v' });
    if (act === 'add') add(extra[+i]);
  };
  draw();
  return () => ctl?.abort();
}

function storyView(s, { words, extra, next }) {
  const paragraphs = s.p.map((p) => `<p>${withWords(p)}</p>`).join('');
  const maybe = s.maybe ? soft(`<b>משוער.</b> ${mixed(s.maybe)}`) : '';
  const sources = s.src.map(([name, url]) => (url ? outside(esc(url), esc(name)) : mixed(name))).join(', ');
  const onward = next
    ? link(`#/roots/${next.id}`, `<span>הסיפור הבא: ${mixed(next.h)}</span>`)
    : link('#/roots', 'חזרה לשורשים');
  return `<div class="top" style="margin-bottom:4px">${wayBack('#/roots', 'חזרה לשורשים')}<span class="soft" style="flex:1">${esc(kindOf(s))}</span></div>
    <h1>${mixed(s.h)}</h1>
    <div class="home"><div class="sign" style="margin:14px 0 16px"><div class="ar" lang="ar" dir="rtl">${s.w.map(spokenWord).join(' ')}</div><small>${esc(meansOf(s))}</small></div></div>
    <div class="tale">${paragraphs}${maybe}</div>
    ${extra.length ? section('אפשר להוסיף למאגר', `<div class="rows">${extra.map(extraRow).join('')}</div>`) : ''}
    ${section(words.length > 1 ? 'המילים בסיפור' : 'המילה בסיפור', rows(words, wordRow))}
    <section class="gap"><p class="src">מקורות: ${sources}</p>${onward}</section>`;
}
const spokenWord = (id) =>
  `<button type="button" data-say="${esc(id)}" lang="ar" dir="rtl">${esc(bank.get(id).ar)}</button>`;
function extraRow(w, i) {
  if (bank.has(w.id)) return wordRow(bank.get(w.id));
  const data = `data-i="${i}"`;
  return `<div class="row"><span>${ar(w.ar)}<small>${esc(w.he)}</small></span>${iconButton('hear', 'play', 'לשמוע', data)}${button('add', 'להוסיף', 'small', data)}</div>`;
}
// {id} in the text is a word that can be heard. It keeps the prefix before it and the comma after it on its own line
function withWords(paragraph) {
  const tie = (t) => mixed(t.replace(/-(?=\S)/g, '-\u2060')); // and a hyphen does not end a line
  const pieces = paragraph.split(/([^\s{]*\{[^}]+\}[^\s{]*)/);
  return pieces
    .map((piece, i) => {
      if (i % 2 === 0) return tie(piece);
      const [before, id, after] = piece.split(/[{}]/);
      return `<span class="one">${tie(before)}${spokenWord(id)}${tie(after)}</span>`;
    })
    .join('');
}

// ---------- asking for more ----------
// Stories are written and checked in a chat with Claude. His own lists are only on this phone, so the request brings
// along those of his words that no story has used yet
function ownWithoutStory() {
  const given = new Set(stories().flatMap((s) => (s.add ?? []).map(([a, he]) => card(a, he).id)));
  const own = [...bank.values()].filter((w) => w.own && !storiesOf(w.id).length && !given.has(w.id));
  return own.slice(-80).reverse();
}
export function request() {
  const own = ownWithoutStory().map((w) => `${w.ar} = ${w.he}`);
  const parts = [
    'תוסיף סיפורים חדשים לטאב "שורשים" באפליקציית הערבית (pizilber/Arabic ב-GitHub). ההנחיות לכתיבה, ורעיונות שכבר נבדקו, נמצאים ב-content/roots.txt.',
    `קראתי ${stories().filter(isRead).length} מתוך ${stories().length} סיפורים.`,
  ];
  if (own.length) {
    parts.push(
      `אלה מילים מהרשימות שלי, שנמצאות רק בטלפון. אם יש לחלק מהן סיפור טוב, תוסיף אותן למאגר ותכתוב עליהן:\n${own.join('\n')}`,
    );
  }
  return parts.join('\n\n');
}
function askForMore(changed) {
  const text = request();
  const n = ownWithoutStory().length;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = $('#req', box);
      t.hidden = false;
      t.value = text;
      t.select();
      return toast('לא הצלחתי להעתיק. אפשר לסמן את הטקסט ולהעתיק ידנית.', 5000);
    }
    progress.roots.asked = today();
    await saveProgress();
    closeSheet();
    toast("הבקשה הועתקה. הדבק אותה בצ'אט עם Claude.", 5000);
    changed();
  };
  const own = n ? soft(`הבקשה כוללת ${count(n, 'מילה אחת', 'מילים')} מהרשימות שלך, כי הן נמצאות רק בטלפון הזה.`) : '';
  const box = sheet(
    `<h2>לבקש סיפורים חדשים</h2>
    <p>הסיפורים נכתבים ונבדקים מול מילונים בצ'אט עם Claude. הכפתור מעתיק בקשה מוכנה, ומה שנשאר הוא להדביק אותה שם.</p>
    ${own}
    ${button('copy', 'להעתיק את הבקשה', 'main')}<textarea id="req" readonly hidden aria-label="הבקשה"></textarea>`,
    copy,
  );
}
