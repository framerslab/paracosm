import type { ActorAuthorship } from '../../../engine/types.js';
import { useMemo } from 'react';
import type { SimEvent } from './useSSE';
import { ownAbort } from './forkHistory';

export interface AgentSnapshot {
  agentId: string;
  name: string;
  department: string;
  role: string;
  rank: 'junior' | 'senior' | 'lead' | 'chief';
  alive: boolean;
  marsborn: boolean;
  psychScore: number;
  age?: number;
  generation?: number;
  partnerId?: string;
  childrenIds: string[];
  featured: boolean;
  mood: string;
  shortTermMemory: string[];
}

export interface MetricsState {
  population: number;
  morale: number;
  foodMonthsReserve: number;
  waterLitersPerDay: number;
  powerKw: number;
  infrastructureModules: number;
  lifeSupportCapacity: number;
  scienceOutput: number;
  [key: string]: number;
}

export interface LeaderInfo {
  aiAuthorship?: ActorAuthorship;
  name: string;
  archetype: string;
  unit: string;
  hexaco: Record<string, number>;
  /** The orders the leader runs on, as the run's opening roster or the leader's artifact records them. */
  instructions?: string;
  /** A leader's scores on its own trait model, as the run records them: another model's leader shows these, not HEXACO's. */
  traitProfile?: { modelId: string; traits: Record<string, number> };
  quote?: string;
}

/**
 * Per-turn narrative event projected from the SSE stream. Populated by
 * `turn_start` and `event_start` events. The scenario layer calls these
 * "events" generically; the default label noun is `crisis` (Mars-
 * heritage) but scenarios override via `labels.eventNounSingular`. Field
 * `time` is legacy — tracked in audit F23 (generic time units).
 */
export interface TurnEventInfo {
  aiWrittenFields?: unknown;
  turn: number;
  time?: number;
  title: string;
  description?: string;
  category: string;
  emergent: boolean;
  turnSummary?: string;
}

/**
 * Per-leader dashboard projection. Field list identical to the old
 * `SideState`; renamed to domain-agnostic label since a leader isn't
 * conceptually a "side" (side-by-side is a rendering choice, not a
 * state-shape property). The rename sets up P2 arena's N-leader mode
 * without forcing the F2/F3 layout changes into this refactor.
 */
export interface ActorSideState {
  leader: LeaderInfo | null;
  metrics: MetricsState | null;
  prevMetrics: MetricsState | null;
  /**
   * Categorical statuses bag (world.statuses declarations), as of the
   * most recent `turn_done` event. Undefined for Mars-shape scenarios
   * that only declare numeric metrics. Added in the 0.7.x
   * worldSnapshot widening (Phase C).
   */
  statuses?: Record<string, string | boolean>;
  /**
   * Environment bag (world.environment declarations), as of the most
   * recent `turn_done` event. Same emit rule as statuses.
   */
  environment?: Record<string, number | string | boolean>;
  event: TurnEventInfo | null;
  events: ProcessedEvent[];
  /** Only Watch reads the opening. Reports and the grid keep the recorded events. */
  opening?: ProcessedEvent;
  /** Commander replies kept separately from the folded event list used by playback. */
  decisionEvents?: Map<string, ProcessedEvent>;
  popHistory: number[];
  moraleHistory: number[];
  deaths: number;
  /** Accumulated count per attributed death cause across all turns.
   *  Populated from the `turn_done` event's deathCauses field. Lets
   *  the UI render "DEATHS 8 (3 radiation · 2 accident · ...)" instead
   *  of a single faceless number. */
  deathCauses: Record<string, number>;
  tools: number;
  /** Set of unique tool names approved on this leader's side so tools
   *  stat counts unique forges, not per-call invocations. */
  toolNames: Set<string>;
  citations: number;
  decisions: number;
  pendingDecision: string;
  pendingRationale: string;
  /** Full stepwise CoT from the commander's reasoning schema field.
   *  Piped into the outcome event as `_reasoning` so the Reports tab can
   *  render it behind an expand. Empty string when the decision schema
   *  lacked the field (older runs before the Zod migration). */
  pendingReasoning: string;
  pendingPolicies: string[];
  pendingAiWrittenFields?: unknown;
  outcome: string | null;
  agentSnapshots: AgentSnapshot[][];
  currentEvents: Array<{ eventIndex: number; totalEvents: number; title: string; category: string }>;
}

