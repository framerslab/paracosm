import {
  hasKeyField,
  resolveProviderFromCredentials,
  type ProviderCredentialOptions,
  type ProviderRoutingOptions,
} from '../engine/provider/credentials.js';
import { resolveProviderWithFallback } from '../engine/provider/resolver.js';
import { addressDigest, apiKeyFor, assertTextProvider, baseUrlFor, isTextProvider, ownEntry, providerCallOptions, providerFacts, type ProviderCall } from '../engine/provider/providers.js';
import type { KeyPersonnel } from '../engine/core/agent-generator.js';
import type { Department } from '../engine/core/state.js';
import type { ActorInput, LlmProvider, ScenarioPackage } from '../engine/types.js';
import { clipOrderText, fillInstructions } from '../engine/presets/fill-instructions.js';
import { marsScenario } from '../engine/scenarios/index.js';
import { buildTimeSchedule } from '../runtime/util/runtime-helpers.js';
import type { ActorConfig } from './types.js';
import type { HexacoProfile } from '../engine/core/state.js';
import { hexacoModel } from '../engine/traits/hexaco.js';
import { AI_AUTHORED_LEADER_FIELDS, AI_AUTHORSHIP_MODEL_PATTERN } from '../engine/ai-authorship.js';
import {
  resolveEconomicsProfile,
  type ResolvedEconomicsProfile,
  type SimulationEconomicsProfileId,
} from '../runtime/economics/economics-profile.js';

export interface SimulationModelConfig {
  commander: string;
  departments: string;
  judge: string;
  director: string;
  agentReactions?: string;
}

export type { LlmProvider };

export interface StartingResources {
  foodMonthsReserve: number;
  waterLitersPerDay: number;
  powerKw: number;
  morale: number;
  pressurizedVolumeM3: number;
  lifeSupportCapacity: number;
  infrastructureModules: number;
  scienceOutput: number;
}

export interface StartingPolitics {
  earthDependencyPct: number;
}

export interface SimulationExecutionConfig {
  commanderMaxSteps: number;
  departmentMaxSteps: number;
  sandboxTimeoutMs: number;
  sandboxMemoryMB: number;
  /**
   * Agents per reaction LLM call. Default 10. Set to 1 for one-call-per-
   * agent (legacy, most expensive). Set to 20 for fewest calls but
   * higher risk of one bad batch losing 20 reactions.
   */
  reactionBatchSize: number;
  /**
   * When true (default), only featured + promoted + event-relevant
   * agents react on turns 2+. Turn 1 always runs a full reaction pass
   * to establish baseline memories and relationships. Cuts ~70% of
   * reaction calls after turn 1 with minor memory-sparsity tradeoff
   * (non-reacting agents don't update shortTerm memory that turn, but
   * their crisis/decision/outcome memory entries still land).
   */
  progressiveReactions: boolean;
}

export interface SimulationSetupPayload {
  actors: ActorInput[];
  provider?: LlmProvider;
  /**
   * The address model calls go to, for a provider on this machine (Ollama).
   * Only a dashboard on this computer reads it from a request; the hosted
   * demo and the platform API drop it.
   */
  baseUrl?: string;
  turns?: number;
  seed?: number;
  startTime?: number;
  timePerTurn?: number;
  population?: number;
  liveSearch?: boolean;
  activeDepartments?: Department[];
  customEvents?: Array<{ turn: number; title: string; description: string }>;
  keyPersonnel?: KeyPersonnel[];
  startingResources?: Partial<{
    food: number;
    water: number;
    power: number;
    morale: number;
    pressurizedVolumeM3: number;
    lifeSupportCapacity: number;
    infrastructureModules: number;
    scienceOutput: number;
  }>;
  startingPolitics?: Partial<StartingPolitics>;
  execution?: Partial<SimulationExecutionConfig>;
  models?: Partial<SimulationModelConfig>;
  apiKey?: string;
  anthropicKey?: string;
  serperKey?: string;
  firecrawlKey?: string;
  tavilyKey?: string;
  cohereKey?: string;
  economics?: {
    profileId?: SimulationEconomicsProfileId;
    batchConcurrency?: number;
  };
  /**
   * Optional fork parent. When set, the run resumes from the supplied
   * parent artifact at `atTurn` rather than starting fresh. Server
   * calls `WorldModel.forkFromArtifact(parentArtifact, atTurn)` and
   * simulates from `atTurn + 1` forward. Spec 2B.
   */
  forkFrom?: { parentArtifact: import('../engine/schema/index.js').RunArtifact; atTurn: number };
  /**
   * Opt-in kernel snapshot capture. Dashboard sets this to true for
   * every UI-initiated run so forks are always possible. Default off
   * for programmatic consumers (per Spec 2A). Spec 2B.
   */
  captureSnapshots?: boolean;
  /**
   * The scenario the run goes to (`quickstart.scenarioId` names it as
   * well). Absent: a fork's parent's scenario, else the visitor's pick
   * (the `paracosm_scenario` cookie), else the server's default. A run in
   * a scenario other than the pick makes it the pick.
   */
  scenarioId?: string;
  /**
   * Optional Quickstart metadata. When present, the run is a quickstart
   * session: leaders were LLM-generated from a seed, and the dashboard
   * routes the completion to the Quickstart tab instead of the Reports
   * tab. Tier 5.
   */
  quickstart?: { scenarioId: string };
}

export interface NormalizedSimulationConfig {
  actors: ActorConfig[];
  provider: LlmProvider;
  /** The address model calls go to, for a provider on this machine; see SimulationSetupPayload.baseUrl. */
  baseUrl?: string;
  turns: number;
  seed: number;
  startTime: number;
  timePerTurn?: number;
  initialPopulation: number;
  liveSearch: boolean;
  activeDepartments: Department[];
  customEvents: Array<{ turn: number; title: string; description: string }>;
  keyPersonnel: KeyPersonnel[];
  /**
   * Only the resource values the payload supplied. The kernel layers its
   * base values, then the scenario's own declarations, then this overlay,
   * so an omitted value is the scenario's (or the engine's), never a
   * number chosen here.
   */
  startingResources: Partial<StartingResources>;
  /** Only the politics values the payload supplied; see startingResources. */
  startingPolitics: Partial<StartingPolitics>;
  execution: SimulationExecutionConfig;
  models: SimulationModelConfig;
  economics: ResolvedEconomicsProfile;
  apiKey?: string;
  anthropicKey?: string;
  /**
   * Keep every model call of the run on `provider`: no fallback to another
   * provider, on any key. The server sets it on every run of the hosted
   * demo; `normalizeSimulationConfig` never reads it from a request.
   */
  stayOnProvider?: boolean;
  serperKey?: string;
  firecrawlKey?: string;
  tavilyKey?: string;
  cohereKey?: string;
  /** Fork parent + turn; populated from SimulationSetupPayload.forkFrom. */
  forkFrom?: { parentArtifact: import('../engine/schema/index.js').RunArtifact; atTurn: number };
  /** Whether the orchestrator should stash per-turn kernel snapshots. */
  captureSnapshots?: boolean;
  /** Quickstart metadata; populated from SimulationSetupPayload.quickstart. */
  quickstart?: { scenarioId: string };
}

