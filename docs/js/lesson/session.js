// One lesson at his own pace. He hears a piece and thinks. "אוקיי": he hears the answer. "צדקתי", "בערך" or "טעיתי":
// the next piece. "שוב" and "עצור" work all the time, and after "עצור" only "המשך" does. Every word is also a button.
//
// session.js  the lesson as a whole: its steps, what he may say at each moment, pauses, and the end
// piece.js    one piece, from its first sound to its mark
// sounds.js   what is heard, marks.js what is kept, question.js a question of his
// screen.js   what is seen. It follows "view", and hands on the buttons to "do"
import { arKey, heKey } from '../course/clips.js';
import { phrases } from '../course/content.js';
import { climb } from '../course/length.js';
import { currentWeek, openDay, today } from '../course/srs.js';
import { note, progress, saveProgress, saveSettings, settings } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { isRecorded } from '../recordings/studio.js';
import { sleep } from '../time.js';
import { Commands } from '../voice/commands.js';
import { WORDS, enrolled } from '../voice/ear.js';
import { mic, micTrouble } from '../voice/mic.js';
import { Marks } from './marks.js';
import { Piece, isMark } from './piece.js';
import { Sounds } from './sounds.js';

const GONE = 15 * 60000; // nobody has said or pressed anything for so long
const TWICE = 350; // milliseconds between two touches that were meant as one

// What he may say after the app, or think aloud: the piece and its answer. An answer such as "again" stays a command
function aloud(item) {
  if (item.kind === 'p') return [];
  const hebrew = item.ask ?? item.he;
  const isCommand = WORDS.some((w) => hebrew.includes(w.he));
  return [arKey(item), ...(isCommand ? [] : [heKey(hebrew)])];
}

export class Session extends EventTarget {
  view = {
    phase: 'start', // what happens now: start, intro, play, ask, wait, tell, mark, listen, think, done
    stage: null, // "ask", he has heard the piece, "tell", the answer too, or "end", he has marked it
    item: null,
    type: null, // of the step: drill, review, words, new, grow, story, retry
    shown: false, // the answer is on the screen
    score: null,
    reply: null, // the answer to a question of his
    at: 0,
    total: 0,
    voice: false, // his words are listened to
    paused: false,
    trouble: null,
  };
  marks = new Marks();
  alive = true;
  cmd = null; // what he has said or pressed, until it is obeyed
  turned = 0; // when the buttons last changed their meaning
  deaf = null; // why his words are not heard in this lesson. Other trouble is over with the next try

  constructor(plan) {
    super();
    this.plan = plan;
    this.mine = settings.mode === 'voice'; // at his pace. Otherwise the lesson runs on by itself, with a moment to think
    this.sounds = new Sounds({ mine: this.mine, line: (i) => this.set({ line: i }) });
    this.view.total = plan.steps.reduce((n, s) => n + s.items.length, 0);
    this.began = Date.now();
    this.title = (plan.day?.week ?? currentWeek()).he;
  }
  get scores() {
    return this.marks.scores;
  }

  set(change) {
    Object.assign(this.view, change);
    this.emit('view');
  }
  emit(event, detail) {
    this.dispatchEvent(new CustomEvent(event, { detail }));
  }

  // ---------- what he says and presses ----------
  /** The words that mean something at this moment. */
  get live() {
    const { phase, stage, paused } = this.view;
    if (!this.alive || phase === 'listen' || phase === 'think') return [];
    if (paused) return ['go'];
    if (stage === 'end') return ['stop'];
    if (stage === 'tell') return ['right', 'almost', 'wrong', 'again', 'stop', 'ask'];
    if (stage === 'ask') return ['okay', 'again', 'stop', 'ask'];
    return ['okay', 'stop'];
  }
  /**
   * Words that he can hardly mean at this moment, and what he means instead when it sounds like both. "אוקיי" comes
   * near to "טעיתי", and as long as a piece waits for its answer there is nothing to mark.
   */
  get as() {
    return this.live.includes('okay') ? { right: 'okay', almost: 'okay', wrong: 'okay' } : null;
  }

