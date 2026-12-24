/**
 * The providers Paracosm runs on, and what it knows about each.
 *
 * Paracosm keeps no list of providers of its own. The providers it runs on
 * are AgentOS's text providers: the entries of AgentOS's provider registry
 * (`PROVIDER_DEFAULTS`) that carry a default text model. A fact about one
 * comes from AgentOS when AgentOS has it: the variable its key is read from
 * (none for a provider that needs no key), the variable its address is read
 * from, its default and cheap text models. The facts AgentOS does not hold
 * come from {@link PROVIDER_TABLE}, one small table keyed by AgentOS's ids:
 * whether the provider runs on this machine, the address it listens on when
 * no variable names one, whether it costs nothing, and whether a run on it
 * may move to another provider. An id the table does not name (one AgentOS
 * adds in a later version) gets the safe defaults: key optional, cost
 * unknown, never on this machine, no fallback to another provider.
 *
 * @module paracosm/engine/provider/providers
 */
import { PROVIDER_DEFAULTS } from '@framers/agentos';
import { providerEnvVars } from '@framers/agentos/api/model';
import type { LlmProvider } from '../types.js';
import { normalizeCredential, type ProviderCredentialOptions, type ProviderRoutingOptions } from './credentials.js';
import { createHash } from 'node:crypto';
import { ollamaRoot, withoutTrailingSlashes } from './local-check.js';

/** What Paracosm knows about one provider. */
export interface ProviderFacts {
  /** AgentOS's id for it. */
  id: LlmProvider;
  /** The name a person reads: the table's, else the id. */
  label: string;
  /** True when AgentOS reads a key for it from a variable: a call needs a key. False: key optional. */
  needsKey: boolean;
  /** The variable AgentOS reads its key from, when it has one (`OPENAI_API_KEY`). */
  keyEnv?: string;
  /** The variable AgentOS reads its address from, when it has one (`OLLAMA_BASE_URL`, `OPENAI_BASE_URL`). */
  urlEnv?: string;
  /** AgentOS's default text model for it. */
  defaultModel?: string;
  /** AgentOS's low-cost text model for it, else its default. */
  cheapModel?: string;
  /** True when it runs on this machine: no request leaves it. */
  local: boolean;
  /** The address a local provider listens on when no option or variable names one. */
  defaultBaseUrl?: string;
  /** True when its calls cost nothing. Undefined: the cost is unknown, or priced per model. */
  free?: boolean;
  /**
   * True when a run on it may move to another provider: to another
   * provider's key in the environment when it has none, and through
   * AgentOS's default fallback chain when a call fails. False keeps every
   * call on it.
   */
  fallsBack: boolean;
}

/** The facts the table holds for a provider; anything left out takes the safe default. */
interface ProviderTableRow {
  label?: string;
  local?: true;
  defaultBaseUrl?: string;
  free?: true;
  fallsBack?: true;
}

/**
 * The facts AgentOS does not hold, by AgentOS's id. Ollama runs on this
 * machine at its own port (11434, the address AgentOS's `AgentOSConfig`
 * defaults to as well) and costs nothing. OpenAI and Anthropic keep the
 * fallback between them a run on the environment's keys always had.
 */
const PROVIDER_TABLE: Readonly<Record<string, ProviderTableRow>> = {
  ollama: { label: 'Ollama', local: true, defaultBaseUrl: 'http://localhost:11434', free: true },
  openai: { label: 'OpenAI', fallsBack: true },
  anthropic: { label: 'Anthropic', fallsBack: true },
  // Their names as Settings writes them; every other fact is the safe default.
  gemini: { label: 'Gemini' },
  groq: { label: 'Groq' },
  mistral: { label: 'Mistral' },
  openrouter: { label: 'OpenRouter' },
  together: { label: 'Together AI' },
  xai: { label: 'xAI' },
};

/** AgentOS's registry entry for `id`, when it has one. */
function registryEntry(id: string): { text?: string; cheap?: string } | undefined {
  return Object.prototype.hasOwnProperty.call(PROVIDER_DEFAULTS, id) ? PROVIDER_DEFAULTS[id] : undefined;
}

/**
 * AgentOS's text providers, in its registry's order: every provider with a
 * default text model. Each one is a provider Paracosm runs on.
 */
export function textProviderIds(): LlmProvider[] {
  return Object.keys(PROVIDER_DEFAULTS).filter(id => {
    const text = registryEntry(id)?.text;
    return typeof text === 'string' && text.length > 0;
  });
}

/** What Paracosm knows about `id`, from AgentOS first, then the table, then the safe defaults. */
export function providerFacts(id: LlmProvider): ProviderFacts {
  const vars = providerEnvVars(id);
  const row: ProviderTableRow = ownEntry(PROVIDER_TABLE, id) ?? {};
  const defaults = registryEntry(id);
  return {
    id,
    label: row.label ?? id,
    needsKey: vars.key !== undefined,
    keyEnv: vars.key,
    urlEnv: vars.url,
    defaultModel: defaults?.text,
    cheapModel: defaults?.cheap ?? defaults?.text,
    local: row.local === true,
    defaultBaseUrl: row.defaultBaseUrl,
    free: row.free,
    fallsBack: row.fallsBack === true,
  };
}

