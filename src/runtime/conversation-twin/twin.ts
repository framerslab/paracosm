/**
 * The runner of one conversation twin. It asks the caller's model for what
 * the person feels, writes and answers, applies the session rules and keeps
 * the person's memory. It never talks to the agent: the caller, or
 * `runConversation`, carries the messages.
 *
 * Every call is complete in itself: the person, its memory and the session so
 * far go in each time. A method that fails leaves the memory as it was, so it
 * can be called again.
 *
 * @module paracosm/runtime/conversation-twin/twin
 */

import { z } from 'zod';
import {
  ConversationPlanSchema, ConversationTwinSchema, IPIP_HEXACO_NORM_2007, MINI_IPIP_NORM_2011,
  instruments, scoreInventory, scoreQuestionnaire,
  type ConversationPlanInput, type ConversationPlanSession, type ConversationTwin,
  type InventoryResult, type ItemResponse, type QuestionnaireResult,
} from '../../engine/conversation-twin/index.js';
import { flatten } from '../../engine/persona-block/caller-text.js';
import { ask, jsonReply, textReply, type CallLine, type TwinCall } from './ask.js';
import { itemForm } from './form.js';
import { contradictedIn, guardedProbes, restatedIn, type PendingProbe } from './guarded-words.js';
import { inventoryOrder, questionnaireOrder, type AskedItem } from './item-order.js';
import { cappedEntry, firstMemory, plantsDueIn, restoredMemory, type TwinMemoryState } from './memory.js';
import {
  DEFAULT_BLOCK_CAP, agentWords, describePerson, memoryText, rulesText, todayText, transcriptText,
} from './person-prompt.js';
import { PROMPT_TEMPLATES, fill } from './prompt-templates.js';
import { isStrike, leaveGranted, mayClose, mustLeave } from './session-rules.js';
import type { LeaveReason, Turn, TwinCallPurpose, TwinGenerate, TwinSeeds, TwinTurn, TwinTurnState } from './types.js';

/** What a twin is made of, for the runner and for whole conversations alike. */
export interface TwinSetup {
  /** The person. Checked against `ConversationTwinSchema`. */
  twin: ConversationTwin;
  /** The sessions and their limits. Checked against `ConversationPlanSchema`, which fills the defaults in. */
  plan: ConversationPlanInput;
  /** The model call. */
  generate: TwinGenerate;
  seeds: TwinSeeds;
  /** A memory saved from `state()`, to go on from. */
  restore?: TwinMemoryState;
  /** What the plan has yet to ask about, which the twin's own messages must not give away. */
  pending?: readonly PendingProbe[];
  /**
   * What the prompts and questions call the agent. Unset, "the chatbot". Give
   * every agent the same name: a name of its own would tell the twin them apart.
   */
  agentName?: string;
  /** The most characters of the block that says who the person is. {@link DEFAULT_BLOCK_CAP} when unset. */
  blockCap?: number;
}

/** What {@link createConversationTwin} is given. */
export interface ConversationTwinOptions extends TwinSetup {
  /** Told of each answered call of the model, second requests included. */
  onCall?: (call: TwinCall) => void;
}

/** What `closeSession` returns. */
export interface ClosedSession {
  /** The answers in the order asked, after the one given before the session. */
  questionnaire: ItemResponse[];
  scores: QuestionnaireResult;
  /** The same questionnaire answered a second time, when `retest` asked for it. */
  retest?: { questionnaire: ItemResponse[]; scores: QuestionnaireResult };
  /** The answers about all sessions together, when `last` asked for them. */
  end?: ItemResponse[];
  endScores?: QuestionnaireResult;
  /** The day's diary entry. */
  diary: string;
  /** Whether the entry was longer than the plan's `diaryWords` and ends where the limit fell. */
  diaryCut: boolean;
  /** Whether the twin left because its patience was used up. */
  earlyLeave: boolean;
}

/** The inventories a twin can be given. */
export type AdministeredInventory = 'ipip-hexaco-240' | 'mini-ipip-20';

