import { GENERAL_AUDIENCE_GUIDANCE } from '../util/audience.js';
import { fillInstructions } from '../../engine/presets/fill-instructions.js';
import type { ActorInput } from '../../engine/types.js';
import { writeRunOutput } from '../io/output-writer.js';
import { buildRunArtifact } from '../io/build-artifact.js';
import { makeRunProvenance } from '../../engine/schema/provenance.js';
import { hookSourcesOf } from '../../engine/compiler/hook-sources.js';
import { scenarioSourceDigestOf } from '../../engine/schema/scenario-source.js';
import type {
  Decision,
  InterventionConfig,
  RunArtifact,
  RunProvenance,
  SubjectConfig,
} from '../../engine/schema/index.js';
import type { ITool } from '@framers/agentos';
import {
  createWebSearchTool,
  createEmergentEngine,
  createCallForgedTool,
  wrapForgeTool,
  type CapturedForge,
} from './emergent-setup.js';
import {
  humanizeToolName,
  emptyReport,
  emptyDecision,
  oneLine,
} from '../util/parsers.js';
import { sendAndValidate, withCallLimits } from '../../llm/sendAndValidate.js';
import { departmentReportSchemaFor } from '../validators/department.js';
import { sendDepartmentReport, validationFallbackData } from './department-report.js';
import { CommanderDecisionSchema } from '../validators/commander.js';
import { createCostTracker } from '../economics/cost-tracker.js';
import {
  buildPersonalityCue,
  buildCommanderBootstrap,
  buildCommanderTurnPrompt,
  buildDecisionRule,
  decisionRuleNumbers,
  checkBarDeparture,
  summarizeBarChecks,
  type BarCheck,
  type DecisionRuleArgs,
  buildEffectsBlock,
  commanderAgentOptions,
} from './commander-prompt.js';
import {
  resolveActiveDepartments,
  resolveEventDepartments,
  runDepartmentPromotions,
} from './commander-setup.js';
import { applyCommanderPolicy, policyEffectTablesFor, type PolicyEffectTables } from './commander-policy.js';
import { buildForgeGuidance } from './forge-guidance.js';
import { forgeTraceBudget, type ForgeTraceFields } from './forge-trace.js';
import { buildAvailableToolsBlock, buildForgedToolbox, eventToolModifiers, forgedToolNames, recordEventForges, type ForgedLedger } from './tool-ledger.js';
import { buildCitationCatalog } from '../io/citations-catalog.js';
import type { Department, HexacoProfile, HexacoSnapshot, TurnOutcome } from '../../engine/core/state.js';
import { SeededRng } from '../../engine/core/rng.js';
import { classifyOutcome, classifyOutcomeById, driftCommanderHexaco, resolveChosenOption } from '../../engine/core/progression.js';
import { buildTrajectoryCue } from '../agents/cues/hexaco/trajectory.js';
import { buildTrajectoryCue as buildTrajectoryCueGeneric, type TraitProfileSnapshot } from '../agents/cues/trait/trajectory.js';
import { normalizeActorConfig, traitsToHexaco } from '../../engine/traits/normalize-leader.js';
import { traitModelRegistry, type TraitProfile } from '../../engine/traits/index.js';
import { driftLeaderProfile } from '../../engine/traits/drift.js';
import type { DepartmentReport, CommanderDecision, TurnArtifact } from '../contracts.js';
import { SimulationKernel } from '../../engine/core/kernel.js';
import { createRunKernel } from './run-kernel.js';
import { snapshotAgents } from './snapshot-agents.js';
import type { KeyPersonnel } from '../../engine/core/agent-generator.js';
import { getResearchFromBundle } from '../research/scenario-research.js';
import { createResearchMemory, researchEmergentEvent, type ResearchMemory } from '../research/research-memory.js';
import { buildDepartmentContext } from './departments.js';
import { artifactTimeUnit, scenarioWords } from '../util/scenario-words.js';
import { declaredMetrics, declaredPolitics, effectKeys, formatStateLine } from '../util/scenario-state.js';
import { EventDirector, type DirectorEvent, type DirectorContext } from './director.js';
import { runReactionStep } from './reaction-step.js';
import type { MilestoneEventDef, ScenarioPackage } from '../../engine/types.js';
import type { LlmProvider, ScenarioLabels, SimulationModelConfig } from '../../engine/types.js';
import {
  DEFAULT_EXECUTION,
  resolveSimulationRouting,
  type CostPreset,
  type SimulationExecutionConfig,
  type StartingPolitics,
  type StartingResources,
} from '../../cli/sim-config.js';
import { hasKeyField, type RuntimeCredentialOptions } from '../../engine/provider/credentials.js';
import { addressDigest, localCallLimits, providerFacts, type ModelCallLimits } from '../../engine/provider/providers.js';
import { replyEffort } from '../../engine/provider/reply-effort.js';
import { checkLocalModels } from '../../engine/provider/local-check.js';
import { applyCustomEventToCrisis, buildTimeSchedule } from '../util/runtime-helpers.js';
import { classifyProviderError, shouldAbortRun, type ClassifiedProviderError } from '../util/provider-errors.js';
import { EffectRegistry, milestoneCategory } from '../../engine/registries/effects.js';
import { applyOutcomeEffects, systemsSnapshotTotals } from './outcome-effects.js';
import { marsScenario } from '../../engine/scenarios/index.js';
import type { ActorConfig } from '../../engine/types.js';
import type { ResolvedEconomicsProfile } from '../economics/economics-profile.js';
import { projectSystemBags } from '../io/world-snapshot.js';
import { ageInYears } from '../../engine/core/time-unit.js';
import { buildTwinContext, twinForDecision } from './twin-context.js';
export type { ActorConfig };



// ---------------------------------------------------------------------------
// SimEvent — public type for the `onEvent` callback
// ---------------------------------------------------------------------------

/**
 * Universal fields spread onto every emitted event's `data` payload,
 * regardless of event type. `summary` is the "just works" one-liner for
 * casual logging (`console.log(e.type, e.data.summary)` always yields
 * something readable). `_cost` is internal book-keeping the dashboard
 * uses for a live cost counter; consumers that need the breakdown should
 * read it off the returned `result.cost` instead.
 */
export interface SimEventCostPayload {
  /**
   * Short human-readable one-liner describing what this event represents
   * (e.g. `"dust storm (natural_disaster)"` for event_start,
   * `"medical: forged radiation_calc"` for forge_attempt). Populated by
   * the runtime on every emit — consumers can rely on it being present.
   * Prefer this over per-type field access when you just want a log line.
   */
  summary: string;
  _cost?: unknown;
}

/**
 * Per-event-type data shapes. The discriminated `SimEvent` union below
 * maps each `type` to its payload so `onEvent` handlers get proper
 * type-narrowing: `if (e.type === 'event_start') e.data.title` compiles
 * without `as any` or optional chaining through `unknown`.
 *
 * Each payload documents the fields the runtime actually writes; fields
 * marked optional are conditionally populated (milestone vs emergent
 * events, degraded vs healthy paths, etc.). Adding a new field to a
 * payload is non-breaking; removing or renaming one is.
 */
type EventAuthorship = Array<'title' | 'description' | 'turnSummary'>;
type DecisionAuthorship = Array<'decision' | 'rationale' | 'reasoning'>;
type ReportAuthorship = Array<'summary' | 'risks' | 'opportunities' | 'recommendedActions' | 'openQuestions'>;

export interface SimEventPayloadMap {
  /** Fires once at the start of every turn. Title/crisis carry the first event's headline when `totalEvents > 0`. */
  turn_start: {
    title: string;
    crisis?: string;
    category?: string;
    births?: number;
    deaths?: number;
    metrics?: Record<string, number>;
    emergent?: boolean;
    turnSummary?: string;
    totalEvents?: number;
    pacing?: unknown;
    aiWrittenFields?: EventAuthorship;
  };
  /** Fires before each event within a turn. One turn can carry multiple events (up to `maxEventsPerTurn`). */
  event_start: {
    eventIndex: number;
    totalEvents: number;
    title: string;
    description?: string;
    category: string;
    emergent?: boolean;
    turnSummary?: string;
    pacing?: unknown;
    aiWrittenFields?: EventAuthorship;
  };
  /** Department agent starts analyzing an event. `department` is the scenario-defined id. */
  specialist_start: { department: string; eventIndex: number };
  /** Department finished analyzing. `citationList` is truncated to 5; full list lives on the returned report. */
  specialist_done: {
    department: string;
    /** The event's one-line log summary (buildEventSummary), which cuts the report to 80 characters. */
    summary: string;
    /** The department's whole summary, as its report wrote it. */
    reportSummary: string;
    eventIndex: number;
    citations: number;
    citationList: Array<{ text: string; url: string; doi?: string }>;
    risks: string[];
    forgedTools: unknown[];
    recommendedActions?: string[];
    aiWrittenFields?: ReportAuthorship;
  };
  /** A department tried to forge a runtime tool. `approved` reflects the LLM-judge verdict. */
  forge_attempt: {
    department: string;
    name: string;
    description?: string;
    mode?: string;
    approved: boolean;
    confidence: number;
    inputFields: string[];
    outputFields: string[];
    errorReason?: string;
    /** When the forge ended, in epoch milliseconds. */
    timestamp: number;
    eventIndex?: number;
  } & ForgeTraceFields;
  /** Commander is about to read department reports and pick an option. */
  decision_pending: { eventIndex: number };
  /** Commander picked. `reasoning` is the full CoT; `rationale` is the compressed version. */
  decision_made: {
    decision: string;
    rationale: string;
    reasoning: string;
    selectedPolicies: unknown[];
    aiWrittenFields?: DecisionAuthorship;
    selectedOptionId?: string;
    eventIndex: number;
  };
  /** Outcome classification + numerical deltas applied to the metrics state bag. */
  outcome: {
    outcome: 'risky_success' | 'risky_failure' | 'conservative_success' | 'conservative_failure' | string;
    category: string;
    emergent: boolean;
    systemDeltas: Record<string, number>;
    /** Changes to the politics bag, when the outcome made any. */
    politicsDeltas?: Record<string, number>;
    /** The decision's chance against the leader's bar, when the decision had a bold option. */
    barCheck?: BarCheck;
    eventIndex: number;
  };
  /** Per-turn HEXACO drift for promoted agents + the commander. */
  personality_drift: { agents: Record<string, { name: string; hexaco: Record<string, number> }>; commander: unknown };
  /** Rollup of ~100 agent reactions for the turn (sliced preview only; full list on result). */
  agent_reactions: { reactions: unknown[]; moodSummary?: unknown };
  /** Social-media-style per-turn posts from featured agents. */
  bulletin: { posts: unknown[] };
  /** End of turn. Carries applied deltas + cumulative tool count + death-cause breakdown when relevant. */
  turn_done: {
    metrics: Record<string, number>;
    statuses?: Record<string, string | boolean>;
    environment?: Record<string, number | string | boolean>;
    toolsForged: number;
    totalEvents?: number;
    deathCauses?: Record<string, number>;
    error?: string;
  };
  /** Department-head promotion at turn 0. One per department. */
  promotion: { agentId: string; department: string; role: string; reason?: string };
  /** Full roster snapshot used by the dashboard cellular-automata viz. */
  systems_snapshot: {
    agents: unknown[];
    population: number;
    morale: number;
    /** Present when the scenario carries `foodMonthsReserve`. */
    foodReserve?: number;
    births: number;
    deaths: number;
  };
  /** Terminal provider failure (invalid key, quota, classified auth error). The run aborts at the next turn. */
  provider_error: {
    kind: 'auth' | 'quota' | 'rate_limit' | 'network' | 'unknown';
    provider?: string;
    message: string;
    actionUrl?: string;
    site: string;
  };
  /** Non-terminal: a schema-validated call exhausted retries and returned the fallback skeleton. Run continues degraded. */
  validation_fallback: {
    site: string;
    schemaName?: string;
    rawTextPreview: string;
    error: string;
    /** True when the call kept a reply with its unheld effect keys dropped rather than returning the fallback. */
    salvaged?: true;
    /** The keys a salvage dropped, sorted. */
    droppedKeys?: string[];
  };
  /** Run was cancelled via `signal.abort()` (or the server's disconnect watchdog). Partial results preserved. */
  sim_aborted: {
    reason: string;
    completedTurns: number;
    metrics: Record<string, number>;
    toolsForged: number;
  };
}

/** Union of all event type strings emitted by `runSimulation`. */
export type SimEventType = keyof SimEventPayloadMap;

/**
 * A single event delivered to the `onEvent` callback during a simulation.
 *
 * Discriminated on `type`: `if (e.type === 'event_start') { e.data.title }`
 * compiles with full field-level intellisense. The runtime also spreads a
 * `_cost` book-keeping payload onto every event for the live-cost counter;
 * treat that as internal and read cost from the returned `result.cost`
 * instead.
 *
 * @example
 * ```typescript
 * const output = await runSimulation(leader, [], {
 *   scenario, maxTurns: 8, seed: 42,
 *   onEvent(e) {
 *     if (e.type === 'event_start') console.log('crisis:', e.data.title, e.data.category);
 *     if (e.type === 'outcome')     console.log('resolved:', e.data.outcome);
 *     if (e.type === 'turn_done')   console.log('T' + e.turn, 'complete');
 *   },
 * });
 * ```
 */
export type SimEvent = {
  [K in SimEventType]: {
    type: K;
    leader: string;
    turn?: number;
    time?: number;
    provenance?: RunProvenance;
    data: SimEventPayloadMap[K] & SimEventCostPayload;
  };
}[SimEventType];

/**
 * Build a human-readable one-liner for an event, used as the universal
 * `summary` field on every emitted event's `data`. Centralized here so
 * all 17 event types render a consistent shape and casual consumers can
 * rely on `e.data.summary` being present and informative.
 *
 * Kept intentionally short (< ~120 chars) so it fits in a log line
 * without forcing a wrap. Longer detail is still available on the
 * type-narrowed per-event payload fields (`e.data.description`,
 * `e.data.reasoning`, etc.).
 */
export function buildEventSummary(type: SimEventType, data: Record<string, unknown>, labels?: Partial<ScenarioLabels>): string {
  const trunc = (s: unknown, n = 80): string => {
    const str = String(s ?? '');
    return str.length > n ? str.slice(0, n - 1) + '…' : str;
  };
  const d = data;
  switch (type) {
    case 'turn_start': {
      const title = trunc(d.title, 60);
      return title ? `turn starting: ${title}` : 'turn starting';
    }
    case 'event_start': {
      const title = trunc(d.title, 60);
      const cat = d.category ? ` (${d.category})` : '';
      return `event: ${title}${cat}`;
    }
    case 'specialist_start':
      return `${d.department ?? 'department'} analyzing`;
    case 'specialist_done': {
      const s = trunc(d.summary, 80);
      return `${d.department ?? 'department'} report: ${s}`;
    }
    case 'forge_attempt': {
      const verb = d.approved === true ? 'forged' : 'rejected';
      return `${d.department ?? 'department'} ${verb} ${d.name ?? 'tool'}`;
    }
    case 'decision_pending':
      return `${scenarioWords(labels).actor} deciding`;
    case 'decision_made':
      return `${scenarioWords(labels).actor} decided: ${trunc(d.decision, 80)}`;
    case 'outcome': {
      const cat = d.category ? ` (${d.category})` : '';
      return `outcome: ${d.outcome ?? 'unknown'}${cat}`;
    }
    case 'personality_drift':
      return 'hexaco drift';
    case 'agent_reactions': {
      const n = Array.isArray(d.reactions) ? d.reactions.length : 0;
      return `${n} agent reaction${n === 1 ? '' : 's'}`;
    }
    case 'bulletin': {
      const n = Array.isArray(d.posts) ? d.posts.length : 0;
      return `bulletin: ${n} post${n === 1 ? '' : 's'}`;
    }
    case 'turn_done': {
      const metrics = d.metrics as { population?: number; morale?: number } | undefined;
      const pop = metrics?.population;
      const mor = metrics?.morale;
      if (pop != null && mor != null) {
        return `turn complete — pop ${pop}, morale ${Math.round(Number(mor) * 100)}%`;
      }
      if (d.error) return `turn complete (error: ${trunc(d.error, 60)})`;
      return 'turn complete';
    }
    case 'promotion':
      return `promoted: ${d.role ?? 'role'} (${d.department ?? 'dept'})`;
    case 'systems_snapshot': {
      const pop = d.population;
      const mor = d.morale != null ? Math.round(Number(d.morale) * 100) : null;
      return pop != null && mor != null
        ? `snapshot: pop ${pop}, morale ${mor}%`
        : 'snapshot';
    }
    case 'provider_error':
      return `provider error (${d.kind ?? 'unknown'}): ${trunc(d.message, 80)}`;
    case 'validation_fallback': {
      if (d.salvaged !== true) return `schema fallback: ${d.schemaName ?? 'unknown'}`;
      const dropped: unknown[] = Array.isArray(d.droppedKeys) ? d.droppedKeys : [];
      return `schema salvage: ${d.schemaName ?? 'unknown'} kept without ${dropped.length > 0 ? dropped.map(k => oneLine(String(k))).join(', ') : 'unheld keys'}`;
    }
    case 'sim_aborted':
      return `aborted: ${d.reason ?? 'unknown'}`;
    default: {
      // Exhaustiveness guard: if a new SimEventType is added above without
      // a case here, TypeScript will flag `type` as not assignable to
      // `never` in strict mode. The runtime fallback keeps casual logging
      // readable even if the compile-time check is bypassed.
      const _exhaustive: never = type;
      return String(_exhaustive);
    }
  }
}

