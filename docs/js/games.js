// Games with the words of the bank. A mistake brings the word back sooner. A success changes nothing in the schedule, because picking one of four is easier than remembering.
import { settings, saveSettings, progress, saveProgress } from './store.js';
import { bare, WORD, byId, arKey, itemClips } from './content.js';
import { today, state } from './srs.js';
import { bank, idOf, wordsIn, freshWords, example, sooner, senses, lead, hint } from './bank.js';
import { distance } from './brain.js';
import { playItem } from './reader.js';
import { wordRow, wordSheet } from './words.js';
import { player } from './player.js';
import { studio } from './studio.js';
import { real } from './real.js';
import { $, esc, ar, arIn, icon, star, count } from './ui.js';

export const GAMES = [
  { id: 'catch', icon: 'ear', he: 'תפוס את המילה', what: 'איזו מילה הייתה במשפט?', play: catchWord },
  { id: 'build', icon: 'bricks', he: 'לבנות משפט', what: 'מסדרים מילים, מהשמיעה או מהעברית', play: build },
  { id: 'pics', icon: 'pic', he: 'תמונות', what: 'ממילה לתמונה, ומתמונה למילה', play: pictures },
  { id: 'pairs', icon: 'pairs', he: 'זוגות', what: 'לכל מילה הפירוש שלה', play: pairs },
  { id: 'minute', icon: 'clock', he: 'דקה אחת', what: 'נכון או לא? כמה שיותר', play: minute },
  { id: 'gap', icon: 'gap', he: 'מילה חסרה', what: 'קוראים ומשלימים', play: gap },
];
const ROUNDS = 10;

const shuffle = (l) => l.map((x) => [Math.random(), x]).sort(([a], [b]) => a - b).map(([, x]) => x);
const ready = (x) => studio.have.has(arKey(x)) || real.has(arKey(x));
const small = (w) => w.l === 2;

// Words he has met, the shaky ones first. When there are not enough yet, also the next new ones
function pool(test, least = 16) {
  const shaky = (w) => (progress.want[w.id] ? 0.5 : progress.words[w.id].s) * (0.3 + Math.random());
  const met = Object.keys(progress.words).map((id) => bank.get(id)).filter((w) => w && !small(w) && test(w)).map((w) => [shaky(w), w]).sort(([a], [b]) => a - b).map(([, w]) => w);
  return met.length >= least ? met : [...met, ...freshWords().filter((w) => test(w) && !small(w)).slice(0, least - met.length)];
}
// Sentences he has already studied, so that a game never gives away a new one
function sentences(test = () => true) {
  const own = Object.keys(progress.words).map((id) => bank.get(id)).filter((w) => w?.ex).map(example).filter((x) => x?.kind === 'x' && ready(x));
  return shuffle([...[...byId.values()].filter((x) => x.kind === 's' && state(x.id) && ready(x)), ...own].filter(test));
}
// Wrong answers for a word: the same kind of word, some of them close in sound
function others(w, n, not = new Set()) {
  const b = bare(w.ar), means = senses(w.he), fits = (o) => o !== w && !small(o) && !!o.v === !!w.v && !o.ar.includes(' ') && !not.has(o.id) && !senses(o.he).some((s) => means.includes(s));
  const all = shuffle([...bank.values()].filter(fits)), known = all.filter((o) => progress.words[o.id]), from = known.length > 30 ? known : all;
  const near = from.slice(0, 60).map((o) => [distance(b, bare(o.ar)) / Math.max(b.length, bare(o.ar).length), o]).sort(([x], [y]) => x - y).slice(0, n - 1).map(([, o]) => o);
  return [...near, ...from.filter((o) => !near.includes(o))].slice(0, n);
}

