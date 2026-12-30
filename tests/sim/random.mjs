// Chance that comes out the same way every time, so that a run can be repeated.

/** Returns a function like Math.random that begins with this seed. */
export const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** What is drawn by chance in the simulations. rnd: from random(). */
export function dice(rnd) {
  const upTo = (n) => Math.floor(rnd() * n);
  const pick = (list) => list[upTo(list.length)];
  const some = (list, n) => {
    const out = new Set();
    while (out.size < Math.min(n, list.length)) out.add(pick(list));
    return [...out];
  };
  /** One of the keys of { key: weight }. */
  const weighed = (weights) => {
    const sum = Object.values(weights).reduce((a, b) => a + b, 0);
    let x = rnd() * sum;
    for (const [key, w] of Object.entries(weights)) if ((x -= w) < 0) return key;
    return Object.keys(weights).at(-1);
  };
  return { rnd, upTo, pick, some, weighed, chance: (p) => rnd() < p };
}

/** The same object with its keys in order, so that two of them can be compared as text. */
export function inOrder(x) {
  if (Array.isArray(x)) return x.map(inOrder);
  if (!x || typeof x !== 'object' || Object.getPrototypeOf(x) !== Object.prototype) return x;
  return Object.fromEntries(
    Object.keys(x)
      .sort()
      .map((k) => [k, inOrder(x[k])]),
  );
}
