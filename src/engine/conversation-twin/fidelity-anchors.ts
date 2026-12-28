/**
 * Published figures a trait fidelity report prints beside its own. They
 * are there for comparison. None of them is a pass mark: what passes is
 * the caller's to decide.
 *
 * No published figure was found for two of the report's checks, how often
 * a respondent agrees with both poles of a facet and how much of the
 * assigned spread its answers keep, so neither has an anchor.
 *
 * @module paracosm/engine/conversation-twin/fidelity-anchors
 */

import { CARPI_2026, SALECHA_2024, SERAPIO_GARCIA_2025, TOSATO_2025 } from './sources.js';
import type { PublishedAnchor } from './types.js';

/** The anchors, in the order a report prints its checks. */
export const FIDELITY_ANCHORS: readonly PublishedAnchor[] = [
  {
    statistic: 'alpha',
    value: 0.7,
    meaning: "Cronbach's alpha the source calls adequately reliable.",
    source: SALECHA_2024,
  },
  {
    statistic: 'spearmanRho',
    value: 0.8,
    meaning:
      'Average Spearman correlation between the level of one Big Five trait a model was prompted with and its ' +
      'inventory score: at least this in 11 of 12 models, one trait at a time.',
    source: SERAPIO_GARCIA_2025,
  },
  {
    statistic: 'convergentMinusDiscriminant',
    value: 0.4,
    meaning:
      'Average gap between convergent and discriminant correlations at which the source takes discriminant ' +
      'validity as shown.',
    source: SERAPIO_GARCIA_2025,
  },
  {
    statistic: 'desirabilitySkew',
    value: 1.22,
    meaning:
      "Average shift of one model's Big Five scores toward the desirable end when many items were asked at once, " +
      "in human standard deviations, with the item pool's usual keying.",
    source: SALECHA_2024,
  },
  {
    statistic: 'desirabilitySkew',
    value: 0.54,
    meaning: 'The same shift, in human standard deviations, when every item was reverse-keyed.',
    source: SALECHA_2024,
  },
  {
    statistic: 'structure',
    value: 0.37,
    meaning:
      'Correlation between the trait correlations of a human sample and those of answers one model gave as ' +
      'members of the same group, without personas.',
    source: CARPI_2026,
  },
  {
    statistic: 'structure',
    value: 0.08,
    meaning: 'The same comparison when the model answered as described individuals.',
    source: CARPI_2026,
  },
  {
    statistic: 'retest',
    value: 0.3,
    meaning:
      'Standard deviation of the answers to one question on a 5-point scale, over runs with the questions ' +
      'reordered or reworded, that models of 400 billion parameters and more exceed.',
    source: TOSATO_2025,
  },
];