export function game(app, id, again) {
  let ctl = null;
  const g = GAMES.find((x) => x.id === id), began = Date.now(), missed = new Map();
  document.body.classList.add('full');
  app.innerHTML = `<div class="top"><a class="icon" href="#/words" aria-label="לסיים" style="color:inherit">${icon('close')}</a><div class="prog"><div class="meter"><i style="width:0"></i></div><span class="soft" id="pos"></span></div></div><div class="stage" id="play"></div>`;
  const on = {
    app, box: $('#play'),
    async say(x, rate = 1) {
      ctl?.abort();
      ctl = new AbortController();
      try { return await playItem(itemClips(x)[0], { rate, signal: ctl.signal }); } catch { return false; }
    },
    hush() { ctl?.abort(); },
    at(i, n) { $('.meter i', app).style.width = `${(100 * i) / n}%`; $('#pos').textContent = i < n ? `${i + 1} מתוך ${n}` : ''; },
    // say: he was asked in Hebrew
    miss(w, say = false) { if (w && !missed.has(w.id)) { missed.set(w.id, w); sooner(say ? lead(w).id : w.id, today() + 1, say); saveProgress(); } },
    empty(text) { this.box.innerHTML = `<p style="text-align:center">${esc(text)}</p><a class="btn" href="#/words">חזרה למילים</a>`; },
    // text: how it went
    end(text) {
      ctl?.abort();
      progress.log.push({ d: today(), at: began, min: Math.max(1, Math.round((Date.now() - began) / 60000)), n: 0, ok: 0, of: 0, game: id });
      saveProgress();
      document.body.classList.remove('full');
      app.innerHTML = `<div class="gap"><h1>${esc(g.he)}</h1><p style="font-size:20px">${esc(text)}</p>
        ${missed.size ? `<section><h2>יחזרו מחר</h2><div class="rows">${[...missed.values()].map((w) => wordRow(w)).join('')}</div></section>` : ''}
        <button class="btn main" data-act="again">עוד משחק</button><a class="btn" href="#/words">חזרה למילים</a></div>`;
      app.onclick = (e) => {
        const w = e.target.closest('[data-word]');
        if (w) wordSheet(w.dataset.word);
        if (e.target.closest('[data-act=again]')) again();
      };
    },
  };
  const stop = g.play(on);
  return () => { ctl?.abort(); stop?.(); };
}

// ---------- one question, four answers ----------
// q: { ask: html, sound: item or null, options: [{ html, right }], after: html, word, quick, last: what is heard after the answer, say: asked in Hebrew, text: answers in words }
function quiz(on, list, { pics = false, n = ROUNDS } = {}) {
  const qs = list.slice(0, n);
  let i = -1, right = 0, q = null, done = false, t = 0;
  const show = () => {
    clearTimeout(t);
    if (++i >= qs.length) return on.end(`${right} מתוך ${qs.length} נכון.`);
    q = qs[i]();
    done = false;
    on.at(i, qs.length);
    on.box.innerHTML = `<div class="ask">${q.ask}</div>
      ${q.sound ? `<div class="two"><button class="btn small" data-act="say" style="width:100%">${icon('again')} שוב</button><button class="btn small" data-act="slow" style="width:100%">${icon('slow')} לאט</button></div>` : ''}
      <div class="opts ${pics && !q.text ? 'pics' : ''}">${q.options.map((o, k) => `<button data-o="${k}">${o.html}</button>`).join('')}</div><div id="after" class="gap-s"></div>`;
    if (q.sound) on.say(q.sound);
  };
  on.app.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act, o = e.target.closest('[data-o]');
    if (a === 'say') on.say(q.sound);
    if (a === 'slow') on.say(q.sound, settings.slow);
    if (a === 'next') show();
    if (!o || done) return;
    done = true;
    const ok = q.options[+o.dataset.o].right;
    on.box.querySelectorAll('[data-o]').forEach((b) => { b.disabled = true; if (q.options[+b.dataset.o].right) b.classList.add('y'); else if (b === o) b.classList.add('n'); });
    if (ok) right++; else on.miss(q.word, q.say);
    on.hush();
    player.cue(ok ? 'good' : 'miss').then(() => { if (done && q.last) on.say(q.last); }).catch(() => {});
    if (ok && q.quick) { $('.ask', on.box).innerHTML = q.after; t = setTimeout(show, q.say ? 2000 : 1200); return; }
    $('#after').innerHTML = `${q.after}<button class="btn main" data-act="next">הלאה</button>`;
    $('#after').scrollIntoView({ block: 'end' });
  };
  show();
  return () => clearTimeout(t);
}

