// First run: the key, the voice, and his own few words.
import { checkKey } from '../ai/google.js';
import { designVoice, dropVoice, findVoices, myVoices, voiceSample } from '../ai/voices.js';
import { dayClips } from '../course/clips.js';
import { days } from '../course/content.js';
import { currentDay } from '../course/srs.js';
import { note, saveSettings, settings } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { studio } from '../recordings/studio.js';
import { encodeWav } from '../recordings/wav.js';
import { until } from '../time.js';
import { $, esc, when } from '../ui/html.js';
import { icon } from '../ui/icons.js';
import { trouble } from '../ui/messages.js';
import { toast } from '../ui/overlay.js';
import { button, field, iconButton, link, outside, rows, soft, two } from '../ui/parts.js';
import { enrolled } from '../voice/ear.js';

// The combination that passed the listening test in AI Studio: this voice with this instruction
const VOICE = 'Kira';
const DESCRIPTION =
  'A native Palestinian woman in her thirties from East Jerusalem. She speaks casual urban Palestinian Arabic, never Standard or Egyptian Arabic. She pronounces ق as a glottal stop, ends words like مدرسة in -e, and says bet and yom, not bayt and yawm.';

// What is kept from one visit to the next, as long as the app is open
const state = {
  newKey: false, // he wants to put in another key …
  newVoice: false, // … or to choose another voice
  query: VOICE,
  found: null, // { exact, near }: Google's voices by this name, null while they are looked up
  own: [], // voices that he made himself
  made: null, // the one that he has just made
};
/** The settings lead here for another voice. */
export function chooseVoice() {
  state.newVoice = true;
}

const hear = (s) => player.blob(new Blob([encodeWav(s.pcm, s.sr)], { type: 'audio/wav' }));

/** done(): everything is there, and he wants to begin. */
export function setup(app, done) {
  const here = () => app.isConnected && location.hash === '#/setup';
  const draw = () => {
    app.innerHTML = view();
    $('#kf')?.addEventListener('submit', (e) => {
      e.preventDefault();
      saveKey();
    });
    $('#vf')?.addEventListener('submit', (e) => {
      e.preventDefault();
      state.query = $('#vq').value.trim() || VOICE;
      state.found = null;
      draw();
      search();
    });
  };

  // ---------- the key ----------
  const saveKey = async () => {
    const key = $('#key').value.trim();
    const b = $('#kf button');
    if (!key) return;
    b.disabled = true;
    b.textContent = 'בודק…';
    try {
      await checkKey(key);
      await saveSettings({ key });
      state.newKey = false;
      state.found = null;
      studio.trouble = null;
      draw();
      if (!settings.voice) search();
    } catch (e) {
      note('key.fail', e.message);
      toast(e.kind === 'net' ? trouble('net') : 'המפתח לא התקבל. בדוק שהעתקת את כולו.', 5000);
      b.disabled = false;
      b.textContent = 'לבדוק ולשמור';
    }
  };

  // ---------- the voice ----------
  const search = async () => {
    const { query } = state;
    try {
      const found = await findVoices(query);
      state.found = found;
      // the studio list has a Kore but no Kira, so offer it if the name was misread
      if (query === VOICE && !found.exact.length) found.near = [...(await findVoices('Kore')).exact, ...found.near];
      // exactly the voice that was tested: nothing to ask
      if (!settings.voice && query === VOICE && found.exact.length === 1) await choose(found.exact[0], DESCRIPTION);
    } catch (e) {
      note('voices.fail', e.message);
      state.found = { exact: [], near: [] };
      toast(trouble(e.kind));
    }
    if (here()) draw();
    const own = await myVoices().catch(() => null);
    if (!own) return;
    state.own = own;
    if (own.length && here() && (state.newVoice || !settings.voice)) draw();
  };
  const choose = async (v, style) => {
    const same = settings.voice?.id === v.id && settings.style === style;
    if (settings.voice && !same) await studio.forget('ar');
    await saveSettings({ voice: { id: v.id, name: v.display_name || v.name || v.id }, style });
    state.newVoice = false;
    studio.retry();
    draw();
  };

  const actions = {
    editkey() {
      state.newKey = true;
      draw();
    },
    pick() {
      state.newVoice = true;
      draw();
      if (!state.found) search();
    },
    use(b) {
      const { id } = b.dataset;
      const own = state.own.find((v) => v.id === id);
      // a voice of his own already carries its description
      if (own) return choose(own, '');
      const v = [...state.found.exact, ...state.found.near].find((x) => x.id === id);
      return choose(v, $('#sty').value.trim());
    },
    async sample(b) {
      b.disabled = true;
      try {
        const sound = await voiceSample(b.dataset.id);
        if (sound) await hear(sound);
        else toast('אין דוגמה שמורה לקול הזה.');
      } catch (e) {
        toast(trouble(e.kind));
      }
      b.disabled = false;
    },
    async try(b) {
      // the sentences of the next lesson are needed anyway, so listening costs nothing extra
      const first = dayClips(currentDay() ?? days.at(-1)).slice(0, 8);
      const [{ key }] = first;
      b.disabled = true;
      b.textContent = 'מקליט…';
      studio.want(first, { front: true, now: false }); // in one full request
      await until(() => studio.have.has(key) || studio.trouble || studio.over(), 90000);
      if (studio.have.has(key)) player.clip(key, { rate: settings.rate });
      else toast(whyNot(), 6000);
      if (here()) draw();
    },
    async design(b) {
      b.disabled = true;
      b.textContent = 'יוצר…';
      const text = $('#sty').value.trim() || DESCRIPTION;
      try {
        if (state.made && state.made.id !== settings.voice?.id) dropVoice(state.made.id).catch(() => {});
        state.made = await designVoice(text, 'ערבית פלסטינית');
        draw();
        $('#sty').value = text;
        $('details', app).open = true;
        if (state.made.sample) hear(state.made.sample);
      } catch (e) {
        note('design.fail', e.message);
        toast(trouble(e.kind));
        b.disabled = false;
        b.textContent = 'ליצור ולהשמיע';
      }
    },
    made() {
      if (state.made.sample) hear(state.made.sample);
    },
    usemade: () => choose(state.made, ''),
    async done() {
      await saveSettings({ ready: true });
      done();
    },
  };
  app.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b) actions[b.dataset.act]?.(b);
  };

  draw();
  if (settings.key && (!settings.voice || state.newVoice)) search();
}

