import type { CostPreset } from '../../cli/sim-config.js';
import { artifactOnStream, withoutOutputPath } from '../services/run-record.js';
import { NO_FIRST_RUN, baselineMismatch, baselineThere, worldMismatch, type BaselineMismatch, type BaselineThere, type TwinFirstRun, type TwinRunRouting } from '../services/twin-baseline.js';
/**
 * Quickstart HTTP routes (Tier 5 onboarding). Three endpoints:
 *
 * - `POST /api/quickstart/fetch-seed`: URL -> extracted main text + title.
 * - `POST /api/quickstart/compile-from-seed`: seedText -> compiled ScenarioPackage.
 * - `POST /api/quickstart/generate-actors`: scenarioId -> ActorConfig[].
 *
 * Each is stateless except for the compiled-scenario install: a
 * successful `compile-from-seed` adds the result to the catalog and makes it
 * the requesting visitor's pick, so their `/setup` POST runs it, and
 * `simulate-intervention`, whose run is its caller's own (it replaces their
 * current run and leaves every other visitor's alone). Routes are
 * extracted from `server-app.ts` for unit-test isolation.
 *
 * @module paracosm/cli/quickstart-routes
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_ORDER_CHARS } from '../../engine/presets/fill-instructions.js';
import type { ActorInput } from '../../engine/types.js';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AiAuthorshipInputSchema } from '../../engine/ai-authorship.js';
import { compileFromSeed } from '../../engine/compiler/compile-from-seed.js';
import { defaultCompileModel } from '../../engine/compiler/index.js';
import { declaredPopulation } from '../../engine/core/kernel.js';

import { TWIN_RUN_TURNS } from '../digital-twin-example.js';
import { generateQuickstartActors, QuickstartActorShortfallError } from '../../runtime/world-model/index.js';
import { WorldModel } from '../../runtime/world-model/index.js';
import type { ScenarioPackage, ActorConfig, LlmProvider, SimulationModelConfig } from '../../engine/types.js';
import {
  apiKeyForProvider,
  hasKeyField,
  normalizeCredential,
  resolveProviderFromCredentials,
  type ProviderCredentialOptions,
} from '../../engine/provider/credentials.js';
import { baseUrlFor, isTextProvider, providerFacts, searchesByDefault } from '../../engine/provider/providers.js';
import { resolveProviderWithFallback } from '../../engine/provider/resolver.js';
import { checkLocalModels, LocalModelUnavailableError } from '../../engine/provider/local-check.js';
import type { SubjectConfig, InterventionConfig, RunArtifact } from '../../engine/schema/index.js';
import type { InterveneOptions } from '../../api/types.js';
import { groundScenario, type GroundingOptions, type GroundingResult } from '../services/deep-research.js';
import type { CompileMilestone, CompileStepStatus, SeedSearchProgress } from '../../engine/compiler/types.js';
import { runToolCount, type BroadcastFn } from '../../cli/pair-runner.js';
import { RUN_TOKEN, RunCapacityError, RUN_CAPACITY_RETRY_AFTER_SECONDS } from '../live-runs.js';
import { UrlRefusedError } from '../../engine/compiler/public-url-fetch.js';
import { classifyProviderError } from '../../runtime/util/provider-errors.js';

/** The most people a digital twin run holds, on any server and any key: the 100 a twin always ran. */
export const TWIN_MAX_POPULATION = 100;

/** The seed a digital twin run takes when its request names none. */
export const TWIN_RUN_SEED = 11;

/** A run the server opened for a digital-twin request. */
export interface OpenedRun {
  /** The run's key, which its active_scenario event carries. */
  runKey: string;
  /** The visitor the run belongs to. */
  visitorId: string;
  /** The Set-Cookie that makes a caller who sent no cookie the visitor the run belongs to; absent for any other caller. */
  setCookie?: string;
  /** Writes one of the run's events; once the run is replaced or cleared, its events go nowhere. */
  broadcast: BroadcastFn;
  /** Fires when the run is stopped, replaced or left by every viewer. */
  signal?: AbortSignal;
  /** Releases the run's capacity slot; called once the engine has returned or thrown. */
  finish: () => void;
}

/** A digital-twin request that has not opened its run yet. */
export interface WaitingTwin {
  left: AbortSignal;
  done: () => void;
}

/** The most JSON a Digital Twin subject's free-form profile may hold. */
const MAX_SUBJECT_PROFILE_CHARS = 8000;

/**
 * A provider key a Quickstart request may carry: the visitor's own, from
 * Settings. A request with one runs its model calls on that key.
 */
const ProviderKeyField = z.string().max(1024).optional();

/** The answer a route writes when a limit refuses the request. */
export interface QuickstartRefusal {
  status: number;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function writeRefusal(res: ServerResponse, refusal: QuickstartRefusal): void {
  res.writeHead(refusal.status, { 'Content-Type': 'application/json', ...refusal.headers });
  res.end(JSON.stringify(refusal.body));
}

/**
 * A model on this machine a Quickstart request may name: the provider other
 * than OpenAI and Anthropic, the model and the address the visitor chose in
 * Settings, so a brief's compile, the leaders written for a run and a Digital
 * Twin run go there. Only a dashboard on this computer takes them
 * (`QuickstartDeps.localModelRoutes`); elsewhere the provider and model are
 * read as naming none, and an address is refused.
 */
const ModelRouteFields = {
  provider: z.string().max(64).optional(),
  model: z.string().max(200).optional(),
  baseUrl: z.string().max(2048).optional(),
};

/** The words a request that names a model address gets from a server that takes none. */
export const QUICKSTART_ADDRESS_REFUSAL = 'This server takes no model address (baseUrl) from a request. '
  + 'Set OLLAMA_BASE_URL in its environment, or run the dashboard on the computer that runs the model.';

const FetchSeedSchema = z.object({
  url: z.string().url().max(2048),
});

const CompileFromSeedSchema = z.object({
  seedText: z.string().min(200).max(50_000),
  domainHint: z.string().max(80).optional(),
  readBeforeLoad: z.literal(true).optional(),
  ground: z.boolean().optional(),
  sourceUrl: z.string().url().max(2048).optional(),
  // Validate the count before the client requests actors and starts a run.
  // The compiler itself does not use the count.
  // Cap raised from 50 once the batch runner gained real concurrency
  // limiting (economics.batch.maxConcurrency) so 300 actors no longer
  // fan out to 300 simultaneous LLM streams.
  actorCount: z.number().int().min(2).max(300).optional(),
  apiKey: ProviderKeyField,
  anthropicKey: ProviderKeyField,
  ...ModelRouteFields,
});

/**
 * The longest scenario id the Quickstart routes the page calls after a
 * compile take (generate-actors, ground-scenario): 64 characters, the
 * longest id a compile from a seed gives its draft. The server keeps the id
 * it installs a Quickstart compile under within it.
 */
export const QUICKSTART_SCENARIO_ID_MAX = 64;

const GenerateActorsSchema = z.object({
  scenarioId: z.string().min(3).max(QUICKSTART_SCENARIO_ID_MAX),
  // Max 300 actors per bundle. A hosted demo actor cost 0.29 to 1.05 USD
  // in the pairs measured on 30 October and 1 November 2026; the
  // SeedInput cost preview surfaces the running total so users opt in
  // consciously. The runtime feeds them through the batch runner with
  // an economics-profile concurrency cap (default 8 in batch mode) so
  // 300 actors land as ~38 batches of 8, not 300 simultaneous calls.
  count: z.number().int().min(2).max(300).default(3),
  apiKey: ProviderKeyField,
  anthropicKey: ProviderKeyField,
  ...ModelRouteFields,
});

const GroundScenarioSchema = z.object({
  scenarioId: z.string().min(3).max(QUICKSTART_SCENARIO_ID_MAX),
});

const SubjectSignalSchema = z.object({
  label: z.string().min(1).max(80),
  value: z.union([z.number(), z.string()]),
  unit: z.string().max(40).optional(),
  recordedAt: z.string().max(64).optional(),
});

const SubjectMarkerSchema = z.object({
  id: z.string().min(1).max(64),
  category: z.string().max(40).optional(),
  value: z.union([z.string(), z.number(), z.boolean()]),
});

const SubjectSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  profile: z.record(z.string(), z.unknown())
    .refine(profile => JSON.stringify(profile).length <= MAX_SUBJECT_PROFILE_CHARS, {
      message: `profile is over ${MAX_SUBJECT_PROFILE_CHARS} characters of JSON`,
    })
    .optional(),
  signals: z.array(SubjectSignalSchema).max(40).optional(),
  markers: z.array(SubjectMarkerSchema).max(40).optional(),
});

const InterventionSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(120),
  description: z.string().min(1).max(600),
  duration: z.object({
    value: z.number(),
    unit: z.string().min(1).max(40),
  }).optional(),
  adherenceProfile: z.object({
    expected: z.number().min(0).max(1),
    risks: z.array(z.string()).optional(),
  }).optional(),
});

const LeaderSchema = z.object({
  name: z.string().min(1).max(80),
  archetype: z.string().min(1).max(60),
  unit: z.string().min(1).max(80).optional(),
  hexaco: z.object({
    openness: z.number().min(0).max(1),
    conscientiousness: z.number().min(0).max(1),
    extraversion: z.number().min(0).max(1),
    agreeableness: z.number().min(0).max(1),
    emotionality: z.number().min(0).max(1),
    honestyHumility: z.number().min(0).max(1),
  }),
  instructions: z.string().max(MAX_ORDER_CHARS).optional(),
  description: z.string().optional(),
  aiAuthorship: AiAuthorshipInputSchema.optional(),
});

const SimulateInterventionSchema = z.object({
  subject: SubjectSchema,
  /** Absent for a run with no change: the subject as they are, and everything else as it is for a change. */
  intervention: InterventionSchema.optional(),
  /**
   * The saved run this one is a baseline for, by its session's id: the same
   * subject, world, decider, turns, seed, payer and models, with no change.
   */
  baselineOf: z.string().regex(/^[\w-]{1,100}$/).optional(),
  leader: LeaderSchema.optional(),
  scenarioId: z.string().min(3).max(80).optional(),
  /**
   * The key the run opens with. The page that starts the run names it, so
   * it can tell its own run on the shared stream; the answer only comes
   * when the run is over. Absent: the server makes one.
   */
  runKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  /**
   * The run's token, which the page makes as it does the key, for the same
   * reason: with both it follows its run from the opening, whichever visitor
   * cookie the request carries. The answer does not repeat it.
   */
  runToken: z.string().regex(RUN_TOKEN).optional(),
  options: z.object({
    maxTurns: z.number().int().min(1).max(6).optional(),
    seed: z.number().int().optional(),
    costPreset: z.enum(['quality', 'economy']).optional(),
  }).optional(),
  apiKey: ProviderKeyField,
  anthropicKey: ProviderKeyField,
  ...ModelRouteFields,
}).refine(request => request.baselineOf === undefined || request.intervention === undefined, {
  path: ['baselineOf'],
  message: 'a baseline is a run with no change: leave out intervention, or baselineOf',
});

/**
 * The leader a digital twin run takes when its request names none: the
 * Digital twin tab's run, and both arms of the worked example's recording
 * (scripts/record-twin-recording.ts).
 */
export const DEFAULT_DIGITAL_TWIN_LEADER: ActorConfig = {
  name: 'Cautious Methodical Evaluator',
  archetype: 'The Methodical Evaluator',
  unit: 'Lab leadership',
  hexaco: {
    openness: 0.55,
    conscientiousness: 0.92,
    extraversion: 0.4,
    agreeableness: 0.65,
    emotionality: 0.55,
    honestyHumility: 0.88,
  },
  instructions: 'You are Cautious Methodical Evaluator, "The Methodical Evaluator." Compare the proposed change with the starting conditions. Record uncertainty before drawing a conclusion. Your HEXACO profile drives your leadership style.',
};

/** The model a Quickstart draft, its hook compile's caller and its actors run on, by provider. */
export const QUICKSTART_MODELS: Readonly<Partial<Record<LlmProvider, string>>> = {
  openai: 'gpt-6.1-terra',
  anthropic: 'claude-sonnet-5-5',
};

/** The model a Quickstart draft and its actors run on for `provider`: its row above, else the compiler's default for it. */
export function quickstartModel(provider: LlmProvider): string {
  return QUICKSTART_MODELS[provider] ?? defaultCompileModel(provider) ?? 'gpt-6.1-terra';
}

/** How one Quickstart request's model calls run. */
export interface QuickstartModelCalls {
  provider: LlmProvider;
  /** The model of the draft and of the actors. */
  model: string;
  /** The request's own OpenAI key, when the calls run on it. */
  apiKey?: string;
  /** The request's own Anthropic key, when the calls run on it. */
  anthropicKey?: string;
  /** Keep every call on `provider`: no fallback to another provider. */
  stayOnProvider?: boolean;
  /** The address of a model on this machine the request named; absent, the server's own for the provider. */
  baseUrl?: string;
  /**
   * True when the server's keys pay. Only such a request takes the server's
   * limits (`hostLimits`): its charges and its caps on leaders and turns.
   */
  hostPaid: boolean;
  /** The models of a Digital Twin run, in place of its cost preset. */
  runModels?: SimulationModelConfig;
  /** The most turns a Digital Twin run takes. */
  maxTurns?: number;
  /** The most people a Digital Twin run holds. */
  maxPopulation?: number;
  /** The most leaders an actor call writes. */
  maxActors?: number;
}

/**
 * The model calls of a request on a server with no routing of its own: on
 * the request's own key and that key's provider when it brought one (with
 * `defaultModel` when that provider is `defaultProvider`, else
 * {@link QUICKSTART_MODELS}), else on `defaultProvider` and `defaultModel`
 * with the server's keys. `requested` is the one of OpenAI and Anthropic the
 * request names: it decides between two keys, and which of the server's keys
 * pays, where the server holds that one.
 */
export function defaultModelCalls(
  deps: Pick<QuickstartDeps, 'defaultProvider' | 'defaultModel'>,
  credentials: ProviderCredentialOptions,
  requested?: LlmProvider,
): QuickstartModelCalls {
  const apiKey = normalizeCredential(credentials.apiKey);
  const anthropicKey = normalizeCredential(credentials.anthropicKey);
  const defaultProvider = deps.defaultProvider as LlmProvider;
  const modelOf = (provider: LlmProvider): string => (provider === defaultProvider ? deps.defaultModel : quickstartModel(provider));
  if (!apiKey && !anthropicKey) {
    const provider = requested ? onServerKeys(requested) : defaultProvider;
    return { provider, model: modelOf(provider), hostPaid: true };
  }
  const provider = resolveProviderFromCredentials(requested ?? defaultProvider, { apiKey, anthropicKey }, 'openai');
  return {
    provider,
    model: modelOf(provider),
    ...(apiKey ? { apiKey } : {}),
    ...(anthropicKey ? { anthropicKey } : {}),
    hostPaid: false,
  };
}

/** `requested` where the server holds its key, else the one of OpenAI and Anthropic it does hold, as a /setup run picks it. */
function onServerKeys(requested: LlmProvider): LlmProvider {
  try {
    return resolveProviderWithFallback(requested, { silent: true }).provider;
  } catch {
    // The server holds neither key: the first call says which to set.
    return requested;
  }
}

/**
 * The model calls of a request that names a model on this machine (a
 * provider other than OpenAI and Anthropic, its model, its address) on a
 * dashboard on this computer: on that provider alone, with no key and no
 * fallback, so nothing the request carries goes to a hosted provider.
 * Undefined for a request that names none, or OpenAI or Anthropic, which
 * its keys route as before. Off this computer the provider and model are
 * read as naming none, and an address is refused, as /setup refuses it. So is
 * an address for a hosted provider: its call would carry the key this
 * server's environment holds for it, which only goes where the provider's own
 * address variable says.
 */
function localModelCalls(
  deps: Pick<QuickstartDeps, 'localModelRoutes'>,
  data: { provider?: string; model?: string; baseUrl?: string },
): QuickstartModelCalls | QuickstartRefusal | undefined {
  const named = data.provider?.trim() ?? '';
  const baseUrl = data.baseUrl?.trim() || undefined;
  if (!deps.localModelRoutes) {
    return baseUrl ? { status: 400, headers: {}, body: { error: QUICKSTART_ADDRESS_REFUSAL } } : undefined;
  }
  if (!named) {
    // Read as naming none, the request would run on a hosted provider.
    return baseUrl
      ? { status: 400, headers: {}, body: { error: 'Name the provider (provider) the model address (baseUrl) is for.' } }
      : undefined;
  }
  if (!isTextProvider(named)) {
    return { status: 400, headers: {}, body: { error: `Unknown provider '${named}'.` } };
  }
  const facts = providerFacts(named);
  if (baseUrl && !facts.local) {
    return { status: 400, headers: {}, body: {
      error: `${named} is a hosted provider, so this server sends its calls to no address a request names.`
        + (facts.urlEnv ? ` Set ${facts.urlEnv} in its environment instead.` : ''),
    } };
  }
  if (hasKeyField(named)) return undefined;
  const model = data.model?.trim() || quickstartModel(named);
  return {
    provider: named,
    model,
    // A Digital Twin run has no cost tiers here: every role is on the one model the machine is known to hold.
    runModels: { commander: model, departments: model, judge: model, director: model, agentReactions: model },
    ...(baseUrl ? { baseUrl } : {}),
    stayOnProvider: true,
    hostPaid: false,
  };
}

