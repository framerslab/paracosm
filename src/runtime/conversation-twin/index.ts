/**
 * `paracosm/conversation-twin`: a simulated person who talks with an agent of
 * the caller's over dated sessions, keeps a diary and answers a questionnaire
 * whose items name their source.
 *
 * The runner calls no model and no agent of its own: the caller brings
 * `generate` and the agent. Nothing here loads `@framers/agentos` or the
 * package root.
 *
 * @example
 * ```ts
 * import { runConversation } from 'paracosm/conversation-twin';
 *
 * const record = await runConversation({
 *   twin,
 *   plan,
 *   agent: { id: 'my-assistant', reply: async ({ message }) => ({ text: await ask(message) }) },
 *   generate: async ({ system, user }) => callYourModel(system, user),
 *   seeds: { items: 'questions-1' },
 * });
 * ```
 *
 * @module paracosm/conversation-twin
 */

export * from '../../engine/conversation-twin/index.js';
export type { SubjectConfig } from '../../engine/schema/types.js';

export { createConversationTwin } from './twin.js';
export type {
  AdministeredInventory,
  ClosedSession,
  ConversationTwinOptions,
  ConversationTwinRunner,
  TwinSetup,
} from './twin.js';
export { runConversation, runPairedConversations } from './run.js';
export type { PairedConversations, RunConversationOptions, RunPairedConversationsOptions } from './run.js';
export { ConversationRecordSchema } from './record.js';
export type { ConversationRecord, SessionRecord } from './record.js';
export { TwinReplyInvalidError, TwinStateMismatchError } from './errors.js';

export { TWIN_CALL_PURPOSES } from './types.js';
export type {
  LeaveReason,
  Turn,
  TwinAgent,
  TwinCallPurpose,
  TwinGenerate,
  TwinReply,
  TwinRequest,
  TwinSeeds,
  TwinTurn,
  TwinTurnState,
} from './types.js';
export type { TwinCall } from './ask.js';
export type { PendingProbe } from './guarded-words.js';
export { TWIN_STATE_VERSION } from './memory.js';
export type { DiaryEntry, TwinMemoryState } from './memory.js';
export { DEFAULT_BLOCK_CAP } from './person-prompt.js';
export { KEPT_OUT_OF_PROMPTS, PROMPT_TEMPLATES } from './prompt-templates.js';