  /** A button, the earphone, the lock screen, or a word of his. */
  do(command) {
    if (!this.alive) return;
    const { paused } = this.view;
    if (command === 'toggle') command = paused ? 'go' : 'stop';
    if (command === 'quit') return this.leave();
    if (paused) return command === 'go' ? this.resume() : undefined;
    if (command === 'stop') return this.pause();
    if (this.meansNothing(command)) return;
    this.cmd = command;
    this.ctl?.abort();
  }
  meansNothing(command) {
    const { stage } = this.view;
    // said once more, because the answer took a moment
    if (command === 'go' || (command === 'okay' && stage === 'tell')) return true;
    // what is marked stays so. Only the button leads back
    if (stage === 'end' && command !== 'back') return true;
    // a finger that has touched the screen twice. By now there is another button under it
    if ((command === 'okay' || isMark(command)) && Date.now() - this.turned < TWICE) return true;
    // at his pace a mark comes after the answer
    return this.mine && isMark(command) && stage !== 'tell';
  }
  buttonsTurned() {
    this.turned = Date.now();
  }
  leave() {
    this.alive = false;
    this.ctl?.abort();
    this.wake?.();
  }
  pause() {
    this.set({ paused: true });
    player.playing(false);
    if (!this.view.voice) player.stopBed(); // it keeps the microphone awake
    this.ctl?.abort();
    player.cue('stop').catch(() => {});
  }
  resume() {
    this.set({ paused: false });
    player.playing(true);
    player.startBed();
    player.cue('go').catch(() => {});
    this.wake?.();
  }

  // ---------- one step after the other ----------
  /** Runs fn until it ends or a command interrupts it. Returns the command, "resumed" after a pause, or null. */
  async step(fn) {
    if (!this.view.paused && !this.cmd && this.alive) {
      this.ctl = new AbortController();
      try {
        await fn(this.ctl.signal);
        return null;
      } catch (e) {
        if (!this.ctl.signal.aborted) throw e;
      }
    }
    const held = this.view.paused;
    if (held && this.alive) {
      const gone = setTimeout(() => this.do('quit'), GONE);
      await new Promise((ok) => {
        this.wake = ok;
      });
      clearTimeout(gone);
    }
    this.wake = null;
    const command = this.cmd ?? (held ? 'resumed' : 'next');
    this.cmd = null;
    return this.alive ? command : 'quit';
  }
  /** Until he says or presses something. */
  async idle(signal) {
    await sleep(GONE, signal);
    this.do('quit');
    signal.throwIfAborted();
  }

  async announce(text) {
    if (!text || !this.alive) return;
    this.set({ phase: 'intro', stage: null, item: null, intro: text, shown: false, score: null, reply: null });
    let command;
    do {
      command = await this.step(async (signal) => {
        await player.he(text, { signal });
        await sleep(200, signal);
      });
      if (command === 'lost') await this.sayNoMicrophone();
    } while (['resumed', 'again', 'slow', 'lost'].includes(command));
  }
  /** Said in between. When he answers it with a command, that is for the piece that follows. Returns whether he did. */
  async sayNoMicrophone() {
    const command = await this.step((signal) => player.he(phrases.nomic, { signal }));
    if (command && command !== 'resumed') this.cmd = command;
    return !!this.cmd;
  }

  // ---------- the lesson ----------
  async start() {
    this.begin();
    await this.listen();
    try {
      await this.steps();
    } finally {
      await this.end();
    }
  }
  async steps() {
    const story = this.plan.steps.find((s) => s.type === 'story');
    const main = this.plan.steps.filter((s) => s !== story);
    let said = false;
    if (this.view.voice && !settings.knowsWords && main.length) {
      await this.announce(phrases.how);
      if (this.alive) saveSettings({ knowsWords: true });
    }
    for (const s of main) {
      if (s.day) await openDay(s.day);
      await this.announce(introTo(s, said || main.length > 1));
      said = true;
      const base = s.type === 'drill' && this.alive && this.sounds.baseOf(s.items);
      if (base) await this.step((signal) => this.sounds.bare(base, signal));
      await this.run(s.items, s.type);
    }
    await this.lastRound();
    if (story) {
      await this.announce(phrases.story);
      await this.run(story.items, 'story');
    }
    if (!this.alive) return;
    this.finished = true;
    this.longer = climb(); // the new length of the sentences, or 0
    if (this.longer) await this.announce(phrases.longer);
    await this.announce(phrases.done);
  }
  // Once more what was not clear
  async lastRound() {
    const items = this.marks.unclear().slice(0, 8);
    if (!this.alive || !items.length) return;
    this.set({ total: this.view.total + items.length });
    await this.announce(phrases.retry);
    await this.run(items, 'retry');
  }

