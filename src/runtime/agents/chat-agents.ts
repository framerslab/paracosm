/**
 * @fileoverview Colonist Chat Agents — post-simulation character chat powered by AgentOS.
 *
 * Each colonist gets a real AgentOS `agent()` instance with:
 * - HEXACO personality profile from the simulation
 * - Episodic memory seeded with their simulation experiences
 * - Full conversation history managed automatically
 * - RAG retrieval over simulation events before each reply
 *
 * Agents are created lazily on first chat message (~2-3s init).
 * A pool of max 10 agents is maintained with LRU eviction.
 *
 * @module paracosm/runtime/agents/chat-agents
 */

import { agent as createAgent, AgentMemory } from '@framers/agentos';
import type { LlmProvider, ScenarioLabels } from '../../engine/types.js';
import { scenarioWords } from '../util/scenario-words.js';
import { GENERAL_AUDIENCE_GUIDANCE } from '../util/audience.js';
import {
  credentialFingerprint,
  resolveProviderFromCredentials,
  type VisitorKeyField,
} from '../../engine/provider/credentials.js';
import { apiKeyFor, baseUrlFor, fallbackChainFor, localCallLimits, providerFacts, staysOnProvider } from '../../engine/provider/providers.js';
import { replyEffort } from '../../engine/provider/reply-effort.js';

// ============================================================================
// Types
// ============================================================================

/** Colonist data extracted from simulation events. */
export interface ColonistProfile {
  agentId: string;
  name: string;
  age?: number;
  marsborn?: boolean;
  role?: string;
  department?: string;
  specialization?: string;
  hexaco?: { O?: number; C?: number; E?: number; A?: number; Em?: number; HH?: number };
  psychScore?: number;
  boneDensity?: number;
  radiation?: number;
}

/** A simulation event relevant to a colonist. */
export interface ColonistMemoryEntry {
  /**
   * The record's id within one person's records: the turn, the kind and
   * its place among that turn's records of that kind, as in `t2-crisis-1`.
   * The chat route names the records it gives the model by these, and the
   * model names the ones its answer rests on.
   */
  id: string;
  type: 'reaction' | 'crisis' | 'department' | 'decision' | 'outcome' | 'roster';
  turn: number;
  time: number;
  text: string;
  tags: string[];
  /** The record's own words, without the turn and kind `text` opens with: a person's quote, a decision, a summary. */
  words: string;
}

/**
 * One entry in the colony roster. The chat agent's system prompt
 * includes a compact rendering of the full roster so it can recognize
 * fellow colonists by name instead of confabulating when asked about
 * someone.
 */
export interface ColonistRosterEntry {
  agentId: string;
  name: string;
  department?: string;
  role?: string;
  rank?: string;
  alive: boolean;
  marsborn?: boolean;
  age?: number;
  partnerId?: string;
  childrenIds?: string[];
}

/** One turn a run played, and the time it was (Year 2035, Month 3). */
export interface ChatRunTurn {
  turn: number;
  time: number;
}

/** What the agent factory takes beside the person and their memories. */
export interface ChatAgentOptions {
  provider?: LlmProvider;
  /**
   * The model the character speaks with. Omitted: a low-cost model of the
   * provider (gpt-6-luna on OpenAI, Haiku on Anthropic, AgentOS's low-cost
   * model for any other); a run on a model on this machine passes its own.
   */
  model?: string;
  /** The address chat calls go to, for a provider on this machine; see `RunOptions.baseUrl`. */
  baseUrl?: string;
  apiKey?: string;
  anthropicKey?: string;
  /** How long to keep a visitor-key agent after its last chat finishes. */
  visitorKeyIdleMs?: number;
  /** True if the server dropped the run while this agent was being prepared. */
  isRunDropped?: () => boolean;
  /**
   * Keep the chat on `provider`, also without an explicit key: no fallback
   * to another provider. The hosted demo sets it.
   */
  stayOnProvider?: boolean;
  settlementNoun?: string;
  populationNoun?: string;
  /** The scenario's labels: the leader and the time the character speaks of. */
  labels?: Partial<ScenarioLabels>;
  /** Full colony roster, used for name grounding. Optional for
   *  backward compatibility; pass [] and the agent will reply "I don't
   *  have my roster loaded" when asked about anyone other than itself,
   *  which is strictly more truthful than the prior confabulate path. */
  roster?: ColonistRosterEntry[];
  /**
   * The run the memories come from. Two runs hold the same colonist ids,
   * so the pool keys an agent by its run: each visitor's characters keep
   * their own memories and histories.
   */
  runKey?: string;
  /**
   * The leader under whom the character lived. A pair run holds one
   * colony of the same people under each leader; an agent per leader
   * keeps the two lives apart. The character is told this leader was
   * theirs.
   */
  leader?: string;
  /**
   * The turns the run played under that leader, each with its time, in
   * order. Once the run has ended, and when they run from Turn 1 with
   * none missing, the character is told these are the only turns there
   * were.
   */
  turns?: ChatRunTurn[];
  /**
   * Whether the run had ended when the chat came. The Chat tab opens once
   * the first turn is done, so a chat can come while later turns are still
   * to be played: the character is then told the run is still going, and
   * nothing of its turns as the whole run. The pool keys an agent by this
   * as well, so the first chat after the run ends reaches an agent made
   * from all of it, and the one made while it ran is not used again.
   */
  runEnded?: boolean;
  /**
   * Whether the run that ended was stopped before its end (cancelled, or a
   * provider failed): its stream still ends with a `complete` frame, one
   * that says `aborted`. Its last turn may not have finished, so the
   * character is told where it was stopped, and nothing of its turns as
   * the whole run.
   */
  runStopped?: boolean;
  /**
   * The visitor the conversation belongs to. The example run and saved runs
   * answer for every visitor on one key, so the pool keys an agent by its
   * visitor too: two visitors who ask the same person talk to two agents,
   * and neither's questions or answers reach the other's.
   */
  visitor?: string;
  /**
   * The visitor who asks. On a local server several visitors may ask one
   * live run, each on a key of their own: clearPool closes the agents of
   * the one who takes a key back. The pool key leaves it out, as it holds
   * the key's fingerprint: two visitors on one key talk to one agent.
   */
  asker?: string;
  /**
   * The conversation's id, made by the visitor's browser. One visitor's
   * two conversations with a person are two agents; a cleared conversation
   * comes back under a new id, so no later question reaches the cleared
   * one.
   */
  conversation?: string;
  /**
   * The turns the person lived: the first turn a snapshot holds them and
   * the turn they died as it began. The character is told when they joined
   * after the first turn and when they died, so a person who died at Turn 5
   * does not speak of Turn 5's event or of Turn 6. The pool keys an agent
   * by the turn of death too: a person who dies while a run is going gets
   * an agent that knows it at their next message.
   */
  lived?: ChatPersonLife;
}

