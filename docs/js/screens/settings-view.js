// What the settings look like, part by part. Nothing here changes anything: the buttons are answered in settings.js.
//   data-sw   a switch: the name of a setting that is on or off
//   data-num  a slider, data-set  a choice: the name of a setting with a number or a value
//   data-act  a button
import { claude } from '../ai/claude.js';
import { MODELS } from '../ai/google.js';
import { people } from '../course/real.js';
import { canInstall } from '../phone/install.js';
import { settings } from '../phone/store.js';
import { studio } from '../recordings/studio.js';
import { count, dateOf, esc, timeOf, when } from '../ui/html.js';
import { claudeTrouble, trouble } from '../ui/messages.js';
import { button, field, header, link, meter, outside, section, soft, two, wayBack } from '../ui/parts.js';
import { VERSION } from '../version.js';
import { enrolled, has, recordedAt } from '../voice/ear.js';

const HEBREW_VOICES = [
  ['Charon', 'גבר, ענייני'],
  ['Iapetus', 'גבר, צלול'],
  ['Achird', 'גבר, ידידותי'],
  ['Sulafat', 'אישה, חמה'],
  ['Kore', 'אישה, יציבה'],
  ['Vindemiatrix', 'אישה, עדינה'],
];
const TIDY_DAYS = [
  [14, 'שבועיים'],
  [30, 'חודש'],
  [60, 'חודשיים'],
  [120, 'ארבעה חודשים'],
  [365, 'שנה'],
];

/** facts: what settings.js has looked up. Each of them is null until it is known. */
export const settingsView = ({ mics, sent, spent, background, room, stock }) =>
  header(wayBack('#/', 'חזרה'), 'הגדרות') +
  [
    voices(),
    words(mics),
    questions(spent),
    study(),
    recordings(stock, sent),
    whileClosed(background),
    storage(room),
    backup(),
    problems(),
    speakers(),
    sources(),
  ].join('');

// ---------- building blocks ----------
const part = (title, ...inner) => section(title, `<div class="gap">${inner.filter(Boolean).join('')}</div>`);
const toggle = (key, title, text) =>
  `<button class="switch" role="switch" aria-checked="${!!settings[key]}" data-sw="${key}"><span>${title}<small>${text}</small></span><i></i></button>`;
function choice(key, label, options) {
  const one = ([v, t]) => `<option value="${esc(v)}" ${settings[key] === v ? 'selected' : ''}>${esc(t)}</option>`;
  return field(label, `<select data-set="${key}">${options.map(one).join('')}</select>`);
}
const slider = (key, label, min, max, step) =>
  field(
    `${label}: <output>${settings[key]}</output>`,
    `<input type="range" data-num="${key}" min="${min}" max="${max}" step="${step}" value="${settings[key]}">`,
  );

// ---------- the parts ----------
const voices = () =>
  part(
    'קולות',
    `<div class="row"><span>הקול הערבי<small dir="auto">${esc(settings.voice?.name ?? 'לא נבחר')}</small></span>${button('voice', 'להחליף', 'small')}</div>`,
    soft('בכל המילים והמשפטים שלומדים נשמע רק הקול הזה. דוברים אמיתיים שומעים רק בקטעי הקריאה.'),
    slider('rate', 'מהירות הערבית', 0.7, 1.2, 0.05),
    slider('slow', 'מהירות החזרה האיטית', 0.5, 0.9, 0.05),
    choice('heVoice', 'הקול העברי', HEBREW_VOICES),
    link('#/compare', 'דובר אמיתי מול Google', 'small wide'),
    choice('heSpeech', 'מאיפה בא הקול העברי', [
      ['auto', 'הקלטות, והשאר בקול של הטלפון'],
      ['phone', 'רק הקול של הטלפון'],
    ]),
  );