export interface ProcessedEvent {
  id: string;
  type: string;
  turn?: number;
  time?: number;
  data: Record<string, unknown>;
}

/**
 * Per-call-site spend within a run. Keys are pipeline-stage labels the
 * orchestrator tags (director, commander, departments, judge, reactions,
 * other), and `verdict` once a run has been judged. Empty when the run
 * hasn't reported any calls yet.
 *
 * cacheReadTokens / cacheCreationTokens are present when a stage used
 * Anthropic prompt caching.
 */
export type CostSiteBreakdown = Record<
  string,
  {
    totalTokens: number;
    totalCostUSD: number;
    calls: number;
    cacheReadTokens?: number;
    cacheCreationTokens?: number;
    /** USD saved by caching on this site vs a no-cache hypothetical. */
    cacheSavingsUSD?: number;
  }
>;

export interface CostBreakdown {
  totalTokens: number;
  totalCostUSD: number;
  llmCalls: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
  cacheSavingsUSD?: number;
  breakdown?: CostSiteBreakdown;
  schemaRetries?: Record<string, { attempts: number; calls: number; fallbacks: number }>;
  forgeStats?: { attempts: number; approved: number; rejected: number; approvedConfidenceSum: number };
  /** True when every leader's run is on a model on this machine: the cost is $0 for that reason. */
  localModel?: boolean;
}

export interface GameState {
  /** Per-actor state, keyed by `actor.name` (matches SimEvent.leader). */
  actors: Record<string, ActorSideState>;
  /** Launch order. actorIds[0] renders in the first column, actorIds[1] second.
   *  F2/F3 will generalize to N-column rendering against the full list. */
  actorIds: string[];
  turn: number;
  time: number;
  maxTurns: number;
  seed: number;
  isRunning: boolean;
  isComplete: boolean;
  /** True when any actor in the run hit `sim_aborted` (server cancelled
   *  the run, watchdog tripped, etc.). Distinct from `isComplete`: an
   *  aborted run is also complete (no more events coming) but the UI
   *  should label per-turn empty cells as "interrupted" rather than
   *  "catching up", which implies the LLM is still working. */
  isAborted: boolean;
  /** Combined cost across all actors, and the verdict's where its frame says what it cost. */
  cost: CostBreakdown;
  /** Per-actor cost. Keyed by actor name so N-actor arena mode (P2)
   *  inherits per-actor accounting without another refactor. The verdict's
   *  is no actor's and is in {@link cost} alone. */
  costByActor: Record<string, CostBreakdown>;
}

/**
 * Eight-slot per-actor color palette. Slot 0 keeps the original
 * "visionary" amber + slot 1 the "engineer" teal so 2-actor pair runs
 * render unchanged. Slots 2-7 are new tokens defined in `theme/tokens.css`
 * with paired light/dark values that pass WCAG AA on both backgrounds.
 * For cohorts past 8 actors the slot index wraps via modulo — beyond
 * that point the constellation view (auto-engaged at 50+ actors) takes
 * over from any per-color identification anyway, so wrap-collision is
 * acceptable.
 */
const ACTOR_COLOR_TOKENS = [
  'var(--vis)',
  'var(--eng)',
  'var(--rust)',
  'var(--green)',
  'var(--violet)',
  'var(--coral)',
  'var(--sky)',
  'var(--olive)',
];

/**
 * Map an actor's launch-order index to the CSS custom property that
 * carries its color. Stable across renders and theme switches because
 * the underlying tokens carry the light/dark resolution themselves.
 */
export function getActorColorVar(index: number): string {
  return ACTOR_COLOR_TOKENS[((index % ACTOR_COLOR_TOKENS.length) + ACTOR_COLOR_TOKENS.length) % ACTOR_COLOR_TOKENS.length];
}

/**
 * Construct a fresh per-leader state. Exported so tests and future
 * reducers can initialize new leaders without replicating the field list.
 */
export function createEmptyActorSideState(): ActorSideState {
  return {
    leader: null, metrics: null, prevMetrics: null, event: null,
    events: [], popHistory: [], moraleHistory: [],
    deaths: 0, deathCauses: {}, tools: 0, toolNames: new Set<string>(), citations: 0, decisions: 0,
    pendingDecision: '', pendingRationale: '', pendingReasoning: '', pendingPolicies: [],
    outcome: null, agentSnapshots: [], currentEvents: [],
  };
}

