// How long a word stays in memory: FSRS-6, the method that comes with Anki today, with its published weights.
// s: stability, the days until the chance to remember it drops to 90%. d: difficulty, from 1 to 10.
// Grades: 1 very hard, 2 hard, 3 medium, 4 easy.

const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483,
  0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
];
const F = 0.9 ** (-1 / W[20]) - 1;
const MOST = 365; // days until a word comes back
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const start = (g) => W[4] - Math.exp((g - 1) * W[5]) + 1;
const recall = (days, s) => (1 + (F * days) / s) ** -W[20];

/** m: { s, d }, or null for a word he meets for the first time. g: the grade. days: since it was last asked. */
export function next(m, g, days) {
  if (!m) return { s: Math.max(W[g - 1], 0.1), d: clamp(start(g), 1, 10) };
  const d = clamp(W[7] * start(4) + (1 - W[7]) * (m.d - (W[6] * (g - 3) * (10 - m.d)) / 9), 1, 10);
  if (days <= 0) {
    const k = m.s ** -W[19] * Math.exp(W[17] * (g - 3 + W[18]));
    return { d, s: m.s * (g > 1 ? Math.max(k, 1) : k) };
  }
  const r = recall(days, m.s);
  if (g === 1) {
    const lost = W[11] * m.d ** -W[12] * ((m.s + 1) ** W[13] - 1) * Math.exp((1 - r) * W[14]);
    return { d, s: Math.min(m.s / Math.exp(W[17] * W[18]), lost) };
  }
  const grown = Math.exp(W[8]) * (11 - m.d) * m.s ** -W[9] * (Math.exp((1 - r) * W[10]) - 1);
  return { d, s: m.s * (1 + grown * (g === 2 ? W[15] : 1) * (g === 4 ? W[16] : 1)) };
}

/** Days until it comes back, for each of the four grades. 0: again in this round. */
export function gaps(m, days) {
  const [, hard, good, easy] = [1, 2, 3, 4].map((g) => clamp(Math.round(next(m, g, days).s), 1, MOST));
  const h = Math.min(hard, good);
  const g = Math.max(good, h + 1);
  return [0, h, g, Math.max(easy, g + 1)];
}
