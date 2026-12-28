/**
 * Whole conversations: one twin and one agent through every session of a
 * plan, and one twin with several agents on the same plan.
 *
 * @module paracosm/runtime/conversation-twin/run
 */

import {
  ConversationPlanSchema, ConversationTwinSchema,
  type ConversationPlan, type ConversationPlanSession,
} from '../../engine/conversation-twin/index.js';
import type { TwinCall } from './ask.js';
import { armOrder } from './item-order.js';
import type { TwinMemoryState } from './memory.js';
import { conversationHashes, packageVersion } from './provenance.js';
import type { ConversationRecord, SessionRecord } from './record.js';
import { createConversationTwin, type ConversationTwinRunner, type TwinSetup } from './twin.js';
import { TWIN_CALL_PURPOSES, type Turn, type TwinAgent } from './types.js';

/** What {@link runConversation} is given. */
export interface RunConversationOptions extends TwinSetup {
  agent: TwinAgent;
  /** Numbers of the sessions whose questionnaire is asked a second time. None when unset. */
  retest?: readonly number[];
  /**
   * Handed each session once it is closed, with the memory after it. A caller
   * that saves both loses no finished session to an error that comes later,
   * and gives the memory back as `restore` to go on.
   */
  onSession?: (session: SessionRecord, state: TwinMemoryState) => void | Promise<void>;
}

type Failure = NonNullable<ConversationRecord['failure']>;

/** What the agent threw, kept apart from an error of the twin's model or of the caller's own code. */
class AgentFailure extends Error {
  constructor(readonly during: Failure['during'], cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'AgentFailure';
  }
}

/** Run a step of the agent's and mark what it throws as the agent's. */
async function fromAgent<T>(during: Failure['during'], step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (error) {
    throw new AgentFailure(during, error);
  }
}

/** The messages of a session without anything the twin felt, a new copy each time. */
function transcriptOf(session: SessionRecord): Turn[] {
  return session.turns.map(({ slot, speaker, text }) => ({ slot, speaker, text }));
}

/** The slots of a session's scripted messages that were not sent. */
function notReached(day: ConversationPlanSession, session: SessionRecord): number[] {
  const sent = new Set(session.turns.flatMap((turn) => (turn.speaker === 'twin' && turn.kind === 'anchor' ? [turn.slot] : [])));
  return (day.anchors ?? []).map((anchor) => anchor.slot).filter((slot) => !sent.has(slot));
}

/** Talk through one session. The session is filled in as it goes, so it holds what there was when the agent throws. */
async function talk(
  runner: ConversationTwinRunner, agent: TwinAgent, plan: ConversationPlan, day: ConversationPlanSession, session: SessionRecord,
): Promise<void> {
  const when = { session: day.index, date: day.date };
  await fromAgent('startSession', async () => agent.startSession?.(when));
  for (let slot = 1; slot <= plan.maxSlots && session.endedBy === null; slot++) {
    const scripted = day.anchors?.find((anchor) => anchor.slot === slot)?.text;
    const turn = await runner.nextTurn({ session: day.index, slot, transcript: transcriptOf(session), scripted });
    const transcript = transcriptOf(session);
    const { message, state, leave, retried, restated, contradicted } = turn;
    session.strikes = runner.state().strikes;
    session.earlyLeave = turn.leaveReason === 'patience';
    session.turns.push({
      slot, speaker: 'twin', text: message, kind: scripted !== undefined && !leave ? 'anchor' : 'free',
      state, leave, retried, restated, contradicted,
    });
    session.anchorsNotReached = notReached(day, session);
    const text = await fromAgent('reply', async () => {
      const reply = await agent.reply({ ...when, slot, message, transcript });
      if (typeof reply?.text !== 'string') throw new TypeError(`agent "${agent.id}" gave a reply without text`);
      return reply.text;
    });
    session.turns.push({ slot, speaker: 'agent', text });
    session.endedBy = turn.leaveReason ?? (slot === plan.maxSlots ? 'maxSlots' : null);
  }
  await fromAgent('endSession', async () => agent.endSession?.(when));
}

/**
 * Run a twin through its plan with one agent: for each session the question
 * before it, the talk, the questionnaire and the diary, and after the last
 * session the questionnaire about all of them.
 *
 * An agent that throws ends the run with `status: 'failed'` and the record so
 * far. An error of `generate`, and an answer of the twin's model that cannot
 * be used twice over, reject instead; `onSession` has then been given every
 * session closed before.
 *
 * @throws ZodError when the twin's record or the plan is refused.
 * @throws TwinStateMismatchError when `restore` is not a state of this twin.
 * @throws TwinReplyInvalidError when the twin's model gives no usable answer.
 */