/** The model calls of one request: a model on this machine it names, else the server's routing, else {@link defaultModelCalls}. */
function modelCallsFor(
  deps: QuickstartDeps,
  data: { apiKey?: string; anthropicKey?: string; provider?: string; model?: string; baseUrl?: string },
): QuickstartModelCalls | QuickstartRefusal {
  const local = localModelCalls(deps, data);
  if (local) return local;
  const credentials = { apiKey: data.apiKey, anthropicKey: data.anthropicKey };
  const named = data.provider?.trim();
  const requested = hasKeyField(named) ? named : undefined;
  return deps.modelCalls ? deps.modelCalls(credentials, requested) : defaultModelCalls(deps, credentials, requested);
}

function isRefusal(value: QuickstartModelCalls | QuickstartRefusal): value is QuickstartRefusal {
  return 'status' in value;
}

export interface QuickstartDeps {
  /** The visitor that submitted or is polling a compile job, if they have a visitor cookie. */
  compileVisitor?: string;
  /** Keeps a readable compile available for explicit Load by its submitting visitor. */
  storeReadableCompile?: (scenario: ScenarioPackage, seedText: string) => ScenarioPackage;
  generateActorObject?: NonNullable<Parameters<typeof generateQuickstartActors>[2]>['generateObjectImpl'];
  /** Installs a compiled scenario into the server catalog and persists it.
   *  It becomes nobody's pick by itself: the visitor who compiled it gets
   *  it through `pickHeaders` on the answers they receive. The optional
   *  `seedText` is the user's original natural-language prompt; the server
   *  keeps it with the scenario so a run's active_scenario event can carry
   *  it through to the session store, which surfaces it on the replay
   *  banner and Replay-Last-Run CTA.
   *
   *  Returns the scenario as installed. The server never replaces a
   *  scenario the compiled id already names, so the installed one can carry
   *  another id (`<id>-2`); the answers report the returned scenario. An
   *  implementation that returns nothing installed the one it was given. */
  installCompiledScenario: (scenario: ScenarioPackage, seedText?: string) => ScenarioPackage | void;
  /** Resolves a scenario id against the server catalog. */
  getScenarioById: (id: string) => ScenarioPackage | undefined;
  /** The headers that make a scenario the requesting visitor's pick (the
   *  paracosm_scenario cookie). Spread into the compile answers that report
   *  a finished scenario. Optional: without it those answers set nothing. */
  pickHeaders?: (scenarioId: string) => Record<string, string>;
  /** Fetches a URL's main text content. Returns `{text, title, sourceUrl}`. */
  fetchSeedFromUrl: (url: string) => Promise<{ text: string; title: string; sourceUrl: string }>;
  /** Default provider + model for the LLM calls. */
  defaultProvider: string;
  defaultModel: string;
  /**
   * Routes one request's model calls from the provider keys it brought, and
   * the one of OpenAI and Anthropic it names (`requested`). The
   * server gives its hosted policy here (hosted-model-policy.ts), which
   * refuses a host-paid request it cannot pay on OpenAI. Absent:
   * {@link defaultModelCalls}.
   */
  modelCalls?: (credentials: ProviderCredentialOptions, requested?: LlmProvider) => QuickstartModelCalls | QuickstartRefusal;
  /**
   * True on a dashboard on this computer: a compile or leader request may
   * name a provider other than OpenAI and Anthropic, its model and its
   * address (`localModelCalls`). Absent or false: none is taken.
   */
  localModelRoutes?: boolean;
  /** Stash deep-research citations keyed by scenario id. Optional so
   *  legacy callers (older test fixtures) don't have to construct the
   *  full record. The grounding route is the only writer; future
   *  actor-generation prompts can read via a sibling helper. */
  recordGroundingCitations?: (
    scenarioId: string,
    citations: Array<{ query: string; sources: Array<{ title: string; link: string; domain: string }> }>,
  ) => void;
  /**
   * The Digital Twin's world, ready for `intervene`: the one the server
   * keeps, else one compiled from scenarios/t2d-glp1-protocol.json and
   * kept. Used by the /simulate-intervention route so the digital-twin
   * tab does not need the user to compile a scenario first.
   *
   * `calls` is the routing of the request the world is for. On the hosted
   * demo a compile runs on it: on the request's own key and that key's
   * provider, else on the host's OpenAI key, with no fallback to another
   * provider. On a dashboard on this computer it runs on the request's
   * provider, model and address too, and each provider and model keeps a
   * world of its own.
   *
   * Resolves to null when the scenario file is missing or the compile
   * fails (the route answers 503).
   */
  getDigitalTwinWorld?: (calls: QuickstartModelCalls) => Promise<WorldModel | null>;
  /**
   * The directory a digital-twin run's output file is written to: the
   * server's runs directory. Omitted, the run writes to
   * `PARACOSM_OUTPUT_DIR` from `process.env`, else `<cwd>/output`.
   */
  outputDir?: string;
  /**
   * Opens the caller's run for a digital-twin request: it replaces their
   * current run, is admitted under the server's run cap (throws
   * RunCapacityError above it), and opens with the run's active_scenario
   * event, which carries `runKey` (the page's key when given); the page's
   * `runToken`, when given, reaches the run from then on. The handler
   * writes the roster and turn count, every event runSimulation emits as a
   * `sim` event tagged with its leader, as the pair runner does, a finished
   * run's `result` with its artifact, and the run's `complete` through the returned
   * broadcast, so the SIM tab renders live progress while the synchronous
   * fetch is still in flight, and calls `finish` once the engine has returned
   * or thrown. Without it the run still works, but the user sees nothing
   * until the artifact returns, and the run is saved nowhere.
   *
   * `calls` is the routing of the request the run is for. A run on the
   * caller's own key counts for its address under the run cap, as a /setup
   * run on one does, and keeps its provider and keys for its chats.
   * `baselineOf` is the saved run it is a baseline for, which its own saved
   * row names.
   */
  openRun?: (
    scenario: ScenarioPackage, runKey: string | undefined, calls: QuickstartModelCalls, costPreset: CostPreset, runToken?: string, baselineOf?: string,
  ) => OpenedRun | Promise<OpenedRun>;
  /**
   * What a digital-twin request that names a first run (`baselineOf`) is held
   * to: that run, read from the caller's own saved session, null for an id
   * that names none of theirs; the baseline that run has already, saved or
   * under way for the caller, null for none; who pays for this request's run
   * and the models it plays on; and the digest of the source its world was
   * made from. Omitted, no baseline can name a first run.
   */
  baseline?: {
    firstRun: (sessionId: string) => Promise<TwinFirstRun | null>;
    held: (sessionId: string) => Promise<BaselineThere | null>;
    routing: (calls: QuickstartModelCalls, costPreset: CostPreset) => TwinRunRouting;
    worldDigest: (scenario: ScenarioPackage) => string | undefined;
  };
  /**
   * Throws RunCapacityError when the server has no room for the run `calls`
   * route. Asked before the answer of a run on a model on this machine
   * starts, while the refusal can still have its status.
   */
  checkRoom?: (calls: QuickstartModelCalls) => void;
  /**
   * Notes a digital-twin request from its start until it opens its run: the
   * check of its model and the compile of its scenario come first. `left`
   * fires when its visitor, or a request that brings its token, stops it, or
   * its visitor starts another run meanwhile, or takes back a key `calls`
   * run on; `done` ends the note. `baselineOf` is the saved run it would be a
   * baseline for, so a second request for that baseline finds this one.
   */
  waitToOpen?: (runKey: string | undefined, runToken: string | undefined, calls: QuickstartModelCalls, baselineOf?: string) => WaitingTwin;
  /**
   * True when a run has already opened with this key. Pages tell runs apart
   * by key and read each key off the stream, so a request naming a used key
   * would have its run taken for that one.
   */
  isRunKeyUsed?: (runKey: string) => boolean;
  /**
   * Test seam: substitute the actual compile pipeline. Production
   * uses the real `compileFromSeed`; tests can inject a deterministic
   * fake to exercise the async-job state machine without LLM calls.
   */
  compileFn?: typeof compileFromSeed;
  groundingOptions?: GroundingOptions;
  /**
   * Limits for a server that bills the host's keys (the hosted demo).
   * Each refusal function returns the answer to write, or null to go on.
   */
  hostLimits?: {
    /** Charges a new compile-from-seed against the caller's compile limit; `hostPaid` is false where the caller's own key pays for the model. */
    admitCompile: (hostPaid: boolean) => QuickstartRefusal | null;
    /** Charges a grounding, actor or URL request against the caller's Quickstart limit. */
    admitCall: () => QuickstartRefusal | null;
    /** Charges the caller's run of the day; `refund` gives it back when the run cannot open. */
    run: { admit: () => QuickstartRefusal | null; refund: () => void };
    /** The hosted demo's caps on a run: its turns, its leaders and its people. */
    maxTurns: number;
    maxActors: number;
    maxPopulation?: number;
  };
}