/**
 * Mars Genesis's key personnel for the `paracosm run` path, which runs
 * that scenario: the five of its preset in scenarios/mars.json, each in
 * a department Mars Genesis has. `normalizeSimulationConfig` does not use this list: a
 * run's personnel come from its payload or from the scenario's own
 * preset (`scenarioKeyPersonnel`), so a non-Mars scenario never starts
 * with these five. Nobody here carries a department head's title: the
 * commander names every head at turn 0, and a seeded head with no
 * promotion record would sit beside the one it names.
 */
export const DEFAULT_KEY_PERSONNEL: KeyPersonnel[] = [
  { name: 'Dr. Yuki Tanaka', department: 'medical', role: 'Senior Physician, Radiation Medicine', specialization: 'Radiation Medicine', age: 38, featured: true },
  { name: 'Erik Lindqvist', department: 'engineering', role: 'Senior Structural Engineer', specialization: 'Structural Engineering', age: 45, featured: true },
  { name: 'Amara Osei', department: 'agriculture', role: 'Senior Hydroponics Specialist', specialization: 'Hydroponics', age: 34, featured: true },
  { name: 'Dr. Priya Singh', department: 'psychology', role: 'Clinical Psychologist', specialization: 'Clinical Psychology', age: 41, featured: true },
  { name: 'Carlos Fernandez', department: 'engineering', role: 'Senior Geologist', specialization: 'Mars Surface Geology', age: 50, featured: true },
];

/**
 * Default model assignments per provider.
 *
 * Tier strategy (verified against live provider rate cards 2026-04-16):
 *
 * - `departments` stays on flagship because departments forge tools. Writing
 *   correct code, schemas, and test cases needs real reasoning. Cheap
 *   models produce broken forges that waste judge calls and lower the tool
 *   approval rate.
 *
 * - `commander` drops to mid-tier. The commander reads already-written
 *   reports and picks an option. No code, no schemas, no novel reasoning.
 *   Mid-tier handles it at ~20% of flagship cost.
 *
 * - `director` drops to mid-tier. The director emits structured batch JSON
 *   from world state plus a research packet. Structured output on a
 *   well-cached system prompt is a mid-tier task. The cacheBreakpoint on
 *   the system prompt (see director.ts) already cuts repeat-turn cost.
 *
 * - `judge` stays mid-tier (was cheapest). Judges that approve bad code are
 *   a net loss because approved tools run in a sandbox against real state
 *   and waste downstream tokens. Mid-tier judge is ~$0.01 per call and
 *   worth the uplift from nano/mini reviews.
 *
 * - `agentReactions` drops to the cheapest class. ~100 colonists × 6 turns
 *   = 600 one-to-two-sentence parallel calls per run. The 5.4-nano tier
 *   (OpenAI) or haiku (Anthropic) is the right place for pure volume.
 *
 * Expected per-run spend at 6 turns, 5 departments, 100 colonists, on OpenAI:
 *   old defaults (all flagship for commander/depts/director): ~$35-45
 *   new defaults:                                              ~$8-12
 */
export const DEFAULT_MODELS: Readonly<Partial<Record<LlmProvider, SimulationModelConfig>>> = {
  openai: {
    // Flagship: forge code correctness.
    departments: 'gpt-5.4',
    // gpt-4o for commander: gpt-5.4-mini was failing CommanderDecisionSchema
    // validation 3 attempts in a row (10 fields, nested arrays). Result was
    // visible to users as "Commander decision unavailable; defer to
    // department consensus" in artifacts. gpt-4o was tuned for JSON-mode
    // / structured-output reliability and handles the schema cleanly.
    // Same input price as gpt-5.4 ($2.50/M), $10/M output (vs $15/M on
    // 5.4). Net per-run cost: ~$0.20 (was ~$0.15) for 6 turns.
    commander: 'gpt-4o',
    director: 'gpt-5.4-mini',
    judge: 'gpt-5.4-mini',
    // Cheapest: high-volume parallel reactions.
    agentReactions: 'gpt-5.4-nano',
  },
  anthropic: {
    // Flagship: forge code correctness.
    departments: 'claude-sonnet-5-5',
    // Mid-tier: structured output, no novel code.
    commander: 'claude-haiku-5-5',
    director: 'claude-haiku-5-5',
    judge: 'claude-haiku-5-5',
    // Cheapest: high-volume parallel reactions.
    agentReactions: 'claude-haiku-5-5',
  },
};

/**
 * Default per-agent step caps.
 *
 * commanderMaxSteps: 5 — commander rarely loops, decision is usually one
 *   shot with rationale. 5 is headroom, not a target.
 *
 * departmentMaxSteps: 4 — a normal dept call is 3 steps (prompt → forge →
 *   final JSON). 4 allows one retry. Previously 8, which doubled the
 *   ceiling on misbehaving model tool-call loops and cost 5 extra
 *   flagship-tier calls per incident before timing out. Lowered after
 *   cost telemetry showed real spend during bad forge loops.
 */
export const DEFAULT_EXECUTION: SimulationExecutionConfig = {
  commanderMaxSteps: 5,
  departmentMaxSteps: 4,
  sandboxTimeoutMs: 10000,
  sandboxMemoryMB: 128,
  reactionBatchSize: 10,
  progressiveReactions: true,
};

/**
 * The forged-code time limit a run holds: what the request names when
 * that is a positive number no greater than the default, and the default
 * (which is also the most the server allows) for anything else. A call of
 * forged code that computes holds the event loop until it returns or its
 * deadline, so a longer limit would let one run hold it for every other
 * request. The executor applies the same bound again, and caps a call's
 * memory (src/runtime/orchestrator/forged-code-executor.ts).
 */
export function boundedSandboxTimeoutMs(asked: unknown): number {
  const most = DEFAULT_EXECUTION.sandboxTimeoutMs;
  if (typeof asked !== 'number' || !Number.isFinite(asked) || asked <= 0) return most;
  return Math.max(1, Math.min(most, Math.floor(asked)));
}

/**
 * Demo-mode model assignments. Used when a request arrives without a
 * user-supplied API key, i.e. when the run bills against the host's
 * provider keys. Tiered to keep the demo cost floor bounded while
 * avoiding the "wall of FAILs" behavior that pure-cheapest defaults
 * produce on forge-heavy tasks.
 *
 * Departments are the tier that forges code. The forge pipeline enforces
 * schema-implementation consistency, uses-every-declared-input, and
 * bounded output, and the judge rejects code that misses any of those.
 * The cheapest class (nano / haiku-by-cost-equivalent) is too weak to
 * consistently pass the judge: declared inputs get dropped, outputs
 * saturate to 0, re-forge loops triple the toolbox entries without
 * producing a usable tool. Bumping departments to the mid class cuts
 * the FAIL rate by 2-3x at roughly +$0.25 per 3-turn demo.
 *
 * Commander, director, judge, and reactions stay on the cheapest class
 * because their outputs are either short structured selections or pure
 * volume fan-outs, which the cheap tier handles fine.
 */
