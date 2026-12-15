/**
 * The runs `POST /chat` can answer from beside a visitor's own live run:
 * the example run the dashboard's build ships, and a saved run of the
 * session store. Both answer for every visitor, so the route keys each
 * conversation by its visitor and its id (src/runtime/agents/chat-agents.ts).
 *
 * @module paracosm/server/chat-runs
 */
import { readFileSync } from 'node:fs';

/** The name a request gives the example run: `{ "run": "example" }`. */
export const EXAMPLE_CHAT_RUN = 'example';

/** One event of a run as the chat route reads it. */
export interface ChatSimEvent {
  type: string;
  leader: string;
  data: Record<string, unknown>;
}

/** A run the chat route can build a person from. */
export interface ChatRunSource {
  /** What the agent pool keys this run's agents by: no live run's key. */
  key: string;
  /** The scenario the run played, for its labels. */
  scenarioId: string;
  settlementNoun?: string;
  populationNoun?: string;
  events: ChatSimEvent[];
  /** Whether the run reached its `complete` frame. */
  ended: boolean;
  /** Whether that frame says the run was stopped before its end. */
  stopped: boolean;
  /**
   * The model on this machine the run ran on, as its first frame records it
   * (`localModelRouting` in src/cli/sim-config.ts): its provider, the models
   * of its roles and the digest of its address. Absent for a run on OpenAI
   * or Anthropic, and for a run saved before runs recorded it.
   */
  modelRouting?: ChatRunModelRouting;
}

/** The provider, role models and address digest a saved run's first frame records. */
export interface ChatRunModelRouting {
  provider: string;
  models: Partial<Record<'commander' | 'departments' | 'judge' | 'director' | 'agentReactions', string>>;
  addressDigest?: string;
}

/** The model routing a run's first frame records, read field by field: a frame from an import is not trusted to hold the right shapes. */
function recordedModelRouting(value: unknown): ChatRunModelRouting | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const routing = value as { provider?: unknown; models?: unknown; addressDigest?: unknown };
  if (typeof routing.provider !== 'string' || routing.provider === '') return undefined;
  const models: ChatRunModelRouting['models'] = {};
  const recorded = typeof routing.models === 'object' && routing.models !== null ? routing.models as Record<string, unknown> : {};
  for (const role of ['commander', 'departments', 'judge', 'director', 'agentReactions'] as const) {
    const model = recorded[role];
    if (typeof model === 'string' && model !== '') models[role] = model;
  }
  return {
    provider: routing.provider,
    models,
    ...(typeof routing.addressDigest === 'string' && routing.addressDigest !== '' ? { addressDigest: routing.addressDigest } : {}),
  };
}

/** The model on this machine a run's opening frame (`active_scenario`) records; undefined for none, or no frame. */
export function modelRoutingOfFrame(frame: string | null): ChatRunModelRouting | undefined {
  const opening = frame === null ? undefined : frameData(frame) as { modelRouting?: unknown } | undefined;
  return recordedModelRouting(opening?.modelRouting);
}

/** The six kinds of event a person is built from. */
const CHAT_EVENT_TYPES = new Set([
  'turn_start', 'agent_reactions', 'specialist_done', 'decision_made', 'outcome', 'systems_snapshot',
]);

function isChatEvent(value: unknown): value is ChatSimEvent {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as Partial<ChatSimEvent>;
  return typeof event.type === 'string' && CHAT_EVENT_TYPES.has(event.type)
    && typeof event.leader === 'string' && event.leader !== ''
    && typeof event.data === 'object' && event.data !== null;
}

/**
 * Reads the example run's record from the file the dashboard's build wrote
 * (`chat-example-run.json`, cut by scripts/cut-chat-example-run.mjs). The
 * record is a finished run. Null when the file is missing, is not JSON, or
 * holds no event a person can be built from.
 *
 * @param path The file to read.
 */
export function readChatExampleRun(path: string): ChatRunSource | null {
  let record: { scenarioId?: unknown; settlementNoun?: unknown; populationNoun?: unknown; events?: unknown };
  try {
    record = JSON.parse(readFileSync(path, 'utf-8')) as typeof record;
  } catch {
    return null;
  }
  if (typeof record !== 'object' || record === null || !Array.isArray(record.events)) return null;
  const events = record.events.filter(isChatEvent);
  if (events.length === 0) return null;
  return {
    key: `chat:${EXAMPLE_CHAT_RUN}`,
    scenarioId: typeof record.scenarioId === 'string' ? record.scenarioId : '',
    ...(typeof record.settlementNoun === 'string' ? { settlementNoun: record.settlementNoun } : {}),
    ...(typeof record.populationNoun === 'string' ? { populationNoun: record.populationNoun } : {}),
    events,
    ended: true,
    stopped: false,
  };
}

/** The JSON a buffered SSE frame carries, or undefined when it carries none. */
function frameData(frame: string): unknown {
  const line = frame.split('\n').find(part => part.startsWith('data: '));
  if (!line) return undefined;
  try {
    return JSON.parse(line.slice('data: '.length));
  } catch {
    return undefined;
  }
}