export async function handleFetchSeed(
  _req: IncomingMessage,
  res: ServerResponse,
  body: unknown,
  deps: QuickstartDeps,
): Promise<void> {
  const parsed = FetchSeedSchema.safeParse(body);
  if (!parsed.success) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid URL', issues: parsed.error.issues.slice(0, 3).map(i => i.message) }));
    return;
  }
  const { url } = parsed.data;
  let scheme: string;
  try {
    scheme = new URL(url).protocol;
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid URL' }));
    return;
  }
  if (scheme !== 'http:' && scheme !== 'https:') {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Unsupported URL scheme: ${scheme}. Use http or https.` }));
    return;
  }
  const refused = deps.hostLimits?.admitCall() ?? null;
  if (refused) {
    writeRefusal(res, refused);
    return;
  }
  try {
    const { text, title, sourceUrl } = await deps.fetchSeedFromUrl(url);
    const truncated = text.length > 50_000;
    const finalText = truncated ? text.slice(0, 50_000) : text;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ text: finalText, title, sourceUrl, truncated }));
  } catch (err) {
    // A URL that names an address the server does not fetch is the
    // caller's to change, as an invalid one is.
    const status = err instanceof UrlRefusedError || (err as Error | null)?.name === 'UrlRefusedError' ? 400 : 502;
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Failed to fetch URL: ${String(err)}` }));
  }
}

/**
 * Async-job pattern for compile-from-seed.
 *
 * Compile takes 60-120s (LLM draft + grounding + zod validate + hook
 * compile). Cloudflare's edge tier cuts HTTP responses at 100s with a
 * 524, so synchronously awaiting the compile in the request handler
 * means the dashboard sees "Compile failed: HTTP 524" even though the
 * server-side compile is still running. Retries kick off a NEW compile
 * that also 524s and the loop never resolves.
 *
 * Fix: split the endpoint into start + status:
 *   - POST /api/quickstart/compile-from-seed              (start)
 *     Returns 202 + { jobId, status: 'pending' } in <100ms. Compile
 *     runs in the background. If the same seed is submitted again
 *     while pending, the second call returns the same jobId — no
 *     duplicate compile.
 *   - POST /api/quickstart/compile-from-seed/status       (poll)
 *     Returns { jobId, status, scenario? } in <50ms. Client polls
 *     every 2s until status === 'done' or 'error'. The connection
 *     never stays open past the edge timeout, so 524 cannot fire.
 *
 * Job state is in-memory; resolved jobs are kept for 10 minutes (on a model
 * on this machine, for at least 12 hours from their start) so a slow user
 * retry hits the cached scenario instantly. Beyond that the
 * compiled scenario is in customScenarioCatalog (via
 * installCompiledScenario), unless it left the catalog to make room; the
 * job map is purely the compile-pipeline deduplicator. A job pending for
 * more than 10 minutes, or 12 hours on a model on this machine, ends as an
 * error. Its result is never installed, even if nobody polls before the
 * compile finishes.
 */
export const MAX_PENDING_COMPILES = 4;
const JOB_TTL_MS = 10 * 60 * 1000;
/**
 * How long a compile on a model on this machine may be pending: 12 hours,
 * the time the dashboard waits for it (`LOCAL_WAIT_MS` in BriefCompiler).
 * Each request to the model has a limit of its own, but a compile makes a
 * dozen and more of them one after another, and reading a seed's page is
 * no model request.
 */
const LOCAL_JOB_TTL_MS = 12 * 60 * 60 * 1000;
const COMPILE_RETRY_AFTER_SECONDS = 60;
/** How often a Digital Twin answer on a model on this machine writes a space while its run goes on. */
const TWIN_ANSWER_BEAT_MS = 20_000;

type JobStatus = 'pending' | 'done' | 'error';

const MAX_COMPILE_STEPS = 48;
const MAX_COMPILE_SEARCH_EVENTS = 48;
const MAX_COMPILE_SOURCES = 64;

function createCompileTrace(startedAt: number) {
  let sequence = 0;
  const steps: Array<{ sequence: number; step: string; status: CompileStepStatus }> = [];
  const searches: Array<{
    sequence: number;
    path: 'seed' | 'grounding';
    status: SeedSearchProgress['status'];
    query?: string;
    provider?: string;
  }> = [];
  const sources: Array<{ sequence: number; title: string; link: string; domain: string }> = [];
  const seen = new Set<string>();
  const milestones: CompileMilestone[] = [];
  return {
    response: (endedAt: number, cached = false) => ({
      startedAt, elapsedMs: Math.max(0, endedAt - startedAt), cached, steps, searches, sources, milestones,
    }),
    step(step: string, status: CompileStepStatus) {
      if (steps.length < MAX_COMPILE_STEPS) steps.push({ sequence: ++sequence, step, status });
    },
    search(path: 'seed' | 'grounding', event: SeedSearchProgress) {
      if (searches.length < MAX_COMPILE_SEARCH_EVENTS) {
        const detail = 'query' in event ? { query: event.query.slice(0, 240), provider: event.provider } : {};
        searches.push({ sequence: ++sequence, path, status: event.status, ...detail });
      }
      if (event.status !== 'done') return;
      for (const source of event.sources) {
        if (sources.length >= MAX_COMPILE_SOURCES) break;
        if (typeof source.url !== 'string' || source.url.length > 2048 || typeof source.title !== 'string') continue;
        let url: URL;
        try {
          url = new URL(source.url);
        } catch {
          continue;
        }
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
        url.hash = '';
        const title = source.title.trim().slice(0, 240);
        if (!title || seen.has(url.href)) continue;
        seen.add(url.href);
        sources.push({ sequence: ++sequence, title, link: url.href, domain: url.hostname.replace(/^www\./, '') });
      }
    },
    milestone(milestone: CompileMilestone) {
      if (milestones.length >= 2 || milestones.some(known => known.turn === milestone.turn)) return;
      milestones.push({
        turn: milestone.turn,
        title: milestone.title.slice(0, 240),
        relevantDepartments: milestone.relevantDepartments.slice(0, 8).map(id => id.slice(0, 48)),
      });
    },
  };
}

interface CompileJob {
  jobId: string;
  signature: string;
  visitor: string | undefined;
  readBeforeLoad: boolean;
  trace?: ReturnType<typeof createCompileTrace>;
  status: JobStatus;
  scenario?: ScenarioPackage;
  error?: string;
  /** The provider that refused the visitor's own key, where that is why the job failed. */
  refusedBy?: string;
  startedAt: number;
  /** How long the job may be pending: 10 minutes, and 12 hours on a model on this machine. */
  pendingMs: number;
  /** Set when the compile itself resolves; grounding after it has ten minutes of its own. */
  compiledAt?: number;
  /** Set when status flips to 'done' or 'error'. Drives TTL eviction. */
  resolvedAt?: number;
}

const compileJobs = new Map<string, CompileJob>();
const jobBySignature = new Map<string, string>();
// The index and its key have the same in-memory lifetime.
const compileSignatureKey = randomBytes(32);

/** Ends finished jobs holding this exact package when it leaves the catalog to make room. */
export function endFinishedJobsOf(scenario: ScenarioPackage): void {
  for (const job of compileJobs.values()) {
    if (job.status !== 'done' || job.scenario !== scenario) continue;
    job.status = 'error';
    job.error = 'This scenario left the catalog to make room. Compile it again.';
    delete job.scenario;
  }
}

