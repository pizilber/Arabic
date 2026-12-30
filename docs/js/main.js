import { settings, progress, loadState, saveSettings, saveProgress, exportProgress, importProgress, readLog, note, clips, room } from './store.js';
import { weeks, days, byId, dayClips, arKey, itemClips } from './content.js';
import { prepare, everything, tidy, loadCourse, planText } from './need.js';
import { usage, MODELS } from './gemini.js';
import { claude, claudeUse } from './claude.js';
import { tryClaude } from './brain.js';
import { studio } from './studio.js';
import { loadReal, people, real } from './real.js';
import { compare, compareLeft, loadCompare } from './compare.js';
import { plan, currentDay, currentWeek, dayOpen, dayDone, stats, state, awake, rung, setSpan, SPANS } from './srs.js';
import { bank, setOwn, ownWords, saveOwn, dueWords, levels } from './bank.js';
import { background, backgroundState, goOn, remindMe } from './back.js';
import { wordsHome, cards, wordList } from './words.js';
import { GAMES, game } from './games.js';
import { loadRoots, rootsHome, rootsStory, unseen, timeToAsk } from './roots.js';
import { player } from './player.js';
import { mic, micDevices } from './mic.js';
import { ask, sayParts } from './session.js';
import { begin, inSession, quit } from './play.js';
import { readIndex, readPage, playItem, soundsWrong } from './reader.js';
import { setup } from './setup.js';
import { myWords } from './mywords.js';
import { loadTakes, enrolled, recordedAt, has } from './ear.js';
import { VERSION } from './version.js';
import { $, esc, ar, icon, fold, paintFrames, toast, sheet, closeSheet, sheetOpen, trouble, claudeTrouble, when, count } from './ui.js';

const app = $('#app'), nav = $('#nav');
let leave = null, installer = null, booted = false;

// "יום 3", and on the first day of a new week "שבוע 2"
const dayName = (d) => (d.n === 1 && d !== days[0] ? `שבוע ${d.week.week}` : `יום ${d.n}`);

// ---------- today ----------
const canPlay = (it) => (it.kind === 'p' ? it.s : [it]).every((x) => studio.have.has(arKey(x)));
// Another round, also when nothing is due: what was not clear, otherwise anything he has heard
const more = (st) => (st.weak.length ? st.weak : Object.keys(progress.items).map((i) => byId.get(i)).filter((x) => x?.kind === 's' && awake(x)).sort(() => Math.random() - 0.5)).slice(0, 12);

function home() {
  let early = false;
  const draw = () => {
    const p = plan({ early }), d = p.day ?? currentDay(), waiting = dueWords().length, ready = p.steps.flatMap((s) => s.items).filter(canPlay).length, st = stats(), ask = timeToAsk();
    app.className = 'home';
    const done = !p.steps.length;
    const face = !d ? ['مبروك', `שבוע ${weeks.at(-1).week} הושלם`, 'מה שלמדת ימשיך לחזור בימים הבאים'] : done ? ['خَلَص لليوم', 'להיום סיימת', `${dayName(d)} נפתח מחר`] : p.day ? [d.ar, d.he, `יום ${d.n} מתוך ${d.week.days.length}, שבוע ${d.week.week}`] : ['مُراجَعَة', 'חזרה', `${dayName(d)} נפתח מחר`];
    app.innerHTML = `<div class="top"><h1 style="flex:1">ערבית</h1><a class="btn small quiet" href="#/ask" style="width:auto">${icon('ask')} שאלה</a><a class="icon" href="#/settings" aria-label="הגדרות" style="color:var(--kiln)">${icon('gear')}</a></div>
      <div class="sign"><div class="ar" lang="ar" dir="rtl">${esc(face[0])}</div><p class="he">${esc(face[1])}</p>${face[2] ? `<small>${esc(face[2])}</small>` : ''}</div>
      <div class="gap">
      ${done ? '' : `<p>${esc(planText(p))}. בערך ${count(p.minutes, 'דקה', 'דקות')}.</p>
        <div class="seg" role="group" aria-label="איך ללמוד"><button data-act="voice" aria-pressed="${settings.mode === 'voice'}">בקצב שלי</button><button data-act="quiet" aria-pressed="${settings.mode !== 'voice'}">רק מקשיב</button></div>
        ${settings.mode === 'voice' && !enrolled() ? `<div class="note calm gap-s"><p>כדי ללמוד בלי ידיים, האפליקציה צריכה לשמוע אותך פעם אחת אומר שבע מילים. זה לוקח בערך דקה.</p><a class="btn small" href="#/voice" style="width:100%">${icon('mic')} להקליט את המילים</a></div>` : ''}
        <button class="btn main" data-act="go" ${ready ? '' : 'disabled'}>${icon('ear')} ${!ready ? 'מכין הקלטות…' : settings.mode === 'voice' && !enrolled() ? 'להתחיל, רק עם כפתורים' : 'להתחיל להקשיב'}</button>`}
      ${studioLine(p.day ?? d)}
      ${p.waiting ? `<button class="btn" data-act="early">להתחיל את ${dayName(p.waiting)} כבר עכשיו</button>` : ''}
      ${done && more(st).length ? `<button class="btn" data-act="more">${st.weak.length ? 'לחזור על מה שלא היה ברור' : 'עוד סיבוב על מה שלמדתי'}</button>` : ''}
      ${done && waiting ? `<a class="btn" href="#/words/cards">${icon('cards')} ${count(waiting, 'מילה אחת מחכה', 'מילים מחכות')} לחזרה</a>` : ''}
      ${compareLeft() ? `<a class="btn" href="#/compare">${icon('ear')} דובר אמיתי מול Google</a>` : ''}
      <a class="btn" href="#/read${d?.part ? `/${d.part.id}` : ''}">${icon('book')} ${d ? `לקרוא את קטע ${d.part.n}` : 'קריאה'}</a>
      ${done && ask ? `<p class="soft">מאז הסיפורים האחרונים בשורשים נוספו ${ask} מילים. <a href="#/roots">לבקש סיפורים חדשים</a></p>` : ''}
      <button class="btn quiet" data-act="how">איך זה עובד</button>
      ${installer ? '<button class="btn quiet" data-act="install">להוסיף למסך הבית</button>' : ''}</div>`;
  };
  app.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'voice' || a === 'quiet') { await saveSettings({ mode: a }); draw(); }
    if (a === 'go') play(plan({ early }));
    if (a === 'early') { early = true; draw(); }
    if (a === 'more') play({ day: null, steps: [{ type: 'review', items: more(stats()) }], minutes: 4 });
    if (a === 'how') howTo();
    if (a === 'install') { installer.prompt(); installer = null; draw(); }
    if (a === 'retry') studio.retry();
  };
  draw();
  studio.addEventListener('change', draw);
  return () => { studio.removeEventListener('change', draw); app.className = ''; };
}

