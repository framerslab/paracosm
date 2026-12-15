/**
 * Agent Reactions — lightweight parallel LLM calls for all alive agents.
 *
 * Uses gpt-4o-mini (or configured cheap model) to generate 1-2 sentence
 * reactions from each agent based on their personality, role, health,
 * and the crisis outcome. All calls run in parallel via Promise.all.
 *
 * Cost envelope (rough, varies with model and prompt size):
 *   gpt-4o-mini:      ~$0.0002 per agent per turn
 *   claude-haiku-5-5: ~$0.0004 per agent per turn
 *
 * 100 agents × 6 turns × ~2 events/turn = 1,200 calls. On haiku that is
 * roughly $0.50 per run just for reactions, so this is treated as first-class
 * cost telemetry and fed into `runSimulation()`'s `cost` tracker via the
 * `onUsage` option below. Lower by reducing maxConcurrent, turns, or events,
 * or by switching to a smaller model.
 */

import type { Agent, TurnOutcome } from '../../engine/core/state.js';
import { buildMemoryContext } from './agent-memory.js';
import { generateValidatedObject, type ValidatedObjectOptions } from '../../llm/generateValidatedObject.js';
import { ReactionBatchSchema } from '../validators/reactions.js';
import { buildReactionCues } from './cues/hexaco/translation.js';
import type { ScenarioLabels } from '../../engine/types.js';
import type { ModelCallLimits } from '../../engine/provider/providers.js';
import { scenarioWords } from '../util/scenario-words.js';
import { ageInYears } from '../../engine/core/time-unit.js';

export interface AgentReaction {
  agentId: string;
  name: string;
  age: number;
  department: string;
  role: string;
  specialization: string;
  marsborn: boolean;
  quote: string;
  mood: 'positive' | 'negative' | 'neutral' | 'anxious' | 'defiant' | 'hopeful' | 'resigned';
  intensity: number;
  hexaco: { O: number; C: number; E: number; A: number; Em: number; HH: number };
  psychScore: number;
  boneDensity: number;
  radiation: number;
}

/** The turn's situation every reaction in a batch shares. */
export interface ReactionContext {
  eventTitle: string;
  eventCategory: string;
  /** Null on the first turn before the outcome roll, or when the
   *  director batch produced zero events. String-interpolated into
   *  the per-agent prompt so null renders as "null", acceptable
   *  because the prompt already carries the full event context. */
  outcome: TurnOutcome | null;
  decision: string;
  time: number;
  turn: number;
  colonyMorale: number;
  colonyPopulation: number;
  /** Scenario's time-unit noun (e.g. "year", "quarter", "day", "tick");
   *  threaded through from the caller so the reaction system prompt
   *  reads "Turn N, Quarter T" for scenarios that aren't Mars-year
   *  shaped. Default `tick` when absent. */
  timeUnitNoun?: string;
  /** The scenario's labels: the people, the place and the leader. */
  labels?: Partial<ScenarioLabels>;
  /** Years in one unit of the run's time, for ages (1 when absent). */
  yearsPerUnit?: number;
}

/**
 * Static system prompt for batched reactions, one string per scenario.
 * The turn's situation (event, decision, outcome, morale, population)
 * goes in the user prompt via `buildBatchSituationContext`, and each
 * agent's block via `buildBatchAgentBlock`.
 *
 * Not marked for the prompt cache: what every batch shares (this prompt,
 * the schema block generateObject appends, the situation) is about 2,500
 * characters, far below the 4,096 tokens Anthropic caches for Claude
 * Haiku 4.5, and a turn's batches go out together, before any response
 * could write an entry. The 40 reaction calls of the live runs of
 * 3 November 2026 on gpt-5.4-nano read 0 cached tokens.
 */
export function buildBatchSystemPrompt(labels?: Partial<ScenarioLabels>): string {
  const w = scenarioWords(labels);
  return `You are each of several ${w.population} reacting to what just happened at your ${w.settlement}. Based on each person's personality, health, relationships, and memories, give a short reaction in their voice.

Keep reactions real. No heroic speeches. People under stress say blunt, honest things. Each person's reaction must sound distinctly like THAT person — their personality, health, and memories should color their voice. Do NOT start any reaction with "I can't believe".

OUTPUT FORMAT — you will receive a numbered list of agents preceded by a SHARED SITUATION block. Return ONLY a JSON object matching this shape:
{
  "reactions": [
    {"agentId":"<id>","quote":"1-2 sentences in first person","mood":"positive|negative|neutral|anxious|defiant|hopeful|resigned","intensity":0.0-1.0},
    ...
  ]
}

One entry per agent, in the same order, matching each agentId EXACTLY as given. No prose, no markdown fences, no explanation before or after.`;
}

