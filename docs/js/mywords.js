// The page where he records the few words of a lesson in his own voice, and sees whether they are understood.
import { saveSettings, note } from './store.js';
import { mic } from './mic.js';
import { player } from './player.js';
import { Cutter, FRAME } from './cutter.js';
import { WORDS, TAKES, openEar, spotter, take, compare, loudness, keepTakes, enrolled, has, recordedAt } from './ear.js';
import { $, esc, icon, star, toast, trouble } from './ui.js';

const word = (id) => WORDS.find((w) => w.id === id);
const shuffle = (l) => l.map((x) => [Math.random(), x]).sort(([a], [b]) => a - b).map(([, x]) => x);
const first = WORDS.filter((w) => !w.extra);
const QUIET = 280; // frames without a word, nine seconds

// done: he wants to go on from here
export function myWords(app, done) {
  let state = 'rest', line = '', now = null, fresh = {}, order = [], add = false, lit = '', litT = 0, bad = 0, still = 0, noisy = 0;
  const here = () => app.isConnected && location.hash === '#/voice';

  // ---------- the page ----------
  const draw = () => {
    if (!here()) return;
    const all = enrolled();
    if (state === 'record') {
      const total = order.length, at = total - left();
      app.innerHTML = `<div class="top"><button class="icon" data-act="cancel" aria-label="לעצור">${icon('close')}</button><div class="prog"><div class="meter"><i style="width:${(100 * at) / total}%"></i></div><span class="soft">${at + 1} מתוך ${total}</span></div></div>
        <div class="stage listen" id="stage"><div class="sign t"><div class="in">${star}<p class="soft">תגיד:</p><p class="asked">${esc(now.he)}</p></div></div><div class="status" id="line">${line}</div></div>${add ? '<button class="btn quiet" data-act="skip">לדלג על המילה</button>' : ''}`;
      return;
    }
    const rows = WORDS.filter((w) => !w.extra || has(w.id)).map((w) => `<div class="row ${lit === w.id ? 'lit' : ''}"><span><b>${esc(w.he)}</b><small>${esc(w.what)}</small></span>${has(w.id) ? `<button class="btn small" data-act="one" data-id="${w.id}">להקליט שוב</button>` : ''}</div>`).join('');
    app.innerHTML = `<div class="top"><button class="icon" data-act="back" aria-label="חזרה">${icon('back')}</button><h1 style="flex:1">המילים שלך</h1></div>
      <div class="gap">
      ${all ? `<p id="line">${line || (state === 'try' ? 'תגיד אחת מהמילים, ותראה אם היא נדלקת.' : `הוקלטו ב-${new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' }).format(recordedAt())}. בשיעור הטלפון משווה את מה שאתה אומר להקלטות האלה, בלי Google ובלי אינטרנט.`)}</p>
        ${state === 'try' ? `<button class="btn" data-act="hush">${icon('pause')} לעצור את הבדיקה</button>` : `<button class="btn" data-act="try">${icon('mic')} לבדוק אם אני מובן</button>`}`
    : `<p>את השיעור מנהלים בשבע מילים. תגיד כל אחת שלוש פעמים, בקול רגיל, כמו שתגיד אותה באמצע שיעור. זה לוקח בערך דקה.</p><p class="soft">ההקלטות נשארות בטלפון, ובשיעור הוא משווה אליהן את מה שאתה אומר. כדאי להקליט במקום שקט, במרחק שבו הטלפון עומד בדרך כלל, ועם האוזניות אם אתה לומד איתן.</p>
        <button class="btn main" data-act="go">${icon('mic')} להתחיל להקליט</button>`}
      <div class="rows">${rows}</div>
      ${all ? `${done ? '<button class="btn main" data-act="done">סיימתי</button>' : ''}<button class="btn" data-act="add">${icon('plus')} להוסיף הקלטות במקום אחר</button><p class="soft">אם אתה לומד גם ליד ברז פתוח או בנסיעה, כדאי להקליט שם סיבוב נוסף. ההקלטות הקודמות נשארות.</p>
        ${has('ask') ? '' : `<button class="btn" data-act="extra">${icon('ask')} להוסיף את המילה "שאלה"</button><p class="soft">לא חובה. אחרי שאומרים אותה אפשר לשאול בקול כל שאלה על מה ששמעת, בלי לגעת בטלפון.</p>`}
        <button class="btn quiet" data-act="go">להקליט את כולן מההתחלה</button>` : done ? '<button class="btn quiet" data-act="done">בלי מילים, רק עם כפתורים</button>' : ''}</div>`;
  };
  const say = (t) => { line = t; const l = $('#line', app); if (l) l.innerHTML = t; };
  const left = () => order.filter((x) => !x.done).length;

  // ---------- recording ----------
  // ids: the words, each of them several times, in rounds of a different order, because the same word three times in a row sounds like a list.
  // more: next to the recordings that are there. It may be loud here, so the word is found with their help
  const begin = async (ids, more = false) => {
    add = more;
    fresh = {};
    bad = still = noisy = 0;
    order = Array.from({ length: more ? 2 : TAKES }, () => shuffle(ids)).flat().map((id) => ({ ...word(id), done: false }));
    line = '';
    try {
      await openEar();
      await mic.start();
      const cut = new Cutter(mic.vad), finders = {};
      if (more) for (const id of ids) finders[id] = await spotter(mic.vad, id);
      state = 'record';
      now = order[0];
      draw();
      const past = [];
      mic.follow((f) => {
        past.push(f);
        if (past.length > 110) past.shift();
        const s = finders[now.id], found = s?.push(f, player.audible), w = cut.push(f, s?.p.at(-1));
        $('#stage')?.style.setProperty('--l', cut.on ? Math.min(1, 0.25 + cut.level * cut.gain * 7) : Math.min(0.25, cut.level * cut.gain * 4));
        if (player.audible) return;
        if (found) {
          const [a, z] = s.span(found), zero = s.heard - past.length, x = new Float32Array(past.length * FRAME);
          past.forEach((v, i) => x.set(v, i * FRAME));
          keep({ x, a: Math.max(0, Math.round((a - zero) * FRAME)), b: Math.min(x.length, Math.round((z - zero) * FRAME)) });
        } else if (w?.sure) more ? again('לא זיהיתי. עוד פעם') : heard(w);
        else if (++still === QUIET) say(more ? 'עוד לא זיהיתי את המילה. אפשר להתקרב קצת, או לדלג עליה.' : 'אני לא שומע כלום. אולי להתקרב לטלפון?');
      }, () => fail(new Error('no sound')));
    } catch (e) { fail(e); }
  };
  const fail = (e) => {
    note('mic.fail', `${e.name} ${e.message}`);
    mic.stop();
    state = 'rest';
    draw();
    toast(trouble(e.name === 'NotAllowedError' ? 'mic-denied' : 'mic'), 5000);
  };
  const heard = (w) => {
    const ms = (w.b - w.a) / 16;
    if (ms > 1500) return again('שמעתי יותר ממילה אחת. רק את המילה');
    if (ms < 160) return again('זה היה קצר מדי. עוד פעם');
    // what was there just before the word. After three times he knows, and goes on all the same
    const before = Array.from({ length: Math.floor(w.a / FRAME) }, (_, i) => loudness(w.x, i * FRAME, (i + 1) * FRAME)).sort((a, b) => a - b);
    if (before.length > 5 && before[before.length >> 2] > 0.2 * loudness(w.x, w.a, w.b) && noisy++ < 3) return again('יש כאן רעש ברקע. עדיף להקליט במקום שקט');
    const t = take(w), known = compare(t.rows, fresh), mine = known.find((x) => x.id === now.id);
    // the first time there is nothing to compare with, but another word that he has said before is noticed
    if (known[0] && known[0].id !== now.id && known[0].d < (mine ? mine.d * 0.8 : 0.26) && bad < 3) return again(`זה נשמע כמו "${esc(word(known[0].id).he)}"`);
    keep(w, t);
  };
  const keep = (w, t = take(w)) => { (fresh[now.id] ??= []).push(t); next(); };
  const next = () => {
    bad = still = 0;
    now.done = true;
    const then = order.find((x) => !x.done);
    if (!then) return finish();
    player.cue('next').catch(() => {});
    now = then;
    line = '';
    draw();
  };
  const again = (why) => { bad++; still = 0; say(`<b>${why}</b>`); player.cue('what').catch(() => {}); };
  const finish = async () => {
    mic.stop();
    await keepTakes(fresh, add);
    await saveSettings({ mode: 'voice' });
    note('ear', Object.entries(fresh).map(([id, l]) => `${id} ${l.length}`).join(', '));
    player.cue('good').catch(() => {});
    line = '';
    state = 'rest';
    draw();
    trial();
  };

  // ---------- is he understood? ----------
  const trial = async () => {
    let ear;
    try { await mic.start(); ear = await spotter(mic.vad); } catch (e) { return fail(e); }
    if (!here()) return mic.stop();
    state = 'try';
    line = '';
    draw();
    mic.follow((f) => {
      const w = ear.push(f, player.audible);
      if (!w) return;
      lit = w.id ?? '';
      line = w.id ? '' : 'לא בטוח ששמעתי. נסה שוב, או הקלט את המילה מחדש.';
      if (w.id) player.cue('next').catch(() => {});
      clearTimeout(litT);
      litT = setTimeout(() => { lit = ''; if (state === 'try') draw(); }, 1500);
      draw();
    }, () => fail(new Error('no sound')));
  };
  const rest = () => { mic.stop(); state = 'rest'; line = ''; lit = ''; };

  app.onclick = (e) => {
    const b = e.target.closest('[data-act]'), a = b?.dataset.act;
    if (!a) return;
    if (a === 'back') { rest(); history.length > 1 ? history.back() : (location.hash = '#/'); }
    if (a === 'done') { rest(); done(); }
    if (a === 'cancel') { rest(); draw(); }
    if (a === 'skip') next();
    if (a === 'go') begin(first.map((w) => w.id));
    if (a === 'add') { rest(); begin(WORDS.filter((w) => has(w.id)).map((w) => w.id), true); }
    if (a === 'extra') { rest(); begin(['ask']); }
    if (a === 'one') { rest(); begin([b.dataset.id]); }
    if (a === 'try') trial();
    if (a === 'hush') { rest(); draw(); }
  };
  draw();
  return () => { clearTimeout(litT); if (state !== 'rest') mic.stop(); state = 'rest'; };
}