/** Ends a leader's decision that waits on its outcome: the DECIDING chip and what it holds. */
function clearPendingDecision(side: ActorSideState): void {
  side.pendingDecision = '';
  side.pendingRationale = '';
  side.pendingReasoning = '';
  side.pendingPolicies = [];
  side.pendingAiWrittenFields = undefined;
}

function emptyCost(): CostBreakdown {
  return { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 };
}

/**
 * A commander decision checked against the bar its prompt stated: the
 * `barCheck` the run keeps for each decision in its artifact
 * (`scenarioExtensions.paracosmInternal.commanderDecisions`), out of 100.
 */
export interface DecisionBarCheck {
  /** The bold option's chance the prompt stated. */
  boldChance: number;
  /** The leader's bar the prompt stated. */
  bar: number;
  /** The bold option's chance is at least the bar. */
  clearsBar: boolean;
  /** The option chosen is a bold one. */
  choseBold: boolean;
  /** The choice is not the one the bar gives. */
  departs: boolean;
  /** The fact the reply named for a departure; "" for none. */
  departureFact: string;
  /** A departure whose reply named no fact for it. */
  unexplained: boolean;
}

/**
 * The run's cost with what its verdict cost added, as a stage of its own
 * (`breakdown.verdict`): the verdict's frame carries it (`_cost`), since the
 * call is no leader's. The cost as it is for a run with no verdict, and for
 * one judged before the frame said so.
 */
function withVerdictCost(cost: CostBreakdown, verdict: Readonly<Record<string, unknown>> | null | undefined): CostBreakdown {
  const own = verdict?._cost as Partial<CostBreakdown> | null | undefined;
  if (typeof own?.totalCostUSD !== 'number' || !Number.isFinite(own.totalCostUSD)) return cost;
  const spent = { totalTokens: own.totalTokens ?? 0, totalCostUSD: own.totalCostUSD, calls: own.llmCalls ?? 1 };
  return {
    ...cost,
    totalTokens: cost.totalTokens + spent.totalTokens,
    totalCostUSD: Math.round((cost.totalCostUSD + spent.totalCostUSD) * 10000) / 10000,
    llmCalls: cost.llmCalls + spent.calls,
    breakdown: { ...cost.breakdown, verdict: spent },
  };
}

/** What the game state reads from a leader's `result` event. */
export interface RunResultForState {
  /**
   * The runner's tag for the leader (its archetype in kebab case, such as
   * "visionary"), not the name the run's `sim` events carry.
   */
  leader: string;
  artifact?: unknown;
}

/**
 * The name a result's leader goes by in the stream. A `result` event names
 * its leader by the runner's tag, while the run's `sim` events carry the
 * leader's name ("Aria Chen"), which the artifact keeps under
 * `scenarioExtensions.paracosmInternal.leader.name`. A result whose artifact
 * names no leader is read by the event's own `leader`.
 */
function leaderNameOf(result: RunResultForState): string {
  const name = (result.artifact as { scenarioExtensions?: { paracosmInternal?: { leader?: { name?: unknown } } } } | undefined)
    ?.scenarioExtensions?.paracosmInternal?.leader?.name;
  return typeof name === 'string' && name.length > 0 ? name : result.leader;
}

/**
 * The orders and the trait profile a result's artifact records for its
 * leader (`scenarioExtensions.paracosmInternal.leader`), each left out where
 * it records none. A fork's result carries its artifact; a pair's does not.
 */
function recordedLeaderOf(artifact: unknown): Pick<LeaderInfo, 'instructions' | 'traitProfile'> {
  const leader = (artifact as { scenarioExtensions?: { paracosmInternal?: { leader?: unknown } } } | undefined)
    ?.scenarioExtensions?.paracosmInternal?.leader as { instructions?: unknown; traitProfile?: unknown } | undefined;
  const profile = leader?.traitProfile as { modelId?: unknown; traits?: unknown } | undefined;
  const traits = profile?.traits;
  const isTraits = typeof traits === 'object' && traits !== null && !Array.isArray(traits)
    && Object.values(traits).every(value => typeof value === 'number' && Number.isFinite(value));
  return {
    ...(typeof leader?.instructions === 'string' && leader.instructions.trim() ? { instructions: leader.instructions } : {}),
    ...(typeof profile?.modelId === 'string' && isTraits ? { traitProfile: { modelId: profile.modelId, traits: { ...(traits as Record<string, number>) } } } : {}),
  };
}

