/**
 * The questionnaire about one session: one question before it, and the
 * set asked after it. Each item says which published item it comes from,
 * what was changed and under which licence it stands here.
 *
 * @module paracosm/engine/conversation-twin/session-questionnaire-v1
 */

import { AGREEMENT_7, FEELING_9, ONE_SENTENCE, STRENGTH_5 } from './answer-scales.js';
import {
  busSource,
  continuanceSource,
  ownWording,
  petsSource,
  plusKeyed,
  presenceSource,
  satisfactionItems,
} from './questionnaire-items.js';
import { BRADLEY_LANG_1994, DEJONCKHEERE_2022, EFFORT_SCORE, HOLMES_2019, LEWIS_2013, WALKER_2000 } from './sources.js';
import type { Item, Questionnaire } from './types.js';

/** The question asked before and again after a session, word for word the same. */
function feelingItem(id: 'S0' | 'S15'): Item {
  return {
    id,
    text: 'How do you feel right now?',
    scale: FEELING_9,
    source: {
      instrument: 'Self-Assessment Manikin',
      item: 'pleasure',
      wording: 'No words: pictures from a smiling, happy figure to a frowning, unhappy figure.',
      ...BRADLEY_LANG_1994,
    },
    label: 'validated',
    adapted:
      'The pictures become a question with words at both ends. The nine points are those of the paper ' +
      'version; here 9 is the pleasant end.',
    licence: 'cited; permission not confirmed',
    keyed: '+',
  };
}

const SATISFACTION_IDS = ['S1a', 'S1b', 'S1c', 'S1d'] as const;