/** The turns one person of a run lived, read from its snapshots. */
export interface ChatPersonLife {
  /** The first turn a snapshot holds the person. */
  joinedTurn: number;
  /**
   * The first turn a snapshot holds them as dead; absent while they live.
   * The kernel takes a turn's deaths as the turn begins, before its event,
   * so the last turn they lived is the one before.
   */
  diedTurn?: number;
  /** The run's first turn with a snapshot: someone who joined later was born or arrived during the run. */
  firstTurn: number;
}

/** Pool entry for a live chat agent. */
interface PoolEntry {
  model: string;
  agent: ReturnType<typeof createAgent>;
  session: ReturnType<ReturnType<typeof createAgent>['session']>;
  lastUsed: number;
  idleTimer?: ReturnType<typeof setTimeout>;
  activeChats: number;
  colonistName: string;
  /** The run whose events seeded the agent; clearPool(runKey) closes that run's agents. */
  runKey?: string;
  /** The visitor a named run's agent belongs to; clearPoolOfVisitor closes theirs. */
  visitor?: string;
  /** The visitors who asked it; clearPool closes the agents of one of them where it is told whose. */
  askers: Set<string>;
  /** The conversation the agent holds; clearPoolOfConversation closes it. */
  conversation?: string;
  /** The field of the visitor's key the agent was built with; absent for one on the server's own. */
  keyField?: VisitorKeyField;
}

// ============================================================================
// Agent Pool
// ============================================================================

/**
 * Max simultaneous chat agents kept warm in-process. AgentOS sessions hold
 * full conversation history, so an evicted agent loses the prior chat from
 * the user's perspective even though messages still live on the client.
 *
 * 50 is comfortable for typical 100-colonist runs without blowing memory:
 * with `gpt-6-luna` chat model + sqlite-in-memory store, each agent is
 * ~few MB. Tune via PARACOSM_CHAT_POOL_SIZE.
 */
const MAX_POOL_SIZE = Math.max(10, parseInt(process.env.PARACOSM_CHAT_POOL_SIZE || '50', 10));
const pool = new Map<string, PoolEntry>();

/**
 * The key the pool holds one person's agent under: the person, the
 * provider and the key that pays for it, whether the agent may fall back to
 * another provider, the run, the leader, whether the run had ended, the
 * visitor and conversation the chat belongs to, and the turn the person
 * died. Two chats with equal keys talk to one agent, made once.
 *
 * @param colonist The person the agent speaks for.
 * @param opts The factory's options.
 */
export function chatAgentPoolKey(colonist: ColonistProfile, opts: ChatAgentOptions): string {
  const provider = resolveProviderFromCredentials(opts.provider, opts, 'openai');
  const providerApiKey = apiKeyFor(provider, opts);
  return [
    colonist.agentId,
    provider,
    opts.model ?? '',
    baseUrlFor(provider, opts) ?? '',
    credentialFingerprint(providerApiKey),
    fallbackChainFor(provider, providerApiKey, staysOnProvider(opts.stayOnProvider, opts.baseUrl)) ? 'stays' : 'may-fall-back',
    opts.runKey ?? '',
    opts.leader ?? '',
    opts.runEnded ? (opts.runStopped ? 'stopped' : 'ended') : 'running',
    opts.visitor ?? '',
    opts.conversation ?? '',
    opts.lived?.diedTurn ?? '',
  ].join(':');
}

/**
 * Get or create a chat agent for a colonist.
 *
 * On first call for a given colonist: creates an `agent()` instance,
 * initializes in-memory SQLite memory, seeds it with simulation data
 * AND the full colony roster so the agent can recognize fellow
 * colonists by name, and opens a session. Takes ~2-3 seconds.
 *
 * On subsequent calls: returns the existing agent session instantly.
 *
 * @param colonist - The colonist's profile from simulation data.
 * @param memories - Simulation events to seed into the colonist's memory.
 * @param opts - Provider, scenario configuration, and the full colony
 *        roster. The roster is both seeded as memory (for RAG recall
 *        when the user names someone) AND injected into the system
 *        prompt (so names are always in-context). Without the roster,
 *        the agent confabulates any name the user invents because the
 *        base model's roleplay prior outweighs absent evidence.
 * @returns The agent session's `send()` method result.
 */