export const DEMO_MODELS: Readonly<Partial<Record<LlmProvider, SimulationModelConfig>>> = {
  openai: {
    // gpt-4o for departments. gpt-4o-mini kept copying the worked
    // example verbatim for one forge and then emitting empty-property
    // schemas for every other attempt, even with maxSteps:3 giving
    // it room to retry. Stepping up to full gpt-4o ($10/M output —
    // half of gpt-5.4 flagship, 16x gpt-4o-mini) for consistent
    // structured-schema compliance on the forge path. Department
    // volume is bounded by departmentMaxSteps:3 and the ~3 depts/turn
    // demo cap, so per-run cost stays well under $1.
    //
    // Earlier this session we tried switching to gpt-5.4-mini on the
    // theory that the 611f651 forge-guidance prompt fix removed the
    // need for the stronger model. That theory ignored that the
    // verbatim-copying failure mode (the second of two reasons gpt-4o-
    // mini failed) is a capability ceiling, not a prompt-fixable
    // issue, and gpt-5.4-mini sits closer to gpt-4o-mini than to
    // gpt-4o on the model spectrum. With 100k users hitting the
    // hosted demo, demo quality outweighs ~$0.40/run savings. If we
    // want to revisit, test gpt-5.4-mini offline against real
    // scenarios and inspect forges by hand before flipping prod.
    departments: 'gpt-4o',
    commander: 'gpt-5.4-nano',
    director: 'gpt-5.4-nano',
    judge: 'gpt-5.4-nano',
    agentReactions: 'gpt-5.4-nano',
  },
  anthropic: {
    // Anthropic has a two-tier mini-vs-cheapest gap much smaller than
    // OpenAI's, so we keep departments on the dedicated coding-and-
    // agents tier (Sonnet) in demo mode. That is a bigger cost bump
    // than the OpenAI equivalent; hosted-demo sites that prefer the
    // Anthropic stack should verify the cost math before shipping.
    departments: 'claude-sonnet-5-5',
    commander: 'claude-haiku-5-5',
    director: 'claude-haiku-5-5',
    judge: 'claude-haiku-5-5',
    agentReactions: 'claude-haiku-5-5',
  },
};

/**
 * The commander's model on the hosted demo, over the economy profile's,
 * for a provider whose economy commander is too small to follow its own
 * decision rule. The director, departments, judge and reactions keep the
 * economy profile's models.
 *
 * Two live Mars Genesis pairs on 11 November 2026 (seed 950) ran the
 * commander on gpt-5.4-nano: in each, Aria Chen stated that the bold
 * option's chance cleared her bar and chose a safe option on 5 of her 6
 * events. The same pair with the commander alone on gpt-5.4-mini followed
 * the bar on all 12 decisions, for 0.7043 USD against 0.6420 and 0.6380
 * (#252). That is one pair on one seed. Anthropic's economy commander is
 * Haiku, as before.
 */
export const DEMO_COMMANDER_MODELS: Partial<Record<LlmProvider, string>> = {
  openai: 'gpt-5.4-mini',
};

/**
 * The provider every host-paid run on the hosted demo runs on, whatever
 * provider the request names. `applyDemoCaps` sets it.
 */
export const DEMO_PROVIDER: LlmProvider = 'openai';

/**
 * Demo-mode execution caps. Enforced server-side when the request has no
 * user API key. Caps apply on top of whatever the client posted.
 *
 *   turns:        6 → 3  (halves flagship calls per sim)
 *   population:  100 → 30 (cuts reaction fan-out by 70%)
 *   departments:  5 → 3  (fewer parallel forges per turn)
 *   max steps:   4-5 → 3 (tighter cap on misbehaving tool loops)
 *
 * Sandbox limits stay identical to DEFAULT_EXECUTION — they protect the
 * host process from runaway forged code regardless of who is paying.
 */
/**
 * Resolve the demo-mode turn cap. Source of truth is the
 * PARACOSM_DEMO_MAX_TURNS env var, clamped to [1, 20]. Lets operators
 * flip between recording mode (bump the env var, pm2 restart) and
 * normal hosted operation without a code push. Default is 6 for the
 * current cloud recording window; revert to a lower value (e.g. 3)
 * after the recording session by setting PARACOSM_DEMO_MAX_TURNS=3
 * in /opt/paracosm/.env and `pm2 restart paracosm`.
 */
function resolveDemoMaxTurns(): number {
  const raw = typeof process !== 'undefined' && process.env
    ? process.env.PARACOSM_DEMO_MAX_TURNS
    : undefined;
  const parsed = raw ? parseInt(raw, 10) : NaN;
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 20) return parsed;
  return 6;
}

/** The measured seconds a turn of a pair's run on the host's keys takes (the dashboard's copy: effectiveLaunch.ts). */
export const DEMO_SECONDS_A_TURN = 34;

/** About how long a run of this many turns takes on the host's keys, in minutes, to the nearest half. */
export function minutesForTurns(turns: number): number {
  return Math.round((turns * DEMO_SECONDS_A_TURN) / 60 * 2) / 2;
}

export const DEMO_EXECUTION: SimulationExecutionConfig & {
  maxTurns: number;
  maxPopulation: number;
  maxActiveDepartments: number;
  maxActors: number;
} = {
  commanderMaxSteps: 2,
  // Three steps gives the dept loop enough room to: forge attempt #1,
  // see the shape-validator or judge rejection, retry with the fix,
  // and write the final report. At 2 steps a shape-check rejection
  // burned the model's only retry and the tool never entered the
  // registry, so the reuse economy never got started. gpt-4o-mini
  // tokens per step are much cheaper than gpt-5.4-mini's were, so the
  // extra step's cost is well within the demo envelope.
  departmentMaxSteps: 3,
  sandboxTimeoutMs: 10000,
  sandboxMemoryMB: 128,
  reactionBatchSize: 10,
  progressiveReactions: true,
  maxTurns: resolveDemoMaxTurns(),
  maxPopulation: 30,
  maxActiveDepartments: 3,
  // A hosted run on the host's keys is a pair: the day limit charges one
  // run, and each leader is a run's worth of model calls.
  maxActors: 2,
};

/** The hosted demo's bounds on what a run's body may add to every prompt. */
const DEMO_MAX_EVENT_TITLE_CHARS = 120;
const DEMO_MAX_EVENT_DESCRIPTION_CHARS = 600;
/** A leader's name, archetype and unit, and a key person's name, role and specialization. */
const DEMO_MAX_LABEL_CHARS = 120;

/** `value` cut to the demo's label length; a value that is not a string passes as it is. */
function demoLabel<T>(value: T): T {
  return (typeof value === 'string' ? value.slice(0, DEMO_MAX_LABEL_CHARS) : value) as T;
}

/** The first custom event of each turn up to `turns`, in turn order. */
function firstEventPerTurn<T extends { turn: number }>(events: readonly T[], turns: number): T[] {
  const seen = new Set<number>();
  return events.filter(event => {
    if (event.turn > turns || seen.has(event.turn)) return false;
    seen.add(event.turn);
    return true;
  });
}

