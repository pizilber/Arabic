// Waiting, in a way that can be interrupted.

export const aborted = () => new DOMException('stopped', 'AbortError');

/** Rejects with AbortError when the signal fires. */
export function sleep(ms, signal) {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(aborted());
    const timer = setTimeout(done, ms);
    function stop() {
      clearTimeout(timer);
      no(aborted());
    }
    function done() {
      signal?.removeEventListener('abort', stop);
      ok();
    }
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** Asks again and again until the test holds. False when it takes too long. */
export async function until(test, ms, signal) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (test()) return true;
    await sleep(120, signal);
  }
  return false;
}
