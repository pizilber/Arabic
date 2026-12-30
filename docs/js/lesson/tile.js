// What stands on the screen of a lesson at each moment: the tile, the line under it, and the buttons. v: the view of
// the session (session.js).
import { within } from '../course/length.js';
import { origin } from '../course/origin.js';
import { otherWays } from '../screens/word-sheet.js';
import { ar, esc } from '../ui/html.js';
import { icon, star } from '../ui/icons.js';
import { trouble } from '../ui/messages.js';
import { soft, wordPicture } from '../ui/parts.js';
import { hint, ways } from '../words/meanings.js';
import { example } from '../words/uses.js';

const WHAT = {
  words: 'מילה מהמאגר',
  drill: 'מילה',
  review: 'חזרה',
  new: 'משפט חדש',
  grow: 'משפט ארוך יותר',
  retry: 'עוד סיבוב',
  story: 'סיפור',
};

/** How the star moves: play, listen, think, tell or wait. */
export function moodOf(v) {
  if (v.paused) return 'wait';
  if (v.phase === 'wait' || v.phase === 'mark') return v.voice ? 'listen' : 'wait';
  return { intro: 'play', ask: 'play', start: 'wait' }[v.phase] ?? v.phase;
}
/** The frame is red after "I was wrong", and turquoise after "I was right" or while he is listened to. */
export function colorOf({ shown, score }, mood) {
  if (shown && score === 0) return 'r';
  return (shown && score >= 1.5) || (mood === 'listen' && !shown) ? 't' : '';
}
/** The small buttons around the tile. */
export function cornersOf({ item, shown, reply, at, paused }) {
  const passage = item?.kind === 'p';
  return {
    flag: shown && !reply && !passage,
    back: !!item && at >= 2 && !passage && !paused,
    slow: !!item && !paused && !passage && (!item.say || shown),
  };
}

// ---------- the tile ----------
export function faceOf(v) {
  // The source stands above the piece, also while he is still listening
  const source = v.item && !v.reply && (v.shown || !v.item.say);
  return (source ? `<p class="src">${esc(origin(v.item))}</p>` : '') + inside(v);
}
const he = (text) => `<p class="he">${text}</p>`;
function inside(v) {
  const { item, shown, reply } = v;
  if (reply) {
    const parts = reply.parts.map((p) => (p.lang === 'ar' ? ar(p.text) : he(esc(p.text))));
    return soft(esc(reply.q)) + parts.join('');
  }
  if (!item) return v.phase === 'intro' ? `<h2>${esc(v.intro)}</h2>` : star;
  if (v.phase === 'think') {
    const heard = v.heard?.length ? `<p class="said">שמעתי: ${v.heard.map(esc).join('<br>או: ')}</p>` : '';
    return star + heard;
  }
  if (item.kind === 'p') return passage(v);
  if (!shown) return item.say ? inHebrew(item) : star;
  if (item.kind === 'o') return ar(item.ar) + he(esc(item.he)) + otherWays(item.w);
  if (item.kind === 'v') {
    const x = example(item);
    const sentence = x && within(x) ? `<div class="focus"><span>${ar(x.ar)}${esc(x.he)}</span></div>` : '';
    return wordPicture(item) + ar(item.ar) + he(esc(item.he)) + sentence;
  }
  return ar(item.ar) + he(esc(item.he)) + (item.kind === 's' ? forms(item) : '');
}
function passage({ item, shown, line, phase }) {
  if (!shown) return phase === 'play' ? star : star + he(esc(item.q));
  if (line >= 0) return ar(item.s[line].ar) + he(esc(item.s[line].he));
  return soft(esc(item.q)) + he(`<b>${esc(item.a)}</b>`);
}
function inHebrew(item) {
  if (item.kind !== 'o') return `<p class="asked">${esc(item.he)}</p>`;
  const which = hint(item.w);
  const many = ways(item.w).length > 1;
  return `${wordPicture(item)}<p class="asked">${esc(item.he)}</p>${which ? soft(esc(which)) : ''}${many ? soft('יש יותר ממילה אחת. מספיקה אחת.') : ''}`;
}
function forms({ f }) {
  if (!f) return '';
  const list = f.map((x) => `<span><bdi lang="ar">${esc(x.ar)}</bdi> ${esc(x.he)}</span>`);
  return `<div class="focus">${list.join('')}</div>`;
}

// ---------- the line under it ----------
/** mine: he goes on at his own pace. */
export function statusOf(v, mine) {
  const small = (text) => `<span class="soft">${text}</span>`;
  if (v.paused) return `<b>בהפסקה</b>${small(v.voice ? 'תגיד "המשך" כשתרצה' : 'הקש "המשך" כשתרצה')}`;
  const say = v.item?.say;
  const passage = v.item?.kind === 'p';
  const what = v.type ? small(say ? 'מעברית לערבית' : WHAT[v.type]) : '';
  const how = small(v.voice ? 'אוקיי, שוב או עצור' : 'הקש "אוקיי" כדי לשמוע את התשובה');
  const [main, sub] = {
    start: ['מתחילים', ''],
    intro: ['', ''],
    play: [say ? 'איך אומרים?' : v.rate < 1 ? 'לאט' : 'תקשיב', what],
    ask: ['השאלה', what],
    wait: [say ? 'איך אומרים?' : passage ? 'מה התשובה?' : 'מה הבנת?', mine ? how : what],
    tell: [v.reply ? '' : say ? 'כך אומרים' : passage ? 'זו התשובה' : 'זה הפירוש', what],
    mark: ['צדקת?', small('צדקתי, בערך או טעיתי')],
    listen: ['דבר, מה השאלה?', ''],
    think: ['חושב', ''],
  }[v.phase] ?? ['', ''];
  return `<b>${main}</b>${v.trouble ? `<span class="red">${esc(trouble(v.trouble))}</span>` : sub}`;
}

// ---------- the buttons ----------
const key = (command, name, label, cls = '') =>
  `<button data-k="${command}" class="${cls}">${icon(name)}<span>${label}</span></button>`;
const line = (cls, ...keys) => `<div class="${cls}">${keys.join('')}</div>`;
/** Every word that he can say is a button with the same name. */
export function keysOf(v, mine) {
  if (v.paused) return line('one tall', key('go', 'play', 'המשך', 'main'));
  if (!v.item) return line('one', key('stop', 'pause', 'עצור'));
  const always = line(
    'three low',
    key('again', 'again', 'שוב'),
    key('stop', 'pause', 'עצור'),
    key('ask', 'ask', 'שאלה'),
  );
  const marks = line(
    'three',
    key('right', 'yes', 'צדקתי', 'y'),
    key('almost', 'almost', 'בערך'),
    key('wrong', 'no', 'טעיתי', 'n'),
  );
  if (v.stage !== 'ask') return always + marks;
  return always + (mine ? '' : marks) + line('one', key('okay', 'text', 'אוקיי', 'main'));
}
