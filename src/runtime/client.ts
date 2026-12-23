/**
 * Paracosm client — one-call factory that pins `provider`, `costPreset`,
 * per-role `models`, and compile-time options once, then hands back
 * methods that inherit those defaults on every call.
 *
 * Problem it solves: a typical programmatic workflow runs 10-50
 * simulations (batch sweeps, CI regression checks, per-scenario
 * ablations). Passing the same `{ provider, costPreset, models }` on
 * every `runSimulation(leader, [], { ... })` call is noisy and
 * error-prone; a typo in one config entry silently breaks that run's
 * model routing without breaking the others. The client centralizes
 * the defaults so per-call overrides become the exception, not the
 * baseline.
 *
 * Layering (lowest precedence to highest):
 *   1. Built-in defaults from `DEFAULT_MODELS` / `DEMO_MODELS`
 *   2. `PARACOSM_*` env vars (read once at client construction)
 *   3. Explicit `createParacosmClient({ ... })` args
 *   4. Per-call overrides on `client.runSimulation(leader, [], { ... })`
 *
 * Each higher layer merges over the lower one; `models` merges at the
 * per-role level so you can pin `departments: 'gpt-6.2-sol'` at the client
 * and still override `judge` per call.
 *
 * @module paracosm/runtime/client
 */

import { runSimulation, type RunOptions } from './orchestrator/index.js';
import type { ActorInput } from '../engine/types.js';
import { runBatch, type BatchConfig, type BatchManifest } from './batch.js';
import { compileScenario } from '../engine/compiler/index.js';
import { isTextProvider } from '../engine/provider/providers.js';
import type { CompileOptions } from '../engine/compiler/types.js';
import type { KeyPersonnel } from '../engine/core/agent-generator.js';
import type { LlmProvider, ScenarioPackage, SimulationModelConfig } from '../engine/types.js';
import { modelsWithDefault, type CostPreset } from '../cli/sim-config.js';

/** Options passed to `createParacosmClient`. Every field is optional and composes with env-var reads. */
export interface ParacosmClientOptions {
  /**
   * Default provider for `runSimulation` / `runBatch`, by AgentOS's id.
   * Env fallback: `PARACOSM_PROVIDER` (`openai`, `anthropic`, `ollama` or
   * any other text provider the installed AgentOS registers). Per-call
   * `opts.provider` still wins.
   */
  provider?: LlmProvider;
  /**
   * The address of a model on this machine, for every run and compile of
   * the client. Env fallback: `PARACOSM_BASE_URL`; for Ollama, else
   * `OLLAMA_BASE_URL`, else http://localhost:11434. Per-call `baseUrl`
   * still wins.
   */
  baseUrl?: string;
  /**
   * Default cost preset. Env fallback: `PARACOSM_COST_PRESET=quality`
   * or `=economy`.
   */
  costPreset?: CostPreset;
  /**
   * Per-role model pins. Env fallbacks:
   *   PARACOSM_MODEL_COMMANDER, PARACOSM_MODEL_DEPARTMENTS,
   *   PARACOSM_MODEL_JUDGE, PARACOSM_MODEL_DIRECTOR,
   *   PARACOSM_MODEL_AGENT_REACTIONS
   * Merged at the per-role level, not whole-object: setting
   * `models: { departments: 'gpt-6.2-sol' }` pins departments but leaves
   * commander / director / judge / agentReactions flowing from the
   * preset as before.
   */
  models?: Partial<SimulationModelConfig>;
  /**
   * Provider to use for compile-time LLM calls in `client.compileScenario`.
   * Defaults to `provider` when unset so most users only configure one
   * provider. Env fallback: `PARACOSM_COMPILER_PROVIDER`.
   */
  compilerProvider?: LlmProvider;
  /**
   * Model to use for compile-time LLM calls. Env fallback:
   * `PARACOSM_COMPILER_MODEL`. If omitted the compiler picks a
   * provider-default (gpt-6.1-terra on OpenAI, claude-sonnet-5-5 on
   * Anthropic).
   */
  compilerModel?: string;
}

/**
 * Handle returned by `createParacosmClient`. The three methods mirror
 * the corresponding standalone exports — same arg shapes, same return
 * types — but with the client's defaults layered in.
 */
export interface ParacosmClient {
  /**
   * Run one simulation. Leader + key personnel passed per-call; all
   * other options inherit from the client with per-call overrides.
   */
  runSimulation: (
    leader: ActorInput,
    keyPersonnel: KeyPersonnel[],
    opts?: RunOptions,
  ) => ReturnType<typeof runSimulation>;
  /**
   * Run a batch sweep. Scenarios / leaders / turns / seed are the
   * caller's responsibility; provider + costPreset + models inherit.
   */
  runBatch: (config: BatchConfig) => Promise<BatchManifest>;
  /**
   * Compile a scenario with the client's compiler defaults.
   */
  compileScenario: (
    scenarioJson: Record<string, unknown>,
    opts?: CompileOptions,
  ) => Promise<ScenarioPackage>;
}

const VALID_PRESETS: readonly CostPreset[] = ['quality', 'economy'] as const;

