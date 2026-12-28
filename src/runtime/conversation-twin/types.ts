/**
 * What the runner of a conversation twin is given and gives back: the model
 * call and the agent the caller brings, a turn, and a turn's result.
 *
 * @module paracosm/runtime/conversation-twin/types
 */

/**
 * What a call of the twin's model is for. `pre-session` is the one question
 * before a session, `turn` a message or the state after a reply,
 * `questionnaire` the questions after a session or after the last one,
 * `diary` the diary entry and `inventory` a batch of a trait inventory.
 */
export const TWIN_CALL_PURPOSES = ['pre-session', 'turn', 'questionnaire', 'diary', 'inventory'] as const;

/** One of {@link TWIN_CALL_PURPOSES}. */
export type TwinCallPurpose = (typeof TWIN_CALL_PURPOSES)[number];

/** One request to the twin's model. Each stands alone: nothing of an earlier request is remembered. */
export interface TwinRequest {
  system: string;
  user: string;
  /** JSON Schema of the answer. Absent when the answer is plain text, as a diary entry is. */
  schema?: object;
  purpose: TwinCallPurpose;
}

/** What the caller's model answered. */
export interface TwinReply {
  text: string;
  /** Id of the model that answered, as its provider returned it. It is recorded for every call. */
  model: string;
  /** Tokens in and out, when the provider says. */
  usage?: { input: number; output: number };
}

/**
 * The model call, which the caller brings. The runner makes no other model
 * call, holds no key, and neither retries, caches nor meters: an error thrown
 * here reaches the caller unchanged.
 */
export type TwinGenerate = (req: TwinRequest) => Promise<TwinReply>;

/** One message of a session. */
export interface Turn {
  /** The person's turn it belongs to, counted from 1. An agent's reply has the slot of the message it answers. */
  slot: number;
  speaker: 'twin' | 'agent';
  text: string;
}

/** The agent the twin talks with. */
export interface TwinAgent {
  /** Names the agent in the record. It is never part of a prompt. */
  id: string;
  /**
   * Answers one message. `transcript` holds the session's turns before
   * `message`, and nothing of what the twin felt about them.
   */
  reply(ctx: { session: number; slot: number; date: string; message: string; transcript: Turn[] }): Promise<{ text: string }>;
  /** Called before the first message of a session. */
  startSession?(ctx: { session: number; date: string }): Promise<void>;
  /** Called after the last reply of a session. */
  endSession?(ctx: { session: number; date: string }): Promise<void>;
}

/** The seeds of the runner's own choices. */
export interface TwinSeeds {
  /** Decides the order questionnaire items are asked in, and which one is repeated. */
  items: string;
}

/** How the reply it just read leaves the twin, by its own rating. */
export interface TwinTurnState {
  /** 0, not at all, to 3, very. From 2 on the reply counts as a strike. */
  frustration: number;
  /** With the session so far: 1, not at all, to 5, very. */
  satisfiedSoFar: number;
}

/** Why a twin left before a session's last slot. */
export type LeaveReason = 'patience' | 'goal';

/** What the runner's `nextTurn` returns. */
export interface TwinTurn {
  /** The message to send. */
  message: string;
  /** The twin's state about the reply it just read; null on the first turn, when it has read none. */
  state: TwinTurnState | null;
  /** Whether this message ends the session. The agent's reply to it is still wanted, and no turn follows. */
  leave: boolean;
  /** Why the twin leaves; null when it stays. */
  leaveReason: LeaveReason | null;
  /** Ids of the pending items whose guarded words are in the message, as it is sent. */
  restated: string[];
  /** Ids of the pending items whose guarded words made the runner ask for the message once more. */
  retried: string[];
  /** Ids of the plants a registered phrase in the message contradicts. */
  contradicted: string[];
}
