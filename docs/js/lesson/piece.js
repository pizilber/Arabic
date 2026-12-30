// One piece of a lesson: he hears it and thinks, hears the answer, and marks himself.
//
// The stages, and what leads from one to the next:
//   ask       the piece is heard                  "okay" -> tell, "again" -> ask, "ask" -> question
//   tell      the answer is heard                 a mark -> end,  "again" -> tell, "ask" -> question
//   question  he asks something aloud             -> reply
//   reply     and hears what the model answers    -> back to ask or tell, where he was
//   end       the next piece
// When the lesson runs on by itself (session.mine is false) it goes from ask to tell and to the end without a word of
// his.
import { phrases } from '../course/content.js';
import { note, settings } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { sleep } from '../time.js';
import { mic, micTrouble } from '../voice/mic.js';
import { ask, sayParts } from './question.js';

const MARK = { right: 2, almost: 1, wrong: 0 };
const CUE = { right: 'good', almost: 'part', wrong: 'miss' };
export const isMark = (command) => command in MARK;

// Milliseconds to think, when the lesson runs on by itself, and to say it in Arabic
const THINK = { p: 6000, w: 2200, v: 2200, o: 2200, s: 3600 };
const SAYING = 1000;

export class Piece {
  stage = 'ask';
  rate = 1; // how fast the piece is heard
  plays = 0; // how often he has begun to hear it
  repeats = 0; // how often he has asked for the answer again
  score = null;
  back = false; // he wants the piece before this one
  recorded = null; // his question

  constructor(session, item, type) {
    Object.assign(this, { session, item, type });
  }

  async run() {
    while (this.stage !== 'end') {
      this.next = 'end'; // each stage says itself what comes after it, when nothing interrupts it
      const command = await this.session.step((signal) => this[this.stage](signal)).catch((e) => this.noMicrophone(e));
      await this.obey(command);
      this.stage = this.session.alive ? this.next : 'end';
    }
  }

  // ---------- the stages ----------
  async ask(signal) {
    const { session, item, rate } = this;
    this.plays++;
    session.set({ phase: 'play', stage: 'ask', rate, reply: null });
    await session.sounds.piece(item, rate, signal, () => session.set({ phase: 'ask' }));
    session.set({ phase: 'wait' });
    if (session.mine) await session.idle(signal);
    await sleep((THINK[item.kind] ?? THINK.s) + (item.say ? SAYING : 0), signal);
    this.next = 'tell';
  }

  async tell(signal) {
    const { session, item, repeats } = this;
    if (session.view.stage !== 'tell') session.buttonsTurned();
    session.set({ phase: 'tell', stage: 'tell', shown: true, reply: null });
    if (!session.mine) {
      await (repeats ? session.sounds.detail(item, signal) : session.sounds.explain(item, this.type, signal));
      await sleep(450, signal);
      return;
    }
    await (repeats ? session.sounds.repeat(item, repeats, signal) : session.sounds.answer(item, signal));
    session.set({ phase: 'mark' });
    await session.idle(signal);
  }

  async question(signal) {
    const { session } = this;
    session.set({ phase: 'listen', trouble: session.deaf });
    await mic.start(); // the words may have been switched off
    player.cue('listen', signal).catch(() => {});
    const heard = await mic.listen({
      signal,
      onState: (level, speaking) => session.emit('level', { l: level, s: speaking }),
    });
    if (!session.view.voice) mic.stop();
    this.recorded = heard.spoke ? heard.wav : null;
    this.next = this.recorded ? 'reply' : this.place;
  }

  async reply(signal) {
    const { session, item } = this;
    session.set({ phase: 'think', heard: [] });
    try {
      const onHeard = (versions) => session.set({ heard: versions });
      const reply = await ask({ wav: this.recorded, item, signal, onHeard });
      if (reply) {
        session.set({ phase: 'tell', reply });
        await sayParts(reply.parts, signal);
      } else {
        await player.he(phrases.unheard, { signal });
      }
    } catch (e) {
      if (signal.aborted) throw e;
      session.set({ trouble: e.kind ?? 'net' });
      await player.he(phrases.noreply, { signal });
    }
    this.next = this.place;
  }

  // Where he is, also while he asks something: ask or tell
  get place() {
    return this.session.view.stage;
  }
  // A question needs a microphone. Everything else goes on without one
  noMicrophone(e) {
    if (this.stage !== 'question') throw e;
    note('mic.fail', `${e.name} ${e.message}`);
    this.session.set({ trouble: micTrouble(e) });
    this.next = this.place;
    return null;
  }

  // ---------- what he says or presses ----------
  // command: what has interrupted the stage, "resumed" after a pause, or null
  async obey(command) {
    const waiting = this.place === 'ask'; // the answer has not come yet
    if (isMark(command)) return this.mark(command, waiting);
    if (command === 'okay' || command === 'next') {
      this.next = waiting ? 'tell' : 'end';
    } else if (command === 'again' || command === 'slow') {
      this.again(command === 'slow', waiting);
    } else if (command === 'ask') {
      this.next = 'question';
    } else if (command === 'back') {
      this.back = true;
    } else if (command === 'resumed') {
      this.next = this.stage === 'reply' ? 'reply' : this.place;
      if (waiting) this.plays--; // it is heard from the beginning, which does not count as "again"
    } else if (command === 'lost') {
      this.next = this.place;
      if (!(await this.session.sayNoMicrophone()) && waiting) this.plays--;
    }
  }
  // The piece again: as before, then slowly, and as before. The answer again: from the second time on in detail
  again(slow, waiting) {
    this.next = this.place;
    if (!waiting) this.repeats = slow ? 2 : this.repeats + 1;
    else this.rate = slow || (this.plays > 1 && this.rate === 1) ? settings.slow : 1;
  }
  mark(command, waiting) {
    // after he has heard the Arabic again it is not quite the same. The Hebrew question gives nothing away
    this.score = command === 'right' && this.plays > 1 && !this.item.say ? 1.5 : MARK[command];
    this.session.set({ score: this.score });
    player.cue(CUE[command]).catch(() => {});
    // he has marked it before the answer came, so he still hears it, unless he knew it
    if (waiting && (command !== 'right' || this.item.say)) this.next = 'tell';
  }
}