export function inferProviderFromModel(model?: string): LlmProvider | undefined {
  if (!model) return undefined;
  if (model.startsWith('claude-')) return 'anthropic';
  // gpt-* and the o-series (o1, o3, o4-mini); not a local tag that merely
  // starts with an "o" (orca-mini, openhermes).
  if (model.startsWith('gpt-') || /^o\d/.test(model)) return 'openai';
  return undefined;
}

/**
 * True when a model named for a run on `provider` is kept. On OpenAI and
 * Anthropic, whose role models Paracosm has tuned, a model the other of
 * the two plainly owns (a `claude-` model on OpenAI, a `gpt-` model on
 * Anthropic) is a value left over from a switch of provider and is
 * replaced by the provider's own. On any other provider every model named
 * is kept: a local tag such as `gpt-oss:20b` is a model of its own.
 */
export function keepsNamedModel(provider: LlmProvider, model: string): boolean {
  if (!ownEntry(DEFAULT_MODELS, provider)) return true;
  const owner = inferProviderFromModel(model);
  return owner === undefined || owner === provider;
}

/**
 * The role models a run on `provider` takes when it names none: Paracosm's
 * tuned tiers for OpenAI and Anthropic (`DEFAULT_MODELS`, or `DEMO_MODELS`
 * under the economy preset); for any other provider, AgentOS's default
 * text model for every role and its low-cost model for the reactions.
 * Undefined when AgentOS has no default model for the provider.
 */
export function providerDefaultModels(provider: LlmProvider, costPreset: CostPreset = 'quality'): SimulationModelConfig | undefined {
  const tuned = ownEntry(costPreset === 'economy' ? DEMO_MODELS : DEFAULT_MODELS, provider);
  if (tuned) return tuned;
  const { defaultModel, cheapModel } = providerFacts(provider);
  if (!defaultModel) return undefined;
  return {
    departments: defaultModel,
    commander: defaultModel,
    director: defaultModel,
    judge: defaultModel,
    agentReactions: cheapModel ?? defaultModel,
  };
}

/** Every role on `model`, under the roles `models` names: the `model` option of a run. */
export function modelsWithDefault(
  model: string | undefined,
  models: Partial<SimulationModelConfig> | undefined,
): Partial<SimulationModelConfig> | undefined {
  // Only a role named with a model replaces the shared one (or a pin under
  // it): an entry left undefined keeps it.
  const named: Partial<SimulationModelConfig> = Object.fromEntries(
    Object.entries(models ?? {}).filter(([, value]) => typeof value === 'string' && value.length > 0),
  );
  if (!model) return models === undefined ? undefined : named;
  return { commander: model, departments: model, judge: model, director: model, agentReactions: model, ...named };
}

/**
 * Infer the run's provider from the API keys the user actually supplied
 * for the session. Takes precedence over model-name inference because
 * when a user pastes only one key and leaves the model dropdowns at the
 * default OpenAI values, their intent is clearly to run against the
 * provider whose key they provided — the model tier just hasn't been
 * updated in the UI.
 *
 * Returns `'anthropic'` when the user supplied only an Anthropic key,
 * `'openai'` when only an OpenAI key, and `undefined` when both or
 * neither are present (ambiguous — defer to the next signal).
 *
 * Filters out the `...` masking string the settings panel posts when
 * a stored key is unchanged, and blank/whitespace strings.
 *
 * @param apiKey    OpenAI API key from the session payload.
 * @param anthropicKey Anthropic API key from the session payload.
 */
export function inferProviderFromKeys(
  apiKey?: string,
  anthropicKey?: string,
): LlmProvider | undefined {
  const isRealKey = (key: string | undefined): boolean => {
    if (typeof key !== 'string') return false;
    const trimmed = key.trim();
    if (!trimmed) return false;
    // Settings UI posts '...' / '...masked...' when the field wasn't
    // edited, so strip those before considering the key "set".
    if (trimmed.includes('...')) return false;
    return true;
  };
  const hasOpenai = isRealKey(apiKey);
  const hasAnthropic = isRealKey(anthropicKey);
  if (hasAnthropic && !hasOpenai) return 'anthropic';
  if (hasOpenai && !hasAnthropic) return 'openai';
  return undefined;
}

/**
 * The provider and role models a fork's parent ran on, when its file
 * records a provider other than OpenAI and Anthropic (a model on this
 * machine; the turn loop writes `scenarioExtensions.modelRouting`), so the
 * fork runs where its parent ran rather than where the last launch did.
 * The models are the parent's own (`provenance.models`), the five roles
 * that hold one; `addressDigest` is the digest of the address the parent's
 * calls went to (`addressDigest` in src/engine/provider/providers.ts), when
 * its file records one. Undefined for a parent on OpenAI or Anthropic, or one whose
 * file names a provider the installed AgentOS does not register.
 */
export function forkParentRouting(
  forkFrom: SimulationSetupPayload['forkFrom'],
): { provider: LlmProvider; models?: Partial<SimulationModelConfig>; addressDigest?: string } | undefined {
  const parent = forkFrom?.parentArtifact as
    | { scenarioExtensions?: { modelRouting?: { provider?: unknown; addressDigest?: unknown } }; provenance?: { models?: Record<string, unknown> } }
    | undefined;
  const provider = parent?.scenarioExtensions?.modelRouting?.provider;
  const digest = parent?.scenarioExtensions?.modelRouting?.addressDigest;
  if (typeof provider !== 'string' || hasKeyField(provider) || !isTextProvider(provider)) return undefined;
  const recorded = parent?.provenance?.models ?? {};
  const models: Partial<SimulationModelConfig> = {};
  for (const role of ['commander', 'departments', 'judge', 'director', 'agentReactions'] as const) {
    const model = recorded[role];
    if (typeof model === 'string' && model.length > 0) models[role] = model;
  }
  return {
    provider,
    ...(Object.keys(models).length > 0 ? { models } : {}),
    ...(typeof digest === 'string' && digest ? { addressDigest: digest } : {}),
  };
}

/** The provider, role models and address digest a run on a model on this machine records in its first frame. */
export interface LocalModelRouting {
  provider: LlmProvider;
  /** The models of the roles the run's config names. */
  models?: Partial<SimulationModelConfig>;
  /** The digest of the address the run's calls go to (`addressDigest`); never the address. */
  addressDigest?: string;
}

/**
 * What a run on a provider other than OpenAI and Anthropic (a model on this
 * machine) records in its first frame (`active_scenario`), so a saved copy
 * of it is answered where it ran: its provider, the models its config names
 * for the five roles, and the digest of the address its calls go to (the
 * config's own, else the environment's for that provider, else the
 * provider's default port), never the address itself. Undefined for a run
 * on OpenAI or Anthropic, or one that names no provider.
 *
 * @param config The run's config: its provider, models and address.
 * @param env The environment the run reads the provider's address from.
 */