  async run(items, type) {
    for (let i = 0; i < items.length && this.alive; i++) {
      if (!(await this.one(items[i], type))) continue;
      // back to the piece before, or to the beginning of this one when it is the first
      const before = items[i - 1];
      const steps = before ? 2 : 1;
      if (before && type !== 'retry' && this.marks.canUndo(before)) await this.marks.undo(before);
      this.view.at -= steps;
      i -= steps;
    }
  }
  // Returns true when he wants the piece before this one, which is then not marked
  async one(item, type) {
    this.buttonsTurned();
    const at = Math.min(this.view.at + 1, this.view.total);
    this.set({ item, type, stage: 'ask', shown: false, score: null, reply: null, trouble: this.deaf, line: -1, at });
    if (!isRecorded(item)) {
      note('session.skip', item.id);
      return false;
    }
    this.ears?.against(aloud(item));
    const piece = new Piece(this, item, type);
    await piece.run();
    if (piece.back && this.alive) return true;
    this.set({ stage: 'end' }); // whatever he says from here on is about the next one
    if (piece.score !== null) await sleep(220); // the end of the sound
    await this.marks.keep(item, type, piece.score, this.alive);
    return false;
  }

  // ---------- its beginning and its end ----------
  begin() {
    this.onVisible = () => {
      note('screen', document.hidden ? 'hidden' : 'visible');
      if (!document.hidden && !this.view.paused) this.lock();
    };
    document.addEventListener('visibilitychange', this.onVisible);
    player.startBed();
    player.playing(true);
    const on = {
      play: () => this.do('go'),
      pause: () => this.do('stop'),
      stop: () => this.do('stop'),
      nexttrack: () => this.do('next'),
      previoustrack: () => this.do('again'),
    };
    player.controls({ title: this.title, sub: 'ערבית', on });
    this.lock();
    player.interrupted = (why) => {
      note('interrupted', why);
      this.do('stop');
    };
  }
  // The screen stays on, if he likes
  async lock() {
    if (!settings.awake || !navigator.wakeLock || document.hidden) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
    } catch {
      /* battery saver */
    }
  }
  // His words, if he has recorded them and there is a microphone. Otherwise the buttons do it all
  async listen() {
    if (!this.mine || !enrolled()) return;
    const trouble = (kind) => {
      this.deaf = kind;
      return kind;
    };
    this.ears = new Commands({
      live: () => this.live,
      as: () => this.as,
      heard: (id) => {
        this.emit('word', id);
        this.do(id);
      },
      near: () => {
        this.emit('word', '');
        if (!player.audible) player.cue('what').catch(() => {});
      },
      each: (l, s) => this.emit('level', { l, s }),
      lost: () => {
        this.set({ voice: false, trouble: trouble('mic') });
        this.cmd = 'lost';
        this.ctl?.abort();
      },
    });
    try {
      await this.ears.start();
      if (this.alive) this.set({ voice: true });
      else this.ears.stop();
    } catch (e) {
      note('mic.fail', `${e.name} ${e.message}`);
      this.ears.stop();
      this.set({ trouble: trouble(micTrouble(e)) });
    }
  }
  async end() {
    this.alive = false;
    player.interrupted = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    this.wakeLock?.release().catch(() => {});
    this.ears?.stop();
    mic.stop();
    player.stopBed();
    player.playing(false);
    player.controls({ title: this.title, sub: 'ערבית' });
    if (this.scores.size) {
      this.longer ??= climb(); // he stopped in the middle, and what he has understood counts all the same
      const min = Math.max(1, Math.round((Date.now() - this.began) / 60000));
      progress.log.push({ d: today(), at: this.began, min, ...this.marks.summary() });
      progress.log = progress.log.slice(-400);
      await saveProgress();
    }
    this.set({ phase: 'done', paused: false });
  }
}

// What is said before a step. among: it is not the only one
function introTo({ type, day, items }, among) {
  const inBoth = items.some((x) => x.say); // directions
  if (type === 'drill') return day.intro;
  if (type === 'new') return among ? phrases.new : '';
  if (type === 'words' && inBoth) return phrases.both;
  if (type === 'review' && inBoth) return phrases.reviewBoth;
  return phrases[type];
}
