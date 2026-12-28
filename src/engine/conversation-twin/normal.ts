/**
 * The standard normal distribution: from a z-score to the share of a norm
 * below it, and back.
 *
 * @module paracosm/engine/conversation-twin/normal
 */

/** The natural logarithm of the square root of 2 pi. */
const LOG_ROOT_TWO_PI = 0.9189385332046728;

/** The density at `z`. */
function normalPdf(z: number): number {
  return Math.exp(-0.5 * z * z - LOG_ROOT_TWO_PI);
}

/**
 * The share of a standard normal distribution at or below `z`, by the
 * series of Marsaglia (2004), "Evaluating the Normal Distribution", Journal
 * of Statistical Software 11(4), https://www.jstatsoft.org/v11/i04/. Its
 * error is near 1e-16, so beyond 8 either way it is 0 or 1, as the paper
 * advises.
 */
export function normalCdf(z: number): number {
  if (Number.isNaN(z)) return Number.NaN;
  if (z < -8) return 0;
  if (z > 8) return 1;
  const square = z * z;
  let term = z;
  let sum = z;
  let previous = 0;
  for (let odd = 3; sum !== previous; odd += 2) {
    previous = sum;
    term *= square / odd;
    sum += term;
  }
  return Math.min(1, Math.max(0, 0.5 + sum * normalPdf(z)));
}

/**
 * The z-score with the share `p` below it. `p` of 0 gives minus infinity, 1
 * gives infinity, and a value outside 0 to 1 gives NaN.
 *
 * Newton's method from the middle: below it {@link normalCdf} curves upward,
 * so every step lands between the answer and the step before.
 */
export function normalQuantile(p: number): number {
  if (!(p >= 0 && p <= 1)) return Number.NaN;
  if (p === 0) return -Infinity;
  if (p > 0.5) return -normalQuantile(1 - p);
  let z = 0;
  for (let i = 0; i < 200; i++) {
    const step = (normalCdf(z) - p) / normalPdf(z);
    z -= step;
    if (Math.abs(step) < 1e-12) break;
  }
  return z;
}