function howTo() {
  sheet(`<h2>איך זה עובד</h2>
    <p><b>בקצב שלי:</b> שומעים משפט או מילה, והאפליקציה מחכה. "אוקיי" משמיע את התשובה, ואז "צדקתי", "בערך" או "טעיתי" עוברים הלאה. מה שלא היה ברור חוזר בסוף ובימים הבאים.</p>
    <p>"שוב" משמיע עוד פעם. בפעם השנייה זה יהיה לאט, ואחרי התשובה גם עם הסבר של החלקים. "עצור" עוצר הכול, עד שתגיד "המשך". לכל מילה יש גם כפתור.</p>
    <p>עם אוזניות אפשר לדבר גם באמצע ההשמעה. ברמקול מחכים שהיא תיגמר, כי בזמן הזה הטלפון שומע את עצמו.</p>
    <p>אם סימנת לא נכון, או שמילה זוהתה לא נכון, תגיד את הסימון הנכון כשכבר נשמע המשפט הבא. הוא יתקן את הקודם.</p>
    <p><b>אורך המשפטים:</b> מתחילים ממשפטים של שתיים ושלוש מילים. כשרובם ברורים לך, מתווספת עוד מילה. במסלול רואים באיזה אורך אתה עכשיו, ואפשר גם לשנות אותו.</p>
    <p><b>מילים:</b> לפני המשפטים באות כמה מילים מהמאגר. בסוף השיעור אפשר להקיש על מילה שהתפספסה בתוך משפט, והיא תחכה לך בכרטיסים.</p>
    <p><b>מעברית לערבית:</b> במילים ובקריאה חלק מהשאלות באות בעברית, ואתה אומר אותן בערבית. כשיש יותר ממילה אחת מספיקה אחת, ותראה את כולן. מה שאתה מבין ומה שאתה יודע לומר נספרים בנפרד.</p>
    <p><b>קריאה:</b> הסיפור, המשפטים וריאיונות עם דוברים אמיתיים, לקרוא ולשמוע ביחד.</p>
    <p><b>שורשים:</b> סיפורים קצרים על המילים מהמאגר: מאיפה הגיעו, ומי קרובי המשפחה שלהן בעברית. הם לקריאה בלבד, ולא משפיעים על החזרות.</p>
    <p><b>רק מקשיב:</b> משפט, רגע לחשוב, פירוש ושוב המשפט, בלי לחכות לך ובלי מיקרופון. אפשר לסמן בכפתורים.</p>
    <p><b>כפתורי האוזנייה:</b> עצירה והמשך עובדים כרגיל, "הבא" משמיע את התשובה ואחריה עובר הלאה בלי לסמן, ו"הקודם" משמיע שוב.</p><button class="btn" data-act="close">הבנתי</button>`);
}

function studioLine(d) {
  if (studio.trouble) return `<div class="note gap-s"><p>${esc(trouble(studio.trouble.kind))}</p><div class="two"><button class="btn small" data-act="retry" style="width:100%">לנסות שוב</button><a class="btn small" href="#/settings" style="width:100%">להגדרות</a></div></div>`;
  if (!d) return '';
  // Hebrew that is not recorded yet is said by the phone, so only the Arabic counts here
  const all = dayClips(d).filter((c) => c.lang === 'ar'), left = studio.missing(all).length;
  if (!left) return '';
  const total = new Set(all.map((c) => c.key)).size, held = studio.over();
  const why = !navigator.onLine ? 'אין חיבור, אז ההקלטה מחכה.' : held ? `מכסת ההקלטות להיום נגמרה. ממשיך ${when(held)}.` : 'אפשר להתחיל כבר עכשיו, השאר נוסף תוך כדי.';
  return `<div class="gap-s"><div class="meter"><i style="width:${(100 * (total - left)) / total}%"></i></div><p class="soft">מקליט את ${d.week === days[0].week ? '' : `שבוע ${d.week.week}, `}יום ${d.n}: ${total - left} מתוך ${total}. ${why}</p></div>`;
}

function play(p) {
  p.steps = p.steps.map((s) => ({ ...s, items: s.items.filter((it) => canPlay(it) || ['new', 'grow', 'story'].includes(s.type)) })).filter((s) => s.items.length);
  history.pushState({ play: 1 }, '', '#/play');
  swap(() => {
    begin(p, () => { if (location.hash === '#/play') history.back(); else route(); prepare(); });
    return () => {};
  });
  nav.hidden = true;
}