function compileSignature(
  input: { seedText: string; sourceUrl?: string; domainHint?: string; ground?: boolean },
  calls: QuickstartModelCalls,
  visitor: string | undefined,
  readBeforeLoad: boolean,
): string {
  // The compiler reads these exact strings, including case-sensitive URL
  // paths. Actor count belongs to launch. Keep only the keyed digest.
  return createHmac('sha256', compileSignatureKey).update(JSON.stringify([
    visitor, readBeforeLoad, input.seedText, input.sourceUrl, input.domainHint, input.ground,
    calls.provider, calls.model, calls.hostPaid, calls.stayOnProvider, calls.baseUrl,
    calls.apiKey, calls.anthropicKey,
  ])).digest('hex');
}

/** End an overdue job before counting it or accepting its result. */
function isPending(job: CompileJob, now: number): boolean {
  if (job.status !== 'pending') return false;
  if (now - (job.compiledAt ?? job.startedAt) <= job.pendingMs) return true;
  job.trace?.step('compile', 'failed');
  job.status = 'error';
  job.error = `The compile did not finish in ${job.pendingMs === LOCAL_JOB_TTL_MS ? '12 hours' : '10 minutes'}. Try again.`;
  job.resolvedAt = now;
  return false;
}

function sweepStaleJobs(): void {
  const now = Date.now();
  for (const [jobId, job] of compileJobs) {
    if (isPending(job, now)) continue;
    // A finished job is kept 10 minutes, and to the end of the window its
    // page may pick it up in: a brief on a model on this machine is picked
    // up for 12 hours from its start, however soon it finishes.
    if (job.resolvedAt !== undefined && now > Math.max(job.resolvedAt + JOB_TTL_MS, job.startedAt + job.pendingMs)) {
      compileJobs.delete(jobId);
      if (jobBySignature.get(job.signature) === jobId) {
        jobBySignature.delete(job.signature);
      }
    }
  }
}

const CompileFromSeedStatusSchema = z.object({
  jobId: z.string().min(1).max(80),
  readBeforeLoad: z.literal(true).optional(),
});

/**
 * Test seam: clears the in-memory job state. Production never calls
 * this — it's only for the unit tests so each one starts from a clean
 * slate.
 */
export function _resetCompileJobsForTest(): void {
  compileJobs.clear();
  jobBySignature.clear();
}

export async function handleCompileFromSeed(
  _req: IncomingMessage,
  res: ServerResponse,
  body: unknown,
  deps: QuickstartDeps,
): Promise<void> {
  const parsed = CompileFromSeedSchema.safeParse(body);
  if (!parsed.success) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'Invalid compile-from-seed payload',
      issues: parsed.error.issues.slice(0, 5).map(i => i.message),
    }));
    return;
  }

  // The provider keys stay out of the compile's input and the installed
  // scenario's brief, which read the seed alone. The signature hashes the
  // routing, so a request joins only a compile that runs on its own keys.
  const { apiKey, anthropicKey, provider, model, baseUrl, readBeforeLoad = false, ground, ...seedInput } = parsed.data;
  const groundingAsked = readBeforeLoad && ground === true;
  if (readBeforeLoad && !deps.compileVisitor) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Open the dashboard before compiling a brief.' }));
    return;
  }
  const calls = modelCallsFor(deps, { apiKey, anthropicKey, provider, model, baseUrl });
  if (isRefusal(calls)) {
    writeRefusal(res, calls);
    return;
  }
  // Grounding searches the web for the scenario's own words, and the brief
  // has no switch for it, so a brief on a model on this machine is never
  // grounded: nothing of it leaves the machine.
  const withGrounding = groundingAsked && searchesByDefault(calls.provider);
  sweepStaleJobs();
  // Legacy callers can reuse the scenario already published to the
  // public catalog. A readable compile is private to its submitting cookie.
  const visitor = readBeforeLoad ? deps.compileVisitor : undefined;
  const signature = compileSignature({ ...seedInput, ground: withGrounding }, calls, visitor, readBeforeLoad);

  // Dedupe: an existing job for this signature short-circuits a new
  // compile. Pending → return the same jobId so the second client
  // polls the in-flight compile. Done → return the scenario inline so
  // a fast retry skips polling entirely. Error → clear and start
  // fresh; users should be able to retry past a transient failure.
  const existingId = jobBySignature.get(signature);
  if (existingId) {
    const existing = compileJobs.get(existingId);
    if (existing && existing.status === 'pending') {
      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ jobId: existing.jobId, status: 'pending' }));
      return;
    }
    if (existing && existing.status === 'done' && existing.scenario) {
      // An admin can have deleted the scenario from the catalog since it
      // compiled, so install it again; the answer makes it this visitor's
      // pick, as the status answer does for the visitor who waited.
      if (!existing.readBeforeLoad) {
        existing.scenario = deps.installCompiledScenario(existing.scenario, seedInput.seedText) ?? existing.scenario;
      }
      const pick = existing.readBeforeLoad ? undefined : deps.pickHeaders?.(existing.scenario.id);
      res.writeHead(200, { 'Content-Type': 'application/json', ...pick });
      res.end(JSON.stringify({
        jobId: existing.jobId,
        status: 'done',
        scenario: existing.scenario,
        scenarioId: existing.scenario.id,
        ...existing.trace?.response(existing.resolvedAt ?? Date.now(), true),
      }));
      return;
    }
    if (existing && existing.status === 'error') {
      compileJobs.delete(existing.jobId);
      jobBySignature.delete(signature);
    }
  }

  let pending = 0;
  for (const job of compileJobs.values()) if (job.status === 'pending') pending += 1;
  if (pending >= MAX_PENDING_COMPILES) {
    res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': String(COMPILE_RETRY_AFTER_SECONDS) });
    res.end(JSON.stringify({
      error: `The server is compiling ${pending} scenarios right now, the most it compiles at once. Try again in a minute.`,
      ...(readBeforeLoad ? { capacity: MAX_PENDING_COMPILES, retryAfter: COMPILE_RETRY_AFTER_SECONDS } : {}),
    }));
    return;
  }

  // A seed compile counts against the compile limit whoever pays for the
  // model: its research reads the web on the server's search keys.
  if (deps.hostLimits) {
    const refused = deps.hostLimits.admitCompile(calls.hostPaid);
    if (refused) {
      writeRefusal(res, refused);
      return;
    }
  }

  // New compile — store as pending, kick off in background, respond
  // immediately. We do NOT await the promise here; that's the entire
  // point of the async pattern. Errors are caught and stored on the
  // job; the status endpoint surfaces them.
  const jobId = randomUUID();
  const startedAt = Date.now();
  const trace = readBeforeLoad ? createCompileTrace(startedAt) : undefined;
  // Known before the compile starts, so it is said first: the page never
  // names a search this compile does not make. Every readable job on a model
  // on this machine says it, `ground` or not, since a request of either kind
  // joins the same job (the signature holds the grounding it runs, none).
  if (!searchesByDefault(calls.provider)) trace?.step('grounding', 'skipped');
  const job: CompileJob = {
    jobId,
    signature,
    visitor,
    readBeforeLoad,
    status: 'pending',
    startedAt,
    // A model on this machine can take hours over a brief.
    pendingMs: providerFacts(calls.provider).local ? LOCAL_JOB_TTL_MS : JOB_TTL_MS,
    trace,
  };
  compileJobs.set(jobId, job);
  jobBySignature.set(signature, jobId);

  const compile = deps.compileFn ?? compileFromSeed;
  void Promise.resolve().then(() => compile(seedInput, {
    draftProvider: calls.provider,
    draftModel: calls.model,
    // The hook compile after the draft runs on the draft's provider and keys.
    provider: calls.provider,
    // OpenAI and Anthropic compile the hooks on the compiler's own model for
    // them. Any other provider compiles on the model the request named, the
    // one the machine is known to hold, never the provider's default.
    ...(hasKeyField(calls.provider) ? {} : { model: calls.model }),
    ...(calls.apiKey ? { apiKey: calls.apiKey } : {}),
    ...(calls.anthropicKey ? { anthropicKey: calls.anthropicKey } : {}),
    ...(calls.stayOnProvider ? { stayOnProvider: true } : {}),
    ...(calls.baseUrl ? { baseUrl: calls.baseUrl } : {}),
    ...(trace ? {
      // A readable job can only be reused by its owner, through this job's cache.
      cache: false,
      onProgress: (step: string, status: CompileStepStatus) => trace.step(step, status),
      onSearchProgress: (event: SeedSearchProgress) => trace.search('seed', event),
      onMilestone: trace.milestone,
    } : {}),
  })).then(async (scenario) => {
    const stored = compileJobs.get(jobId);
    if (!stored || !isPending(stored, Date.now())) return;
    // A compile that finished in time is not lost to the grounding after it.
    stored.compiledAt = Date.now();
    if (withGrounding && trace) {
      if (deps.hostLimits?.admitCall()) {
        trace.step('grounding', 'skipped');
      } else {
        trace.step('grounding', 'generating');
        try {
          const result = await groundScenario(scenario, {
            ...deps.groundingOptions,
            onProgress: ({ kind, query, provider, sources }) => {
              if (!query) return;
              if (kind === 'query_started') trace.search('grounding', { status: 'generating', query });
              if (kind === 'provider_failed' || kind === 'query_failed') {
                trace.search('grounding', { status: 'failed', query, provider });
              }
              if (kind === 'query_done') {
                trace.search('grounding', {
                  status: 'done', query,
                  sources: (sources ?? []).map(({ title, link }) => ({ title, url: link })),
                });
              }
            },
          });
          trace.step('grounding', result ? 'done' : 'skipped');
        } catch {
          trace.step('grounding', 'failed');
        }
      }
    }
    if (compileJobs.get(jobId) !== stored || !isPending(stored, Date.now())) return;
    // The job reports the scenario as installed, whose id the server may
    // have changed to a free one.
    const store = stored.readBeforeLoad ? deps.storeReadableCompile : deps.installCompiledScenario;
    stored.scenario = store?.(scenario, seedInput.seedText) ?? scenario;
    stored.status = 'done';
    stored.resolvedAt = Date.now();
  }).catch((err: unknown) => {
    const stored = compileJobs.get(jobId);
    if (!stored || !isPending(stored, Date.now())) return;
    stored.trace?.step('compile', 'failed');
    stored.status = 'error';
    if (!calls.hostPaid && refusesKey(err)) {
      stored.error = KEY_REFUSED_WORDS;
      stored.refusedBy = calls.provider;
    } else {
      stored.error = err instanceof Error ? err.message : String(err);
    }
    stored.resolvedAt = Date.now();
  });

  res.writeHead(202, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ jobId, status: 'pending' }));
}