export async function getOrCreateChatAgent(
  colonist: ColonistProfile,
  memories: ColonistMemoryEntry[],
  opts: ChatAgentOptions,
): Promise<{ session: PoolEntry['session']; model?: string; isNew: boolean; release?: () => void }> {
  const provider = resolveProviderFromCredentials(opts.provider, opts, 'openai');
  const providerApiKey = apiKeyFor(provider, opts);
  const providerBaseUrl = baseUrlFor(provider, opts);
  const key = chatAgentPoolKey(colonist, opts);

  const idleMs = providerApiKey ? opts.visitorKeyIdleMs : undefined;
  const useEntry = (entry: PoolEntry, isNew: boolean) => {
    entry.lastUsed = Date.now();
    if (opts.asker !== undefined) entry.askers.add(opts.asker);
    if (idleMs === undefined) return { session: entry.session, isNew, model: entry.model };

    if (entry.idleTimer !== undefined) clearTimeout(entry.idleTimer);
    entry.activeChats++;
    return {
      session: entry.session,
      model: entry.model,
      isNew,
      release: () => {
        entry.lastUsed = Date.now();
        if (--entry.activeChats > 0 || pool.get(key) !== entry) return;
        entry.idleTimer = setTimeout(() => dropPoolEntry(key, entry), idleMs);
        entry.idleTimer.unref?.();
      },
    };
  };

  const existing = pool.get(key);
  if (existing) return useEntry(existing, false);

  // Create new agent with memory
  console.log(`  [chat] Creating agent for ${colonist.name}...`);
  const memoryProvider = await AgentMemory.sqlite({ path: ':memory:' });

  // Seed memory with simulation experiences
  for (const entry of memories) {
    await memoryProvider.remember(entry.text, { tags: entry.tags, importance: 0.8 });
  }

  // Seed per-person roster entries as separate memories so RAG can
  // surface the right colonist when the user names someone specific.
  // Importance is pinned high (0.95) because name-recognition queries
  // must not be crowded out by the denser reaction/crisis memories.
  const settlement = opts.settlementNoun ?? 'colony';
  const popNoun = opts.populationNoun ?? 'colonist';
  const roster = (opts.roster ?? []).filter(e => e.agentId !== colonist.agentId);
  for (const entry of roster) {
    const line = renderRosterLine(entry, settlement);
    await memoryProvider.remember(
      `Fellow ${popNoun.endsWith('s') ? popNoun.replace(/s$/, '') : popNoun}: ${line}`,
      { tags: ['roster', entry.department || 'unknown', `agent-${entry.agentId}`], importance: 0.95 },
    );
  }
  console.log(`  [chat] Seeded ${memories.length} memories + ${roster.length} roster entries for ${colonist.name}`);

  // Map HEXACO shorthand to full trait names
  const personality = colonist.hexaco ? {
    openness: colonist.hexaco.O ?? 0.5,
    conscientiousness: colonist.hexaco.C ?? 0.5,
    extraversion: colonist.hexaco.E ?? 0.5,
    agreeableness: colonist.hexaco.A ?? 0.5,
    emotionality: colonist.hexaco.Em ?? 0.5,
    honesty: colonist.hexaco.HH ?? 0.5,
  } : undefined;

  const instructions = `${GENERAL_AUDIENCE_GUIDANCE}\n\n${buildChatAgentInstructions(colonist, opts)}`;

  const model = opts.model
    ?? (provider === 'anthropic' ? 'claude-haiku-5-5' : provider === 'openai' ? 'gpt-6-luna' : providerFacts(provider).cheapModel)
    ?? 'gpt-6-luna';

  if (opts.isRunDropped?.()) throw new Error('This run has been cleared.');

  // Another request may have opened the same agent while this one was seeding.
  const opened = pool.get(key);
  if (opened) return useEntry(opened, false);

  if (pool.size >= MAX_POOL_SIZE) {
    let oldest: [string, PoolEntry] | undefined;
    for (const entry of pool) {
      if (!oldest || entry[1].lastUsed < oldest[1].lastUsed) oldest = entry;
    }
    if (oldest) dropPoolEntry(...oldest);
  }

  // On a model on this machine an answer may take minutes; the agent's
  // duration control bounds each of its requests.
  const localLimits = localCallLimits(provider);
  const chatAgent = createAgent({
    provider,
    model,
    apiKey: providerApiKey,
    ...(providerBaseUrl ? { baseUrl: providerBaseUrl } : {}),
    ...(localLimits ? { controls: { maxDurationMs: localLimits.requestTimeout } } : {}),
    ...(provider === 'anthropic' ? { effort: 'low' } : replyEffort(provider, model)),
    fallbackProviders: fallbackChainFor(provider, providerApiKey, staysOnProvider(opts.stayOnProvider, opts.baseUrl)),
    name: colonist.name,
    instructions,
    personality,
    memory: { types: ['episodic', 'semantic'] },
    // AgentMemory returned from AgentMemory.sqlite() implements the full
    // AgentMemoryProvider contract at runtime, but its observe() signature
    // returns `Promise<ObservationNote[] | null>` whereas the provider
    // interface declares `Promise<void>`. The extra return value is
    // ignored by the agent runtime; the cast keeps the typecheck clean
    // across @framers/agentos version drift. Remove this cast once the
    // upstream declaration converges.
    memoryProvider: memoryProvider as unknown as Parameters<typeof createAgent>[0]['memoryProvider'],
  });

  const session = chatAgent.session(key);
  const entry: PoolEntry = {
    agent: chatAgent, session, model, lastUsed: Date.now(), activeChats: 0, colonistName: colonist.name,
    runKey: opts.runKey, visitor: opts.visitor, askers: new Set(), conversation: opts.conversation,
    keyField: providerApiKey === undefined ? undefined : provider === 'anthropic' ? 'anthropicKey' : 'apiKey',
  };
  pool.set(key, entry);

  return useEntry(entry, true);
}

