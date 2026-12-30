// His recorded words and his microphone, without any sound.

const WORDS = ['okay', 'again', 'stop', 'go', 'right', 'almost', 'wrong'];
const row = (i) => Float32Array.from({ length: 96 }, (_, j) => (i === j ? 1 : 0));
const take = () => ({ x: new Int16Array(16), a: 0, b: 16, loud: 0.05, at: 1, net: 1, rows: [0, 1, 2, 3].map(row) });

/** What the storage holds after he has recorded his words. */
export const recordedWords = () => Object.fromEntries(WORDS.map((w) => [w, [take(), take(), take()]]));

/** A voice network that understands nothing. The tests say themselves which word was heard. */
export const deafNet = { mean: new Float32Array(96), next: () => [], unit: (r) => r };

const aborted = () => new DOMException('stopped', 'AbortError');

/**
 * Takes the place of the microphone. say(text): the log. denied(): he did not allow it. question(): how he speaks when
 * he is asked for a question, { ms, spoke }.
 */
export function pretendMic(mic, { say, denied, question }) {
  Object.assign(mic, {
    async start() {
      say('MIC start');
      await new Promise((ok) => setTimeout(ok, 20));
      if (denied()) throw new DOMException('no', 'NotAllowedError');
    },
    stop: () => say('MIC stop'),
    follow() {},
    listen({ signal, onState }) {
      say('MIC listen');
      const { ms, spoke } = question();
      return new Promise((ok, no) => {
        const timer = setTimeout(() => {
          onState?.(0.5, true);
          ok({ spoke, wav: new ArrayBuffer(4) });
        }, ms);
        const stop = () => {
          clearTimeout(timer);
          no(aborted());
        };
        signal?.addEventListener('abort', stop, { once: true });
      });
    },
  });
}
