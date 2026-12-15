/**
 * The check a compile and a run make before their first call to a model on
 * this machine: that the local server answers, and that it holds every
 * model the call names. Each failure stops the work before any model call,
 * with a message that says what to do:
 *
 * - "Can't reach Ollama at http://localhost:11434. Start it with `ollama serve`."
 * - "The server at http://localhost:11434 does not answer as Ollama does
 *   (GET /api/tags: HTTP 401). Check the address."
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

/**
 * Why a model on this machine cannot be used: nothing answers at the
 * address (`unreachable`), something answers but not as Ollama does
 * (`unexpected`: a status outside 2xx, or a body that is no model list),
 * or Ollama answers without the model (`missing`).
 */
export type LocalModelProblem = 'unreachable' | 'unexpected' | 'missing';

const PROBLEM_CODES = {
  unreachable: 'PARACOSM_LOCAL_MODEL_UNREACHABLE',
  unexpected: 'PARACOSM_LOCAL_MODEL_UNEXPECTED',
  missing: 'PARACOSM_LOCAL_MODEL_MISSING',
} as const;

/**
 * Thrown before any model call when a local model server does not answer
 * (`code: 'PARACOSM_LOCAL_MODEL_UNREACHABLE'`), answers but not as Ollama
 * does (`code: 'PARACOSM_LOCAL_MODEL_UNEXPECTED'`), or does not hold a
 * model the work names (`code: 'PARACOSM_LOCAL_MODEL_MISSING'`). The
 * message is the one a person reads.
 */
export class LocalModelUnavailableError extends Error {
  readonly code: (typeof PROBLEM_CODES)[LocalModelProblem];
  readonly problem: LocalModelProblem;
  readonly provider: LlmProvider;
  readonly baseUrl: string;
  /** The model that is not on the machine, for `problem: 'missing'`. */
  readonly model?: string;
  /** What the server answered, for `problem: 'unexpected'`: its HTTP status, or that its body was no model list. */
  readonly answer?: string;
  constructor(
    problem: LocalModelProblem,
    provider: LlmProvider,
    baseUrl: string,
    detail?: { model?: string; answer?: string },
    options?: { cause?: unknown },
  ) {
    super(
      problem === 'unreachable'
        ? `Can't reach Ollama at ${baseUrl}. Start it with \`ollama serve\`.`
        : problem === 'unexpected'
          ? `The server at ${baseUrl} does not answer as Ollama does (GET /api/tags: ${detail?.answer ?? 'no model list'}). Check the address.`
          : `Model ${detail?.model} isn't on this machine. Run \`ollama pull ${detail?.model}\`.`,
      options,
    );
    this.name = 'LocalModelUnavailableError';
    this.code = PROBLEM_CODES[problem];
    this.problem = problem;
    this.provider = provider;
    this.baseUrl = baseUrl;
    if (detail?.model !== undefined) this.model = detail.model;
    if (detail?.answer !== undefined) this.answer = detail.answer;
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
  let response: Response;
  try {
    response = await fetchImpl(`${root}/api/tags`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
  } catch (err) {
    // Nothing answered: a refused connection, an unknown name, a timeout.
    throw new LocalModelUnavailableError('unreachable', provider, root, undefined, { cause: err });
  }
  // Something answered, but not as Ollama does: a proxy that refuses, a
  // page of another server.
  if (!response.ok) {
    throw new LocalModelUnavailableError('unexpected', provider, root, { answer: `HTTP ${response.status}` });
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (err) {
    throw new LocalModelUnavailableError('unexpected', provider, root, { answer: 'a body that is not JSON' }, { cause: err });
  }
  const listing = (body as { models?: unknown } | null)?.models;
  if (!Array.isArray(listing)) {
    throw new LocalModelUnavailableError('unexpected', provider, root, { answer: 'no model list' });
  }
  const names = new Set(listing
    .flatMap(m => (m && typeof m === 'object' ? [(m as { name?: unknown }).name, (m as { model?: unknown }).model] : []))
    .filter((n): n is string => typeof n === 'string'));
  for (const model of new Set(models.filter(m => typeof m === 'string' && m.length > 0))) {
    if (!listed(names, model)) throw new LocalModelUnavailableError('missing', provider, root, { model });
  }
}
