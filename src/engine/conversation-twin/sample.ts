/**
 * Trait profiles drawn from a published norm into the cells of a grid.
 *
 * A draw takes one z-score a domain from a normal distribution with the
 * norm's correlations (a Gaussian copula) and turns each into its
 * percentile. So each trait by itself is uniform from 0 to 1, and the traits
 * go together as they do in the norm. A cell takes the first draw that falls
 * in its ranges, so the traits it leaves in the middle keep the distribution
 * they have in people who fit the cell.
 *
 * @module paracosm/engine/conversation-twin/sample
 */

import { SeededRng } from '../core/rng.js';
import { hexacoModel } from '../traits/hexaco.js';
import { choleskyFactor } from './matrix.js';
import { EMOTIONALITY_SEX_DIFFERENCE_2009, normCorrelation } from './norm-tables.js';
import { normalCdf, normalQuantile } from './normal.js';
import type { PercentileRange, TraitGrid, TraitGridCell } from './trait-grid.js';
import type { ConversationTwin } from './twin-schema.js';
import type { NormTable } from './types.js';

/** Percentiles are whole numbers of these: four decimals, so a draw prints the same bytes everywhere. */
const STEPS = 10_000;

/**
 * Draws tried for one profile before its cell is given up. Under the 2007
 * norm the slowest cell of `DEFAULT_GRID_24` takes one draw in 3,500 or more,
 * and one in 5,200 or more when a sex is given, so only a grid of the
 * caller's own that asks for people the norm all but rules out reaches this.
 */
export const DEFAULT_MAX_TRIES = 1_000_000;

/** A sex a profile may state. It moves Emotionality alone. */
export type TwinSex = 'female' | 'male';

/** What {@link sampleTwinProfiles} is given. */
export interface SampleTwinProfilesOptions {
  /** How many profiles. A multiple of the grid's cells fills it evenly. */
  n: number;
  grid: TraitGrid;
  /** A norm of the IPIP-HEXACO with a correlation for every pair of domains. */
  norm: NormTable;
  seed: string;
  /**
   * One entry a profile. Where one names a sex, Emotionality moves by half of
   * `EMOTIONALITY_SEX_DIFFERENCE_2009.d`, up for women and down for men,
   * before it becomes a percentile. The norm stays the one of both.
   */
  sex?: readonly (TwinSex | undefined)[];
  /** Draws tried for one profile. {@link DEFAULT_MAX_TRIES} when left out. */
  maxTries?: number;
}

/** One drawn profile. Its fields go into a twin's record under the same names. */
export interface TraitProfileDraw {
  /** Percentiles by domain id, for `subject.personality`. */
  personality: Record<string, number>;
  /** The Patience facet's percentile, for the twin's `facets`. */
  facets: { patience: number };
  /** The norm, and the seed and index that give this profile again. */
  traitScale: ConversationTwin['traitScale'] & { draw: { seed: string; index: number } };
  /** Id of the grid cell the profile fills. */
  cell: string;
  sex?: TwinSex;
  /** Draws it took, this one counted. */
  tries: number;
}

/**
 * The z-score of a percentile. A percentile of 0 or 1 counts as the nearest
 * one a draw can have, 0.0001 or 0.9999, which is 3.72 standard deviations out.
 */
export function zOfPercentile(percentile: number): number {
  return normalQuantile(Math.min(1 - 1 / STEPS, Math.max(1 / STEPS, percentile)));
}

/** The percentile of a z-score in steps, from 1 to one short of the whole, so no percentile is 0 or 1. */
function stepOf(z: number): number {
  return Math.min(STEPS - 1, Math.max(1, Math.round(normalCdf(z) * STEPS)));
}

/** A range in steps. */
interface StepRange {
  low: number;
  high: number;
}

const ANY: StepRange = { low: 1, high: STEPS - 1 };

/** The steps inside a range, both ends included; undefined when there are none. */
function stepsIn(range: PercentileRange | undefined): StepRange | undefined {
  if (!range) return ANY;
  // The slack takes up the rounding of a decimal times STEPS and no more.
  const low = Math.max(ANY.low, Math.ceil(range.min * STEPS - 1e-6));
  const high = Math.min(ANY.high, Math.floor(range.max * STEPS + 1e-6));
  return low <= high ? { low, high } : undefined;
}

/** A cell ready to be drawn into: a range for every domain, in the norm's order. */
interface ReadyCell {
  id: string;
  traits: readonly StepRange[];
  patience: StepRange;
}

function readyCell(cell: TraitGridCell, grid: TraitGrid, domains: readonly string[]): ReadyCell {
  const where = `grid "${grid.id}", cell "${cell.id}"`;
  const steps = (name: string, range: PercentileRange | undefined): StepRange => {
    if (range && !(range.min >= 0 && range.max <= 1)) {
      throw new RangeError(`${where}: the range of ${name} must lie between 0 and 1, not ${range.min} to ${range.max}`);
    }
    const found = stepsIn(range);
    if (!found) throw new Error(`${where}: the range of ${name} holds no percentile`);
    return found;
  };
  for (const trait of Object.keys(cell.traits)) {
    if (!domains.includes(trait)) throw new Error(`${where}: the norm has no domain ${trait}`);
  }
  return {
    id: cell.id,
    traits: domains.map((domain) => steps(domain, cell.traits[domain])),
    patience: steps('patience', cell.patience),
  };
}