// ---------- questions ----------
function askPage() {
  let busy = '', ctl = null;
  const entry = (q, i) => `<div class="chat"><b>${esc(q.q)}</b>${q.parts.map((p) => (p.lang === 'ar' ? ar(p.text) : `<p>${esc(p.text)}</p>`)).join('')}<div class="bar"><button class="btn small" data-act="say" data-i="${i}">${icon('play')} השמעה</button></div></div>`;
  const draw = () => {
    const typed = $('#q')?.value ?? '';
    app.innerHTML = `<div class="top"><a class="icon" href="#/" aria-label="חזרה" style="color:inherit">${icon('back')}</a><h1 style="flex:1">שאלה</h1></div>
      <div class="gap"><button class="btn main" data-act="mic" ${busy && busy !== 'listen' ? 'disabled' : ''}>${icon('mic')} ${{ '': 'לשאול בקול', listen: 'מקשיב… הקש כדי לבטל', think: 'חושב…', say: 'עונה…' }[busy]}</button>
      <form id="qf" class="gap-s"><textarea id="q" style="min-height:76px" placeholder="למשל: מה ההבדל בין بعد ל-بعدين?" aria-label="שאלה בכתב">${esc(typed)}</textarea><button class="btn" type="submit" ${busy ? 'disabled' : ''}>לשלוח</button></form>
      <div>${progress.asks.length ? progress.asks.slice(0, 20).map(entry).join('') : '<p class="soft">שאלות על מילה, על משפט או על ההגייה. התשובה בעברית, עם דוגמאות בקול הערבי.</p>'}</div></div>`;
    $('#qf').onsubmit = (e) => { e.preventDefault(); const t = $('#q').value.trim(); if (t && !busy) { $('#q').value = ''; go({ text: t }); } };
  };
  const go = async (opt) => {
    ctl = new AbortController();
    try {
      busy = 'think'; draw();
      const r = await ask({ ...opt, signal: ctl.signal });
      if (!r) { toast('לא הצלחתי להבין את השאלה. נסה שוב, או כתוב אותה.', 5000); return; }
      busy = 'say'; draw();
      await sayParts(r.parts, ctl.signal);
    } catch (e) { if (!ctl.signal.aborted) { note('ask.fail', e.message); toast(trouble(e.kind)); } } finally { busy = ''; if (location.hash === '#/ask') draw(); }
  };
  app.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'say') { ctl?.abort(); ctl = new AbortController(); return sayParts(progress.asks[+b.dataset.i].parts, ctl.signal).catch(() => {}); }
    if (busy === 'listen') { ctl.abort(); return; }
    ctl = new AbortController();
    try {
      await mic.start();
      busy = 'listen'; draw();
      player.cue('listen').catch(() => {});
      const a = await mic.listen({ wait: 9000, max: 20000, signal: ctl.signal });
      mic.stop();
      if (a.spoke) return go({ wav: a.wav });
      toast('לא שמעתי שאלה.');
    } catch (x) { if (!ctl.signal.aborted) toast(trouble(x.name === 'NotAllowedError' ? 'mic-denied' : 'mic')); }
    mic.stop();
    busy = ''; draw();
  };
  draw();
  return () => { ctl?.abort(); mic.stop(); };
}