function words(mics) {
  const done = enrolled();
  const n = has('ask') ? 'שמונה' : 'שבע';
  return part(
    'המילים שלך',
    `<p>${done ? `הקלטת ${n} מילים, לאחרונה ב-${dateOf(recordedAt())}. הזיהוי נעשה בטלפון עצמו.` : 'עוד לא הקלטת את המילים, אז השיעור עובד עם כפתורים.'}</p>`,
    link('#/voice', done ? 'לבדוק את הזיהוי, או להקליט שוב' : 'להקליט את המילים', 'small wide'),
    choice('mic', 'מיקרופון', [['', 'ברירת המחדל של הטלפון'], ...mics.map((d) => [d.deviceId, d.label || 'מיקרופון'])]),
    toggle(
      'clean',
      'סינון רעש של הטלפון',
      'עוזר ליד ברז פתוח, אבל באוזניית Bluetooth הוא עלול להוריד את איכות השמע. אחרי שינוי כדאי לבדוק את הזיהוי',
    ),
    toggle('awake', 'להשאיר את המסך דולק בזמן האזנה', 'אפשר לנעול אותו בכל רגע, וההאזנה ממשיכה'),
  );
}

function questions(spent) {
  if (!settings.claudeKey) {
    return part(
      'שאלות',
      '<p>Gemini עונה על השאלות שלך. אפשר להעביר אותן ל-Claude.</p>',
      button('claude', 'לעבור ל-Claude', 'small wide'),
    );
  }
  const cost = spent?.n && (spent.usd < 0.01 ? 'פחות מסנט' : `${spent.usd.toFixed(2)} דולר`);
  return part(
    'שאלות',
    '<p>Claude עונה על השאלות שלך.</p>',
    claude.trouble && `<p class="note">${esc(claudeTrouble(claude.trouble))} בינתיים Gemini ממלא את מקומו.</p>`,
    cost && soft(`החודש: ${count(spent.n, 'בקשה אחת', 'בקשות')}, בערך ${cost}.`),
    two(button('claude', 'להחליף מפתח', 'small wide'), button('noclaude', 'לחזור ל-Gemini', 'small wide')),
  );
}

const study = () =>
  part(
    'מילים',
    slider('newWords', 'מילים חדשות ביום, להבין', 0, 20, 1),
    slider('newSay', 'מילים חדשות ביום, לומר בערבית', 0, 20, 1),
    slider('earWords', 'מילים בכל שיעור באוזנייה', 0, 20, 1),
    toggle('mixRead', 'לשלב בקריאה גם מעברית לערבית', 'משפט שכבר הבנת מהכתוב חוזר בעברית, ואתה אומר אותו בערבית'),
    soft(
      `החזרות מתוזמנות לפי ${outside('https://github.com/open-spaced-repetition/free-spaced-repetition-scheduler', 'FSRS')}, שיטה פתוחה שקיימת גם ב-Anki.`,
    ),
  );

function recordings(stock, sent) {
  const n = (lang) => sent?.n[MODELS[lang][0]] ?? 0;
  const more = studio.over() ? 'לנסות שוב עכשיו' : 'להקליט עכשיו כל מה שהמכסה מאפשרת';
  return part(
    'הקלטות',
    stock ? ready(stock) : soft('סופר…'),
    studio.trouble && `<p class="note">${esc(trouble(studio.trouble.kind))}</p>`,
    stock?.left && button('retry', more, 'small wide'),
    soft(`בקשות קול שנשלחו היום: ${n('ar')} בערבית, ${n('he')} בעברית.`),
    button('doubts', 'הקלטות לבדיקה', 'small wide'),
  );
}
// How many of the Arabic recordings are ready, and how long the others will take
function ready({ all, left, days, quota }) {
  if (!left) {
    return `<p>כל ${all} ההקלטות בערבית מוכנות: השיעורים, המילים, המשפטים לדוגמה, וכל מילה שאפשר להקיש עליה בטקסט.</p>`;
  }
  const held = studio.over();
  const now = held ? `המכסה של היום נגמרה, וההקלטה ממשיכה ${when(held)}.` : 'השאר מוקלטות ברקע.';
  const time = days < 2 ? 'יום בערך' : `כ-${count(days, 'יום אחד', 'ימים')}`;
  return `<div class="gap-s">${meter((all - left) / all)}<p>מוכנות ${all - left} מתוך ${all} ההקלטות בערבית. ${now}</p></div>
    ${soft(`Google מרשה בערך ${count(quota, 'בקשה אחת', 'בקשות')} ביום, ובכל אחת נכנסות עד 20 מילים או 14 משפטים. לפי זה הכול יהיה מוכן בעוד ${time}. קודם מוקלט מה שתצטרך בימים הקרובים.`)}`;
}

