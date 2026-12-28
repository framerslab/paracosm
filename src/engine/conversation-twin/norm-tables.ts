/**
 * Published norms for the two trait inventories, and the one difference
 * between women and men the profile sampler uses. Every figure is copied
 * from the table named beside it.
 *
 * @module paracosm/engine/conversation-twin/norm-tables
 */

import { ASHTON_LEE_2009, ASHTON_LEE_GOLDBERG_2007, SIBLEY_2011 } from './sources.js';
import type { NormTable, SexDifference } from './types.js';

/**
 * IPIP-HEXACO norms of the Eugene-Springfield Community Sample (Ashton,
 * Lee and Goldberg 2007): means and standard deviations from Table 1,
 * reliabilities and mean inter-item correlations from Table 2, the 15
 * domain correlations from Table 3. The `patience` facet is the
 * Agreeableness: Patience scale a twin's patience is a percentile on.
 *
 * The figures describe one sample of 411 adults in one American community,
 * who answered the items at several times between 1994 and 2003.
 */
export const IPIP_HEXACO_NORM_2007: NormTable = {
  id: 'ipip-hexaco-community-2007',
  instrument: 'ipip-hexaco-240',
  source: ASHTON_LEE_GOLDBERG_2007,
  tables: { descriptives: 'Table 1', reliability: 'Table 2', correlations: 'Table 3' },
  sample: { description: 'Eugene-Springfield Community Sample, adults, United States', n: 411 },
  scale: { min: 1, max: 5 },
  domains: {
    honestyHumility: { mean: 3.85, sd: 0.45, alpha: 0.88, meanInterItemR: 0.16 },
    emotionality: { mean: 3.17, sd: 0.46, alpha: 0.88, meanInterItemR: 0.16 },
    extraversion: { mean: 3.33, sd: 0.57, alpha: 0.92, meanInterItemR: 0.23 },
    agreeableness: { mean: 3.54, sd: 0.51, alpha: 0.92, meanInterItemR: 0.22 },
    conscientiousness: { mean: 3.82, sd: 0.48, alpha: 0.91, meanInterItemR: 0.21 },
    openness: { mean: 3.41, sd: 0.52, alpha: 0.91, meanInterItemR: 0.21 },
  },
  facets: {
    sincerity: { mean: 3.96, sd: 0.59, alpha: 0.78, meanInterItemR: 0.26 },
    fairness: { mean: 4.32, sd: 0.54, alpha: 0.76, meanInterItemR: 0.26 },
    greedAvoidance: { mean: 3.57, sd: 0.59, alpha: 0.69, meanInterItemR: 0.24 },
    modesty: { mean: 3.55, sd: 0.69, alpha: 0.8, meanInterItemR: 0.29 },
    fearfulness: { mean: 3.21, sd: 0.73, alpha: 0.84, meanInterItemR: 0.36 },
    anxiety: { mean: 2.68, sd: 0.72, alpha: 0.84, meanInterItemR: 0.33 },
    dependence: { mean: 3.07, sd: 0.55, alpha: 0.73, meanInterItemR: 0.21 },
    sentimentality: { mean: 3.7, sd: 0.64, alpha: 0.79, meanInterItemR: 0.28 },
    expressiveness: { mean: 2.86, sd: 0.74, alpha: 0.84, meanInterItemR: 0.34 },
    socialBoldness: { mean: 3.3, sd: 0.79, alpha: 0.86, meanInterItemR: 0.39 },
    sociability: { mean: 3.45, sd: 0.75, alpha: 0.85, meanInterItemR: 0.36 },
    liveliness: { mean: 3.69, sd: 0.65, alpha: 0.82, meanInterItemR: 0.31 },
    forgiveness: { mean: 3.66, sd: 0.59, alpha: 0.79, meanInterItemR: 0.28 },
    gentleness: { mean: 3.68, sd: 0.59, alpha: 0.79, meanInterItemR: 0.28 },
    flexibility: { mean: 3.27, sd: 0.54, alpha: 0.72, meanInterItemR: 0.2 },
    patience: { mean: 3.53, sd: 0.77, alpha: 0.88, meanInterItemR: 0.42 },
    organization: { mean: 3.78, sd: 0.72, alpha: 0.85, meanInterItemR: 0.37 },
    diligence: { mean: 4.01, sd: 0.58, alpha: 0.81, meanInterItemR: 0.31 },
    perfectionism: { mean: 3.68, sd: 0.59, alpha: 0.8, meanInterItemR: 0.3 },
    prudence: { mean: 3.8, sd: 0.58, alpha: 0.8, meanInterItemR: 0.29 },
    aestheticAppreciation: { mean: 3.64, sd: 0.72, alpha: 0.83, meanInterItemR: 0.34 },
    inquisitiveness: { mean: 3.6, sd: 0.66, alpha: 0.78, meanInterItemR: 0.26 },
    creativity: { mean: 3.7, sd: 0.66, alpha: 0.84, meanInterItemR: 0.36 },
    unconventionality: { mean: 2.71, sd: 0.71, alpha: 0.84, meanInterItemR: 0.34 },
  },
  correlations: [
    { a: 'honestyHumility', b: 'emotionality', r: 0.1 },
    { a: 'honestyHumility', b: 'extraversion', r: -0.24 },
    { a: 'honestyHumility', b: 'agreeableness', r: 0.41 },
    { a: 'honestyHumility', b: 'conscientiousness', r: 0.17 },
    { a: 'honestyHumility', b: 'openness', r: -0.19 },
    { a: 'emotionality', b: 'extraversion', r: -0.13 },
    { a: 'emotionality', b: 'agreeableness', r: -0.24 },
    { a: 'emotionality', b: 'conscientiousness', r: -0.1 },
    { a: 'emotionality', b: 'openness', r: -0.18 },
    { a: 'extraversion', b: 'agreeableness', r: 0.14 },
    { a: 'extraversion', b: 'conscientiousness', r: 0.18 },
    { a: 'extraversion', b: 'openness', r: 0.34 },
    { a: 'agreeableness', b: 'conscientiousness', r: 0.05 },
    { a: 'agreeableness', b: 'openness', r: 0.04 },
    { a: 'conscientiousness', b: 'openness', r: 0 },
  ],
};

