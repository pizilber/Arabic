// One lesson at his own pace. He hears a piece and thinks. "אוקיי": he hears the answer. "צדקתי", "בערך" or "טעיתי": the next piece.
// "שוב" and "עצור" work all the time, and after "עצור" only "המשך" does. Every word is also a button.
import { settings, saveSettings, progress, saveProgress, note } from './store.js';
import { phrases, arKey, heKey } from './content.js';
import { player, sleep } from './player.js';
import { mic } from './mic.js';
import { Commands } from './commands.js';
import { WORDS, enrolled } from './ear.js';
import { studio } from './studio.js';
import { explain, hear } from './brain.js';
import { record, openDay, today, currentWeek, within, climb } from './srs.js';
import { grade, example, listened, ways } from './bank.js';

// The same word can come in both directions, and each is marked on its own
const nameOf = (item) => (item.kind === 'o' ? `o:${item.id}` : item.id), bookOf = (item) => (item.kind === 'o' ? progress.say : progress.words);
const MARK = { right: 2, almost: 1, wrong: 0 }, CUE = { right: 'good', almost: 'part', wrong: 'miss' };
// What he may say after the app, or think aloud: the piece and its answer. An answer such as "again" stays a command
const aloud = (item) => (item.kind === 'p' ? [] : [arKey(item), ...[item.kind === 'o' ? item.ask : item.he].filter((t) => !WORDS.some((w) => t.includes(w.he))).map(heKey)]);
const same = (score, c) => (c === 'right' ? score >= 1.5 : score === MARK[c]);
const GONE = 15 * 60000; // nobody has said or pressed anything for so long
const TWICE = 350; // milliseconds between two touches that were meant as one

export async function sayParts(parts, signal) {
  const ar = parts.filter((p) => p.lang === 'ar').map((p) => ({ key: arKey({ ar: p.text }), lang: 'ar', text: p.text, size: 'long' }));
  if (ar.length) studio.want(ar, { front: true, quick: true });
  for (const p of parts) {
    if (p.lang === 'he') { await player.he(p.text, { signal, live: true }); continue; }
    const key = arKey({ ar: p.text });
    if (!studio.have.has(key)) await player.until(() => studio.have.has(key) || studio.stuck(key), 15000, signal);
    await player.clip(key, { signal });
    await sleep(250, signal);
  }
}

// Returns null when a spoken question could not be made out
export async function ask({ text, wav, item, signal, onHeard }) {
  if (wav) { const all = await hear(wav, signal); onHeard?.(all); text = all.join(' / '); }
  if (!text) return null;
  const r = await explain({ text, item, signal });
  const parts = (r.parts ?? []).filter((p) => p?.text && (p.lang === 'he' || p.lang === 'ar'));
  const entry = { at: Date.now(), q: r.heard || text || '', parts, id: item?.id };
  progress.asks = [entry, ...progress.asks].slice(0, 60);
  await saveProgress();
  return entry;
}

export class Session extends EventTarget {
  // stage: 'ask', he has heard the piece, 'tell', the answer too, or 'end', he has marked it. voice: his words are listened to
  view = { phase: 'start', stage: null, item: null, type: null, shown: false, score: null, reply: null, at: 0, total: 0, voice: false, paused: false, trouble: null };
  scores = new Map();
  before = new Map(); // progress as it was, so a wrong mark can be taken back
  last = null; // the item that was marked before the current one
  alive = true;
  cmd = null;
  turned = 0; // when the buttons last changed their meaning
  deaf = null; // why his words are not heard in this lesson. Other trouble is over with the next try

  constructor(plan) {
    super();
    this.plan = plan;
    this.mine = settings.mode === 'voice'; // at his pace. Otherwise the lesson runs on by itself, with a moment to think
    this.view.total = plan.steps.reduce((n, s) => n + s.items.length, 0);
    this.began = Date.now();
    this.title = (plan.day?.week ?? currentWeek()).he;
  }