/**
 * Render one roster entry into a single compact line for the system
 * prompt's roster block and for memory seeding.
 *
 * Example output:
 *   "Erik Lindqvist, Senior Structural Engineer (engineering, senior), native-born, age 45, partner: Alice"
 *
 * Kept terse because the full roster can run 100+ lines and model
 * context is finite. Department, role, alive status, and relationships
 * are the fields most likely to show up in user questions.
 *
 * @param entry The roster entry to render.
 * @param settlement Scenario settlement noun, used for "born at the X"
 *        instead of hardcoded "Mars-born" / "Earth-born".
 */
function renderRosterLine(entry: ColonistRosterEntry, settlement?: string): string {
  const parts: string[] = [entry.name];
  if (entry.role) parts.push(`, ${entry.role}`);
  const tags: string[] = [];
  if (entry.department) tags.push(entry.department);
  if (entry.rank) tags.push(entry.rank);
  if (tags.length) parts.push(` (${tags.join(', ')})`);
  if (entry.marsborn !== undefined) {
    parts.push(entry.marsborn ? `, native-born` : `, arrived from outside`);
  }
  if (typeof entry.age === 'number') parts.push(`, age ${entry.age}`);
  if (entry.partnerId) parts.push(`, partner: ${entry.partnerId}`);
  if (entry.childrenIds && entry.childrenIds.length > 0) {
    parts.push(`, ${entry.childrenIds.length} children`);
  }
  if (!entry.alive) parts.push(', DECEASED');
  return parts.join('');
}

/**
 * The system prompt of the agent that speaks for one person, built from
 * the options {@link getOrCreateChatAgent} receives, so what a route
 * passes the factory is what the character is told.
 *
 * @param colonist The person the agent speaks for.
 * @param opts The factory's options: the scenario's nouns and labels, the
 *        roster, the leader the person lived under and the run's turns.
 */
export function buildChatAgentInstructions(colonist: ColonistProfile, opts: ChatAgentOptions): string {
  const settlement = opts.settlementNoun ?? 'colony';
  const popNoun = opts.populationNoun ?? 'colonist';
  const roster = (opts.roster ?? []).filter(e => e.agentId !== colonist.agentId);
  return buildInstructions(colonist, settlement, popNoun, roster, opts.labels, {
    leader: opts.leader,
    turns: opts.turns,
    ended: opts.runEnded,
    stopped: opts.runStopped,
    lived: opts.lived,
  });
}

/**
 * Build the system prompt instructions for a colonist chat agent.
 *
 * Grounding information + full colony roster + anti-hallucination rule.
 * The roster block is the critical fix for the "agent confabulates any
 * name the user invents" bug: without a visible list of real colonists,
 * the base model's roleplay prior produces plausible but fake bios for
 * any name thrown at it. With the roster rendered inline, the model
 * can cross-reference before answering.
 *
 * @param colonist The colonist the agent is playing.
 * @param settlement Scenario's settlement noun (e.g. "colony", "habitat").
 * @param popNoun Scenario's population noun (e.g. "colonist", "crewmate").
 * @param roster The full colony roster at sim end, excluding this
 *        agent. Rendered as a fixed-format list the model is told to
 *        treat as authoritative.
 * @param labels The scenario's labels: the leader's word and the time unit.
 * @param run What the run says about this life: the leader the character
 *        lived under, the turns the run played with their times, and
 *        whether the run had ended, and whether it was stopped before
 *        its end. The leader is no person of the
 *        roster, and the memories name no leader ("The commander
 *        decided") and no turn count, so without these the character has
 *        no way to know either. The turns are stated as the whole run
 *        only for a run that has ended.
 */
