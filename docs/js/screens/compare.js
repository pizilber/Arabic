// The same words by a real speaker and by Google, one after the other, so that he can hear how far Google can be
// trusted.
import { comparisons, googleKey, speakerKey } from '../course/pairs.js';
import { real } from '../course/real.js';
import { note, progress, saveProgress, settings } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { studio } from '../recordings/studio.js';
import { sleep, until } from '../time.js';
import { $, ar, count, esc, when } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { trouble } from '../ui/messages.js';
import { toast } from '../ui/overlay.js';
import { button, header, iconButton, meter, rows, section, soft, two, wayBack } from '../ui/parts.js';
import { VERSION } from '../version.js';

const MARK = ['לא נשמע נכון', 'קצת אחר', 'אותו דבר'];
const GROUPS = { s: 'במשפטים', e: 'בביטויים', w: 'במילים בודדות' };
const BOTH = ['real', 'google'];

const markOf = (x) => progress.voices[x.t];
const noteOf = (x) => progress.voiceNotes[x.t];
const isMarked = (x) => markOf(x) !== undefined;

export function compare(app) {
  const all = comparisons();
  const firstOpen = () => all.findIndex((x) => !isMarked(x));
  let i = firstOpen(); // the pair on the screen. Past the last one stands the summary
  let now = ''; // which of the two voices is heard: real or google
  let slow = false;
  let ctl = null;
  let fromList = false; // he opened this pair from the summary
  let timer = 0;
  request(all);

  // ---------- sound ----------
  const halt = () => {
    ctl?.abort();
    ctl = null;
    now = '';
  };
  const say = (text) => {
    const line = $('#cs', app);
    if (line) line.textContent = text;
  };
  const light = () => {
    for (const b of app.querySelectorAll('[data-v]')) b.classList.toggle('main', b.dataset.v === now);
  };
  // which: "real", "google", or both in turn
  const play = async (x, which = BOTH) => {
    halt();
    const c = new AbortController();
    const { signal } = c;
    ctl = c;
    try {
      for (const v of which) {
        const isReal = v === 'real';
        const key = isReal ? speakerKey(x) : googleKey(x);
        now = v;
        light();
        if (!studio.have.has(key)) {
          say(isReal ? 'טוען…' : 'Google מקליט…');
          await until(() => studio.have.has(key) || studio.stuck(key), 40000, signal);
          if (!studio.have.has(key)) {
            say(whyMissing(studio.stuck(key)));
            break;
          }
        }
        say(isReal ? (real.get(key)?.he ?? 'דובר אמיתי') : 'Google');
        await player.clip(key, { rate: slow ? 0.7 : 1, signal });
        await sleep(v === which.at(-1) ? 50 : 450, signal);
        say('');
      }
    } catch (e) {
      if (!signal.aborted) throw e;
    }
    if (ctl !== c) return;
    now = '';
    ctl = null;
    light();
  };

  // ---------- the screen ----------
  const draw = () => {
    if (i >= 0 && i < all.length) {
      app.innerHTML = card(all, i, slow);
      return;
    }
    i = all.length;
    app.innerHTML = summary(all, firstOpen() >= 0);
  };
  // His own words about the pair on the screen, kept as he types
  const keepNote = () => {
    clearTimeout(timer);
    const f = $('#vn', app);
    const x = all[i];
    if (!f || !x || f.value.trim() === (noteOf(x) ?? '')) return;
    if (f.value.trim()) progress.voiceNotes[x.t] = f.value.trim();
    else delete progress.voiceNotes[x.t];
    saveProgress();
  };
  const show = (n) => {
    i = n;
    draw();
    if (all[i]) play(all[i]);
  };
  const mark = async (m) => {
    halt();
    keepNote();
    progress.voices[all[i].t] = m;
    await saveProgress();
    const next = fromList ? all.length : i + 1;
    fromList = false;
    show(next);
    if (next >= all.length) note('compare', report(all));
  };

  const actions = {
    list() {
      halt();
      keepNote();
      show(all.length);
    },
    go() {
      fromList = false;
      show(firstOpen());
    },
    prev() {
      halt();
      keepNote();
      show(i - 1);
    },
    slow() {
      slow = !slow;
      halt();
      keepNote();
      show(i);
    },
    async again() {
      progress.voices = {};
      fromList = false;
      await saveProgress();
      show(0);
    },
    async copy() {
      const title = `השוואת קולות, גרסה ${VERSION}, הקול ${settings.voice?.name ?? ''}`;
      try {
        await navigator.clipboard.writeText(`${title}\n${report(all)}`);
        toast('התוצאות הועתקו.');
      } catch {
        toast('ההעתקה לא הצליחה.');
      }
    },
  };
  app.onclick = (e) => {
    const { v, m, t, act } = e.target.closest('button')?.dataset ?? {};
    if (v && now === v) {
      halt();
      light();
      say('');
    } else if (v) {
      play(all[i], [v]);
    }
    if (t) {
      fromList = true;
      show(all.findIndex((x) => x.t === t));
    }
    if (m) mark(+m);
    actions[act]?.();
  };
  app.oninput = (e) => {
    if (e.target.id !== 'vn') return;
    clearTimeout(timer);
    timer = setTimeout(keepNote, 500);
  };
  draw();
  if (i < all.length) say(`לחץ על כל אחד, ואז סמן. ${count(all.length, 'השוואה אחת', 'השוואות')} קצרות.`);
  return () => {
    halt();
    keepNote();
  };
}