  set(p) { Object.assign(this.view, p); this.dispatchEvent(new Event('view')); }

  // ---------- what he says and presses ----------
  // The words that mean something at this moment
  get live() {
    const v = this.view;
    if (!this.alive || v.phase === 'listen' || v.phase === 'think') return [];
    if (v.paused) return ['go'];
    if (v.stage === 'end') return ['stop'];
    if (!v.stage) return ['okay', 'stop'];
    // a mark while the next piece is being asked is about the one before it
    return v.stage === 'tell' ? ['right', 'almost', 'wrong', 'again', 'stop', 'ask'] : ['okay', 'again', 'stop', 'ask', ...(this.last ? Object.keys(MARK) : [])];
  }

  // A button, the earphone, the lock screen, or a word of his
  do(cmd) {
    if (!this.alive) return;
    const v = this.view;
    if (cmd === 'toggle') cmd = v.paused ? 'go' : 'stop';
    if (cmd === 'quit') { this.alive = false; this.ctl?.abort(); this.wake?.(); return; }
    if (v.paused) {
      if (cmd !== 'go') return;
      this.set({ paused: false });
      player.playing(true);
      player.startBed();
      player.cue('go').catch(() => {});
      this.wake?.();
      return;
    }
    if (cmd === 'stop') {
      this.set({ paused: true });
      player.playing(false);
      if (!v.voice) player.stopBed(); // it keeps the microphone awake
      this.ctl?.abort();
      player.cue('stop').catch(() => {});
      return;
    }
    // said once more, because the answer took a moment
    if (cmd === 'go' || (cmd === 'okay' && v.stage === 'tell') || (v.stage === 'end' && cmd !== 'back')) return;
    // a finger that has touched the screen twice. By now there is another button under it
    if ((cmd === 'okay' || cmd in MARK) && Date.now() - this.turned < TWICE) return;
    if (this.mine && cmd in MARK && v.stage !== 'tell' && (!v.stage || !this.last || same(this.last.score, cmd))) return;
    this.cmd = cmd;
    this.ctl?.abort();
  }

  async lock() {
    if (!settings.awake || !navigator.wakeLock || document.hidden) return;
    try { this.wl = await navigator.wakeLock.request('screen'); } catch { /* battery saver */ }
  }

  // His words, if he has recorded them and there is a microphone. Otherwise the buttons do it all
  async listen() {
    if (!this.mine || !enrolled()) return;
    this.ears = new Commands({
      live: () => this.live,
      heard: (id) => { this.dispatchEvent(new CustomEvent('word', { detail: id })); this.do(id); },
      near: () => { this.dispatchEvent(new CustomEvent('word', { detail: '' })); if (!player.audible) player.cue('what').catch(() => {}); },
      each: (l, s) => this.dispatchEvent(new CustomEvent('level', { detail: { l, s } })),
      lost: () => { this.set({ voice: false, trouble: (this.deaf = 'mic') }); this.cmd = 'lost'; this.ctl?.abort(); },
    });
    try { await this.ears.start(); if (this.alive) this.set({ voice: true }); else this.ears.stop(); } catch (e) {
      note('mic.fail', `${e.name} ${e.message}`);
      this.ears.stop();
      this.set({ trouble: (this.deaf = e.name === 'NotAllowedError' ? 'mic-denied' : 'mic') });
    }
  }