export async function handleCompileFromSeedStatus(
  _req: IncomingMessage,
  res: ServerResponse,
  body: unknown,
  deps: QuickstartDeps,
): Promise<void> {
  const parsed = CompileFromSeedStatusSchema.safeParse(body);
  if (!parsed.success) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'Invalid status query',
      issues: parsed.error.issues.slice(0, 3).map(i => i.message),
    }));
    return;
  }
  sweepStaleJobs();
  const job = compileJobs.get(parsed.data.jobId);
  const readBeforeLoad = parsed.data.readBeforeLoad === true;
  if (!job || job.readBeforeLoad !== readBeforeLoad || (readBeforeLoad && job.visitor !== deps.compileVisitor)) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'Compile job not found. It may have expired (10-minute TTL) or never existed.',
    }));
    return;
  }
  // The compile resolved in the background, where no response could carry
  // the visitor's pick; the done answer the polling page receives sets it,
  // so the page it redirects to opens on the scenario it compiled.
  const pick = !job.readBeforeLoad && job.status === 'done' && job.scenario ? deps.pickHeaders?.(job.scenario.id) : undefined;
  res.writeHead(200, { 'Content-Type': 'application/json', ...pick });
  res.end(JSON.stringify({
    jobId: job.jobId,
    status: job.status,
    scenario: job.status === 'done' ? job.scenario : undefined,
    scenarioId: job.status === 'done' ? job.scenario?.id : undefined,
    error: job.status === 'error' ? job.error : undefined,
    ...(job.status === 'error' && job.refusedBy ? { code: 'key_refused', provider: job.refusedBy } : {}),
    ...job.trace?.response(job.resolvedAt ?? Date.now()),
  }));
}

export async function handleGenerateActors(
  _req: IncomingMessage,
  res: ServerResponse,
  body: unknown,
  deps: QuickstartDeps,
): Promise<void> {
  const parsed = GenerateActorsSchema.safeParse(body);
  if (!parsed.success) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid payload', issues: parsed.error.issues.slice(0, 3).map(i => i.message) }));
    return;
  }
  const scenario = deps.getScenarioById(parsed.data.scenarioId);
  if (!scenario) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Scenario '${parsed.data.scenarioId}' not found. Compile it via /api/quickstart/compile-from-seed first.` }));
    return;
  }
  const calls = modelCallsFor(deps, parsed.data);
  if (isRefusal(calls)) {
    writeRefusal(res, calls);
    return;
  }
  // The server's limits hold a request its keys pay for; a request on the
  // visitor's own key takes none of them.
  const hostLimits = calls.hostPaid ? deps.hostLimits : undefined;
  const refused = hostLimits?.admitCall() ?? null;
  if (refused) {
    writeRefusal(res, refused);
    return;
  }
  // A hosted run on the server's keys takes at most maxActors leaders, so no
  // more are generated: the request's routing caps it whether or not the
  // daily limiter is on, and the limiter's cap holds where the routing
  // names none.
  const maxActors = calls.maxActors ?? hostLimits?.maxActors;
  const count = maxActors !== undefined ? Math.min(parsed.data.count, maxActors) : parsed.data.count;
  try {
    const actors = await generateQuickstartActors(scenario, count, {
      generateObjectImpl: deps.generateActorObject,
      provider: calls.provider,
      model: calls.model,
      apiKey: apiKeyForProvider(calls.provider, calls),
      stayOnProvider: calls.stayOnProvider,
      ...(calls.baseUrl ? { baseUrl: calls.baseUrl } : {}),
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ actors }));
  } catch (err) {
    // A shortfall whose later call failed holds that call's error as its
    // cause: a key refused there is a refused key, not a short answer.
    const failure = err instanceof QuickstartActorShortfallError && err.cause !== undefined ? err.cause : err;
    // A provider that refuses the visitor's own key is answered as that, in
    // fixed words: the provider's text, which can echo part of the key, stays here.
    if (!calls.hostPaid && refusesKey(failure)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'key_refused', message: KEY_REFUSED_WORDS, provider: calls.provider }));
      return;
    }
    // A model on this machine that is stopped or not pulled: its message
    // says what to do, and no prompt was sent.
    if (err instanceof LocalModelUnavailableError) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message, code: 'local_model_unavailable' }));
      return;
    }
    // The model wrote fewer leaders than asked for after every call the
    // generator makes. No smaller run starts: `error` is the sentence the
    // page shows, with both counts beside it.
    if (err instanceof QuickstartActorShortfallError) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message, code: 'leader_shortfall', asked: err.asked, got: err.got }));
      return;
    }
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Actor generation failed: ${String(err)}` }));
  }
}

/** What a caller reads of their own key when its provider refuses it: fixed words, since the provider's own text can echo part of the key. */
export const KEY_REFUSED_WORDS = 'The provider refused your API key.';

/** A provider's refusal of the key: its 401 status, or the words the provider classifier reads as one. */
export function refusesKey(err: unknown): boolean {
  const status = typeof err === 'object' && err !== null ? (err as { httpStatus?: unknown }).httpStatus : undefined;
  return status === 401 || classifyProviderError(err).kind === 'auth';
}

/**
 * POST /api/quickstart/ground-scenario
 *
 * Runs the deep-research grounding pass over a previously-compiled
 * scenario. Returns citations + the ScenarioPackage gets the same
 * citations attached to its `metadata.groundingCitations` slot so the
 * subsequent actor-generation + run prompts can reference them.
 *
 * Returns `{ skipped: true, reason }` rather than 4xx when SERPER_API_KEY
 * isn't configured — the Quickstart flow continues without grounding
 * rather than failing the whole run.
 */
export async function handleGroundScenario(
  _req: IncomingMessage,
  res: ServerResponse,
  body: unknown,
  deps: QuickstartDeps,
): Promise<void> {
  const parsed = GroundScenarioSchema.safeParse(body);
  if (!parsed.success) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid payload', issues: parsed.error.issues.slice(0, 3).map(i => i.message) }));
    return;
  }
  const scenario = deps.getScenarioById(parsed.data.scenarioId);
  if (!scenario) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: `Scenario '${parsed.data.scenarioId}' not found. Compile it via /api/quickstart/compile-from-seed first.` }));
    return;
  }
  const refused = deps.hostLimits?.admitCall() ?? null;
  if (refused) {
    writeRefusal(res, refused);
    return;
  }
  try {
    const result: GroundingResult | null = await groundScenario(scenario, deps.groundingOptions);
    if (!result) {
      // SERPER_API_KEY missing — skip gracefully so the Quickstart UI
      // can show a single "skipped: no API key" line instead of breaking
      // the run.
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ skipped: true, reason: 'SERPER_API_KEY not configured' }));
      return;
    }
    // Stash citations under the scenario id so future actor-generation
    // and narration prompts can read them. ScenarioPackage doesn't have
    // a free-form metadata slot today; this in-memory side-channel is
    // intentionally scoped to the server process so a restart drops
    // citations along with the scenario itself.
    if (deps.getScenarioById(scenario.id) === scenario) {
      deps.recordGroundingCitations?.(scenario.id, result.citations);
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      citations: result.citations,
      totalSources: result.totalSources,
      durationMs: result.durationMs,
      emptyQueries: result.emptyQueries,
      providersUsed: result.providersUsed,
      providersFailed: result.providersFailed,
    }));
  } catch {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Grounding failed. Try again.' }));
  }
}