function request(all) {
  studio.want(all.map((x) => ({ key: speakerKey(x), lang: 'ar', text: x.t, size: x.size })));
  // a full stop inside a sentence would be read as the end of it, and the recording would be cut there
  const said = (x) => x.t.replace(/\.+ /g, '، ');
  const clips = all.map((x) => ({ key: googleKey(x), lang: 'ar', text: x.t, say: said(x), size: x.size }));
  studio.want(clips, { front: true });
}
function whyMissing(why) {
  if (why === 'quota') return `נגמרה מכסת ההקלטות של Google. ממשיך ${when(studio.over())}.`;
  return why ? trouble(why) : 'ההקלטה מתעכבת. נסה שוב עוד רגע.';
}

function card(all, i, slow) {
  const x = all[i];
  const voice = (v, name) => `<button class="btn" data-v="${v}">${icon('play')} ${name}</button>`;
  const markButton = (m) =>
    `<button data-m="${m}" aria-pressed="${markOf(x) === m}" class="${['n', '', 'y'][m]}">${MARK[m]}</button>`;
  const begun = all.some((y) => isMarked(y) || noteOf(y));
  const turtle = iconButton(
    'slow',
    'slow',
    'להשמיע לאט',
    `aria-pressed="${slow}" style="${slow ? 'background:var(--press)' : ''}"`,
  );
  return `<div class="top">${wayBack('#/', 'חזרה')}<div class="prog">${meter(i / all.length)}<span class="soft">${i + 1} מתוך ${all.length}</span></div>${turtle}</div>
    <div class="sign">${ar(x.ar)}<p class="he">${esc(x.he)}</p></div>
    <p class="soft" id="cs" style="text-align:center;min-height:27px;margin:8px 0" aria-live="polite"></p>
    ${two(voice('real', 'דובר אמיתי'), voice('google', 'Google'))}
    <label class="field" style="margin:18px 0"><span>הערה, לא חובה</span><textarea id="vn" dir="rtl" style="min-height:76px" placeholder="למשל: הדובר אומר מֻעַלִּמין, Google אומר מְעַלְמין">${esc(noteOf(x) ?? '')}</textarea></label>
    <p style="margin:0 0 10px">${esc(x.look ?? 'האם Google נשמע כמו הדובר?')}</p>
    <div class="keys three">${[2, 1, 0].map(markButton).join('')}</div>
    <div class="two" style="margin-top:12px">${i ? button('prev', 'להקודם', 'quiet') : ''}${begun ? button('list', 'מה כבר סימנתי', 'quiet') : ''}</div>`;
}

// left: there are more to compare
function summary(all, left) {
  const done = all.filter(isMarked);
  const different = all.filter((x) => markOf(x) < 2 || noteOf(x));
  const same = done.filter((x) => !different.includes(x));
  const groups = Object.entries(GROUPS)
    .map(([g, name]) => [name, done.filter((x) => x.g === g)])
    .filter(([, l]) => l.length);
  const line = ([name, l], k) =>
    `${name}, ${k ? '' : 'Google נשמע אותו דבר '}ב-${l.filter((x) => markOf(x) === 2).length} מתוך ${l.length}.`;
  const row = (x) => {
    const own = noteOf(x) ? `<small>${esc(noteOf(x))}</small>` : '';
    const what = MARK[markOf(x)] ?? 'עוד לא סומן';
    return `<div class="row"><span>${ar(x.ar)}<small>${esc(x.he)}: ${what}</small>${own}</span><button class="btn small" data-t="${esc(x.t)}">לפתוח</button></div>`;
  };
  return `${header(wayBack('#/', 'חזרה'), 'דובר אמיתי מול Google')}
    <div class="gap"><p>${groups.map(line).join('<br>')}</p>
    ${left ? button('go', 'להמשיך בהשוואה', 'main') : ''}
    ${different.length ? section('הבדלים והערות', rows(different, row)) : ''}
    ${same.length ? section('אותו דבר', rows(same, row)) : ''}
    ${button('copy', 'להעתיק את התוצאות', left ? '' : 'main')}${soft("אפשר להדביק אותן בצ'אט עם Claude.")}
    ${button('again', 'להשוות מהתחלה', 'quiet')}</div>`;
}

// The results as text, for a chat with Claude
function report(all) {
  const marks = [2, 1, 0].map((m) => {
    const texts = all.filter((x) => markOf(x) === m).map((x) => x.t);
    return `${MARK[m]}: ${texts.join(' | ') || '-'}`;
  });
  const notes = all.filter(noteOf).map((x) => `- ${x.t} (${MARK[markOf(x)] ?? 'לא סומן'}): ${noteOf(x)}`);
  return [...marks, ...(notes.length ? ['הערות:', ...notes] : [])].join('\n');
}
