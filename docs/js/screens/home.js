// The first screen: what there is to study today.
import { dayClips } from '../course/clips.js';
import { byId, days, weeks } from '../course/content.js';
import { awake } from '../course/length.js';
import { compareLeft } from '../course/pairs.js';
import { currentDay } from '../course/srs.js';
import { stats } from '../course/stats.js';
import { timeToAsk } from '../course/stories.js';
import { plan, planText } from '../lesson/plan.js';
import { canInstall, install } from '../phone/install.js';
import { progress, saveSettings, settings } from '../phone/store.js';
import { isRecorded, studio } from '../recordings/studio.js';
import { count, esc, when } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { trouble } from '../ui/messages.js';
import { sheet } from '../ui/overlay.js';
import { button, header, link, meter, segments, soft, two } from '../ui/parts.js';
import { enrolled } from '../voice/ear.js';
import { dueWords } from '../words/choose.js';

// "יום 3", and on the first day of a new week "שבוע 2"
const dayName = (d) => (d.n === 1 && d !== days[0] ? `שבוע ${d.week.week}` : `יום ${d.n}`);

// Another round, also when nothing is due: what was not clear, otherwise anything he has heard
function anotherRound(st) {
  if (st.weak.length) return st.weak.slice(0, 12);
  const heard = Object.keys(progress.items).map((i) => byId.get(i));
  return heard
    .filter((x) => x?.kind === 's' && awake(x))
    .sort(() => Math.random() - 0.5)
    .slice(0, 12);
}

/** play(plan): begins a lesson. */
export function home(app, play) {
  let early = false; // he wants to begin the next day already now
  const draw = () => {
    app.className = 'home';
    app.innerHTML = view(plan({ early }));
  };
  app.onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'voice' || act === 'quiet') {
      await saveSettings({ mode: act });
      draw();
    }
    if (act === 'go') play(plan({ early }));
    if (act === 'early') {
      early = true;
      draw();
    }
    if (act === 'more') play({ day: null, steps: [{ type: 'review', items: anotherRound(stats()) }], minutes: 4 });
    if (act === 'how') howTo();
    if (act === 'install') {
      install();
      draw();
    }
    if (act === 'retry') studio.retry();
  };
  draw();
  studio.addEventListener('change', draw);
  return () => {
    studio.removeEventListener('change', draw);
    app.className = '';
  };
}