/**
 * POST /api/quickstart/simulate-intervention
 *
 * Synchronous digital-twin run: applies a SubjectConfig + InterventionConfig
 * to a leader against the t2d-glp1-protocol scenario and returns the
 * full RunArtifact JSON. Drives the dashboard's Digital twin tab.
 *
 * A request with no `intervention` runs the subject with no change: the same
 * engine, caps, models, charge, capacity slot, stream, stop and save, and an
 * artifact that records no intervention. With `baselineOf`, the id of a saved
 * twin of the caller's, it is that run's baseline: it is refused before
 * anything is charged where it would not be alike in everything but the
 * change (409, `code: "baseline_unlike"` and what `differs`), where that run
 * has a baseline already, saved (409, `code: "baseline_exists"` and its
 * `savedId`) or under way (409, `code: "baseline_running"` and its `runKey`),
 * and where the id names no saved twin of theirs (404,
 * `code: "baseline_not_found"`). One request runs the engine once and is
 * charged once.
 *
 * Behaviour:
 * - If `scenarioId` is provided, resolves it via deps.getScenarioById.
 * - Otherwise calls deps.getDigitalTwinWorld(calls), which returns the
 *   world the server keeps, or compiles t2d-glp1-protocol.json on the
 *   request's routing and keeps the WorldModel.
 * - Leader defaults to a Cautious Methodical Evaluator HEXACO profile
 *   if the body does not supply one.
 * - Options default to maxTurns=2, seed=11, costPreset='economy' so a
 *   single intervention run completes in ~30-90s on prod.
 * - The run holds the population its scenario declares
 *   (`setup.defaultPopulation`: 1 for both built-in twin scenarios), within
 *   the hosted demo's people cap on the host's keys.
 *
 * Response shape: `{ artifact, durationMs }` on success. The artifact of a
 * run that finished goes out on the run's stream as well, in a `result`
 * frame before `complete`, which is how its saved session comes to hold it.
 *
 * A run that is stopped (its visitor's Stop, their next run, or nobody
 * watching it any more) answers 200 as well: the engine takes the run's
 * signal on every provider and returns what it had, `artifact.aborted` true.
 *
 * On a model on this machine the model is checked first (503 with what to do
 * when Ollama is stopped or does not hold it), then the answer starts: its
 * 200 and a space every 20 seconds, with the JSON once the run ends. A
 * compile and a run there can take an hour, and Node's own fetch, for one,
 * waits 5 minutes for an answer to start. A failure after that point is
 * `{ error }` in the body.
 */
export async function handleSimulateIntervention(
  _req: IncomingMessage,
  res: ServerResponse,
  body: unknown,
  deps: QuickstartDeps,
): Promise<void> {
  const parsed = SimulateInterventionSchema.safeParse(body);
  if (!parsed.success) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'Invalid simulate-intervention payload',
      issues: parsed.error.issues.slice(0, 5).map(i => `${i.path.join('.')}: ${i.message}`),
    }));
    return;
  }

  // Routed before the world is prepared (a world no request has compiled
  // is compiled on this routing) and before the day's run is charged.
  const calls = modelCallsFor(deps, parsed.data);
  if (isRefusal(calls)) {
    writeRefusal(res, calls);
    return;
  }
  const waiting = deps.waitToOpen?.(parsed.data.runKey, parsed.data.runToken, calls, parsed.data.baselineOf);
  try {
    await runTwin(res, parsed.data, calls, deps, waiting);
  } finally {
    waiting?.done();
  }
}

