/**
 * How long a twin's patience lasts, read from its Patience percentile.
 *
 * The construct is the instrument's: the IPIP-HEXACO's Agreeableness facet
 * Patience. The four bands and their counts are this package's choice, and
 * no published source gives them.
 *
 * @module paracosm/engine/conversation-twin/patience
 */

/** How many frustrated turns a twin takes in one session before it leaves. */
export type PatienceStrikes = 2 | 3 | 4 | 5;

/** The percentile a twin's patience has when its record gives none: the middle of the norm. */
export const DEFAULT_PATIENCE = 0.5;

/** Whether a value is a percentile: a number from 0 to 1. */
export function isPercentile(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1;
}

/**
 * The strike count of a Patience percentile: 2 to 0.15, 3 to 0.30, 4 to
 * 0.70, and 5 above it. Each bound belongs to the band below it.
 *
 * @throws RangeError when `p` is not a number from 0 to 1.
 */
export function strikesFromPatience(p: number): PatienceStrikes {
  if (!isPercentile(p)) throw new RangeError(`patience is a percentile from 0 to 1, not ${String(p)}`);
  if (p <= 0.15) return 2;
  if (p <= 0.3) return 3;
  if (p <= 0.7) return 4;
  return 5;
}