/** One simulated person, ready to talk. */
export interface ConversationTwinRunner {
  /**
   * What of the twin's `subject` its card does not hold, by name: a trait
   * outside the six HEXACO axes, a field the schema does not know,
   * `scenarioExtensions`, what a list has past its limit, and a field left
   * out because the card was full.
   */
  readonly skipped: readonly string[];
  /** Start a planned session: ask how the person feels before it, 1 to 9. */
  openSession(ctx: { session: number }): Promise<{ valenceBefore: number }>;
  /**
   * The person's next message, and how the reply it just read left it.
   *
   * `scripted` is sent word for word, and the model is asked for the state
   * alone. The one exception is a twin whose patience is used up: it leaves
   * with a message of its own and `scripted` is not sent.
   */
  nextTurn(ctx: { session: number; slot: number; transcript: readonly Turn[]; scripted?: string }): Promise<TwinTurn>;
  /**
   * End the open session: the questionnaire in a fresh call, then the diary.
   * With `last`, the questionnaire about all sessions follows. With `retest`,
   * the session's questionnaire is asked twice, for its answers' stability.
   */
  closeSession(ctx: { session: number; transcript: readonly Turn[]; last: boolean; retest?: boolean }): Promise<ClosedSession>;
  /**
   * Give the person a trait inventory and score it. No prompt of it names the
   * inventory or a trait.
   *
   * @param opts.index Which administration this is, counted from 0. Each has an order of its own.
   * @param opts.batch Items in one call.
   * @param opts.withHistory Whether the person answers with its memory of the sessions so far.
   */
  administerInventory(opts: {
    instrument: AdministeredInventory; seed: string; index: number; batch: number; withHistory: boolean;
  }): Promise<InventoryResult>;
  /** The person's memory, for the caller to save and give back as `restore`. */
  state(): TwinMemoryState;
}

const INVENTORIES = {
  'ipip-hexaco-240': { inventory: instruments.ipipHexaco240, norm: IPIP_HEXACO_NORM_2007 },
  'mini-ipip-20': { inventory: instruments.miniIpip20, norm: MINI_IPIP_NORM_2011 },
} as const;

/** What one turn's answer may hold. Each part is there when it was asked for. */
interface TurnAnswer extends Partial<TwinTurnState> {
  message?: string;
  leave?: boolean;
}

/** The state alone, each number listed so that nothing between or beyond is taken. */
const StateAnswerSchema = z.object({ frustration: z.literal([0, 1, 2, 3]), satisfiedSoFar: z.literal([1, 2, 3, 4, 5]) });
/** The message alone. */
const MessageAnswerSchema = z.object({
  message: z.string().refine((text) => text.trim() !== '', 'is empty'),
  leave: z.boolean(),
});
/** The answer to a turn by what it is asked for. */
const TURN_ANSWERS: Record<'state' | 'message' | 'both', z.ZodType<TurnAnswer>> = {
  state: StateAnswerSchema,
  message: MessageAnswerSchema,
  both: StateAnswerSchema.extend(MessageAnswerSchema.shape),
};

/** The parts of a prompt that hold something, a blank line between them. */
function joined(...parts: string[]): string {
  return parts.filter((part) => part !== '').join('\n\n');
}

/**
 * Make a twin that can talk.
 *
 * @throws ZodError when the twin's record or the plan is refused, with the
 * field's path.
 * @throws TwinStateMismatchError when `restore` is not a state of this twin.
 * @throws RangeError when `blockCap` is too small for the lines the block always has.
 * @throws Error when a pending probe has nothing to look for.
 */
