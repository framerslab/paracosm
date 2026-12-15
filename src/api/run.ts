/**
 * Top-level v0.9 shortcuts. Wrap WorldModel.fromPrompt + quickstart so
 * the most common use case ("free-text brief → N runs") fits in one
 * line. For fork/replay/intervene workflows, callers pull the
 * `wm` handle out of the runMany result.
 *
 * @module paracosm/api/run
 */
import type { RunOptions, RunManyOptions, RunManyResult } from './types.js';
import type { LlmProvider, ScenarioPackage } from '../engine/types.js';
import type { RunArtifact } from '../engine/schema/types.js';
import { WorldModel } from '../runtime/world-model/index.js';

/**
 * Run one simulation from a prompt, URL, or pre-compiled scenario.
 * Returns the artifact directly. For fork/replay use `runMany` (which
 * exposes the WorldModel handle) or `WorldModel.fromPrompt` directly.
 *
 * @public
 */
export async function run(
  prompt: string | URL | ScenarioPackage,
  opts: RunOptions = {},
): Promise<RunArtifact> {
  // Internally still uses runMany so we get the same one-WM, one-compile
  // semantics; we just discard the wm handle and return the first artifact.
  // count must be >= 2 to satisfy WorldModel.quickstart's range, so we
  // request 2 and slice to the first artifact.
  const result = await runMany(prompt, { ...opts, count: 2 });
  return result.runs[0].artifact;
}

/**
 * Run N parallel simulations from a prompt, URL, or pre-compiled
 * scenario. Returns the WorldModel handle (so callers can fork after),
 * the compiled scenario (so callers don't recompile), and one
 * `{ actor, artifact }` per run.
 *
 * @public
 */
export async function runMany(
  prompt: string | URL | ScenarioPackage,
  opts: RunManyOptions = {},
): Promise<RunManyResult> {
  const wm = await resolveWorldModel(prompt, opts);
  const quickstartResult = await wm.quickstart({
    actorCount: opts.count ?? 3,
    seed: opts.seed,
    maxTurns: opts.maxTurns,
    captureSnapshots: opts.captureSnapshots ?? true,
    provider: providerOf(opts),
    ...(opts.model ? { model: opts.model } : {}),
    ...(opts.baseUrl ? { baseUrl: opts.baseUrl } : {}),
    ...(opts.requestTimeoutMs !== undefined ? { requestTimeoutMs: opts.requestTimeoutMs } : {}),
    ...(opts.signal ? { signal: opts.signal } : {}),
    // The leaders' call and each run take the key as the provider's own.
    ...(opts.apiKey ? { apiKey: opts.apiKey } : {}),
  });
  const runs = quickstartResult.actors.map((actor, i) => ({
    actor,
    artifact: quickstartResult.artifacts[i],
  }));
  return { scenario: quickstartResult.scenario, wm, runs };
}

/**
 * The provider a run names, else the documented default (Anthropic),
 * resolved once here so the compile, the leaders and the runs all go to
 * it: a key alone never moves one of them to another provider.
 */
function providerOf(opts: RunManyOptions): LlmProvider {
  return opts.provider ?? 'anthropic';
}

/**
 * The compile's model, address and key, the key in the field the provider
 * reads it from: Anthropic's in `anthropicKey`, any other in `apiKey`.
 *
 * @internal
 */
export function compileRouting(opts: RunManyOptions): { provider: LlmProvider; model?: string; baseUrl?: string; apiKey?: string; anthropicKey?: string } {
  const provider = providerOf(opts);
  return {
    provider,
    ...(opts.model ? { model: opts.model } : {}),
    ...(opts.baseUrl ? { baseUrl: opts.baseUrl } : {}),
    ...(opts.apiKey ? (provider === 'anthropic' ? { anthropicKey: opts.apiKey } : { apiKey: opts.apiKey }) : {}),
  };
}

async function resolveWorldModel(
  prompt: string | URL | ScenarioPackage,
  opts: RunManyOptions,
): Promise<WorldModel> {
  // The compile runs on the provider and model the run names, so a run on
  // a model on this machine compiles there too, and searches the web only
  // when the run says so (the compiler's default).
  const compile = {
    cacheDir: opts.cacheDir,
    ...compileRouting(opts),
    ...(opts.requestTimeoutMs !== undefined ? { requestTimeoutMs: opts.requestTimeoutMs } : {}),
    // A stop ends the compile, the leaders' call and the runs.
    ...(opts.signal ? { signal: opts.signal } : {}),
    ...(opts.webSearch !== undefined ? { webSearch: opts.webSearch } : {}),
  };
  if (typeof prompt === 'string') {
    return WorldModel.fromPrompt({ seedText: prompt }, compile);
  }
  if (prompt instanceof URL) {
    return WorldModel.fromPrompt({ seedText: '', sourceUrl: prompt.toString() }, compile);
  }
  // Pre-compiled scenario — synchronous factory.
  return WorldModel.fromScenario(prompt);
}