/**
 * The decisions a result's artifact records, by `turn:eventIndex`, each
 * with its bar check, or `undefined` for a decision recorded with none (a
 * reply that resolved no option the event offers).
 */
function decisionsOf(artifact: unknown): Map<string, DecisionBarCheck | undefined> {
  const checks = new Map<string, DecisionBarCheck | undefined>();
  const internal = (artifact as { scenarioExtensions?: { paracosmInternal?: { commanderDecisions?: unknown } } } | undefined)
    ?.scenarioExtensions?.paracosmInternal;
  const list = internal?.commanderDecisions;
  const decisions: unknown[] = Array.isArray(list) ? list : [];
  for (const entry of decisions) {
    const d = entry as { turn?: unknown; eventIndex?: unknown; barCheck?: unknown } | null;
    if (!d || typeof d.turn !== 'number') continue;
    const key = `${d.turn}:${typeof d.eventIndex === 'number' ? d.eventIndex : 0}`;
    checks.set(key, readBarCheck(d.barCheck));
  }
  return checks;
}

function decisionKey(turn: number | undefined, eventIndex: unknown): string {
  return `${turn ?? ''}:${Number(eventIndex ?? 0)}`;
}

function readBarCheck(value: unknown): DecisionBarCheck | undefined {
  const b = value as Record<string, unknown> | null | undefined;
  if (!b || typeof b.boldChance !== 'number' || typeof b.bar !== 'number') return undefined;
  return {
    boldChance: b.boldChance,
    bar: b.bar,
    clearsBar: b.clearsBar === true,
    choseBold: b.choseBold === true,
    departs: b.departs === true,
    departureFact: typeof b.departureFact === 'string' ? b.departureFact : '',
    unexplained: b.unexplained === true,
  };
}

/**
 * Pure reducer: fold a run's stream into the dashboard's state. Wrapped in
 * useMemo by the hook below; exported for direct unit testing without a
 * React render context. `results` are the run's `result` events: a
 * leader's artifact keeps each decision's check against
 * the bar its prompt stated. Older outcomes can recover it from the
 * result at the matching turn and event index. A result names its
 * leader by the runner's tag; the join goes by the name its artifact keeps.
 * `verdict` is the run's own verdict, whose cost joins its leaders'.
 */