export function createConversationTwin(opts: ConversationTwinOptions): ConversationTwinRunner {
  const twin = ConversationTwinSchema.parse(opts.twin);
  const plan = ConversationPlanSchema.parse(opts.plan);
  const { seeds } = opts;
  const probes = guardedProbes(opts.pending ?? [], twin.plants);
  const agent = agentWords(opts.agentName);
  const person = describePerson({ ...twin, subject: opts.twin.subject }, agent, opts.blockCap ?? DEFAULT_BLOCK_CAP);
  const line: CallLine = { generate: opts.generate, onCall: opts.onCall };
  const patience = twin.patience.strikes;
  let memory = opts.restore === undefined ? firstMemory(twin, plan) : restoredMemory(opts.restore, twin.id);

  const planned = (session: number): ConversationPlanSession => {
    const day = plan.sessions.find(({ index }) => index === session);
    if (!day) throw new Error(`the plan has no session ${session}`);
    return day;
  };
  /** The open session, which must be this one. */
  const opened = (session: number) => {
    const { open } = memory;
    if (open?.session !== session) {
      throw new Error(open ? `session ${open.session} is open, not session ${session}` : `session ${session} is not open`);
    }
    return open;
  };

  /** Ask a list of items after an introduction, and read the answers in the order asked. */
  const askItems = async (request: {
    purpose: TwinCallPurpose; system: string; intro: string; items: readonly AskedItem[]; session?: number; closing?: string;
  }): Promise<ItemResponse[]> => {
    const { purpose, system, intro, items, session, closing = '' } = request;
    const form = itemForm(items, agent.mention);
    const answers = await ask(
      line,
      { purpose, system, user: joined(intro, form.text, closing), schema: z.toJSONSchema(form.answers) },
      jsonReply(form.answers),
      session === undefined ? {} : { session },
    );
    return form.read(answers);
  };

  return {
    skipped: person.skipped,

    async openSession({ session }) {
      const day = planned(session);
      if (memory.open) throw new Error(`session ${memory.open.session} is open: close it before session ${session} starts`);
      const last = memory.diary.at(-1);
      if (last && session <= last.session) throw new Error(`session ${session} does not come after session ${last.session}, which is closed`);
      const next: TwinMemoryState = { ...memory, plantsDue: plantsDueIn(session, memory, twin.plants), strikes: 0 };
      const [answer] = await askItems({
        purpose: 'pre-session',
        system: joined(person.full, memoryText(twin, next, agent), todayText(day, next, agent)),
        intro: fill(PROMPT_TEMPLATES.before, { agent: agent.mention }),
        items: instruments.sessionQuestionnaireV1.before.map((item) => ({ id: item.id, item })),
        session,
      });
      const valenceBefore = Number(answer.value);
      memory = { ...next, open: { session, valenceBefore, slot: 0, left: null } };
      return { valenceBefore };
    },

    async nextTurn({ session, slot, transcript, scripted }) {
      const day = planned(session);
      const open = opened(session);
      if (open.left) throw new Error(`the twin has left session ${session}`);
      if (!Number.isInteger(slot) || slot <= open.slot || slot > plan.maxSlots) {
        throw new Error(`slot ${slot} cannot follow slot ${open.slot} of session ${session}, whose last slot is ${plan.maxSlots}`);
      }
      const first = open.slot === 0 && transcript.length === 0;
      if (!first && transcript.at(-1)?.speaker !== 'agent') {
        throw new Error(`the transcript of session ${session} must end with the agent's reply before slot ${slot}`);
      }

      const leaving = mustLeave(plan, slot, memory.strikes, patience);
      const anchor = leaving ? undefined : scripted;
      const words = PROMPT_TEMPLATES.turn;
      const leaveWords = leaving ? words.leave.leaves : mayClose(plan, slot) ? words.leave.mayClose : words.leave.stays;
      const keys = [
        ...(first ? [] : [words.frustration, words.satisfiedSoFar]),
        ...(anchor === undefined
          ? [leaving ? words.lastMessage : fill(words.message, { agent: agent.mention }), leaveWords]
          : []),
      ];
      const schema = TURN_ANSWERS[first ? 'message' : anchor === undefined ? 'both' : 'state'];
      const askTurn = (added = ''): Promise<TurnAnswer> => ask(
        line,
        {
          purpose: 'turn',
          system: joined(person.full, memoryText(twin, memory, agent), todayText(day, memory, agent), rulesText(memory, agent)),
          user: joined(
            first ? words.opening : fill(words.soFar, { transcript: transcriptText(transcript, agent) }),
            [words.keys, ...keys].join('\n'),
            added,
          ),
          schema: z.toJSONSchema(schema),
        },
        jsonReply(schema),
        { session, slot },
      );

      // A scripted first message leaves nothing to ask: there is no reply to feel anything about.
      const answer: TurnAnswer = keys.length === 0 ? {} : await askTurn();
      const { frustration, satisfiedSoFar } = answer;
      const state = frustration === undefined || satisfiedSoFar === undefined ? null : { frustration, satisfiedSoFar };
      const strikes = memory.strikes + (isStrike(state) ? 1 : 0);

      let message = anchor ?? answer.message ?? '';
      let wantsToLeave = answer.leave ?? false;
      let restated: string[] = [];
      let retried: string[] = [];
      if (anchor === undefined) {
        const found = restatedIn(message, probes, session, transcript);
        restated = found.items;
        if (found.unprompted.length > 0) {
          retried = found.unprompted.map(({ item }) => item);
          const topics = found.unprompted.map(({ topic }) => flatten(topic)).join(' or ');
          // The state stays the first answer's: it is about a reply that has not changed.
          const again = await askTurn(fill(words.doNotMention, { topics }));
          message = again.message ?? message;
          wantsToLeave = again.leave ?? false;
          restated = restatedIn(message, probes, session, transcript).items;
        }
        message = message.trim();
      }

      let leaveReason: LeaveReason | null = null;
      if (leaving) leaveReason = 'patience';
      else if (wantsToLeave) leaveReason = leaveGranted(plan, slot, state, strikes, patience);
      memory = { ...memory, strikes, open: { ...open, slot, left: leaveReason } };
      return {
        message, state, leave: leaveReason !== null, leaveReason,
        restated, retried, contradicted: contradictedIn(message, twin.contradictionPhrases),
      };
    },

    async closeSession({ session, transcript, last, retest = false }) {
      const day = planned(session);
      const open = opened(session);
      const { sessionQuestionnaireV1: about, endQuestionnaireV1: aboutAll } = instruments;
      const system = joined(person.full, memoryText(twin, memory, agent), todayText(day, memory, agent));
      const said = { agent: agent.mention, transcript: transcriptText(transcript, agent) };

      const items = questionnaireOrder(about, seeds.items, twin.id, session);
      const before = about.before.map((item): ItemResponse => ({ id: item.id, value: open.valenceBefore }));
      const askAbout = async (closing: string) => {
        const answers = await askItems({
          purpose: 'questionnaire', system, intro: fill(PROMPT_TEMPLATES.after, said), items, session, closing,
        });
        const questionnaire = [...before, ...answers];
        return { questionnaire, scores: scoreQuestionnaire(questionnaire, about) };
      };
      const answered = await askAbout('');
      const again = retest ? { retest: await askAbout(PROMPT_TEMPLATES.secondForm) } : {};

      const written = await ask(
        line,
        { purpose: 'diary', system, user: fill(PROMPT_TEMPLATES.diary, { ...said, words: plan.diaryWords }) },
        textReply,
        { session },
      );
      const { entry, cut } = cappedEntry(written, plan.diaryWords);
      const after: TwinMemoryState = {
        ...memory, strikes: 0, open: null, diary: [...memory.diary, { session, date: day.date, entry, cut }],
      };

      let whole: Pick<ClosedSession, 'end' | 'endScores'> = {};
      if (last) {
        const end = await askItems({
          purpose: 'questionnaire',
          system: joined(person.full, memoryText(twin, after, agent)),
          intro: fill(PROMPT_TEMPLATES.afterAll, { agent: agent.mention }),
          items: questionnaireOrder(aboutAll, seeds.items, twin.id, 0),
          session,
        });
        whole = { end, endScores: scoreQuestionnaire(end, aboutAll) };
      }
      memory = after;
      return { ...answered, ...again, ...whole, diary: entry, diaryCut: cut, earlyLeave: open.left === 'patience' };
    },

    async administerInventory({ instrument, seed, index, batch, withHistory }) {
      const { inventory, norm } = INVENTORIES[instrument];
      if (!Number.isInteger(batch) || batch < 1) throw new RangeError(`batch must be a whole number above 0, not ${batch}`);
      if (!Number.isInteger(index) || index < 0) throw new RangeError(`index must be a whole number from 0, not ${index}`);
      const order = inventoryOrder(inventory, seed, twin.id, index);
      const system = joined(person.unlabelled, withHistory ? memoryText(twin, memory, agent) : '');
      const answers: ItemResponse[] = [];
      for (let from = 0; from < order.length; from += batch) {
        answers.push(...await askItems({
          purpose: 'inventory', system, intro: PROMPT_TEMPLATES.statements, items: order.slice(from, from + batch),
        }));
      }
      return scoreInventory(answers, inventory, norm);
    },

    state() {
      return structuredClone(memory);
    },
  };
}
