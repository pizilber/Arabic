// What he hears of each piece of a lesson. Every one of these stops with an AbortError when the signal fires.
import { arKey } from '../course/clips.js';
import { phrases } from '../course/content.js';
import { within } from '../course/length.js';
import { progress, settings } from '../phone/store.js';
import { player } from '../recordings/player.js';
import { studio } from '../recordings/studio.js';
import { sleep } from '../time.js';
import { ways } from '../words/meanings.js';
import { example } from '../words/uses.js';

export class Sounds {
  /**
   * mine: he goes on at his own pace, so he hears only what he asks for. Otherwise the lesson runs on by itself.
   * line(i): is told which line of a passage is heard now, and -1 when it is over.
   */
  constructor({ mine, line }) {
    Object.assign(this, { mine, line });
  }

  arabic(x, signal, rate = 1) {
    return player.clip(arKey(x), { rate: rate * settings.rate, signal });
  }
  async slowly(x, signal) {
    await this.arabic(x, signal, settings.slow);
    await sleep(250, signal);
  }
  hebrew(text, signal) {
    return player.he(text, { signal });
  }

  /**
   * The piece itself: Arabic, or Hebrew when he is to say it in Arabic. asked(): the question about a passage begins.
   */
  async piece(item, rate, signal, asked) {
    if (item.say) return this.hebrew(item.ask, signal);
    if (item.kind !== 'p') return this.arabic(item, signal, rate);
    await this.passage(item, rate, signal);
    asked();
    return this.hebrew(item.q, signal);
  }
  async passage(item, rate, signal) {
    for (const [i, x] of item.s.entries()) {
      this.line(i);
      await this.arabic(x, signal, rate);
      await sleep(260, signal);
    }
    this.line(-1);
  }

  /** The answer, and nothing else. */
  async answer(item, signal) {
    if (item.kind === 'p') return this.hebrew(item.a, signal);
    if (!item.say) return this.hebrew(item.he, signal);
    await this.arabic(item, signal);
    if (item.kind !== 'o') return undefined;
    // he may have said one of the other words for it
    const others = ways(item.w).filter((w) => w !== item.w && studio.have.has(arKey(w)));
    for (const w of others.slice(0, 2)) {
      await this.hebrew(phrases.or, signal);
      await this.arabic(w, signal);
    }
  }
  /** "Again" after the answer: once more both, and from the second time on slowly and in detail. */
  async repeat(item, times, signal) {
    if (times > 1) return this.detail(item, signal);
    if (item.kind === 'p') {
      await this.passage(item, 1, signal);
    } else if (!item.say) {
      await this.arabic(item, signal);
      await sleep(200, signal);
    }
    return this.answer(item, signal);
  }

  /**
   * Slowly, and with everything that belongs to it: the lines of a passage, the forms in a sentence, or a sentence with
   * the word.
   */
  async detail(item, signal) {
    if (item.kind === 'p') return this.lineByLine(item, signal);
    if (item.kind === 'o') return this.slowly(item, signal);
    if (this.mine) await this.slowly(item, signal); // he has just heard the meaning, so the Arabic comes first
    await this.hebrew(item.he, signal);
    if (item.kind === 'v') await this.example(item, signal);
    for (const form of item.f ?? []) {
      await sleep(150, signal);
      await this.arabic(form, signal);
      await this.hebrew(form.he, signal);
    }
    // the bare word before the form, so that the ending stands out
    if (item.base && studio.have.has(arKey(item.base))) {
      await sleep(150, signal);
      await this.arabic(item.base, signal);
    }
    await sleep(200, signal);
    if (!this.mine) await this.slowly(item, signal);
    await this.arabic(item, signal);
  }
  async lineByLine(item, signal) {
    await this.hebrew(phrases.line, signal);
    for (const [i, x] of item.s.entries()) {
      this.line(i);
      await this.arabic(x, signal);
      await this.hebrew(x.he, signal);
      await this.arabic(x, signal);
      await sleep(300, signal);
    }
    this.line(-1);
  }
  async example(item, signal) {
    const x = example(item);
    if (!x || !within(x) || !studio.have.has(arKey(x))) return;
    await this.arabic(x, signal);
    await sleep(200, signal);
    await this.hebrew(x.he, signal);
  }

  /**
   * When the lesson runs on by itself: the meaning, and the Arabic again. What is new comes with everything that
   * belongs to it.
   */
  async explain(item, type, signal) {
    if (item.kind === 'p' || item.say) {
      await this.answer(item, signal);
      return item.say ? this.slowly(item, signal) : this.detail(item, signal);
    }
    const isNew = type === 'new' || type === 'grow' || (item.kind === 'v' && !progress.words[item.id]);
    if (isNew) return this.detail(item, signal);
    await this.hebrew(item.he, signal);
    await this.slowly(item, signal);
    return this.arabic(item, signal);
  }

  /**
   * Forms of one word: the word itself, which is heard before them. Nothing when it is not recorded, or not the same
   * for all.
   */
  baseOf(items) {
    const [{ base }] = items;
    const same = base && items.every((x) => x.base?.ar === base.ar);
    return same && studio.have.has(arKey(base)) ? base : null;
  }
  async bare(base, signal) {
    await this.arabic(base, signal);
    await sleep(300, signal);
  }
}
