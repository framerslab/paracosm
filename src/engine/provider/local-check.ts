/**
 * The check a compile and a run make before their first call to a model on
 * this machine: that the local server answers, and that it holds every
 * model the call names. Each failure stops the work before any model call,
 * with a message that says what to do:
 *
 * - "Can't reach Ollama at http://localhost:11434. Start it with `ollama serve`."
 * - "Model qwen2.5:14b isn't on this machine. Run `ollama pull qwen2.5:14b`."
 *
 * Only Ollama is checked: it lists its models at `GET /api/tags`
 * (https://github.com/ollama/ollama/blob/main/docs/api.md#list-local-models).
 * Any other provider passes unchecked, and its first call reports its own
 * error.
 *
 * @module paracosm/engine/provider/local-check
 */
import type { LlmProvider } from '../types.js';

/** Why a model on this machine cannot be used. */
export type LocalModelProblem = 'unreachable' | 'missing';

/**
 * Thrown before any model call when a local model server does not answer
 * (`code: 'PARACOSM_LOCAL_MODEL_UNREACHABLE'`) or does not hold a model the
 * work names (`code: 'PARACOSM_LOCAL_MODEL_MISSING'`). The message is the
 * one a person reads.
 */
export class LocalModelUnavailableError extends Error {
  readonly code: 'PARACOSM_LOCAL_MODEL_UNREACHABLE' | 'PARACOSM_LOCAL_MODEL_MISSING';
  readonly problem: LocalModelProblem;
  readonly provider: LlmProvider;
  readonly baseUrl: string;
  /** The model that is not on the machine, for `problem: 'missing'`. */
  readonly model?: string;
  constructor(problem: LocalModelProblem, provider: LlmProvider, baseUrl: string, model?: string, options?: { cause?: unknown }) {
    super(
      problem === 'unreachable'
        ? `Can't reach Ollama at ${baseUrl}. Start it with \`ollama serve\`.`
        : `Model ${model} isn't on this machine. Run \`ollama pull ${model}\`.`,
      options,
    );
    this.name = 'LocalModelUnavailableError';
    this.code = problem === 'unreachable' ? 'PARACOSM_LOCAL_MODEL_UNREACHABLE' : 'PARACOSM_LOCAL_MODEL_MISSING';
    this.problem = problem;
    this.provider = provider;
    this.baseUrl = baseUrl;
    if (model !== undefined) this.model = model;
  }
}

/** How long the check waits for the local server to answer. */
const CHECK_TIMEOUT_MS = 5000;

/**
 * The server's root, as Ollama serves its API under it: trailing slashes,
 * and a trailing `/v1` (its OpenAI-compatible path) or `/api`, removed.
 * AgentOS's Ollama provider reads the address the same way.
 */
export function ollamaRoot(baseUrl: string): string {
  const url = withoutTrailingSlashes(baseUrl.trim());
  for (const suffix of ['/v1', '/api']) {
    if (url.endsWith(suffix)) return url.slice(0, -suffix.length);
  }
  return url;
}

/**
 * `url` with every trailing `/` removed. A loop from the end, in linear
 * time: a pattern such as `/\/+$/` tries each run of slashes from each
 * of its positions, which grows with the square of a long run.
 */
export function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 0x2f) end -= 1;
  return url.slice(0, end);
}

/** True when the names Ollama lists hold `model`: `llama3.2` is `llama3.2:latest`. */
function listed(names: ReadonlySet<string>, model: string): boolean {
  const bare = model.endsWith(':latest') ? model.slice(0, -':latest'.length) : model;
  return names.has(model) || names.has(bare) || names.has(`${bare}:latest`);
}

/**
 * Check that the local model server for `provider` at `baseUrl` answers and
 * holds each of `models`. Resolves for a provider that is not checked.
 *
 * @throws LocalModelUnavailableError when the server does not answer, or a model is not on it.
 */
export async function checkLocalModels(
  provider: LlmProvider,
  baseUrl: string | undefined,
  models: readonly string[],
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<void> {
  if (provider !== 'ollama' || !baseUrl) return;
  const root = ollamaRoot(baseUrl);
  let names: Set<string>;
  try {
    const response = await fetchImpl(`${root}/api/tags`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`GET /api/tags answered ${response.status}`);
    const body = await response.json() as { models?: Array<{ name?: unknown; model?: unknown }> };
    names = new Set((body.models ?? []).flatMap(m => [m.name, m.model]).filter((n): n is string => typeof n === 'string'));
  } catch (err) {
    throw new LocalModelUnavailableError('unreachable', provider, root, undefined, { cause: err });
  }
  for (const model of new Set(models.filter(m => typeof m === 'string' && m.length > 0))) {
    if (!listed(names, model)) throw new LocalModelUnavailableError('missing', provider, root, model);
  }
}