function view(p) {
  const d = p.day ?? currentDay();
  const done = !p.steps.length;
  const st = stats();
  const waiting = dueWords().length;
  const ask = timeToAsk();
  const askLink = `<a class="btn small quiet" href="#/ask" style="width:auto">${icon('ask')} שאלה</a>`;
  const gear = `<a class="icon" href="#/settings" aria-label="הגדרות" style="color:var(--kiln)">${icon('gear')}</a>`;
  return `${header('', 'ערבית', askLink + gear)}
    ${tile(p, d)}
    <div class="gap">
    ${done ? '' : lessonOf(p)}
    ${studioLine(p.day ?? d)}
    ${p.waiting ? button('early', `להתחיל את ${dayName(p.waiting)} כבר עכשיו`) : ''}
    ${done && anotherRound(st).length ? button('more', st.weak.length ? 'לחזור על מה שלא היה ברור' : 'עוד סיבוב על מה שלמדתי') : ''}
    ${done && waiting ? link('#/words/cards', `${icon('cards')} ${count(waiting, 'מילה אחת מחכה', 'מילים מחכות')} לחזרה`) : ''}
    ${compareLeft() ? link('#/compare', `${icon('ear')} דובר אמיתי מול Google`) : ''}
    ${link(`#/read${d?.part ? `/${d.part.id}` : ''}`, `${icon('book')} ${d ? `לקרוא את קטע ${d.part.n}` : 'קריאה'}`)}
    ${done && ask ? soft(`מאז הסיפורים האחרונים בשורשים נוספו ${ask} מילים. <a href="#/roots">לבקש סיפורים חדשים</a>`) : ''}
    ${button('how', 'איך זה עובד', 'quiet')}
    ${canInstall() ? button('install', 'להוסיף למסך הבית', 'quiet') : ''}</div>`;
}

// The street sign: the word of the day, or that there is nothing more to do
function tile(p, d) {
  const [ar, he, small] = signOf(p, d);
  return `<div class="sign"><div class="ar" lang="ar" dir="rtl">${esc(ar)}</div><p class="he">${esc(he)}</p>${small ? `<small>${esc(small)}</small>` : ''}</div>`;
}
function signOf(p, d) {
  if (!d) return ['مبروك', `שבוע ${weeks.at(-1).week} הושלם`, 'מה שלמדת ימשיך לחזור בימים הבאים'];
  if (!p.steps.length) return ['خَلَص لليوم', 'להיום סיימת', `${dayName(d)} נפתח מחר`];
  if (!p.day) return ['مُراجَعَة', 'חזרה', `${dayName(d)} נפתח מחר`];
  return [d.ar, d.he, `יום ${d.n} מתוך ${d.week.days.length}, שבוע ${d.week.week}`];
}

function lessonOf(p) {
  const voice = settings.mode === 'voice';
  const buttonsOnly = voice && !enrolled();
  const ready = p.steps.flatMap((s) => s.items).some(isRecorded);
  const label = !ready ? 'מכין הקלטות…' : buttonsOnly ? 'להתחיל, רק עם כפתורים' : 'להתחיל להקשיב';
  const record = `<div class="note calm gap-s"><p>כדי ללמוד בלי ידיים, האפליקציה צריכה לשמוע אותך פעם אחת אומר שבע מילים. זה לוקח בערך דקה.</p>${link('#/voice', `${icon('mic')} להקליט את המילים`, 'small wide')}</div>`;
  const modes = [
    ['voice', 'בקצב שלי', voice],
    ['quiet', 'רק מקשיב', !voice],
  ];
  return `<p>${esc(planText(p))}. בערך ${count(p.minutes, 'דקה', 'דקות')}.</p>
    ${segments('איך ללמוד', 'data-act', modes)}
    ${buttonsOnly ? record : ''}
    ${button('go', `${icon('ear')} ${label}`, 'main', ready ? '' : 'disabled')}`;
}

// How far the recordings of this day are, or why there are none
function studioLine(d) {
  if (studio.trouble) {
    const what = two(button('retry', 'לנסות שוב', 'small wide'), link('#/settings', 'להגדרות', 'small wide'));
    return `<div class="note gap-s"><p>${esc(trouble(studio.trouble.kind))}</p>${what}</div>`;
  }
  if (!d) return '';
  // Hebrew that is not recorded yet is said by the phone, so only the Arabic counts here
  const all = dayClips(d).filter((c) => c.lang === 'ar');
  const left = studio.missing(all).length;
  if (!left) return '';
  const total = new Set(all.map((c) => c.key)).size;
  const held = studio.over();
  let why = 'אפשר להתחיל כבר עכשיו, השאר נוסף תוך כדי.';
  if (!navigator.onLine) why = 'אין חיבור, אז ההקלטה מחכה.';
  else if (held) why = `מכסת ההקלטות להיום נגמרה. ממשיך ${when(held)}.`;
  const week = d.week === days[0].week ? '' : `שבוע ${d.week.week}, `;
  const text = `מקליט את ${week}יום ${d.n}: ${total - left} מתוך ${total}. ${why}`;
  return `<div class="gap-s">${meter((total - left) / total)}${soft(text)}</div>`;
}

function howTo() {
  sheet(`<h2>איך זה עובד</h2>
    <p><b>בקצב שלי:</b> שומעים משפט או מילה, והאפליקציה מחכה. "אוקיי" משמיע את התשובה, ואז "צדקתי", "בערך" או "טעיתי" עוברים הלאה. מה שלא היה ברור חוזר בסוף ובימים הבאים.</p>
    <p>"שוב" משמיע עוד פעם. בפעם השנייה זה יהיה לאט, ואחרי התשובה גם עם הסבר של החלקים. "עצור" עוצר הכול, עד שתגיד "המשך". לכל מילה יש גם כפתור.</p>
    <p>עם אוזניות אפשר לדבר גם באמצע ההשמעה. ברמקול מחכים שהיא תיגמר, כי בזמן הזה הטלפון שומע את עצמו.</p>
    <p><b>אורך המשפטים:</b> מתחילים ממשפטים של שתיים ושלוש מילים. כשרובם ברורים לך, מתווספת עוד מילה. במסלול רואים באיזה אורך אתה עכשיו, ואפשר גם לשנות אותו.</p>
    <p><b>מילים:</b> לפני המשפטים באות כמה מילים מהמאגר. בסוף השיעור אפשר להקיש על מילה שהתפספסה בתוך משפט, והיא תחכה לך בכרטיסים.</p>
    <p><b>מעברית לערבית:</b> בערך שליש מהשאלות בשיעור באות בעברית, ואתה אומר אותן בערבית. אלה מילים, צורות ומשפטים שכבר הבנת בשמיעה ביום אחר, והקצרים באים קודם. גם בכרטיסים, במשחקים ובקריאה יש שאלות כאלה. כשיש יותר ממילה אחת מספיקה אחת, ותראה את כולן. מה שאתה מבין ומה שאתה יודע לומר נספרים בנפרד.</p>
    <p><b>קריאה:</b> הסיפור, המשפטים וריאיונות עם דוברים אמיתיים, לקרוא ולשמוע ביחד.</p>
    <p><b>שורשים:</b> סיפורים קצרים על המילים מהמאגר: מאיפה הגיעו, ומי קרובי המשפחה שלהן בעברית. הם לקריאה בלבד, ולא משפיעים על החזרות.</p>
    <p><b>רק מקשיב:</b> משפט, רגע לחשוב, פירוש ושוב המשפט, בלי לחכות לך ובלי מיקרופון. אפשר לסמן בכפתורים.</p>
    <p><b>כפתורי האוזנייה:</b> עצירה והמשך עובדים כרגיל, "הבא" משמיע את התשובה ואחריה עובר הלאה בלי לסמן, ו"הקודם" משמיע שוב.</p>${button('close', 'הבנתי')}`);
}