  async start() {
    this.onVis = () => { note('screen', document.hidden ? 'hidden' : 'visible'); if (!document.hidden && !this.view.paused) this.lock(); };
    document.addEventListener('visibilitychange', this.onVis);
    player.startBed();
    player.playing(true);
    player.controls({
      title: this.title, sub: 'ערבית',
      on: { play: () => this.do('go'), pause: () => this.do('stop'), stop: () => this.do('stop'), nexttrack: () => this.do('next'), previoustrack: () => this.do('again') },
    });
    this.lock();
    player.interrupted = (why) => { note('interrupted', why); this.do('stop'); };
    await this.listen();
    try {
      const story = this.plan.steps.find((s) => s.type === 'story'), main = this.plan.steps.filter((s) => s !== story);
      let said = false;
      if (this.view.voice && !settings.knowsWords && main.length) { await this.announce(phrases.how); if (this.alive) saveSettings({ knowsWords: true }); }
      for (const s of main) {
        if (s.day) await openDay(s.day);
        await this.announce(s.type === 'drill' ? s.day.intro : s.type === 'new' ? (said || main.length > 1 ? phrases.new : '') : s.type === 'words' ? (s.items.some((x) => x.kind === 'o') ? phrases.both : phrases.words) : phrases[s.type]);
        said = true;
        if (s.type === 'drill') await this.bare(s.items);
        await this.run(s.items, s.type);
      }
      await this.again([...this.scores.keys()], 8);
      if (this.alive && story) {
        await this.announce(phrases.story);
        await this.run(story.items, 'story');
      }
      if (this.alive) {
        this.finished = true;
        this.longer = climb();
        if (this.longer) await this.announce(phrases.longer);
        await this.announce(phrases.done);
      }
    } finally {
      await this.end();
    }
  }

  // Another round for what was not clear
  async again(items, most) {
    const l = items.filter((it) => it.kind !== 'p' && (this.scores.get(it) ?? 2) < 1.5).slice(0, most);
    if (!this.alive || !l.length) return;
    this.set({ total: this.view.total + l.length });
    await this.announce(phrases.retry);
    await this.run(l, 'retry');
  }

  async run(items, type) {
    for (let i = 0; i < items.length && this.alive; i++) {
      // a mark he has corrected in the meantime needs no second round
      if (type === 'retry' && this.scores.get(items[i]) >= 1.5) { this.set({ total: this.view.total - 1 }); continue; }
      const back = await this.one(items[i], type);
      // the one before was marked wrong after all, when this round had already begun
      const { item: late, type: as } = this.fixed ?? {};
      if (late && type === 'retry' && as !== 'retry' && late.kind !== 'p' && this.scores.get(late) < 1.5 && !items.includes(late, i)) { items.push(late); this.set({ total: this.view.total + 1 }); }
      this.fixed = null;
      if (back) {
        const prev = items[i - 1], steps = prev ? 2 : 1;
        if (prev && type !== 'retry' && this.before.has(nameOf(prev))) await this.undo(prev, type);
        this.last = null;
        this.view.at -= steps;
        i -= steps;
      }
    }
  }

  // Takes back a mark, so that the item can be marked again
  async undo(item, type) {
    if (item.kind === 'p') delete progress.parts[item.id];
    else if (item.kind === 'v' || item.kind === 'o') {
      const was = this.before.get(nameOf(item));
      if (was) bookOf(item)[item.id] = structuredClone(was); else delete bookOf(item)[item.id];
    } else if (type === 'retry') progress.items[item.id]?.h.pop();
    else {
      const was = this.before.get(item.id);
      if (was) progress.items[item.id] = structuredClone(was); else delete progress.items[item.id];
    }
    if (type !== 'retry') this.scores.delete(item);
    this.last = null;
    await saveProgress();
  }

  async end() {
    this.alive = false;
    player.interrupted = null;
    document.removeEventListener('visibilitychange', this.onVis);
    this.wl?.release().catch(() => {});
    this.ears?.stop();
    mic.stop();
    player.stopBed();
    player.playing(false);
    player.controls({ title: this.title, sub: 'ערבית' });
    const s = [...this.scores].filter(([, v]) => v !== null);
    if (this.scores.size) {
      this.longer ??= climb(); // he stopped in the middle, and what he has understood counts all the same
      progress.log.push({ d: today(), at: this.began, min: Math.max(1, Math.round((Date.now() - this.began) / 60000)), n: this.scores.size, ok: s.filter(([, v]) => v >= 1.5).length, of: s.length });
      progress.log = progress.log.slice(-400);
      await saveProgress();
    }
    this.set({ phase: 'done', paused: false });
  }

