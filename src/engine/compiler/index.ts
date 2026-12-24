/**
 * Paracosm Scenario Compiler.
 *
 * Takes a canonical scenario JSON draft (the data portion of a ScenarioPackage)
 * and generates all runtime hooks via LLM calls. Natural-language prompts,
 * briefs, and URLs enter today through CompileOptions.seedText / seedUrl,
 * which ground the draft before hook generation. A prompt-only authoring API
 * should be a wrapper that first emits this same JSON contract, then calls this
 * compiler.
 *
 * @example
 * ```typescript
 * import { compileScenario } from 'paracosm/compiler';
 * import { run } from 'paracosm';
 *
 * // Defaults to OpenAI (gpt-6.1-terra). Pass provider: 'anthropic' to switch.
 * const scenario = await compileScenario(submarineJson);
 *
 * const result = await run('Mars colony at year 2043', { scenario });
 * console.log(result.totalTurns, result.cost.totalCostUSD);
 * ```
 *
 * @module paracosm/compiler
 */

import type { ScenarioPackage, ScenarioHooks, LlmProvider } from '../types.js';
import type { CompileOptions, GenerateTextFn } from './types.js';
import { CompileStoppedError } from './types.js';
import { resolveProviderWithFallback } from '../provider/resolver.js';
import { resolveProviderFromCredentials } from '../provider/credentials.js';
import { apiKeyFor, assertTextProvider, localCallLimits, ownEntry, providerCallOptions, providerFacts, searchesByDefault, type LocalCallLimits, type ProviderCall } from '../provider/providers.js';
import { replyEffort } from '../provider/reply-effort.js';
import { checkLocalModels } from '../provider/local-check.js';
import {
  COMPILE_SCHEMA_VERSION,
  cachedHooksModel,
  readCache,
  writeCache,
  readSeedBundleCache,
  writeSeedBundleCache,
  seedSignature,
} from './cache.js';
import { HOOK_NAMES, recordHookSources, type CompiledHookSources, type HookName } from './hook-sources.js';
import { generateProgressionHook, parseResponse as parseProgression } from './generate-progression.js';
import { generateDirectorInstructions } from './generate-director.js';
import { generateMilestones, parseMilestones, writtenMilestones } from './generate-milestones.js';
import { generateFingerprintHook, parseResponse as parseFingerprint } from './generate-fingerprint.js';
import { generatePoliticsHook, parseResponse as parsePolitics } from './generate-politics.js';
import { generateReactionContextHook, parseResponse as parseReactions } from './generate-reactions.js';
import { ingestSeed, ingestFromUrl } from './seed-ingestion.js';
import { generateDepartmentPromptHook, parseResponse as parsePrompts } from './generate-prompts.js';
import { validateHookCode } from './sandbox-runner.js';
import { removedBuiltInNamedIn } from './own-context.js';
import type { MilestoneEventDef } from '../types.js';

export type { CompileOptions, GenerateTextFn };
export type { CompileMilestone, CompileStepStatus, SeedSearchProgress } from './types.js';
export { CompileStoppedError };
export type { CompiledHookSources } from './hook-sources.js';
export { ingestSeed, ingestFromUrl } from './seed-ingestion.js';
export type { SeedIngestionOptions } from './seed-ingestion.js';

/**
 * Build a default generateText function using AgentOS. Accepts both the
 * legacy string form (no cache) and the cache-aware `{ system, prompt }`
 * form used by the schema/code/prose wrappers. Every call carries the
 * compile's provider, key, address and fallback chain (`call`): no fallback
 * to another provider on an explicit key, for a provider that does not fall
 * back (a local model among them), or when the compile stays on its
 * provider (`stayOnProvider`, the hosted demo).
 */
