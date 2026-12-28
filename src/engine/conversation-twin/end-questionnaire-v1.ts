/**
 * The questionnaire asked once, after the last session, about every
 * conversation taken together.
 *
 * Two ids of its numbering are not used: `E2` and `E3` stood for scales
 * whose licence rules them out.
 *
 * @module paracosm/engine/conversation-twin/end-questionnaire-v1
 */

import { AGREEMENT_5, AGREEMENT_7 } from './answer-scales.js';
import {
  busSource,
  continuanceSource,
  ownWording,
  petsSource,
  plusKeyed,
  presenceSource,
  satisfactionItems,
} from './questionnaire-items.js';
import { BORSCI_SCHMETTOW_2024 } from './sources.js';
import type { Item, Questionnaire } from './types.js';

/** BUS-11 items 3 to 9: number, wording here, wording there. */
const BUS_ITEMS: readonly (readonly [number, string, string])[] = [
  [3, 'Communicating with [Name] was clear.', 'Communicating with the chatbot was clear'],
  [4, '[Name] was able to keep track of context.', 'The chatbot was able to keep track of context'],
  [5, "[Name]'s responses were easy to understand.", "The chatbot's responses were easy to understand"],
  [
    6,
    'I find that [Name] understands what I want and helps me achieve my goal.',
    'I find that the chatbot understands what I want and helps me achieve my goal',
  ],
  [
    7,
    '[Name] gives me the appropriate amount of information.',
    'The chatbot gives me the appropriate amount of information',
  ],
  [8, '[Name] only gives me the information I need.', 'The chatbot only gives me the information I need'],
  [
    9,
    "I feel like [Name]'s responses were accurate.",
    "I feel like the chatbot's responses were accurate",
  ],
];

/**
 * PETS items: code, wording here, wording there. `U` items are about being
 * understood and `E` items about empathy. `E3` ("expressed emotions") rates
 * the agent's manner and `E6` presumes an emotional situation, so neither
 * is asked of every conversation.
 */
const PETS_ITEMS: readonly (readonly [string, string, string])[] = [
  ['U1', '[Name] understood my goals.', 'The system understood my goals.'],
  ['U2', '[Name] understood my needs.', 'The system understood my needs.'],
  ['U3', 'I trusted [Name].', 'I trusted the system.'],
  ['U4', '[Name] understood my intentions.', 'The system understood my intentions.'],
  ['E1', '[Name] considered my mental state.', 'The system considered my mental state.'],
  ['E2', '[Name] seemed emotionally intelligent.', 'The system seemed emotionally intelligent.'],
  ['E4', '[Name] sympathized with me.', 'The system sympathized with me.'],
  ['E5', '[Name] showed interest in me.', 'The system showed interest in me.'],
];

/** The five facets of the social presence scale, in printed order. */
const PRESENCE_FACETS: readonly string[] = [
  'human contact',
  'personalness',
  'sociability',
  'human warmth',
  'human sensitivity',
];

/** Continuance items: code, wording here, wording there. */
const CONTINUANCE_ITEMS: readonly (readonly [string, string, string])[] = [
  [
    'CI1',
    'I intend to keep talking to [Name] rather than stop.',
    'I intend to continue using BLS rather than discontinue it use.',
  ],
  [
    'CI2',
    'My intention is to keep talking to [Name] rather than use any alternative.',
    'My intentions are to continue using BLS than use any alternative means.',
  ],
  [
    'CI3',
    'If I could, I would like to keep talking to [Name] as much as possible.',
    'If I could, I would like to continue using BLS as much as possible.',
  ],
];

const SATISFACTION_IDS = ['E6-SAT1', 'E6-SAT2', 'E6-SAT3', 'E6-SAT4'] as const;