/**
 * Mini-IPIP norms from Appendix A of Sibley et al. (2011), the "Overall"
 * row of the NZ European sample, the largest group the paper tabulates.
 * The paper prints no correlations between scale scores. Those in its
 * Figure 1 are between the latent factors of a six-factor model, so they are
 * left out here.
 */
export const MINI_IPIP_NORM_2011: NormTable = {
  id: 'mini-ipip-nz-european-2011',
  instrument: 'mini-ipip-20',
  source: SIBLEY_2011,
  tables: { descriptives: 'Appendix A' },
  sample: { description: 'NZ European women and men aged 18 and over, New Zealand', n: 4020 },
  scale: { min: 1, max: 7 },
  domains: {
    extraversion: { mean: 4.04, sd: 1.17 },
    agreeableness: { mean: 5.3, sd: 0.98 },
    conscientiousness: { mean: 5.1, sd: 1.07 },
    neuroticism: { mean: 3.42, sd: 1.11 },
    openness: { mean: 4.81, sd: 1.12 },
  },
  facets: {},
  correlations: [],
};

/**
 * How far women and men differ on Emotionality, for a draw that names a
 * sex. The IPIP-HEXACO paper prints no figures by sex, so this one comes
 * from the HEXACO-60, answered in the same Eugene-Springfield community:
 * a stated choice, on a different instrument for the same construct.
 */
export const EMOTIONALITY_SEX_DIFFERENCE_2009: SexDifference = {
  trait: 'emotionality',
  instrument: 'HEXACO-60',
  source: ASHTON_LEE_2009,
  table: 'Table 2',
  sample: 'Community sample, Eugene-Springfield, Oregon',
  women: { mean: 3.37, sd: 0.54, n: 413 },
  men: { mean: 2.87, sd: 0.49, n: 321 },
  d: 0.96,
};

/** The norm's correlation of two domains, in either order. Undefined when the source prints none. */
export function normCorrelation(norm: NormTable, a: string, b: string): number | undefined {
  return norm.correlations.find((pair) => (pair.a === a && pair.b === b) || (pair.a === b && pair.b === a))?.r;
}