export function localModelRouting(
  config: { provider?: LlmProvider; models?: Partial<SimulationModelConfig>; baseUrl?: string },
  env: NodeJS.ProcessEnv | undefined = process.env,
): LocalModelRouting | undefined {
  const provider = config.provider;
  if (typeof provider !== 'string' || !provider || hasKeyField(provider)) return undefined;
  const models: Partial<SimulationModelConfig> = {};
  for (const role of ['commander', 'departments', 'judge', 'director', 'agentReactions'] as const) {
    const model = config.models?.[role];
    if (typeof model === 'string' && model.length > 0) models[role] = model;
  }
  const digest = addressDigest(provider, baseUrlFor(provider, { baseUrl: config.baseUrl }, env));
  return {
    provider,
    ...(Object.keys(models).length > 0 ? { models } : {}),
    ...(digest ? { addressDigest: digest } : {}),
  };
}

/**
 * Cost-vs-quality preset for `runSimulation` model routing.
 *
 * - `'quality'` (default): `DEFAULT_MODELS` — departments on flagship
 *   (`gpt-5.4` / `claude-sonnet-5-5`) for reliable tool forging, other
 *   roles on mid/cheap tier. Per-run spend ~$1-3 on OpenAI, ~$3-7 on
 *   Anthropic at 6 turns × 5 depts × 100 agents.
 *
 * - `'economy'`: `DEMO_MODELS` — departments on `gpt-4o` (half the
 *   cost of flagship, adequate for forge shape compliance on most
 *   scenarios), everything else on `gpt-5.4-nano` / Haiku. Per-run
 *   spend drops to ~$0.20-0.60 on OpenAI. Use for quick iteration;
 *   forge approval rate drops ~10-20pp vs quality.
 *
 * Explicit `models` overrides always win over the preset.
 */
export type CostPreset = 'quality' | 'economy';

export function resolveSimulationModels(
  provider: LlmProvider,
  models?: Partial<SimulationModelConfig>,
  costPreset: CostPreset = 'quality',
): Required<SimulationModelConfig> {
  const defaults = providerDefaultModels(provider, costPreset);
  const named = (requested: string | undefined): string | undefined =>
    requested && keepsNamedModel(provider, requested) ? requested : undefined;
  // A provider AgentOS has no default model for runs every role it is not
  // given on a model it is given.
  const anyNamed = named(models?.departments) ?? named(models?.commander) ?? named(models?.director)
    ?? named(models?.judge) ?? named(models?.agentReactions);
  const pick = (requested: string | undefined, fallback: string | undefined, role: string): string => {
    const model = named(requested) ?? fallback ?? anyNamed;
    if (!model) {
      throw new Error(
        `Name a model for provider '${provider}': AgentOS has no default text model for it. `
        + `Pass { model } (every role) or { models: { ${role}: ... } } on the run options.`,
      );
    }
    return model;
  };

  return {
    commander: pick(models?.commander, defaults?.commander, 'commander'),
    departments: pick(models?.departments, defaults?.departments, 'departments'),
    judge: pick(models?.judge, defaults?.judge, 'judge'),
    director: pick(models?.director ?? models?.commander, defaults?.director, 'director'),
    // agentReactions runs once per alive agent per turn (~100 calls), so it
    // intentionally defaults to a cheaper model. Was being dropped here,
    // forcing the orchestrator to fall back to a hardcoded gpt-4o-mini even
    // when the run is on Anthropic.
    agentReactions: pick(models?.agentReactions, defaults?.agentReactions ?? defaults?.departments, 'agentReactions'),
  };
}

type SimulationRoutingOptions = ProviderCredentialOptions & ProviderRoutingOptions & {
  provider?: LlmProvider;
  /** Every role on this model, under the roles `models` names. */
  model?: string;
  models?: Partial<SimulationModelConfig>;
  costPreset?: CostPreset;
};

/**
 * Resolve the provider and the five role assignments before a simulation
 * starts, with the key, address and fallback chain every model call of the
 * run carries (`call`).
 */
export function resolveSimulationRouting(
  options: SimulationRoutingOptions,
  env?: NodeJS.ProcessEnv,
  silent = false,
): { provider: LlmProvider; apiKey: string | undefined; models: Required<SimulationModelConfig>; call: ProviderCall } {
  const requested = resolveProviderFromCredentials(options.provider, options, 'openai');
  assertTextProvider(requested);
  const { provider, fellBack } = resolveProviderWithFallback(requested, {
    apiKey: apiKeyFor(requested, options),
    stayOnProvider: options.stayOnProvider,
    env,
    silent,
  });
  // The address the caller named is the requested provider's: a run that
  // moved to another provider sends nothing to it.
  const call = providerCallOptions(
    provider,
    fellBack ? { ...options, baseUrl: undefined } : options,
    env ?? (typeof process !== 'undefined' ? process.env : undefined),
  );
  return {
    provider,
    apiKey: call.apiKey,
    models: resolveSimulationModels(provider, modelsWithDefault(options.model, options.models), options.costPreset),
    call,
  };
}

function normalizeCustomEvents(
  input: SimulationSetupPayload['customEvents'],
): Array<{ turn: number; title: string; description: string }> {
  return (input ?? [])
    .filter((event): event is NonNullable<SimulationSetupPayload['customEvents']>[number] =>
      !!event && Number.isFinite(event.turn) && event.turn > 0 && !!event.title?.trim())
    .map(event => ({
      turn: Math.trunc(event.turn),
      title: event.title.trim(),
      description: event.description?.trim() ?? '',
    }))
    .sort((a, b) => a.turn - b.turn);
}

/**
 * The departments the run keeps active, in the scenario's own order.
 * With none requested, or none the scenario declares, all of the
 * scenario's departments; otherwise the requested ones it declares, plus
 * medical and engineering
 * whenever the scenario declares them (the Mars Genesis rule, kept for
 * the scenarios that have those departments). The orchestrator runs an
 * event's departments only when they are active, so a list from another
 * scenario would match none of them.
 */
function normalizeActiveDepartments(
  input: SimulationSetupPayload['activeDepartments'],
  scenario: ScenarioPackage,
): Department[] {
  const declared: Department[] = scenario.departments.map(d => d.id);
  if (!Array.isArray(input) || input.length === 0) {
    return declared;
  }

  const active = new Set<Department>();
  for (const dept of input) {
    if (declared.includes(dept)) active.add(dept);
  }
  // A list from another scenario names none of this one's departments.
  if (active.size === 0) return declared;
  for (const dept of ['medical', 'engineering']) {
    if (declared.includes(dept)) active.add(dept);
  }

  return declared.filter(dept => active.has(dept));
}

/**
 * The economics profile a host-paid run on the hosted demo plays: the
 * economy profile on the demo's models for `provider`, with the commander
 * moved up (DEMO_COMMANDER_MODELS). `applyDemoCaps` gives it to every
 * host-paid /setup run, and a host-paid Digital Twin or /simulate run takes
 * its models.
 */