const PEOPLE = /[👦👧👨👩🧑👴👵👶👰🤵👷👥👯👪]/u;
function pictures(on) {
  const list = pool((w) => w.p && ready(w)), all = [...bank.values()].filter((w) => w.p && !small(w));
  if (list.length < 4) return void on.empty('עוד אין מספיק מילים עם תמונה.');
  studio.want(list.slice(0, ROUNDS).map((w) => itemClips(w)[0]));
  return quiz(on, list.map((w, i) => () => {
    // every second one the other way round: he sees the picture and picks the Arabic word
    if (i % 2) {
      return {
        word: w, say: true, text: true, quick: true, last: w, ask: `<div class="pic" aria-hidden="true">${w.p}</div><h2>${esc(w.he)}</h2>${hint(w) ? `<p class="soft">${esc(hint(w))}</p>` : ''}`,
        options: shuffle([w, ...others(w, 3)]).map((o) => ({ html: arIn(o.ar), right: o === w })), after: `<div class="pic" aria-hidden="true">${w.p}</div>${ar(w.ar)}<p>${esc(w.he)}</p>`,
      };
    }
    // two people side by side would be a guess
    const seen = new Set([w.p]), opts = [w];
    for (const o of shuffle(all)) if (opts.length < 4 && !seen.has(o.p) && !(PEOPLE.test(o.p) && opts.some((x) => PEOPLE.test(x.p)))) { seen.add(o.p); opts.push(o); }
    return { word: w, sound: w, quick: true, ask: star, options: shuffle(opts).map((o) => ({ html: `<span aria-label="${esc(o.he)}">${o.p}</span>`, right: o === w })), after: `${ar(w.ar)}<p>${esc(w.he)}</p>` };
  }), { pics: true });
}

const marked = (x, id) => `<div class="ar" lang="ar" dir="rtl">${esc(x.ar).replace(WORD, (m) => (idOf(m) === id ? `<mark>${m}</mark>` : m))}</div><p>${esc(x.he)}</p>`;
// The word of a sentence that needs practice most
const target = (x) => wordsIn(x).map((i) => bank.get(i)).filter((w) => !small(w)).map((w) => [(progress.want[w.id] ? 0 : progress.words[w.id]?.s ?? 8) + Math.random() * 12, w]).sort(([a], [b]) => a - b)[0]?.[1];

function catchWord(on) {
  const list = sentences((x) => target(x));
  if (list.length < 5) return void on.empty('המשחק הזה נבנה מהמשפטים שכבר למדת. הוא ייפתח אחרי השיעור הראשון.');
  return quiz(on, list.map((x) => () => {
    const w = target(x);
    return { word: w, sound: x, last: x, ask: `${star}<h2>איזו מילה הייתה במשפט?</h2>`, options: shuffle([w, ...others(w, 3, new Set(wordsIn(x)))]).map((o) => ({ html: esc(o.he), right: o === w })), after: marked(x, w.id) };
  }));
}

function gap(on) {
  const list = sentences((x) => target(x) && [...x.ar.matchAll(WORD)].length > 2);
  if (list.length < 5) return void on.empty('המשחק הזה נבנה מהמשפטים שכבר למדת. הוא ייפתח אחרי השיעור הראשון.');
  const all = [...byId.values()].filter((x) => x.kind === 's' || x.kind === 'l').flatMap((x) => [...x.ar.matchAll(WORD)].map((m) => bare(m[0])));
  return quiz(on, list.map((x) => () => {
    const w = target(x), m = [...x.ar.matchAll(WORD)].find((k) => idOf(k[0]) === w.id), said = bare(m[0]), opts = new Set([said]), ids = new Set(wordsIn(x));
    for (const t of shuffle(all)) { const o = bank.get(idOf(t)); if (opts.size < 4 && o && !small(o) && !!o.v === !!w.v && !ids.has(o.id)) { opts.add(t); ids.add(o.id); } }
    const text = `${esc(bare(x.ar.slice(0, m.index)))}<span class="hole"></span>${esc(bare(x.ar.slice(m.index + m[0].length)))}`;
    return { word: w, last: x, ask: `<div class="ar" lang="ar" dir="rtl">${text}</div><p>${esc(x.he)}</p>`, options: shuffle([...opts]).map((t) => ({ html: arIn(t), right: t === said })), after: '' };
  }));
}