const whileClosed = (background) =>
  part(
    'כשהאפליקציה סגורה',
    toggle('background', 'להכין הקלטות ברקע', 'כמה דקות בכל פעם, כשיש אינטרנט'),
    toggle('remind', 'להזכיר לי ללמוד', 'ביום שעוד לא למדת בו, בין 9 בבוקר ל-10 בערב. את השעה Chrome קובע'),
    backgroundText(background),
  );
// Whether Chrome lets the app work while it is closed, and when it last did
function backgroundText(background) {
  if (!background || (!settings.background && !settings.remind)) return '';
  const { state, last } = background;
  if (state === 'none') return soft('הדפדפן הזה לא מאפשר לאפליקציה לעבוד כשהיא סגורה.');
  const text = last?.at ? lastTime(last) : '';
  if (state !== 'install') return soft(text || 'Chrome עוד לא הפעיל אותה. בפעם הראשונה זה יכול לקחת יום או יומיים.');
  const how = `${text} כרגע היא רק ממשיכה להקליט כמה דקות אחרי שיוצאים ממנה. כדי שתתעורר לבד גם אחר כך, ותוכל להזכיר לך, צריך להתקין אותה: בתפריט של Chrome בוחרים "הוספה למסך הבית", ואז "התקנה" ולא "קיצור דרך".`;
  return soft(how) + (canInstall() ? button('install', 'להתקין', 'small wide') : '');
}
function lastTime({ at, made }) {
  const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(at)) / 864e5);
  const day = days < 1 ? 'היום' : days === 1 ? 'אתמול' : `לפני ${days} ימים`;
  return `פעלה לאחרונה ${day} ב-${timeOf(at)}${made ? `, והכינה ${count(made, 'הקלטה אחת', 'הקלטות')}` : ''}.`;
}

const storage = (room) =>
  part(
    'מקום בטלפון',
    room ? taken(room) : soft('מחשב…'),
    toggle(
      'tidy',
      'למחוק הקלטות שיצאו משימוש',
      'תיקונים והסברים שנאמרו פעם אחת, ומשפטים שהוחלפו. הקלטות של שיעורים ומילים נשמרות תמיד',
    ),
    settings.tidy && choice('tidyDays', 'למחוק אחרי', TIDY_DAYS),
  );
