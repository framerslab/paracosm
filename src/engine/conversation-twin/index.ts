/**
 * The pure parts of a conversation twin: its record and plan, the profile
 * sampler, trait cues and the persona block, item banks, questionnaires and
 * norm tables, and the scores and statistics made from answers. Nothing here
 * calls a model, reads a file or loads `@framers/agentos`.
 *
 * @module paracosm/engine/conversation-twin
 */

// The built-in trait models register themselves on the singleton registry
// as a side effect of this import.
import '../traits/builtins.js';

export * from './types.js';
export { instruments } from './instruments.js';
export { ItemSchema, itemProblems } from './item-check.js';
export { FIDELITY_ANCHORS } from './fidelity-anchors.js';
export type { ItemResponse } from './responses.js';
export { inventoryScale, scoreInventory } from './score-inventory.js';
export type { InventoryResult, TraitScore } from './score-inventory.js';
export { scoreQuestionnaire } from './score-questionnaire.js';
export type { QuestionnaireResult, RepeatScore, ScaleScore } from './score-questionnaire.js';
export { scaleReliability } from './reliability.js';
export type { ScaleReliability } from './reliability.js';
export { traitFidelityReport } from './fidelity-report.js';
export type {
  AssignedProfile,
  DomainFidelity,
  DomainRetest,
  FidelityReport,
  PoolFidelity,
  TwinFidelity,
  TwinTraitFidelity,
} from './fidelity-report.js';
export {
  EMOTIONALITY_SEX_DIFFERENCE_2009,
  IPIP_HEXACO_NORM_2007,
  MINI_IPIP_NORM_2011,
} from './norm-tables.js';

export { ConversationTwinSchema } from './twin-schema.js';
export type { ConversationPlant, ConversationStyle, ConversationTwin } from './twin-schema.js';
export { ConversationPlanSchema } from './plan-schema.js';
export type { ConversationPlan, ConversationPlanInput, ConversationPlanSession } from './plan-schema.js';
export { conversationTwinFromSubject } from './from-subject.js';
export type { ConversationTwinExtras } from './from-subject.js';
export { strikesFromPatience } from './patience.js';
export type { PatienceStrikes } from './patience.js';

export { DEFAULT_MAX_TRIES, sampleTwinProfiles } from './sample.js';
export type { SampleTwinProfilesOptions, TraitProfileDraw, TwinSex } from './sample.js';
export { DEFAULT_GRID_24 } from './trait-grid.js';
export type { PercentileRange, TraitGrid, TraitGridCell } from './trait-grid.js';

export { hexacoChatUserModel } from '../traits/hexaco-chat-user.js';
export { buildCueLine, pickCues } from '../traits/cue-translator.js';
export type { CuesOptions } from '../traits/cue-translator.js';
export { traitModelRegistry, traitZone } from '../traits/index.js';
export type { TraitModel, TraitProfile } from '../traits/index.js';

export { CONVERSATION_DROP_ORDER, buildPersonaBlock } from '../persona-block/index.js';
export type {
  PersonaBlock,
  PersonaBlockField,
  PersonaBlockLine,
  PersonaBlockOptions,
  PersonaBlockSection,
} from '../persona-block/index.js';