async function buildDefaultGenerateText(call: ProviderCall, model: string, limits: LocalCallLimits | undefined): Promise<GenerateTextFn> {
  const { generateText } = await import('@framers/agentos');
  const effort = replyEffort(call.provider, model);
  const write: GenerateTextFn = async (promptOrOptions) => {
    if (typeof promptOrOptions === 'string') {
      const r = await generateText({ ...call, ...limits, model, ...effort, prompt: promptOrOptions });
      return r.text;
    }
    const r = await generateText({
      ...call,
      ...limits,
      model,
      ...effort,
      system: promptOrOptions.system,
      prompt: promptOrOptions.prompt,
      maxTokens: promptOrOptions.maxTokens,
    });
    return r.text;
  };
  return limits ? oneAtATime(write, limits.abortSignal) : write;
}

/**
 * `write` one call at a time, in the order asked, for a compile on a model
 * on this machine. A compile asks for its seven parts side by side, and
 * Ollama answers one request at a time by default: the others would wait in
 * its queue, each using up its own time limit there. Once a call fails the
 * compile has failed, so no later one is sent. A call the compile's stop
 * ended rejects as the compile does.
 */
function oneAtATime(write: GenerateTextFn, stop: AbortSignal | undefined): GenerateTextFn {
  let queue: Promise<unknown> = Promise.resolve();
  return (promptOrOptions) => {
    const answer = queue.then(() => {
      if (stop?.aborted) throw new CompileStoppedError();
      return write(promptOrOptions);
    }).catch((err: unknown) => {
      throw stop?.aborted ? new CompileStoppedError() : err;
    });
    queue = answer;
    // The caller reads the failure from its own call; the queue's copy of it
    // is handed to the next call.
    queue.catch(() => undefined);
    return answer;
  };
}

/**
 * The model a compile on `provider` writes its hooks with when none is
 * named: Paracosm's pick for the two providers it has tuned the compile on,
 * else AgentOS's default text model for the provider.
 */
const TUNED_COMPILE_MODELS: Readonly<Partial<Record<LlmProvider, string>>> = {
  openai: 'gpt-6.1-terra',
  anthropic: 'claude-sonnet-5-5',
};

/** The model a compile on `provider` uses when it names none. */
export function defaultCompileModel(provider: LlmProvider): string | undefined {
  return ownEntry(TUNED_COMPILE_MODELS, provider) ?? providerFacts(provider).defaultModel;
}

/** Where a compile's model calls go. */
export interface CompileRouting {
  /** The provider the compile runs on. */
  provider: LlmProvider;
  /** The provider the options asked for. */
  requested: LlmProvider;
  /** True when the compile moved to another provider for want of a key. */
  fellBack: boolean;
  /** The model the hooks are written with. */
  model: string;
  /** The provider, key, address and fallback chain each call carries. */
  call: ProviderCall;
}

/**
 * Resolve the provider, model, key and address a compile calls, before any
 * call. A lone OpenAI or Anthropic key picks between those two; a requested
 * provider other than those two is kept. A provider that needs a key and
 * has none in the options or the environment moves to OpenAI or Anthropic
 * when it is one of those two and the other has a key (with that
 * provider's default model), else throws `ProviderKeyMissingError`. A
 * provider that needs no key (Ollama) is never moved.
 *
 * @param env - The environment keys and addresses are read from. Default `process.env`.
 * @param silent - Leave out the warning line a move to another provider prints.
 * @throws UnknownProviderError when the provider is none the installed AgentOS registers.
 * @throws ProviderKeyMissingError when no provider the compile may use has a key.
 * @throws Error when the provider has no default model and the options name none.
 */
