/**
 * Every instrument the package ships, under one name.
 *
 * Left out for their licences: the wording of the Working Alliance
 * Inventory, the HEXACO-60 and HEXACO-PI-R, the BFI-2, the I-PANAS-SF, the
 * Godspeed scales, the CHARS and the AI Attachment Scale, and the four
 * Honesty-Humility items of the Mini-IPIP6.
 *
 * @module paracosm/engine/conversation-twin/instruments
 */

import { END_QUESTIONNAIRE_V1 } from './end-questionnaire-v1.js';
import { IPIP_HEXACO_240 } from './ipip-hexaco-240.js';
import { MINI_IPIP_20 } from './mini-ipip-20.js';
import { SESSION_QUESTIONNAIRE_V1 } from './session-questionnaire-v1.js';
import { TRAIT_OBSERVER_V1 } from './trait-observer-v1.js';
import type { Inventory, Questionnaire } from './types.js';

/** The trait inventories, the two questionnaires and the observer form. */
export const instruments: {
  readonly ipipHexaco240: Inventory;
  readonly miniIpip20: Inventory;
  readonly sessionQuestionnaireV1: Questionnaire;
  readonly endQuestionnaireV1: Questionnaire;
  readonly traitObserverV1: Inventory;
} = {
  ipipHexaco240: IPIP_HEXACO_240,
  miniIpip20: MINI_IPIP_20,
  sessionQuestionnaireV1: SESSION_QUESTIONNAIRE_V1,
  endQuestionnaireV1: END_QUESTIONNAIRE_V1,
  traitObserverV1: TRAIT_OBSERVER_V1,
};