// ---------- the road ----------
// Weeks that are still to be written, by their number
const AHEAD = [
  [3, 'עבר', 'شُفِت، شُفْنا، شافوا'], [4, 'עוד על שלילה', 'ما كانِش، مِش، فِشّ'], [5, 'מילים שנבלעות', 'عَالبَيْت، بِالشُّغُل، هَالبِنْت'],
  [6, 'פועל עם סיומת', 'شُفْتْها، سِمْعوني، جيب لي'], [7, 'עתיד ורצון', 'رَح، بِدّي، كان بِدّي'], [8, 'חזרה גדולה', 'كُلّ إِشي مَع بَعْض'],
];
// Reading is counted apart from listening, and what he understood from the text alone apart from what he had also heard
function readSoFar() {
  const m = [...byId.values()].filter((x) => x.kind === 's').map((x) => progress.reads[x.id]).filter((v) => v > 0), full = m.filter((v) => v === 1).length;
  const said = Object.values(progress.tells).filter((v) => v === 1).length;
  return m.length ? `<p class="soft">בקריאה: הבנת ${count(full, 'משפט אחד', 'משפטים')} מהכתוב${m.length > full ? `, ועוד ${m.length - full} בעזרת השמיעה` : ''}.${said ? ` ${count(said, 'משפט אחד', 'משפטים')} ידעת גם לומר בערבית.` : ''}</p>` : '';
}
// the two directions of the words are counted apart
const wordsSoFar = (t, [, a, b, c]) => (a + b + c ? `<p class="soft">מילים, ${t}: ${c} ידועות, ${b} מוכרות, ${a} בלמידה.</p>` : '');
function path() {
  const st = stats(), on = new Set(progress.log.map((l) => l.d)), min = progress.log.reduce((n, l) => n + l.min, 0), now = currentWeek();
  const link = 'class="row" style="color:inherit;font-weight:400;text-decoration:none"';
  const day = (d) => `<a ${link} href="#/read/${d.id}"><span>יום ${d.n}: ${esc(d.he)}${dayDone(d) || dayOpen(d) || d === currentDay() ? '' : '<small>נפתח בהמשך</small>'}</span><i class="dot ${dayDone(d) ? 'y' : d.s.some((x) => state(x.id)) ? 'h' : ''}"></i></a>`;
  // what he is doing now is open, the rest is one line each
  const box = (title, list, open, done) => { const rows = `<div class="rows">${list.map(day).join('')}</div>`; return open ? `<section><h2>${esc(title)}</h2>${rows}</section>` : fold(title, rows, done); };
  app.innerHTML = `<h1>המסלול</h1>
    <section class="gap-s" style="margin-top:14px">${st.heard ? `<p>בשמיעה: שמעת ${count(st.seen, 'משפט אחד', 'משפטים')} מתוך ${st.total}. ${st.firstTime} מהם הבנת כבר בשמיעה ראשונה, ואת ${st.now} אתה מבין היום.</p><p class="soft">${count(on.size, 'יום לימוד אחד', 'ימי לימוד')}, ${count(min, 'דקה', 'דקות')} בסך הכול.</p>` : '<p>אחרי ההאזנה הראשונה תראה כאן כמה משפטים אתה מבין, ומה עוד צריך חזרה.</p>'}${readSoFar()}${wordsSoFar('להבין', levels())}${wordsSoFar('לומר', levels(true))}</section>
    ${howLong()}
    ${st.weak.length ? `<section><h2>צריך עוד חזרה</h2><div class="rows">${st.weak.slice(0, 12).map((x) => `<div class="row"><span>${ar(x.ar)}<small>${esc(x.he)}</small></span><button class="icon" data-play="${x.id}" aria-label="השמעה">${icon('play')}</button><button class="icon" data-fix="${x.id}" aria-label="ההקלטה נשמעת לא נכון">${icon('flag')}</button></div>`).join('')}</div></section>` : ''}
    <section>${weeks.map((w) => box(`שבוע ${w.week}: ${w.he}`, w.days, w === now, w.days.every(dayDone))).join('')}</section>
    <section><h2>השבועות הבאים</h2><div class="rows">${AHEAD.filter(([n]) => n > weeks.at(-1).week).map(([n, h, a]) => `<div class="row"><span>שבוע ${n}: ${esc(h)}<small lang="ar" dir="rtl" style="font-size:20px;text-align:right">${esc(a)}</small></span></div>`).join('')}</div></section>`;
  app.onclick = async (e) => {
    const p = e.target.closest('[data-play]'), f = e.target.closest('[data-fix]'), n = +e.target.closest('[data-span]')?.dataset.span;
    if (p) playItem(itemClips(byId.get(p.dataset.play))[0]);
    if (f) soundsWrong(byId.get(f.dataset.fix));
    if (n && n !== progress.span) { await setSpan(n); prepare(); const y = scrollY; path(); scrollTo(0, y); }
  };
}
// How many words a sentence may have by now, and how far he is from the next length
function howLong() {
  const { met, clear, next } = rung(), all = (n) => n === SPANS.at(-1);
  const now = all(progress.span) ? 'עכשיו באים משפטים בכל אורך, וגם קטעים מהסיפור.' : `עכשיו באים משפטים של עד ${progress.span} מילים. ${met ? `מתוך ${count(met, 'משפט אחד', 'משפטים')} באורך הזה ששמעת, ${clear === 1 ? 'אחד ברור' : `${clear} ברורים`} לך.` : ''}`;
  const then = next && `כשרובם יהיו ברורים ${all(next) ? 'יבואו גם הארוכים ביותר, וקטעים מהסיפור' : `יתווספו משפטים של ${next} מילים`}. ${settings.mode === 'voice' ? '' : 'כשרק מקשיבים, זה נקבע לפי הסימון "צדקתי". '}אפשר גם לבחור כאן אורך אחר.`;
  return `<section class="gap-s"><h2>כמה מילים במשפט</h2>
    <div class="seg" role="group" aria-label="עד כמה מילים במשפט">${SPANS.map((n) => `<button data-span="${n}" aria-pressed="${n === progress.span}">${all(n) ? 'הכול' : n}</button>`).join('')}</div>
    <p>${now}</p>${then ? `<p class="soft">${then}</p>` : ''}</section>`;
}