export interface RunOptions extends RuntimeCredentialOptions {
  maxTurns?: number;
  seed?: number;
  startTime?: number;
  timePerTurn?: number;
  liveSearch?: boolean;
  activeDepartments?: Department[];
  /**
   * The model provider, by AgentOS's id: `'openai'` (the default),
   * `'anthropic'`, `'ollama'` for a model on this machine, or any other
   * text provider AgentOS supports. A run on Ollama needs no key, reaches
   * it at `baseUrl` (else `OLLAMA_BASE_URL`, else http://localhost:11434),
   * never falls back to a hosted provider, and costs 0.
   */
  provider?: LlmProvider;
  /**
   * Every role on this model (`'qwen2.5:14b'`), under the roles `models`
   * names. Omitted: Paracosm's tuned tiers on OpenAI and Anthropic, else
   * AgentOS's default text model for the provider.
   */
  model?: string;
  onEvent?: (event: SimEvent) => void;
  /** Watch can show the first turn while the leader picks heads. A failed request withdraws it. */
  onTurnOpening?: (opening: { turn: 1; time: number; title?: string; aiWrittenFields: EventAuthorship } | null) => void;
  customEvents?: Array<{ turn: number; title: string; description: string }>;
  models?: Partial<SimulationModelConfig>;
  /**
   * When true, the orchestrator captures {@link KernelSnapshot}s into
   * `artifact.scenarioExtensions`: `kernelSnapshotsPerTurn`, one at the
   * end of every turn, which `WorldModel.forkFromArtifact()` branches
   * from; and, for `WorldModel.replay()`, `kernelSnapshotAtStart`, the
   * state the first between-turn step starts from, and
   * `kernelSnapshotsAfterProgression`, one right after each turn's
   * between-turn step, before the turn's events. Default false so normal
   * runs stay lean: a run with snapshots holds two per turn and one more,
   * each about 100 KB for a 100-agent Mars-shape run.
   */
  captureSnapshots?: boolean;
  /**
   * Internal-only: `WorldModel.fork()` sets this to thread the
   * `{ parentRunId, atTurn }` link onto the child run's
   * `metadata.forkedFrom`. Not part of the public API; callers should
   * use `WorldModel.fork()` rather than setting this directly.
   */
  _forkedFrom?: { parentRunId: string; atTurn: number };
  /**
   * Internal-only: `WorldModel.fork()` sets this to a
   * {@link KernelSnapshot} that the orchestrator restores before
   * running the first turn. Not part of the public API.
   */
  _resumeFrom?: import('../../engine/core/snapshot.js').KernelSnapshot;
  /**
   * Internal-only: the batch runner sets this to each leader's share of the
   * bytes one run's forge traces may take ({@link traceShareOf}). Absent, a
   * run keeps 512 KiB of them. Not part of the public API.
   */
  _forgeTraceBytes?: number;
  /**
   * Cost-vs-quality switch for model routing. Defaults to `'quality'`
   * which keeps department agents on the flagship tier (gpt-6.2-sol /
   * claude-sonnet-5-5) for reliable tool forging — ~$0.60 per 6-turn run
   * on OpenAI. Set to `'economy'` to drop every role to mid/cheap
   * (on OpenAI the commander and judge on gpt-6.1-terra and the rest on
   * gpt-6-luna) — ~$0.10 per 6-turn run on OpenAI.
   *
   * Use it for quick iteration / debugging / CI;
   * use `'quality'` (default) for publishable or production runs.
   *
   * Explicit `models` entries always win over the preset, so you can
   * mix and match: `{ costPreset: 'economy', models: { departments:
   * 'gpt-6.2-sol' } }` gives you cheap everything except departments.
   */
  costPreset?: CostPreset;
  economics?: ResolvedEconomicsProfile;
  /**
   * The people on the starting roster. Absent, the run holds the
   * population its scenario declares (`setup.defaultPopulation`: 1 for
   * each built-in digital twin), or 100 for a scenario that declares none.
   * A roster smaller than the departments the run keeps still hears from
   * every department: each one without a head reports without one.
   */
  initialPopulation?: number;
  /**
   * Caller overlay on the kernel's starting metrics: only the values
   * given are applied, over the engine's base values and the scenario's
   * own declarations.
   */
  startingResources?: Partial<StartingResources>;
  /** Caller overlay on the kernel's starting politics; see startingResources. */
  startingPolitics?: Partial<StartingPolitics>;
  startingStatuses?: Record<string, string | boolean>;
  startingEnvironment?: Record<string, number | string | boolean>;
  execution?: Partial<SimulationExecutionConfig>;
  /**
   * The scenario the run plays. Omitted, the run plays Mars Genesis: its
   * events, tables, hooks and research memory, the kernel it builds
   * (landing-day supplies, declared ranges, starting world) and its start
   * time (2035) when `startTime` is not given. The turn length is the
   * exception: with no scenario and no `timePerTurn`, turns stay one year
   * apart, not Mars's eight.
   */
  scenario?: ScenarioPackage;
  /**
   * Cancellation signal. When `.aborted` flips to true, the turn loop
   * short-circuits at the next turn boundary, emits a `sim_aborted`
   * event, and returns the partial result accumulated so far. A request to
   * a model on this machine ends at once; one to a hosted provider runs to
   * its answer.
   *
   * Server wires this to an AbortController that fires after a grace
   * period of zero connected SSE clients, so a user who closes the tab
   * or navigates away stops billing for new LLM calls while preserving
   * the partial results they already accumulated in the event buffer.
   */
  signal?: AbortSignal;
  /**
   * The subject of the run (a person, an organization, a character). The
   * turn loop prints it, with the intervention, in a block that each
   * department's system text, each decision request and each Event Director
   * prompt carry, and records it verbatim on `RunArtifact.subject`. Alone,
   * without an intervention, it is the subject's baseline. The run's start
   * (the commander's system text, its opening message and the promotions)
   * reads neither. A fork applies only what its own call passes.
   */
  subject?: SubjectConfig;
  /**
   * The change tested on the subject (a treatment, a policy, a product
   * change). The turn loop prints it in the same block as the subject and
   * records it verbatim on `RunArtifact.intervention`.
   */
  intervention?: InterventionConfig;
  /**
   * The directory the run's output file (`v3-<tag>-<timestamp>.json`) is
   * written to. Omitted, the run writes to `PARACOSM_OUTPUT_DIR` from
   * `process.env`, else `<cwd>/output`. The server passes its runs
   * directory, so a server started with its own env writes, reads,
   * sweeps and wipes its runs in one directory.
   */
  outputDir?: string;
  /**
   * Whether to write the run's output file. Defaults to true. False returns
   * the artifact without writing a file and leaves scenarioExtensions.outputPath unset.
   */
  writeOutputFile?: boolean;
  /**
   * The environment the run's web search reads a search key from
   * (`SERPER_API_KEY`, `FIRECRAWL_API_KEY`, `TAVILY_API_KEY`,
   * `BRAVE_API_KEY`, `COHERE_API_KEY`) when these options name none.
   * Omitted, `process.env`. `{}` searches on the keys named here alone; the
   * hosted demo passes it, so a run there never spends the host's search
   * keys.
   */
  searchEnv?: NodeJS.ProcessEnv;
}

export async function runSimulation(leader: ActorInput, keyPersonnel: KeyPersonnel[], opts: RunOptions = {}): Promise<RunArtifact> {
  // The provider, the five role models and what every call carries, before
  // anything else: a run with no key it may use stops here.
  const routing = resolveSimulationRouting(opts);
  // A model on this machine is checked before turn 1: a stopped server or a
  // model not pulled ends the run here, with the message that says what to
  // do, before any model call and before anything is saved.
  await checkLocalModels(routing.provider, routing.call.baseUrl, Object.values(routing.models));
  const actor = fillInstructions(leader);
  if (actor !== leader) console.log('[orders] filled empty instructions for 1 leader(s)');
  // Each run owns its research memory and closes it however the run ends.
  const research = await createResearchMemory((opts.scenario ?? marsScenario).knowledge);
  try {
    return await runWithResearch(research, actor, keyPersonnel, opts, routing);
  } finally {
    await research.close();
  }
}