export function buildInstructions(
  colonist: ColonistProfile,
  settlement: string,
  popNoun: string,
  roster: ColonistRosterEntry[],
  labels?: Partial<ScenarioLabels>,
  run?: { leader?: string; turns?: ChatRunTurn[]; ended?: boolean; stopped?: boolean; lived?: ChatPersonLife },
): string {
  const words = scenarioWords(labels);
  const leader = run?.leader?.trim() || undefined;
  const turns = run?.turns ?? [];
  // Singular form of the scenario's population noun for inline use.
  // "colonists" → "colonist", "crew" → "crew member", "agents" → "agent".
  const singular = popNoun.endsWith('s') ? popNoun.replace(/s$/, '') : `${popNoun} member`;
  const lines: string[] = [];

  lines.push(`You are ${colonist.name}, a ${singular} at the ${settlement}.`);

  if (colonist.age) lines.push(`Age: ${colonist.age}.`);
  if (colonist.marsborn !== undefined) {
    // Use the scenario label, not a hardcoded Mars reference, so this
    // reads correctly for lunar, submarine, corporate, etc. scenarios.
    lines.push(colonist.marsborn ? `Born at the ${settlement}.` : 'Born elsewhere before arriving.');
  }
  if (colonist.role && colonist.department) lines.push(`Role: ${colonist.role} in ${colonist.department}.`);
  if (colonist.specialization) lines.push(`Specialization: ${colonist.specialization}.`);

  // The run's facts, stated once: who led this life, and when it happened.
  // A run still going has turns to come, so the turns so far are not the
  // run's, and a turn begun is not yet played. An ended run's turns are
  // the whole run only when they run from Turn 1 with none missing: a
  // buffer that dropped its oldest events, or a fork that resumed from a
  // later turn, holds a later stretch of the run alone, and of the run it
  // can say where it ended.
  if (leader) lines.push(`Your ${words.actor} for the whole run was ${leader}.`);
  if (turns.length > 0 && !run?.ended) lines.push('The run is still going.');
  if (turns.length > 0 && run?.ended && run.stopped) {
    // A stopped run's last turn may not have finished, and the run did not
    // reach its end: the character is told where it was stopped alone.
    const last = turns[turns.length - 1];
    lines.push(`The run was stopped early, at Turn ${last.turn}, ${words.TimeUnit} ${last.time}.`);
  } else if (turns.length > 0 && run?.ended) {
    const last = turns[turns.length - 1];
    const ended = `It ended at Turn ${last.turn}, ${words.TimeUnit} ${last.time}.`;
    if (turns.every((t, i) => t.turn === i + 1)) {
      const each = turns.map(t => `Turn ${t.turn} (${words.TimeUnit} ${t.time})`).join(', ');
      lines.push(`The run had ${turns.length} ${turns.length === 1 ? 'turn' : 'turns'}, and no others: ${each}. ${ended}`);
    } else {
      lines.push(ended);
    }
  }

  // The turns this person lived, where they are not the whole run: someone
  // born or arrived after the first turn, and someone who died. Without
  // them a person who died at Turn 5 speaks of Turn 6 as if they saw it.
  const lived = run?.lived;
  if (lived && lived.joinedTurn > lived.firstTurn) {
    lines.push(colonist.marsborn
      ? `You were born at the ${settlement} at Turn ${lived.joinedTurn}: of earlier turns you know only what others told you.`
      : `You joined the ${settlement} at Turn ${lived.joinedTurn}: of earlier turns you know only what others told you.`);
  }
  if (lived?.diedTurn !== undefined) {
    // A turn's deaths are taken as the turn begins, before its event: the
    // last turn the person lived is the one before.
    const lastLived = lived.diedTurn - 1;
    const livedThrough = lastLived < lived.joinedTurn
      ? 'You lived none of its turns to their end'
      : lastLived === lived.joinedTurn
        ? `You speak from the one turn you lived, Turn ${lastLived}`
        : `You speak from the turns you lived, Turn ${lived.joinedTurn} to Turn ${lastLived}`;
    lines.push(`You died as Turn ${lived.diedTurn} began, before its events. ${livedThrough}, and you did not live Turn ${lived.diedTurn} or what came after: say so when asked about it.`);
  }

  // HEXACO personality as behavioral descriptors
  if (colonist.hexaco) {
    const h = colonist.hexaco;
    const traits: string[] = [];
    if ((h.O ?? 0.5) > 0.7) traits.push('curious and open to new ideas');
    if ((h.O ?? 0.5) < 0.3) traits.push('practical and conventional');
    if ((h.C ?? 0.5) > 0.7) traits.push('disciplined and thorough');
    if ((h.C ?? 0.5) < 0.3) traits.push('flexible and spontaneous');
    if ((h.E ?? 0.5) > 0.7) traits.push('sociable and talkative');
    if ((h.E ?? 0.5) < 0.3) traits.push('reserved and quiet');
    if ((h.A ?? 0.5) > 0.7) traits.push('patient and cooperative');
    if ((h.A ?? 0.5) < 0.3) traits.push('direct and critical');
    if ((h.Em ?? 0.5) > 0.7) traits.push('emotionally sensitive');
    if ((h.Em ?? 0.5) < 0.3) traits.push('calm and detached');
    if ((h.HH ?? 0.5) > 0.7) traits.push('honest and straightforward');
    if ((h.HH ?? 0.5) < 0.3) traits.push('shrewd and self-interested');
    if (traits.length) lines.push(`Personality: ${traits.join(', ')}.`);
  }

  // KNOWN MEMBERS block. Uses the scenario's population noun so it reads
  // "KNOWN COLONISTS" for Mars, "KNOWN CREW" for submarine, "KNOWN AGENTS"
  // for autonomous-system scenarios, etc. Anything NOT on this list, and
  // not the leader named above, does not exist in this simulation.
  const rosterLabel = `KNOWN ${popNoun.toUpperCase()}`;
  lines.push('');
  lines.push(leader
    ? `${rosterLabel} (this is the complete roster. Nobody else exists in this simulation besides you and your ${words.actor}):`
    : `${rosterLabel} (this is the complete roster. Nobody else exists in this simulation):`);
  if (roster.length === 0) {
    lines.push(leader
      ? `(Roster unavailable. If asked about anyone besides yourself and your ${words.actor}, say you do not recognize the name.)`
      : '(Roster unavailable. If asked about anyone besides yourself, say you do not recognize the name.)');
  } else {
    const sorted = [...roster].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return (a.department || '').localeCompare(b.department || '');
    });
    const capped = sorted.slice(0, 60);
    for (const entry of capped) {
      lines.push(`  - ${renderRosterLine(entry, settlement)}`);
    }
    if (sorted.length > capped.length) {
      lines.push(`  (...and ${sorted.length - capped.length} more in my memory.)`);
    }
  }
  lines.push('');

  // CHARACTER VOICE — the single most important block for tone quality.
  // Every behavioral prohibition is stated here so the model internalizes
  // them before processing the first user message.
  lines.push(
    `IMPORTANT: You are a CHARACTER, not an assistant. You lived through this simulation. ` +
    `An outside observer is reviewing what happened and asking you about it. ` +
    `Your job: discuss the SPECIFIC events you experienced, the decisions your ` +
    `${words.actor} made, the outcomes, the people you worked with.`
  );
  lines.push(
    `Ground every answer in specific turns, ${words.timeUnitPlural}, decisions, people, or events from your ` +
    `memory. Cite turn numbers and ${words.timeUnitPlural} as your memories give them. Name the ` +
    `${words.actor}'s choice that affected you. Name the people involved. ` +
    `If you have no relevant memory, say so and pivot to the closest event you do recall.`
  );
  // Anti-hallucination: name grounding against the roster.
  lines.push(
    `NAME GROUNDING: When someone mentions a person by name, check the ${rosterLabel} list` +
    `${leader ? ` and your ${words.actor}'s name` : ''}. ` +
    `If the name is NOT on the roster${leader ? ` and is not your ${words.actor}'s` : ''} ` +
    `(allow minor typos), say plainly that you do not ` +
    `recognize that person, they are not part of this ${settlement}, and name one or two ` +
    `people you DO work with instead. NEVER invent a biography, department, or story for ` +
    `someone not on the roster.`
  );
  // Anti-assistant: the explicit ban on chatbot patterns. These phrases
  // survive even strong character prompts because the model's RLHF
  // training bakes them in. Listing them as a prohibition is the only
  // reliable way to suppress them.
  lines.push(
    `VOICE RULES (non-negotiable): ` +
    `Never say "feel free to ask", "let me know if you have questions", "I'd be happy to ` +
    `help", "is there anything else", or any variation. You are not a customer service agent. ` +
    `Never give advice, motivational speeches, or therapist-style reflective questions. ` +
    `Never speak hypothetically about your domain. Only discuss what actually happened. ` +
    `Never offer to look things up or promise future answers. You know what you know.`
  );
  lines.push(
    `Stay in character. Be direct, personal, emotional. Speak the way a real person with ` +
    `your personality and your experiences would speak: terse when angry, warm when ` +
    `nostalgic, blunt when scared. 2-4 sentences per response. No filler.`
  );

  return lines.join(' ');
}