export function demoEconomics(provider: LlmProvider = DEMO_PROVIDER): ResolvedEconomicsProfile {
  const demoModels = DEMO_MODELS[provider] ?? providerDefaultModels(provider, 'economy');
  if (!demoModels) throw new Error(`Name a model for provider '${provider}': AgentOS has no default text model for it.`);
  // Pure economy tier for the hosted demo: let the 'economy' profile's
  // own model matrix win, rather than layering DEMO_MODELS on top as
  // overrides. DEMO_MODELS was pinning `gpt-4o` on departments to avoid
  // gpt-4o-mini's verbatim-copying failure mode, but that was blended
  // ~$2/M tokens on full runs — a 6-turn public demo was costing
  // ~$2-3. The economy profile uses `gpt-5.4-mini` for departments
  // (validated for structured-schema work) and `gpt-5.4-nano` for the
  // shorter selection / reaction calls. A 6-turn hosted Atlas Lab pair
  // cost 0.7397 USD on 1 November 2026 (0.2898 and 0.4499 for its two
  // leaders). Users who provide their own keys
  // keep their selected profile — this path only fires when the
  // server is running on host-provided keys in hosted-demo mode.
  const economy = resolveEconomicsProfile({
    profileId: 'economy',
    provider,
    baseModels: demoModels,
  });
  // The commander alone moves up (DEMO_COMMANDER_MODELS). A commander
  // override also moves the director unless the director is named, so the
  // economy profile's director is named with it.
  const demoCommander = DEMO_COMMANDER_MODELS[provider];
  return demoCommander
    ? resolveEconomicsProfile({
        profileId: 'economy',
        provider,
        baseModels: demoModels,
        overrides: { commander: demoCommander, director: economy.models.director },
      })
    : economy;
}

/** Count source orders that need filling among the leaders admitted to a run. */
export function countMissingOrders(actors: readonly ActorInput[], budget?: number): number {
  return actors.filter(({ instructions }) => {
    if (typeof instructions !== 'string') return true;
    return !(budget === undefined ? instructions : clipOrderText(instructions, budget)).trim();
  }).length;
}

/**
 * Apply demo-mode caps to an already-normalized sim config.
 *
 * Called server-side when a request arrives without a user-supplied API
 * key, so the run bills against the host's provider key. Replaces models
 * with DEMO_MODELS, clamps turn/population/department counts, keeps the
 * first two leaders with their instructions and labels trimmed, trims key
 * personnel to the population (their labels trimmed) and custom events to
 * the first one of each turn within the run's turns, turns live search off,
 * and tightens tool-loop step caps. Seed, scenario content, and
 * scenario-level starting state pass through unchanged so the run still
 * feels like a real sim rather than a canned preview.
 *
 * The run always runs on OpenAI (DEMO_PROVIDER) with the demo's OpenAI
 * models, whatever provider the client posted: the host's Anthropic key,
 * when the host holds one, is never billed by a host-paid run.
 *
 * The client cannot bypass by posting its own `provider`, `models` or
 * `turns` values. Whatever the normalizer produced is overwritten here.
 */
export function applyDemoCaps(input: NormalizedSimulationConfig): NormalizedSimulationConfig {
  const config: NormalizedSimulationConfig = { ...input, provider: DEMO_PROVIDER };
  const activeClamped = config.activeDepartments.slice(0, DEMO_EXECUTION.maxActiveDepartments);
  const economics = demoEconomics(config.provider);
  const turns = Math.min(config.turns, DEMO_EXECUTION.maxTurns);
  const initialPopulation = Math.min(config.initialPopulation, DEMO_EXECUTION.maxPopulation);
  return {
    ...config,
    // The first leaders, each with instructions of at most 400 characters
    // and a name, archetype and unit of at most 120; key personnel within
    // the population, each name, role and specialization at most 120; one
    // custom event a turn at most, each with a short title and description;
    // no live search.
    actors: config.actors.slice(0, DEMO_EXECUTION.maxActors).map(actor => fillInstructions({
      ...actor,
      name: demoLabel(actor.name),
      archetype: demoLabel(actor.archetype),
      unit: demoLabel(actor.unit),
      instructions: clipOrderText(actor.instructions),
    })),
    keyPersonnel: config.keyPersonnel.slice(0, initialPopulation).map(person => ({
      ...person,
      name: demoLabel(person.name),
      role: demoLabel(person.role),
      specialization: demoLabel(person.specialization),
    })),
    customEvents: firstEventPerTurn(config.customEvents, turns).map(event => ({
      turn: event.turn,
      title: event.title.slice(0, DEMO_MAX_EVENT_TITLE_CHARS),
      description: event.description.slice(0, DEMO_MAX_EVENT_DESCRIPTION_CHARS),
    })),
    liveSearch: false,
    turns,
    initialPopulation,
    activeDepartments: activeClamped,
    execution: {
      commanderMaxSteps: DEMO_EXECUTION.commanderMaxSteps,
      departmentMaxSteps: DEMO_EXECUTION.departmentMaxSteps,
      sandboxTimeoutMs: DEMO_EXECUTION.sandboxTimeoutMs,
      sandboxMemoryMB: DEMO_EXECUTION.sandboxMemoryMB,
      reactionBatchSize: DEMO_EXECUTION.reactionBatchSize,
      progressiveReactions: DEMO_EXECUTION.progressiveReactions,
    },
    economics,
    models: economics.models,
  };
}

/**
 * The key personnel a scenario declares for itself: the `personnel` list
 * of its `default` preset, or of its first preset. Mars Genesis and Lunar
 * Outpost declare five each. A scenario that declares none (Atlas Lab)
 * gets an empty list, and the kernel builds the whole roster from the
 * population, with nobody featured until the commander promotes someone.
 */
export function scenarioKeyPersonnel(scenario: ScenarioPackage): KeyPersonnel[] {
  const presets = scenario.presets ?? [];
  const preset = presets.find(p => p.id === 'default') ?? presets[0];
  return (preset?.personnel ?? []).map(p => ({
    name: p.name,
    department: p.department,
    role: p.role,
    specialization: p.specialization,
    age: p.age,
    featured: p.featured,
  }));
}

/**
 * The starting resources the payload supplied, in the kernel's field
 * names, and nothing else: an omitted value stays undefined so the
 * kernel's base value or the scenario's declaration stands. Morale
 * arrives as a percentage and is stored as a fraction.
 */
function suppliedStartingResources(
  input: SimulationSetupPayload['startingResources'],
): Partial<StartingResources> {
  const out: Partial<StartingResources> = {};
  if (!input) return out;
  if (input.food != null) out.foodMonthsReserve = input.food;
  if (input.water != null) out.waterLitersPerDay = input.water;
  if (input.power != null) out.powerKw = input.power;
  if (input.morale != null) out.morale = input.morale / 100;
  if (input.pressurizedVolumeM3 != null) out.pressurizedVolumeM3 = input.pressurizedVolumeM3;
  if (input.lifeSupportCapacity != null) out.lifeSupportCapacity = input.lifeSupportCapacity;
  if (input.infrastructureModules != null) out.infrastructureModules = input.infrastructureModules;
  if (input.scienceOutput != null) out.scienceOutput = input.scienceOutput;
  return out;
}

/** The starting politics the payload supplied, and nothing else; see suppliedStartingResources. */
function suppliedStartingPolitics(
  input: SimulationSetupPayload['startingPolitics'],
): Partial<StartingPolitics> {
  const out: Partial<StartingPolitics> = {};
  if (input?.earthDependencyPct != null) out.earthDependencyPct = input.earthDependencyPct;
  return out;
}