async function runWithResearch(
  research: ResearchMemory,
  leader: ActorConfig,
  keyPersonnel: KeyPersonnel[],
  opts: RunOptions,
  routing: ReturnType<typeof resolveSimulationRouting>,
): Promise<RunArtifact> {
  const startedAtIso = new Date().toISOString();
  const sc = opts.scenario ?? marsScenario;
  // The version of the scenario this run plays, read as it starts: a rename while it plays changes the next run's.
  const playedSourceDigest = scenarioSourceDigestOf(sc);
  const { agent } = await import('@framers/agentos');
  const maxTurns = opts.maxTurns ?? 12;
  // A run given no scenario is a Mars Genesis run, its start and its
  // kernel included.
  const startTime = opts.startTime ?? sc.setup?.defaultStartTime ?? 0;

  // Normalize the leader so traitProfile is guaranteed populated before
  // any downstream code reads it. Legacy hexaco-only callers continue
  // to work because the resolver synthesizes a hexaco-modeled
  // traitProfile from leader.hexaco. Non-HEXACO callers (e.g. ai-agent
  // leaders) get their explicit traitProfile passed through.
  // Use the normalized trait profile throughout the run so non-HEXACO
  // actor models drive cues and drift consistently.
  const normalized = normalizeActorConfig(leader);
  leader = normalized;
  // Resolve a HEXACO-shape view for legacy downstream reads (drift
  // bookkeeping, chat-agent personality, swarm-roster snapshots). For
  // pure-traitProfile actors (e.g. ai-agent), this projects from the
  // trait map; for hexaco-supplied actors, it round-trips the same
  // values back. Either way, every `.hexaco.X` read below is safe.
  const leaderHexaco: HexacoProfile = leader.hexaco ?? traitsToHexaco(normalized.traitProfile.traits);
  const timePerTurn = opts.timePerTurn ?? opts.scenario?.setup?.defaultTimePerTurn ?? 1;
  const { provider, apiKey: providerApiKey, models: modelConfig, call } = routing;
  // On a model on this machine a request may take minutes, so each carries
  // how long it may take and the run's stop signal.
  const callLimits: ModelCallLimits = { requestTimeoutMs: opts.requestTimeoutMs, signal: opts.signal };
  const localLimits = localCallLimits(provider, callLimits);
  // The provider, key, address and fallback chain every agent call of the
  // run passes AgentOS: no fallback on the run's own key, when the run
  // stays on its provider, or for a provider that does not fall back (a
  // model on this machine never moves to a hosted one).
  const archetypeSlug = (typeof leader.archetype === 'string' ? leader.archetype : '')
    .toLowerCase().replace(/\s+/g, '-')
    || (typeof leader.name === 'string' ? leader.name : '').toLowerCase().replace(/\s+/g, '-')
    || 'leader';
  const sid = `${sc.labels.shortName}-v2-${archetypeSlug}`;
  // A compiled scenario's milestone events are text its compiler model
  // wrote; a scenario's own milestones, and a compile that left the hook on
  // its fallback, record no milestones source.
  const compiledSources = hookSourcesOf(sc);
  const compiledMilestones = compiledSources?.hooks.milestones ? compiledSources : undefined;
  const provenance = makeRunProvenance({
    ...modelConfig,
    ...(leader.aiAuthorship?.fields.length ? { leaderWriter: leader.aiAuthorship.model } : {}),
    ...(compiledMilestones ? { compiler: compiledMilestones.model } : {}),
  });
  // Cost tracking: accumulate token usage and estimated cost across all LLM calls
  // Cost tracker: per-site buckets + cache-aware fallback estimation.
  // Lives in cost-tracker.ts so the math has one home and the turn loop
  // reads as dispatch. trackUsage(result, site) is called at every LLM
  // call site with a site tag; buildCostPayload() is called before each
  // SSE emit so the dashboard breakdown modal sees live data.
  // A model on this machine costs nothing: every call is counted at $0.
  const costTracker = createCostTracker(modelConfig, { free: providerFacts(provider).free === true });
  const trackUsage = costTracker.trackUsage;
  const recordSchemaAttempt = costTracker.recordSchemaAttempt;

  // Internal emit is deliberately loose on the `data` shape (Record<string,
  // unknown>) because the orchestrator builds payloads by spreading partial
  // objects and adding a `_cost` book-keeping field. The public `SimEvent`
  // type is narrow per `type`; we cast once here at the boundary so the
  // onEvent consumer gets full per-event intellisense without the emit
  // call-sites having to match the narrow interfaces field-for-field.
  //
  // Every emit also gets a universal `summary` string computed from the
  // payload. Consumers that just want to log an event (`console.log(e.type,
  // e.data.summary)`) get a readable line for every event type without
  // having to type-narrow or know which fields carry a title — the
  // exact pain point that produced the "undefined" spam in casual
  // examples before this was wired up.
  let firstEvent = true;
  const emit = (type: SimEventType, data?: Record<string, unknown>) => {
    const merged: Record<string, unknown> = {
      ...data,
      _cost: costTracker.buildCostPayload(),
    };
    merged.summary = buildEventSummary(type, merged, sc.labels);
    // Go through `unknown` because the internal emit builds a
    // Record-typed data bag that doesn't structurally match the narrow
    // per-event payload interfaces; we guarantee the shape via the
    // emit() call-sites in the orchestrator, so the double-cast is safe.
    const opening = firstEvent;
    firstEvent = false;
    opts.onEvent?.({
      type,
      leader: leader.name,
      ...(opening ? { provenance: { ...provenance, models: { ...provenance.models } } } : {}),
      data: merged,
    } as unknown as SimEvent);
  };

  /**
   * Run-scoped provider-error abort state. When a terminal error (quota
   * exhaustion, invalid API key) is detected on ANY LLM call, the
   * classifier fires `provider_error` over SSE once, sets this flag, and
   * every subsequent LLM call site short-circuits immediately instead of
   * thrashing against the same dead provider for another 5 turns.
   *
   * Reported via `output.providerError` on the returned result so
   * programmatic consumers (not just the dashboard) can detect a failed
   * run without parsing SSE.
   */
  let providerErrorState: ClassifiedProviderError | null = null;
  /** True once we've emitted the SSE so we don't spam duplicate banners. */
  let providerErrorEmitted = false;

  /**
   * Report a caught error from an LLM call site. Classifies it, and if it
   * is a terminal auth/quota failure, emits the `provider_error` SSE
   * (once) and sets the abort flag so subsequent turns skip LLM work.
   *
   * @param err The caught exception.
   * @param site Short label for where the error happened (used in logs,
   *        e.g. 'director', 'dept:medical', 'commander', 'reactions').
   * @returns The classified error so the caller can react (e.g. log
   *        differently for non-terminal errors).
   */
  const reportProviderError = (err: unknown, site: string): ClassifiedProviderError => {
    const classified = classifyProviderError(err);
    // A request a stop ended is the run's own doing, not the provider's.
    if (opts.signal?.aborted) return classified;
    // Count every classified error, not just terminal ones, so
    // rate-limit pressure and transient network errors show up in
    // /retry-stats.providerErrors across runs.
    costTracker.recordProviderError(classified.kind);
    if (shouldAbortRun(classified.kind) && !providerErrorEmitted) {
      providerErrorState = classified;
      providerErrorEmitted = true;
      console.error(`  [${site}] PROVIDER ERROR (${classified.kind}): ${classified.message}`);
      emit('provider_error', {
        kind: classified.kind,
        provider: classified.provider,
        message: classified.message,
        actionUrl: classified.actionUrl,
        site,
      });
    }
    return classified;
  };

  /**
   * Emit a `validation_fallback` SSE event when a schema-validated LLM
   * call exhausts retries and falls back to an empty skeleton. Separate
   * from `provider_error` so the dashboard can distinguish model
   * misbehavior on schema (soft degradation, one call) from quota / auth
   * failures (terminal, aborts the run).
   */
  const reportValidationFallback = (site: string, details: { rawText: string; schemaName?: string; err: unknown }) => {
    // Surface the Zod validation issues so production runs don't throw
    // away the actual reason the model's output was rejected. Without
    // this the only signal in pm2 logs was 'Validation failed after 3
    // attempts' — which made every schema fallback look identical and
    // hid an actionable shape mismatch behind a generic message.
    const zodIssues = (details.err as { validationErrors?: { issues?: Array<{ path?: unknown[]; message?: string; code?: string }> } } | undefined)?.validationErrors?.issues;
    const issueSummary = Array.isArray(zodIssues) && zodIssues.length > 0
      // A message can quote the value a model wrote and a path can hold a key
      // it wrote (an effect key the run does not hold), so a twin run's line
      // keeps the field the issue starts at and its code alone.
      ? zodIssues.slice(0, 5).map(i => (twinContext
        ? `${String((i.path ?? [])[0] ?? '<root>')}:${i.code ?? ''}`
        : `${(i.path ?? []).join('.') || '<root>'}:${i.code ?? ''}=${i.message ?? ''}`)).join(' | ')
      : '';
    const headline = (details.err as { message?: string })?.message ?? String(details.err);
    console.warn(
      `  [${site}] SCHEMA FALLBACK on ${details.schemaName ?? '<unknown>'}: ${headline}` +
      (issueSummary ? `\n    issues: ${issueSummary}` : '') +
      // A twin run's replies can repeat its subject, which the caller wrote,
      // so its line leaves the reply out; the event below still carries it.
      (twinContext
        ? `\n    raw: left out in a twin run (${details.rawText.length} characters)`
        : `\n    raw[:600]: ${details.rawText.slice(0, 600).replace(/\n/g, '\\n')}`),
    );
    emit('validation_fallback', validationFallbackData(site, details));
  };

  /** True when the run should stop launching new LLM work. */
  const isAborted = () => providerErrorState !== null;

  /**
   * Combined abort check: either an external signal flipped (client
   * disconnected past the grace period so the server's watchdog fired)
   * or a terminal provider error stopped the run. Used to gate every
   * expensive LLM call inside a turn so at most one in-flight call
   * completes after a tab close before the rest of the turn short-
   * circuits. Without these gates the turn's remaining depts +
   * commander + reactions would all fire even after the watchdog
   * aborted, burning tokens on nobody.
   */
  const shouldStop = () => opts.signal?.aborted || isAborted();

  console.log(`\n${'═'.repeat(60)}`);
  console.log(`  ${sc.labels.name.toUpperCase()} v2`);
  console.log(`  Commander: ${leader.name} — "${leader.archetype}"`);
  console.log(`  Turns: ${maxTurns} | Live search: ${opts.liveSearch ? 'yes' : 'no'}`);
  console.log(`${'═'.repeat(60)}\n`);

  const seed = opts.seed ?? 950;
  // WorldModel.fork() path: resume from a prior KernelSnapshot instead
  // of constructing a fresh kernel. fromSnapshot validates
  // scenarioVersion + scenarioId; the restored kernel is
  // byte-equivalent to the one that produced the snapshot.
  const kernel = opts._resumeFrom
    ? SimulationKernel.fromSnapshot(opts._resumeFrom, sc.id, sc)
    : createRunKernel({
        seed,
        keyPersonnel,
        startTime,
        initialPopulation: opts.initialPopulation,
        // StartingResources / StartingPolitics are subsets of the kernel's
        // Partial<WorldMetrics / WorldPolitics> shape. The kernel's types
        // carry index signatures for scenario-defined fields; the starter
        // configs only declare the universal fields, so the cast is safe.
        startingResources: opts.startingResources as Partial<import('../../engine/core/state.js').WorldMetrics> | undefined,
        startingPolitics: opts.startingPolitics as Partial<import('../../engine/core/state.js').WorldPolitics> | undefined,
        startingStatuses: opts.startingStatuses,
        startingEnvironment: opts.startingEnvironment,
      }, leader, sc);
  // When forking, start the turn loop after the snapshot's turn.
  const firstTurn = opts._resumeFrom ? opts._resumeFrom.turn + 1 : 1;
  // A digital-twin run's subject and intervention, as its prompts carry them
  // (twin-context.ts): each department's system text and each director
  // prompt get the block, each decision request holds it once (the
  // commander's session keeps its history, so a decision prompt carries the
  // block only while that history lacks it, and a one-line reminder
  // otherwise), and the first played turn's department prompts the framing
  // sentence. A run given neither gets no
  // block and sends a plain run's prompts. The run's start (the commander's
  // system text, its opening message and the promotions) reads no block, so
  // two arms from one seed and one actor promote the same heads.
  // The block names the time of the first played turn, as the turn's prompts
  // write it ("Week 1"), so a model can tell when an intervention's duration ends.
  const twinStart = buildTimeSchedule(startTime, maxTurns, timePerTurn)[firstTurn - 1] ?? startTime;
  const twin = buildTwinContext(opts.subject, opts.intervention, { start: `${scenarioWords(sc.labels).TimeUnit} ${twinStart}` });
  const twinContext = twin.context;
  if (twin.skipped.length > 0) {
    console.warn(`[twin] Not applied, outside the schema or of the wrong type: ${twin.skipped.join(', ')}`);
  }
  // Set when a request that carries the block is sent, so the artifact
  // records the block only for a run whose models were given it.
  let twinSent = false;
  // A twin run's models can repeat its subject, which the caller wrote, in
  // the names they give (an effect key, an effect id), so a log line that
  // ends in such names keeps its lead and leaves them out. A policy line
  // that lists the effects applied names only keys the run holds.
  const twinLog = (line: string) => console.log(
    line.startsWith('  [policy] effects: ') ? line : line.replace(/^(\s*\[[^\]]*\] [^:]*): .*$/s, '$1: left out in a twin run'),
  );

  // Per-turn kernel snapshots captured when opts.captureSnapshots is on.
  // Populates RunArtifact.scenarioExtensions.kernelSnapshotsPerTurn.
  const kernelSnapshotsPerTurn: import('../../engine/core/snapshot.js').KernelSnapshot[] = [];
  // What replay compares (#235): the state the run's first between-turn
  // step starts from, and the state right after each turn's step, before
  // the turn's decisions, outcomes and drift move it. The end-of-turn
  // snapshots above hold those moves, so replaying the step from one of
  // them to the next could never match.
  let kernelSnapshotAtStart: import('../../engine/core/snapshot.js').KernelSnapshot | undefined;
  const kernelSnapshotsAfterProgression: import('../../engine/core/snapshot.js').KernelSnapshot[] = [];

  // Rolling capture of the agent-swarm snapshot. Updated at the end of
  // each turn (immediately after the systems_snapshot emit). At end-of-
  // run this gets attached to the artifact as `finalSwarm` — the public,
  // serializable view of every agent's role, mood, family edges, memory.
  let latestSwarmSnapshot: import('../../engine/schema/index.js').SwarmSnapshot | undefined;

  const webSearchTool = createWebSearchTool(opts, opts.searchEnv);
  const toolMap = new Map<string, ITool>();
  toolMap.set('web_search', webSearchTool);
  // Shared map of approved forged-tool executables. Populated by the
  // engine's onToolForged callback; read by the call_forged_tool
  // meta-tool so depts can execute prior-turn forges on new inputs
  // without paying for another judge review.
  const forgedExecutables = new Map<string, ITool>();
  const { engine, forgeTool } = createEmergentEngine(
    toolMap,
    provider,
    modelConfig.judge,
    opts.execution,
    // Forward judge-call usage into the run-wide cost tracker. Without this,
    // every forge review (often 30-50% of total API spend) was invisible to
    // the `cost` field returned from runSimulation(). Tagged 'judge' so
    // the StatsBar breakdown can show exactly how much review cost.
    (result) => trackUsage(result, 'judge'),
    // Pipe judge-call errors into the provider-error classifier so a 401
    // or 429-with-insufficient-quota from the judge fires the same abort
    // path as failures from any other LLM call site.
    (err) => reportProviderError(err, 'judge'),
    forgedExecutables,
    providerApiKey,
    opts.stayOnProvider,
    call.baseUrl,
    callLimits,
  );
  const callForgedTool = createCallForgedTool(forgedExecutables);
  const toolRegs: Record<string, string[]> = {};

  /**
   * Per-simulation forged-tool ledger. Tracks first-forge metadata + a
   * full reuse history so the UI can show WHEN a tool was used, BY WHICH
   * dept, on WHICH event, and WHAT OUTPUT it produced — not just a flat
   * "reused 3x" count.
   *
   * Two distinct signals:
   *   forgeCalls   the judge ran a fresh forge (succeeded or failed)
   *   uses         the LLM cited an existing tool in its dept report
   *                without re-forging (self-reported via forgedToolsUsed)
   *
   * Both surface in the UI; only the latter is "real" reuse, but tracking
   * both makes failure / re-forge attempts auditable.
   */
  const forgedLedger: ForgedLedger = new Map();

  // Commander HEXACO evolves per-turn via driftCommanderHexaco. Clone
  // the caller's leader.hexaco so we never mutate the caller's config:
  // pair-runner reuses configs across runs and chat-agents hold
  // references to the baseline profile. Every downstream read of the
  // commander's current personality goes through commanderHexacoLive.
  const commanderHexacoLive: HexacoProfile = { ...leaderHexaco };
  const commanderHexacoHistory: HexacoSnapshot[] = [
    { turn: 0, time: startTime, hexaco: { ...leaderHexaco } },
  ];

  // Parallel commander trait profile + history under whatever
  // TraitModel the leader specified (hexaco by default; ai-agent or
  // any future registered model when the leader supplies a non-HEXACO
  // traitProfile). For HEXACO leaders, this state mirrors
  // commanderHexacoLive byte-for-byte; for non-HEXACO leaders, it is
  // the canonical source for trajectory cues and downstream
  // traitProfile-aware paths. driftLeaderProfile maintains the same
  // ±0.05/turn cap and [0.05, 0.95] kernel bounds as
  // driftCommanderHexaco so cross-model drift discipline is uniform.
  const commanderTraitModel = traitModelRegistry.require(leader.traitProfile!.modelId);
  let commanderTraitProfileLive: TraitProfile = {
    modelId: leader.traitProfile!.modelId,
    traits: { ...leader.traitProfile!.traits },
  };
  const commanderTraitProfileHistory: TraitProfileSnapshot[] = [
    { turn: 0, time: 0, profile: { modelId: commanderTraitProfileLive.modelId, traits: { ...commanderTraitProfileLive.traits } } },
  ];

  // Commander does NOT use systemBlocks caching because AgentOS's
  // `systemBlocks` path replaces the assembled system prompt entirely,
  // dropping the HEXACO-derived personality descriptors that are the
  // commander's entire voice. Commander runs only ~12 calls per head-to-
  // head run, so savings from caching here (~$0.03) are not worth
  // losing the trait-driven behavioral cues that make leaders diverge.
  const commander = agent({
    ...call,
    model: modelConfig.commander,
    ...replyEffort(provider, modelConfig.commander),
    ...commanderAgentOptions(leader, leaderHexaco),
    maxSteps: opts.execution?.commanderMaxSteps ?? DEFAULT_EXECUTION.commanderMaxSteps,
    // Commander outputs CommanderDecision JSON: rationale + reasoning +
    // selectedOptionId etc. Typical ~500-1500 output tokens; cap 3000
    // for headroom. Without this the session sends use the provider
    // default (4-8k) and a misbehaving model can yap to the ceiling
    // on every retry — at maxSteps=5 that compounds into real money.
    maxTokens: 3000,
  });
  const cmdSess = commander.session(`${sid}-cmd`);
  const cmdCalls = withCallLimits(cmdSess, localLimits);

  // Watch opens turn 1 before the run's first model call, so it shows while the leader is set up.
  // Watch needs only the title and time. Keep the full turn_start after
  // promotions and progression, with the figures and the crisis Chat reads.
  // Read the hook once, including a null answer or a failure that the turn
  // loop handles. A fork resumes on its own turn.
  const getMilestone = sc.hooks.getMilestoneEvent;
  let opening: { milestone: MilestoneEventDef | null } | { error: unknown } | undefined;
  if (opts.onTurnOpening && !opts._resumeFrom && maxTurns >= 1 && !shouldStop()) {
    try {
      opening = { milestone: getMilestone?.(1, maxTurns) ?? null };
    } catch (error) {
      opening = { error };
    }
    if ('milestone' in opening) {
      opts.onTurnOpening({
        turn: 1, time: startTime, title: opening.milestone?.title,
        aiWrittenFields: opening.milestone && compiledMilestones ? ['title'] : [],
      });
    }
  }

  // Bootstrap the commander with a HEXACO-derived personality cue. This
  // is the FIRST LLM call in the run, so if the user's key is invalid
  // or credits are exhausted, the classifier fires here before we burn
  // compute on a run that has no hope of producing valid output.
  //
  // Abort gate: a run whose signal is already aborted makes no call at
  // all. The server holds a run's capacity slot until its runner settles,
  // and a cleared batch can still start an actor after the abort; the
  // promotions below are gated the same way, and the turn loop's first
  // turn emits the run's one sim_aborted and ends it.
  if (!opts.signal?.aborted) {
    try {
      trackUsage(
        await cmdCalls.send(buildCommanderBootstrap(buildPersonalityCue(leaderHexaco), sc.labels)),
        'commander',
      );
    } catch (err) {
      reportProviderError(err, 'commander-bootstrap');
      // A provider error that ends the run withdraws the turn Watch opened.
      if (isAborted() && opening && 'milestone' in opening) opts.onTurnOpening?.(null);
      // If this is a terminal provider error, isAborted() is now true; the
      // turn loop skips LLM work but continues so the end-of-run cleanup
      // path runs and the user gets a proper `complete` SSE event.
    }
  }

  // Turn 0: one request for all open departments. Skip it on a stop.
  if (!shouldStop()) {
    await runDepartmentPromotions({
      kernel,
      scenario: sc,
      leader,
      startTime,
      // Heads only for the departments the run keeps: the hosted demo
      // keeps three, and heads in the other two ran nothing.
      activeDepartments: opts.activeDepartments,
      sendToCommander: (prompt) => cmdCalls.send(prompt),
      trackUsage,
      recordSchemaAttempt,
      emit,
    }).catch((err: unknown) => {
      // A stop ended the call: the turn loop's first gate ends the run.
      if (!opts.signal?.aborted) {
        if (opening && 'milestone' in opening) opts.onTurnOpening?.(null);
        throw err;
      }
    });
  }

  // Captured forge events keyed by department. Each `wrapForgeTool` push
  // here on every successful or failed forge; we drain the dept's bucket
    // around each specialist completion emit to attribute forges to the right event.
  // This is the source of truth — the LLM's self-reported `forgedToolsUsed`
  // is supplementary because it frequently omits tools it actually forged.
  // Each holds its trace as the run keeps it (forge-trace.ts), so the event,
  // the artifact's `forgeAttempts` and a saved run hold one record.
  type RunForge = Omit<CapturedForge, 'trace'> & ForgeTraceFields;
  const deptForgeBuckets = new Map<Department, RunForge[]>();
  const traceFieldsOf = forgeTraceBudget({ runBytes: opts._forgeTraceBytes });
  // Track current event/turn for forge_attempt SSE emission so each
  // real-time forge can be attributed to the surrounding event.
  let currentEmitContext: { turn: number; time: number; eventIndex: number } = { turn: 0, time: startTime, eventIndex: 0 };
  const captureForge = (dept: Department) => ({ trace, ...record }: CapturedForge) => {
    const traceFields = traceFieldsOf(trace);
    const bucket = deptForgeBuckets.get(dept) ?? [];
    bucket.push({ ...record, ...traceFields });
    deptForgeBuckets.set(dept, bucket);
    // Feed the cost-tracker rollup so `_cost.forgeStats` ships live on
    // every subsequent SSE payload and finalCost().forgeStats lands in
    // the run artifact. The ring buffer in server-app.ts picks it up
    // on run completion for /retry-stats aggregation. Passing the tool
    // name lets the tracker compute unique-tool metrics (eventually-
    // approved vs terminally-rejected) that are more actionable than
    // raw attempt counts when the retry loop re-forges under the same
    // name.
    costTracker.recordForgeAttempt(record.approved, record.confidence, record.name, record.errorReason);
    // Real-time SSE so the dashboard can render an animated card the
    // moment a forge happens, instead of waiting for the specialist summary.
    const inputProps = (record.inputSchema && typeof record.inputSchema === 'object' && (record.inputSchema as any).properties)
      ? Object.keys((record.inputSchema as any).properties)
      : [];
    const outputProps = (record.outputSchema && typeof record.outputSchema === 'object' && (record.outputSchema as any).properties)
      ? Object.keys((record.outputSchema as any).properties)
      : [];
    emit('forge_attempt', {
      turn: currentEmitContext.turn,
      time: currentEmitContext.time,
      eventIndex: currentEmitContext.eventIndex,
      department: dept,
      name: record.name,
      description: record.description,
      mode: record.mode,
      approved: record.approved,
      confidence: record.confidence,
      inputFields: inputProps.slice(0, 8),
      outputFields: outputProps.slice(0, 8),
      errorReason: record.errorReason,
      timestamp: record.timestamp,
      ...traceFields,
    });
  };

  // Create a department agent session for each department the run keeps
  const deptAgents = new Map<Department, any>();
  const deptSess = new Map<Department, any>();
  // The keys a department's effects may move are the numbers the run
  // holds; the report format lists them and the report schema refuses
  // any other, so the retry asks the model again (#209). A report that
  // still names one after its retries keeps the rest, with those keys
  // dropped and logged (salvageDepartmentReport).
  const runState = kernel.getState();
  const deptHeldKeys = effectKeys(runState, sc.world).map(k => k.id);
  const deptReportSchema = departmentReportSchemaFor(deptHeldKeys);
  const promoted = kernel.getState().agents.filter(c => c.promotion && c.health.alive);
  // Every department the run keeps gets a session, with a head or without
  // one, in the scenario's order; the promotions above and the turn loop
  // below read the same list. A roster smaller than that list (a digital
  // twin of one person) heads only as many departments as it has people,
  // and each of the others reports without a head and so without a head's
  // personality profile: the run loses no department's report, and its
  // roster stays the size the scenario declares.
  const activeDepartments = new Set<Department>(resolveActiveDepartments(opts.activeDepartments, sc.departments) as Department[]);
  for (const cfg of sc.departments.filter(d => activeDepartments.has(d.id as Department))) {
    const dept = cfg.id as Department;
    const wrapped = wrapForgeTool(forgeTool, `${sid}-${dept}`, sid, dept, captureForge(dept), {
      twinRun: !!twinContext,
      author: { provider, model: modelConfig.departments || cfg.defaultModel },
    });
    // call_forged_tool lets this dept execute any tool another dept
    // (or this one) forged in a prior turn. Reuse costs ~zero vs a
    // fresh forge, so including it in the tools array on turn 1 is
    // safe — the forgedExecutables map is empty until something is
    // approved, at which point the meta-tool starts dispatching.
    const tools: ITool[] = opts.liveSearch
      ? [webSearchTool, wrapped, callForgedTool]
      : [wrapped, callForgedTool];
    // Universal forge_tool prompt injected for EVERY scenario (Mars,
    // Lunar, custom compiled, etc.). Previously only the hardcoded
    // DEPARTMENT_CONFIGS in departments.ts told the LLM about forging,
    // and that file was dead code — the orchestrator always reads
    // cfg.instructions from the scenario JSON, which doesn't mention
    // forge_tool. Result: no tools were ever forged unless the scenario
    // author thought to add the instruction themselves.
    const forgeGuidance = buildForgeGuidance(dept, sc.world, runState);
    // Prompt caching: the combined role instructions + forge guidance
    // (~1500-2500 tokens) are identical across every session.send() call
    // for this department across all turns/events in one run. Moving it
    // to a cacheable systemBlock means the second event's dept call and
    // every subsequent one hit the provider's prefix cache at 0.1x
    // billed rate on Anthropic. Combined across 5 depts x ~12 calls,
    // this is the single largest savings in the sim pipeline.
    const deptSystemPrompt = `${GENERAL_AUDIENCE_GUIDANCE}\n\n${cfg.instructions}${forgeGuidance}${twinContext ? `\n\n${twinContext.block}` : ''}`;
    const a = agent({
      ...call,
      model: modelConfig.departments || cfg.defaultModel,
      ...replyEffort(provider, modelConfig.departments || cfg.defaultModel),
      systemBlocks: [{ text: deptSystemPrompt, cacheBreakpoint: true }],
      tools,
      maxSteps: opts.execution?.departmentMaxSteps ?? DEFAULT_EXECUTION.departmentMaxSteps,
      // Department outputs DepartmentReport JSON: summary + risks +
      // opportunities + recommendedActions + forgedToolsUsed +
      // recommendedEffects. Typical ~2000-3500 output tokens; cap 5000
      // for headroom on tool-heavy reports. Each agentic step within
      // departmentMaxSteps gets its own cap so the worst-case ceiling
      // is bounded at maxSteps × 5000 instead of maxSteps × providerDefault.
      maxTokens: 5000,
    });
    deptAgents.set(dept, a);
    deptSess.set(dept, withCallLimits(a.session(`${sid}-${dept}`), localLimits));
  }
  console.log(`  Promoted ${promoted.length} department heads. Agents created for ${deptSess.size} departments.\n`);

  const artifacts: TurnArtifact[] = [];
  const timeSchedule = buildTimeSchedule(startTime, maxTurns, timePerTurn);
  const outcomeLog: Array<{ turn: number; time: number; outcome: TurnOutcome }> = [];
  const eventHistory: DirectorContext['previousEvents'] = [];
  let lastTurnToolOutputs: Array<{ name: string; department: string; output: string }> = [];
  let lastTurnMoodSummary: string | undefined;
  // Run-wide accumulators surfaced in the final runSimulation() result so
  // programmatic consumers see the same data the dashboard sees via SSE.
  const allDepartmentReports: Array<{ turn: number; time: number; eventIndex: number; eventTitle: string; report: DepartmentReport }> = [];
  // `barCheck`: how the choice stands against the bar the decision prompt
  // stated, when it stated one (see checkBarDeparture).
  const allCommanderDecisions: Array<{ turn: number; time: number; eventIndex: number; eventTitle: string; decision: CommanderDecision; outcome: TurnOutcome; barCheck?: BarCheck }> = [];
  const allForges: Array<RunForge & { turn: number; time: number; eventIndex: number }> = [];
  const allAgentReactions: Array<{ turn: number; time: number; reactions: import('../agents/agent-reactions.js').AgentReaction[] }> = [];
  const allDirectorEvents: Array<{ turn: number; time: number; eventIndex: number; event: DirectorEvent & { aiWrittenFields?: EventAuthorship }; pacing: string }> = [];
  // Per-turn slots that fill during the inner event loop and then get
  // merged into TurnArtifact at the end of the turn.
  let turnPolicyLimited: NonNullable<TurnArtifact['policyEffectsLimited']> = [];
  let turnDeptReports: DepartmentReport[] = [];
  let turnDecisions: CommanderDecision[] = [];
  let turnPolicyEffects: string[] = [];
  let turnPolicyKeysDropped: string[] = [];
  const director = new EventDirector();
  const effectRegistry = EffectRegistry.forScenario(sc);
  // One decision's adopted effects move a key at most what one event
  // outcome brings on it: the scenario's outcome tables bound them (#214).
  const policyTables: PolicyEffectTables = policyEffectTablesFor(sc, effectRegistry);
  // Department memory: stores previous turn summaries per department for session continuity
  const deptMemory = new Map<Department, import('./departments.js').DepartmentTurnMemory[]>();

  // Track whether the run was cancelled by an external AbortSignal so
  // the final result object can carry an `aborted: true` flag and the
  // dashboard can label the run "Unfinished" instead of "Complete".
  // Distinct from provider-error abort (which is also terminal but has
  // its own classified reason). External abort is typically "user
  // navigated away and the server pulled the plug after the grace
  // period" — not a failure of the sim, just an intentional cancel.
  let externallyAborted = false;
  // The last turn that emitted its turn_done.
  let lastDoneTurn = firstTurn - 1;
  /**
   * Ends a run its signal stopped: one sim_aborted event, with the reason
   * the server stopped it with and the turns that finished. Called at the
   * top of a turn, after a turn's events when the stop came while they ran,
   * and after the last turn.
   */
  const endStopped = (turn: number, time: number) => {
    externallyAborted = true;
    emit('sim_aborted', {
      turn, time,
      reason: typeof opts.signal?.reason === 'string' ? opts.signal.reason : 'client_disconnected',
      completedTurns: lastDoneTurn,
      metrics: kernel.getState().metrics,
      toolsForged: forgedToolNames(forgedLedger, allForges).length,
    });
  };

  for (let turn = firstTurn; turn <= maxTurns; turn++) {
    const time = timeSchedule[turn - 1] ?? (timeSchedule[timeSchedule.length - 1] + (turn - timeSchedule.length) * 5);

    // ── External-abort gate ─────────────────────────────────────────
    // Fired when opts.signal flips: the server stopped the run (its
    // visitor started another or cleared it, or its viewers left and the
    // grace period expired). Emits a single sim_aborted event, with the
    // reason the server aborted the signal with, and bails out of the
    // turn loop — we do NOT continue emitting degraded turn_done stubs,
    // because an external cancel is a clean stop, not a provider-errored
    // skip. Partial results already in the event buffer stay intact so
    // the user sees what was reached.
    if (opts.signal?.aborted && !externallyAborted) {
      endStopped(turn, time);
      break;
    }

    // ── Abort gate ───────────────────────────────────────────────────
    // If a terminal provider error was hit on a previous turn (or on the
    // commander bootstrap), every LLM call in this turn would throw the
    // same way and be silently caught downstream. Skip the turn entirely
    // and emit a minimal `turn_done` event with the error attached so the
    // dashboard playhead advances to the abort point instead of looking
    // stuck. This replaces ~5 turns of thrashing + empty reports with one
    // crisp banner + graceful exit.
    if (isAborted()) {
      // Capture the provider error to a local const so TS narrowing holds
      // inside the object literal below (closure-assigned lets lose their
      // narrow through control-flow re-analysis).
      const pe = providerErrorState as ClassifiedProviderError | null;
      {
        const st = kernel.getState();
        emit('turn_done', {
          turn, time,
          metrics: st.metrics,
          statuses: Object.keys(st.statuses).length > 0 ? { ...st.statuses } : undefined,
          environment: Object.keys(st.environment).length > 0 ? { ...st.environment } : undefined,
          toolsForged: forgedToolNames(forgedLedger, allForges).length,
          aborted: true,
          providerError: pe
            ? { kind: pe.kind, provider: pe.provider, message: pe.message }
            : undefined,
        });
      }
      continue;
    }

    try {

    // ── Event generation ──────────────────────────────────────────────
    const maxEvents = sc.setup.maxEventsPerTurn ?? 2;
    let turnEvents: DirectorEvent[];
    let batchPacing = 'normal';
    // Whether a model wrote this turn's events: the director, or the
    // compiler of a compiled scenario's milestones.
    let eventsAuthored = false;

    const first = turn === 1 ? opening : undefined;
    if (first && 'error' in first) throw first.error;
    const milestone = first ? first.milestone : getMilestone?.(turn, maxTurns);
    if (milestone) {
      // A milestone runs under the category its scenario declares where
      // the scenario has a table for it: Mars Genesis's Landfall reads the
      // `infrastructure` table, its Legacy Assessment the `political` one.
      // A compiled milestone can carry a category no table holds, which
      // would fall to the registry's morale-only default; that one runs
      // under the first category the knowledge bundle maps on turn 1 and
      // the last on any later turn, and under its own category when the
      // bundle maps none.
      const category = milestoneCategory(
        milestone.category,
        turn,
        effectRegistry.categories(),
        Object.keys(sc.knowledge?.categoryMapping ?? {}),
      );
      turnEvents = [{ ...milestone, category, description: (milestone as any).description || (milestone as any).crisis || '' } as DirectorEvent];
      eventsAuthored = compiledMilestones !== undefined;
    } else {
      const preState = kernel.getState();
      const alive = preState.agents.filter(c => c.health.alive);
      const dirCtx: DirectorContext = {
        turn, time,
        actorName: leader.name, actorArchetype: leader.archetype, leaderHexaco: commanderHexacoLive,
        leaderHexacoHistory: commanderHexacoHistory,
        // What the scenario declares: the kernel's Mars-heritage values
        // reached the Atlas Lab director as "governanceStatus: earth-governed".
        state: declaredMetrics(preState.metrics, sc.world),
        politics: declaredPolitics(preState.politics, sc.world),
        systems: preState.metrics as unknown as Record<string, number>,
        aliveCount: alive.length,
        nativeBornCount: alive.filter(c => c.core.marsborn).length,
        marsBornCount: alive.filter(c => c.core.marsborn).length,
        recentDeaths: preState.eventLog.filter(e => e.turn === turn - 1 && e.type === 'death').length,
        recentBirths: preState.eventLog.filter(e => e.turn === turn - 1 && e.type === 'birth').length,
        previousEvents: eventHistory,
        previousCrises: eventHistory,
        toolsForged: forgedToolNames(forgedLedger, allForges),
        driftSummary: preState.agents.filter(c => c.promotion && c.health.alive).slice(0, 4)
          .map(c => ({ name: c.core.name, role: c.core.role, openness: c.hexaco.openness, conscientiousness: c.hexaco.conscientiousness })),
        recentToolOutputs: lastTurnToolOutputs,
        agentMoodSummary: lastTurnMoodSummary,
        // Ground director's researchKeywords / category in real bundle entries so
        // the research recall and getResearchFromBundle can surface citations downstream.
        knowledgeTopics: Object.keys(sc.knowledge?.topics ?? {}),
        knowledgeCategories: Object.keys(sc.knowledge?.categoryMapping ?? {}),
        labels: sc.labels,
        departments: sc.departments.filter(d => activeDepartments.has(d.id)),
        // The state lines read the units the scenario declares: full morale is "100%".
        world: sc.world,
        ...(twinContext ? { twinContext: twinContext.block } : {}),
      };
      emit('turn_start', { turn, time, title: 'Director generating...', crisis: '', births: 0, deaths: 0, metrics: preState.metrics });
      // Abort gate: if the client already left during the gap between
      // the kernel advance and the director call, skip the director's
      // flagship LLM call. The inner event loop then has nothing to
      // iterate and the outer turn loop's top-of-turn signal check
      // catches the abort on the next iteration and emits sim_aborted.
      if (shouldStop()) {
        turnEvents = [];
      } else {
      const dirInstructions = sc.hooks.directorInstructions?.();
      if (twinContext) twinSent = true;
      const batch = await director.generateEventBatch(
        dirCtx,
        maxEvents,
        provider,
        modelConfig.director,
        dirInstructions,
        // Fold director spend into the run-wide cost tracker. One flagship
        // call per turn that was previously unaccounted. Tagged 'director'
        // so the breakdown surfaces it separately from dept calls.
        (result) => trackUsage(result, 'director'),
        // Classify director-call errors so quota exhaustion fires the
        // abort banner instead of silently running six turns of canned
        // fallback events.
        (err) => reportProviderError(err, 'director'),
        // Feed per-schema retry telemetry.
        (attempts, fellBack) => {
          eventsAuthored = !fellBack;
          recordSchemaAttempt('DirectorEventBatch', attempts, fellBack);
        },
        providerApiKey,
        opts.stayOnProvider,
        call.baseUrl,
        callLimits,
      );
      // Stopped while the director wrote: the canned event it fell back to is
      // no event of this run. Back to the gate at the top of this turn, which
      // ends the run with the turns it finished.
      if (localLimits && opts.signal?.aborted) {
        turn -= 1;
        continue;
      }
      turnEvents = batch.events;
      batchPacing = batch.pacing;
      }
    }

    // ── Kernel advance (once per turn, before events) ─────────────────
    // Nothing writes the kernel between the turn-0 promotions (or a fork's
    // restore) and the first advance, nor between a turn's end-of-turn
    // snapshot and the next advance, so replay can start each step from
    // the start snapshot or the previous turn's end-of-turn snapshot.
    if (opts.captureSnapshots && !kernelSnapshotAtStart) kernelSnapshotAtStart = kernel.toSnapshot(sc.id);
    const state = kernel.advanceTurn(turn, time, sc.hooks.progressionHook);
    if (opts.captureSnapshots) kernelSnapshotsAfterProgression.push(kernel.toSnapshot(sc.id));
    const births = state.eventLog.filter(e => e.turn === turn && e.type === 'birth').length;
    const deaths = state.eventLog.filter(e => e.turn === turn && e.type === 'death').length;
    console.log(`  Kernel: +${births} births, -${deaths} deaths → pop ${state.metrics.population}`);

    console.log(`\n${'─'.repeat(50)}`);
    const timeNounRaw = sc.labels?.timeUnitNoun ?? 'tick';
    const TimeNoun = timeNounRaw.charAt(0).toUpperCase() + timeNounRaw.slice(1);
    console.log(`  Turn ${turn}/${maxTurns}. ${TimeNoun} ${time}: ${turnEvents.length} event(s) [${milestone ? 'MILESTONE' : 'EMERGENT'}]`);
    console.log(`${'─'.repeat(50)}`);

    emit('turn_start', { turn, time, title: turnEvents[0]?.title || '', crisis: turnEvents[0]?.description || '', category: turnEvents[0]?.category || '', births, deaths, metrics: state.metrics, emergent: !milestone, turnSummary: turnEvents[0]?.turnSummary || '', totalEvents: turnEvents.length, pacing: batchPacing,
      aiWrittenFields: eventsAuthored ? ['title', 'description', 'turnSummary'] : [],
    });

    // ── Inner event loop ──────────────────────────────────────────────
    let reactions: import('../agents/agent-reactions.js').AgentReaction[] = [];
    const turnEventTitles: string[] = [];
    lastTurnToolOutputs = [];
    let lastOutcome: import('../../engine/core/state.js').TurnOutcome = 'conservative_success';
    let lastEventCategory = '';
    // Reset per-turn slots so the artifacts.push() below captures only this
    // turn's reports / decisions / policies.
    turnPolicyLimited = [];
    turnDeptReports = [];
    turnDecisions = [];
    turnPolicyEffects = [];
    turnPolicyKeysDropped = [];

    for (let ei = 0; ei < turnEvents.length; ei++) {
      try {
      const originalEvent = turnEvents[ei];
      const event = applyCustomEventToCrisis(originalEvent, opts.customEvents ?? [], turn);
      const aiWrittenFields: EventAuthorship = eventsAuthored ? ['title'] : [];
      if (eventsAuthored && event.description === originalEvent.description) aiWrittenFields.push('description');
      if (eventsAuthored && event.turnSummary === originalEvent.turnSummary) aiWrittenFields.push('turnSummary');

      // Update context so any forge_attempt SSE emitted during this event
      // (from inside parallel dept calls) is attributed to the right slot.
      currentEmitContext = { turn, time, eventIndex: ei };

      // A twin run's event titles and categories can repeat its subject,
      // which the caller wrote, so its log line leaves both out.
      console.log(`  Event ${ei + 1}/${turnEvents.length}${twinContext ? '' : `: ${event.title} (${event.category})`}`);
      emit('event_start', { turn, time, eventIndex: ei, totalEvents: turnEvents.length, title: event.title, description: event.description, category: event.category, emergent: !milestone, turnSummary: event.turnSummary, pacing: batchPacing, aiWrittenFields });
      turnEventTitles.push(event.title);

      // Research
      let packet: import('../contracts.js').CrisisResearchPacket;
      if (milestone) {
        packet = getResearchFromBundle(sc.knowledge, event.category, event.researchKeywords);
      } else {
        packet = await researchEmergentEvent({
          research,
          knowledge: sc.knowledge,
          event,
          liveSearch: opts.liveSearch,
          search: opts.economics?.search,
          settlementNoun: sc.labels.settlementNoun,
          webSearch: async query => {
            const searchResult = await webSearchTool.execute({ query }, { gmiId: sid, personaId: sid, userContext: {} } as any);
            return (searchResult as any)?.output?.results || [];
          },
        });
      }

      // Departments
      const depts: Department[] = resolveEventDepartments(event.relevantDepartments, sc.departments, activeDepartments);
      // The reactions pick their cohort from the same ids.
      turnEvents[ei].relevantDepartments = depts;

      // Snapshot per-dept bucket lengths BEFORE this event's parallel
      // dept calls run, so the eventForges tally below can slice only
      // the forges added during this event. Without this, the tally
      // accumulated cumulative forges every event (a turn-1 failed
      // forge would be counted again on turns 2, 3, 4, 5 — inflating
      // the morale + power penalty incorrectly each turn).
      const eventBucketStarts = new Map<Department, number>();
      for (const dept of depts) {
        eventBucketStarts.set(dept, deptForgeBuckets.get(dept)?.length ?? 0);
      }

      const scenario = {
        turn, time, title: event.title, crisis: event.description,
        researchKeywords: event.researchKeywords, snapshotHints: {} as any,
        riskyOption: event.options.find(o => o.isRisky)?.label || '',
        riskSuccessProbability: event.riskSuccessProbability,
        options: event.options,
      };

      // Build a shared "previously forged tools" block for this turn so
      // every department in this event sees the same inventory. First
      // iteration listed just name + description, which wasn't enough —
      // the LLM kept re-forging because the system prompt says "Run it
      // to produce a number you reference in your summary" and there
      // was no other way to surface a number than to re-run forge_tool.
      // Now we also include the last approved output so the LLM can
      // cite both the name and the value without re-forging.
      const availableToolsBlock = buildAvailableToolsBlock(forgedLedger);

      const deptPromises = depts.map(async (dept) => {
        const sess = deptSess.get(dept);
        if (!sess) return emptyReport(dept);
        const baseCtx = buildDepartmentContext(dept, kernel.getState(), scenario, packet, deptMemory.get(dept), sc.hooks.departmentPromptHook, sc.labels, sc.world);
        // Turn-1 bootstrap forge floor. Without a tool forged on turn 1
        // there is nothing for later turns to reuse, and high-discipline
        // dept heads on both sides converged on "existing knowledge is
        // enough, skip forging" — killing the reuse economy before it
        // started. Forcing one forge on turn 1 seeds the toolbox so the
        // personality asymmetry (Visionary reuses more, Engineer
        // rebuilds more) can actually play out in turns 2-6.
        const bootstrapDirective = turn === 1
          ? '\n\nTURN 1 IS A BOOTSTRAP TURN. You MUST call forge_tool at least once this turn to contribute a reusable computational tool to the shared toolbox. Later turns will reuse what you forge here. Pick a quantifiable aspect of THIS event (e.g. a risk score, a capacity calculator, a resource allocator) and forge a tool that computes it. Do not skip the forge — the whole run depends on building a toolbox every turn can draw from.\n'
          : '';
        // The first played turn is a milestone in a compiled scenario, written
        // before the run: the sentence ties its event to the run's subject and
        // intervention. Turn 1 for a fresh run, the first resumed turn for a fork.
        const twinFraming = twinContext && turn === firstTurn ? `${twinContext.framing}\n\n` : '';
        const ctx = twinFraming + baseCtx + bootstrapDirective + availableToolsBlock;
        emit('specialist_start', { turn, time, department: dept, eventIndex: ei });
        // Snapshot the dept's forge bucket index BEFORE the LLM call so we
        // can attribute new forges to this specific specialist completion. The LLM
        // self-reports `forgedToolsUsed` in JSON but frequently omits tools
        // it actually forged — captured forges below are authoritative.
        const forgeBucketStart = deptForgeBuckets.get(dept)?.length ?? 0;
        try {
          // A department's system text carries the block on every call.
          if (twinContext) twinSent = true;
          // A salvaged report and a fallback are each counted in the run's
          // schemaRetries and go out as a validation_fallback event
          // (sendDepartmentReport).
          const sendResult = await sendDepartmentReport({
            ...(twinContext ? { log: twinLog } : {}),
            session: sess,
            prompt: ctx,
            department: dept,
            site: `dept:${dept}:turn${turn}:event${ei + 1}`,
            heldKeys: deptHeldKeys,
            schema: deptReportSchema,
            onUsage: (usage) => trackUsage(usage as any, 'departments'),
            onProviderError: (err) => reportProviderError(err, `dept:${dept}:turn${turn}:event${ei + 1}`),
            onValidationFallback: (details) => reportValidationFallback(`dept:${dept}:turn${turn}:event${ei + 1}`, details),
            recordSchemaAttempt,
            emit,
          });
          const parsedDeptReport = sendResult.report;
          // Cast schema-inferred result back to the legacy DepartmentReport
          // nominal type so downstream code (reports consumer, cost tracker,
          // citation plumbing) sees the same shape it always has.
          const aiWrittenFields: ReportAuthorship = sendResult.fromFallback
            ? [] : ['summary', 'risks', 'opportunities', 'recommendedActions', 'openQuestions'];
          const report = Object.assign(parsedDeptReport as unknown as DepartmentReport, { aiWrittenFields });
          // Citation provenance guarantee: when the LLM omits citations but the
          // research packet carried real sources, attribute them to the report.
          // This keeps the citation flow auditable end-to-end (seed → memory →
          // department prompt → report → UI), even when the LLM forgets to
          // copy them into its JSON output.
          if (report.citations.length === 0 && packet.canonicalFacts.length > 0) {
            report.citations = packet.canonicalFacts.slice(0, 5).map(f => ({
              text: f.claim,
              url: f.url,
              context: f.source,
              ...(f.doi ? { doi: f.doi } : {}),
            }));
          }
          // Drain the forges captured during THIS dept's send() — the
          // ground-truth list of what actually got forged this event.
          const bucket = deptForgeBuckets.get(dept) ?? [];
          const captured = bucket.slice(forgeBucketStart);

          // Build a map keyed by tool name. Captured entries (real forge
          // events) take priority; LLM-reported entries (from JSON) fill
          // in narrative output when the captured record lacks it.
          const toolByName = new Map<string, {
            name: string; description: string; mode: string;
            confidence: number; output: unknown;
            inputSchema: unknown; outputSchema: unknown;
            approved: boolean; errorReason?: string;
          }>();

          for (const c of captured) {
            toolByName.set(c.name, {
              name: c.name,
              description: c.description,
              mode: c.mode,
              confidence: c.confidence,
              output: c.output,
              inputSchema: c.inputSchema,
              outputSchema: c.outputSchema,
              approved: c.approved,
              errorReason: c.errorReason,
            });
          }

          // Supplementary: anything the LLM reported that we somehow
          // didn't capture (rare, but covers edge cases like an LLM that
          // pre-existing-tool reuse without re-invoking forge_tool).
          for (const t of report.forgedToolsUsed || []) {
            if (!t || (!t.name && !t.description)) continue;
            const name = String(t.name || t.description || 'tool');
            if (toolByName.has(name)) {
              // Backfill output from LLM JSON if we have nothing better
              const existing = toolByName.get(name)!;
              if (!existing.output && t.output) existing.output = t.output;
              continue;
            }
            // LLM cited an existing tool without re-forging. Use the
            // tool's prior judge confidence from the ledger (set on its
            // first successful forge) rather than fabricating an 0.85
            // default. The LLM's t.confidence here is its OWN estimate
            // of the result, not the judge's verdict on the tool.
            const ledgerForName = forgedLedger.get(name);
            const existingHistory = ledgerForName?.history || [];
            const lastApproved = [...existingHistory].reverse().find(h => !h.rejected);
            const ledgerConfidence = lastApproved?.confidence;
            toolByName.set(name, {
              name,
              description: String(t.description || humanizeToolName(name)),
              mode: String(t.mode || 'sandbox'),
              confidence: ledgerConfidence ?? (typeof t.confidence === 'number' ? t.confidence : 0.85),
              output: t.output ?? null,
              inputSchema: undefined,
              outputSchema: undefined,
              approved: true,
            });
          }

          const validTools = [...toolByName.values()].map(t => {
            const rawOutput = t.output != null
              ? (typeof t.output === 'string' ? t.output : JSON.stringify(t.output))
              : null;
            // Derive a flat field list from the actual schema if we have
            // one, falling back to keys parsed from the output payload.
            let inputFields: string[] = [], outputFields: string[] = [];
            const inProps = (t.inputSchema && typeof t.inputSchema === 'object' && (t.inputSchema as any).properties) || null;
            const outProps = (t.outputSchema && typeof t.outputSchema === 'object' && (t.outputSchema as any).properties) || null;
            if (inProps) inputFields = Object.keys(inProps as Record<string, unknown>);
            if (outProps) outputFields = Object.keys(outProps as Record<string, unknown>);
            if ((inputFields.length === 0 || outputFields.length === 0) && rawOutput) {
              try {
                const p = JSON.parse(rawOutput);
                if (p && typeof p === 'object') {
                  const keys = Object.keys(p);
                  const inKey = keys.find(k => ['inputs','input','parameters','params'].includes(k));
                  if (inKey && p[inKey] && typeof p[inKey] === 'object') {
                    if (inputFields.length === 0) inputFields = Object.keys(p[inKey]);
                    if (outputFields.length === 0) outputFields = keys.filter(k => k !== inKey);
                  } else if (outputFields.length === 0) {
                    outputFields = keys;
                  }
                }
              } catch {}
            }

            // First-forge tracking: a tool is "new" only on the turn it was
            // first seen in this simulation. All subsequent appearances are
            // reuses of the same forged capability.
            const seen = forgedLedger.get(t.name);
            const isNew = !seen;
            // Determine if THIS appearance was a fresh forge attempt by
            // checking only the slice of forges captured during the
            // current LLM call (everything past forgeBucketStart). The
            // earlier check scanned the whole bucket which would flag a
            // turn-5 citation of a turn-1 forge as a re-forge.
            const captureMatched = captured.some(c => c.name === t.name);
            if (!seen) {
              // Prefer schema from the captured forge call args. Fall back
              // to the EmergentToolRegistry lookup (also our schema source).
              let inputSchema: unknown | undefined = t.inputSchema;
              let outputSchema: unknown | undefined = t.outputSchema;
              if (!inputSchema || !outputSchema) {
                try {
                  const registered = (engine as any).registry?.get?.(t.name);
                  if (registered) {
                    if (!inputSchema) inputSchema = registered.inputSchema;
                    if (!outputSchema) outputSchema = registered.outputSchema;
                  }
                } catch { /* best-effort */ }
              }
              forgedLedger.set(t.name, {
                firstForgedTurn: turn,
                firstForgedDepartment: dept,
                firstForgedEventIndex: ei,
                firstForgedEventTitle: event.title,
                inputSchema,
                outputSchema,
                history: [],
              });
            }
            const ledgerEntry = forgedLedger.get(t.name)!;
            // Append this invocation to the tool's reuse history. The first
            // append for a brand-new tool counts as the original forge; all
            // subsequent appends are reuses (whether the LLM cited it or
            // re-forged it). Skipped if a captured forge for this name
            // already wrote a history entry above (avoids double-counting
            // when the captured forge AND the LLM JSON both mention it).
            const alreadyLoggedThisEvent = ledgerEntry.history.some(h =>
              h.turn === turn && h.eventIndex === ei && h.department === dept,
            );
            if (!alreadyLoggedThisEvent) {
              ledgerEntry.history.push({
                turn, time, eventIndex: ei, eventTitle: event.title,
                department: dept,
                output: rawOutput?.slice(0, 400) || null,
                isReforge: captureMatched,
                rejected: !t.approved,
                confidence: t.confidence,
              });
            }
            const reuseCount = Math.max(0, ledgerEntry.history.length - 1);
            return {
              name: t.name,
              mode: t.mode,
              confidence: t.confidence,
              description: t.description,
              output: rawOutput?.slice(0, 400) || null,
              inputFields: inputFields.slice(0, 8),
              outputFields: outputFields.slice(0, 8),
              department: dept,
              crisis: event.title,
              approved: t.approved,
              errorReason: t.errorReason,
              // Provenance fields used by the UI to highlight emergent
              // first-forge events vs subsequent reuses.
              isNew,
              firstForgedTurn: ledgerEntry.firstForgedTurn,
              firstForgedDepartment: ledgerEntry.firstForgedDepartment,
              firstForgedEventIndex: ledgerEntry.firstForgedEventIndex,
              firstForgedEventTitle: ledgerEntry.firstForgedEventTitle,
              inputSchema: ledgerEntry.inputSchema,
              outputSchema: ledgerEntry.outputSchema,
              /** Authoritative reuse count derived from history length. */
              reuseCount,
              /** Full per-invocation history so the UI can show when, where, and what each use produced. */
              history: ledgerEntry.history,
            };
          });
          emit('specialist_done', { turn, time, department: dept, summary: report.summary, reportSummary: report.summary, eventIndex: ei, citations: report.citations.length, citationList: report.citations.slice(0, 5).map(c => ({ text: c.text, url: c.url, doi: c.doi })), risks: report.risks, forgedTools: validTools, recommendedActions: report.recommendedActions?.slice(0, 2), aiWrittenFields });
          if (validTools.length) {
            const names = validTools.map(t => t.name).filter(Boolean);
            if (names.length) toolRegs[dept] = [...(toolRegs[dept] || []), ...names];
          }
          return report;
        } catch (err) {
          // Classify before returning the empty report. A single dept
          // failure on a transient error is fine, but if this is auth or
          // quota, the first classification flips the run-scoped abort
          // flag and the outer turn loop will skip the rest of the run.
          reportProviderError(err, `dept:${dept}`);
          console.log(`  [${dept}] ERROR: ${err}`);
          return emptyReport(dept);
        }
      });
      // Abort gate: checking before Promise.all lets us bail out
      // without firing N parallel dept LLM calls (5 flagship calls
      // per event, each with tool-forge judge passes on top). This
      // is the single largest cost on an abandoned turn.
      if (shouldStop()) {
        console.log(`  [abort] Skipping dept analysis for turn ${turn} event ${ei + 1} (${opts.signal?.aborted ? 'signal' : 'provider error'}).`);
        break;
      }
      const reports = await Promise.all(deptPromises);

      // Accumulate per-turn + run-wide so the final result includes the
      // full department report payloads (programmatic API parity with SSE).
      turnDeptReports.push(...reports);
      for (const r of reports) {
        allDepartmentReports.push({ turn, time, eventIndex: ei, eventTitle: event.title, report: r });
      }
      // Pull THIS event's captured forges into the run-wide ledger.
      // Use the per-dept eventBucketStarts snapshot instead of scanning
      // the whole bucket and de-duping with .find() (was O(n²) and prone
      // to missed matches when timestamps tied at sub-ms resolution).
      // An approved forge of a department whose report failed, which wrote
      // no ledger entry, is recorded here, so the toolbox keeps it.
      recordEventForges(
        depts.flatMap(dept => (deptForgeBuckets.get(dept) ?? []).slice(eventBucketStarts.get(dept) ?? 0)),
        { turn, time, eventIndex: ei, eventTitle: event.title },
        forgedLedger,
        allForges,
      );

      // Accumulate tool outputs across events
      lastTurnToolOutputs.push(...reports.flatMap(r => (r.forgedToolsUsed || []).filter(t => t?.output).map(t => ({ name: t.name || 'unnamed', department: r.department, output: typeof t.output === 'string' ? t.output.slice(0, 200) : JSON.stringify(t.output).slice(0, 200) }))));

      // Department memory
      for (const r of reports) {
        const mem = { turn, time, crisis: event.title, summary: r.summary, recommendedActions: r.recommendedActions?.slice(0, 3) || [], outcome: '', toolsForged: (r.forgedToolsUsed || []).map(t => t?.name || '').filter(Boolean) };
        const existing = deptMemory.get(r.department) || [];
        existing.push(mem);
        deptMemory.set(r.department, existing);
      }

      // Commander
      // Defensive: LLM occasionally returns risks/recommendedActions as
      // a string or an object instead of an array. Previously the
      // commander prompt builder crashed with "r.risks.map is not a
      // function" and the entire event was aborted.
      const summaries = reports.map(r => {
        const risks = Array.isArray(r.risks) ? r.risks : [];
        const recs = Array.isArray(r.recommendedActions) ? r.recommendedActions : [];
        const risksLine = risks.map(x => `[${x?.severity ?? '?'}] ${x?.description ?? ''}`).join('; ') || 'none';
        const recsLine = recs.join('; ') || 'none';
        return `## ${r.department.toUpperCase()} (conf: ${r.confidence})\n${r.summary}\nRisks: ${risksLine}\nRecs: ${recsLine}`;
      }).join('\n\n');
      const optionText = event.options.length ? '\n\nOPTIONS:\n' + event.options.map(o => `- ${o.id}: ${o.label} — ${o.description}${o.isRisky ? ' [RISKY]' : ''}`).join('\n') + '\n\nYou MUST include "selectedOptionId" in your JSON response.' : '';
      const effectsText = buildEffectsBlock(reports);
      // Expose the current forged toolbox to the commander so their
      // rationale can cite specific tool outputs (e.g. "per Medical's
      // radiation_dose_calculator returning 3.4 mSv"). Without this,
      // commanders acknowledge tools in prose but never reference
      // specific outputs, which reads as generic risk framing rather
      // than evidence-driven decision-making.
      const commanderToolboxBlock = availableToolsBlock;
      const eventLabel = turnEvents.length > 1 ? ` (Event ${ei + 1}/${turnEvents.length})` : '';
      // Commander decision with a lightweight chain-of-thought scaffold.
      // The model is instructed to reason through four axes (trait alignment,
      // department consensus vs override, risk tolerance, forged-tool
      // evidence) inside <thinking> tags, then emit the decision JSON. On
      // the nano / haiku class where commander runs in demo mode the CoT
      // preamble adds ~300 tokens of reasoning per call but visibly sharpens
      // rationale quality (rationales started citing specific tool outputs
      // and trade tradeoffs instead of generic risk-averse hedging).
      // Trajectory cue dispatch: HEXACO leaders use the legacy path
      // for byte-identical output (the cue strings are dasherized
      // axis labels via the trait-cues shim, identical to the v0.7
      // surface). Non-HEXACO leaders use the trait-cues path which
      // pulls axis names from the registered model so the cue line
      // reads "exploration" or "verification-rigor" instead of HEXACO
      // axis names.
      const trajectoryCue = commanderTraitProfileLive.modelId === 'hexaco'
        ? buildTrajectoryCue(commanderHexacoHistory, commanderHexacoLive)
        : buildTrajectoryCueGeneric(commanderTraitProfileHistory, commanderTraitProfileLive);
      // The leader's rule for the bold option, read each turn from the profile
      // as it stands, beside the chances the outcome step meets its draw with
      // and the multipliers. The leader's profile reached a decision only
      // through the drift line, and two opposite Mars leaders chose a safe
      // option in 40 of 41 live decisions (#248). A leader on another trait
      // model is shown the odds and the multipliers without a bar. The
      // numbers the rule states are kept to check the reply against (#250).
      const ruleArgs: DecisionRuleArgs = {
        hexaco: commanderHexacoLive,
        options: event.options,
        riskSuccessProbability: event.riskSuccessProbability,
        metrics: kernel.getState().metrics,
        withBar: commanderTraitProfileLive.modelId === 'hexaco',
      };
      const decisionRule = buildDecisionRule(ruleArgs);
      const ruleNumbers = decisionRuleNumbers(ruleArgs);
      // The block once per request: in this prompt while the commander's
      // kept history lacks it, else the line that points back to it.
      const decisionTwin = twinForDecision(twinContext, twinContext ? cmdSess.messages() : []);
      const cmdPrompt = buildCommanderTurnPrompt({
        turn,
        time,
        eventLabel,
        title: event.title,
        description: event.description,
        trajectoryCue,
        summaries,
        toolboxBlock: commanderToolboxBlock,
        stateLine: formatStateLine(kernel.getState().metrics, sc.world),
        optionText,
        effectsText,
        decisionRule,
        labels: sc.labels,
        twinContext: decisionTwin,
      });

      // Abort gate: skip the commander LLM call if the client left
      // between dept analysis and commander decision. Breaking the
      // event loop here also skips the remaining per-event outcome
      // and drift emits; the turn finishes with partial reports and
      // the next turn sees the abort flag and emits sim_aborted.
      if (shouldStop()) {
        console.log(`  [abort] Skipping commander decision for turn ${turn} event ${ei + 1}.`);
        break;
      }
      emit('decision_pending', { turn, time, eventIndex: ei });
      if (twinContext) twinSent = true;
      const cmdResult = await sendAndValidate({
        session: cmdCalls,
        prompt: cmdPrompt,
        schema: CommanderDecisionSchema,
        schemaName: 'CommanderDecision',
        onUsage: (usage) => trackUsage(usage as any, 'commander'),
        onProviderError: (err) => reportProviderError(err, `commander:turn${turn}:event${ei + 1}`),
        onValidationFallback: (details) => reportValidationFallback(`commander:turn${turn}:event${ei + 1}`, details),
        fallback: { ...emptyDecision(depts), decision: `${scenarioWords(sc.labels).Actor} decision unavailable; defer to department consensus.` } as any,
      });
      const { object: decisionParsed, fromFallback: decisionFallback } = cmdResult;
      recordSchemaAttempt('CommanderDecision', cmdResult.attempts, decisionFallback);
      if (decisionFallback) {
        console.log(`  [commander] schema fallback for turn ${turn} event ${ei + 1}`);
      }
      const decisionAiWrittenFields: DecisionAuthorship = decisionFallback ? [] : ['decision', 'rationale', 'reasoning'];
      const decision = Object.assign(decisionParsed as unknown as CommanderDecision, { aiWrittenFields: decisionAiWrittenFields });
      // A twin run's decision text can repeat its subject, which the caller
      // wrote, so its log line names the chosen option alone, and only when
      // it is one of the event's own option ids.
      const loggedOption = event.options.some(o => o.id === decision.selectedOptionId) ? decision.selectedOptionId : 'no option of the event';
      console.log(twinContext
        ? `  [commander] turn ${turn} event ${ei + 1}: chose ${loggedOption}`
        : `  [commander] ${decision.decision.slice(0, 120)}...`);
      emit('decision_made', {
        turn, time,
        decision: decision.decision,
        rationale: decision.rationale,
        /** Full stepwise CoT preserved from the schema's reasoning field.
         *  Dashboard renders this behind a "Show full analysis" expand;
         *  rationale is the default compressed view. */
        reasoning: decision.reasoning ?? '',
        selectedPolicies: decision.selectedPolicies,
        aiWrittenFields: decisionAiWrittenFields,
        eventIndex: ei,
      });

      const policyApplied = applyCommanderPolicy(kernel, decision, reports, turn, time, twinContext ? twinLog : console.log, policyTables);
      for (const key of policyApplied.notHeld) if (!turnPolicyKeysDropped.includes(key)) turnPolicyKeysDropped.push(key);
      for (const [key, { asked, applied }] of Object.entries(policyApplied.limited)) turnPolicyLimited.push({ eventIndex: ei, key, asked, applied });
      const agentUpdates = reports.flatMap(r => (r.featuredAgentUpdates || []).filter(u => u && u.agentId && u.updates).map(u => ({ agentId: u.agentId, health: u.updates?.health, career: u.updates?.career, narrativeEvent: u.updates?.narrative?.event })));
      if (agentUpdates.length) kernel.applyAgentUpdates(agentUpdates);

      // Outcome
      const outcomeRng = new SeededRng(seed).turnSeed(turn * 100 + ei);
      // The option the decision chose: an id the event offers, else the one
      // its text names; an id the event does not offer is not a choice.
      const resolvedOptionId = resolveChosenOption(decision.selectedOptionId, decision.decision, event.options);
      // A choice against the stated bar with no fact named for it is
      // flagged in the decision record and counted in the artifact; the
      // choice stands (#250).
      const barCheck = checkBarDeparture(ruleNumbers, resolvedOptionId, decision.barDeparture);
      if (barCheck?.unexplained) {
        console.log(`  [commander] turn ${turn} event ${ei + 1}: the bold option's chance ${barCheck.boldChance} is ${barCheck.clearsBar ? 'at or above' : 'under'} the bar ${barCheck.bar}, the choice departs from it, and the reply names no fact for the departure`);
      }
      const outcome = resolvedOptionId
        ? classifyOutcomeById(resolvedOptionId, event.options, event.riskSuccessProbability, kernel.getState().metrics, outcomeRng)
        : classifyOutcome(decision.decision, scenario.riskyOption, event.riskSuccessProbability, kernel.getState().metrics, outcomeRng);

      const outcomeEffectRng = new SeededRng(seed).turnSeed(turn * 100 + ei + 50);
      // Personality bonus shapes outcome magnitude. Two extreme leaders
      // (e.g. Visionary openness=0.95 vs Engineer openness=0.25) should
      // produce visibly different world trajectories. Prior coefficients
      // (0.08/0.04) yielded ~3-5% effect spread which got lost in noise;
      // bumped to 0.20/0.12 plus an alignment term so picking a risky
      // option with high openness or a safe option with high conscientiousness
      // is rewarded extra. Values are still bounded by the effect registry's
      // delta caps, so this widens divergence without breaking the kernel.
      const isRiskyChoice = resolvedOptionId === event.riskyOptionId;
      const personalityBonus =
        (commanderHexacoLive.openness - 0.5) * 0.20 +
        (commanderHexacoLive.conscientiousness - 0.5) * 0.12 +
        // Alignment kicker: choosing in line with personality boosts effect
        (isRiskyChoice ? (commanderHexacoLive.openness - 0.5) : (commanderHexacoLive.conscientiousness - 0.5)) * 0.10;

      // Tool intelligence factor — tally what departments forged THIS
      // event (using the bucket snapshots taken before the dept calls)
      // and feed into the effect registry so emergent tools materially
      // affect outcomes. Reuses are nearly free; failed forges cost
      // morale + power. Run-wide cumulative count gives a small
      // log-scaled innovation bonus with diminishing returns.
      const eventForges = eventToolModifiers(
        // Forges added DURING this event only: each bucket past its start.
        depts.flatMap(dept => (deptForgeBuckets.get(dept) ?? []).slice(eventBucketStarts.get(dept) ?? 0)),
        forgedLedger,
        allForges,
        turn,
      );

      const { systemDeltas, politicsDeltas } = applyOutcomeEffects(kernel, effectRegistry, {
        category: event.category,
        outcome,
        modifiers: {
          personalityBonus,
          noise: outcomeEffectRng.next() * 0.2 - 0.1,
          toolModifiers: eventForges,
        },
        turn,
        time,
        politicsHook: sc.hooks.politicsHook,
      });

      outcomeLog.push({ turn, time, outcome });
      eventHistory.push({ turn, title: event.title, category: event.category, selectedOptionId: resolvedOptionId, decision: decision.decision.slice(0, 200), outcome });
      // Accumulate full decision + outcome + event for the API result so
      // programmatic consumers don't have to scrape SSE event buffers.
      turnDecisions.push(decision);
      if (decision.selectedPolicies?.length) {
        turnPolicyEffects.push(...decision.selectedPolicies.map(p => typeof p === 'string' ? p : JSON.stringify(p)));
      }
      allCommanderDecisions.push({ turn, time, eventIndex: ei, eventTitle: event.title, decision, outcome, ...(barCheck ? { barCheck } : {}) });
      allDirectorEvents.push({ turn, time, eventIndex: ei, event: { ...event, aiWrittenFields }, pacing: batchPacing });
      lastOutcome = outcome;
      lastEventCategory = event.category;

      const movedPolitics = Object.keys(politicsDeltas).length > 0;
      // A twin run's category can repeat its subject; its line leaves it out.
      console.log(`  [outcome] ${outcome}${twinContext ? '' : ` (${event.category})`} effects: ${JSON.stringify(systemDeltas)}${movedPolitics ? ` politics: ${JSON.stringify(politicsDeltas)}` : ''}`);
      emit('outcome', { turn, time, outcome, category: event.category, emergent: !milestone, systemDeltas, ...(movedPolitics ? { politicsDeltas } : {}), eventIndex: ei, ...(barCheck ? { barCheck } : {}) });
      } catch (err) {
        // A stop ended the call: the run ends below, after this loop.
        if (opts.signal?.aborted) break;
        // Classify event-loop errors. Provider-side failures (auth,
        // quota, rate_limit, network) route through reportProviderError
        // so the abort gate fires on terminal kinds (auth/quota) and
        // telemetry captures the rest. Everything that classifies as
        // 'unknown' is a local runtime error (compiled hook bug,
        // unexpected data shape, etc.) — log it with full stack so the
        // root cause is visible in the output, and make clear it is
        // NOT a provider issue.
        const classified = reportProviderError(err, `event-loop:turn${turn}:event${ei + 1}`);
        const detail = err instanceof Error ? err.stack ?? err.message : String(err);
        if (classified.kind === 'unknown') {
          console.error(`  [event ${ei + 1}/${turnEvents.length}] Runtime error (not a provider issue): ${detail}`);
        } else {
          console.error(`  [event ${ei + 1}/${turnEvents.length}] Provider error (${classified.kind}): ${classified.message}`);
        }
        // Continue to next event; don't kill the turn on transient errors
      }
    } // end inner event loop

    // Stopped while this turn's events ran: the turn did not finish, and
    // the run ends here, the last turn included, with the turns that did.
    if (opts.signal?.aborted && !externallyAborted) {
      endStopped(turn, time);
      break;
    }

    // ── Post-events: drift, reactions, memory, artifacts ──────────────
    const prevTime = turn === 1 ? startTime : timeSchedule[turn - 2] ?? startTime;
    const timeDelta = Math.max(1, time - prevTime);
    kernel.applyDrift(commanderHexacoLive, lastOutcome, timeDelta);
    // Commander drifts alongside their agents. Outcome-pull only (no
    // leader-pull since commander IS the leader; no role-pull since
    // they have no department). Mutates commanderHexacoLive in place
    // and appends this turn's snapshot to commanderHexacoHistory.
    driftCommanderHexaco(commanderHexacoLive, lastOutcome, timeDelta, turn, time, commanderHexacoHistory);

    // Parallel drift on the commander's TraitProfile under its model.
    // For HEXACO leaders this is redundant with the line above (both
    // produce the same numbers because hexacoModel.drift.outcomes
    // mirrors progression.ts:outcomePullForTrait byte-for-byte and
    // both apply the same ±0.05/turn cap and [0.05, 0.95] bounds).
    // For non-HEXACO leaders, this is the canonical drift call site.
    commanderTraitProfileLive = driftLeaderProfile(commanderTraitProfileLive, commanderTraitModel, {
      outcome: lastOutcome,
      timeDelta,
      turn,
      time,
      history: commanderTraitProfileHistory,
    });

    const drifted = kernel.getState().agents.filter(c => c.promotion && c.health.alive);
    const driftData: Record<string, { name: string; hexaco: any }> = {};
    for (const p of drifted.slice(0, 5)) { const h = p.hexaco; driftData[p.core.id] = { name: p.core.name, hexaco: { O: +h.openness.toFixed(2), C: +h.conscientiousness.toFixed(2), E: +h.extraversion.toFixed(2), A: +h.agreeableness.toFixed(2) } }; }
    // Include the commander's current HEXACO so the dashboard can plot
    // the commander trajectory arc alongside promoted agents. Baseline
    // is commanderHexacoHistory[0] (exported at run end); the per-turn
    // current is sent here so the arc can build up live.
    const commanderHexacoSnapshot = {
      openness: +commanderHexacoLive.openness.toFixed(3),
      conscientiousness: +commanderHexacoLive.conscientiousness.toFixed(3),
      extraversion: +commanderHexacoLive.extraversion.toFixed(3),
      agreeableness: +commanderHexacoLive.agreeableness.toFixed(3),
      emotionality: +commanderHexacoLive.emotionality.toFixed(3),
      honestyHumility: +commanderHexacoLive.honestyHumility.toFixed(3),
    };
    emit('personality_drift', { turn, time, agents: driftData, commander: commanderHexacoSnapshot });

    // Agent reactions (once per turn, reacting to ALL events). Runs the
    // full roster on turn 1; turn 2+ uses progressive reactions to pick
    // only agents materially affected by this turn's events (featured +
    // promoted heads + dept-relevant, capped at 30). See reaction-step.ts.
    // Abort gate: reactions are batched but still fire many LLM calls
    // (up to ~30 per turn on turn 1). Skip them entirely if the run
    // was aborted between dept analysis and this step.
    if (shouldStop()) {
      console.log(`  [abort] Skipping reactions for turn ${turn}.`);
      continue;
    }
    const reactionResult = await runReactionStep({
      kernel,
      scenario: sc,
      turn, time, seed,
      turnEvents,
      turnEventTitles,
      lastEventCategory,
      lastOutcome,
      provider,
      apiKey: providerApiKey,
      stayOnProvider: opts.stayOnProvider,
      ...(call.baseUrl ? { baseUrl: call.baseUrl } : {}),
      limits: callLimits,
      modelConfig,
      execution: opts.execution,
      trackUsage,
      reportProviderError,
      recordSchemaAttempt,
      emit,
    });
    reactions = reactionResult.reactions;
    if (reactionResult.moodSummary) lastTurnMoodSummary = reactionResult.moodSummary;

    // Accumulate reactions for the run-wide log (also surfaced via SSE).
    if (reactions.length) {
      allAgentReactions.push({ turn, time, reactions });
    }

    const after = kernel.getState();
    // Bundle this turn's full data into the artifact (was empty placeholders
    // before — meant the runSimulation() return value silently dropped
    // every department report and commander decision the SSE stream had).
    const mergedDecision = turnDecisions.length === 1
      ? turnDecisions[0]
      : turnDecisions.reduce(
          (acc, d) => ({
            ...acc,
            decision: [acc.decision, d.decision].filter(Boolean).join(' | '),
            rationale: [acc.rationale, d.rationale].filter(Boolean).join(' | '),
            selectedPolicies: [...(acc.selectedPolicies || []), ...(d.selectedPolicies || [])],
            rejectedPolicies: [...(acc.rejectedPolicies || []), ...(d.rejectedPolicies || [])],
            expectedTradeoffs: [...(acc.expectedTradeoffs || []), ...(d.expectedTradeoffs || [])],
            watchMetricsNextTurn: [...(acc.watchMetricsNextTurn || []), ...(d.watchMetricsNextTurn || [])],
          }),
          emptyDecision(sc.departments.map(d => d.id as Department)),
        );
    lastDoneTurn = turn;
    artifacts.push({
      turn, time, crisis: turnEventTitles.join(' / '),
      departmentReports: turnDeptReports.slice(),
      commanderDecision: mergedDecision,
      policyEffectsApplied: turnPolicyEffects.slice(),
      ...(turnPolicyKeysDropped.length > 0 ? { policyKeysDropped: turnPolicyKeysDropped.slice().sort() } : {}),
      stateSnapshotAfter: {
        // Metrics bag (Mars heritage: population, morale, food,
        // infra, science, etc) plus births/deaths computed ad-hoc this
        // turn. Declared capacities remain in metrics for back-compat
        // and are also projected into `capacities` below.
        ...projectSystemBags(after.metrics, sc, { births, deaths }),
        // Optional bags: only emit when the scenario declared something.
        // Empty bags land as `undefined` via conditional spread so
        // consumers can check `if (ta.stateSnapshotAfter.statuses)` cheaply.
        ...(Object.keys(after.statuses).length > 0 ? { statuses: { ...after.statuses } } : {}),
        ...(Object.keys(after.politics).length > 0 ? { politics: { ...after.politics } } : {}),
        ...(Object.keys(after.environment).length > 0 ? { environment: { ...after.environment } } : {}),
      },
      ...(turnPolicyLimited.length > 0 ? { policyEffectsLimited: turnPolicyLimited.slice() } : {}),
    });
    // Per-turn kernel snapshot for WorldModel.forkFromArtifact. Opt-in
    // via opts.captureSnapshots; adds ~100 KB per turn for 100-agent
    // Mars-shape runs, so it's off by default.
    if (opts.captureSnapshots) {
      kernelSnapshotsPerTurn.push(kernel.toSnapshot(sc.id));
    }
    const foodLine = typeof after.metrics.foodMonthsReserve === 'number' ? ` | Food ${after.metrics.foodMonthsReserve.toFixed(1)}mo` : '';
    console.log(`  State: Pop ${after.metrics.population} | Morale ${Math.round(after.metrics.morale * 100)}%${foodLine}`);
    // Death cause breakdown for this turn: maps attributed causes from
    // the kernel (natural causes, radiation cancer, starvation, despair,
    // fatal fracture, accident: X) to counts so the dashboard can
    // render "3 lost: 2 radiation cancer, 1 accident" instead of a
    // faceless total. Accident sub-types collapse to 'accident' for
    // the roll-up; the detailed descriptor stays in the individual
    // event for anyone reading the raw log.
    const deathsThisTurn = after.eventLog.filter(e => e.turn === turn && e.type === 'death');
    const deathCauses: Record<string, number> = {};
    for (const d of deathsThisTurn) {
      const raw = (d as unknown as { cause?: string }).cause ?? 'unknown';
      const key = raw.startsWith('accident:') ? 'accident' : raw;
      deathCauses[key] = (deathCauses[key] ?? 0) + 1;
    }
    emit('turn_done', {
      turn, time,
      metrics: after.metrics,
      statuses: Object.keys(after.statuses).length > 0 ? { ...after.statuses } : undefined,
      environment: Object.keys(after.environment).length > 0 ? { ...after.environment } : undefined,
      toolsForged: forgedToolNames(forgedLedger, allForges).length,
      totalEvents: turnEvents.length,
      deathCauses: Object.keys(deathCauses).length > 0 ? deathCauses : undefined,
    });

    const roster = snapshotAgents(kernel, time, reactions);
    emit('systems_snapshot', {
      turn, time,
      agents: roster,
      ...systemsSnapshotTotals(after.metrics),
      births, deaths,
    });
    latestSwarmSnapshot = {
      turn,
      time,
      agents: roster,
      population: after.metrics.population,
      morale: after.metrics.morale,
      births,
      deaths,
    };
    } catch (err) {
      // Classify first: if this is a terminal quota/auth error it flips
      // the run-abort flag and the next turn will be skipped entirely via
      // the isAborted() gate instead of falling into this degraded path.
      reportProviderError(err, `turn${turn}:fatal`);
      console.error(`  [turn ${turn}] FATAL: ${err}`);
      // Emit a degraded systems_snapshot so the dashboard doesn't get stuck
      const fallbackAgents = kernel.getState().agents.map(a => ({
        agentId: a.core.id, name: a.core.name, department: a.core.department, role: a.core.role,
        rank: a.career.rank, alive: a.health.alive, marsborn: a.core.marsborn,
        psychScore: a.health.psychScore,
        age: Math.max(0, Math.floor(ageInYears(a, time, kernel.yearsPerUnit))),
        generation: a.core.marsborn ? 1 : 0,
        partnerId: a.social.partnerId,
        childrenIds: a.social.childrenIds, featured: a.narrative.featured,
        mood: 'neutral', shortTermMemory: [],
      }));
      emit('systems_snapshot', {
        turn, time, agents: fallbackAgents,
        ...systemsSnapshotTotals(kernel.getState().metrics),
        births: 0, deaths: 0,
      });
      {
        const st = kernel.getState();
        emit('turn_done', {
          turn, time,
          metrics: st.metrics,
          statuses: Object.keys(st.statuses).length > 0 ? { ...st.statuses } : undefined,
          environment: Object.keys(st.environment).length > 0 ? { ...st.environment } : undefined,
          toolsForged: forgedToolNames(forgedLedger, allForges).length,
          error: String(err),
        });
      }
    }
  }

  // Stopped after the last turn's events (while its people reacted, or its
  // turn closed): the run still says it was stopped.
  if (opts.signal?.aborted && !externallyAborted) {
    endStopped(lastDoneTurn, timeSchedule[lastDoneTurn - 1] ?? startTime);
  }

  const final = kernel.export();

  // Build colonist trajectories for promoted leaders
  const trajectories = Object.fromEntries(
    final.agents
      .filter(c => c.promotion && c.hexacoHistory.length > 1)
      .map(c => [c.core.id, {
        name: c.core.name,
        promotedTurn: c.promotion!.turnPromoted,
        promotedAs: c.promotion!.role,
        promotedBy: c.promotion!.promotedBy,
        hexacoTrajectory: c.hexacoHistory,
      }])
  );

  // Compute timeline fingerprint. Always start from the generic engine-
  // level fingerprint (resilience / innovation / riskStyle / decision
  // discipline / tool counts) so EVERY scenario gets these classifications
  // for free. Scenario hooks layer their own domain-specific fields on
  // top (e.g., Mars: autonomy, marsbornFraction). Hook output keys win
  // on conflict so authors can override generic values intentionally.
  const { runFingerprint } = await import('../util/generic-fingerprint.js');

  // Canonical Forged Toolbox: deduplicated by tool name with first-forge
  // metadata, full invocation history, and reuse/rejection rollups.
  // Matches the data the dashboard's ToolboxSection renders.
  const forgedToolbox = buildForgedToolbox(forgedLedger, allForges);
  const fingerprint = runFingerprint(sc.hooks.fingerprintHook, final, outcomeLog, leader, forgedToolbox, maxTurns);

  // Flat unique citation list across all department reports. URL is the
  // dedup key; each entry carries the departments + turns that cited it.
  const citationCatalog = buildCitationCatalog(allDepartmentReports);

  // Build the public RunArtifact. Internal paracosm fields (tool
  // registries, director events, forge attempts, outcome log, agent
  // trajectories, leader HEXACO history) stash under
  // scenarioExtensions.paracosmInternal so internal callers (pair-runner,
  // save files, tests) keep their access paths while the universal
  // top-level shape stays consumer-friendly.
  // Flatten commander decisions into the public-shape DecisionSchema
  // (top-level fields, not nested under `.decision.*`).
  // TurnOutcome and DecisionOutcome are identical string-literal unions
  // (['risky_success','risky_failure','conservative_success','conservative_failure']);
  // the cast names the target type instead of the `never` escape hatch.
  const commanderDecisionsForArtifact = allCommanderDecisions.map((cd) => ({
    turn: cd.turn,
    time: cd.time,
    actor: leader.name,
    decision: cd.decision.decision,
    rationale: cd.decision.rationale ?? '',
    reasoning: cd.decision.reasoning,
    outcome: cd.outcome as Decision['outcome'],
    aiWrittenFields: (cd.decision as CommanderDecision & { aiWrittenFields?: DecisionAuthorship })
      .aiWrittenFields?.map(field => field === 'decision' ? 'choice' as const : field),
  }));

  const peSnapshot = providerErrorState as ClassifiedProviderError | null;
  const finalCost = costTracker.finalCost();

  const output: RunArtifact = buildRunArtifact({
    provenance,
    runId: `${sc.labels.shortName}-${archetypeSlug}-${Date.now()}`,
    scenarioId: sc.id,
    scenarioName: sc.labels.name,
    scenarioSourceDigest: playedSourceDigest,
    seed: opts.seed,
    mode: 'turn-loop',
    startedAt: startedAtIso,
    completedAt: new Date().toISOString(),
    timeUnit: artifactTimeUnit(sc.labels),
    turnArtifacts: artifacts as never,
    commanderDecisions: commanderDecisionsForArtifact,
    forgedToolbox: forgedToolbox as never,
    citationCatalog: citationCatalog as never,
    agentReactions: allAgentReactions,
    finalState: {
      metrics: final.metrics as unknown as Record<string, number>,
      capacities: projectSystemBags(final.metrics as unknown as Record<string, number>, sc).capacities,
      politics: final.politics as unknown as Record<string, number | string | boolean>,
      statuses: final.statuses,
      environment: final.environment,
      metadata: final.metadata,
    },
    finalSwarm: latestSwarmSnapshot,
    fingerprint,
    cost: {
      totalUSD: finalCost.totalCostUSD,
      llmCalls: finalCost.llmCalls,
      inputTokens: undefined,
      outputTokens: undefined,
      cachedReadTokens: undefined,
    },
    providerError: peSnapshot
      ? {
          kind: peSnapshot.kind,
          provider: peSnapshot.provider ?? 'unknown',
          message: peSnapshot.message,
          actionUrl: peSnapshot.actionUrl,
        }
      : null,
    aborted: externallyAborted,
    subject: opts.subject,
    intervention: opts.intervention,
    scenarioExtensionsExtra: {
      // A twin's result, with a change or without one, can be viewed without its original scenario loaded.
      ...(opts.subject
        ? { declaredMetricKeys: Object.keys({ ...sc.world.metrics, ...sc.world.capacities }) }
        : {}),
      // The provider a run on neither OpenAI nor Anthropic ran on (a model
      // on this machine), so a fork of it runs there too, with a digest of
      // its address in place of the address: a run's file can be shared,
      // and the address names a machine; a fork compares the digest with
      // its own address.
      ...(hasKeyField(provider) ? {} : {
        modelRouting: {
          provider,
          ...(addressDigest(provider, call.baseUrl) ? { addressDigest: addressDigest(provider, call.baseUrl) } : {}),
        },
      }),
      paracosmInternal: {
        simulation: `${sc.id}-v3`,
        leader: {
          name: leader.name,
          archetype: leader.archetype,
          unit: leader.unit,
          ...(leader.aiAuthorship ? { aiAuthorship: leader.aiAuthorship } : {}),
          // The leader's orders and trait profile as the run was given them, so a fork of this run is led the same way.
          ...(typeof leader.instructions === 'string' && leader.instructions.trim() ? { instructions: leader.instructions } : {}),
          ...(leader.traitProfile ? { traitProfile: { modelId: leader.traitProfile.modelId, traits: { ...leader.traitProfile.traits } } } : {}),
          hexaco: commanderHexacoLive,
          hexacoBaseline: { ...leader.hexaco },
          hexacoHistory: commanderHexacoHistory,
        },
        // What the run's models were told about its subject and intervention,
        // recorded only when a request carried it.
        ...(twinSent && twinContext ? { twinContext: twinContext.block } : {}),
        turnArtifacts: artifacts,
        finalState: final,
        toolRegistries: toolRegs,
        agentTrajectories: trajectories,
        outcomeClassifications: outcomeLog,
        directorEvents: allDirectorEvents,
        commanderDecisions: allCommanderDecisions,
        // The run's choices against the bars their prompts stated: how many
        // followed, departed, and departed with no fact named.
        barChecks: summarizeBarChecks(allCommanderDecisions.map(cd => cd.barCheck)),
        forgeAttempts: allForges,
        totalCitations: citationCatalog.length,
        totalToolsForged: forgedToolbox.length,
      },
      // Opt-in per-turn kernel snapshots for WorldModel.forkFromArtifact.
      // Only emitted when opts.captureSnapshots was on AND at least one
      // turn actually ran; otherwise left off so normal artifacts stay
      // lean.
      ...(kernelSnapshotsPerTurn.length > 0
        ? { kernelSnapshotsPerTurn }
        : {}),
      // What WorldModel.replay compares: emitted when at least one
      // between-turn step ran with snapshots on.
      ...(kernelSnapshotAtStart && kernelSnapshotsAfterProgression.length > 0
        ? { kernelSnapshotAtStart, kernelSnapshotsAfterProgression }
        : {}),
    },
    forkedFrom: opts._forkedFrom,
  });

  if (opts.writeOutputFile !== false) {
    const writtenPath = writeRunOutput(output, {
      actorName: leader.name,
      actorArchetype: leader.archetype,
      turns: artifacts.length,
      toolRegs,
      outputDir: opts.outputDir,
    });
    // Stash the on-disk path on scenarioExtensions so server-app can
    // enrich the SQLite RunRecord at run-end. /api/v1/runs/:runId reads
    // record.artifactPath to load the full artifact via the Library tab.
    const extObj = (output.scenarioExtensions ?? {}) as Record<string, unknown>;
    extObj.outputPath = writtenPath;
    output.scenarioExtensions = extObj as RunArtifact['scenarioExtensions'];
  }

  engine.cleanupSession(sid);
  await commander.close();
  for (const a of deptAgents.values()) await a.close();
  return output;
}