/**
 * Whether a compile on `provider` searches the web when its caller does not
 * say. On a model on this machine it does not: the search queries are the
 * brief's own words, and nothing leaves the machine by default. On a hosted
 * provider it does.
 */
export function searchesByDefault(provider: LlmProvider): boolean {
  return !providerFacts(provider).local;
}

/** True when `id` is one of AgentOS's text providers. */
export function isTextProvider(id: string): boolean {
  return textProviderIds().includes(id);
}

/**
 * Thrown before any model call when a run or a compile names a provider id
 * the installed AgentOS does not register as a text provider: a misspelling
 * such as `opnai`, which would otherwise reach the first model call and
 * leave the run on its fallbacks. A provider a later AgentOS adds is in
 * that version's registry, so it passes with no change here.
 */
export class UnknownProviderError extends Error {
  readonly code = 'PARACOSM_UNKNOWN_PROVIDER';
  readonly provider: string;
  constructor(provider: string) {
    super(`Unknown provider '${provider}'. The installed AgentOS runs text on: ${textProviderIds().join(', ')}.`);
    this.name = 'UnknownProviderError';
    this.provider = provider;
  }
}

/**
 * Check that `id` is one of the installed AgentOS's text providers.
 *
 * @throws UnknownProviderError naming the id and the providers AgentOS registers.
 */
export function assertTextProvider(id: LlmProvider): void {
  if (!isTextProvider(id)) throw new UnknownProviderError(id);
}