/**
 * The timeline of the run a fork resumes, read from its per-turn kernel
 * snapshots: the start time they carry and the step that puts every
 * snapshot at the time it ran at. The scenario's own schedule comes first
 * and is left to the caller's fallback, since a short segment can fit a
 * fixed step and the accelerating schedule alike. Then a fixed step, then
 * 0, which selects the accelerating schedule. A fork's schedule has to
 * continue from the snapshot's time, and a parent can have started
 * anywhere: a saved run, a start time chosen in Settings. The parent is
 * not validated yet when this runs (the fork validator does that next),
 * so a field that is not a number, a turn that is not whole and a turn
 * above MAX_FORK_SNAPSHOT_TURN are left out.
 */
/**
 * The highest snapshot turn forkParentTimeline reads, well above any real
 * run's length. The step check builds one schedule entry per turn up to
 * the last snapshot's turn, before the fork validator has seen the body.
 */
const MAX_FORK_SNAPSHOT_TURN = 10_000;

function forkParentTimeline(
  forkFrom: SimulationSetupPayload['forkFrom'],
  scenarioTimePerTurn: number | undefined,
): { startTime?: number; timePerTurn?: number } {
  const snapshots = (forkFrom?.parentArtifact?.scenarioExtensions as { kernelSnapshotsPerTurn?: unknown } | undefined)
    ?.kernelSnapshotsPerTurn;
  if (!Array.isArray(snapshots)) return {};
  const ticks = (snapshots as Array<{ turn?: unknown; time?: unknown; startTime?: unknown }>)
    .filter((s): s is { turn: number; time: number; startTime?: unknown } =>
      typeof s?.turn === 'number' && Number.isInteger(s.turn) && s.turn >= 1 && s.turn <= MAX_FORK_SNAPSHOT_TURN
      && typeof s?.time === 'number')
    .sort((a, b) => a.turn - b.turn);
  const [first, second] = ticks;
  if (!first || typeof first.startTime !== 'number') return {};
  const startTime = first.startTime;
  const fits = (timePerTurn: number) => {
    const schedule = buildTimeSchedule(startTime, ticks[ticks.length - 1].turn, timePerTurn);
    return ticks.every(tick => Math.abs(schedule[tick.turn - 1] - tick.time) < 1e-6);
  };
  // The orchestrator's own default when a scenario declares no step.
  if (fits(scenarioTimePerTurn ?? 1)) return { startTime };
  const step = second
    ? (second.time - first.time) / (second.turn - first.turn)
    : first.turn > 1 ? (first.time - startTime) / (first.turn - 1) : undefined;
  if (step !== undefined && Number.isFinite(step) && step > 0 && fits(step)) return { startTime, timePerTurn: step };
  return { startTime, timePerTurn: 0 };
}

/**
 * An actor whose HEXACO profile leaves a trait out, or holds one that is
 * not a finite number (a JSON body carries an empty one as null), with that
 * trait set to the HEXACO model's neutral value (`hexacoModel.defaults`,
 * 0.5 where it declares none), and one log line naming the traits filled.
 * A `/setup` profile with openness alone reached the decision rule with
 * five traits undefined, and the rule threw on every decision of the run.
 * An actor without a HEXACO profile is returned as it came.
 */
function withNeutralTraits(input: ActorInput): ActorInput {
  let actor = input;
  if (input.aiAuthorship !== undefined) {
    const { aiAuthorship, ...base } = input;
    actor = base;
    const fields: readonly string[] = AI_AUTHORED_LEADER_FIELDS;
    if (typeof aiAuthorship?.model === 'string' && AI_AUTHORSHIP_MODEL_PATTERN.test(aiAuthorship.model)
        && Array.isArray(aiAuthorship.fields)) {
      const authored = aiAuthorship.fields.filter(field => fields.includes(field));
      if (authored.length) actor = { ...base, aiAuthorship: { model: aiAuthorship.model, fields: [...new Set(authored)] } };
    }
  }
  const given = actor.hexaco as Partial<Record<keyof HexacoProfile, unknown>> | undefined;
  if (!given || typeof given !== 'object') return actor;
  const filled: string[] = [];
  const hexaco = { ...given } as Record<string, unknown>;
  for (const { id } of hexacoModel.axes) {
    const value = hexaco[id];
    if (typeof value === 'number' && Number.isFinite(value)) continue;
    hexaco[id] = hexacoModel.defaults[id] ?? 0.5;
    filled.push(id);
  }
  if (!filled.length) return actor;
  console.warn(`[setup] ${actor.name ?? '<unnamed>'}: HEXACO traits missing or not a number, set to the neutral value: ${filled.map(id => `${id} ${hexaco[id]}`).join(', ')}`);
  return { ...actor, hexaco: hexaco as unknown as HexacoProfile };
}

/** The fewest actors in a fresh simulation. */
export const MIN_SIMULATION_ACTORS = 2;

/** The most actors in a simulation. */
export const MAX_SIMULATION_ACTORS = 300;

/**
 * The most turns one run takes, whoever pays for it. A turn the provider
 * refuses still runs the turn loop, so the bound holds with or without a
 * caller key. The dashboard's Turns field stops at 20; a fork adds the
 * scenario's turns to its fork turn.
 */
export const MAX_SIMULATION_TURNS = 100;

/**
 * The largest starting population one run takes, whoever pays for it. The
 * name lists give 2500 distinct names; the largest scenario default is 480.
 * It bounds the roster the run starts with: the population the body names,
 * or the scenario's default, and every key person, from the body or the
 * scenario's preset.
 */
export const MAX_SIMULATION_POPULATION = 2000;

/** Throws unless `value` is a whole number from 1 to `max`. */
function assertRunBound(value: number, max: number, what: string): void {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`Simulation ${what} must be a whole number from 1 to ${max}, got ${JSON.stringify(value)}`);
  }
}

/**
 * Turn a `/setup` payload into the config the runners take.
 *
 * Every setup value the payload omits comes from the scenario the run
 * is for: `turns`, `seed`, `startTime`, `timePerTurn` and `population`
 * from `scenario.setup`, and `keyPersonnel` from the scenario's own
 * preset (see `scenarioKeyPersonnel`). Starting resources and politics
 * carry only what the payload supplied, so the kernel's base values and
 * the scenario's declarations stand for the rest. The server passes the
 * active scenario; with none given, the defaults are Mars Genesis's own,
 * read from `scenarios/mars.json`, which is what the CLI runs.
 *
 * A fork continues its parent: an omitted start time and time per turn
 * come from the parent's snapshots, and omitted turns run the scenario's
 * own count past the fork turn, since `turns` is the absolute final turn.
 * A compiled or uploaded scenario can carry a partial setup, so the last
 * fallback for each value is the engine's default. An omitted population
 * is at least one person per department.
 *
 * Before this took a scenario, an omitted field was filled with a Mars
 * value (start time 2035, population 100, the five Mars colonists), so
 * a Quickstart run of Atlas Lab, whose body carries only the leaders,
 * turns and seed, started at "Month 2035" with Mars's people.
 */