// What the app takes on the phone, by kind, and what it will take when everything that exists so far is recorded
function taken({ by, all, other, full, safe }) {
  const size = (n) => {
    if (n >= 1e9) return `${(n / 1e9).toFixed(1)} ג'יגה`;
    return n >= 1e6 ? `${Math.round(n / 1e6)} מגה` : 'פחות ממגה';
  };
  const share = (100 * all) / 128e9;
  const kinds = [
    ['ar', 'הקלטות של Google בערבית', by.ar],
    ['he', 'הקלטות של Google בעברית', by.he],
    ['real', 'דוברים אמיתיים', by.real],
    ['app', 'האפליקציה עצמה', other],
  ].filter(([, , n]) => n > 0);
  const label = kinds.map(([, t, n]) => `${t}: ${size(n)}`).join(', ');
  const bar = kinds.map(([k, , n]) => `<i class="r-${k}" style="flex-grow:${n / all}"></i>`).join('');
  const legend = kinds.map(([k, t, n]) => `<span><i class="r-${k}"></i>${t}<b>${size(n)}</b></span>`).join('');
  return `<div class="gap-s"><p>האפליקציה תופסת <b>${size(all)}</b>. בטלפון של 128 ג'יגה זה ${share < 1 ? 'פחות מאחוז אחד' : `בערך ${Math.round(share)}%`} מהמקום.</p>
    <div class="levels" role="img" aria-label="${label}">${bar}</div>
    <div class="legend one">${legend}</div>
    ${full > all * 1.05 ? `<p>כשכל השיעורים והמילים שיש עכשיו יהיו מוקלטים, היא תתפוס בערך ${size(full)}.</p>` : ''}
    ${soft('כמה מקום פנוי נשאר בטלפון אי אפשר להראות כאן, כי הדפדפן לא מגלה את זה לאתרים. רואים את זה בהגדרות הטלפון, תחת "אחסון".')}
    ${safe === false ? soft('אם הטלפון יתמלא, הדפדפן עלול למחוק את ההקלטות ואת ההתקדמות. כדאי לשמור גיבוי מדי פעם.') : ''}</div>`;
}

const backup = () =>
  section(
    'גיבוי ההתקדמות',
    two(button('export', 'לשמור לקובץ', 'small wide'), button('import', 'לטעון מקובץ', 'small wide')),
  );
const problems = () =>
  section(
    'תקלות',
    `<div class="gap-s">${soft("אם משהו לא עובד, העתק את היומן והדבק אותו בצ'אט עם Claude. הוא כולל אילו מילים זוהו ואת השאלות ששאלת, אבל לא קול ולא את המפתח.")}${button('log', 'להעתיק את יומן התקלות', 'small')}${button('setup', 'המפתח והקול', 'small quiet')}</div>`,
  );

// ---------- credits, which the licences ask for ----------
const LICENSE = 'https://creativecommons.org/licenses';
const latin = (name) => `<bdi dir="ltr">${name}</bdi>`;
const BY_SA = outside(`${LICENSE}/by-sa/4.0/deed.he`, 'CC BY-SA 4.0');
const BY_NC_SA = outside(`${LICENSE}/by-nc-sa/4.0/deed.he`, 'CC BY-NC-SA 4.0');
const WIKIMEDIA = 'https://commons.wikimedia.org/wiki/Category:Lingua_Libre_pronunciation-ajp';

function speakers() {
  const recorded = Object.values(people).filter((p) => p.by !== 'LangMedia');
  const names = recorded.map((p) => `${latin(esc(p.by))} (${esc(p.he)})`).join(', ');
  const below = (text) => `<p class="soft" style="margin-top:10px">${text}</p>`;
  return section(
    'הדוברים האמיתיים',
    soft(
      `המילים והביטויים: ${names}. את רובם הקליט ${latin('AdrianAbdulBaha')}. מקורן ב-${outside(WIKIMEDIA, 'Wikimedia Commons')}, ברישיון ${BY_SA}.`,
    ) +
      below(
        `המשפטים: מתוך ראיונות של ${outside('https://www.langmedia.fivecolleges.edu/', 'LangMedia')}, Five College Center for World Languages, לפי התמלול של ${outside('https://huggingface.co/datasets/shams-nlp/shams', 'SHAMS')}, ברישיון ${BY_NC_SA}.`,
      ) +
      below('כל ההקלטות נחתכו והותאמו בעוצמה.'),
  );
}
const sources = () =>
  section(
    'המשפטים בשיעורים',
    `${soft(`רבים מהמשפטים של שבוע 2, וגם חלק מהמשפטים שליד המילים, לקוחים מהמילון הפלסטיני ${latin('Maknuune')}, דרך ${outside('https://github.com/Anna023000/OpenLevantine', 'OpenLevantine')}, ברישיון ${BY_SA}. חלקם שונו מעט.`)}
    <p class="soft" style="text-align:center;margin-top:18px">גרסה ${VERSION}</p>`,
  );