// ─────────────────────────────────────────────────────────────────────
// Replay
// ─────────────────────────────────────────────────────────────────────

/**
 * Thrown by {@link replaySimulation} when the input artifact lacks the
 * preconditions for replay: no kernel snapshots, no recorded decisions, a
 * scenario id mismatch, no snapshot of the state right after each
 * between-turn step, which replay compares with (a run saved before the
 * turn loop kept them, #235), a step whose start state the run does not
 * hold, or an entry that is not a snapshot. The message says which.
 */
export class WorldModelReplayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorldModelReplayError';
  }
}

type Snapshot = import('../../engine/core/snapshot.js').KernelSnapshot;

/** The snapshots a saved run holds under `scenarioExtensions`. */
interface ReplaySnapshots {
  kernelSnapshotsPerTurn?: Snapshot[];
  kernelSnapshotAtStart?: Snapshot;
  kernelSnapshotsAfterProgression?: Snapshot[];
}

const CANNOT_VERIFY =
  'Replay cannot verify this run: it holds no snapshot of the state right after each between-turn step ' +
  '(scenarioExtensions.kernelSnapshotsAfterProgression, with kernelSnapshotAtStart). Its snapshots were each ' +
  'saved at the end of a turn, after the turn\'s decisions, outcomes and drift, which replay does not re-apply, ' +
  'so comparing the step with them would report a mismatch whatever the kernel does. The turn loop saves both ' +
  'with `captureSnapshots: true`; run the simulation again to get a run replay can verify.';