function envString(key: string): string | undefined {
  const env = typeof process !== 'undefined' && process.env ? process.env : undefined;
  if (!env) return undefined;
  const v = env[key];
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readEnvClientOptions(): ParacosmClientOptions {
  const rawProvider = envString('PARACOSM_PROVIDER');
  const rawCompilerProvider = envString('PARACOSM_COMPILER_PROVIDER');
  const rawPreset = envString('PARACOSM_COST_PRESET');
  // A provider is one of AgentOS's text providers: the installed AgentOS
  // says which, so one it adds in a later version is read here too.
  const provider = rawProvider && isTextProvider(rawProvider) ? rawProvider : undefined;
  const compilerProvider = rawCompilerProvider && isTextProvider(rawCompilerProvider) ? rawCompilerProvider : undefined;
  const costPreset = rawPreset && (VALID_PRESETS as readonly string[]).includes(rawPreset)
    ? (rawPreset as CostPreset)
    : undefined;

  const models: Partial<SimulationModelConfig> = {};
  const commander = envString('PARACOSM_MODEL_COMMANDER');
  const departments = envString('PARACOSM_MODEL_DEPARTMENTS');
  const judge = envString('PARACOSM_MODEL_JUDGE');
  const director = envString('PARACOSM_MODEL_DIRECTOR');
  const agentReactions = envString('PARACOSM_MODEL_AGENT_REACTIONS');
  if (commander) models.commander = commander;
  if (departments) models.departments = departments;
  if (judge) models.judge = judge;
  if (director) models.director = director;
  if (agentReactions) models.agentReactions = agentReactions;

  return {
    provider,
    baseUrl: envString('PARACOSM_BASE_URL'),
    compilerProvider,
    costPreset,
    models: Object.keys(models).length > 0 ? models : undefined,
    compilerModel: envString('PARACOSM_COMPILER_MODEL'),
  };
}

/**
 * Create a Paracosm client with pinned defaults. Env vars are read once
 * at construction; subsequent `process.env` mutations won't retrigger.
 *
 * @example
 * ```typescript
 * import { createParacosmClient } from 'paracosm';
 *
 * const client = createParacosmClient({
 *   provider: 'openai',
 *   costPreset: 'economy',
 *   models: { departments: 'gpt-6.2-sol' },  // pin only departments to flagship
 * });
 *
 * const scenario = await client.compileScenario(worldJson);
 * const out = await client.runSimulation(leader, [], { maxTurns: 6, seed: 42 });
 *
 * // Per-call override wins over client defaults:
 * const quality = await client.runSimulation(leader, [], {
 *   maxTurns: 8, seed: 42,
 *   costPreset: 'quality',  // promote this one run to flagship
 * });
 * ```
 *
 * @example Env-driven (zero-code config for hosting / CI):
 * ```bash
 * PARACOSM_PROVIDER=anthropic \
 * PARACOSM_COST_PRESET=economy \
 * PARACOSM_MODEL_DEPARTMENTS=claude-sonnet-5-5 \
 *   node my-runner.js
 * ```
 * ```typescript
 * const client = createParacosmClient();  // no args — reads from env
 * ```
 */
export function createParacosmClient(options: ParacosmClientOptions = {}): ParacosmClient {
  const fromEnv = readEnvClientOptions();

  // Explicit args win over env; env wins over the built-in library
  // defaults further down the call chain (DEFAULT_MODELS / DEMO_MODELS).
  const provider = options.provider ?? fromEnv.provider;
  const costPreset = options.costPreset ?? fromEnv.costPreset;
  const mergedModels: Partial<SimulationModelConfig> = {
    ...fromEnv.models,
    ...options.models,
  };
  const compilerProvider = options.compilerProvider
    ?? fromEnv.compilerProvider
    ?? provider;
  const compilerModel = options.compilerModel ?? fromEnv.compilerModel;
  const baseUrl = options.baseUrl ?? fromEnv.baseUrl;
  const withBaseUrl = <T extends { baseUrl?: string }>(opts: T): T =>
    opts.baseUrl || !baseUrl ? opts : { ...opts, baseUrl };

  const hasClientModels = Object.keys(mergedModels).length > 0;
  /**
   * A call's role models: the client's pins, then the call's shared model
   * over every role, then the roles the call names. A call with neither
   * keeps the client's pins; with no pins either, the preset decides.
   */
  const callModels = (
    shared: string | undefined,
    own: Partial<SimulationModelConfig> | undefined,
  ): Partial<SimulationModelConfig> | undefined => {
    if (!hasClientModels && !shared && !own) return undefined;
    return { ...mergedModels, ...modelsWithDefault(shared, own) };
  };

  return {
    runSimulation: (leader, keyPersonnel, opts = {}) => runSimulation(leader, keyPersonnel, {
      ...withBaseUrl(opts),
      provider: opts.provider ?? provider,
      costPreset: opts.costPreset ?? costPreset,
      // Per-role merge so caller's override only stomps the role(s)
      // they specified, not the whole client pin; a shared `model` on the
      // call covers every role the call does not name.
      models: callModels(opts.model, opts.models),
    }),
    runBatch: (config) => runBatch({
      ...withBaseUrl(config),
      provider: config.provider ?? provider,
      costPreset: config.costPreset ?? costPreset,
      models: callModels(config.model, config.models),
    }),
    compileScenario: (scenarioJson, opts = {}) => compileScenario(scenarioJson, {
      ...withBaseUrl(opts),
      provider: opts.provider ?? compilerProvider,
      model: opts.model ?? compilerModel,
    }),
  };
}
