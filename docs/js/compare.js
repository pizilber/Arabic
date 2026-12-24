// The same words by a real speaker and by Google, one after the other, so that he can hear how far Google can be trusted.
import { settings, progress, saveProgress, note } from './store.js';
import { real } from './real.js';
import { studio } from './studio.js';
import { player, sleep } from './player.js';
import { VERSION } from './version.js';
import { $, esc, ar, icon, toast, trouble, when, count } from './ui.js';

let items = [];
const mine = (x) => 'ar:' + x.t, google = (x) => 'cmp:' + x.t;
const MARK = ['לא נשמע נכון', 'קצת אחר', 'אותו דבר'];
const GROUPS = { s: 'במשפטים', e: 'בביטויים', w: 'במילים בודדות' };

export async function loadCompare() {
  try { items = await (await fetch('data/compare.json')).json(); } catch (e) { note('compare', e.message); }
}
const list = () => items.filter((x) => real.has(mine(x)));
export const compareLeft = () => list().filter((x) => progress.voices[x.t] === undefined).length;

export function compare(app) {
  const all = list();
  const next = () => all.findIndex((x) => progress.voices[x.t] === undefined);
  let i = next(), now = '', slow = false, ctl = null, fromList = false, timer = 0;
  studio.want(all.flatMap((x) => [{ key: mine(x), lang: 'ar', text: x.t, size: x.size }]));
  // a full stop inside a sentence would be read as the end of it, and the recording would be cut there
  studio.want(all.map((x) => ({ key: google(x), lang: 'ar', text: x.t, say: x.t.replace(/\.+ /g, '، '), size: x.size })), { front: true });

  const halt = () => { ctl?.abort(); ctl = null; now = ''; };
  // his own words about the pair on the screen, kept as he types
  const keep = () => {
    clearTimeout(timer);
    const f = $('#vn', app), x = all[i];
    if (!f || !x || f.value.trim() === (progress.voiceNotes[x.t] ?? '')) return;
    if (f.value.trim()) progress.voiceNotes[x.t] = f.value.trim(); else delete progress.voiceNotes[x.t];
    saveProgress();
  };
  const say = (t) => { const s = $('#cs', app); if (s) s.textContent = t; };
  const light = () => { for (const b of app.querySelectorAll('[data-v]')) b.classList.toggle('main', b.dataset.v === now); };

  // which: 'real', 'google', or both in turn
  const play = async (x, which) => {
    halt();
    const c = (ctl = new AbortController()), { signal } = c;
    try {
      for (const v of which) {
        const key = v === 'real' ? mine(x) : google(x);
        now = v; light();
        if (!studio.have.has(key)) {
          say(v === 'real' ? 'טוען…' : 'Google מקליט…');
          await player.until(() => studio.have.has(key) || studio.stuck(key), 40000, signal);
          const why = studio.stuck(key);
          if (!studio.have.has(key)) { say(why === 'quota' ? `נגמרה מכסת ההקלטות של Google. ממשיך ${when(studio.heldUntil('ar'))}.` : why ? trouble(why) : 'ההקלטה מתעכבת. נסה שוב עוד רגע.'); break; }
        }
        say(v === 'real' ? real.get(key)?.he ?? 'דובר אמיתי' : 'Google');
        await player.clip(key, { rate: slow ? 0.7 : 1, signal });
        await sleep(v === which.at(-1) ? 50 : 450, signal);
        say('');
      }
    } catch (e) { if (!signal.aborted) throw e; }
    if (ctl === c) { now = ''; ctl = null; light(); }
  };

  const marked = (x) => progress.voices[x.t] !== undefined || !!progress.voiceNotes[x.t];
  const card = () => {
    const x = all[i];
    app.innerHTML = `<div class="top"><a class="icon" href="#/" aria-label="חזרה" style="color:inherit">${icon('back')}</a><div class="prog"><div class="meter"><i style="width:${(100 * i) / all.length}%"></i></div><span class="soft">${i + 1} מתוך ${all.length}</span></div>
      <button class="icon" data-act="slow" aria-pressed="${slow}" aria-label="להשמיע לאט" style="${slow ? 'background:var(--press)' : ''}">${icon('slow')}</button></div>
      <div class="sign">${ar(x.ar)}<p class="he">${esc(x.he)}</p></div>
      <p class="soft" id="cs" style="text-align:center;min-height:27px;margin:8px 0" aria-live="polite"></p>
      <div class="two"><button class="btn" data-v="real">${icon('play')} דובר אמיתי</button><button class="btn" data-v="google">${icon('play')} Google</button></div>
      <label class="field" style="margin:18px 0"><span>הערה, לא חובה</span><textarea id="vn" dir="rtl" style="min-height:76px" placeholder="למשל: הדובר אומר מֻעַלִּמין, Google אומר מְעַלְמין">${esc(progress.voiceNotes[x.t] ?? '')}</textarea></label>
      <p style="margin:0 0 10px">${esc(x.look ?? 'האם Google נשמע כמו הדובר?')}</p>
      <div class="keys three">${[2, 1, 0].map((m) => `<button data-m="${m}" aria-pressed="${progress.voices[x.t] === m}" class="${m === 2 ? 'y' : m === 0 ? 'n' : ''}">${MARK[m]}</button>`).join('')}</div>
      <div class="two" style="margin-top:12px">${i ? '<button class="btn quiet" data-act="prev">להקודם</button>' : ''}${all.some((y) => marked(y)) ? '<button class="btn quiet" data-act="list">מה כבר סימנתי</button>' : ''}</div>`;
  };
  const row = (x) => `<div class="row"><span>${ar(x.ar)}<small>${esc(x.he)}: ${MARK[progress.voices[x.t]] ?? 'עוד לא סומן'}</small>${progress.voiceNotes[x.t] ? `<small>${esc(progress.voiceNotes[x.t])}</small>` : ''}</span><button class="btn small" data-t="${esc(x.t)}">לפתוח</button></div>`;
  const end = () => {
    const done = all.filter((x) => progress.voices[x.t] !== undefined), left = next() >= 0;
    const off = all.filter((x) => progress.voices[x.t] < 2 || progress.voiceNotes[x.t]), same = done.filter((x) => !off.includes(x));
    const parts = Object.entries(GROUPS).map(([g, name]) => [name, done.filter((x) => x.g === g)]).filter(([, l]) => l.length);
    app.innerHTML = `<div class="top"><a class="icon" href="#/" aria-label="חזרה" style="color:inherit">${icon('back')}</a><h1 style="flex:1">דובר אמיתי מול Google</h1></div>
      <div class="gap"><p>${parts.map(([name, l], k) => `${name}, ${k ? '' : 'Google נשמע אותו דבר '}ב-${l.filter((x) => progress.voices[x.t] === 2).length} מתוך ${l.length}.`).join('<br>')}</p>
      ${left ? '<button class="btn main" data-act="go">להמשיך בהשוואה</button>' : ''}
      ${off.length ? `<section><h2>הבדלים והערות</h2><div class="rows">${off.map(row).join('')}</div></section>` : ''}
      ${same.length ? `<section><h2>אותו דבר</h2><div class="rows">${same.map(row).join('')}</div></section>` : ''}
      <button class="btn ${left ? '' : 'main'}" data-act="copy">להעתיק את התוצאות</button><p class="soft">הדבק אותן בצ'אט עם Claude. לפיהן ייקבע כמה מהשיעורים יהיו בקול של Google.</p>
      <button class="btn quiet" data-act="again">להשוות מהתחלה</button></div>`;
  };
  const draw = () => { if (i < 0 || i >= all.length) { i = all.length; end(); } else card(); };
  const report = () => {
    const notes = all.filter((x) => progress.voiceNotes[x.t]).map((x) => `- ${x.t} (${MARK[progress.voices[x.t]] ?? 'לא סומן'}): ${progress.voiceNotes[x.t]}`);
    return [...[2, 1, 0].map((m) => `${MARK[m]}: ${all.filter((x) => progress.voices[x.t] === m).map((x) => x.t).join(' | ') || '-'}`), ...(notes.length ? ['הערות:', ...notes] : [])].join('\n');
  };

  app.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { v, m, t, act } = b.dataset;
    if (v) { if (now === v) { halt(); light(); say(''); } else play(all[i], [v]); }
    if (t) { i = all.findIndex((x) => x.t === t); fromList = true; draw(); play(all[i], ['real', 'google']); }
    if (m) {
      halt();
      keep();
      progress.voices[all[i].t] = +m;
      await saveProgress();
      i = fromList ? all.length : i + 1;
      fromList = false;
      draw();
      if (i < all.length) play(all[i], ['real', 'google']); else note('compare', report());
    }
    if (act === 'list') { halt(); keep(); i = all.length; draw(); }
    if (act === 'go') { i = next(); fromList = false; draw(); play(all[i], ['real', 'google']); }
    if (act === 'prev') { halt(); keep(); i--; draw(); play(all[i], ['real', 'google']); }
    if (act === 'slow') { slow = !slow; halt(); keep(); card(); play(all[i], ['real', 'google']); }
    if (act === 'again') { progress.voices = {}; fromList = false; await saveProgress(); i = 0; draw(); play(all[0], ['real', 'google']); }
    if (act === 'copy') {
      try { await navigator.clipboard.writeText(`השוואת קולות, גרסה ${VERSION}, הקול ${settings.voice?.name ?? ''}\n${report()}`); toast('התוצאות הועתקו.'); } catch { toast('ההעתקה לא הצליחה.'); }
    }
  };
  app.oninput = (e) => { if (e.target.id === 'vn') { clearTimeout(timer); timer = setTimeout(keep, 500); } };
  draw();
  if (i >= 0 && i < all.length) say(`לחץ על כל אחד, ואז סמן. ${count(all.length, 'השוואה אחת', 'השוואות')} קצרות.`);
  return () => { halt(); keep(); app.oninput = null; };
}
