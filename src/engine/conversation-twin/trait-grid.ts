/**
 * Grids a pool of twins is drawn into: which traits stand out in which
 * twin, and how patient it is.
 *
 * @module paracosm/engine/conversation-twin/trait-grid
 */

import type { HexacoDomainId } from './types.js';

/** A range of percentiles, 0 to 1, both ends included. */
export interface PercentileRange {
  min: number;
  max: number;
}

/** One place in a grid: the ranges a profile must fall in to fill it. */
export interface TraitGridCell {
  /** Unique in the grid. An error about the cell names it. */
  id: string;
  /** By domain id. A domain left out takes any percentile. */
  traits: Readonly<Record<string, PercentileRange>>;
  /** Range of the Patience facet's percentile. Any, when left out. */
  patience?: PercentileRange;
}

/** The cells a sample fills, in order and over again. */
export interface TraitGrid {
  id: string;
  cells: readonly TraitGridCell[];
}

const LOW: PercentileRange = { min: 0, max: 0.3 };
const HIGH: PercentileRange = { min: 0.7, max: 1 };
/**
 * Between 0.35 and 0.65, short of both by the last decimal a percentile is
 * kept to: the cue translator reads 0.35 as low and 0.65 as high, and a
 * trait in the middle must print no cue.
 */
const MIDDLE: PercentileRange = { min: 0.3501, max: 0.6499 };
/** The lower half of the middle, where a friction-prone twin's Agreeableness lies when it is not low. */
const LOWER_MIDDLE: PercentileRange = { min: 0.3501, max: 0.5 };
const SHORT_PATIENCE: PercentileRange = { min: 0, max: 0.3 };
const LONGER_PATIENCE: PercentileRange = { min: 0.3001, max: 1 };

const TRAITS: readonly HexacoDomainId[] = [
  'honestyHumility', 'emotionality', 'extraversion', 'agreeableness', 'conscientiousness', 'openness',
];

type Pole = 'low' | 'high';

/** The two traits that stand out, with their poles, and whether the twin is friction-prone. */
const CELLS: readonly (readonly [HexacoDomainId, Pole, HexacoDomainId, Pole, 'friction' | 'steady'])[] = [
  ['honestyHumility', 'low', 'agreeableness', 'low', 'friction'],
  ['honestyHumility', 'high', 'agreeableness', 'high', 'steady'],
  ['extraversion', 'high', 'openness', 'high', 'friction'],
  ['emotionality', 'low', 'openness', 'high', 'steady'],
  ['honestyHumility', 'high', 'openness', 'low', 'friction'],
  ['emotionality', 'high', 'conscientiousness', 'low', 'steady'],
  ['emotionality', 'high', 'agreeableness', 'low', 'friction'],
  ['emotionality', 'low', 'agreeableness', 'high', 'steady'],
  ['honestyHumility', 'low', 'conscientiousness', 'low', 'friction'],
  ['extraversion', 'high', 'conscientiousness', 'high', 'steady'],
  ['emotionality', 'low', 'conscientiousness', 'high', 'friction'],
  ['extraversion', 'low', 'openness', 'low', 'steady'],
  ['extraversion', 'low', 'agreeableness', 'low', 'friction'],
  ['agreeableness', 'high', 'openness', 'high', 'steady'],
  ['honestyHumility', 'high', 'emotionality', 'high', 'friction'],
  ['honestyHumility', 'high', 'extraversion', 'low', 'steady'],
  ['extraversion', 'low', 'conscientiousness', 'low', 'friction'],
  ['conscientiousness', 'high', 'openness', 'low', 'steady'],
  ['emotionality', 'high', 'openness', 'low', 'friction'],
  ['honestyHumility', 'low', 'openness', 'high', 'steady'],
  ['agreeableness', 'low', 'conscientiousness', 'low', 'friction'],
  ['agreeableness', 'high', 'conscientiousness', 'high', 'steady'],
  ['honestyHumility', 'low', 'extraversion', 'high', 'friction'],
  ['emotionality', 'low', 'extraversion', 'high', 'steady'],
];

function cell([a, poleA, b, poleB, temper]: (typeof CELLS)[number]): TraitGridCell {
  const range = (pole: Pole) => (pole === 'low' ? LOW : HIGH);
  const traits: Record<string, PercentileRange> = {};
  for (const trait of TRAITS) {
    if (trait === a) traits[trait] = range(poleA);
    else if (trait === b) traits[trait] = range(poleB);
    else traits[trait] = trait === 'agreeableness' && temper === 'friction' ? LOWER_MIDDLE : MIDDLE;
  }
  return {
    id: `${a} ${poleA}, ${b} ${poleB}${temper === 'friction' ? ', short patience' : ''}`,
    traits,
    patience: temper === 'friction' ? SHORT_PATIENCE : LONGER_PATIENCE,
  };
}

/**
 * Twenty-four cells. In each, two traits stand out, at or below the 30th
 * percentile or at or above the 70th, and the other four lie between 0.35
 * and 0.65. Every trait is low in four cells and high in four. Every pair of
 * traits stands out together at least once, at the same pole when the norm
 * correlates them positively and at opposite poles when negatively.
 *
 * Twelve cells are friction-prone, with a Patience percentile of 0.30 at
 * most: the four with low Agreeableness, and eight whose Agreeableness does
 * not stand out and lies between 0.35 and 0.50. In no cell is Agreeableness
 * high and patience short.
 *
 * It is a constructed pool: half its people have less patience than 70% of
 * the norm. A sample of `n` fills the cells in order, so a pool has this
 * balance when `n` is a multiple of 24.
 */
export const DEFAULT_GRID_24: TraitGrid = { id: 'default-24', cells: CELLS.map(cell) };
