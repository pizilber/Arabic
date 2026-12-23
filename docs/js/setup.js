// First run: key, voice, microphone.
import { settings, saveSettings, note } from './store.js';
import { checkKey, myVoices, findVoices, voiceSample, designVoice, dropVoice } from './gemini.js';
import { encodeWav } from './wav.js';
import { week, dayClips } from './content.js';
import { $, esc, icon, toast, trouble, when } from './ui.js';
import { player } from './player.js';
import { mic } from './mic.js';
import { studio } from './studio.js';

// The combination that passed the listening test in AI Studio: this voice with this instruction
const VOICE = 'Kira';
export const DESCRIPTION = 'A native Palestinian woman in her thirties from East Jerusalem. She speaks casual urban Palestinian Arabic, never Standard or Egyptian Arabic. She pronounces ق as a glottal stop, ends words like مدرسة in -e, and says bet and yom, not bayt and yawm.';

let saved = [], found = null, query = VOICE, made = null, heard = '';

const hear = (s) => player.blob(new Blob([encodeWav(s.pcm, s.sr)], { type: 'audio/wav' }));
const about = (v) => [v.language_code, v.accent, v.persona].filter(Boolean).join(', ') || v.prompted?.input?.slice(0, 90) || '';

export function setup(app, done) {
  const here = () => app.isConnected && location.hash === '#/setup';
  const draw = () => {
    app.innerHTML = `<h1>לפני שמתחילים</h1><p class="soft">שלושה דברים, פעם אחת.</p>
    <div class="step"><h2>1. מפתח של Google</h2>
      ${settings.key && !setup.edit ? `<p class="turq">המפתח נשמר בטלפון הזה.</p><button class="btn small" data-act="editkey">להחליף מפתח</button>` : `
      <p>יוצרים אותו ב-<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">AI Studio</a>. הוא נשמר רק בטלפון הזה.</p>
      <form class="gap-s" id="kf"><input type="password" id="key" dir="ltr" autocomplete="off" spellcheck="false" aria-label="מפתח"><button class="btn main" type="submit">לבדוק ולשמור</button></form>`}</div>
    <div class="step ${settings.key ? '' : 'off'}"><h2>2. הקול הערבי</h2>${settings.key ? voiceStep() : '<p>אחרי המפתח.</p>'}</div>
    <div class="step ${settings.voice ? '' : 'off'}"><h2>3. מיקרופון</h2><p>${esc(heard || 'כדי לענות בקול. אפשר גם לדלג ורק להקשיב.')}</p>
      <div class="two"><button class="btn" data-act="mic">${icon('mic')} לבדוק</button><button class="btn" data-act="skip">בלי מיקרופון</button></div></div>
    ${settings.voice ? `<button class="btn main" data-act="done" style="margin-top:20px">להתחיל</button>` : ''}`;
    $('#kf')?.addEventListener('submit', (e) => { e.preventDefault(); saveKey(); });
    $('#vf')?.addEventListener('submit', (e) => { e.preventDefault(); query = $('#vq').value.trim() || VOICE; found = null; draw(); search(); });
  };

  const row = (v, sample) => `<div class="row"><span>${esc(v.display_name || v.id)}<small dir="auto">${esc(about(v))}</small></span>
    ${sample ? `<button class="icon" data-act="sample" data-id="${esc(v.id)}" aria-label="להשמיע דוגמה">${icon('play')}</button>` : ''}<button class="btn small" data-act="use" data-id="${esc(v.id)}">לבחור</button></div>`;

  const voiceStep = () => {
    if (settings.voice && !setup.pick) {
      return `<p class="turq">${esc(settings.voice.name)}${settings.style === DESCRIPTION ? ', עם ההנחיה שבדקת ב-AI Studio.' : ''}</p>
        <div class="two"><button class="btn small" data-act="try" style="width:100%">${icon('play')} לשמוע משפט</button><button class="btn small" data-act="pick" style="width:100%">קול אחר</button></div>`;
    }
    if (!found) return `<p class="soft">מחפש את הקול ${esc(query)}…</p>`;
    const { exact, near } = found, list = [...exact, ...near].slice(0, 12);
    return `<p>${exact.length ? `אלה הקולות בשם ${esc(query)}:` : list.length ? `לא מצאתי קול בשם ${esc(query)}. אלה הקרובים:` : `לא מצאתי קול בשם ${esc(query)}.`}</p>
      ${list.length ? `<div class="rows">${list.map((v) => row(v)).join('')}</div>` : ''}
      <form id="vf" class="gap-s"><label class="field"><span>לחפש לפי השם ב-AI Studio</span><input type="text" id="vq" dir="ltr" value="${esc(query)}" autocomplete="off"></label><button class="btn small" type="submit">לחפש</button></form>
      <label class="field"><span>ההנחיה שנשלחת עם הקול</span><textarea id="sty" dir="ltr">${esc(settings.style || DESCRIPTION)}</textarea></label>
      ${saved.length ? `<p>קולות ששמרת בעצמך:</p><div class="rows">${saved.map((v) => row(v, true)).join('')}</div>` : ''}
      <details><summary>ליצור קול חדש לפי ההנחיה</summary><div class="gap" style="padding-top:12px"><button class="btn" data-act="design">ליצור ולהשמיע</button>
      ${made ? `<div class="two"><button class="btn" data-act="made">${icon('play')} שוב</button><button class="btn main" data-act="usemade">זה הקול</button></div>` : ''}</div></details>`;
  };

  const search = async () => {
    try {
      found = await findVoices(query);
      // the studio list has a Kore but no Kira, so offer it if the name was misread
      if (query === VOICE && !found.exact.length) found.near = [...(await findVoices('Kore')).exact, ...found.near];
      // exactly the voice that was tested: nothing to ask
      if (!settings.voice && query === VOICE && found.exact.length === 1) await choose(found.exact[0], DESCRIPTION);
    } catch (e) { note('voices.fail', e.message); found = { exact: [], near: [] }; toast(trouble(e.kind)); }
    if (here()) draw();
    myVoices().then((v) => { saved = v; if (v.length && here() && (setup.pick || !settings.voice)) draw(); }).catch(() => {});
  };
  const saveKey = async () => {
    const k = $('#key').value.trim(), b = $('#kf button');
    if (!k) return;
    b.disabled = true;
    b.textContent = 'בודק…';
    try {
      await checkKey(k);
      await saveSettings({ key: k });
      setup.edit = false;
      studio.trouble = null;
      found = null;
      draw();
      if (!settings.voice) search();
    } catch (e) {
      note('key.fail', e.message);
      toast(e.kind === 'net' ? trouble('net') : 'המפתח לא התקבל. בדוק שהעתקת את כולו.', 5000);
      b.disabled = false;
      b.textContent = 'לבדוק ולשמור';
    }
  };
  const choose = async (v, style) => {
    const same = settings.voice?.id === v.id && settings.style === style;
    if (settings.voice && !same) await studio.forget('ar');
    await saveSettings({ voice: { id: v.id, name: v.display_name || v.name || v.id }, style });
    setup.pick = false;
    studio.retry();
    draw();
  };

  app.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const { act, id } = b.dataset;
    if (act === 'editkey') { setup.edit = true; draw(); }
    if (act === 'pick') { setup.pick = true; draw(); if (!found) search(); }
    if (act === 'use') {
      const own = saved.find((x) => x.id === id), v = own ?? [...found.exact, ...found.near].find((x) => x.id === id);
      choose(v, own ? '' : $('#sty').value.trim()); // a voice of his own already carries its description
    }
    if (act === 'usemade') choose(made, '');
    if (act === 'made' && made.sample) hear(made.sample);
    if (act === 'try') {
      // the first day's sentences are needed anyway, so listening costs nothing extra
      const first = dayClips(week.days[0]).slice(0, 8), key = first[0].key;
      b.disabled = true;
      b.textContent = 'מקליט…';
      studio.want(first, { front: true });
      await player.until(() => studio.have.has(key) || studio.trouble || studio.heldUntil('ar'), 90000);
      if (studio.have.has(key)) player.clip(key, { rate: settings.rate });
      else toast(studio.trouble ? trouble(studio.trouble.kind) : studio.heldUntil('ar') ? `נגמרה מכסת ההקלטות להיום. ממשיך ${when(studio.heldUntil('ar'))}.` : 'ההקלטה מתעכבת. נסה שוב עוד רגע.', 6000);
      if (here()) draw();
    }
    if (act === 'sample') {
      b.disabled = true;
      try { const s = await voiceSample(id); s ? await hear(s) : toast('אין דוגמה שמורה לקול הזה.'); } catch (x) { toast(trouble(x.kind)); }
      b.disabled = false;
    }
    if (act === 'design') {
      b.disabled = true;
      b.textContent = 'יוצר…';
      const text = $('#sty').value.trim() || DESCRIPTION;
      try {
        if (made && made.id !== settings.voice?.id) dropVoice(made.id).catch(() => {});
        made = await designVoice(text, 'ערבית פלסטינית');
        draw();
        $('#sty').value = text;
        $('details', app).open = true;
        if (made.sample) hear(made.sample);
      } catch (x) { note('design.fail', x.message); toast(trouble(x.kind)); b.disabled = false; b.textContent = 'ליצור ולהשמיע'; }
    }
    if (act === 'mic') testMic(b);
    if (act === 'skip') { await saveSettings({ mode: 'quiet' }); toast('בסדר. תמיד אפשר להפעיל במסך הראשי.'); }
    if (act === 'done') { await saveSettings({ ready: true }); done(); }
  };

  const testMic = async (b) => {
    b.disabled = true;
    try {
      await mic.start();
      b.textContent = 'דבר עכשיו';
      const a = await mic.listen({ wait: 8000 });
      heard = a.spoke ? 'שמעתי אותך. ככה זה נשמע:' : 'לא נקלט דיבור. נסה לקרב את הטלפון, או לבחור מיקרופון אחר בהגדרות.';
      if (a.spoke) await saveSettings({ mode: 'voice' });
      draw();
      if (a.spoke) await player.blob(new Blob([a.wav], { type: 'audio/wav' }));
    } catch (e) {
      note('mic.fail', `${e.name} ${e.message}`);
      heard = trouble(e.name === 'NotAllowedError' ? 'mic-denied' : 'mic');
      draw();
    } finally { mic.stop(); }
  };

  draw();
  if (settings.key && (!settings.voice || setup.pick)) search();
}