export function resolveCompileRouting(
  options: Pick<CompileOptions, 'provider' | 'model' | 'apiKey' | 'anthropicKey' | 'baseUrl' | 'stayOnProvider' | 'generateText'>,
  env: NodeJS.ProcessEnv | undefined = typeof process !== 'undefined' ? process.env : undefined,
  silent = false,
): CompileRouting {
  const requested = resolveProviderFromCredentials(options.provider, options, 'openai');
  // A compile with a text function of its own names its provider as a label;
  // any other must name one the installed AgentOS registers.
  if (!options.generateText) assertTextProvider(requested);
  const resolved = options.generateText
    ? { provider: requested, fellBack: false, requested }
    : resolveProviderWithFallback(requested, { apiKey: apiKeyFor(requested, options), stayOnProvider: options.stayOnProvider, env, silent });
  const provider = resolved.provider;
  // When fallback kicked in, the caller's model (if any) was chosen for
  // the requested provider and will not work on the fallback: the
  // fallback provider's default model is used instead.
  const model = resolved.fellBack
    ? defaultCompileModel(provider)
    : (options.model ?? defaultCompileModel(provider));
  if (!model) {
    throw new Error(`Name a model for provider '${provider}': AgentOS has no default text model for it. Pass { model } on the compile options.`);
  }
  // The address the caller named is the requested provider's: a compile
  // that moved to another provider sends nothing to it.
  const callOptions = resolved.fellBack ? { ...options, baseUrl: undefined } : options;
  return { provider, requested: resolved.requested, fellBack: resolved.fellBack, model, call: providerCallOptions(provider, callOptions, env) };
}

/**
 * The text function of a restore. It calls no model and answers every
 * request with nothing, so a hook the restore's sources do not hold, or
 * hold in a form the hook runner refuses, gets its generator's own
 * fallback, as it did in the compile whose model calls for it failed.
 */
const callsNoModel: GenerateTextFn = async () => '';

/** What a restore's log line says it does with a saved hook the hook runner refuses. */
const RESTORE_KEEPS_FALLBACK = "the restore keeps the compiler's fallback for it";

/**
 * Where a restore takes its hooks from, and the only place it takes them
 * from: the saved sources, when they were generated under the current
 * compile schema version, a record that names no hook included (a compile
 * that kept every hook on its fallback); else the hooks the disk cache
 * holds for this exact scenario JSON, under the model that wrote them,
 * when one or more of them restores. Null otherwise, and the scenario is
 * compiled. Sources of an older schema version are not used: raising the
 * version generates the hooks again.
 */
function restoreFrom(
  json: Record<string, unknown>,
  saved: CompiledHookSources | undefined,
  cache: boolean,
  cacheDir: string,
): { model: string; saved: Partial<Record<HookName, string>> } | null {
  if (saved && saved.schemaVersion === COMPILE_SCHEMA_VERSION) {
    return { model: saved.model, saved: saved.hooks };
  }
  const cachedModel = cache ? cachedHooksModel(json, cacheDir) : null;
  if (cachedModel === null) return null;
  const cached: Partial<Record<HookName, string>> = {};
  for (const hookName of HOOK_NAMES) {
    const source = readCache(json, hookName, cachedModel, cacheDir);
    if (source !== null) cached[hookName] = source;
  }
  // A cache whose hook files hold nothing the compiler can restore (empty
  // files, or hooks the runner refuses) is no restore: the scenario is
  // compiled, as it would be with no cache at all.
  const restorable = HOOK_NAMES.some(hookName => {
    const source = cached[hookName];
    return source !== undefined && restoreHookFromCache(hookName, source, null) !== null;
  });
  return restorable ? { model: cachedModel, saved: cached } : null;
}

/**
 * Derive a runId-friendly shortName from a scenario id when the seed
 * draft did not supply one. Trims to 24 chars so the resulting runId
 * (`${shortName}-${actor-slug}-${epoch}`) stays under ~80 chars in the
 * Library gallery. Falls back to `'compiled'` only if the id itself
 * is empty or non-string — in which case the runId is the only place
 * that signals "this came from compile-from-seed".
 */
function deriveShortName(rawId: unknown, override: string | undefined): string {
  if (typeof override === 'string' && override.trim() && override !== 'compiled') {
    return override;
  }
  const id = typeof rawId === 'string' ? rawId : '';
  const slug = id.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug) return 'compiled';
  return slug.slice(0, 24);
}

/** The hooks whose cached text is code the hook runner evaluates. */
const CODE_HOOKS: ReadonlySet<string> = new Set(['progression', 'prompts', 'fingerprint', 'politics', 'reactions']);