const ITEMS: readonly Item[] = [
  ...BUS_ITEMS.map(
    ([number, text, wording]): Item => ({
      id: `E1-${number}`,
      text,
      scale: AGREEMENT_5,
      source: busSource(number, wording),
      label: 'validated',
      adapted: "The chatbot becomes the agent's name; asked about every conversation taken together.",
      licence: 'CC BY 4.0',
      keyed: '+',
    }),
  ),
  ...PETS_ITEMS.map(
    ([code, text, wording]): Item => ({
      id: `E4-${code}`,
      text,
      scale: AGREEMENT_7,
      source: petsSource(code, wording),
      label: 'validated',
      adapted:
        "The system becomes the agent's name; the 101-point slider becomes 7 points; asked about every " +
        'conversation taken together.',
      licence: 'CC BY 4.0',
      keyed: '+',
    }),
  ),
  ...PRESENCE_FACETS.map(
    (facet, index): Item => ({
      id: `E5-SP${index + 1}`,
      text: `There was a sense of ${facet} in my conversations with [Name].`,
      scale: AGREEMENT_7,
      source: presenceSource(`SP${index + 1}`, `There is a sense of ${facet} in the Website`),
      label: 'validated',
      adapted:
        'The website becomes the conversations with the agent; the present becomes the past; the scale runs ' +
        'from strongly disagree to strongly agree.',
      licence: 'cited; permission not confirmed',
      keyed: '+',
    }),
  ),
  ...CONTINUANCE_ITEMS.map(
    ([code, text, wording]): Item => ({
      id: `E6-${code}`,
      text,
      scale: AGREEMENT_7,
      source: continuanceSource(code, wording),
      label: 'validated',
      adapted: "Using a system becomes talking to the agent, by the agent's name, in plain wording.",
      licence: 'cited; permission not confirmed',
      keyed: '+',
    }),
  ),
  ...satisfactionItems(
    SATISFACTION_IDS,
    'How do you feel about your conversations with [Name] as a whole?',
    'The overall experience of using a system becomes the conversations with the agent as a whole.',
  ),
  {
    id: 'E7',
    text: 'Across our conversations, [Name] remembered what mattered to me.',
    scale: AGREEMENT_7,
    source: ownWording(
      'Written for this questionnaire. No published item on memory across conversations was found.',
    ),
    label: 'ad hoc',
    adapted: false,
    licence: 'own wording',
    keyed: '+',
  },
  {
    id: 'E8',
    text: '[Name] stayed the same character from our first conversation to our last.',
    scale: AGREEMENT_7,
    source: ownWording('Written for this questionnaire. No published item on a steady character was found.'),
    label: 'ad hoc',
    adapted: false,
    licence: 'own wording',
    keyed: '+',
  },
  {
    id: 'E9',
    text: 'I feel a bond with [Name].',
    scale: AGREEMENT_7,
    source: ownWording(
      'Written for this questionnaire. The construct is the bond of the working alliance; no wording of the ' +
        'Working Alliance Inventory is used.',
    ),
    label: 'ad hoc',
    adapted: false,
    licence: 'own wording',
    keyed: '+',
  },
];

/** Ids of the items whose id starts with a prefix, in order. */
function idsOf(prefix: string): string[] {
  return ITEMS.map((item) => item.id).filter((id) => id.startsWith(prefix));
}

/**
 * The end questionnaire. `E1` keeps the BUS-11's own five points and its
 * published conversion: the mean divided by 5, times 100. On answers of 1
 * to 5 that runs from 20 to 100. The paper converts each factor by itself and
 * averages the percentages; `E1` converts one mean over the seven items of two
 * factors, so it is not a score the paper gives.
 */
export const END_QUESTIONNAIRE_V1: Questionnaire = {
  id: 'end-v1',
  name: 'End questionnaire',
  before: [],
  items: ITEMS,
  scales: [
    {
      id: 'E1',
      name: 'Functional conversation (BUS-11 items 3 to 9)',
      min: 1,
      max: 5,
      items: plusKeyed(idsOf('E1-')),
      percent: { divisor: 5, source: BORSCI_SCHMETTOW_2024 },
    },
    { id: 'E4-understanding', name: 'Understanding and trust (PETS)', min: 1, max: 7, items: plusKeyed(idsOf('E4-U')) },
    {
      id: 'E4-empathy',
      name: 'Emotional responsiveness (PETS, 4 of 6 items)',
      min: 1,
      max: 7,
      items: plusKeyed(idsOf('E4-E')),
    },
    { id: 'E5', name: 'Social presence', min: 1, max: 7, items: plusKeyed(idsOf('E5-')) },
    { id: 'E6-continuance', name: 'Intention to continue', min: 1, max: 7, items: plusKeyed(idsOf('E6-CI')) },
    { id: 'E6-satisfaction', name: 'Satisfaction', min: 1, max: 7, items: plusKeyed(SATISFACTION_IDS) },
  ],
  changes: [],
};