/** `table[key]` when the table holds `key` itself, never a value it inherits (`constructor`, `toString`). */
export function ownEntry<T>(table: Readonly<Partial<Record<string, T>>>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

/** A set URL with surrounding space and trailing slashes removed; undefined for none. */
function setUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = withoutTrailingSlashes(value.trim());
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * The address a call to `provider` goes to, when Paracosm names one: the
 * call's own `baseUrl`; for a local provider, else its address variable,
 * else the address it listens on by default. Undefined for a hosted
 * provider with no `baseUrl`: AgentOS reads its variable, else its own
 * endpoint.
 */
export function baseUrlFor(
  provider: LlmProvider,
  options: Pick<ProviderCredentialOptions, 'baseUrl'>,
  env: NodeJS.ProcessEnv | undefined = typeof process !== 'undefined' ? process.env : undefined,
): string | undefined {
  const own = setUrl(options.baseUrl);
  if (own) return own;
  const facts = providerFacts(provider);
  if (!facts.local) return undefined;
  return setUrl(facts.urlEnv ? env?.[facts.urlEnv] : undefined) ?? facts.defaultBaseUrl;
}

/**
 * The key a call to `provider` carries, from the options: the Anthropic key
 * for Anthropic, `apiKey` for OpenAI and for any other hosted provider (in
 * code, `apiKey` is the key of the provider the call names; the dashboard
 * sends it for OpenAI alone). A local provider gets none, so a key typed for
 * a hosted provider never goes to a local address. Undefined: AgentOS reads
 * the provider's key variable.
 */
export function apiKeyFor(provider: LlmProvider, credentials: ProviderCredentialOptions): string | undefined {
  if (provider === 'anthropic') return normalizeCredential(credentials.anthropicKey);
  if (providerFacts(provider).local) return undefined;
  return normalizeCredential(credentials.apiKey);
}

/**
 * The fallback chain a call to `provider` passes AgentOS: `undefined`
 * (AgentOS's default chain) only for a provider that falls back, on the
 * environment's key, when the call does not stay on its provider; `[]`
 * otherwise, so a local provider, a provider the table does not name, a
 * call on its own key, a call to an address the caller named (an
 * OpenAI-compatible server on this machine) and a hosted-demo call never
 * move to another provider.
 */
/**
 * True when a call stays on its provider: it says so (`stayOnProvider`, the
 * hosted demo), or it goes to an address the caller named (an
 * OpenAI-compatible server on this machine), whose prompt must never move to
 * a hosted provider when that address fails.
 */
export function staysOnProvider(stayOnProvider: boolean | undefined, callerBaseUrl: string | undefined): boolean {
  return stayOnProvider === true || setUrl(callerBaseUrl) !== undefined;
}

export function fallbackChainFor(provider: LlmProvider, apiKey: string | undefined, stayOnProvider?: boolean): [] | undefined {
  return providerFacts(provider).fallsBack && !apiKey && !stayOnProvider ? undefined : [];
}

/**
 * A short digest of the address a run's calls went to, for a run's file:
 * a fork compares it with its own address without the file holding the
 * address itself (a run file can be shared, and an address names a machine
 * on the owner's network). The address is read as its provider reads it:
 * Ollama's root without `/v1` or `/api`, trailing slashes and letter case
 * set aside. Undefined for no address.
 */
export function addressDigest(provider: LlmProvider, address: string | undefined): string | undefined {
  const set = setUrl(address);
  if (!set) return undefined;
  const read = (provider === 'ollama' ? ollamaRoot(set) : withoutTrailingSlashes(set)).toLowerCase();
  return createHash('sha256').update(read).digest('hex').slice(0, 16);
}

/** What every AgentOS model call of a run or a compile carries besides its model. */
export interface ProviderCall {
  provider: LlmProvider;
  apiKey?: string;
  baseUrl?: string;
  fallbackProviders?: [];
}

/**
 * The provider, key, address and fallback chain each model call to
 * `provider` passes AgentOS (`generateText`, `agent`), from the run's or the
 * compile's options.
 */
export function providerCallOptions(
  provider: LlmProvider,
  options: ProviderCredentialOptions & ProviderRoutingOptions,
  env: NodeJS.ProcessEnv | undefined = typeof process !== 'undefined' ? process.env : undefined,
): ProviderCall {
  const apiKey = apiKeyFor(provider, options);
  const baseUrl = baseUrlFor(provider, options, env);
  // A call to an address the caller named stays there: a failure never
  // moves its prompt to a hosted provider.
  const fallbackProviders = fallbackChainFor(provider, apiKey, staysOnProvider(options.stayOnProvider, options.baseUrl));
  return {
    provider,
    ...(apiKey ? { apiKey } : {}),
    ...(baseUrl ? { baseUrl } : {}),
    ...(fallbackProviders ? { fallbackProviders } : {}),
  };
}

/**
 * The longest one request to a model on this machine may take when nothing
 * says otherwise: one hour. AgentOS's own limit for Ollama is 60 seconds,
 * which counts the time a request waits while Ollama answers the ones
 * before it. On 4 CPU cores with no GPU, `qwen2.5:7b`'s requests in a
 * two-turn run took 120 seconds at the median and 930 at the longest
 * (docs/COOKBOOK.md, "Which models").
 */
export const LOCAL_REQUEST_TIMEOUT_MS = 60 * 60 * 1000;

/** The longest delay a Node timer holds; a longer one fires at once. */
const MAX_TIMER_MS = 2_147_483_647;

/** What bounds the model calls of one run or compile. */
export interface ModelCallLimits {
  /** See `ProviderCredentialOptions.requestTimeoutMs`. */
  requestTimeoutMs?: number;
  /** Stops the run or the compile: a request in flight ends at once. */
  signal?: AbortSignal;
}

/** The limits of one call, under the names AgentOS takes them by. */
export interface LocalCallLimits {
  requestTimeout: number;
  abortSignal?: AbortSignal;
}

/**
 * The limits a call to `provider` passes AgentOS: for a model on this
 * machine how long the request may take (the option, else
 * `PARACOSM_REQUEST_TIMEOUT_MS`, else {@link LOCAL_REQUEST_TIMEOUT_MS}) and
 * the signal that stops it, since a call that may run for minutes must not
 * hold a stopped run open. Undefined for a hosted provider, whose calls
 * keep AgentOS's own pacing.
 */
export function localCallLimits(
  provider: LlmProvider,
  limits: ModelCallLimits = {},
  env: NodeJS.ProcessEnv | undefined = typeof process !== 'undefined' ? process.env : undefined,
): LocalCallLimits | undefined {
  if (!providerFacts(provider).local) return undefined;
  const asked = [limits.requestTimeoutMs, Number(env?.PARACOSM_REQUEST_TIMEOUT_MS)]
    .find((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms > 0);
  return {
    requestTimeout: Math.min(Math.ceil(asked ?? LOCAL_REQUEST_TIMEOUT_MS), MAX_TIMER_MS),
    ...(limits.signal ? { abortSignal: limits.signal } : {}),
  };
}

/** A provider as the dashboard's Settings lists it. */
export interface ProviderChoice {
  id: LlmProvider;
  label: string;
  local: boolean;
  needsKey: boolean;
  keyEnv?: string;
  urlEnv?: string;
  defaultBaseUrl?: string;
  defaultModel?: string;
}

/** AgentOS's text providers as the dashboard's Settings lists them. */
export function providerChoices(): ProviderChoice[] {
  return textProviderIds().map(id => {
    const facts = providerFacts(id);
    return {
      id,
      label: facts.label,
      local: facts.local,
      needsKey: facts.needsKey,
      ...(facts.keyEnv ? { keyEnv: facts.keyEnv } : {}),
      ...(facts.urlEnv ? { urlEnv: facts.urlEnv } : {}),
      ...(facts.defaultBaseUrl ? { defaultBaseUrl: facts.defaultBaseUrl } : {}),
      ...(facts.defaultModel ? { defaultModel: facts.defaultModel } : {}),
    };
  });
}
