// The settings. What each part looks like stands in settings-view.js.
import { claudeUse } from '../ai/claude.js';
import { tryClaude } from '../ai/explain.js';
import { usage } from '../ai/google.js';
import { real } from '../course/real.js';
import { background, backgroundState, remindMe } from '../phone/background.js';
import { install } from '../phone/install.js';
import { room } from '../phone/room.js';
import { clips, exportProgress, importProgress, readLog, saveSettings, settings } from '../phone/store.js';
import { everything, prepare } from '../recordings/need.js';
import { player } from '../recordings/player.js';
import { studio } from '../recordings/studio.js';
import { $, ar, esc } from '../ui/html.js';
import { claudeTrouble } from '../ui/messages.js';
import { closeSheet, sheet, toast } from '../ui/overlay.js';
import { button, iconButton, outside, soft } from '../ui/parts.js';
import { micDevices } from '../voice/mic.js';
import { ownWords, setOwn } from '../words/bank.js';
import { settingsView } from './settings-view.js';
import { chooseVoice } from './setup.js';

// Going over every recording takes a moment, and while recording there is a change every few seconds
const MEASURE_EVERY = 8000;
// Switches that change what else is shown
const REDRAW = ['remind', 'background', 'tidy'];

export function settingsPage(app) {
  // what has to be looked up: microphones, requests of today, what Claude has cost, the background worker, room on the
  // phone, recordings
  const facts = { mics: [], sent: null, spent: null, background: null, room: null, stock: null };
  let measured = 0;
  const draw = () => {
    app.innerHTML = settingsView(facts);
  };
  const redraw = () => {
    const y = scrollY;
    draw();
    scrollTo(0, y);
  };
  const refresh = async () => {
    facts.sent = await usage();
    facts.spent = await claudeUse();
    facts.mics = await micDevices().catch(() => []);
    facts.background = await backgroundState();
    if (Date.now() - measured > MEASURE_EVERY) {
      measured = Date.now();
      Object.assign(facts, await measure());
    }
    const typing = /^(INPUT|SELECT)$/.test(document.activeElement?.tagName);
    if (location.hash === '#/settings' && !typing) draw();
  };

  const flip = async (key, button) => {
    if (key === 'remind') {
      const allowed = await remindMe(!settings.remind);
      if (!allowed) toast('אין הרשאה להתראות. אפשר לאשר אותה בהגדרות האתר ב-Chrome.', 6000);
    } else {
      await saveSettings({ [key]: !settings[key] });
      if (key === 'background') await background();
    }
    if (key === 'remind' || key === 'background') facts.background = await backgroundState();
    if (REDRAW.includes(key)) redraw();
    else button.setAttribute('aria-checked', settings[key]);
  };
  const actions = {
    voice() {
      chooseVoice();
      location.hash = '#/setup';
    },
    setup() {
      location.hash = '#/setup';
    },
    retry() {
      studio.retry(true);
      prepare();
      toast('מקליט. בינתיים אפשר להשתמש באפליקציה כרגיל.', 4000);
    },
    doubts: doubtsSheet,
    install() {
      install();
      redraw();
    },
    claude: () => claudeSheet(refresh),
    async noclaude() {
      await saveSettings({ claudeKey: '' });
      draw();
      toast('Gemini עונה מעכשיו.');
    },
    log: copyLog,
    export: () => saveFile(`arabic-${new Date().toISOString().slice(0, 10)}.json`, exportProgress(ownWords())),
    import: loadBackup,
  };

  app.onclick = (e) => {
    const toggle = e.target.closest('[data-sw]');
    if (toggle) return flip(toggle.dataset.sw, toggle);
    const act = e.target.closest('[data-act]')?.dataset.act;
    actions[act]?.();
  };
  app.oninput = async (e) => {
    const { num } = e.target.dataset;
    if (!num) return;
    e.target.closest('label').querySelector('output').textContent = e.target.value;
    await saveSettings({ [num]: +e.target.value });
  };
  app.onchange = async (e) => {
    const { set } = e.target.dataset;
    const { value } = e.target;
    if (!set) return;
    const newVoice = set === 'heVoice' && value !== settings.heVoice;
    await saveSettings({ [set]: set === 'tidyDays' ? +value : value });
    if (!newVoice) return;
    await studio.forget('he');
    prepare();
    toast('העברית מוקלטת מחדש בקול החדש.');
  };
  draw();
  refresh();
  studio.addEventListener('change', refresh);
  return () => studio.removeEventListener('change', refresh);
}

