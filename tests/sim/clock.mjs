// Time that the tests move by hand. A lesson of ten minutes runs in a few milliseconds, and always in the same way.

const immediate = globalThis.setImmediate;
const RealDate = Date;

/** Lets everything that is ready run: promises, and the answers of the pretend storage. */
export async function settle(rounds = 12) {
  for (let i = 0; i < rounds; i++) await new Promise((done) => immediate(done));
}

/** Replaces the timers and the clock of this process. Call it before the modules of the app are loaded. */
export function installClock(start = RealDate.UTC(2026, 11, 23, 17, 0)) {
  let now = start;
  let last = 0;
  const waiting = new Map(); // timer number: { at, every, run }

  const add = (run, ms, every) => {
    waiting.set(++last, { at: now + Math.max(0, Number(ms) || 0), every, run });
    return last;
  };
  globalThis.setTimeout = (fn, ms, ...args) => add(() => fn(...args), ms, null);
  globalThis.setInterval = (fn, ms, ...args) => add(() => fn(...args), ms, Math.max(1, Number(ms) || 1));
  globalThis.clearTimeout = globalThis.clearInterval = (id) => void waiting.delete(id);

  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(now);
    }
    static now() {
      return now;
    }
  };
  Object.defineProperty(globalThis, 'performance', { configurable: true, value: { now: () => now - start } });

  const next = () => {
    let first = null;
    for (const [id, timer] of waiting) if (!first || timer.at < first[1].at) first = [id, timer];
    return first;
  };
  // Runs the next timer that is due until then. Returns false when there is none
  const step = (end) => {
    const [id, timer] = next() ?? [];
    if (!timer || timer.at > end) return false;
    now = timer.at;
    if (timer.every) timer.at += timer.every;
    else waiting.delete(id);
    timer.run();
    return true;
  };

  return {
    now: () => now,
    since: () => now - start,
    set: (time) => void (now = time),
    /** Lets so many milliseconds go by. */
    async pass(ms) {
      const end = now + ms;
      await settle();
      while (step(end)) await settle();
      now = end;
    },
    /** Lets time go by until the test holds. Fails after so many milliseconds. */
    async until(test, ms = 60000, what = 'nothing happened') {
      const end = now + ms;
      await settle();
      while (!test()) {
        if (!step(end)) throw new Error(`${what} (waited ${ms} ms)`);
        await settle();
      }
    },
  };
}