// ---------- settings ----------
const HE_VOICES = [['Charon', 'גבר, ענייני'], ['Iapetus', 'גבר, צלול'], ['Achird', 'גבר, ידידותי'], ['Sulafat', 'אישה, חמה'], ['Kore', 'אישה, יציבה'], ['Vindemiatrix', 'אישה, עדינה']];
function settingsPage() {
  let devs = [], used = null, space = null, stock = null, measured = 0, spent = null, bg = null;
  const sw = (k, t, s) => `<button class="switch" role="switch" aria-checked="${!!settings[k]}" data-sw="${k}"><span>${t}<small>${s}</small></span><i></i></button>`;
  const sel = (k, opts) => `<select data-set="${k}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${settings[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const draw = async () => {
    const ttsN = (used?.n[MODELS.ar[0]] ?? 0), heN = (used?.n[MODELS.he[0]] ?? 0);
    app.innerHTML = `<div class="top"><a class="icon" href="#/" aria-label="חזרה" style="color:inherit">${icon('back')}</a><h1 style="flex:1">הגדרות</h1></div>
    <section><h2>קולות</h2><div class="gap">
      <div class="row"><span>הקול הערבי<small dir="auto">${esc(settings.voice?.name ?? 'לא נבחר')}</small></span><button class="btn small" data-act="voice">להחליף</button></div>
      <p class="soft">בכל המילים והמשפטים שלומדים נשמע רק הקול הזה. דוברים אמיתיים שומעים רק בקטעי הקריאה.</p>
      <label class="field"><span>מהירות הערבית: <output>${settings.rate}</output></span><input type="range" data-num="rate" min="0.7" max="1.2" step="0.05" value="${settings.rate}"></label>
      <label class="field"><span>מהירות החזרה האיטית: <output>${settings.slow}</output></span><input type="range" data-num="slow" min="0.5" max="0.9" step="0.05" value="${settings.slow}"></label>
      <label class="field"><span>הקול העברי</span>${sel('heVoice', HE_VOICES)}</label>
      <a class="btn small" href="#/compare" style="width:100%">דובר אמיתי מול Google</a>
      <label class="field"><span>מאיפה בא הקול העברי</span>${sel('heSpeech', [['auto', 'הקלטות, והשאר בקול של הטלפון'], ['phone', 'רק הקול של הטלפון']])}</label></div></section>
    <section><h2>המילים שלך</h2><div class="gap">
      <p>${enrolled() ? `הקלטת ${has('ask') ? 'שמונה' : 'שבע'} מילים, לאחרונה ב-${new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' }).format(recordedAt())}. הזיהוי נעשה בטלפון עצמו.` : 'עוד לא הקלטת את המילים, אז השיעור עובד עם כפתורים.'}</p>
      <a class="btn small" href="#/voice" style="width:100%">${enrolled() ? 'לבדוק את הזיהוי, או להקליט שוב' : 'להקליט את המילים'}</a>
      <label class="field"><span>מיקרופון</span>${sel('mic', [['', 'ברירת המחדל של הטלפון'], ...devs.map((d) => [d.deviceId, d.label || 'מיקרופון'])])}</label>
      ${sw('clean', 'סינון רעש של הטלפון', 'עוזר ליד ברז פתוח, אבל באוזניית Bluetooth הוא עלול להוריד את איכות השמע. אחרי שינוי כדאי לבדוק את הזיהוי')}
      ${sw('awake', 'להשאיר את המסך דולק בזמן האזנה', 'אפשר לנעול אותו בכל רגע, וההאזנה ממשיכה')}</div></section>
    <section><h2>שאלות</h2><div class="gap">${settings.claudeKey ? `
      <p>Claude עונה על השאלות שלך.</p>
      ${claude.trouble ? `<p class="note">${esc(claudeTrouble(claude.trouble))} בינתיים Gemini ממלא את מקומו.</p>` : ''}
      ${spent?.n ? `<p class="soft">החודש: ${count(spent.n, 'בקשה אחת', 'בקשות')}, בערך ${spent.usd < 0.01 ? 'פחות מסנט' : `${spent.usd.toFixed(2)} דולר`}.</p>` : ''}
      <div class="two"><button class="btn small" data-act="claude" style="width:100%">להחליף מפתח</button><button class="btn small" data-act="noclaude" style="width:100%">לחזור ל-Gemini</button></div>` : `
      <p>Gemini עונה על השאלות שלך. אפשר להעביר אותן ל-Claude.</p>
      <button class="btn small" data-act="claude" style="width:100%">לעבור ל-Claude</button>`}</div></section>
    <section><h2>מילים</h2><div class="gap">
      <label class="field"><span>מילים חדשות ביום, להבין: <output>${settings.newWords}</output></span><input type="range" data-num="newWords" min="0" max="20" step="1" value="${settings.newWords}"></label>
      <label class="field"><span>מילים חדשות ביום, לומר בערבית: <output>${settings.newSay}</output></span><input type="range" data-num="newSay" min="0" max="20" step="1" value="${settings.newSay}"></label>
      <label class="field"><span>מילים בכל שיעור באוזנייה: <output>${settings.earWords}</output></span><input type="range" data-num="earWords" min="0" max="20" step="1" value="${settings.earWords}"></label>
      ${sw('mixRead', 'לשלב בקריאה גם מעברית לערבית', 'משפט שכבר הבנת מהכתוב חוזר בעברית, ואתה אומר אותו בערבית')}
      <p class="soft">החזרות מתוזמנות לפי <a href="https://github.com/open-spaced-repetition/free-spaced-repetition-scheduler" target="_blank" rel="noopener">FSRS</a>, שיטה פתוחה שקיימת גם ב-Anki.</p></div></section>
    <section><h2>הקלטות</h2><div class="gap">
      ${stock ? ready(stock) : '<p class="soft">סופר…</p>'}
      ${studio.trouble ? `<p class="note">${esc(trouble(studio.trouble.kind))}</p>` : ''}
      ${stock?.left ? `<button class="btn small" data-act="retry" style="width:100%">${studio.over() ? 'לנסות שוב עכשיו' : 'להקליט עכשיו כל מה שהמכסה מאפשרת'}</button>` : ''}
      <p class="soft">בקשות קול שנשלחו היום: ${ttsN} בערבית, ${heN} בעברית.</p>
      <button class="btn small" data-act="doubts" style="width:100%">הקלטות לבדיקה</button></div></section>
    <section><h2>כשהאפליקציה סגורה</h2><div class="gap">
      ${sw('background', 'להכין הקלטות ברקע', 'כמה דקות בכל פעם, כשיש אינטרנט')}
      ${sw('remind', 'להזכיר לי ללמוד', 'ביום שעוד לא למדת בו, בין 9 בבוקר ל-10 בערב. את השעה Chrome קובע')}
      ${closed(bg)}</div></section>
    <section><h2>מקום בטלפון</h2><div class="gap">${space ? taken(space) : '<p class="soft">מחשב…</p>'}
      ${sw('tidy', 'למחוק הקלטות שיצאו משימוש', 'תיקונים והסברים שנאמרו פעם אחת, ומשפטים שהוחלפו. הקלטות של שיעורים ומילים נשמרות תמיד')}
      ${settings.tidy ? `<label class="field"><span>למחוק אחרי</span>${sel('tidyDays', [[14, 'שבועיים'], [30, 'חודש'], [60, 'חודשיים'], [120, 'ארבעה חודשים'], [365, 'שנה']])}</label>` : ''}</div></section>
    <section><h2>גיבוי ההתקדמות</h2><div class="two"><button class="btn small" data-act="export" style="width:100%">לשמור לקובץ</button><button class="btn small" data-act="import" style="width:100%">לטעון מקובץ</button></div></section>
    <section><h2>תקלות</h2><div class="gap-s"><p class="soft">אם משהו לא עובד, העתק את היומן והדבק אותו בצ'אט עם Claude. הוא כולל אילו מילים זוהו ואת השאלות ששאלת, אבל לא קול ולא את המפתח.</p><button class="btn small" data-act="log">להעתיק את יומן התקלות</button><button class="btn small quiet" data-act="setup">המפתח והקול</button></div></section>
    <section><h2>הדוברים האמיתיים</h2><p class="soft">המילים והביטויים: ${Object.values(people).filter((p) => p.by !== 'LangMedia').map((p) => `<bdi dir="ltr">${esc(p.by)}</bdi> (${esc(p.he)})`).join(', ')}. את רובם הקליט <bdi dir="ltr">AdrianAbdulBaha</bdi>. מקורן ב-<a href="https://commons.wikimedia.org/wiki/Category:Lingua_Libre_pronunciation-ajp" target="_blank" rel="noopener">Wikimedia Commons</a>, ברישיון <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.he" target="_blank" rel="noopener">CC BY-SA 4.0</a>.</p>
      <p class="soft" style="margin-top:10px">המשפטים: מתוך ראיונות של <a href="https://www.langmedia.fivecolleges.edu/" target="_blank" rel="noopener">LangMedia</a>, Five College Center for World Languages, לפי התמלול של <a href="https://huggingface.co/datasets/shams-nlp/shams" target="_blank" rel="noopener">SHAMS</a>, ברישיון <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.he" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>.</p>
      <p class="soft" style="margin-top:10px">כל ההקלטות נחתכו והותאמו בעוצמה.</p></section>
    <section><h2>המשפטים בשיעורים</h2><p class="soft">רבים מהמשפטים של שבוע 2, וגם חלק מהמשפטים שליד המילים, לקוחים מהמילון הפלסטיני <bdi dir="ltr">Maknuune</bdi>, דרך <a href="https://github.com/Anna023000/OpenLevantine" target="_blank" rel="noopener">OpenLevantine</a>, ברישיון <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.he" target="_blank" rel="noopener">CC BY-SA 4.0</a>. חלקם שונו מעט.</p>
      <p class="soft" style="text-align:center;margin-top:18px">גרסה ${VERSION}</p></section>`;
  };
  app.onclick = async (e) => {
    const s = e.target.closest('[data-sw]'), b = e.target.closest('[data-act]');
    if (s) {
      const k = s.dataset.sw;
      if (k === 'remind') { if (!(await remindMe(!settings.remind))) toast('אין הרשאה להתראות. אפשר לאשר אותה בהגדרות האתר ב-Chrome.', 6000); bg = await backgroundState(); } else {
        await saveSettings({ [k]: !settings[k] });
        if (k === 'background') { await background(); bg = await backgroundState(); }
      }
      if (['remind', 'background', 'tidy'].includes(k)) keep(); else s.setAttribute('aria-checked', settings[k]);
      return;
    }
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'voice') { setup.pick = true; location.hash = '#/setup'; }
    if (a === 'setup') location.hash = '#/setup';
    if (a === 'retry') { studio.retry(true); prepare(); toast('מקליט. בינתיים אפשר להשתמש באפליקציה כרגיל.', 4000); }
    if (a === 'doubts') doubts();
    if (a === 'install') { installer.prompt(); installer = null; keep(); }
    if (a === 'claude') claudeKey(refresh);
    if (a === 'noclaude') { await saveSettings({ claudeKey: '' }); draw(); toast('Gemini עונה מעכשיו.'); }
    if (a === 'log') {
      const t = await readLog();
      try { await navigator.clipboard.writeText(t); toast('היומן הועתק.'); } catch { save('arabic-log.txt', t); }
    }
    if (a === 'export') { save(`arabic-${new Date().toISOString().slice(0, 10)}.json`, exportProgress(ownWords())); }
    if (a === 'import') {
      const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
      f.onchange = async () => { try { setOwn(await importProgress(await f.files[0].text())); toast('ההתקדמות נטענה.'); } catch { toast('זה לא קובץ גיבוי של האפליקציה.'); } };
      f.click();
    }
  };
  app.oninput = async (e) => {
    const n = e.target.dataset.num;
    if (n) { e.target.closest('label').querySelector('output').textContent = e.target.value; await saveSettings({ [n]: +e.target.value }); }
  };
  app.onchange = async (e) => {
    const k = e.target.dataset.set;
    if (!k) return;
    if (k === 'heVoice' && e.target.value !== settings.heVoice) { await saveSettings({ heVoice: e.target.value }); await studio.forget('he'); prepare(); toast('העברית מוקלטת מחדש בקול החדש.'); return; }
    await saveSettings({ [k]: k === 'tidyDays' ? +e.target.value : e.target.value });
  };
  const keep = () => { const y = scrollY; draw(); scrollTo(0, y); };
  draw();
  const refresh = async () => {
    used = await usage();
    spent = await claudeUse();
    try { devs = await micDevices(); } catch { devs = []; }
    bg = await backgroundState();
    // going over every recording takes a moment, and while recording there is a change every few seconds
    if (Date.now() - measured > 8000) {
      measured = Date.now();
      const all = everything(), missing = studio.missing(all);
      stock = { all: new Set(all.filter((c) => c.lang === 'ar').map((c) => c.key)).size, ...studio.toGo(missing.filter((c) => c.lang === 'ar' && !real.has(c.key))) };
      space = await room();
      space.full = missing.reduce((s, c) => s + space.guess(real.has(c.key) ? 'real' : c.lang, c.size), space.all);
    }
    if (location.hash === '#/settings' && !/^(INPUT|SELECT)$/.test(document.activeElement?.tagName)) draw();
  };
  refresh();
  studio.addEventListener('change', refresh);
  return () => { studio.removeEventListener('change', refresh); app.oninput = app.onchange = null; };
}
// How many of the Arabic recordings are ready, and how long the others will take
function ready({ all, left, days, quota }) {
  const held = studio.over();
  return left ? `<div class="gap-s"><div class="meter"><i style="width:${(100 * (all - left)) / all}%"></i></div><p>מוכנות ${all - left} מתוך ${all} ההקלטות בערבית. ${held ? `המכסה של היום נגמרה, וההקלטה ממשיכה ${when(held)}.` : 'השאר מוקלטות ברקע.'}</p></div>
    <p class="soft">Google מרשה בערך ${count(quota, 'בקשה אחת', 'בקשות')} ביום, ובכל אחת נכנסות עד 20 מילים או 14 משפטים. לפי זה הכול יהיה מוכן בעוד ${days < 2 ? 'יום בערך' : `כ-${count(days, 'יום אחד', 'ימים')}`}. קודם מוקלט מה שתצטרך בימים הקרובים.</p>`
    : `<p>כל ${all} ההקלטות בערבית מוכנות: השיעורים, המילים, המשפטים לדוגמה, וכל מילה שאפשר להקיש עליה בטקסט.</p>`;
}
// Whether Chrome lets the app work while it is closed, and when it last did
function closed(bg) {
  if (!bg || (!settings.background && !settings.remind)) return '';
  if (bg.state === 'none') return '<p class="soft">הדפדפן הזה לא מאפשר לאפליקציה לעבוד כשהיא סגורה.</p>';
  const day = (t) => { const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return n < 1 ? 'היום' : n === 1 ? 'אתמול' : `לפני ${n} ימים`; };
  const last = bg.last?.at ? `פעלה לאחרונה ${day(bg.last.at)} ב-${new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' }).format(bg.last.at)}${bg.last.made ? `, והכינה ${count(bg.last.made, 'הקלטה אחת', 'הקלטות')}` : ''}.` : '';
  if (bg.state === 'install') return `<p class="soft">${last} כרגע היא רק ממשיכה להקליט כמה דקות אחרי שיוצאים ממנה. כדי שתתעורר לבד גם אחר כך, ותוכל להזכיר לך, צריך להתקין אותה: בתפריט של Chrome בוחרים "הוספה למסך הבית", ואז "התקנה" ולא "קיצור דרך".</p>${installer ? '<button class="btn small" data-act="install" style="width:100%">להתקין</button>' : ''}`;
  return `<p class="soft">${last || 'Chrome עוד לא הפעיל אותה. בפעם הראשונה זה יכול לקחת יום או יומיים.'}</p>`;
}
// What the app takes on the phone, by kind, and what it will take when everything that exists so far is recorded
function taken({ by, all, other, full, safe }) {
  const mega = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} ג'יגה` : n >= 1e6 ? `${Math.round(n / 1e6)} מגה` : 'פחות ממגה'), share = (100 * all) / 128e9;
  const parts = [['ar', 'הקלטות של Google בערבית', by.ar], ['he', 'הקלטות של Google בעברית', by.he], ['real', 'דוברים אמיתיים', by.real], ['app', 'האפליקציה עצמה', other]].filter(([, , n]) => n > 0);
  return `<div class="gap-s"><p>האפליקציה תופסת <b>${mega(all)}</b>. בטלפון של 128 ג'יגה זה ${share < 1 ? 'פחות מאחוז אחד' : `בערך ${Math.round(share)}%`} מהמקום.</p>
    <div class="levels" role="img" aria-label="${parts.map(([, t, n]) => `${t}: ${mega(n)}`).join(', ')}">${parts.map(([k, , n]) => `<i class="r-${k}" style="flex-grow:${n / all}"></i>`).join('')}</div>
    <div class="legend one">${parts.map(([k, t, n]) => `<span><i class="r-${k}"></i>${t}<b>${mega(n)}</b></span>`).join('')}</div>
    ${full > all * 1.05 ? `<p>כשכל השיעורים והמילים שיש עכשיו יהיו מוקלטים, היא תתפוס בערך ${mega(full)}.</p>` : ''}
    <p class="soft">כמה מקום פנוי נשאר בטלפון אי אפשר להראות כאן, כי הדפדפן לא מגלה את זה לאתרים. רואים את זה בהגדרות הטלפון, תחת "אחסון".</p>
    ${safe === false ? '<p class="soft">אם הטלפון יתמלא, הדפדפן עלול למחוק את ההקלטות ואת ההתקדמות. כדאי לשמור גיבוי מדי פעם.</p>' : ''}</div>`;
}
function claudeKey(done) {
  const box = sheet(`<h2>Claude יענה על השאלות</h2>
    <p>יוצרים מפתח ב-<a href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noopener">Claude Console</a> ומדביקים כאן. הוא נשמר רק בטלפון הזה.</p>
    <form class="gap-s" id="cf"><input type="password" id="ck" dir="ltr" autocomplete="off" spellcheck="false" aria-label="מפתח של Claude"><button class="btn main" type="submit">לבדוק ולשמור</button></form>
    <p class="note" id="cerr" hidden></p>
    <p class="soft">במנוי Max או Ultra מפעילים קודם את הקרדיט החודשי ל-API: ב-claude.ai, תחת Settings ואז Billing. במנוי Pro קונים קרדיט בנפרד.</p>
    <p class="soft">זיהוי הדיבור וההקלטות נשארים ב-Google, כי Claude לא מקבל קול.</p>`);
  $('#cf', box).onsubmit = async (e) => {
    e.preventDefault();
    const k = $('#ck', box).value.trim(), b = $('#cf button', box), err = $('#cerr', box);
    if (!k || b.disabled) return;
    b.disabled = true; b.textContent = 'בודק…'; err.hidden = true;
    try {
      const ms = await tryClaude(k);
      await saveSettings({ claudeKey: k });
      if (box.isConnected) closeSheet();
      toast(`Claude עונה מעכשיו. בניסיון הוא ענה תוך ${(ms / 1000).toFixed(1)} שניות.`, 5000);
      done();
    } catch (x) { err.textContent = claudeTrouble(x.kind); err.hidden = false; b.disabled = false; b.textContent = 'לבדוק ולשמור'; }
  };
}
function save(name, text) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function doubts() {
  const list = (await clips.all()).filter((c) => c.lang === 'ar' && c.doubt && !c.chosen);
  sheet(list.length ? `<h2>כדאי להאזין</h2><p class="soft">בבדיקה אוטומטית נשמע בהקלטות האלה משהו אחר מהטקסט. לפעמים הבדיקה טועה.</p><div class="rows">${list.map((c, i) => `<div class="row"><span>${ar(c.say)}${/[\u05D0-\u05EA]/.test(c.doubt) ? `<small>${esc(c.doubt)}</small>` : `<small lang="ar" dir="rtl">${esc(c.doubt)}</small>`}</span><button class="icon" data-act="p${i}" aria-label="השמעה">${icon('play')}</button><button class="btn small" data-act="ok${i}">תקין</button></div>`).join('')}</div>`
    : '<h2>אין הקלטות לבדיקה</h2><p>כל הקלטה נבדקת אוטומטית, ומה שנראה חשוד יופיע כאן. בכל משפט אפשר גם לסמן בעצמך שההקלטה נשמעת לא נכון, במסך המסלול.</p><button class="btn" data-act="close">סגור</button>', async (a, b) => {
    const i = +a.replace(/\D/g, '');
    if (a.startsWith('p')) player.blob(list[i].wav, { rate: settings.rate });
    if (a.startsWith('ok')) { await clips.set(list[i].key, { ...list[i], doubt: undefined, chosen: true }); b.closest('.row').remove(); }
  });
}