/** The norm's domains in its order, which must be the six a twin's personality has. */
function hexacoDomains(norm: NormTable): string[] {
  const domains = Object.keys(norm.domains);
  const six = hexacoModel.axes.map((axis) => axis.id);
  const wrong = [
    ...six.filter((id) => !domains.includes(id)).map((id) => `lacks ${id}`),
    ...domains.filter((id) => !six.includes(id)).map((id) => `has ${id}`),
  ];
  if (wrong.length > 0) throw new Error(`norm "${norm.id}" must have the six HEXACO domains and no other: it ${wrong.join(', ')}`);
  return domains;
}

/** The triangular factor of the norm's correlations, which makes independent z-scores go together. */
function copulaFactor(norm: NormTable, domains: readonly string[]): number[][] {
  const matrix = domains.map((a) => domains.map((b) => {
    if (a === b) return 1;
    const r = normCorrelation(norm, a, b);
    if (r === undefined) throw new Error(`norm "${norm.id}" has no correlation of ${a} and ${b}, and a draw needs every pair`);
    return r;
  }));
  const factor = choleskyFactor(matrix);
  if (!factor) {
    throw new Error(`the correlations of norm "${norm.id}" are not positive definite: no set of people can have them all`);
  }
  return factor;
}

/** Independent z-scores, two from each pair of random numbers (Box and Muller). May hold one more than `count`. */
function independentZ(rng: SeededRng, count: number): number[] {
  const out: number[] = [];
  while (out.length < count) {
    const radius = Math.sqrt(-2 * Math.log(1 - rng.next()));
    const angle = 2 * Math.PI * rng.next();
    out.push(radius * Math.cos(angle), radius * Math.sin(angle));
  }
  return out;
}

/** The percentiles of one draw, in steps; undefined at the first that falls outside its range. */
function drawInto(
  ranges: readonly StepRange[], factor: readonly (readonly number[])[], shifts: readonly number[], rng: SeededRng,
): number[] | undefined {
  const independent = independentZ(rng, ranges.length);
  const steps: number[] = [];
  for (let i = 0; i < ranges.length; i++) {
    let z = shifts[i];
    for (let k = 0; k <= i; k++) z += factor[i][k] * independent[k];
    const step = stepOf(z);
    if (step < ranges[i].low || step > ranges[i].high) return undefined;
    steps.push(step);
  }
  return steps;
}

/**
 * Draw `n` trait profiles from a norm. Profile `i` fills the grid's cell `i`,
 * counted over again past the last, and has a stream of random numbers of its
 * own. So it depends on the seed and `i` and on nothing drawn before it: the
 * same call gives the same bytes, and a longer sample starts with the shorter
 * one.
 *
 * The Patience percentile is drawn evenly from the cell's range. Its
 * correlation with the domains is not in the norm table, so inside the range
 * it does not follow them.
 *
 * @throws Error when a cell takes no draw within `maxTries`, naming the cell;
 * when a cell's range is empty or names a domain the norm lacks; and when the
 * norm lacks a domain or a correlation, or its correlations are not positive
 * definite.
 * @throws RangeError when `n` or `maxTries` is no whole number above 0, when
 * `sex` has another length or an entry it does not take, and when a cell's
 * range leaves 0 to 1.
 */
export function sampleTwinProfiles(opts: SampleTwinProfilesOptions): TraitProfileDraw[] {
  const { n, grid, norm, seed, sex, maxTries = DEFAULT_MAX_TRIES } = opts;
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`n must be a whole number above 0, not ${n}`);
  if (!Number.isInteger(maxTries) || maxTries < 1) throw new RangeError(`maxTries must be a whole number above 0, not ${maxTries}`);
  if (sex && sex.length !== n) throw new RangeError(`sex has ${sex.length} entries for ${n} profiles`);
  const unknownSex = sex?.findIndex((entry) => entry !== undefined && entry !== 'female' && entry !== 'male') ?? -1;
  if (unknownSex >= 0) throw new RangeError(`sex[${unknownSex}] must be 'female', 'male' or undefined, not ${String(sex?.[unknownSex])}`);
  if (grid.cells.length === 0) throw new Error(`grid "${grid.id}" has no cells`);
  const { instrument } = norm;
  if (instrument !== 'ipip-hexaco-240') {
    throw new Error(`norm "${norm.id}" is of ${instrument}; profiles are percentiles of ipip-hexaco-240`);
  }
  const domains = hexacoDomains(norm);
  const factor = copulaFactor(norm, domains);
  const cells = grid.cells.map((cell) => readyCell(cell, grid, domains));

  return Array.from({ length: n }, (_, index): TraitProfileDraw => {
    const cell = cells[index % cells.length];
    const stated = sex?.[index];
    const { trait, d } = EMOTIONALITY_SEX_DIFFERENCE_2009;
    const shift = stated === undefined ? 0 : stated === 'female' ? d / 2 : -d / 2;
    const shifts = domains.map((domain) => (domain === trait ? shift : 0));
    const rng = SeededRng.forDraw(0, index, seed, 'conversation-twin-profile');
    for (let tries = 1; tries <= maxTries; tries++) {
      const steps = drawInto(cell.traits, factor, shifts, rng);
      if (!steps) continue;
      return {
        personality: Object.fromEntries(domains.map((domain, i) => [domain, steps[i] / STEPS])),
        facets: { patience: rng.int(cell.patience.low, cell.patience.high) / STEPS },
        traitScale: { kind: 'percentile', instrument, norm: norm.id, draw: { seed, index } },
        cell: cell.id,
        ...(stated ? { sex: stated } : {}),
        tries,
      };
    }
    throw new Error(
      `cell "${cell.id}" of grid "${grid.id}" could not be filled: none of ${maxTries} draws for profile ${index} fell in its ranges`,
    );
  });
}