/**
 * Per-call dynamic situation context, at the head of the user prompt so
 * the system prompt stays one string per scenario.
 */
export function buildBatchSituationContext(ctx: ReactionContext): string {
  const w = scenarioWords({ ...ctx.labels, timeUnitNoun: ctx.timeUnitNoun ?? ctx.labels?.timeUnitNoun });
  return `SHARED SITUATION:
Turn ${ctx.turn}, ${w.TimeUnit} ${ctx.time}. Event: "${ctx.eventTitle}" (${ctx.eventCategory}).
${w.Actor} decided: ${ctx.decision.slice(0, 200)}
Outcome: ${ctx.outcome}. Current morale: ${Math.round(ctx.colonyMorale * 100)}%. Population: ${ctx.colonyPopulation}.`;
}

/**
 * Render one agent's identity/history/memory block for a batched call.
 * Kept compact because a batch of 10 agents runs 10× this block in the
 * user prompt; even small per-agent inflation compounds fast.
 */
export function buildBatchAgentBlock(c: Agent, ctx: ReactionContext, reactionContextHook?: (agent: any, ctx: any) => string): string {
  const age = Math.floor(ageInYears(c, ctx.time, ctx.yearsPerUnit ?? 1));
  const h = c.hexaco;
  const bornLine = reactionContextHook ? reactionContextHook(c, ctx) : (c.core.marsborn ? 'Native-born.' : 'Arrived from outside.');

  const socialBits: string[] = [];
  if (c.social.partnerId) socialBits.push('partnered');
  if (c.social.childrenIds.length) socialBits.push(`${c.social.childrenIds.length} kids`);
  if (c.social.earthContacts > 3) socialBits.push(`${c.social.earthContacts} outside contacts`);
  if (c.social.earthContacts === 0 && !c.core.marsborn) socialBits.push('lost all outside contact');
  if ((c.health.boneDensityPct ?? 100) < 70) socialBits.push('severe bone loss');
  if ((c.health.cumulativeRadiationMsv ?? 0) > 1500) socialBits.push('high rad exposure');
  if (c.health.psychScore < 0.4) socialBits.push('depressed');

  const { TimeUnit } = scenarioWords({ ...ctx.labels, timeUnitNoun: ctx.timeUnitNoun ?? ctx.labels?.timeUnitNoun });
  const recentLine = c.narrative.lifeEvents.slice(-2).map(e => `${TimeUnit} ${e.time}: ${e.event}`).join('; ');
  const recentMem = (c.memory?.shortTerm ?? []).slice(-2).map(m => m.content.slice(0, 80)).join(' | ');
  const beliefs = (c.memory?.longTerm ?? []).slice(-2).join(' | ');

  // Bone and radiation move only under the Mars and Lunar physics; a
  // researcher in a lab has neither to report.
  const healthBits: string[] = [];
  if ((c.health.boneDensityPct ?? 100) < 100) healthBits.push(`bone ${(c.health.boneDensityPct ?? 100).toFixed(0)}%`);
  if ((c.health.cumulativeRadiationMsv ?? 0) > 0) healthBits.push(`rad ${(c.health.cumulativeRadiationMsv ?? 0).toFixed(0)}mSv`);
  healthBits.push(`psych ${c.health.psychScore.toFixed(2)}`);

  const cues = buildReactionCues(h);
  const lines = [
    `AGENT id=${c.core.id}`,
    `${c.core.name}, age ${age}, ${c.core.role} in ${c.core.department}. ${bornLine}`,
    `HEXACO O=${h.openness.toFixed(2)} C=${h.conscientiousness.toFixed(2)} E=${h.extraversion.toFixed(2)} A=${h.agreeableness.toFixed(2)} Em=${h.emotionality.toFixed(2)} HH=${h.honestyHumility.toFixed(2)}`,
  ];
  if (cues) lines.push(cues);
  lines.push(
    `Health: ${healthBits.join(' ')}${socialBits.length ? ` | ${socialBits.join(', ')}` : ''}`,
  );
  if (c.promotion) lines.push(`Promoted: ${c.promotion.role} by ${c.promotion.promotedBy}`);
  if (recentLine) lines.push(`History: ${recentLine}`);
  if (recentMem) lines.push(`Recent memory: ${recentMem}`);
  if (beliefs) lines.push(`Beliefs: ${beliefs}`);
  return lines.join('\n');
}