  // Runs fn until it ends or a command interrupts it. Returns the command, 'resumed' after a pause, or null
  async step(fn) {
    if (!this.view.paused && !this.cmd && this.alive) {
      this.ctl = new AbortController();
      try { await fn(this.ctl.signal); return null; } catch (e) { if (!this.ctl.signal.aborted) throw e; }
    }
    const held = this.view.paused;
    if (held && this.alive) {
      const gone = setTimeout(() => this.do('quit'), GONE);
      await new Promise((ok) => { this.wake = ok; });
      clearTimeout(gone);
    }
    this.wake = null;
    const c = this.alive ? this.cmd ?? (held ? 'resumed' : 'next') : 'quit';
    this.cmd = null;
    return c;
  }

  // Something that is said in between. When he answers it with a command, that is for the piece that follows
  async aside(fn) { const c = await this.step(fn); if (c && c !== 'resumed') this.cmd = c; }
  nomic() { return this.aside((sig) => player.he(phrases.nomic, { signal: sig })); }

  // Until he says or presses something
  async idle(signal) { await sleep(GONE, signal); this.do('quit'); signal.throwIfAborted(); }

  async announce(text) {
    if (!text || !this.alive) return;
    this.set({ phase: 'intro', stage: null, item: null, intro: text, shown: false, score: null, reply: null });
    let c;
    do {
      c = await this.step(async (sig) => { await player.he(text, { signal: sig }); await sleep(200, sig); });
      if (c === 'lost') await this.nomic();
    } while (['resumed', 'again', 'slow', 'lost'].includes(c));
  }

  // Seven forms of one word: first the word itself
  async bare(items) {
    const b = items[0].base;
    if (!this.alive || !b || !studio.have.has(arKey(b)) || items.some((x) => x.base?.ar !== b.ar)) return;
    await this.step(async (sig) => { await this.say(b, sig); await sleep(300, sig); });
  }

  // ---------- what he hears ----------
  say(x, signal, rate = 1) { return player.clip(arKey(x), { rate: rate * settings.rate, signal }); }

  async passage(item, rate, signal) {
    for (const [i, x] of item.s.entries()) {
      this.set({ line: i });
      await this.say(x, signal, rate);
      await sleep(260, signal);
    }
    this.set({ line: -1 });
  }

  // The piece itself: Arabic, or Hebrew when he is to say it in Arabic
  async piece(item, rate, sig) {
    if (item.kind === 'o') return player.he(item.ask, { signal: sig });
    if (item.kind !== 'p') return this.say(item, sig, rate);
    await this.passage(item, rate, sig);
    this.set({ phase: 'ask' });
    return player.he(item.q, { signal: sig });
  }

  // The answer, and nothing else
  async answer(item, sig) {
    if (item.kind !== 'o') return player.he(item.kind === 'p' ? item.a : item.he, { signal: sig });
    await this.say(item, sig);
    // he may have said one of the other words for it
    for (const w of ways(item.w).filter((x) => x !== item.w && studio.have.has(arKey(x))).slice(0, 2)) { await player.he(phrases.or, { signal: sig }); await this.say(w, sig); }
  }

  // "Again" after the answer: once more both, and from the second time on slowly and in detail
  async more(item, times, sig) {
    if (times > 1) return this.detail(item, sig);
    if (item.kind === 'p') { await this.passage(item, 1, sig); return this.answer(item, sig); }
    if (item.kind === 'o') return this.answer(item, sig);
    await this.say(item, sig);
    await sleep(200, sig);
    return this.answer(item, sig);
  }