/** Opens and runs the digital twin a request asked for, and writes its answer: see {@link handleSimulateIntervention}. */
async function runTwin(
  res: ServerResponse,
  request: z.infer<typeof SimulateInterventionSchema>,
  calls: QuickstartModelCalls,
  deps: QuickstartDeps,
  waiting: WaitingTwin | undefined,
): Promise<void> {
  const { subject, intervention, baselineOf, leader, scenarioId, runKey: requestedRunKey, options = {} } = request;
  // The server's limits hold a run its keys pay for; a run on the visitor's
  // own key takes none of them, as a /setup run on one does not.
  const hostLimits = calls.hostPaid ? deps.hostLimits : undefined;
  const onThisMachine = providerFacts(calls.provider).local;

  let beat: ReturnType<typeof setInterval> | undefined;
  /** Writes the answer, with its status when the answer has not started. */
  const answer = (status: number, payload: unknown, headers: Record<string, string> = {}): void => {
    clearInterval(beat);
    if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(JSON.stringify(payload));
  };
  // Pages tell runs apart by key and read each key off the stream, so a
  // request naming a key a run has had would have that run taken for its own.
  const keyUsed = (): boolean => requestedRunKey !== undefined && deps.isRunKeyUsed?.(requestedRunKey) === true;
  const KEY_USED = { error: 'That run key has already opened a run.' };
  // Its visitor may stop this run or start another before it opens, while its
  // model is checked or its scenario compiles, which can take minutes: then it
  // opens none, since it would replace theirs.
  const LEFT = { error: 'This run was stopped, or another one started, before its scenario was ready.', code: 'run_left' };

  const named = scenarioId ? deps.getScenarioById(scenarioId) : undefined;
  if (scenarioId && !named) {
    answer(404, { error: `Scenario '${scenarioId}' not found.` });
    return;
  }

  // The run as it will be played, which a baseline is held to its first run by.
  const effectiveLeader: ActorInput = leader
    ? { ...leader, unit: leader.unit ?? 'Lab leadership' }
    : DEFAULT_DIGITAL_TWIN_LEADER;
  // A host-paid run's caps: the hosted demo's turn cap and its models (the
  // routing's, which hold with the limiter off too), else the limits' turn
  // cap and the economy tier.
  const maxTurns = Math.min(options.maxTurns ?? TWIN_RUN_TURNS, calls.maxTurns ?? hostLimits?.maxTurns ?? Number.POSITIVE_INFINITY);
  const seed = options.seed ?? TWIN_RUN_SEED;
  const costPreset: CostPreset = hostLimits || calls.runModels ? 'economy' : options.costPreset ?? 'economy';

  // A baseline that would not be alike is refused here, before its world is
  // compiled and before the day's run is charged; its world is checked again
  // once it is in hand.
  let firstRun: TwinFirstRun | null = null;
  const unlike = ({ differs, error }: BaselineMismatch): void => answer(409, { error, code: 'baseline_unlike', differs });
  const inWorld = (scenario: ScenarioPackage): BaselineMismatch | null =>
    (firstRun === null ? null : worldMismatch(firstRun, { id: scenario.id, sourceDigest: deps.baseline?.worldDigest(scenario) }));
  if (baselineOf !== undefined) {
    firstRun = await deps.baseline?.firstRun(baselineOf) ?? null;
    if (firstRun === null || !deps.baseline) {
      answer(404, NO_FIRST_RUN);
      return;
    }
    const mismatch = baselineMismatch(firstRun, {
      subject, leader: effectiveLeader, turns: maxTurns, seed, routing: deps.baseline.routing(calls, costPreset),
    }) ?? (named ? inWorld(named) : null);
    if (mismatch) {
      unlike(mismatch);
      return;
    }
    // One first run has one baseline: a second press, or another tab's, is told of the one there is.
    const there = await deps.baseline.held(baselineOf);
    if (there !== null) {
      answer(409, baselineThere(there));
      return;
    }
    // Its visitor may have stopped it, or started another run, while the first one was read.
    if (waiting?.left.aborted) {
      answer(409, LEFT);
      return;
    }
  }

  if (onThisMachine) {
    try {
      await checkLocalModels(calls.provider, baseUrlFor(calls.provider, calls), [calls.model]);
    } catch (err) {
      if (!(err instanceof LocalModelUnavailableError)) throw err;
      answer(503, { error: err.message, code: 'local_model_unavailable' });
      return;
    }
    if (waiting?.left.aborted) {
      answer(409, LEFT);
      return;
    }
    if (keyUsed()) {
      answer(409, KEY_USED);
      return;
    }
    try {
      deps.checkRoom?.(calls);
    } catch (err) {
      if (!(err instanceof RunCapacityError)) throw err;
      answer(503, err.body(), { 'Retry-After': String(RUN_CAPACITY_RETRY_AFTER_SECONDS) });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.flushHeaders();
    beat = setInterval(() => { if (!res.destroyed) res.write(' '); }, TWIN_ANSWER_BEAT_MS);
  }

  let world: WorldModel | null = null;
  if (named) {
    world = WorldModel.fromScenario(named);
  } else {
    if (!deps.getDigitalTwinWorld) {
      answer(503, { error: 'Digital-twin scenario provider not configured on server.' });
      return;
    }
    // A run that is left while its scenario compiles answers at once; the
    // compile goes on, for the next run in this world.
    try {
      const left = new Promise<'left'>(resolve => {
        waiting?.left.addEventListener('abort', () => resolve('left'), { once: true });
      });
      const prepared = await Promise.race([deps.getDigitalTwinWorld(calls), left]);
      if (prepared === 'left') {
        answer(409, LEFT);
        return;
      }
      world = prepared;
    } catch (err) {
      console.error('[simulate-intervention] getDigitalTwinWorld failed:', err);
      answer(502, { error: 'Failed to prepare digital-twin scenario.' });
      return;
    }
    if (!world) {
      answer(503, { error: 'Digital-twin scenario unavailable. Provide scenarioId or check server config.' });
      return;
    }
  }
  // The page itself is gone: nobody waits for this run.
  if (onThisMachine && res.destroyed) {
    clearInterval(beat);
    return;
  }

  const elsewhere = inWorld(world.scenario);
  if (elsewhere) {
    unlike(elsewhere);
    return;
  }

  if (keyUsed()) {
    answer(409, KEY_USED);
    return;
  }
  // On the hosted demo a twin run is the caller's run of the day, as a
  // /setup run is. It is charged before the run opens, in the same step as
  // the check, so concurrent requests cannot all pass the check; a run
  // refused for capacity gives the charge back.
  const runRefused = hostLimits?.run.admit() ?? null;
  if (runRefused) {
    writeRefusal(res, runRefused);
    return;
  }
  // The caller's run, with its own buffer and viewers, so the dashboard's
  // gameState does not interleave it with whatever run came before.
  let run: OpenedRun | null = null;
  try {
    run = deps.openRun ? await deps.openRun(world.scenario, requestedRunKey, calls, costPreset, request.runToken, baselineOf) : null;
    // From here a stop finds the run itself.
    waiting?.done();
  } catch (err) {
    hostLimits?.run.refund();
    if (err instanceof RunCapacityError) {
      answer(503, err.body(), { 'Retry-After': String(RUN_CAPACITY_RETRY_AFTER_SECONDS) });
      return;
    }
    // Nothing above this route can write an answer that has started.
    if (!res.headersSent) throw err;
    console.error('[simulate-intervention] the run did not open:', err);
    answer(500, { error: 'The run did not open. Try again.' });
    return;
  }
  const opened = run;
  const runKey = opened?.runKey ?? requestedRunKey ?? randomUUID();

  // Writes to the run's stream. One bad event must not fail the run.
  const send: BroadcastFn = (event, data, actorId) => {
    if (!opened) return;
    try { opened.broadcast(event, data, actorId); } catch { /* the run goes on */ }
  };

  // The same frames a /setup run writes: the roster and the turn count, each
  // engine event as a `sim` event tagged with its leader, and an end. Without
  // them, the dashboard sees nothing until the artifact returns at the bottom
  // of this handler. The roster and the turn count share one `parallel`
  // frame, which is what marks the run running on the page. The handler still
  // returns the full artifact synchronously at the end, which the Digital
  // twin tab's page renders.
  // The people the scenario declares (one for each built-in twin), within the
  // hosted demo's people cap on a host-paid run, and never more than the 100 a
  // twin always ran: a scenario compiled from a seed may declare up to 1,000,
  // and every person costs a model reaction on the first turn.
  const initialPopulation = Math.min(
    declaredPopulation(world.scenario),
    calls.maxPopulation ?? hostLimits?.maxPopulation ?? TWIN_MAX_POPULATION,
    TWIN_MAX_POPULATION,
  );
  send('status', {
    phase: 'parallel',
    maxTurns,
    actors: [{
      name: effectiveLeader.name,
      archetype: effectiveLeader.archetype,
      unit: effectiveLeader.unit,
      hexaco: effectiveLeader.hexaco,
      aiAuthorship: effectiveLeader.aiAuthorship,
    }],
  });
  const onEvent = (event: { type: string; leader?: string }) => {
    send('sim', event, event.leader);
  };

  // The run, the same for a change and for none: a request with no change
  // leaves the change out and nothing else.
  const played: Omit<InterveneOptions, 'intervention'> = {
    subject: subject as SubjectConfig,
    actor: effectiveLeader,
    maxTurns,
    initialPopulation,
    seed,
    costPreset,
    provider: calls.provider,
    ...(calls.runModels ? { models: calls.runModels } : {}),
    ...(calls.apiKey ? { apiKey: calls.apiKey } : {}),
    ...(calls.anthropicKey ? { anthropicKey: calls.anthropicKey } : {}),
    ...(calls.stayOnProvider ? { stayOnProvider: true } : {}),
    ...(calls.baseUrl ? { baseUrl: calls.baseUrl } : {}),
    // The run's stop signal, on every provider: Stop on Watch, the
    // visitor's next run and a run nobody watches any more end a twin as
    // they end a pair. On a model on this machine the stop ends the
    // request the run waits on, which can have most of an hour to go. On
    // a hosted provider the call that is out comes back, and the engine
    // makes no call after it. Either way the engine returns what it had,
    // marked aborted, and the answer below carries it. The day's run was
    // charged before the run opened, so a stop gives none of it back.
    ...(opened?.signal ? { signal: opened.signal } : {}),
    captureSnapshots: false,
    onEvent,
    outputDir: deps.outputDir,
    writeOutputFile: false,
  };
  const startedAt = Date.now();
  let artifact: RunArtifact | undefined;
  try {
    try {
      artifact = intervention
        ? await world.intervene({ ...played, intervention: intervention as InterventionConfig })
        : await world.simulate(played);
    } catch (err) {
      console.error(`[simulate-intervention] ${intervention ? 'intervene' : 'simulate'} failed:`, err);
      const message = err instanceof Error ? err.message : String(err);
      send('sim_error', { leader: effectiveLeader.name, error: message }, effectiveLeader.name);
      send('complete', { timestamp: new Date().toISOString(), aborted: true });
      answer(500, { error: `${intervention ? 'Intervention run' : 'The run with no change'} failed: ${message}` });
      return;
    }

    // A run the provider stopped or a signal cancelled returns partial
    // results and ends as aborted, as the pair runner ends one.
    const ended = artifact as RunArtifact & { aborted?: unknown; providerError?: unknown };
    const cutShort = ended.aborted === true || Boolean(ended.providerError);
    // A finished run's result, as the pair runner writes one for each leader:
    // the artifact goes on the run's stream as well as in the answer, so the
    // session the run is saved as holds it, and opens again in the twin's own
    // view. It carries no path on this server. A run cut short has no result
    // and is not saved: what its engine had is in the answer alone.
    if (!cutShort) {
      send('result', {
        leader: effectiveLeader.name,
        summary: {
          population: artifact.finalState?.metrics?.population,
          morale: artifact.finalState?.metrics?.morale,
          toolsForged: runToolCount(artifact) ?? 0,
          citations: artifact.citations?.length ?? 0,
        },
        fingerprint: artifact.fingerprint ?? null,
        artifact: artifactOnStream(artifact),
      });
    }
    send('complete', {
      timestamp: new Date().toISOString(),
      ...(cutShort ? { aborted: true } : {}),
    });
  } finally {
    // The engine has returned or thrown: the run's capacity slot is free.
    opened?.finish();
  }
  const durationMs = Date.now() - startedAt;

  answer(200, {
    artifact: artifact && withoutOutputPath(artifact),
    durationMs,
    runKey,
    ...(opened ? { visitorId: opened.visitorId } : {}),
  }, opened?.setCookie ? { 'Set-Cookie': opened.setCookie } : {});
}