/**
 * Shape of one validated entry from ReactionBatchSchema. Kept local so
 * we don't leak Zod types through the reactions module's public surface.
 */
interface ReactionEntryPayload {
  agentId: string;
  quote: string;
  mood: AgentReaction['mood'];
  intensity: number;
}

/**
 * Join schema-validated reaction entries with their source agents to
 * produce fully-hydrated AgentReaction records. Missing agents or
 * entries are simply skipped (graceful degradation when the LLM drops
 * agents from the batch).
 */
function hydrateBatchReactions(
  entries: ReactionEntryPayload[],
  agents: Agent[],
  time: number,
  yearsPerUnit = 1,
): AgentReaction[] {
  const agentById = new Map(agents.map(a => [a.core.id, a]));
  const reactions: AgentReaction[] = [];
  for (const entry of entries) {
    const agent = agentById.get(entry.agentId);
    if (!agent) continue;
    reactions.push({
      agentId: agent.core.id,
      name: agent.core.name,
      age: Math.floor(ageInYears(agent, time, yearsPerUnit)),
      department: agent.core.department,
      role: agent.core.role,
      specialization: agent.career.specialization,
      marsborn: agent.core.marsborn,
      quote: entry.quote,
      mood: entry.mood,
      intensity: entry.intensity,
      hexaco: {
        O: +agent.hexaco.openness.toFixed(2),
        C: +agent.hexaco.conscientiousness.toFixed(2),
        E: +agent.hexaco.extraversion.toFixed(2),
        A: +agent.hexaco.agreeableness.toFixed(2),
        Em: +agent.hexaco.emotionality.toFixed(2),
        HH: +agent.hexaco.honestyHumility.toFixed(2),
      },
      psychScore: +agent.health.psychScore.toFixed(2),
      boneDensity: +(agent.health.boneDensityPct ?? 0).toFixed(0),
      radiation: +(agent.health.cumulativeRadiationMsv ?? 0).toFixed(0),
    });
  }
  return reactions;
}

/**
 * Generate reactions from all alive agents in parallel.
 * Uses cheap model (gpt-4o-mini / haiku) for cost efficiency.
 *
 * @param options.onUsage Optional callback invoked after every reaction LLM
 *        call. Lets the orchestrator fold agent-reaction spend (~100 calls
 *        per turn × however many turns) into the run-wide cost telemetry.
 *        Without this, reaction costs on Anthropic haiku (~$0.004/call)
 *        silently disappeared from `runSimulation().cost` even though the
 *        real API bill was accumulating.
 */