// How much is recorded, and how much room it takes now and in the end
async function measure() {
  const all = everything();
  const missing = studio.missing(all);
  const arabic = new Set(all.filter((c) => c.lang === 'ar').map((c) => c.key));
  const toMake = missing.filter((c) => c.lang === 'ar' && !real.has(c.key));
  const space = await room();
  const kindOf = (c) => (real.has(c.key) ? 'real' : c.lang);
  const full = missing.reduce((sum, c) => sum + space.guess(kindOf(c), c.size), space.all);
  return { stock: { all: arabic.size, ...studio.quota.toGo(toMake) }, room: { ...space, full } };
}

// ---------- files ----------
function saveFile(name, text) {
  const href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  Object.assign(document.createElement('a'), { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}
async function copyLog() {
  const text = await readLog();
  try {
    await navigator.clipboard.writeText(text);
    toast('היומן הועתק.');
  } catch {
    saveFile('arabic-log.txt', text);
  }
}
function loadBackup() {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    try {
      setOwn(await importProgress(await input.files[0].text()));
      toast('ההתקדמות נטענה.');
    } catch {
      toast('זה לא קובץ גיבוי של האפליקציה.');
    }
  };
  input.click();
}

// ---------- sheets ----------
function claudeSheet(done) {
  const box = sheet(`<h2>Claude יענה על השאלות</h2>
    <p>יוצרים מפתח ב-${outside('https://platform.claude.com/keys/api-keys', 'Claude Console')} ומדביקים כאן. הוא נשמר רק בטלפון הזה.</p>
    <form class="gap-s" id="cf"><input type="password" id="ck" dir="ltr" autocomplete="off" spellcheck="false" aria-label="מפתח של Claude"><button class="btn main" type="submit">לבדוק ולשמור</button></form>
    <p class="note" id="cerr" hidden></p>
    ${soft('במנוי Max או Ultra מפעילים קודם את הקרדיט החודשי ל-API: ב-claude.ai, תחת Settings ואז Billing. במנוי Pro קונים קרדיט בנפרד.')}
    ${soft('זיהוי הדיבור וההקלטות נשארים ב-Google, כי Claude לא מקבל קול.')}`);
  $('#cf', box).onsubmit = async (e) => {
    e.preventDefault();
    const key = $('#ck', box).value.trim();
    const submit = $('#cf button', box);
    const error = $('#cerr', box);
    if (!key || submit.disabled) return;
    submit.disabled = true;
    submit.textContent = 'בודק…';
    error.hidden = true;
    try {
      const ms = await tryClaude(key);
      await saveSettings({ claudeKey: key });
      if (box.isConnected) closeSheet();
      toast(`Claude עונה מעכשיו. בניסיון הוא ענה תוך ${(ms / 1000).toFixed(1)} שניות.`, 5000);
      done();
    } catch (x) {
      error.textContent = claudeTrouble(x.kind);
      error.hidden = false;
      submit.disabled = false;
      submit.textContent = 'לבדוק ולשמור';
    }
  };
}

// Recordings in which the proofreader has heard something else
async function doubtsSheet() {
  const list = (await clips.all()).filter((c) => c.lang === 'ar' && c.doubt && !c.chosen);
  if (!list.length) {
    sheet(
      `<h2>אין הקלטות לבדיקה</h2><p>כל הקלטה נבדקת אוטומטית, ומה שנראה חשוד יופיע כאן. בכל משפט אפשר גם לסמן בעצמך שההקלטה נשמעת לא נכון, במסך המסלול.</p>${button('close', 'סגור')}`,
    );
    return;
  }
  const row = (c, i) => {
    const hebrew = /[\u05D0-\u05EA]/.test(c.doubt);
    const heard = hebrew ? `<small>${esc(c.doubt)}</small>` : `<small lang="ar" dir="rtl">${esc(c.doubt)}</small>`;
    return `<div class="row"><span>${ar(c.say)}${heard}</span>${iconButton(`p${i}`, 'play', 'השמעה')}${button(`ok${i}`, 'תקין', 'small')}</div>`;
  };
  sheet(
    `<h2>כדאי להאזין</h2>${soft('בבדיקה אוטומטית נשמע בהקלטות האלה משהו אחר מהטקסט. לפעמים הבדיקה טועה.')}<div class="rows">${list.map(row).join('')}</div>`,
    async (act, b) => {
      const c = list[+act.replace(/\D/g, '')];
      if (act.startsWith('p')) player.blob(c.wav, { rate: settings.rate });
      if (act.startsWith('ok')) {
        await clips.set(c.key, { ...c, doubt: undefined, chosen: true });
        b.closest('.row').remove();
      }
    },
  );
}