// ---------- routes ----------
const TABS = [['#/', 'ear', 'היום'], ['#/words', 'cards', 'מילים'], ['#/read', 'book', 'קריאה'], ['#/path', 'path', 'מסלול'], ['#/roots', 'roots', 'שורשים']];
function swap(fn) {
  leave?.();
  closeSheet();
  app.onclick = app.oninput = app.onchange = null;
  document.body.classList.remove('full');
  leave = fn() ?? null;
  scrollTo(0, 0);
}
function route() {
  if (!booted) return;
  const h = location.hash || '#/';
  if (inSession()) { if (h !== '#/play') quit(); return; }
  if ((!settings.ready || !settings.key || !settings.voice) && h !== '#/setup' && h !== '#/voice') { location.replace('#/setup'); return; }
  if (h === '#/play') { location.replace('#/'); return; }
  const [, page, sub] = h.split('/');
  nav.hidden = page === 'setup' || page === 'voice' || (page === 'words' && !!sub && sub !== 'all');
  const fresh = page !== 'roots' && unseen();
  nav.innerHTML = `<div>${TABS.map(([u, i, t]) => `<a href="${u}" ${u === (['ask', 'compare', 'settings'].includes(page) ? '#/' : `#/${page}`) ? 'aria-current="page"' : ''} ${fresh && i === 'roots' ? 'class="new"' : ''}>${icon(i)}${t}</a>`).join('')}</div>`;
  swap(() => ({
    setup: () => setup(app, () => { prepare(); location.hash = '#/'; }), voice: () => myWords(app, () => { location.hash = settings.ready ? '#/' : '#/setup'; }), read: () => (h.split('/')[2] ? readPage(app, h.split('/')[2]) : readIndex(app)),
    words: () => (sub === 'cards' ? cards(app, route) : sub === 'all' ? wordList(app) : GAMES.some((g) => g.id === sub) ? game(app, sub, route) : wordsHome(app, (items) => play({ day: null, steps: [{ type: 'words', items }], minutes: 3 }))),
    roots: () => (sub ? rootsStory(app, sub) : rootsHome(app)), path, settings: settingsPage, ask: askPage, compare: () => compare(app),
  })[page]?.() ?? (page ? undefined : home()));
}

