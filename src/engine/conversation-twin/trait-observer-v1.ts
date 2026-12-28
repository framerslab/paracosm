/**
 * The observer form: 24 IPIP-HEXACO items turned to the third person, four
 * per domain and two keyed each way, for a rater who has read a person's
 * messages. The choice of these 24, and rating them from messages, have no
 * published validation.
 *
 * @module paracosm/engine/conversation-twin/trait-observer-v1
 */

import { ACCURACY_5 } from './answer-scales.js';
import { HEXACO_DOMAINS, IPIP_HEXACO_240 } from './ipip-hexaco-240.js';
import { IPIP_HEXACO_KEY } from './sources.js';
import type { Inventory, TraitItem } from './types.js';

/** Id of the first-person item, and its text in the third person, in asking order. */
const TURNED: readonly (readonly [string, string])[] = [
  ['H-Sinc-01', "Doesn't pretend to be more than they are."],
  ['E-Anxi-02', 'Worries about things.'],
  ['X-Expr-01', 'Talks a lot.'],
  ['A-Pati-03', 'Is usually a patient person.'],
  ['C-Perf-01', 'Pays attention to details.'],
  ['O-Crea-04', 'Is full of ideas.'],
  ['H-Sinc-02', 'Uses flattery to get ahead.'],
  ['E-Anxi-09', 'Remains calm under pressure.'],
  ['X-Expr-08', 'Says little.'],
  ['A-Pati-08', 'Gets irritated easily.'],
  ['C-Prud-04', 'Jumps into things without thinking.'],
  ['O-Inqu-10', 'Will not probe deeply into a subject.'],
  ['H-Mode-02', 'Sees themselves as an average person.'],
  ['E-Depe-01', 'Needs reassurance.'],
  ['X-Soci-03', 'Loves to chat.'],
  ['A-Forg-03', 'Is inclined to forgive others.'],
  ['C-Prud-02', 'Makes plans and sticks to them.'],
  ['O-Inqu-03', 'Enjoys intellectual games.'],
  ['H-Mode-10', 'Boasts about their virtues.'],
  ['E-Sent-10', 'Seldom gets emotional.'],
  ['X-Soci-10', 'Keeps others at a distance.'],
  ['A-Gent-06', 'Is quick to judge others.'],
  ['C-Dili-06', 'Does just enough work to get by.'],
  ['O-Unco-08', 'Likes to be viewed as proper and conventional.'],
];

/** The form's item for one first-person item, with that item's domain, facet and keying. */
function observerItem([from, text]: readonly [string, string], index: number): TraitItem {
  const original = IPIP_HEXACO_240.items.find((item) => item.id === from);
  if (!original) throw new Error(`trait-observer-v1: no IPIP-HEXACO item ${from}`);
  return {
    ...original,
    id: `obs-${String(index + 1).padStart(2, '0')}`,
    text,
    source: { ...original.source, wording: original.text },
    adapted: 'Turned from the first person to the third.',
    from,
  };
}

/** A domain is the mean of its four items after the minus-keyed ones are reversed. */
export const TRAIT_OBSERVER_V1: Inventory = {
  id: 'trait-observer-v1',
  name: 'IPIP-HEXACO observer form, 24 items',
  source: IPIP_HEXACO_KEY,
  scale: ACCURACY_5,
  domains: HEXACO_DOMAINS,
  facets: [],
  items: TURNED.map(observerItem),
};