// ---------- building a sentence ----------
function build(on) {
  const words = (x) => [...x.ar.matchAll(WORD)].map((m) => bare(m[0])), list = sentences((x) => words(x).length > 2 && words(x).length < 9).slice(0, 8);
  if (list.length < 4) return void on.empty('המשחק הזה נבנה מהמשפטים שכבר למדת. הוא ייפתח אחרי השיעור הראשון.');
  const all = shuffle([...byId.values()].filter((x) => x.kind === 's').flatMap(words));
  // every second sentence is asked in Hebrew, and heard only when it is done
  let i = -1, first = 0, x, want, tiles, put, tries, done, say, order;
  const sound = (x, rate) => { if (!say || done) on.say(x, rate); };
  const draw = () => {
    const chip = (k, act) => `<button data-${act}="${k}" class="${done ? 'y' : ''}">${arIn(tiles[k])}</button>`;
    on.box.innerHTML = `<div class="ask">${say && !done ? '<p class="soft">איך אומרים את זה?</p>' : ''}<h2>${done || say ? esc(x.he) : 'מה שמעת?'}</h2></div>
      ${order && !done ? '<p class="soft" style="text-align:center">כל המילים נכונות. במשפט המקורי הסדר אחר.</p>' : ''}
      <div class="built" lang="ar" dir="rtl">${put.map((k) => chip(k, 'off')).join('') || '<span class="soft" lang="he">הקש על המילים לפי הסדר</span>'}</div>
      ${say && !done ? '' : `<div class="two"><button class="btn small" data-act="say" style="width:100%">${icon('again')} שוב</button><button class="btn small" data-act="slow" style="width:100%">${icon('slow')} לאט</button></div>`}
      ${done ? '<button class="btn main" data-act="next">הלאה</button>' : `<div class="chips" lang="ar" dir="rtl">${tiles.map((_, k) => (put.includes(k) ? '' : chip(k, 'on'))).join('')}</div>${tries || order ? '<button class="btn quiet" data-act="see">להראות את הסדר</button>' : ''}`}`;
  };
  const show = () => {
    if (++i >= list.length) return on.end(`${first} מתוך ${list.length} בניסיון ראשון.`);
    x = list[i];
    want = words(x);
    // two words that were not said, unless it is long enough already
    tiles = shuffle([...want, ...all.filter((t) => !want.includes(t)).slice(i * 2, i * 2 + (want.length < 7 ? 2 : 0))]);
    put = [];
    tries = 0;
    done = false;
    say = i % 2 === 1;
    order = false;
    on.at(i, list.length);
    draw();
    on.hush();
    sound(x);
  };
  const solve = () => { const left = tiles.map((_, k) => k); put = want.map((t) => left.splice(left.findIndex((k) => tiles[k] === t), 1)[0]); done = true; };
  const check = () => {
    if (put.length < want.length) return;
    if (put.every((k, n) => tiles[k] === want[n])) {
      if (!tries) first++;
      done = true;
      player.cue('good').then(() => { if (say && done) sound(x); }).catch(() => {});
      return;
    }
    // from Hebrew another order may be just as good, so with the right words it is not a mistake
    order = say && put.map((k) => tiles[k]).sort().join() === [...want].sort().join();
    if (!order) tries++;
    // what is right up to the first mistake stays
    if (tries === 1 && !order) for (const t of want.filter((w, n) => tiles[put[n]] !== w)) { const w = bank.get(idOf(t)); if (w && !small(w) && !put.some((k) => tiles[k] === t)) on.miss(w, say); }
    put = put.slice(0, put.findIndex((k, n) => tiles[k] !== want[n]));
    player.cue('miss').then(() => { if (!done) sound(x, settings.slow); }).catch(() => {});
  };
  on.app.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act, add = e.target.closest('[data-on]'), off = e.target.closest('[data-off]');
    if (a === 'say') sound(x);
    if (a === 'slow') sound(x, settings.slow);
    if (a === 'next') return show();
    if (done) return;
    if (a === 'see') { solve(); sound(x); draw(); }
    if (add && put.length < want.length) { put.push(+add.dataset.on); on.hush(); check(); draw(); }
    if (off) { put = put.filter((k) => k !== +off.dataset.off); draw(); }
  };
  show();
}