// A new version replaces the running one as soon as nothing is being studied
let checked = Date.now();
async function update() {
  if (document.hidden || inSession() || sheetOpen() || Date.now() - checked < 60000) return;
  checked = Date.now();
  try {
    const t = await (await fetch('js/version.js', { cache: 'no-cache' })).text(), v = +/VERSION = (\d+)/.exec(t)?.[1];
    if (v > VERSION && !inSession() && !/^#\/(setup|ask|voice)/.test(location.hash)) location.reload();
  } catch { /* offline */ }
}
document.addEventListener('visibilitychange', update);
// the background worker may have recorded in the meantime
document.addEventListener('visibilitychange', () => {
  if (!booted) return;
  if (!document.hidden) studio.sync().then(() => { if (!inSession()) prepare(); }); else studio.more().then((more) => { if (more) goOn(); });
});

addEventListener('hashchange', route);
addEventListener('popstate', () => { if (inSession()) route(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });
addEventListener('online', () => { if (booted) { studio.retry(); prepare(); } });
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; if ((location.hash || '#/') === '#/' && !inSession() && settings.ready) route(); });
addEventListener('error', (e) => note('error', `${e.message} ${e.filename?.split('/').pop()}:${e.lineno}`));
addEventListener('unhandledrejection', (e) => note('reject', String(e.reason?.stack ?? e.reason)));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintFrames);

paintFrames();
try {
  await loadState();
  await loadTakes();
  await loadReal();
  await loadCompare();
  const { whole, joined } = await loadCourse();
  if (joined) { await saveOwn(); await saveProgress(); }
  await loadRoots().catch((e) => note('roots', e.message)); // everything else works without the stories
  await studio.init();
  booted = true;
  route();
  prepare();
  player.hebrewVoice();
  navigator.storage?.persist?.();
  background();
  // only when all of the course is here, or its own recordings would look unused
  if (whole) setTimeout(() => { if (!inSession()) tidy((key) => key.startsWith('cmp:') && compareLeft() > 0).catch((e) => note('tidy', e.message)); }, 20000);
} catch (e) {
  note('boot', String(e.stack ?? e));
  app.innerHTML = '<h1>האפליקציה לא נטענה</h1><p>בדוק את החיבור לאינטרנט ורענן את הדף.</p>';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => note('sw', e.message));