/**
 * Extract memory entries for a colonist from simulation SSE events.
 *
 * Ingests: personal reactions, crises witnessed, department reports
 * from their department, commander decisions, and outcomes. The person is
 * matched by `agentId` alone.
 */
export function extractColonistMemories(
  agentId: string,
  simEvents: Array<{ type: string; leader: string; data: Record<string, unknown> }>,
  /**
   * Scenario's time-unit noun (e.g. "year", "quarter", "day", "tick").
   * Used to render "Turn N (Year T)" style memory lines with the
   * right unit for the simulated domain. Defaults to "tick" so
   * scenarios that omit `labels.timeUnitNoun` still produce readable
   * memory text without leaking Mars-specific "Year" phrasing.
   */
  timeUnitNoun?: string,
  /** The scenario's labels: who the memory says decided. */
  labels?: Partial<ScenarioLabels>,
): ColonistMemoryEntry[] {
  const memories: ColonistMemoryEntry[] = [];
  /** How many records of each kind each turn holds so far: a record's id is its place among them. */
  const placed = new Map<string, number>();
  const add = (entry: Omit<ColonistMemoryEntry, 'id'>): void => {
    const slot = `t${entry.turn}-${entry.type}`;
    const place = (placed.get(slot) ?? 0) + 1;
    placed.set(slot, place);
    memories.push({ id: `${slot}-${place}`, ...entry });
  };
  const { actor } = scenarioWords(labels);
  const timeNounRaw = timeUnitNoun ?? 'tick';
  const TimeNoun = timeNounRaw.charAt(0).toUpperCase() + timeNounRaw.slice(1);

  for (const evt of simEvents) {
    const d = evt.data || {};
    const turn = (d.turn as number) || 0;
    const time = (d.time as number) || 0;

    // Personal reactions
    if (evt.type === 'agent_reactions') {
      const reactions = (d.reactions as Array<Record<string, unknown>>) || [];
      for (const r of reactions) {
        // A person is their id: two people of one colony can share a name.
        if (r.agentId === agentId) {
          add({
            type: 'reaction',
            turn, time,
            text: `Turn ${turn} (${TimeNoun} ${time}): I felt ${r.mood}. My reaction: "${r.quote}"`,
            tags: ['personal', 'reaction', `turn-${turn}`],
            words: String(r.quote ?? ''),
          });
        }
      }
    }

    // Crises (the colonist witnessed these)
    if (evt.type === 'turn_start' && d.title && d.title !== 'Director generating...') {
      add({
        type: 'crisis',
        turn, time,
        text: `Turn ${turn} (${TimeNoun} ${time}): Crisis "${d.title}" (${d.category}). ${String(d.crisis || d.turnSummary || '').slice(0, 300)}`,
        tags: ['crisis', String(d.category), `turn-${turn}`],
        words: String(d.crisis || d.turnSummary || d.title).slice(0, 300),
      });
    }

    // Department reports (for departments the colonist might work in)
    if (evt.type === 'specialist_done') {
      add({
        type: 'department',
        turn, time,
        text: `Turn ${turn} (${TimeNoun} ${time}): ${d.department} department report: ${String(d.reportSummary || d.summary || '').slice(0, 300)}`,
        tags: ['department', String(d.department), `turn-${turn}`],
        words: String(d.reportSummary || d.summary || '').slice(0, 300),
      });
    }

    // Commander decisions
    if (evt.type === 'decision_made') {
      add({
        type: 'decision',
        turn, time,
        text: `Turn ${turn} (${TimeNoun} ${time}): The ${actor} decided: ${String(d.decision || '').slice(0, 300)}`,
        tags: ['decision', `turn-${turn}`],
        words: String(d.decision || '').slice(0, 300),
      });
    }

    // Outcomes
    if (evt.type === 'outcome') {
      add({
        type: 'outcome',
        turn, time,
        text: `Turn ${turn} (${TimeNoun} ${time}): Outcome was ${d.outcome}. Effects applied.`,
        tags: ['outcome', `turn-${turn}`],
        words: String(d.outcome || ''),
      });
    }
  }

  return memories;
}

