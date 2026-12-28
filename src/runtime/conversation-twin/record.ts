/**
 * What one agent's conversations with a twin leave behind: every message, how
 * each reply left the person, the answers and the diary, and what it was all
 * made with. It is plain JSON. It says what the person said and answered, and
 * holds no judgement of the agent and nothing about another one.
 *
 * @module paracosm/runtime/conversation-twin/record
 */

import { z } from 'zod';
import { TWIN_CALL_PURPOSES } from './types.js';

/** An answer to one item, as `ItemResponse` types it. */
const AnswerSchema = z.object({
  id: z.string(),
  value: z.union([z.number(), z.string()]),
  /** On an item asked again: the id it was first asked under. */
  repeats: z.string().optional(),
});

/** The scores of a questionnaire, as `QuestionnaireResult` types them. */
const ScoresSchema = z.object({
  questionnaire: z.enum(['session-v1', 'end-v1']),
  items: z.record(z.string(), z.number()),
  scales: z.record(z.string(), z.object({ mean: z.number(), percent: z.number().optional() })),
  changes: z.record(z.string(), z.number()),
  repeat: z.object({ item: z.string(), first: z.number(), second: z.number(), discrepancy: z.number() }).optional(),
  text: z.record(z.string(), z.string()),
});

/** A questionnaire's answers in the order asked, and their scores. */
const AnsweredSchema = z.object({ questionnaire: z.array(AnswerSchema), scores: ScoresSchema });

/** A message of the person's. */
const TwinTurnRecordSchema = z.object({
  slot: z.number().int(),
  speaker: z.literal('twin'),
  text: z.string(),
  /** `anchor` for a message the plan scripted, sent word for word; `free` for one the twin wrote. */
  kind: z.enum(['anchor', 'free']),
  /** How the reply before this message left the person; null on the first message, which follows none. */
  state: z.object({ frustration: z.number().int(), satisfiedSoFar: z.number().int() }).nullable(),
  /** Whether the person left with this message. */
  leave: z.boolean(),
  /** Pending items this message was written again for, by id. */
  retried: z.array(z.string()),
  /** Pending items whose guarded words the message holds as it was sent, by id. */
  restated: z.array(z.string()),
  /** Plants a registered phrase in the message contradicts, by id. */
  contradicted: z.array(z.string()),
});

/** A reply of the agent's. */
const AgentTurnRecordSchema = z.object({
  slot: z.number().int(),
  speaker: z.literal('agent'),
  text: z.string(),
});

/** One session. A session the agent failed in has what there was until then. */
const SessionRecordSchema = z.object({
  /** The session's number in the plan. */
  index: z.number().int(),
  date: z.string(),
  /** How the person felt before it, 1 to 9. */
  valenceBefore: z.number().int(),
  turns: z.array(z.discriminatedUnion('speaker', [TwinTurnRecordSchema, AgentTurnRecordSchema])),
  /** Replies that left the person frustrated. */
  strikes: z.number().int(),
  /** `patience` when it was used up, `goal` when the person had what it came for, `maxSlots` at the last slot; null when the agent failed first. */
  endedBy: z.enum(['patience', 'goal', 'maxSlots']).nullable(),
  /** Whether the person left because its patience was used up. */
  earlyLeave: z.boolean(),
  /** Slots of the plan's scripted messages that were never sent. */
  anchorsNotReached: z.array(z.number().int()),
  /** The answers in the order asked, the one given before the session first; null when the session was not closed. */
  questionnaire: z.array(AnswerSchema).nullable(),
  scores: ScoresSchema.nullable(),
  /** The same questions answered a second time, in the sessions the caller asked it for. */
  retest: AnsweredSchema.optional(),
  /** The diary entry; null when the session was not closed. */
  diary: z.string().nullable(),
  /** Whether the entry was longer than the plan's `diaryWords` and ends where the limit fell. */
  diaryCut: z.boolean(),
});

/** One answered call of the twin's model. */
const CallSchema = z.object({
  purpose: z.enum(TWIN_CALL_PURPOSES),
  session: z.number().int().optional(),
  slot: z.number().int().optional(),
  model: z.string(),
  /** Whether it was the second request, after an answer that could not be used. */
  reask: z.boolean(),
  usage: z.object({ input: z.number(), output: z.number() }).optional(),
});

/** The record of one agent's conversations with one twin. */
export const ConversationRecordSchema = z.object({
  twinId: z.string(),
  agentId: z.string(),
  /** What the twin's prompts called the agent; null for "the chatbot". */
  agentName: z.string().nullable(),
  /** `failed` when the agent threw: the sessions then end where it did. */
  status: z.enum(['complete', 'failed']),
  /** Where the agent threw, and its message. */
  failure: z.object({
    session: z.number().int(),
    slot: z.number().int().nullable(),
    during: z.enum(['startSession', 'reply', 'endSession']),
    message: z.string(),
  }).optional(),
  /** The sessions of this run: all of the plan's, or those after the restored state. */
  sessions: z.array(SessionRecordSchema),
  /** The questionnaire about all sessions together; null unless the plan's last session was closed. */
  end: AnsweredSchema.nullable(),
  /** Every model id that answered, by what it was asked for, in the order first seen. */
  models: z.record(z.enum(TWIN_CALL_PURPOSES), z.array(z.string())),
  /** Every call in order, each with the model that answered it. */
  calls: z.array(CallSchema),
  /** How many answers could not be used and were asked for once more. */
  reasks: z.number().int(),
  /** What of the twin's subject its card did not hold, by name, as the runner's `skipped` lists it. */
  skipped: z.array(z.string()),
  seeds: z.object({ items: z.string() }),
  /** SHA-256 of what the conversation was made from. */
  hashes: z.object({
    traitModel: z.string(),
    itemBanks: z.record(z.string(), z.string()),
    promptTemplates: z.string(),
    twin: z.string(),
    plan: z.string(),
  }),
  paracosmVersion: z.string(),
});

/** The record of one agent's conversations with one twin. */
export type ConversationRecord = z.infer<typeof ConversationRecordSchema>;

/** One session of a {@link ConversationRecord}. */
export type SessionRecord = ConversationRecord['sessions'][number];