/**
 * Why a cached code hook is not restored, or null.
 *
 * Two checks, neither of which runs the hook:
 *
 * - The runner's own (`validateHookCode`), which it applies at every call,
 *   so a hook it refuses fails every call of every run.
 * - Whether the hook names a built-in its context does not hold
 *   (`removedBuiltInNamedIn`, read from the context itself), such as a
 *   typed array or `Promise`. Such a hook loads and then throws at the
 *   call that reaches the name, and no caller of a hook catches that.
 *
 * The disk cache keeps the text an earlier build accepted, under a key
 * that holds the scenario JSON and `COMPILE_SCHEMA_VERSION` only, so a
 * change to the runner's rules or to what its context holds does not
 * empty it. Checking each cached hook here, and generating again only the
 * ones refused, keeps a compiled scenario's other hooks with no model
 * call; raising the schema version would generate every hook of every
 * compiled scenario again, at the next compile or the server's boot. A
 * restore (`CompileOptions.restore`) calls no model: it checks its saved
 * hooks the same way and keeps the compiler's fallback for each one
 * refused.
 */
function cachedHookRefusal(hookName: string, source: string): string | null {
  if (!CODE_HOOKS.has(hookName)) return null;
  try {
    validateHookCode(source.trim());
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
  const removed = removedBuiltInNamedIn(source);
  return removed === null ? null : `it names ${removed}, which the hook's context does not hold`;
}

/**
 * Restore a hook from cached or saved source text. Returns the hook
 * assignment, or null if the hook runner refuses it or it does not parse.
 * A refusal is logged with `whenRefused`, what the caller does next; null
 * logs nothing.
 */
function restoreHookFromCache(
  hookName: string,
  source: string,
  whenRefused: string | null = 'generating it again',
): Partial<ScenarioHooks> | null {
  const refusal = cachedHookRefusal(hookName, source);
  if (refusal !== null) {
    if (whenRefused !== null) {
      console.warn(`[compile] the cached ${hookName} hook is not restored, the hook runner refuses it (${refusal}); ${whenRefused}`);
    }
    return null;
  }
  try {
    switch (hookName) {
      case 'progression': {
        const fn = parseProgression(source);
        return fn ? { progressionHook: fn } : null;
      }
      case 'director': {
        const cleaned = source.trim();
        return cleaned.length > 50 ? { directorInstructions: () => cleaned } : null;
      }
      case 'prompts': {
        const fn = parsePrompts(source);
        return fn ? { departmentPromptHook: fn } : null;
      }
      case 'milestones': {
        const result = parseMilestones(source);
        if (!result) return null;
        const [founding, legacy] = result;
        return {
          getMilestoneEvent: (turn: number, maxTurns: number): MilestoneEventDef | null => {
            if (turn === 1) return founding;
            if (turn === maxTurns) return legacy;
            return null;
          },
        };
      }
      case 'fingerprint': {
        const fn = parseFingerprint(source);
        return fn ? { fingerprintHook: fn } : null;
      }
      case 'politics': {
        const fn = parsePolitics(source);
        return fn ? { politicsHook: fn } : null;
      }
      case 'reactions': {
        const fn = parseReactions(source);
        return fn ? { reactionContextHook: fn } : null;
      }
      default:
        return null;
    }
  } catch {
    return null;
  }
}

/**
 * Compile a scenario JSON draft into a complete ScenarioPackage with generated hooks.
 *
 * @param scenarioJson - Canonical world draft (labels, departments, metrics, effects, etc.)
 * @param options - Compiler options (provider, model, cache settings, seed text / URL grounding)
 * @returns A complete ScenarioPackage ready for `WorldModel.fromScenario(...).simulate()`
 */
export async function compileScenario(
  scenarioJson: Record<string, unknown>,
  options: CompileOptions = {},
): Promise<ScenarioPackage> {
  const {
    // Default to OpenAI since OPENAI_API_KEY is the more commonly set
    // one, and runSimulation already defaults to openai. Swap with
    // provider: 'anthropic' + model: 'claude-sonnet-5-5' when desired.
    model: requestedModel,
    cache = true,
    cacheDir = '.paracosm/cache',
    onProgress,
  } = options;

  const json = scenarioJson as Record<string, any>;

  // A restore of a saved compiled scenario (`options.restore`) rebuilds the
  // hooks from its saved sources, or from the disk cache, under the model
  // that generated them: no provider is resolved and no model is called, so
  // a host restores it whatever keys it holds. With no saved sources of the
  // current schema version and no cached hook that restores, the scenario
  // compiles as the other options say.
  const restoring = options.restore
    ? restoreFrom(json, options.restore.hookSources, cache, cacheDir)
    : null;

  let model: string;
  let genText: GenerateTextFn;
  // The provider the compile's calls go to; undefined for a restore, which calls none.
  let routedProvider: string | undefined;
  if (restoring) {
    model = restoring.model;
    genText = callsNoModel;
  } else {
    // Preflight: if the requested provider has no API key in env, fall
    // through to another supported provider that does. This turns the
    // silent retry-forever failure mode (seen on the landing-page example
    // when ANTHROPIC_API_KEY was not set) into either a clean fallback
    // or a loud ProviderKeyMissingError at the top of the run.
    const routing = resolveCompileRouting(options);
    model = routing.model;
    routedProvider = routing.provider;
    if (routing.fellBack && requestedModel && requestedModel !== model) {
      console.warn(
        `[paracosm] Requested model '${requestedModel}' was for provider '${routing.requested}'; ` +
        `using '${model}' on the fallback provider '${routing.provider}'.`,
      );
    }
    // A model on this machine is checked before the first call: a stopped
    // server or a model not pulled ends the compile here, with the message
    // that says what to do.
    if (!options.generateText) {
      await checkLocalModels(routing.provider, routing.call.baseUrl, [model]);
    }

    genText = options.generateText ?? await buildDefaultGenerateText(routing.call, model, localCallLimits(routing.provider, options));
  }
  const hooks: ScenarioHooks = {};
  // The source of each hook restored or generated here (never a fallback's),
  // recorded with the scenario so the server's writer can save them.
  const sources: Partial<Record<HookName, string>> = {};

  // Generate each hook in parallel, using cache when available.
  //
  // Hooks are independent — each reads from the same `json` and
  // `genText` but mutates a different field of the `hooks` object —
  // so we fan out with Promise.all instead of awaiting them in series.
  // Serial generation was costing ~210s (7 hooks × ~30s) on top of the
  // ~30s draft call; parallel cuts the wall-clock to roughly the
  // slowest single hook.
  //
  // Cache writes skip `result.fromFallback === true` so a failed
  // generation (key exhaustion, transient LLM error) does not poison
  // future compiles with the fallback's no-op source. The runtime path
  // still gets the fallback hook for THIS run; the disk cache stays
  // empty so the next compile retries against the LLM. Prior bug:
  // `'// No-op: generation failed'` was cached for `progression`, then
  // crashed the sandbox at parse on every subsequent simulate.
  const reportMilestones = (source: string) => {
    if (!options.onMilestone) return;
    const pair = parseMilestones(source);
    if (!pair) return;
    for (const milestone of writtenMilestones(pair, json.setup?.defaultTurns ?? 8)) {
      options.onMilestone(milestone);
    }
  };

  await Promise.all(HOOK_NAMES.map(async (hookName) => {
    // A restore takes the hook from its saved source alone, checked as a
    // cached source is (`restoreHookFromCache`); a hook it does not hold,
    // or holds in a form the runner refuses, keeps the compiler's fallback.
    const savedSource = restoring?.saved[hookName];
    if (savedSource !== undefined) {
      const restored = restoreHookFromCache(hookName, savedSource, RESTORE_KEEPS_FALLBACK);
      if (restored) {
        onProgress?.(hookName, 'cached');
        Object.assign(hooks, restored);
        sources[hookName] = savedSource;
        if (hookName === 'milestones') reportMilestones(savedSource);
        return;
      }
    }

    // Try to restore from cache first.
    //
    // `restoreHookFromCache` validates the cached source via the same
    // `parseResponse` used after a fresh LLM call, so a corrupted cache
    // entry (older builds wrote comment-only fallbacks) returns null
    // and falls through to regeneration instead of returning a closure
    // that fails at simulate-time. It also refuses a code hook the hook
    // runner refuses, or one that names a built-in the runner's context
    // does not hold (`cachedHookRefusal`), so only that hook is generated
    // again and the scenario's other cached hooks are kept. A restore read
    // the cache already, when it restores from it (`restoreFrom`).
    if (cache && !restoring) {
      const cached = readCache(json, hookName, model, cacheDir);
      if (cached !== null) {
        const restored = restoreHookFromCache(hookName, cached);
        if (restored) {
          onProgress?.(hookName, 'cached');
          Object.assign(hooks, restored);
          sources[hookName] = cached;
          if (hookName === 'milestones') reportMilestones(cached);
          return;
        }
      }
    }

    // A stopped compile writes no further part.
    if (options.signal?.aborted) throw new CompileStoppedError();
    onProgress?.(hookName, 'generating');
    // A generated source is kept, and cached, unless it is the fallback's.
    // The parts are written side by side, so a stop finds each of them at
    // work: an answer that arrives after it is neither kept nor cached.
    let fellBack = false;
    const keep = (result: { source: string; fromFallback: boolean }): void => {
      if (options.signal?.aborted) throw new CompileStoppedError();
      fellBack = result.fromFallback;
      if (fellBack) return;
      sources[hookName] = result.source;
      if (cache) writeCache(json, hookName, result.source, model, cacheDir);
    };

    switch (hookName) {
      case 'progression': {
        const result = await generateProgressionHook(json, genText, { telemetry: options.telemetry });
        hooks.progressionHook = result.hook;
        keep(result);
        break;
      }
      case 'director': {
        const result = await generateDirectorInstructions(json, genText, { telemetry: options.telemetry });
        hooks.directorInstructions = result.hook;
        keep(result);
        break;
      }
      case 'prompts': {
        const result = await generateDepartmentPromptHook(json, genText, { telemetry: options.telemetry });
        hooks.departmentPromptHook = result.hook;
        keep(result);
        break;
      }
      case 'milestones': {
        const result = await generateMilestones(json, genText, { telemetry: options.telemetry });
        hooks.getMilestoneEvent = result.hook;
        keep(result);
        if (!result.fromFallback) reportMilestones(result.source);
        break;
      }
      case 'fingerprint': {
        const result = await generateFingerprintHook(json, genText, { telemetry: options.telemetry });
        hooks.fingerprintHook = result.hook;
        keep(result);
        break;
      }
      case 'politics': {
        const result = await generatePoliticsHook(json, genText, { telemetry: options.telemetry });
        hooks.politicsHook = result.hook;
        keep(result);
        break;
      }
      case 'reactions': {
        const result = await generateReactionContextHook(json, genText, { telemetry: options.telemetry });
        hooks.reactionContextHook = result.hook;
        keep(result);
        break;
      }
    }

    onProgress?.(hookName, fellBack ? 'fallback' : 'done');
  }));

  // Seed ingestion: enrich knowledge bundle from document or URL.
  // Cached on disk by seed signature (text/URL + maxSearches + webSearch flag)
  // so re-running a compile with the same seed never re-fetches pages or
  // re-runs the extraction LLM call.
  // A restore reads no seed: the saved scenario's knowledge is in its JSON.
  let knowledge = json.knowledge ?? { topics: {}, categoryMapping: {} };
  // A stopped compile reads no seed.
  if (options.signal?.aborted) throw new CompileStoppedError();
  if (!restoring && (options.seedUrl || options.seedText)) {
    // A compile on a model on this machine searches the web only when its
    // caller turns search on: the brief's search queries are the brief's
    // words, and nothing leaves the machine by default. Elsewhere the
    // default stays on.
    const seedWebSearch = options.webSearch ?? (routedProvider !== undefined && !searchesByDefault(routedProvider) ? false : undefined);
    const sig = seedSignature({
      seedText: options.seedText,
      seedUrl: options.seedUrl,
      webSearch: seedWebSearch,
      maxSearches: options.maxSearches,
    });

    let seedBundle: Awaited<ReturnType<typeof ingestSeed>> | null = null;
    if (cache) {
      const cached = readSeedBundleCache(json, sig, cacheDir);
      if (holdsFacts(cached)) {
        onProgress?.('seed-ingestion', 'cached');
        seedBundle = cached;
      }
    }

    if (!seedBundle) {
      onProgress?.('seed-ingestion', 'generating');
      const ingestOpts = {
        generateText: genText,
        webSearch: seedWebSearch ?? true,
        maxSearches: options.maxSearches ?? 5,
        serperKey: options.serperKey,
        firecrawlKey: options.firecrawlKey,
        tavilyKey: options.tavilyKey,
        braveKey: options.braveKey,
        cohereKey: options.cohereKey,
        readSeedUrl: options.readSeedUrl,
        seedSearch: options.seedSearch,
        onSearchProgress: options.onSearchProgress,
        onProgress: (step: string, status: 'start' | 'done') =>
          onProgress?.(`seed-${step}`, status === 'start' ? 'generating' : 'done'),
      };
      const seedTextGiven = options.seedText?.trim() ? options.seedText : undefined;
      if (options.seedUrl && seedTextGiven) {
        // A seed text that came with its URL: the page is read for the
        // extraction, and when it cannot be read (a refused address, a
        // status outside 2xx, a timeout) the text in hand is read instead.
        // One line says so; the compile goes on.
        try {
          seedBundle = await ingestFromUrl(options.seedUrl, ingestOpts);
        } catch {
          console.log('  [seed] Could not read the source page. Reading the supplied text instead.');
          seedBundle = await ingestSeed(seedTextGiven, ingestOpts);
        }
      } else {
        seedBundle = options.seedUrl
          ? await ingestFromUrl(options.seedUrl, ingestOpts)
          : await ingestSeed(options.seedText!, ingestOpts);
      }
      // A seed read to its end after a stop is not kept either.
      if (options.signal?.aborted) throw new CompileStoppedError();
      if (cache && holdsFacts(seedBundle)) writeSeedBundleCache(json, sig, seedBundle, cacheDir);
      onProgress?.('seed-ingestion', 'done');
    }

    knowledge = mergeKnowledgeBundles(knowledge, seedBundle);
  }

  // Build world schema from metrics if not already structured
  const world = json.world ?? {
    metrics: {},
    capacities: {},
    statuses: {},
    politics: {},
    environment: {},
  };

  // Build effects array
  const effects = Array.isArray(json.effects)
    ? json.effects
    : json.effects && typeof json.effects === 'object'
      ? [{ id: 'category_effects', type: 'category_outcome', label: 'Category Outcome Effects', categoryDefaults: json.effects }]
      : [];

  // Build UI definition. ScenarioUiDefinition has six required fields
  // (engine/types.ts:173); spreading `json.ui ?? {}` alone leaves any
  // omitted field undefined, which crashes downstream consumers (the
  // dashboard's REPORTS tab does `for (const x of ui.reportSections)`
  // and unmounts the tab bar on undefined). Default each field to a
  // benign value so any `compileScenario` caller — including the
  // schema-light `compileFromSeed` path — gets a consumable shape.
  const ui = {
    headerMetrics: [] as Array<{ id: string; format: 'number' | 'percent' | 'currency' | 'duration' }>,
    tooltipFields: [] as string[],
    reportSections: ['crisis', 'departments', 'decision', 'outcome'] as Array<'crisis' | 'departments' | 'decision' | 'outcome' | 'quotes' | 'causality'>,
    departmentIcons: {} as Record<string, string>,
    setupSections: ['actors', 'departments', 'models'] as Array<'actors' | 'personnel' | 'resources' | 'departments' | 'events' | 'models' | 'advanced'>,
    ...(json.ui ?? {}),
    eventRenderers: Object.fromEntries(
      (json.events ?? []).map((e: any) => [e.id, { icon: e.icon, color: e.color }])
    ),
  };

  const scenario = {
    id: json.id ?? 'compiled-scenario',
    version: json.version ?? '1.0.0',
    engineArchetype: json.engineArchetype ?? 'closed_turn_based_settlement',
    // Labels: spread explicit values over benign defaults so a seed
    // draft that lacks `actorNoun` / `actorNounPlural` (or any other
    // optional noun) gets sensible UI fallbacks instead of leaving
    // dashboard fields undefined.
    //
    // `shortName` falls back to a derivative of the scenario id rather
    // than the literal 'compiled' so RunRecord runIds read as
    // `glp1-alzheimers-offlabel-trial-the-engineer-...` instead of
    // `compiled-the-engineer-...` for compile-from-seed scenarios.
    // Cap at 24 chars so the full runId stays under 80 in the Library
    // gallery.
    labels: {
      name: 'Compiled Scenario',
      shortName: deriveShortName(json.id, json.labels?.shortName),
      populationNoun: 'members',
      settlementNoun: 'settlement',
      currency: 'credits',
      actorNoun: 'actor',
      actorNounPlural: 'actors',
      ...(json.labels ?? {}),
    },
    theme: json.theme ?? { primaryColor: '#6366f1', accentColor: '#818cf8', cssVariables: {} },
    setup: json.setup ?? { defaultTurns: 8, defaultSeed: 100, defaultStartTime: 2040, defaultPopulation: 50, configurableSections: ['actors', 'departments', 'models'] },
    world,
    departments: json.departments ?? [],
    metrics: json.metrics ?? [],
    events: json.events ?? [],
    effects,
    ui,
    knowledge,
    policies: json.policies ?? {
      toolForging: { enabled: true },
      liveSearch: { enabled: false, mode: 'off' as const },
      bulletin: { enabled: true },
      characterChat: { enabled: true },
      sandbox: { timeoutMs: 10000, memoryMB: 128 },
    },
    presets: json.presets ?? [],
    hooks,
  } as ScenarioPackage;
  recordHookSources(hooks, { schemaVersion: COMPILE_SCHEMA_VERSION, model, hooks: sources });
  return scenario;
}

/**
 * Whether a brief's reading holds a fact, from the brief or from the web. One
 * with none (a model that answered `{}`, or topic names alone) is never kept:
 * the cache does not name the model, and the next compile may read more.
 */
function holdsFacts(bundle: unknown): bundle is Awaited<ReturnType<typeof ingestSeed>> {
  const topics = (bundle as { topics?: Record<string, { canonicalFacts?: unknown[] }> } | null)?.topics;
  return !!topics && Object.values(topics).some(topic => (topic?.canonicalFacts?.length ?? 0) > 0);
}

/** Merge two knowledge bundles, combining topics and category mappings. */
function mergeKnowledgeBundles(
  base: { topics: Record<string, any>; categoryMapping: Record<string, string[]> },
  overlay: { topics: Record<string, any>; categoryMapping: Record<string, string[]> },
): { topics: Record<string, any>; categoryMapping: Record<string, string[]> } {
  const topics = { ...base.topics };
  for (const [key, topic] of Object.entries(overlay.topics)) {
    if (topics[key]) {
      // Merge citations into existing topic
      topics[key] = {
        ...topics[key],
        canonicalFacts: [...(topics[key].canonicalFacts || []), ...(topic.canonicalFacts || [])],
        counterpoints: [...(topics[key].counterpoints || []), ...(topic.counterpoints || [])],
      };
    } else {
      topics[key] = topic;
    }
  }

  const categoryMapping = { ...base.categoryMapping };
  for (const [cat, topicIds] of Object.entries(overlay.categoryMapping)) {
    categoryMapping[cat] = [...new Set([...(categoryMapping[cat] || []), ...topicIds])];
  }

  return { topics, categoryMapping };
}