export async function runConversation(opts: RunConversationOptions): Promise<ConversationRecord> {
  const { agent, retest = [], onSession, ...setup } = opts;
  const twin = ConversationTwinSchema.parse(opts.twin);
  const plan = ConversationPlanSchema.parse(opts.plan);
  const calls: TwinCall[] = [];
  // The runner is given the record as it came, so that it can name what the schema drops.
  const runner = createConversationTwin({ ...setup, plan, onCall: (call) => calls.push(call) });
  const closed = runner.state().diary.at(-1)?.session ?? Number.NEGATIVE_INFINITY;

  const sessions: SessionRecord[] = [];
  let end: ConversationRecord['end'] = null;
  let failure: Failure | undefined;
  for (const day of plan.sessions.filter(({ index }) => index > closed)) {
    const { valenceBefore } = await runner.openSession({ session: day.index });
    const session: SessionRecord = {
      index: day.index, date: day.date, valenceBefore, turns: [], strikes: 0, endedBy: null, earlyLeave: false,
      anchorsNotReached: [], questionnaire: null, scores: null, diary: null, diaryCut: false,
    };
    session.anchorsNotReached = notReached(day, session);
    sessions.push(session);
    try {
      await talk(runner, agent, plan, day, session);
    } catch (error) {
      if (!(error instanceof AgentFailure)) throw error;
      const slot = error.during === 'reply' ? session.turns.at(-1)?.slot ?? null : null;
      failure = { session: day.index, slot, during: error.during, message: error.message };
      break;
    }
    const done = await runner.closeSession({
      session: day.index, transcript: transcriptOf(session), last: day === plan.sessions.at(-1), retest: retest.includes(day.index),
    });
    session.questionnaire = done.questionnaire;
    session.scores = done.scores;
    if (done.retest) session.retest = done.retest;
    session.diary = done.diary;
    session.diaryCut = done.diaryCut;
    if (done.end && done.endScores) end = { questionnaire: done.end, scores: done.endScores };
    await onSession?.(session, runner.state());
  }

  const answeredBy = (purpose: TwinCall['purpose']) =>
    [...new Set(calls.filter((call) => call.purpose === purpose).map((call) => call.model))];
  return {
    twinId: twin.id,
    agentId: agent.id,
    agentName: opts.agentName ?? null,
    status: failure ? 'failed' : 'complete',
    ...(failure ? { failure } : {}),
    sessions,
    end,
    models: Object.fromEntries(TWIN_CALL_PURPOSES.map((purpose) => [purpose, answeredBy(purpose)])) as ConversationRecord['models'],
    calls,
    reasks: calls.filter((call) => call.reask).length,
    skipped: [...runner.skipped],
    seeds: { items: opts.seeds.items },
    hashes: conversationHashes(twin, plan),
    paracosmVersion: packageVersion(),
  };
}

/** What {@link runPairedConversations} is given. `restore` is the memory every agent starts from. */
export interface RunPairedConversationsOptions extends TwinSetup, Pick<RunConversationOptions, 'retest'> {
  /** The agents, each with an id of its own. */
  agents: readonly TwinAgent[];
  /** Decides, with the twin's id, the order the agents run in. */
  seed: string;
  /** As in {@link RunConversationOptions}, with the id of the agent the session was held with. */
  onSession?: (agentId: string, session: SessionRecord, state: TwinMemoryState) => void | Promise<void>;
}

/** What {@link runPairedConversations} returns. */
export interface PairedConversations {
  /** The seed the order was drawn from. */
  seed: string;
  /** Agent ids in the order they ran. */
  order: string[];
  /** By agent id, in that order. */
  arms: Record<string, ConversationRecord>;
}

/**
 * Run one twin through one plan with each agent, one after another in an
 * order drawn from the seed and the twin's id. Every agent meets the same
 * person: the same record, plan, starting memory and order of questions.
 * Nothing of one agent's run reaches another's.
 *
 * What is the same is the plan and not the words: two agents' conversations
 * part at the first reply that differs. An agent that throws ends its own run
 * and the others go on. What rejects in {@link runConversation} rejects here.
 *
 * @throws Error when there is no agent, or two share an id.
 * @throws ZodError when the twin's record or the plan is refused.
 */
export async function runPairedConversations(opts: RunPairedConversationsOptions): Promise<PairedConversations> {
  const { agents, seed, onSession, ...shared } = opts;
  if (agents.length === 0) throw new Error('there is no agent to talk with');
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  if (byId.size < agents.length) throw new Error('two agents have the same id');
  const order = armOrder(seed, ConversationTwinSchema.parse(opts.twin).id, [...byId.keys()]);
  const arms: Record<string, ConversationRecord> = {};
  for (const id of order) {
    const agent = byId.get(id);
    if (!agent) continue;
    arms[id] = await runConversation({
      ...shared,
      agent,
      ...(onSession ? { onSession: (session: SessionRecord, state: TwinMemoryState) => onSession(id, session, state) } : {}),
    });
  }
  return { seed, order, arms };
}