/**
 * A saved run as the chat route reads it, from the SSE frames the session
 * store holds for it: the six kinds of event a person is built from, the
 * scenario its opening frame names, the model on this machine that frame
 * records, and whether it ended or was stopped.
 * Null when the frames hold no such event.
 *
 * @param sessionId The saved run's id; the agent pool keys its agents by it.
 * @param frames The session's frames, in order.
 */
export function chatRunOfFrames(sessionId: string, frames: readonly string[]): ChatRunSource | null {
  const events: ChatSimEvent[] = [];
  let scenarioId = '';
  let settlementNoun: string | undefined;
  let populationNoun: string | undefined;
  let ended = false;
  let stopped = false;
  let modelRouting: ChatRunModelRouting | undefined;
  for (const frame of frames) {
    if (frame.startsWith('event: sim\n')) {
      const event = frameData(frame);
      if (isChatEvent(event)) events.push({ type: event.type, leader: event.leader, data: event.data });
    } else if (frame.startsWith('event: active_scenario\n')) {
      const opening = frameData(frame) as { id?: unknown; settlementNoun?: unknown; populationNoun?: unknown; modelRouting?: unknown } | undefined;
      if (typeof opening?.id === 'string') scenarioId = opening.id;
      if (typeof opening?.settlementNoun === 'string') settlementNoun = opening.settlementNoun;
      if (typeof opening?.populationNoun === 'string') populationNoun = opening.populationNoun;
      modelRouting = recordedModelRouting(opening?.modelRouting) ?? modelRouting;
    } else if (frame.startsWith('event: complete\n')) {
      ended = true;
      if ((frameData(frame) as { aborted?: unknown } | undefined)?.aborted === true) stopped = true;
    }
  }
  if (events.length === 0) return null;
  return {
    key: `chat:saved:${sessionId}`,
    scenarioId,
    ...(settlementNoun !== undefined ? { settlementNoun } : {}),
    ...(populationNoun !== undefined ? { populationNoun } : {}),
    events,
    ended,
    stopped,
    ...(modelRouting ? { modelRouting } : {}),
  };
}

/**
 * Whether a run holds a person: some snapshot lists them, or they reacted,
 * under the leader named, or under any leader when none is named. The
 * person is their id; a name is never matched.
 *
 * @param events The run's events.
 * @param personId The person's `agentId`.
 * @param leader The leader whose colony is read, or undefined for every colony.
 */
export function personInRun(events: readonly ChatSimEvent[], personId: string, leader?: string): boolean {
  return events.some(event => {
    if (leader !== undefined && event.leader !== leader) return false;
    const people = event.type === 'systems_snapshot' ? event.data.agents
      : event.type === 'agent_reactions' ? event.data.reactions
      : undefined;
    return Array.isArray(people) && people.some(person => (person as { agentId?: unknown } | null)?.agentId === personId);
  });
}

/** The leaders of a run, in the order its events first name them. */
export function leadersOfRun(events: readonly ChatSimEvent[]): string[] {
  const leaders: string[] = [];
  for (const event of events) {
    if (event.leader && !leaders.includes(event.leader)) leaders.push(event.leader);
  }
  return leaders;
}

/** One earlier message of a conversation, as the request's history carries it. */
export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * The conversation before the message being sent, read from the request's
 * `history`: every entry with a `user` or `assistant` role and words, less
 * a last entry that is the message itself (the dashboard sends the history
 * with the new message already in it). Anything else in the history is left
 * out.
 *
 * @param history The request's `history` field, unchecked.
 * @param message The message being sent.
 */
export function earlierChatMessages(history: unknown, message: string): ChatHistoryMessage[] {
  if (!Array.isArray(history)) return [];
  const earlier: ChatHistoryMessage[] = [];
  for (const entry of history) {
    const role = (entry as { role?: unknown } | null)?.role;
    const content = (entry as { content?: unknown } | null)?.content;
    if ((role === 'user' || role === 'assistant') && typeof content === 'string' && content.trim() !== '') {
      earlier.push({ role, content });
    }
  }
  const last = earlier[earlier.length - 1];
  if (last && last.role === 'user' && last.content.trim() === message.trim()) earlier.pop();
  return earlier;
}

/**
 * What a rebuilt agent is told of the conversation it has no memory of,
 * placed before the visitor's new message: each earlier question and
 * answer in order, then a line that says the next message is the new one.
 *
 * @param earlier The conversation so far, from {@link earlierChatMessages}.
 * @param personName The person the agent speaks for.
 */
export function chatHistoryPreamble(earlier: readonly ChatHistoryMessage[], personName: string): string {
  const lines = earlier.map(entry => `${entry.role === 'user' ? 'Visitor' : personName}: ${entry.content}`);
  return [
    'This conversation was already under way. What was said so far, in order:',
    ...lines,
    'Go on from there. The visitor now says:',
  ].join('\n');
}