// ---------- pairs ----------
function pairs(on) {
  const SIZE = 5, BOARDS = 3, list = pool((w) => ready(w), SIZE * BOARDS);
  // no two words with the same meaning on one board
  const seen = new Set(), pick = list.filter((w) => !seen.has(w.he) && seen.add(w.he)).slice(0, SIZE * BOARDS);
  if (pick.length < SIZE) return void on.empty('עוד אין מספיק מילים.');
  studio.want(pick.map((w) => itemClips(w)[0]));
  const boards = Math.floor(pick.length / SIZE);
  let b = -1, words, sides, hot, gone, bad = 0;
  const draw = () => {
    const ear = settings.pairs === 'ear';
    const tile = (w, side) => {
      const is = gone.has(w.id) ? 'y' : hot[side] === w.id ? 'on' : '';
      return `<button data-side="${side}" data-id="${esc(w.id)}" class="${is}" ${gone.has(w.id) ? 'disabled' : ''}>${side === 'he' ? esc(w.he) : ear && !gone.has(w.id) ? icon('ear') : arIn(w.ar)}</button>`;
    };
    on.box.innerHTML = `<div class="seg" role="group" aria-label="איך"><button data-m="ear" aria-pressed="${ear}">רק בשמיעה</button><button data-m="text" aria-pressed="${!ear}">עם הכתב</button></div>
      <div class="pairs">${sides.ar.map((w, k) => tile(w, 'ar') + tile(sides.he[k], 'he')).join('')}</div>`;
  };
  const show = () => {
    if (++b >= boards) return on.end(bad ? `${count(bad, 'טעות אחת', 'טעויות')} ב-${boards} לוחות.` : 'בלי אף טעות.');
    words = pick.slice(b * SIZE, (b + 1) * SIZE);
    sides = { ar: shuffle(words), he: shuffle(words) };
    hot = {};
    gone = new Set();
    on.at(b, boards);
    draw();
  };
  let t = 0;
  on.app.onclick = async (e) => {
    const m = e.target.closest('[data-m]'), k = e.target.closest('[data-side]');
    if (m) { await saveSettings({ pairs: m.dataset.m }); return draw(); }
    if (!k || k.disabled) return;
    const { side, id } = k.dataset;
    hot[side] = id;
    if (side === 'ar') on.say(bank.get(id));
    if (hot.ar && hot.he) {
      if (hot.ar === hot.he) {
        gone.add(id);
        if (side === 'he') player.cue('good').catch(() => {});
        hot = {};
        if (gone.size === words.length) { draw(); clearTimeout(t); t = setTimeout(show, 1100); return; }
      } else {
        bad++;
        on.miss(bank.get(hot.ar));
        player.cue('miss').catch(() => {});
        // the sound stays chosen, only the wrong meaning is let go
        const wrong = hot.he;
        delete hot.he;
        draw();
        on.box.querySelector(`[data-side=he][data-id="${CSS.escape(wrong)}"]`)?.classList.add('n');
        return;
      }
    }
    draw();
  };
  show();
  return () => clearTimeout(t);
}

// ---------- one minute ----------
function minute(on) {
  const list = pool((w) => ready(w), 30);
  if (list.length < 8) return void on.empty('עוד אין מספיק מילים.');
  const best = progress.best.minute ?? 0;
  studio.want(list.slice(0, 40).map((w) => itemClips(w)[0]));
  let i = -1, right = 0, wrong = 0, end = 0, w, shown, busy = false, clock = 0, t = 0;
  on.box.innerHTML = `<div class="ask">${star}<h2>שומעים מילה ורואים פירוש. נכון או לא?</h2><p class="soft">${best ? `השיא שלך: ${best}.` : 'דקה אחת, כמה שיותר מילים.'}</p></div><button class="btn main" data-act="go">להתחיל</button>`;
  const over = async () => {
    clearInterval(clock);
    clearTimeout(t);
    if (right > best) { progress.best.minute = right; await saveProgress(); }
    on.end(`${count(right, 'תשובה נכונה אחת', 'תשובות נכונות')}${wrong ? `, ${count(wrong, 'טעות אחת', 'טעויות')}` : ' בלי טעויות'}.${right > best && best ? ' שיא חדש!' : best ? ` השיא: ${Math.max(best, right)}.` : ''}`);
  };
  const next = () => {
    busy = false;
    w = list[++i % list.length];
    shown = Math.random() < 0.5 ? w : others(w, 3)[Math.floor(Math.random() * 3)];
    $('#mean').textContent = shown.he;
    $('#mean').className = 'mean';
    on.say(w);
  };
  on.app.onclick = (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'go') {
      on.box.innerHTML = `<div class="ask"><p id="mean" class="mean"></p></div><button class="btn small" data-act="say" style="width:100%">${icon('again')} שוב</button><div class="opts"><button data-act="y" class="y">נכון</button><button data-act="n" class="n">לא נכון</button></div>`;
      end = Date.now() + 60000;
      clock = setInterval(() => { const left = end - Date.now(); $('.meter i', on.app).style.width = `${Math.max(0, left / 600)}%`; $('#pos').textContent = Math.max(0, Math.ceil(left / 1000)); if (left <= 0) over(); }, 200);
      return next();
    }
    if (a === 'say') return void on.say(w);
    if ((a !== 'y' && a !== 'n') || busy) return;
    busy = true;
    const ok = (a === 'y') === (shown === w);
    if (ok) { right++; return next(); }
    wrong++;
    on.miss(w);
    $('#mean').textContent = w.he;
    $('#mean').className = 'mean red';
    player.cue('miss').catch(() => {});
    t = setTimeout(next, 1100);
  };
  return () => { clearInterval(clock); clearTimeout(t); };
}