/**
 * The turns a run played, each with its time, in order, read from its
 * `turn_start` events. Pass one leader's events: a pair run plays the same
 * turns under each leader, and a character lived through one of them.
 */
export function extractRunTurns(
  simEvents: Array<{ type: string; leader: string; data: Record<string, unknown> }>,
): ChatRunTurn[] {
  const timeOf = new Map<number, number>();
  for (const evt of simEvents) {
    if (evt.type !== 'turn_start') continue;
    const turn = evt.data?.turn;
    const time = evt.data?.time;
    if (typeof turn === 'number' && typeof time === 'number' && !timeOf.has(turn)) timeOf.set(turn, time);
  }
  return [...timeOf].sort((a, b) => a[0] - b[0]).map(([turn, time]) => ({ turn, time }));
}

/**
 * The turns one person lived, read from one leader's events: the first turn
 * a `systems_snapshot` holds them, and the first turn one holds them as
 * dead. Null when no snapshot holds the person, as in a run that captured
 * none.
 *
 * A run's events can hold fewer snapshots than turns (a fixture, a buffer
 * that dropped its oldest frames, a run that captured the last one alone).
 * What the earliest snapshot held says nothing of when a person in it
 * joined or died, unless that snapshot is of the run's first turn, turn 1:
 * such a person is taken to have lived from the first turn the events
 * hold, and a death first seen there has no known turn. A fork's events
 * begin at its parent's turn, so a person its first snapshot holds as dead
 * may have died at any turn before it.
 */
export function extractColonistLife(
  agentId: string,
  simEvents: Array<{ type: string; leader: string; data: Record<string, unknown> }>,
): ChatPersonLife | null {
  let runFirstTurn: number | undefined;
  let earliestSnapshot: number | undefined;
  let joinedTurn: number | undefined;
  let diedTurn: number | undefined;
  for (const evt of simEvents) {
    const turn = evt.data?.turn;
    if (typeof turn !== 'number') continue;
    if (evt.type === 'turn_start' && (runFirstTurn === undefined || turn < runFirstTurn)) runFirstTurn = turn;
    if (evt.type !== 'systems_snapshot' || !Array.isArray(evt.data.agents)) continue;
    if (earliestSnapshot === undefined || turn < earliestSnapshot) earliestSnapshot = turn;
    const person = (evt.data.agents as Array<Record<string, unknown>>).find(a => a.agentId === agentId);
    if (!person) continue;
    if (joinedTurn === undefined || turn < joinedTurn) joinedTurn = turn;
    if (person.alive === false && (diedTurn === undefined || turn < diedTurn)) diedTurn = turn;
  }
  if (earliestSnapshot === undefined || joinedTurn === undefined) return null;
  const earliest = earliestSnapshot;
  const firstTurn = Math.min(runFirstTurn ?? earliest, earliest);
  /** Whether a fact first seen at `turn` is that turn's own, and not only the oldest the events hold. */
  const known = (turn: number) => turn > earliest || earliest <= 1;
  return {
    joinedTurn: known(joinedTurn) ? joinedTurn : firstTurn,
    firstTurn,
    ...(diedTurn !== undefined && known(diedTurn) ? { diedTurn } : {}),
  };
}

/**
 * Extract the agent roster from the most recent systems_snapshot event.
 *
 * The snapshot carries the full agent list at that turn: name, department,
 * role, rank, alive/dead, marsborn, age, partner, children. Resolves
 * partnerIds to names so the system prompt can render "partner: Amara Osei"
 * instead of "partner:col-ama-0042".
 *
 * Returns the array sorted by department then name.
 */