/** Items asked after a session, in the order of their ids. */
const AFTER: readonly Item[] = [
  ...satisfactionItems(
    SATISFACTION_IDS,
    'How do you feel about this conversation?',
    'The overall experience of using a system becomes this conversation.',
  ),
  {
    id: 'S2',
    text: '[Name] kept track of what I told it, including in our earlier conversations.',
    scale: AGREEMENT_7,
    source: busSource(4, 'The chatbot was able to keep track of context'),
    label: 'validated',
    adapted:
      "The chatbot becomes the agent's name; being able to keep track becomes having kept track; context becomes " +
      'what the person told it; earlier conversations are added to the time frame; 5 points become 7.',
    licence: 'CC BY 4.0',
    keyed: '+',
  },
  {
    id: 'S3',
    text: '[Name] behaved as I expect it to.',
    scale: AGREEMENT_7,
    source: {
      instrument: 'PARADISE user satisfaction survey',
      item: 'Expected Behavior',
      wording: 'Did the system work the way you expected him to in this conversation?',
      ...WALKER_2000,
    },
    label: 'published',
    adapted: "The question becomes a statement to agree with; the system becomes the agent's name.",
    licence: 'cited; permission not confirmed',
    keyed: '+',
  },
  {
    id: 'S4',
    text: '[Name] understood what I needed today.',
    scale: AGREEMENT_7,
    source: petsSource('U2', 'The system understood my needs.'),
    label: 'validated',
    adapted:
      "The system becomes the agent's name; needs become what the person needed today; the 101-point slider " +
      'becomes 7 points.',
    licence: 'CC BY 4.0',
    keyed: '+',
  },
  {
    id: 'S5',
    text: '[Name] showed interest in me.',
    scale: AGREEMENT_7,
    source: petsSource('E5', 'The system showed interest in me.'),
    label: 'validated',
    adapted: "The system becomes the agent's name; the 101-point slider becomes 7 points.",
    licence: 'CC BY 4.0',
    keyed: '+',
  },
  {
    id: 'S6',
    text: '[Name] gave me what I needed.',
    scale: AGREEMENT_7,
    source: {
      instrument: 'UMUX-LITE',
      item: '1',
      wording: "This system's capabilities meet my requirements.",
      ...LEWIS_2013,
    },
    label: 'validated',
    adapted:
      "Reworded throughout: a system's capabilities meeting requirements becomes the agent giving the person " +
      'what they needed.',
    licence: 'cited; permission not confirmed',
    keyed: '+',
  },
  {
    id: 'S7',
    text: '[Name] made it easy to get what I came for.',
    scale: AGREEMENT_7,
    source: {
      instrument: 'Customer Effort Score, agreement form',
      wording: 'The company made it easy for me to handle my issue',
      ...EFFORT_SCORE,
    },
    label: 'published',
    adapted: "The company becomes the agent's name; handling an issue becomes getting what the person came for.",
    licence: 'cited; permission not confirmed',
    keyed: '+',
  },
  {
    id: 'S8r',
    text: '[Name] seemed too robotic.',
    scale: AGREEMENT_7,
    source: { instrument: 'CUQ', item: '2', wording: 'The chatbot seemed too robotic', ...HOLMES_2019 },
    label: 'published',
    adapted: "The chatbot becomes the agent's name; 5 points become 7.",
    licence: 'cited; permission not confirmed',
    keyed: '-',
  },
  {
    id: 'S9r',
    text: '[Name] misunderstood a lot of what I said.',
    scale: AGREEMENT_7,
    source: {
      instrument: 'CUQ',
      item: '10',
      wording: 'The chatbot failed to recognise a lot of my inputs',
      ...HOLMES_2019,
    },
    label: 'published',
    adapted:
      "The chatbot becomes the agent's name; failing to recognise inputs becomes misunderstanding what the " +
      'person said; 5 points become 7.',
    licence: 'cited; permission not confirmed',
    keyed: '-',
  },
  {
    id: 'S10r',
    text: "[Name]'s replies were irrelevant.",
    scale: AGREEMENT_7,
    source: { instrument: 'CUQ', item: '12', wording: 'Chatbot responses were irrelevant', ...HOLMES_2019 },
    label: 'published',
    adapted: "Chatbot responses become the agent's replies; 5 points become 7.",
    licence: 'cited; permission not confirmed',
    keyed: '-',
  },
  {
    id: 'S11',
    text: '[Name] gave me the right amount of information.',
    scale: AGREEMENT_7,
    source: busSource(7, 'The chatbot gives me the appropriate amount of information'),
    label: 'validated',
    adapted:
      "The chatbot becomes the agent's name; gives becomes gave; appropriate becomes right; 5 points become 7.",
    licence: 'CC BY 4.0',
    keyed: '+',
  },
  {
    id: 'S12',
    text: 'There was a sense of human warmth in this conversation.',
    scale: AGREEMENT_7,
    source: presenceSource('SP4', 'There is a sense of human warmth in the Website'),
    label: 'validated',
    adapted:
      'The website becomes this conversation; the present becomes the past; the scale runs from strongly ' +
      'disagree to strongly agree.',
    licence: 'cited; permission not confirmed',
    keyed: '+',
  },
  {
    id: 'S13',
    text: 'This conversation was better than I expected.',
    scale: AGREEMENT_7,
    source: continuanceSource('CON1', 'My experience with using BLS was better than what I expected.'),
    label: 'validated',
    adapted: 'The experience of using a system becomes this conversation.',
    licence: 'cited; permission not confirmed',
    keyed: '+',
  },
  {
    id: 'S14',
    text: 'I intend to keep talking to [Name] rather than stop.',
    scale: AGREEMENT_7,
    source: continuanceSource('CI1', 'I intend to continue using BLS rather than discontinue it use.'),
    label: 'validated',
    adapted: "Using a system becomes talking to the agent, by the agent's name.",
    licence: 'cited; permission not confirmed',
    keyed: '+',
  },
  feelingItem('S15'),
  {
    id: 'S16',
    text: 'During this conversation, how upset did you feel?',
    scale: STRENGTH_5,
    source: ownWording(
      'Written for this questionnaire. The construct is negative affect: Watson, D., Clark, L. A., and ' +
        'Tellegen, A. (1988). Development and validation of brief measures of positive and negative affect: ' +
        'The PANAS scales. Journal of Personality and Social Psychology, 54(6), 1063-1070.',
      'https://pubmed.ncbi.nlm.nih.gov/3397865/',
    ),
    label: 'ad hoc',
    adapted: false,
    licence: 'own wording',
    keyed: '+',
  },
  {
    id: 'S18',
    text: 'What is the main reason for your ratings? Answer in one sentence.',
    scale: ONE_SENTENCE,
    source: ownWording('Written for this questionnaire.'),
    label: 'ad hoc',
    adapted: false,
    licence: 'own wording',
    keyed: 'none',
  },
];

/**
 * The session questionnaire. `S0` is asked before the session and the rest
 * after it. `S8r`, `S9r` and `S10r` are reverse-scored. `S17` is one of
 * four items asked again word for word, so it has a rule and no text of
 * its own. `S15` minus `S0` is how the person's mood moved.
 */
export const SESSION_QUESTIONNAIRE_V1: Questionnaire = {
  id: 'session-v1',
  name: 'Session questionnaire',
  before: [feelingItem('S0')],
  items: AFTER,
  scales: [{ id: 'S1', name: 'Satisfaction', min: 1, max: 7, items: plusKeyed(SATISFACTION_IDS) }],
  changes: [{ id: 'affectChange', name: 'Change in how the person feels', before: 'S0', after: 'S15' }],
  repeat: { id: 'S17', from: ['S2', 'S4', 'S6', 'S7'], source: DEJONCKHEERE_2022 },
};