export async function generateAgentReactions(
  agents: Agent[],
  ctx: ReactionContext,
  options: {
    provider?: string;
    model?: string;
    /** Explicit provider API key for this run. */
    apiKey?: string;
    /** Keep every reaction call on `provider`, also without an explicit key: the run's `stayOnProvider`. */
    stayOnProvider?: boolean;
    /** The address reaction calls go to, for a provider on this machine; see `RunOptions.baseUrl`. */
    baseUrl?: string;
    /** How long a call may take on a model on this machine, and the run's stop signal. */
    limits?: ModelCallLimits;
    maxConcurrent?: number;
    reactionContextHook?: (agent: any, ctx: any) => string;
    onUsage?: (result: { usage?: { totalTokens?: number; promptTokens?: number; completionTokens?: number; costUSD?: number } }) => void;
    /**
     * Called with the raw caught error when a reaction LLM call throws.
     * Invoked AT MOST ONCE per batch even if every reaction throws: 100
     * identical quota errors in one turn would otherwise spam the
     * classifier. The orchestrator's provider-error flag is idempotent,
     * but keeping the log output manageable matters too.
     */
    onProviderError?: (err: unknown) => void;
    /**
     * Fires once per batched call with attempts + fallback flag so the
     * orchestrator can track schema retry rates on ReactionBatch. One
     * call per batch (roughly N_agents / batchSize calls per turn).
     */
    onSchemaAttempt?: (attempts: number, fellBack: boolean) => void;
    /**
     * Number of agents to pack into a single LLM call. Default 10.
     * Set to 1 to disable batching entirely (one call per agent, legacy
     * path). 10 is the sweet spot on haiku/mini: small enough that a
     * single bad batch only loses 10 reactions, large enough to make
     * the shared crisis context (~250 tok) pay off against the per-
     * agent block (~200 tok each).
     *
     * Cost math, 100 agents one turn on haiku:
     *   batchSize=1:  100 calls × (1500 in + 150 out) ≈ $0.18
     *   batchSize=10:  10 calls × (2500 in + 1500 out) ≈ $0.08
     *   batchSize=20:   5 calls × (4500 in + 3000 out) ≈ $0.06  (but
     *     output-token ceiling risks truncating the JSON array, and a
     *     single bad batch loses 20 reactions)
     */
    batchSize?: number;
    /**
     * Replaces the provider call (tests). Production callers omit it and
     * generateValidatedObject uses AgentOS.
     */
    generateObjectImpl?: ValidatedObjectOptions<typeof ReactionBatchSchema>['_generateObjectImpl'];
  } = {},
): Promise<AgentReaction[]> {
  const alive = agents.filter(c => c.health.alive);
  if (alive.length === 0) return [];
  const provider = (options.provider || 'openai') as any;
  const model = options.model || 'gpt-4o-mini';
  const maxConcurrent = options.maxConcurrent || 25;
  // Minimum batchSize is 2. The legacy per-agent path was deleted now
  // that the batched + schema-validated path handles all cases. Callers
  // passing 1 get clamped up; reactions always flow through generateValidatedObject.
  const batchSize = Math.max(2, Math.min(20, options.batchSize ?? 10));

  console.log(`  [agents] Generating ${alive.length} reactions via ${model} (batchSize=${batchSize})...`);
  const startTime = Date.now();

  // Groups of `batchSize` agents share a single LLM call. The system
  // prompt carries the instructions; the user prompt the turn's situation
  // and the agents' identity/history blocks. Outer `maxConcurrent` still
  // throttles API concurrency to avoid hitting provider rate limits on a
  // large colony.
  const chunks: Agent[][] = [];
  for (let i = 0; i < alive.length; i += batchSize) {
    chunks.push(alive.slice(i, i + batchSize));
  }

  const systemPrompt = buildBatchSystemPrompt(ctx.labels);
  const situationContext = buildBatchSituationContext(ctx);
  const reactions: AgentReaction[] = [];
  let firstBatchError: unknown = null;

  // Process chunks in parallel, throttled by maxConcurrent which bounds
  // concurrent BATCH calls rather than per-agent calls. With batchSize=10
  // and maxConcurrent=25, up to 250 agents can be in flight simultaneously,
  // which is fine for any realistic scenario.
  for (let i = 0; i < chunks.length; i += maxConcurrent) {
    const window = chunks.slice(i, i + maxConcurrent);
    const windowResults = await Promise.all(window.map(async (chunk) => {
      try {
        const userPrompt = [
          situationContext,
          '',
          `Generate one reaction per agent below, in order, returning a JSON object with a "reactions" array.`,
          '',
          ...chunk.map((c, idx) => `--- ${idx + 1}/${chunk.length} ---\n${buildBatchAgentBlock(c, ctx, options.reactionContextHook)}`),
        ].join('\n\n');

        const reactionsResult = await generateValidatedObject({
          provider,
          model,
          schema: ReactionBatchSchema,
          schemaName: 'ReactionBatch',
          systemTail: systemPrompt,
          prompt: userPrompt,
          // Batch of `batchSize` reactions (~200 tokens each incl.
          // intensity + reasoning). Cap at 4500 to cover 10-agent batches
          // with slack; scales down for smaller batches since the model
          // stops at the natural JSON close.
          maxTokens: 4500,
          ...(provider === 'anthropic' && /^claude-(?:haiku|sonnet|opus)-5-5$/.test(model)
            ? { effort: 'low' }
            : {}),
          apiKey: options.apiKey,
          ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
          limits: options.limits,
          stayOnProvider: options.stayOnProvider,
          _generateObjectImpl: options.generateObjectImpl,
          onUsage: options.onUsage,
          onProviderError: options.onProviderError,
          fallback: { reactions: [] },
        });
        const { object, fromFallback } = reactionsResult;
        options.onSchemaAttempt?.(reactionsResult.attempts, fromFallback);
        if (fromFallback) {
          if (firstBatchError == null) firstBatchError = new Error('reactions schema fallback');
          return [] as AgentReaction[];
        }
        return hydrateBatchReactions(object.reactions as ReactionEntryPayload[], chunk, ctx.time, ctx.yearsPerUnit ?? 1);
      } catch (err) {
        if (firstBatchError == null) firstBatchError = err;
        return [] as AgentReaction[];
      }
    }));
    for (const group of windowResults) reactions.push(...group);
  }

  if (firstBatchError != null) {
    options.onProviderError?.(firstBatchError);
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`  [agents] ${reactions.length}/${alive.length} reactions in ${elapsed}s (${chunks.length} batches)`);
  reactions.sort((a, b) => b.intensity - a.intensity);
  return reactions;
}
