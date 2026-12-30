// What the marks of a lesson change in his progress.
// A mark is 2 at first hearing, 1.5 after he asked for the piece again, 1 partly, 0 not, or null when he let it go by.
import { record, today } from '../course/srs.js';
import { progress, saveProgress } from '../phone/store.js';
import { book, grade, listened } from '../words/schedule.js';

const isWord = (item) => item.kind === 'v' || item.kind === 'o';
// The same word can come in both directions, and each is marked on its own
const nameOf = (item) => (item.kind === 'o' ? `o:${item.id}` : item.id);
const bookOf = (item) => (isWord(item) ? book(item.kind === 'o') : progress.items);

export class Marks {
  scores = new Map(); // item: its mark
  before = new Map(); // progress as it was, for the way back to the piece before

  /** still: the lesson goes on. When he leaves it, a piece that he has not marked was not heard to its end. */
  async keep(item, type, score, still) {
    if (type !== 'retry') this.scores.set(item, score);
    const marked = score !== null;
    if (item.kind === 'p') {
      if (still || marked) progress.parts[item.id] = { at: Date.now(), score };
    } else if (isWord(item)) {
      if (marked) this.gradeWord(item, score);
      else if (still) listened(item.id, item.kind === 'o');
    } else if (type === 'retry') {
      // the last round changes nothing in the schedule
      const it = progress.items[item.id];
      if (marked && it) it.h = [...it.h, score].slice(-12);
    } else if (still || marked) {
      this.remember(item);
      record(item.id, score);
    }
    await saveProgress();
  }
  gradeWord(item, score) {
    this.remember(item);
    grade(item.id, score === 2 ? 3 : score > 0 ? 2 : 1, today(), item.kind === 'o');
  }

  remember(item) {
    this.before.set(nameOf(item), structuredClone(bookOf(item)[item.id]));
  }
  canUndo(item) {
    return this.before.has(nameOf(item));
  }
  /** Takes back a mark, so that the item can be marked again. */
  async undo(item) {
    const was = this.before.get(nameOf(item));
    if (was) bookOf(item)[item.id] = structuredClone(was);
    else delete bookOf(item)[item.id];
    this.scores.delete(item);
    await saveProgress();
  }

  /** What was not clear, for the last round. */
  unclear() {
    return [...this.scores.keys()].filter((item) => item.kind !== 'p' && (this.scores.get(item) ?? 2) < 1.5);
  }
  /** One line for the log of his studies. */
  summary() {
    const marked = [...this.scores.values()].filter((v) => v !== null);
    return { n: this.scores.size, ok: marked.filter((v) => v >= 1.5).length, of: marked.length };
  }
}