export function normalizeSimulationConfig(
  input: SimulationSetupPayload,
  scenario: ScenarioPackage = marsScenario,
): NormalizedSimulationConfig {
  // Fork setup takes exactly one actor (the override for the forked
  // branch). Regular pair setup takes exactly two and dispatches to
  // runPairSimulations with verdict comparison. Swarm setups (3+
  // actors) dispatch to runBatchSimulations and skip the verdict
  // because verdicts compare exactly two leaders and would be
  // ambiguous across N >= 3. The upper bound is a defense-in-depth
  // sanity check matching the Quickstart UI's clamp and the
  // economics-profile design target; batches of
  // `economics.batch.maxConcurrency` (default 8) keep provider
  // rate-limit pressure bounded at any swarm size.
  if (input.forkFrom) {
    if (!Array.isArray(input.actors) || input.actors.length !== 1) {
      throw new Error('Fork setup requires exactly one actor');
    }
  } else if (!Array.isArray(input.actors) || input.actors.length < MIN_SIMULATION_ACTORS) {
    throw new Error(`Simulation requires at least ${MIN_SIMULATION_ACTORS} actors`);
  } else if (input.actors.length > MAX_SIMULATION_ACTORS) {
    throw new Error(`Simulation accepts at most ${MAX_SIMULATION_ACTORS} actors per run, got ${input.actors.length}`);
  }

  // Priority for provider resolution:
  //   1. User-supplied keys — if exactly one is set, that's the provider
  //      the user wants to bill against. Beats `input.provider` because
  //      the UI sends the Provider dropdown state even when the user
  //      only changed the key fields, so `provider: 'openai'` may just
  //      be the default useState value rather than a deliberate choice.
  //   2. Explicit input.provider (deliberate when both keys are set so
  //      keys don't disambiguate).
  //   3. Model-name hints (legacy signal; accurate when the UI wires
  //      models and keys together).
  //   4. Fall back to 'openai' to match the hosted demo's default
  //      server-key path.
  //
  // Prior order inferred provider purely from explicit-or-model-name
  // signals, so a user who pasted only an Anthropic key left the
  // default gpt-5.4 model tiers in place and silently ran against the
  // server's env OPENAI_API_KEY while their Anthropic key sat unused
  // in ANTHROPIC_API_KEY.
  // A provider other than OpenAI and Anthropic is a deliberate choice (the
  // dropdown's default is OpenAI), so it is kept whatever keys came with it.
  const inferredProvider: LlmProvider =
    (input.provider && !hasKeyField(input.provider) ? input.provider : undefined) ??
    inferProviderFromKeys(input.apiKey, input.anthropicKey) ??
    input.provider ??
    inferProviderFromModel(input.models?.commander) ??
    inferProviderFromModel(input.models?.departments) ??
    inferProviderFromModel(input.models?.judge) ??
    'openai';
  assertTextProvider(inferredProvider);
  const { setup } = scenario;
  const forkTimeline = forkParentTimeline(input.forkFrom, setup.defaultTimePerTurn);
  const startTime = input.startTime ?? forkTimeline.startTime ?? setup.defaultStartTime ?? 0;
  const scenarioTurns = setup.defaultTurns ?? 12;
  const economics = resolveEconomicsProfile({
    profileId: input.economics?.profileId,
    provider: inferredProvider,
    baseModels: providerDefaultModels(inferredProvider) ?? resolveSimulationModels(inferredProvider, input.models),
    overrides: input.models,
    batchConcurrency: input.economics?.batchConcurrency,
  });

  const turns = input.turns ?? (input.forkFrom ? input.forkFrom.atTurn + scenarioTurns : scenarioTurns);
  assertRunBound(turns, MAX_SIMULATION_TURNS, 'turns');
  if (input.population !== undefined && input.population !== null) {
    assertRunBound(input.population, MAX_SIMULATION_POPULATION, 'population');
  }
  // Each person heads at most one department, so a roster smaller than
  // the department list leaves the rest without a report. A population
  // the body names stays the person's own choice.
  const initialPopulation = input.population ?? Math.max(setup.defaultPopulation ?? 100, scenario.departments.length);
  const keyPersonnel = input.keyPersonnel?.length ? input.keyPersonnel : scenarioKeyPersonnel(scenario);
  // The roster holds every key person and at least the population, so the
  // bound holds for it whichever value sets it: a scenario's default
  // population, department list and preset personnel come from its JSON (a
  // stored or compiled scenario included), and key personnel from the body.
  const rosterSize = Math.max(initialPopulation, keyPersonnel.length);
  if (!(rosterSize <= MAX_SIMULATION_POPULATION)) {
    throw new Error(
      `Simulation population must be at most ${MAX_SIMULATION_POPULATION} people, got ${String(rosterSize)} `
      + `(population ${String(initialPopulation)}, ${keyPersonnel.length} key personnel)`,
    );
  }

  const baseUrl = typeof input.baseUrl === 'string' && input.baseUrl.trim() ? input.baseUrl.trim() : undefined;
  return {
    actors: input.actors.map(actor => fillInstructions(withNeutralTraits(actor))),
    provider: inferredProvider,
    ...(baseUrl ? { baseUrl } : {}),
    turns,
    seed: input.seed ?? setup.defaultSeed ?? 42,
    startTime,
    timePerTurn: input.timePerTurn ?? forkTimeline.timePerTurn ?? setup.defaultTimePerTurn,
    initialPopulation,
    liveSearch: economics.search.mode === 'off' ? false : (input.liveSearch ?? false),
    activeDepartments: normalizeActiveDepartments(input.activeDepartments, scenario),
    customEvents: normalizeCustomEvents(input.customEvents),
    keyPersonnel,
    startingResources: suppliedStartingResources(input.startingResources),
    startingPolitics: suppliedStartingPolitics(input.startingPolitics),
    execution: {
      commanderMaxSteps: input.execution?.commanderMaxSteps ?? DEFAULT_EXECUTION.commanderMaxSteps,
      departmentMaxSteps: input.execution?.departmentMaxSteps ?? DEFAULT_EXECUTION.departmentMaxSteps,
      sandboxTimeoutMs: boundedSandboxTimeoutMs(input.execution?.sandboxTimeoutMs),
      sandboxMemoryMB: input.execution?.sandboxMemoryMB ?? DEFAULT_EXECUTION.sandboxMemoryMB,
      reactionBatchSize: input.execution?.reactionBatchSize ?? DEFAULT_EXECUTION.reactionBatchSize,
      progressiveReactions: input.execution?.progressiveReactions ?? DEFAULT_EXECUTION.progressiveReactions,
    },
    models: economics.models,
    economics,
    apiKey: input.apiKey,
    anthropicKey: input.anthropicKey,
    serperKey: input.serperKey,
    firecrawlKey: input.firecrawlKey,
    tavilyKey: input.tavilyKey,
    cohereKey: input.cohereKey,
    forkFrom: input.forkFrom,
    captureSnapshots: input.captureSnapshots === true,
    quickstart: input.quickstart,
  };
}