  // Slowly, and with everything that belongs to it: the parts of a sentence, or a sentence with the word
  async detail(item, sig) {
    if (item.kind === 'p') {
      await player.he(phrases.line, { signal: sig });
      for (const [i, x] of item.s.entries()) {
        this.set({ line: i });
        await this.say(x, sig);
        await player.he(x.he, { signal: sig });
        await this.say(x, sig);
        await sleep(300, sig);
      }
      this.set({ line: -1 });
      return;
    }
    // at his pace he has just heard the meaning, so the Arabic comes first
    const slowly = async () => { await this.say(item, sig, settings.slow); await sleep(250, sig); };
    if (this.mine || item.kind === 'o') await slowly();
    if (item.kind === 'o') return;
    await player.he(item.he, { signal: sig });
    if (item.kind === 'v') {
      const x = example(item);
      if (x && within(x) && studio.have.has(arKey(x))) { await this.say(x, sig); await sleep(200, sig); await player.he(x.he, { signal: sig }); }
    }
    for (const f of item.f ?? []) {
      await sleep(150, sig);
      await this.say(f, sig);
      await player.he(f.he, { signal: sig });
    }
    // the bare word before the form, so that the ending stands out
    if (item.base && studio.have.has(arKey(item.base))) { await sleep(150, sig); await this.say(item.base, sig); }
    await sleep(200, sig);
    if (!this.mine) await slowly();
    await this.say(item, sig);
  }

  // When the lesson runs on by itself: the meaning, and the Arabic again. What is new comes with everything that belongs to it
  async tell(item, type, sig) {
    if (item.kind === 'p' || item.kind === 'o') { await this.answer(item, sig); return this.detail(item, sig); }
    if (type === 'new' || type === 'grow' || (item.kind === 'v' && !progress.words[item.id])) return this.detail(item, sig);
    await player.he(item.he, { signal: sig });
    await this.say(item, sig, settings.slow);
    await sleep(250, sig);
    return this.say(item, sig);
  }

