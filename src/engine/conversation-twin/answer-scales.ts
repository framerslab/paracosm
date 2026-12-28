/**
 * The answer scales the item banks share.
 *
 * @module paracosm/engine/conversation-twin/answer-scales
 */

import type { RatingScale, TextScale } from './types.js';

/**
 * The five-point accuracy scale of the International Personality Item Pool,
 * worded as on its sample questionnaire
 * (https://ipip.ori.org/new_ipip-50-item-scale.htm).
 */
export const ACCURACY_5: RatingScale = {
  kind: 'rating',
  min: 1,
  max: 5,
  anchors: {
    1: 'very inaccurate',
    2: 'moderately inaccurate',
    3: 'neither accurate nor inaccurate',
    4: 'moderately accurate',
    5: 'very accurate',
  },
};

/** The seven-point accuracy scale Sibley et al. (2011) print, worded at its ends only. */
export const ACCURACY_7: RatingScale = {
  kind: 'rating',
  min: 1,
  max: 7,
  anchors: { 1: 'very inaccurate', 7: 'very accurate' },
};

/** The agreement scale of the after-session questionnaire. */
export const AGREEMENT_7: RatingScale = {
  kind: 'rating',
  min: 1,
  max: 7,
  anchors: { 1: 'strongly disagree', 4: 'neither agree nor disagree', 7: 'strongly agree' },
};

/**
 * The five-point agreement scale the BUS-11 is published with. Its paper
 * prints the ends both ways round; this is the direction of its Table 1,
 * where a higher answer agrees more.
 */
export const AGREEMENT_5: RatingScale = {
  kind: 'rating',
  min: 1,
  max: 5,
  anchors: { 1: 'strongly disagree', 5: 'strongly agree' },
};

/** How a person feels at one moment, asked before and after a session. */
export const FEELING_9: RatingScale = {
  kind: 'rating',
  min: 1,
  max: 9,
  anchors: { 1: 'very unpleasant', 9: 'very pleasant' },
};

/** How strongly a feeling was present. */
export const STRENGTH_5: RatingScale = {
  kind: 'rating',
  min: 1,
  max: 5,
  anchors: { 1: 'not at all', 5: 'very much' },
};

/** One sentence in the respondent's own words. */
export const ONE_SENTENCE: TextScale = { kind: 'text', maxSentences: 1 };