/**
 * Re-run each between-turn step a stored RunArtifact recorded.
 *
 * The turn loop saves, with `captureSnapshots: true`, the state its first
 * between-turn step starts from (`kernelSnapshotAtStart`: after the turn-0
 * promotions, or the snapshot a fork resumed from), the state right after
 * each turn's step (`kernelSnapshotsAfterProgression`), and the state at
 * the end of each turn (`kernelSnapshotsPerTurn`), after the turn's
 * decisions, outcomes and drift. Nothing writes the kernel between the end
 * of one turn and the next step, so each step starts from the start
 * snapshot (the first) or the end-of-turn snapshot of the turn whose step
 * ran before it. This restores the kernel from that state, runs
 * `advanceTurn` to the recorded turn and time, and captures the fresh
 * state. The caller compares the fresh `kernelSnapshotsAfterProgression`
 * with the recorded one under canonical JSON: equal arrays show the
 * current kernel code reproduces each step the run took.
 *
 * Replay does not re-apply a turn's decisions, outcomes or drift.
 * Re-running them needs each event's department reports as the turn loop
 * held them, and the artifact keeps the reports merged into one list per
 * turn. A run missing the state a step started from (the turn before it
 * ended in an error, which saves no end-of-turn snapshot), or the state
 * after a turn's step, gets the cannot-verify answer: no step is counted
 * as checked that was not run.
 *
 * Used by {@link WorldModel.replay}. Direct callers should prefer the
 * façade method.
 *
 * @param scenario The compiled scenario the artifact was produced from.
 *                 Must match `artifact.metadata.scenario.id`.
 * @param artifact The stored RunArtifact to replay.
 * @returns A fresh RunArtifact whose `kernelSnapshotsAfterProgression`
 *          the current code's kernel produced, index for index with the
 *          input's. Other fields copy from the input.
 * @throws WorldModelReplayError when preconditions are not met, and when
 *         the artifact lacks a snapshot a step needs (the state after it,
 *         or the state it started from), which replay cannot verify a run
 *         without.
 */
