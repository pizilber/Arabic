// Records his words: he says each of them several times, and every recording is checked at once.
import { player } from '../recordings/player.js';
import { Cutter, FRAME } from './cutter.js';
import { TAKES, WORDS, compareTakes, loudness, openEar, spotter, take } from './ear.js';
import { mic } from './mic.js';

const QUIET = 280; // frames without a word, nine seconds
const KEPT = 110; // frames that are remembered, in which a word is found
const LONGEST = 1500; // milliseconds of one word
const SHORTEST = 160;
const PATIENCE = 3; // after so many remarks about the same thing he knows, and goes on all the same

const shuffle = (l) =>
  l
    .map((x) => [Math.random(), x])
    .sort(([a], [b]) => a - b)
    .map(([, x]) => x);
const nameOf = (id) => WORDS.find((w) => w.id === id).he;

function join(frames) {
  const x = new Float32Array(frames.length * FRAME);
  frames.forEach((f, i) => x.set(f, i * FRAME));
  return x;
}

export class Enrollment {
  fresh = {}; // the recordings so far, for each word
  at = 0; // how many of them there are
  bad = 0; // how often this one did not work
  still = 0; // frames since the last sound
  noisy = 0; // how often he was told that it is loud here
  past = [];

  /**
   * ids: the words, each of them several times, in rounds of a different order, because the same word three times in a
   * row sounds like a list.
   * more: next to the recordings that are there. It may be loud here, so the word is found with their help.
   * next(): the next word is asked for. again(why): the same one once more. hint(text): nothing is heard. level(l): how
   * loud he is, for the picture. done(fresh): all are recorded.
   */
  constructor(ids, more, { next, again, hint, level, done }) {
    Object.assign(this, { more, on: { next, again, hint, level, done } });
    this.order = Array.from({ length: more ? 2 : TAKES }, () => shuffle(ids)).flat();
  }
  /** The word that he is to say now. */
  get word() {
    return this.order[this.at];
  }
  get total() {
    return this.order.length;
  }

  /** Throws when there is no microphone. lost(): the phone no longer delivers any sound. */
  async start(lost) {
    await openEar();
    await mic.start();
    this.cutter = new Cutter(mic.vad);
    this.finders = {};
    if (this.more) for (const id of new Set(this.order)) this.finders[id] = await spotter(mic.vad, id);
    this.on.next();
    mic.follow((f) => this.frame(f), lost);
  }

  frame(f) {
    this.past.push(f);
    if (this.past.length > KEPT) this.past.shift();
    const finder = this.finders[this.word];
    const found = finder?.push(f, player.audible);
    const cut = this.cutter.push(f, finder?.p.at(-1));
    const loud = this.cutter.level * this.cutter.gain;
    this.on.level(this.cutter.on ? Math.min(1, 0.25 + loud * 7) : Math.min(0.25, loud * 4));
    if (player.audible) return;
    if (found) this.keep(this.findIn(finder, found));
    else if (cut?.sure && this.more) this.again('לא זיהיתי. עוד פעם');
    else if (cut?.sure) this.check(cut);
    else if (++this.still === QUIET) this.on.hint(this.nothingHeard());
  }
  nothingHeard() {
    if (this.more) return 'עוד לא זיהיתי את המילה. אפשר להתקרב קצת, או לדלג עליה.';
    return 'אני לא שומע כלום. אולי להתקרב לטלפון?';
  }
  // Where the word that was found stands in the last frames
  findIn(finder, found) {
    const [a, z] = finder.span(found);
    const zero = finder.heard - this.past.length;
    const x = join(this.past);
    const at = (frame) => Math.round((frame - zero) * FRAME);
    return { x, a: Math.max(0, at(a)), b: Math.min(x.length, at(z)) };
  }

  // Is this one word, clear enough, and the right one?
  check(cut) {
    const ms = (cut.b - cut.a) / 16;
    if (ms > LONGEST) return this.again('שמעתי יותר ממילה אחת. רק את המילה');
    if (ms < SHORTEST) return this.again('זה היה קצר מדי. עוד פעם');
    if (isNoisy(cut) && this.noisy++ < PATIENCE) return this.again('יש כאן רעש ברקע. עדיף להקליט במקום שקט');
    const recording = take(cut);
    const other = this.soundsLike(recording);
    if (other && this.bad < PATIENCE) return this.again(`זה נשמע כמו "${nameOf(other)}"`);
    this.keep(cut, recording);
  }
  // Another word that he has said before, if it is nearer. The first time there is nothing of this word to compare with
  soundsLike(recording) {
    const known = compareTakes(recording.rows, this.fresh);
    const [nearest] = known;
    if (!nearest || nearest.id === this.word) return null;
    const mine = known.find((x) => x.id === this.word);
    return nearest.d < (mine ? mine.d * 0.8 : 0.26) ? nearest.id : null;
  }

  keep(cut, recording = take(cut)) {
    (this.fresh[this.word] ??= []).push(recording);
    this.next();
  }
  /** Also without a recording, when a word is not recognised here at all. */
  next() {
    this.bad = this.still = 0;
    this.at++;
    if (!this.word) return this.on.done(this.fresh);
    player.cue('next').catch(() => {});
    this.on.next();
  }
  again(why) {
    this.bad++;
    this.still = 0;
    player.cue('what').catch(() => {});
    this.on.again(why);
  }
}

// What was there just before the word
function isNoisy({ x, a, b }) {
  const before = Array.from({ length: Math.floor(a / FRAME) }, (_, i) => loudness(x, i * FRAME, (i + 1) * FRAME));
  before.sort((p, q) => p - q);
  return before.length > 5 && before[before.length >> 2] > 0.2 * loudness(x, a, b);
}
