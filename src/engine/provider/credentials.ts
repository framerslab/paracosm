import type { LlmProvider } from '../types.js';

/** Request fields that carry visitor keys from the dashboard. */
export const VISITOR_KEY_FIELDS = ['apiKey', 'anthropicKey', 'serperKey', 'firecrawlKey', 'tavilyKey', 'cohereKey'] as const;

/** One of {@link VISITOR_KEY_FIELDS}: a visitor's key by the field a request brings it in. */
export type VisitorKeyField = (typeof VISITOR_KEY_FIELDS)[number];

/** The refusal shown when a visitor key needs a secure connection. */
export const VISITOR_KEY_TRANSPORT_REFUSAL = 'Send API keys over HTTPS, or use a dashboard on this computer.';

/**
 * The names a browser addresses this computer by, as a URL's hostname and a
 * socket's address spell them. A visitor key sent to one of them stays on
 * this computer, so it may travel without TLS.
 */
export const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Provider credentials accepted by hosted routes and runtime calls. */
export interface ProviderCredentialOptions {
  /**
   * The API key of the provider the call names: OpenAI's under the
   * dashboard's historical field name, and in code the key of any hosted
   * provider other than Anthropic. A local provider (Ollama) takes none.
   */
  apiKey?: string;
  /** Anthropic API key. */
  anthropicKey?: string;
  /**
   * The address model calls are sent to, for a provider on this machine or
   * an endpoint of your own. For Ollama it defaults to `OLLAMA_BASE_URL`,
   * else `http://localhost:11434`. For OpenAI, `OPENAI_BASE_URL` reaches an
   * OpenAI-compatible server (LM Studio, a llama.cpp server, vLLM). The
   * hosted demo never reads it from a request.
   */
  baseUrl?: string;
  /**
   * The longest one request to a model on this machine may take, in
   * milliseconds, its wait in the model server's queue included. Default
   * `PARACOSM_REQUEST_TIMEOUT_MS`, else one hour. A call to a hosted
   * provider does not read it.
   */
  requestTimeoutMs?: number;
}

/** Search-provider credentials accepted by setup/run paths. */
export interface SearchCredentialOptions {
  serperKey?: string;
  firecrawlKey?: string;
  tavilyKey?: string;
  braveKey?: string;
  cohereKey?: string;
}

/** How a model call that runs on the environment's keys picks its provider. */
export interface ProviderRoutingOptions {
  /**
   * Keep every model call on the resolved provider: AgentOS's fallback
   * chain to another provider is off (`fallbackProviders: []`), and a
   * provider with no key of its own is not swapped for another provider's
   * environment key. The hosted demo sets it on every call it runs. Default
   * false: a call on the environment's keys falls back as AgentOS's default
   * chain does.
   */
  stayOnProvider?: boolean;
}

export type RuntimeCredentialOptions = ProviderCredentialOptions & SearchCredentialOptions & ProviderRoutingOptions;

/**
 * Return a usable secret or undefined for empty and masked placeholder
 * values. The dashboard persists masks such as "sk-..."; those must
 * never replace a real server-side key.
 */
export function normalizeCredential(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.includes('...')) return undefined;
  return trimmed;
}

/**
 * True when a request body holds a usable key in one of the visitor key
 * fields. A blank or masked value is no key. The server's refusal of a key
 * sent without TLS and the dashboard's check before it sends one both ask
 * this, so the page holds back what the server would refuse and no more.
 */
export function carriesVisitorKey(body: Readonly<Record<string, unknown>>): boolean {
  return holdsVisitorKey(body, VISITOR_KEY_FIELDS);
}

/** True when a request, a run's config or anything else with the visitor key fields holds a usable key in one of `fields`. */
export function holdsVisitorKey(holder: Readonly<Partial<Record<VisitorKeyField, unknown>>>, fields: readonly VisitorKeyField[]): boolean {
  return fields.some(field => normalizeCredential(holder[field]) !== undefined);
}

/** True when either supported LLM provider has a real explicit key. */
export function hasProviderCredentials(credentials: ProviderCredentialOptions): boolean {
  return !!(normalizeCredential(credentials.apiKey) || normalizeCredential(credentials.anthropicKey));
}

/**
 * Infer provider from explicit keys. A single real key is treated as
 * user intent; when both are present, the caller's provider selection
 * remains authoritative.
 */
export function inferProviderFromCredentials(
  credentials: ProviderCredentialOptions,
): LlmProvider | undefined {
  const hasOpenAI = !!normalizeCredential(credentials.apiKey);
  const hasAnthropic = !!normalizeCredential(credentials.anthropicKey);
  if (hasOpenAI && !hasAnthropic) return 'openai';
  if (hasAnthropic && !hasOpenAI) return 'anthropic';
  return undefined;
}

/**
 * True for a provider whose key has a field of its own (`apiKey` for
 * OpenAI, `anthropicKey` for Anthropic), so a lone key in one of those
 * fields can say which of the two a request means.
 */
export function hasKeyField(provider: LlmProvider | undefined): boolean {
  return provider === 'openai' || provider === 'anthropic';
}

/**
 * Resolve provider, preferring unambiguous explicit-key intent between
 * OpenAI and Anthropic. A requested provider other than those two is kept
 * as asked: a key in the OpenAI field never moves a run off Ollama or any
 * other provider named on purpose.
 */
export function resolveProviderFromCredentials(
  requested: LlmProvider | undefined,
  credentials: ProviderCredentialOptions,
  fallback: LlmProvider = 'openai',
): LlmProvider {
  if (requested !== undefined && !hasKeyField(requested)) return requested;
  return inferProviderFromCredentials(credentials) ?? requested ?? fallback;
}

/**
 * Return the explicit API key for the selected provider, if present:
 * `anthropicKey` for Anthropic, `apiKey` for any other. A local provider
 * takes no key; `apiKeyFor` in ./providers.ts, which every model call
 * reads, leaves it out.
 */
export function apiKeyForProvider(
  provider: LlmProvider,
  credentials: ProviderCredentialOptions,
): string | undefined {
  return provider === 'anthropic'
    ? normalizeCredential(credentials.anthropicKey)
    : normalizeCredential(credentials.apiKey);
}

/**
 * The fallback chain a model call passes AgentOS: none (`[]`) on an
 * explicit key, so the call never moves to the environment's key of
 * another provider, and none when the call stays on its provider;
 * otherwise `undefined`, AgentOS's default chain.
 */
export function fallbackProvidersFor(apiKey: string | undefined, stayOnProvider?: boolean): [] | undefined {
  return apiKey || stayOnProvider ? [] : undefined;
}

/** Stable non-secret identity for cache keys that must vary by credential. */
export function credentialFingerprint(value: string | undefined): string {
  const key = normalizeCredential(value);
  if (!key) return 'env';
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Explicit search key first, then host env fallback. */
export function searchCredential(
  explicitValue: unknown,
  envName: string,
  env: NodeJS.ProcessEnv | undefined = typeof process !== 'undefined' ? process.env : undefined,
): string | undefined {
  return normalizeCredential(explicitValue) ?? normalizeCredential(env?.[envName]);
}
