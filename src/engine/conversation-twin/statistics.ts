/**
 * The few statistics the scores and the fidelity report are made of. Each
 * gives NaN when the numbers it gets do not decide it, so a result that was
 * not computed is never taken for a figure: every comparison with NaN is
 * false, and JSON writes it as null.
 *
 * @module paracosm/engine/conversation-twin/statistics
 */

/** Fewest pairs a correlation is computed from: any two pairs lie on a line. */
export const MIN_PAIRS = 3;

/**
 * Below this share of the numbers' own size, a spread is what rounding
 * leaves in numbers that are all the same.
 */
const ROUNDING = 1e-24;

/** Scores closer than this are the same score, rounded two ways. */
const SAME = 1e-9;

/** The sum of the values. */
export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** The arithmetic mean. NaN of nothing. */
export function mean(values: readonly number[]): number {
  return sum(values) / values.length;
}

/** The sum of squared distances from the mean; exactly 0 for values that are all the same. */
function squares(values: readonly number[]): number {
  const middle = mean(values);
  const spread = sum(values.map((value) => (value - middle) ** 2));
  return spread <= ROUNDING * sum(values.map((value) => value * value)) ? 0 : spread;
}

/** The standard deviation of a sample (the sum of squares over n - 1). NaN of fewer than two values. */
export function sampleSd(values: readonly number[]): number {
  return values.length < 2 ? Number.NaN : Math.sqrt(squares(values) / (values.length - 1));
}

/** The covariance of two columns of a sample (over n - 1). NaN of fewer than two pairs. */
export function sampleCovariance(x: readonly number[], y: readonly number[]): number {
  if (x.length < 2) return Number.NaN;
  const [middleX, middleY] = [mean(x), mean(y)];
  return sum(x.map((value, i) => (value - middleX) * (y[i] - middleY))) / (x.length - 1);
}

/** Pearson's r. NaN of fewer than three pairs, and when one side is the same throughout. */
export function pearson(x: readonly number[], y: readonly number[]): number {
  if (x.length !== y.length) throw new RangeError(`${x.length} values against ${y.length}`);
  if (x.length < MIN_PAIRS) return Number.NaN;
  const size = Math.sqrt(squares(x) * squares(y));
  if (!(size > 0)) return Number.NaN;
  const r = (sampleCovariance(x, y) * (x.length - 1)) / size;
  return Math.min(1, Math.max(-1, r));
}

/** Ranks from 1, tied values each getting the mean of the ranks they take up. */
export function midRanks(values: readonly number[]): number[] {
  if (values.some((value) => Number.isNaN(value))) return values.map(() => Number.NaN);
  const order = values.map((_, i) => i).sort((a, b) => values[a] - values[b]);
  const ranks = values.map(() => 0);
  let start = 0;
  while (start < order.length) {
    let end = start;
    while (end + 1 < order.length && values[order[end + 1]] - values[order[end]] < SAME) end++;
    for (let i = start; i <= end; i++) ranks[order[i]] = (start + end) / 2 + 1;
    start = end + 1;
  }
  return ranks;
}

/** Spearman's rho: Pearson's r of the ranks, which is right for ties too. NaN where {@link pearson} is. */
export function spearman(x: readonly number[], y: readonly number[]): number {
  return pearson(midRanks(x), midRanks(y));
}