  // ---------- one piece ----------
  // Returns true when he wants the one before. This one is then not marked
  async one(item, type) {
    this.turned = Date.now();
    this.set({ item, type, stage: 'ask', shown: false, score: null, reply: null, trouble: this.deaf, line: -1, at: Math.min(this.view.at + 1, this.view.total) });
    if (!(item.kind === 'p' ? item.s : [item]).every((x) => studio.have.has(arKey(x)))) { note('session.skip', item.id); return false; }
    this.ears?.against(aloud(item));
    const slow = settings.slow;
    let stage = 'ask', rate = 1, plays = 0, times = 0, score = null, back = false, got = null;

    while (stage !== 'end') {
      let next = 'end';
      const c = await this.step(async (sig) => {
        if (stage === 'ask') {
          plays++;
          this.set({ phase: 'play', stage, rate, reply: null });
          await this.piece(item, rate, sig);
          this.set({ phase: 'wait' });
          if (this.mine) await this.idle(sig);
          await sleep(item.kind === 'p' ? 6000 : item.kind === 'w' || item.kind === 'v' ? 2200 : item.kind === 'o' ? 3200 : 3600, sig);
          next = 'tell';
        } else if (stage === 'tell') {
          if (this.view.stage !== stage) this.turned = Date.now();
          this.set({ phase: 'tell', stage, shown: true, reply: null });
          if (!this.mine) { await (times ? this.detail(item, sig) : this.tell(item, type, sig)); await sleep(450, sig); return; }
          await (times ? this.more(item, times, sig) : this.answer(item, sig));
          this.set({ phase: 'mark' });
          await this.idle(sig);
        } else if (stage === 'question') {
          this.set({ phase: 'listen', trouble: this.deaf });
          await mic.start(); // the words may have been switched off
          player.cue('listen', sig).catch(() => {});
          const a = await mic.listen({ signal: sig, onState: (l, s) => this.dispatchEvent(new CustomEvent('level', { detail: { l, s } })) });
          if (!this.view.voice) mic.stop();
          got = a.spoke ? a.wav : null;
          next = got ? 'reply' : this.view.stage;
        } else if (stage === 'reply') {
          this.set({ phase: 'think', heard: [] });
          try {
            const reply = await ask({ wav: got, item, signal: sig, onHeard: (all) => this.set({ heard: all }) });
            if (!reply) await player.he(phrases.unheard, { signal: sig });
            else { this.set({ phase: 'tell', reply }); await sayParts(reply.parts, sig); }
          } catch (e) {
            if (sig.aborted) throw e;
            this.set({ trouble: e.kind ?? 'net' });
            await player.he(phrases.noreply, { signal: sig });
          }
          next = this.view.stage;
        }
      }).catch((e) => {
        // no microphone for a question
        if (stage !== 'question') throw e;
        note('mic.fail', `${e.name} ${e.message}`);
        this.set({ trouble: e.name === 'NotAllowedError' ? 'mic-denied' : 'mic' });
        next = this.view.stage;
        return null;
      });

      const at = this.view.stage; // where he is, also while he asks something
      if (c === 'resumed') { next = stage === 'reply' ? stage : at; if (at === 'ask') plays--; } else if (c === 'okay' || c === 'next') next = at === 'ask' ? 'tell' : 'end';
      else if (c === 'again' || c === 'slow') {
        next = at;
        if (at === 'ask') rate = c === 'slow' || (plays > 1 && rate === 1) ? slow : 1; else times = c === 'slow' ? 2 : times + 1;
      } else if (c === 'ask') next = 'question';
      else if (c === 'back') back = true;
      else if (c === 'lost') { await this.nomic(); next = at; if (at === 'ask' && !this.cmd) plays--; }
      else if (c in MARK && (at === 'tell' || !this.mine)) {
        // after he has asked for the piece again it is not quite the same
        score = c === 'right' && plays > 1 ? 1.5 : MARK[c];
        this.set({ score });
        player.cue(CUE[c]).catch(() => {});
        if (at === 'ask' && (c !== 'right' || item.kind === 'o')) next = 'tell'; // without waiting: he has marked it before the answer came
      } else if (c in MARK) { await this.fix(c); next = 'ask'; rate = 1; if (!this.cmd) plays--; }
      if (!this.alive) next = 'end';
      stage = next;
    }
    if (back && this.alive) return true;
    this.set({ stage: 'end' }); // whatever he says from here on is about the next one
    if (score !== null) await sleep(220); // the end of the sound
    await this.score(item, type, score);
    return false;
  }

  // He takes back the mark of the piece before, and then this one starts over
  async fix(c) {
    const { item, type } = this.last;
    await this.undo(item, type);
    await this.score(item, type, MARK[c]);
    this.fixed = { item, type };
    await this.aside(async (sig) => { await player.cue(CUE[c], sig); await player.he(phrases.fixed, { signal: sig }); });
  }

  async score(item, type, score) {
    this.last = { item, type, score };
    if (type !== 'retry') this.scores.set(item, score);
    if (item.kind === 'p') { if (this.alive || score !== null) progress.parts[item.id] = { at: Date.now(), score }; } else if (item.kind === 'v' || item.kind === 'o') {
      if (score !== null) {
        this.before.set(nameOf(item), structuredClone(bookOf(item)[item.id]));
        grade(item.id, score === 2 ? 3 : score > 0 ? 2 : 1, today(), item.kind === 'o');
      } else if (this.alive) listened(item.id, item.kind === 'o');
    } else if (type === 'retry') {
      if (score !== null) { const it = progress.items[item.id]; if (it) it.h = [...it.h, score].slice(-12); }
    } else if (this.alive || score !== null) {
      this.before.set(item.id, structuredClone(progress.items[item.id]));
      record(item.id, score);
    }
    await saveProgress();
  }
}
