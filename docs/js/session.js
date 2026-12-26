// One hands-free study session: hear, answer in Hebrew, get corrected, hear again.
import { settings, saveSettings, progress, saveProgress, note } from './store.js';
import { phrases, arKey } from './content.js';
import { player, sleep } from './player.js';
import { mic } from './mic.js';
import { studio } from './studio.js';
import { real } from './real.js';
import { judge, explain, hear } from './brain.js';
import { record, openDay, today, currentWeek } from './srs.js';
import { command, knew } from './intent.js';
import { grade, example, missedIn, listened, ways } from './bank.js';

// The same word can come in both directions, and each is marked on its own
const nameOf = (item) => (item.kind === 'o' ? `o:${item.id}` : item.id), bookOf = (item) => (item.kind === 'o' ? progress.say : progress.words);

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
  view = { phase: 'start', item: null, type: null, shown: false, result: null, reply: null, at: 0, total: 0, voice: true, paused: false, trouble: null };
  scores = new Map();
  before = new Map(); // progress as it was, so a wrong mark can be taken back
  last = null; // the item that was marked before the current one
  words = new Set(); // words he missed inside a sentence, which now come sooner as cards
  alive = true;
  deaf = 0; // items in a row without hearing him at all
  cmd = null;

  constructor(plan) {
    super();
    this.plan = plan;
    this.view.voice = settings.mode === 'voice';
    this.view.total = plan.steps.reduce((n, s) => n + s.items.length, 0);
    this.began = Date.now();
    this.title = (plan.day?.week ?? currentWeek()).he;
  }

  set(p) { Object.assign(this.view, p); this.dispatchEvent(new Event('view')); }

  // ---------- outside control: buttons, earphone, lock screen ----------
  do(cmd) {
    if (!this.alive) return;
    if (cmd === 'toggle') cmd = this.view.paused ? 'resume' : 'pause';
    if (cmd === 'pause') {
      if (this.view.paused) return;
      this.set({ paused: true });
      player.playing(false);
      player.stopBed();
      this.ctl?.abort();
      return;
    }
    if (this.view.paused) {
      this.set({ paused: false });
      player.playing(true);
      player.startBed();
      if (cmd !== 'resume') this.cmd = cmd;
      if (cmd === 'stop') this.alive = false;
      this.wake?.();
      return;
    }
    if (cmd === 'resume') return;
    this.cmd = cmd;
    if (cmd === 'stop') this.alive = false;
    this.ctl?.abort();
  }

  async lock() {
    if (!settings.awake || !navigator.wakeLock || document.hidden) return;
    try { this.wl = await navigator.wakeLock.request('screen'); } catch { /* battery saver */ }
  }

  async start() {
    this.onVis = () => { note('screen', document.hidden ? 'hidden' : 'visible'); if (!document.hidden && !this.view.paused) this.lock(); };
    document.addEventListener('visibilitychange', this.onVis);
    player.startBed();
    player.playing(true);
    player.controls({
      title: this.title, sub: 'ערבית',
      on: { play: () => this.do('resume'), pause: () => this.do('pause'), stop: () => this.do('pause'), nexttrack: () => this.do('next'), previoustrack: () => this.do('again') },
    });
    this.lock();
    player.interrupted = (why) => { note('interrupted', why); this.do('pause'); };
    if (this.view.voice) {
      try { await mic.start(); } catch (e) {
        note('mic.fail', `${e.name} ${e.message}`);
        this.set({ voice: false, trouble: e.name === 'NotAllowedError' ? 'mic-denied' : 'mic' });
      }
    }
    try {
      const one = (type) => this.plan.steps.find((s) => s.type === type), story = one('story'), talk = one('talk');
      const main = this.plan.steps.filter((s) => s !== story && s !== talk);
      let said = false;
      if (this.view.voice && !settings.knows && main.length) { await this.announce(phrases.how); if (this.alive) saveSettings({ knows: true }); }
      for (const s of main) {
        if (s.day) await openDay(s.day);
        await this.announce(s.type === 'drill' ? s.day.intro : s.type === 'new' ? (said || main.length > 1 ? phrases.new : '') : s.type === 'words' ? this.intro(s.items) : phrases.review);
        said = true;
        if (s.type === 'drill') await this.bare(s.items);
        await this.run(s.items, s.type);
      }
      await this.again([...this.scores.keys()], 8);
      if (this.alive && story) {
        await openDay(story.day);
        await this.announce(phrases.story);
        await this.run(story.items.slice(0, 1), 'story');
      }
      if (this.alive && talk) {
        // each sentence of the interview on its own, then the whole part as it was spoken
        const lines = talk.items.filter((x) => x !== talk.part);
        await this.announce(talk.part.intro);
        await this.run(lines, 'talk');
        await this.again(lines, 3);
        if (lines.length) await this.announce(phrases.whole);
        if (this.alive) await this.run([talk.part], 'talk');
      }
      if (this.alive) { this.finished = true; await this.announce(phrases.done); }
    } finally {
      await this.end();
    }
  }

  // The first time that he has to say words himself he hears how that goes
  intro(items) {
    if (!items.some((x) => x.kind === 'o')) return phrases.words;
    if (!this.view.voice || settings.knowsSay) return phrases.both;
    saveSettings({ knowsSay: true });
    return phrases.howsay;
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
      const out = await this.one(items[i], type);
      if (out === 'wrong') {
        // he takes back the last "right": that item is explained like any missed one, then this one starts over
        const { item, type: as } = this.last;
        await this.undo(item, as);
        this.view.at -= 2;
        if (await this.one(item, as, { score: 0, say: phrases.admitted, kind: 'dont_know' })) await this.score(item, as, 0);
        if (type === 'retry' && as !== 'retry' && !items.includes(item, i)) { items.push(item); this.set({ total: this.view.total + 1 }); }
        i--;
      } else if (out === 'back') {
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
    if (item.kind === 'v' || item.kind === 'o') {
      const was = this.before.get(nameOf(item));
      if (was) bookOf(item)[item.id] = structuredClone(was); else delete bookOf(item)[item.id];
      if (type !== 'retry') this.scores.delete(item);
    } else if (type === 'retry') progress.items[item.id]?.h.pop();
    else {
      const was = this.before.get(item.id);
      if (was) progress.items[item.id] = structuredClone(was); else delete progress.items[item.id];
      this.scores.delete(item);
    }
    this.last = null;
    await saveProgress();
  }

  async end() {
    this.alive = false;
    player.interrupted = null;
    document.removeEventListener('visibilitychange', this.onVis);
    this.wl?.release().catch(() => {});
    mic.stop();
    player.stopBed();
    player.playing(false);
    player.controls({ title: this.title, sub: 'ערבית' });
    const s = [...this.scores].filter(([, v]) => v !== null);
    if (this.scores.size) {
      progress.log.push({ d: today(), at: this.began, min: Math.max(1, Math.round((Date.now() - this.began) / 60000)), n: this.scores.size, ok: s.filter(([, v]) => v >= 1.5).length, of: s.length });
      progress.log = progress.log.slice(-400);
      await saveProgress();
    }
    this.set({ phase: 'done', paused: false });
  }

  // Runs fn until it ends or a command interrupts it. Returns the command, 'resumed' after a pause, or null.
  async step(fn) {
    if (!this.view.paused && !this.cmd && this.alive) {
      this.ctl = new AbortController();
      try { await fn(this.ctl.signal); return null; } catch (e) { if (!this.ctl.signal.aborted) throw e; }
    }
    const held = this.view.paused;
    if (held) await new Promise((ok) => { this.wake = ok; });
    this.wake = null;
    const c = this.alive ? this.cmd ?? (held ? 'resumed' : 'next') : 'stop';
    this.cmd = null;
    return c;
  }

  async announce(text) {
    if (!text || !this.alive) return;
    this.set({ phase: 'intro', item: null, intro: text, shown: false, result: null, reply: null });
    let c;
    do c = await this.step(async (sig) => { await player.he(text, { signal: sig }); await sleep(350, sig); });
    while (c === 'resumed' || c === 'again' || c === 'slow');
  }

  // Seven forms of one word: first the word itself, by a real speaker
  async bare(items) {
    const b = items[0].base;
    if (!this.alive || !b || !real.has(arKey(b)) || items.some((x) => x.base?.ar !== b.ar)) return;
    await this.step(async (sig) => { await player.clip(arKey(b), { rate: settings.rate, signal: sig }); await sleep(500, sig); });
  }

  async hear(item, rate, signal) {
    if (item.kind !== 'p') return player.clip(arKey(item), { rate: rate * settings.rate, signal });
    if (item.whole && studio.have.has(item.whole)) return player.clip(item.whole, { rate: rate * settings.rate, signal });
    for (const [i, x] of item.s.entries()) {
      this.set({ line: i });
      await player.clip(arKey(x), { rate: rate * settings.rate, signal });
      await sleep(260, signal);
    }
    this.set({ line: -1 });
    return true;
  }

  async tell(item, type, res, sig) {
    const good = res.score >= 1.5, scored = res.score !== null, fresh = type === 'new' || type === 'talk', slow = settings.slow;
    this.set({ phase: 'tell', shown: true, result: res });
    if (scored) await player.cue(good ? 'good' : res.score === 1 ? 'part' : 'miss', sig);
    if (item.kind === 'p') {
      if (!good && res.say) await player.he(res.say, { signal: sig, live: true });
      if (res.score !== 2) await player.he(item.a, { signal: sig });
      if (good) return;
      await player.he(phrases.line, { signal: sig });
      for (const [i, x] of item.s.entries()) {
        this.set({ line: i });
        await player.clip(arKey(x), { rate: settings.rate, signal: sig });
        await player.he(x.he, { signal: sig });
        await player.clip(arKey(x), { rate: settings.rate, signal: sig });
        await sleep(300, sig);
      }
      this.set({ line: -1 });
      return;
    }
    if (item.kind === 'o') return this.tellSay(item, res, sig);
    if (good && !fresh) return sleep(500, sig);
    if (item.kind === 'v') return this.tellWord(item, res, sig);
    if (!good) {
      if (res.say) await player.he(res.say, { signal: sig, live: true });
      await player.he(item.he, { signal: sig });
    }
    if (item.f && (fresh || scored)) {
      for (const f of item.f) {
        await sleep(200, sig);
        await player.clip(arKey(f), { rate: f.k ? 0.85 : 1, signal: sig }); // cut out of fluent speech: a little slower on its own
        await player.he(f.he, { signal: sig });
      }
      await sleep(250, sig);
    }
    // after a miss the bare word comes first, by a real speaker, so that the ending stands out
    if (!good && item.base && real.has(arKey(item.base))) {
      await player.clip(arKey(item.base), { rate: settings.rate, signal: sig });
      await sleep(250, sig);
    }
    if (!good && item.kind === 's') await player.clip(arKey(item), { rate: slow * settings.rate, signal: sig });
    await player.clip(arKey(item), { rate: settings.rate, signal: sig });
    await sleep(450, sig);
  }

  // The meaning, the word again slowly, and then the word inside a sentence
  async tellWord(item, res, sig) {
    const x = example(item), clip = async (key, rate = 1) => { await player.clip(key, { rate: rate * settings.rate, signal: sig }); await sleep(250, sig); };
    if (res.say) await player.he(res.say, { signal: sig, live: true });
    await player.he(item.he, { signal: sig });
    await clip(arKey(item), settings.slow);
    if (x && studio.have.has(arKey(x)) && (res.score !== null || !progress.words[item.id])) {
      await clip(arKey(x));
      await player.he(x.he, { signal: sig });
    }
    await clip(arKey(item));
  }

  // How it is said, the other words for it if there are any, and once more slowly
  async tellSay(item, res, sig) {
    const clip = async (w, rate = 1) => { await player.clip(arKey(w), { rate: rate * settings.rate, signal: sig }); await sleep(250, sig); };
    if (res.say) await player.he(res.say, { signal: sig, live: true });
    await clip(item);
    for (const w of ways(item.w).filter((x) => x !== item.w && studio.have.has(arKey(x))).slice(0, 2)) { await player.he(phrases.or, { signal: sig }); await clip(w); }
    await clip(item, settings.slow);
  }

  // Had he known it? He has just heard the right word after his own, so he can tell better than any recogniser.
  // Returns true, false, a command, 'ask' for something longer, or null when he said nothing
  async verdict(sig) {
    for (let i = 0; i < 2; i++) {
      this.set({ phase: 'mark' });
      player.cue('next', sig).catch(() => {});
      const a = await mic.listen({ signal: sig, wait: 3500, onState: (l, s) => this.dispatchEvent(new CustomEvent('level', { detail: { l, s } })) });
      if (!a.spoke) return null;
      const clear = (t) => { const c = command(t); return ['again', 'slow', 'next', 'back', 'stop', 'pause'].includes(c) ? c : knew(t); };
      const all = await hear(a.wav, sig, (t) => clear(t) !== null), out = all.map(clear).find((x) => x !== null);
      if (out !== undefined) return out;
      if (all.some((t) => t.split(/\s+/).length > 2)) { this.asked = all.join(' / '); return 'ask'; }
      if (!i) await player.he(phrases.yesno, { signal: sig });
    }
    return null;
  }

  // With res it starts from the explanation, as if that had been the outcome.
  // Returns 'back' or 'wrong' when the previous item is wanted first; this one is then not marked.
  async one(item, type, res = null) {
    const max = this.view.total, say = item.kind === 'o';
    this.set({ item, type, shown: false, result: null, reply: null, line: -1, at: Math.min(this.view.at + 1, max) });
    if (!(item.kind === 'p' ? item.s : [item]).every((x) => studio.have.has(arKey(x)))) { note('session.skip', item.id); return; }
    let stage = res ? 'tell' : 'hear', rate = 1, plays = 0, silent = 0, unheard = 0, then = 'hear', got = null, first = null, out = null, earlier = null;
    const slow = settings.slow;

    while (stage !== 'end') {
      let next = 'end';
      const c = await this.step(async (sig) => {
        if (stage === 'hear') {
          plays++;
          this.set({ phase: 'play', rate, shown: false, reply: null });
          if (say) await player.he(item.ask, { signal: sig }); else await this.hear(item, rate, sig);
          if (item.kind === 'p') { this.set({ phase: 'ask' }); await player.he(item.q, { signal: sig }); }
          next = !this.view.voice ? 'gap' : say ? 'try' : 'answer';
        } else if (stage === 'try') {
          // his own try, in Arabic. Only its end matters here
          this.set({ phase: 'listen' });
          player.cue('listen', sig).catch(() => {});
          try { await mic.listen({ signal: sig, end: 900, onState: (l, s) => this.dispatchEvent(new CustomEvent('level', { detail: { l, s } })) }); } catch (e) {
            if (sig.aborted) throw e;
            this.set({ voice: false, trouble: 'mic' });
          }
          res ??= { score: null, say: '' };
          next = 'tell';
        } else if (stage === 'gap') {
          this.set({ phase: 'wait' });
          await sleep(item.kind === 'p' ? 6000 : item.kind === 'w' || item.kind === 'v' ? 2200 : say ? 3200 : 3600, sig);
          res ??= { score: null, say: '' };
          next = 'tell';
        } else if (stage === 'answer') {
          this.set({ phase: 'listen' });
          player.cue('listen', sig).catch(() => {});
          let a;
          try { a = await mic.listen({ signal: sig, onState: (l, s) => this.dispatchEvent(new CustomEvent('level', { detail: { l, s } })) }); } catch (e) {
            if (sig.aborted) throw e;
            this.set({ voice: false, trouble: 'mic' });
            await player.he(phrases.nomic, { signal: sig });
            next = 'gap';
            return;
          }
          if (!a.spoke) {
            if (++silent === 1 && item.kind !== 'p') { rate = slow; next = 'hear'; return; }
            if (++this.deaf === 2) await player.he(phrases.far, { signal: sig });
            res = { score: 0, say: '', kind: 'dont_know' };
            next = 'tell';
            return;
          }
          this.deaf = 0;
          this.set({ phase: 'think', heard: [] });
          let r;
          const tick = setInterval(() => player.cue('next', sig).catch(() => {}), 4000); // slow network: show he was heard
          try { r = await judge(item, a.wav, { signal: sig, tries: plays - 1, earlier, onHeard: (all) => this.set({ heard: all }) }).finally(() => clearInterval(tick)); } catch (e) {
            if (sig.aborted) throw e;
            this.set({ trouble: e.kind ?? 'net' });
            if (!this.told) { this.told = true; await player.he(e.kind === 'net' ? phrases.offline : phrases.nojudge, { signal: sig }); }
            res = { score: null, say: '' };
            next = 'tell';
            return;
          }
          this.set({ trouble: null });
          got = { ...r, kind: r.kind ?? 'answer', score: Math.max(0, Math.min(2, Number(r.score) || 0)) };
          if (got.kind !== 'unclear') earlier = null;
          if (item.kind === 's' && got.kind !== 'unclear') for (const id of missedIn(item, got.missed)) this.words.add(id);
          next = 'got';
        } else if (stage === 'got') {
          const k = got.kind;
          if (k === 'answer') {
            res = { ...got, score: got.score === 2 && plays > 1 ? 1.5 : got.score };
            next = 'tell';
          } else if (k === 'dont_know' && plays === 1 && item.kind !== 'p' && !(item.kind === 'v' && !progress.words[item.id])) { rate = slow; next = 'hear'; } // hearing a brand new word again would not help
          else if (k === 'dont_know' || k === 'translate') { res = { ...got, score: 0 }; next = 'tell'; }
          else if (k === 'again') { rate = 1; next = 'hear'; }
          else if (k === 'slow') { rate = slow; next = 'hear'; }
          else if (k === 'next') next = 'end';
          else if (k === 'back') { out = 'back'; next = 'end'; }
          else if (k === 'unclear') { earlier = got.all; await player.he(phrases.unclear, { signal: sig }); next = 'answer'; }
          else if (k === 'claim' || k === 'admit' || k === 'flip') {
            // the app has moved on, so this is about the item before
            const last = this.last;
            if (!last || last.score === null || last.item.kind === 'p') next = 'answer';
            else if (k === 'admit' || (k === 'flip' && last.score >= 1.5)) { out = 'wrong'; next = 'end'; }
            else {
              if (last.score < 1.5) { await this.undo(last.item, last.type); await this.score(last.item, last.type, 2); }
              await player.he(phrases.marked, { signal: sig });
              plays = 0; rate = 1; next = 'hear';
            }
          }
          else if (k === 'question') { then = 'hear'; next = 'reply'; }
          else if (k === 'repeat') { await player.he(phrases.meaning, { signal: sig }); next = 'answer'; }
          else if (k === 'pause') { this.set({ paused: true }); player.playing(false); player.stopBed(); next = 'hear'; }
          else if (k === 'stop') { this.alive = false; next = 'end'; }
          else if (++unheard === 1) { await player.he(phrases.unheard, { signal: sig }); next = 'answer'; }
          else { rate = 1; next = unheard > 2 ? 'tell' : 'hear'; res ??= unheard > 2 ? { score: null, say: '' } : null; }
        } else if (stage === 'tell') {
          await this.tell(item, type, res, sig);
          next = !this.view.voice ? 'end' : say ? (res.score === null ? 'mark' : 'end') : res.score !== null && res.score < 1.5 ? 'more' : 'end';
        } else if (stage === 'mark') {
          let v = null;
          try { v = await this.verdict(sig); } catch (e) { if (sig.aborted) throw e; this.set({ trouble: e.kind ?? 'net' }); }
          next = 'end';
          if (typeof v === 'boolean') {
            first = v ? 2 : 0;
            res = { score: first, say: '' };
            this.set({ phase: 'tell', result: res, trouble: null });
            await player.cue(v ? 'good' : 'miss', sig);
          } else if (v === 'again' || v === 'slow') next = 'tell';
          else if (v === 'back') out = 'back';
          else if (v === 'stop') this.alive = false;
          else if (v === 'pause') { this.set({ paused: true }); player.playing(false); player.stopBed(); next = 'mark'; }
          else if (v === 'ask') { got = { heard: this.asked }; then = 'mark'; next = 'reply'; }
        } else if (stage === 'more') {
          // a quiet moment in which he can ask about what he missed
          this.set({ phase: 'listen', extra: true });
          player.cue('next', sig).catch(() => {});
          const a = await mic.listen({ signal: sig, wait: 2800, onState: (l, s) => this.dispatchEvent(new CustomEvent('level', { detail: { l, s } })) }).catch((e) => { if (sig.aborted) throw e; return { spoke: false }; });
          this.set({ extra: false });
          next = 'end';
          if (a.spoke) {
            this.set({ phase: 'think', heard: [] });
            const r = await judge(item, a.wav, { signal: sig, tries: plays, onHeard: (all) => this.set({ heard: all }) }).catch((e) => { if (sig.aborted) throw e; return {}; });
            if (r.kind === 'question') { got = r; then = 'more'; next = 'reply'; } else if (r.kind === 'again' || r.kind === 'slow') {
              this.set({ phase: 'play' });
              await this.hear(item, r.kind === 'slow' ? slow : 1, sig);
              next = 'more';
            } else if (r.kind === 'claim' || r.kind === 'flip') { first = plays > 1 ? 1.5 : 2; res = { ...res, score: first }; await player.he(phrases.marked, { signal: sig }); } else if (r.kind === 'admit') first = 0;
            else if (r.kind === 'back') out = 'back';
            else if (r.kind === 'stop') this.alive = false;
          }
        } else if (stage === 'ask') {
          this.set({ phase: 'listen', extra: true });
          player.cue('listen', sig).catch(() => {});
          const a = await mic.listen({ signal: sig, wait: 9000, max: 20000, onState: (l, s) => this.dispatchEvent(new CustomEvent('level', { detail: { l, s } })) });
          this.set({ extra: false });
          got = a.spoke ? { wav: a.wav } : null;
          next = a.spoke ? 'reply' : then;
        } else if (stage === 'reply') {
          this.set({ phase: 'think', heard: got.heard ? [got.heard] : [] });
          try {
            const reply = await ask({ text: got.wav ? '' : got.heard, wav: got.wav, item, signal: sig, onHeard: (all) => this.set({ heard: all }) });
            if (!reply) { await player.he(phrases.unheard, { signal: sig }); next = then; return; }
            this.set({ phase: 'tell', reply, shown: res ? this.view.shown : false });
            await sayParts(reply.parts, sig);
          } catch (e) {
            if (sig.aborted) throw e;
            this.set({ trouble: e.kind ?? 'net' });
            await player.he(phrases.noreply, { signal: sig });
          }
          rate = 1;
          next = then;
        }
      });

      if (c === 'resumed') {
        next = ['answer', 'gap', 'got', 'try'].includes(stage) ? 'hear' : stage;
        if (stage === 'hear' || next === 'hear') plays--;
      } else if (c === 'again' || c === 'slow') { rate = c === 'slow' ? slow : 1; next = say && this.view.shown ? 'tell' : 'hear'; }
      else if (c === 'translate') { res ??= { score: this.view.voice && !say ? 0 : null, say: '' }; next = 'tell'; }
      else if (c === 'got') { res = { score: say || plays < 2 ? 2 : 1.5, say: '' }; first = res.score; next = say && !this.view.shown ? 'tell' : 'end'; } // his word against the examiner's
      else if (c === 'miss') { res = { score: 0, say: '' }; first = 0; next = 'tell'; }
      else if (c === 'back') { out = 'back'; next = 'end'; }
      else if (c === 'ask') { then = res ? 'end' : 'hear'; next = this.view.voice ? 'ask' : stage; }
      else if (c === 'next' || c === 'stop') next = 'end';
      if (!this.alive) next = 'end';
      // the first judged answer counts; once the meaning was shown, a better one does not
      first ??= res?.score ?? null;
      stage = next;
    }
    if (out && this.alive) return out;
    await this.score(item, type, first);
    return null;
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
