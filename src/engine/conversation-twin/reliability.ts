/**
 * How consistently a scale's items measure one thing across respondents.
 *
 * @module paracosm/engine/conversation-twin/reliability
 */

import type { Matrix } from './matrix.js';
import { keyedValue, type ItemResponse } from './responses.js';
import { MIN_PAIRS, sampleCovariance, sum } from './statistics.js';
import type { ScaleKey } from './types.js';

/** What {@link scaleReliability} returns. */
export interface ScaleReliability {
  /** Cronbach's alpha. It can be under 0, when items of one scale run against each other. */
  alpha: number;
  /** McDonald's omega, total, of a model with one factor: 0 to 1. */
  omega: number;
  /** Respondents used: those with an answer to every item of the scale. */
  n: number;
}

/** Rounds of fitting after which the loadings stand as they are. */
const MAX_ROUNDS = 10_000;

/** Fewest items that decide one factor: two items share one covariance, which two loadings cannot be read from. */
const MIN_ITEMS_OMEGA = 3;

/**
 * Loadings of the items on one factor, fitted to their covariances by
 * minimum residuals (Harman and Jones 1966, "minres"; the default of the R
 * package psych, https://personality-project.org/r/psych/help/fa.html): the
 * sum of squared differences between each covariance and the product of the
 * two loadings is made as small as it goes. The item variances take no part,
 * so it needs no more respondents than items.
 *
 * Each loading in turn gets its best value given the others, never more than
 * the item's own standard deviation, so that no item has a negative
 * unique variance.
 */
function oneFactorLoadings(covariance: Matrix): number[] {
  const limits = covariance.map((row, i) => Math.sqrt(row[i]));
  const within = (value: number, i: number) => Math.min(limits[i], Math.max(-limits[i], value));
  // Start from each item's share in what the items have in common.
  const shared = covariance.map((row, i) => sum(row) - row[i]);
  const common = sum(shared);
  const loadings = shared.map((value, i) => within(common > 0 ? value / Math.sqrt(common) : limits[i], i));
  const settled = 1e-12 * Math.max(...limits);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let moved = 0;
    for (let i = 0; i < loadings.length; i++) {
      let cross = 0;
      let weight = 0;
      for (let j = 0; j < loadings.length; j++) {
        if (j === i) continue;
        cross += covariance[i][j] * loadings[j];
        weight += loadings[j] * loadings[j];
      }
      const next = weight > 0 ? within(cross / weight, i) : 0;
      moved = Math.max(moved, Math.abs(next - loadings[i]));
      loadings[i] = next;
    }
    if (moved <= settled) break;
  }
  return loadings;
}

/**
 * Alpha and omega of a scale, from one list of answers per respondent.
 * Minus-keyed items are reversed first. A respondent without an answer to
 * every item of the scale is left out, and `n` counts the rest; answers to
 * other items are passed over.
 *
 * - alpha = k / (k - 1) * (1 - sum of the item variances / variance of the
 *   sum), for k items.
 * - omega = (sum of the loadings)^2 / ((sum of the loadings)^2 + sum of the
 *   unique variances), from one factor fitted to the covariances by minimum
 *   residuals. An item's unique variance is its variance less its loading
 *   squared. Where every item loads alike the two agree.
 *
 * Variances are of a sample, over n - 1.
 *
 * Both are NaN, which no computed coefficient is, with fewer than three
 * respondents, and when the sum of the items is the same for everyone. Alpha
 * is NaN for fewer than two items and omega for fewer than three.
 */
export function scaleReliability(responses: readonly (readonly ItemResponse[])[], scale: ScaleKey): ScaleReliability {
  const complete: number[][] = [];
  for (const answers of responses) {
    const byId = new Map(answers.map(({ id, value }) => [id, value]));
    const row = scale.items.map(({ id, keyed }) => {
      const value = byId.get(id);
      return typeof value === 'number' ? keyedValue(value, keyed, scale) : Number.NaN;
    });
    if (!row.some((value) => Number.isNaN(value))) complete.push(row);
  }
  const n = complete.length;
  const k = scale.items.length;
  const undecided: ScaleReliability = { alpha: Number.NaN, omega: Number.NaN, n };
  if (n < MIN_PAIRS || k < 2) return undecided;

  const columns = scale.items.map((_, i) => complete.map((row) => row[i]));
  const covariance = columns.map((x) => columns.map((y) => sampleCovariance(x, y)));
  const own = sum(covariance.map((row, i) => row[i]));
  const total = sum(covariance.map(sum));
  // A sum that is the same for everyone leaves only what rounding does to its variance.
  if (!(total > 1e-9 * own)) return undecided;

  const alpha = (k / (k - 1)) * (1 - own / total);
  if (k < MIN_ITEMS_OMEGA) return { alpha, omega: Number.NaN, n };
  const loadings = oneFactorLoadings(covariance);
  const factor = sum(loadings) ** 2;
  const unique = sum(loadings.map((loading, i) => covariance[i][i] - loading * loading));
  return { alpha, omega: factor / (factor + Math.max(0, unique)), n };
}
