/**
 * The 20 Mini-IPIP items, four to a domain, numbered and keyed as in
 * Appendix B of Sibley et al. (2011). The items are in the public domain.
 *
 * Numbers 6, 12, 18 and 24 are missing on purpose: they are the four
 * Honesty-Humility items that make the list the Mini-IPIP6, and their
 * licence is not confirmed. The five domains are those of the Big Five,
 * so Neuroticism and Agreeableness here are not the HEXACO's Emotionality
 * and Agreeableness.
 *
 * Source: https://www.psychology.org.nz/journal-archive/SibleyIPIP.pdf
 *
 * @module paracosm/engine/conversation-twin/mini-ipip-20
 */

import { ACCURACY_7 } from './answer-scales.js';
import { SIBLEY_2011 } from './sources.js';
import type { Inventory, ItemKeying, TraitDomain, TraitItem } from './types.js';

const DOMAINS: readonly TraitDomain[] = [
  { id: 'extraversion', code: 'E', name: 'Extraversion' },
  { id: 'agreeableness', code: 'A', name: 'Agreeableness' },
  { id: 'conscientiousness', code: 'C', name: 'Conscientiousness' },
  { id: 'neuroticism', code: 'N', name: 'Neuroticism' },
  { id: 'openness', code: 'O', name: 'Openness to Experience' },
];

/** Printed number, domain, keying and text, in printed order. */
const ITEMS: readonly (readonly [number, string, ItemKeying, string])[] = [
  [1, 'extraversion', '+', 'Am the life of the party.'],
  [2, 'agreeableness', '+', "Sympathize with others' feelings."],
  [3, 'conscientiousness', '+', 'Get chores done right away.'],
  [4, 'neuroticism', '+', 'Have frequent mood swings.'],
  [5, 'openness', '+', 'Have a vivid imagination.'],
  [7, 'extraversion', '-', "Don't talk a lot."],
  [8, 'agreeableness', '-', "Am not interested in other people's problems."],
  [9, 'openness', '-', 'Have difficulty understanding abstract ideas.'],
  [10, 'conscientiousness', '+', 'Like order.'],
  [11, 'conscientiousness', '-', 'Make a mess of things.'],
  [13, 'openness', '-', 'Do not have a good imagination.'],
  [14, 'agreeableness', '+', "Feel others' emotions."],
  [15, 'neuroticism', '-', 'Am relaxed most of the time.'],
  [16, 'neuroticism', '+', 'Get upset easily.'],
  [17, 'neuroticism', '-', 'Seldom feel blue.'],
  [19, 'extraversion', '-', 'Keep in the background.'],
  [20, 'agreeableness', '-', 'Am not really interested in others.'],
  [21, 'openness', '-', 'Am not interested in abstract ideas.'],
  [22, 'conscientiousness', '-', 'Often forget to put things back in their proper place.'],
  [23, 'extraversion', '+', 'Talk to a lot of different people at parties.'],
];

/**
 * A short second inventory, rated 1 to 7 as its source prints it. A domain
 * is the mean of its four items after the minus-keyed ones are reversed.
 */
export const MINI_IPIP_20: Inventory = {
  id: 'mini-ipip-20',
  name: 'Mini-IPIP',
  source: SIBLEY_2011,
  scale: ACCURACY_7,
  domains: DOMAINS,
  facets: [],
  items: ITEMS.map(
    ([number, domain, keyed, text]): TraitItem => ({
      id: `mini-${String(number).padStart(2, '0')}`,
      text,
      scale: ACCURACY_7,
      source: { instrument: 'Mini-IPIP', item: String(number), ...SIBLEY_2011 },
      label: 'validated',
      adapted: false,
      licence: 'public domain',
      keyed,
      domain,
    }),
  ),
};