export function computeGameState(
  sseEvents: SimEvent[],
  isComplete: boolean,
  results?: ReadonlyArray<RunResultForState>,
  verdict?: Readonly<Record<string, unknown>> | null,
): GameState {
  const state: GameState = {
    actors: {},
    actorIds: [],
    turn: 0, time: 0, maxTurns: 6, seed: 950,
    isRunning: false, isComplete, isAborted: false,
    cost: emptyCost(),
    costByActor: {},
  };

  /**
   * Resolve (or lazily create) per-leader state. First-seen order drives
   * actorIds so the dashboard's leader-column ordering is stable and
   * deterministic. Returns null only if the event's leader field is
   * empty (server-synthetic events like sim_saved).
   */
  const getActorSide = (actorName: string): ActorSideState | null => {
    if (!actorName) return null;
    let s = state.actors[actorName];
    if (!s) {
      s = createEmptyActorSideState();
      state.actors[actorName] = s;
      state.actorIds.push(actorName);
    }
    return s;
  };

  /** The leaders a fork's own frame named: no result refills the orders or profile that frame leaves out. */
  const forkLed = new Set<string>();

  for (let i = 0; i < sseEvents.length; i++) {
    const evt = sseEvents[i];
    const dd = evt.data || {};
    const actorName = evt.leader || '';

    // Per-leader cost tracking. Each event's _cost payload is the
    // CUMULATIVE spend for that leader, so we overwrite the slot rather
    // than accumulate. Combined totals get recomputed below.
    const evtCost = dd._cost as {
      totalTokens?: number;
      totalCostUSD?: number;
      llmCalls?: number;
      cacheReadTokens?: number;
      cacheCreationTokens?: number;
      cacheSavingsUSD?: number;
      breakdown?: CostSiteBreakdown;
      schemaRetries?: Record<string, { attempts: number; calls: number; fallbacks: number }>;
      forgeStats?: { attempts: number; approved: number; rejected: number; approvedConfidenceSum: number };
      localModel?: boolean;
    } | undefined;

    if (evtCost && actorName) {
      // Guarantee the leader exists in the map so cost tracking
      // stays consistent even if no state-shaping event has landed yet
      // for this leader (rare but possible on cost-before-turn ordering).
      getActorSide(actorName);
      state.costByActor[actorName] = {
        totalTokens: evtCost.totalTokens ?? 0,
        totalCostUSD: evtCost.totalCostUSD ?? 0,
        llmCalls: evtCost.llmCalls ?? 0,
        cacheReadTokens: evtCost.cacheReadTokens ?? 0,
        cacheCreationTokens: evtCost.cacheCreationTokens ?? 0,
        cacheSavingsUSD: evtCost.cacheSavingsUSD ?? 0,
        breakdown: evtCost.breakdown,
        schemaRetries: evtCost.schemaRetries,
        forgeStats: evtCost.forgeStats,
        ...(evtCost.localModel === true ? { localModel: true } : {}),
      };

      // Recompute combined totals across ALL leaders. The old hook only
      // merged 2; this generalization folds in every entry in the map,
      // so N-leader arena runs get correct totals with no extra work.
      const leaderCosts = Object.values(state.costByActor);

      const mergedBreakdown: CostSiteBreakdown = {};
      for (const c of leaderCosts) {
        if (!c.breakdown) continue;
        for (const [siteKey, bucket] of Object.entries(c.breakdown)) {
          const existing = mergedBreakdown[siteKey] ?? {
            totalTokens: 0, totalCostUSD: 0, calls: 0,
            cacheReadTokens: 0, cacheCreationTokens: 0, cacheSavingsUSD: 0,
          };
          mergedBreakdown[siteKey] = {
            totalTokens: existing.totalTokens + (bucket?.totalTokens ?? 0),
            totalCostUSD: Math.round((existing.totalCostUSD + (bucket?.totalCostUSD ?? 0)) * 10000) / 10000,
            calls: existing.calls + (bucket?.calls ?? 0),
            cacheReadTokens: (existing.cacheReadTokens ?? 0) + (bucket?.cacheReadTokens ?? 0),
            cacheCreationTokens: (existing.cacheCreationTokens ?? 0) + (bucket?.cacheCreationTokens ?? 0),
            cacheSavingsUSD: Math.round(((existing.cacheSavingsUSD ?? 0) + (bucket?.cacheSavingsUSD ?? 0)) * 10000) / 10000,
          };
        }
      }

      const mergedSchemaRetries: Record<string, { attempts: number; calls: number; fallbacks: number }> = {};
      for (const c of leaderCosts) {
        if (!c.schemaRetries) continue;
        for (const [schemaName, bucket] of Object.entries(c.schemaRetries)) {
          const existing = mergedSchemaRetries[schemaName] ?? { attempts: 0, calls: 0, fallbacks: 0 };
          mergedSchemaRetries[schemaName] = {
            attempts: existing.attempts + bucket.attempts,
            calls: existing.calls + bucket.calls,
            fallbacks: existing.fallbacks + bucket.fallbacks,
          };
        }
      }

      const mergedForgeStats = (() => {
        const stats = leaderCosts.map(c => c.forgeStats).filter((x): x is NonNullable<typeof x> => !!x);
        if (stats.length === 0) return undefined;
        return stats.reduce(
          (acc, s) => ({
            attempts: acc.attempts + s.attempts,
            approved: acc.approved + s.approved,
            rejected: acc.rejected + s.rejected,
            approvedConfidenceSum: acc.approvedConfidenceSum + s.approvedConfidenceSum,
          }),
          { attempts: 0, approved: 0, rejected: 0, approvedConfidenceSum: 0 },
        );
      })();

      state.cost = {
        totalTokens: leaderCosts.reduce((sum, c) => sum + c.totalTokens, 0),
        totalCostUSD: Math.round(leaderCosts.reduce((sum, c) => sum + c.totalCostUSD, 0) * 10000) / 10000,
        llmCalls: leaderCosts.reduce((sum, c) => sum + c.llmCalls, 0),
        cacheReadTokens: leaderCosts.reduce((sum, c) => sum + (c.cacheReadTokens ?? 0), 0),
        cacheCreationTokens: leaderCosts.reduce((sum, c) => sum + (c.cacheCreationTokens ?? 0), 0),
        cacheSavingsUSD: Math.round(leaderCosts.reduce((sum, c) => sum + (c.cacheSavingsUSD ?? 0), 0) * 10000) / 10000,
        breakdown: Object.keys(mergedBreakdown).length > 0 ? mergedBreakdown : undefined,
        schemaRetries: Object.keys(mergedSchemaRetries).length > 0 ? mergedSchemaRetries : undefined,
        forgeStats: mergedForgeStats,
        ...(leaderCosts.length > 0 && leaderCosts.every(c => c.localModel === true) ? { localModel: true } : {}),
      };
    }

    // Status events carry run-wide metadata + actor roster. They're
    // actor-less at the SimEvent layer (leader = '') so they don't
    // create per-actor state; the actor roster payload explicitly
    // populates actors for every entry it carries.
    if (evt.type === 'status') {
      if (dd.maxTurns) state.maxTurns = dd.maxTurns as number;
      if (dd.phase === 'turn-opening' && typeof dd.leader === 'string' && Object.hasOwn(state.actors, dd.leader)) {
        const actor = state.actors[dd.leader];
        const opening = dd.opening as Record<string, unknown> | null;
        if (opening?.turn === 1 && typeof opening.time === 'number') {
          actor.opening = {
            id: `${i}-opening`, type: 'turn_start', turn: 1, time: opening.time,
            data: { opening: true, title: opening.title, aiWrittenFields: opening.aiWrittenFields },
          };
        } else {
          delete actor.opening;
        }
      }
      if (dd.phase === 'parallel' && Array.isArray(dd.actors)) {
        const actors = dd.actors as LeaderInfo[];
        for (const actorInfo of actors) {
          if (!actorInfo?.name) continue;
          const s = getActorSide(actorInfo.name);
          if (s) s.leader = actorInfo;
        }
        state.isRunning = true;
      }
      // A fork's runner announces its one leader with this frame, which
      // marks the fork as running whatever its history holds. A decision
      // its history left waiting on an outcome is the stopped run's and
      // never resolves in the fork, so it ends here; the fork's own
      // decisions come after this frame.
      if (dd.phase === 'fork-running') {
        state.isRunning = true;
        // The fork's own leader, with the orders and scores the fork runs on, over what the recording named.
        const forked = dd.leader as LeaderInfo | undefined;
        if (forked && typeof forked === 'object' && typeof forked.name === 'string' && forked.name) {
          const side = getActorSide(forked.name);
          if (side) {
            // The frame leaves out orders and a trait profile the fork's leader has none of, so the recording's go with it.
            const kept: Partial<LeaderInfo> = { ...(side.leader ?? {}) };
            delete kept.instructions;
            delete kept.traitProfile;
            side.leader = { ...kept, ...forked };
            forkLed.add(forked.name);
          }
        }
        for (const id of state.actorIds) {
          const actor = state.actors[id];
          if (actor) {
            delete actor.opening;
            clearPendingDecision(actor);
          }
        }
      }
      continue;
    }

    const s = getActorSide(actorName);
    if (!s) continue;

    const processed: ProcessedEvent = {
      id: `${i}-${evt.type}`,
      type: evt.type,
      turn: typeof dd.turn === 'number' ? dd.turn : evt.turn,
      time: dd.time as number | undefined,
      data: dd,
    };

    switch (evt.type) {
      case 'event_start': {
        const info = {
          eventIndex: Number(dd.eventIndex ?? 0),
          totalEvents: Number(dd.totalEvents ?? 1),
          title: String(dd.title || ''),
          category: String(dd.category || ''),
        };
        s.currentEvents.push(info);
        if (info.totalEvents > 1) {
          s.event = {
            turn: dd.turn as number,
            time: dd.time as number,
            title: `${info.eventIndex + 1}/${info.totalEvents}: ${info.title}`,
            description: dd.description as string || '',
            category: info.category,
            emergent: dd.emergent as boolean || false,
            turnSummary: dd.turnSummary as string || '',
            aiWrittenFields: dd.aiWrittenFields,
          };
        }
        s.events.push(processed);
        break;
      }

      case 'turn_start':
        delete s.opening;
        s.currentEvents = [];
        // Defensive reset: a new turn means any prior pending decision
        // is stale by definition. Without this, an error mid-event-loop
        // (decision_made fires, kernel throws before outcome) would
        // leave the DECIDING chip pinned on the actor card forever —
        // user-visible regression on 8-actor runs where any one actor
        // tripped a transient provider/schema error.
        s.pendingDecision = '';
        s.pendingRationale = '';
        s.pendingReasoning = '';
        s.pendingPolicies = [];
        s.pendingAiWrittenFields = undefined;
        if (dd.turn) state.turn = dd.turn as number;
        if (dd.time) state.time = dd.time as number;
        if (dd.title && dd.title !== 'Director generating...') {
          s.event = {
            turn: dd.turn as number,
            time: dd.time as number,
            title: dd.title as string,
            description: dd.crisis as string || '',
            category: dd.category as string || '',
            emergent: dd.emergent as boolean || false,
            turnSummary: dd.turnSummary as string || '',
            aiWrittenFields: dd.aiWrittenFields,
          };
        }
        if (dd.metrics) {
          s.prevMetrics = s.metrics ? { ...s.metrics } : null;
          s.metrics = dd.metrics as MetricsState;
          s.popHistory.push((dd.metrics as MetricsState).population || 0);
          s.moraleHistory.push(Math.round(((dd.metrics as MetricsState).morale || 0) * 100));
        }
        if (dd.deaths) s.deaths += Number(dd.deaths) || 0;
        s.events.push(processed);
        break;

      case 'promotion':
      case 'specialist_start':
      case 'forge_attempt':
        // forge_attempt: orchestrator streams these as tools get invented.
        // Do NOT increment s.tools here; specialist_done is the authoritative
        // dedup source for the unique-tool count.
      case 'decision_pending':
      case 'personality_drift':
      case 'agent_reactions':
      case 'bulletin':
        s.events.push(processed);
        break;

      case 'specialist_done': {
        // Keep every named forge in _filteredTools (approved + rejected)
        // so the Toolbox can render "attempted but failed" cards, but
        // only count APPROVED tools toward the TOOLS stat.
        const allTools = Array.isArray(dd.forgedTools) ? dd.forgedTools.filter((t: any) => t?.name && t.name !== 'unnamed') : [];
        for (const t of allTools) {
          const name = String(t.name || '').trim();
          if (!name) continue;
          if (t.approved !== false && !s.toolNames.has(name)) {
            s.toolNames.add(name);
          }
        }
        s.tools = s.toolNames.size;
        s.citations += Number(dd.citations) || 0;
        s.events.push({ ...processed, data: { ...dd, _filteredTools: allTools } });
        break;
      }

      case 'decision_made':
        s.pendingDecision = dd.decision as string || '';
        s.pendingRationale = dd.rationale as string || '';
        s.pendingReasoning = dd.reasoning as string || '';
        s.pendingPolicies = (dd.selectedPolicies as string[]) || [];
        s.pendingAiWrittenFields = dd.aiWrittenFields;
        (s.decisionEvents ??= new Map()).set(decisionKey(processed.turn, dd.eventIndex), processed);
        break;

      case 'outcome': {
        const outcome = dd.outcome as string || '';
        s.outcome = outcome;
        s.decisions++;
        const barCheck = readBarCheck(dd.barCheck);
        const timedDecision = s.decisionEvents?.get(decisionKey(processed.turn, dd.eventIndex));
        const untimedDecision = s.pendingDecision ? s.decisionEvents?.get(decisionKey(undefined, dd.eventIndex)) : undefined;
        const decision = (timedDecision ?? untimedDecision)?.data;
        s.events.push({
          ...processed,
          data: {
            ...dd,
            _decision: decision?.decision ?? dd._decision ?? '',
            _rationale: decision?.rationale ?? dd._rationale ?? '',
            _reasoning: decision?.reasoning ?? dd._reasoning ?? '',
            _policies: decision?.selectedPolicies ?? dd._policies ?? [],
            aiWrittenFields: decision ? decision.aiWrittenFields : dd.aiWrittenFields,
            ...(barCheck ? { _barCheck: barCheck } : {}),
          },
        });
        // Decision has resolved into an outcome — clear the pending
        // slot so the next event starts from a clean state and the
        // DECIDING chip drops off the actor bar.
        s.pendingDecision = '';
        s.pendingRationale = '';
        s.pendingReasoning = '';
        s.pendingPolicies = [];
        s.pendingAiWrittenFields = undefined;
        break;
      }

      case 'systems_snapshot':
        s.agentSnapshots.push((dd.agents as AgentSnapshot[]) || []);
        s.events.push(processed);
        break;

      case 'validation_fallback': {
        // A schema salvage or fallback shows in the turn row it happened
        // in (EventCard's SCHEMA SALVAGE / SCHEMA FALLBACK card). The run
        // emits it with no turn, so it takes the turn of the actor's
        // latest event that has one: its events arrive in turn order.
        let turn = processed.turn;
        for (let j = s.events.length - 1; turn === undefined && j >= 0; j--) {
          const t = s.events[j].turn;
          if (typeof t === 'number') turn = t;
        }
        s.events.push({ ...processed, turn });
        break;
      }

      case 'turn_done':
        delete s.opening;
        if (dd.metrics) {
          s.prevMetrics = s.metrics ? { ...s.metrics } : null;
          s.metrics = dd.metrics as MetricsState;
        }
        if (dd.statuses && typeof dd.statuses === 'object') {
          s.statuses = { ...dd.statuses as Record<string, string | boolean> };
        }
        if (dd.environment && typeof dd.environment === 'object') {
          s.environment = { ...dd.environment as Record<string, number | string | boolean> };
        }
        if (dd.deathCauses && typeof dd.deathCauses === 'object') {
          for (const [cause, n] of Object.entries(dd.deathCauses as Record<string, number>)) {
            if (typeof n !== 'number' || n <= 0) continue;
            s.deathCauses[cause] = (s.deathCauses[cause] ?? 0) + n;
          }
        }
        s.events.push(processed);
        break;
    }
  }

  // Reconciliation: once the run reached a terminal state, isRunning
  // stays false even if an earlier status event tried to flip it true.
  // Without this, reloading a page with a completed/aborted run in the
  // event buffer would leave isRunning stuck at true forever. A fork's
  // history can hold the stop of the run it branched from, which is that
  // run's: only the fork's own stop ends the fork.
  const aborted = ownAbort(sseEvents) !== undefined;
  state.isAborted = aborted;
  if (state.isComplete || aborted) {
    state.isRunning = false;
    // Run is over: clear any lingering DECIDING state on every actor.
    // Belt-and-braces with the per-turn resets above — covers the
    // case where the FINAL turn errored mid-event-loop, so neither
    // outcome nor a follow-up turn_start fired to clear the slot.
    for (const id of state.actorIds) {
      const actor = state.actors[id];
      if (!actor) continue;
      delete actor.opening;
      if (actor.pendingDecision || actor.pendingRationale || actor.pendingReasoning || actor.pendingPolicies.length) {
        clearPendingDecision(actor);
      }
    }
  }

  // Each leader's bar checks from its result, onto its outcome events, by
  // the name the events carry. The first result that recorded a decision
  // for a turn's event keeps its card, with its check or with none: a fork
  // picks its leader from the scenario's presets, so its result can come
  // under a name the page already holds, and the page keeps the first
  // outcome event it saw for a leader, turn and event (the forked-from
  // run's), which a fork's decision does not describe.
  const recorded = new Map<string, Set<string>>();
  for (const result of results ?? []) {
    const name = leaderNameOf(result);
    const side = name ? state.actors[name] : undefined;
    if (!side) continue;
    // The orders and trait profile the opening roster did not carry, from the leader's own artifact. A fork's leader keeps
    // what its frame says: a result under the same name can be the forked-from run's.
    if (side.leader && !forkLed.has(name)) {
      const own = recordedLeaderOf(result.artifact);
      if (own.instructions && !side.leader.instructions?.trim()) side.leader = { ...side.leader, instructions: own.instructions };
      if (own.traitProfile && !side.leader.traitProfile) side.leader = { ...side.leader, traitProfile: own.traitProfile };
    }
    const decisions = decisionsOf(result.artifact);
    const earlier = recorded.get(name) ?? new Set<string>();
    recorded.set(name, earlier);
    side.events = side.events.map(e => {
      if (e.type !== 'outcome' || e.data._barCheck !== undefined) return e;
      const key = `${e.turn ?? e.data.turn}:${Number(e.data.eventIndex ?? 0)}`;
      if (earlier.has(key)) return e;
      const check = decisions.get(key);
      return check ? { ...e, data: { ...e.data, _barCheck: check } } : e;
    });
    for (const key of decisions.keys()) earlier.add(key);
  }

  state.cost = withVerdictCost(state.cost, verdict);
  return state;
}

export function useGameState(
  sseEvents: SimEvent[],
  isComplete: boolean,
  results?: ReadonlyArray<RunResultForState>,
  verdict?: Readonly<Record<string, unknown>> | null,
): GameState {
  return useMemo(() => computeGameState(sseEvents, isComplete, results, verdict), [sseEvents, isComplete, results, verdict]);
}