export async function replaySimulation(
  scenario: ScenarioPackage,
  artifact: RunArtifact,
): Promise<RunArtifact> {
  if (artifact.metadata.scenario.id !== scenario.id) {
    throw new WorldModelReplayError(
      `Scenario id mismatch: artifact was produced from '${artifact.metadata.scenario.id}' ` +
      `but replay is being attempted against '${scenario.id}'. Cross-scenario replay is not supported.`,
    );
  }

  const saved = (artifact.scenarioExtensions ?? {}) as ReplaySnapshots;
  const endOfTurn = Array.isArray(saved.kernelSnapshotsPerTurn) ? saved.kernelSnapshotsPerTurn : [];
  const afterSteps = Array.isArray(saved.kernelSnapshotsAfterProgression) ? saved.kernelSnapshotsAfterProgression : [];
  if (endOfTurn.length === 0 && afterSteps.length === 0) {
    throw new WorldModelReplayError(
      `Replay requires per-turn kernel snapshots. The input artifact has none. ` +
      `Re-run the original simulation with \`captureSnapshots: true\` on the RunOptions ` +
      `to enable replay on the resulting artifact.`,
    );
  }

  const recordedDecisions = artifact.decisions;
  if (!recordedDecisions || recordedDecisions.length === 0) {
    throw new WorldModelReplayError(
      `Replay requires recorded decisions on the input artifact. ` +
      `The supplied artifact's \`decisions\` field is empty or missing.`,
    );
  }

  const start = saved.kernelSnapshotAtStart;
  if (afterSteps.length === 0 || !start) throw new WorldModelReplayError(CANNOT_VERIFY);

  // Every entry is read as a snapshot below, so each must be one a kernel
  // of this scenario restores: the version `SimulationKernel.fromSnapshot`
  // reads, this scenario's id, a turn, a time, the generator state, the
  // seed, the start time and a state.
  const isSnapshot = (s: unknown): s is Snapshot =>
    typeof s === 'object' && s !== null
    && (s as Snapshot).snapshotVersion === 1
    && (s as Snapshot).scenarioId === scenario.id
    && Number.isInteger((s as Snapshot).turn)
    && typeof (s as Snapshot).time === 'number'
    && typeof (s as Snapshot).rngState === 'number'
    && typeof (s as Snapshot).seed === 'number'
    && typeof (s as Snapshot).startTime === 'number'
    && typeof (s as Snapshot).state === 'object' && (s as Snapshot).state !== null;
  const notSnapshot = [
    ...(isSnapshot(start) ? [] : ['kernelSnapshotAtStart']),
    ...afterSteps.flatMap((s, i) => (isSnapshot(s) ? [] : [`kernelSnapshotsAfterProgression/${i}`])),
    ...endOfTurn.flatMap((s, i) => (isSnapshot(s) ? [] : [`kernelSnapshotsPerTurn/${i}`])),
  ];
  if (notSnapshot.length > 0) {
    throw new WorldModelReplayError(
      `Replay cannot verify this run: scenarioExtensions.${notSnapshot[0]} is not a kernel snapshot of scenario '${scenario.id}'.`,
    );
  }

  // Each turn the run recorded (a timepoint at its end, a decision during
  // it) took a between-turn step first, so each needs the state saved
  // after that step. Without one, a step the run took is not checked. An
  // entry with no time names no turn.
  const afterTimes = new Set(afterSteps.map(s => s.time));
  const recordedTimes = [
    ...(artifact.trajectory?.timepoints ?? []).map(t => t.time),
    ...recordedDecisions.map(d => d.time),
  ];
  const unstepped = recordedTimes.find(t => typeof t === 'number' && !afterTimes.has(t));
  if (unstepped !== undefined) {
    throw new WorldModelReplayError(
      `Replay cannot verify this run: it records a turn at time ${unstepped} but holds no state right after that turn's ` +
      'between-turn step (scenarioExtensions.kernelSnapshotsAfterProgression).',
    );
  }

  // The turn loop saves the state right after a turn's step before the
  // state at the turn's end, so a turn that ended holds both.
  const afterTurns = new Set(afterSteps.map(s => s.turn));
  const unmatched = endOfTurn.find(s => !afterTurns.has(s.turn));
  if (unmatched) {
    throw new WorldModelReplayError(
      `Replay cannot verify this run: it holds the state at the end of turn ${unmatched.turn} but not the state ` +
      'right after that turn\'s between-turn step (scenarioExtensions.kernelSnapshotsAfterProgression).',
    );
  }

  // Each step from the state it started from to the recorded turn: the
  // start snapshot for the first, else the end of the turn before. A step
  // whose start the run does not hold is not checked, and the run gets the
  // cannot-verify answer rather than a match it was not checked for.
  const endByTurn = new Map(endOfTurn.map(s => [s.turn, s]));
  const fresh: Snapshot[] = afterSteps.map((recorded, i) => {
    const from = i === 0 ? start : endByTurn.get(afterSteps[i - 1].turn);
    if (!from) {
      throw new WorldModelReplayError(
        `Replay cannot verify this run: its between-turn step to turn ${recorded.turn} started from the state at the end ` +
        `of turn ${afterSteps[i - 1].turn}, and the run holds no snapshot of it (scenarioExtensions.kernelSnapshotsPerTurn). ` +
        'A turn that ends in an error saves none.',
      );
    }
    let kernel: SimulationKernel;
    try {
      kernel = SimulationKernel.fromSnapshot(from, scenario.id, scenario);
    } catch (err) {
      throw new WorldModelReplayError(
        `Replay cannot verify this run: the state its between-turn step to turn ${recorded.turn} started from does not restore ` +
        `(${err instanceof Error ? err.message : String(err)}).`,
      );
    }
    kernel.advanceTurn(recorded.turn, recorded.time, scenario.hooks?.progressionHook);
    return kernel.toSnapshot(scenario.id);
  });

  const freshRunId = `replay-${artifact.metadata.runId}-${Date.now().toString(36)}`;
  const freshArtifact: RunArtifact = {
    ...artifact,
    provenance: makeRunProvenance(artifact.provenance?.models ?? {}),
    metadata: {
      ...artifact.metadata,
      runId: freshRunId,
    },
    scenarioExtensions: {
      ...(artifact.scenarioExtensions ?? {}),
      kernelSnapshotsAfterProgression: fresh,
    },
  };
  return freshArtifact;
}