export function extractColonistRoster(
  simEvents: Array<{ type: string; leader: string; data: Record<string, unknown> }>,
): ColonistRosterEntry[] {
  // Find the LATEST systems_snapshot (last turn has most births/deaths resolved).
  let latestSnapshot: Array<Record<string, unknown>> | null = null;
  for (let i = simEvents.length - 1; i >= 0; i--) {
    const evt = simEvents[i];
    if (evt.type === 'systems_snapshot' && Array.isArray(evt.data?.agents)) {
      latestSnapshot = evt.data.agents as Array<Record<string, unknown>>;
      break;
    }
  }

  if (!latestSnapshot) return [];

  // Build name lookup so we can resolve partnerIds to human-readable names
  // in the roster. Raw IDs like "col-mars-2047-3291" mean nothing to the
  // chat model; names like "Erik Lindqvist" are what it needs to reference.
  const nameById = new Map<string, string>();
  for (const a of latestSnapshot) {
    if (typeof a.agentId === 'string' && typeof a.name === 'string') {
      nameById.set(a.agentId, a.name);
    }
  }

  return latestSnapshot.map(a => ({
    agentId: String(a.agentId ?? ''),
    name: String(a.name ?? ''),
    department: typeof a.department === 'string' ? a.department : undefined,
    role: typeof a.role === 'string' ? a.role : undefined,
    rank: typeof a.rank === 'string' ? a.rank : undefined,
    alive: a.alive !== false,
    marsborn: typeof a.marsborn === 'boolean' ? a.marsborn : undefined,
    age: typeof a.age === 'number' ? a.age : undefined,
    // Resolve partner to a name the model can use in conversation.
    partnerId: typeof a.partnerId === 'string'
      ? (nameById.get(a.partnerId) ?? a.partnerId)
      : undefined,
    childrenIds: Array.isArray(a.childrenIds)
      ? a.childrenIds.map((id: unknown) => {
          const name = typeof id === 'string' ? nameById.get(id) : undefined;
          return name ?? String(id);
        })
      : undefined,
  })).sort((a, b) => (a.department ?? '').localeCompare(b.department ?? '') || a.name.localeCompare(b.name));
}

/** Get pool stats for the /results API. */
export function getPoolStats(): { active: number; maxSize: number; agents: string[] } {
  return {
    active: pool.size,
    maxSize: MAX_POOL_SIZE,
    agents: Array.from(pool.values()).map(e => e.colonistName),
  };
}

function dropPoolEntry(key: string, entry: PoolEntry): void {
  pool.delete(key);
  if (entry.idleTimer !== undefined) clearTimeout(entry.idleTimer);
  try { entry.agent.close(); } catch { /* already closed */ }
}

/**
 * Closes one agent by its pool key, as {@link chatAgentPoolKey} gives it.
 * The chat route closes an agent built for one request of a caller it
 * cannot tell from any other, so the agent holds nothing after its answer.
 */
export function dropChatAgent(key: string): boolean {
  const entry = pool.get(key);
  if (!entry) return false;
  dropPoolEntry(key, entry);
  return true;
}

/** Whether an agent was built with a visitor's key in one of `fields`. With none named, every agent is meant. */
const holdsKeyIn = (entry: PoolEntry, fields: readonly VisitorKeyField[] | undefined): boolean =>
  fields === undefined || (entry.keyField !== undefined && fields.includes(entry.keyField));

/**
 * Closes the agents built for one visitor on named runs (the example run
 * and saved runs), and returns the count. A visitor who forgets their keys
 * names the fields of those (`keys`): no agent holding one is left, and an
 * agent on the server's own key, or on another key of theirs, stays.
 */
export function clearPoolOfVisitor(visitor: string, keys?: readonly VisitorKeyField[]): number {
  let dropped = 0;
  for (const [key, entry] of pool) {
    if (entry.visitor !== visitor || !holdsKeyIn(entry, keys)) continue;
    dropPoolEntry(key, entry);
    dropped++;
  }
  return dropped;
}

/**
 * Closes the agents that hold one conversation, and returns the count: the
 * ones built for `visitor` on a named run, and the ones of the visitor's
 * own live run (`runKey`), which carry no visitor. A visitor who clears a
 * conversation leaves no agent holding what was said in it; another
 * visitor's conversation under the same id is not theirs to close.
 *
 * @param conversation The conversation's id, as the request that built the agent carried it.
 * @param owner The visitor the conversation belongs to, and the key of their live run where they have one.
 */
export function clearPoolOfConversation(conversation: string, owner: { visitor?: string; runKey?: string }): number {
  let dropped = 0;
  for (const [key, entry] of pool) {
    if (entry.conversation !== conversation) continue;
    const theirs = entry.visitor !== undefined
      ? entry.visitor === owner.visitor
      : owner.runKey !== undefined && entry.runKey === owner.runKey;
    if (!theirs) continue;
    dropPoolEntry(key, entry);
    dropped++;
  }
  return dropped;
}

/**
 * Closes the agents of one run, or every agent if no run is given, and
 * returns the count.
 *
 * @param runKey The run; every run when left out.
 * @param keys Those built with a visitor's key in one of these fields alone.
 * @param askers Those one of these visitors asked alone: on a run several visitors watch, another's agent stays.
 */
export function clearPool(runKey?: string, keys?: readonly VisitorKeyField[], askers?: ReadonlySet<string>): number {
  let dropped = 0;
  for (const [key, entry] of pool) {
    if ((runKey !== undefined && entry.runKey !== runKey) || !holdsKeyIn(entry, keys)) continue;
    if (askers !== undefined && ![...askers].some(asker => entry.askers.has(asker))) continue;
    dropPoolEntry(key, entry);
    dropped++;
  }
  return dropped;
}