function whyNot() {
  if (studio.trouble) return trouble(studio.trouble.kind);
  const held = studio.over();
  return held ? `נגמרה מכסת ההקלטות להיום. ממשיך ${when(held)}.` : 'ההקלטה מתעכבת. נסה שוב עוד רגע.';
}

// ---------- the page ----------
const step = (title, inner, open = true) => `<div class="step ${open ? '' : 'off'}"><h2>${title}</h2>${inner}</div>`;
function view() {
  const { key, voice } = settings;
  return `<h1>לפני שמתחילים</h1>${soft('שלושה דברים, פעם אחת.')}
    ${step('1. מפתח של Google', keyStep())}
    ${step('2. הקול הערבי', key ? voiceStep() : '<p>אחרי המפתח.</p>', key)}
    ${step('3. המילים שלך', wordsStep(), voice)}
    ${voice ? button('done', 'להתחיל', 'main', 'style="margin-top:20px"') : ''}`;
}

function keyStep() {
  if (settings.key && !state.newKey) {
    return `<p class="turq">המפתח נשמר בטלפון הזה.</p>${button('editkey', 'להחליף מפתח', 'small')}`;
  }
  return `<p>יוצרים אותו ב-${outside('https://aistudio.google.com/apikey', 'AI Studio')}. הוא נשמר רק בטלפון הזה.</p>
    <form class="gap-s" id="kf"><input type="password" id="key" dir="ltr" autocomplete="off" spellcheck="false" aria-label="מפתח"><button class="btn main" type="submit">לבדוק ולשמור</button></form>`;
}

function voiceStep() {
  if (settings.voice && !state.newVoice) {
    const tested = settings.style === DESCRIPTION ? ', עם ההנחיה שבדקת ב-AI Studio.' : '';
    return `<p class="turq">${esc(settings.voice.name)}${tested}</p>
      ${two(button('try', `${icon('play')} לשמוע משפט`, 'small wide'), button('pick', 'קול אחר', 'small wide'))}`;
  }
  const { found, query, own, made } = state;
  if (!found) return soft(`מחפש את הקול ${esc(query)}…`);
  const list = [...found.exact, ...found.near].slice(0, 12);
  let result = `לא מצאתי קול בשם ${esc(query)}.`;
  if (found.exact.length) result = `אלה הקולות בשם ${esc(query)}:`;
  else if (list.length) result += ' אלה הקרובים:';
  const again = two(button('made', `${icon('play')} שוב`), button('usemade', 'זה הקול', 'main'));
  return `<p>${result}</p>
    ${list.length ? rows(list, (v) => voiceRow(v)) : ''}
    <form id="vf" class="gap-s">${field('לחפש לפי השם ב-AI Studio', `<input type="text" id="vq" dir="ltr" value="${esc(query)}" autocomplete="off">`)}<button class="btn small" type="submit">לחפש</button></form>
    ${field('ההנחיה שנשלחת עם הקול', `<textarea id="sty" dir="ltr">${esc(settings.style || DESCRIPTION)}</textarea>`)}
    ${own.length ? `<p>קולות ששמרת בעצמך:</p>${rows(own, (v) => voiceRow(v, true))}` : ''}
    <details><summary>ליצור קול חדש לפי ההנחיה</summary><div class="gap" style="padding-top:12px">${button('design', 'ליצור ולהשמיע')}
    ${made ? again : ''}</div></details>`;
}
function voiceRow(v, sample = false) {
  const about = [v.language_code, v.accent, v.persona].filter(Boolean).join(', ') || v.prompted?.input?.slice(0, 90);
  const data = `data-id="${esc(v.id)}"`;
  return `<div class="row"><span>${esc(v.display_name || v.id)}<small dir="auto">${esc(about)}</small></span>
    ${sample ? iconButton('sample', 'play', 'להשמיע דוגמה', data) : ''}${button('use', 'לבחור', 'small', data)}</div>`;
}

function wordsStep() {
  const all = enrolled();
  const text = all
    ? '<p class="turq">הקלטת אותן. הטלפון מכיר את הקול שלך.</p>'
    : '<p>את השיעור מנהלים בשבע מילים, כמו "אוקיי" ו"שוב". מקליטים אותן פעם אחת, וזה לוקח בערך דקה. אפשר גם לדלג ולהשתמש בכפתורים.</p>';
  return text + link('#/voice', `${icon('mic')} ${all ? 'לבדוק, או להקליט שוב' : 'להקליט'}`, all ? 'small' : '');
}
