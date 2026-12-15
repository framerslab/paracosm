import { hasKeyField, VISITOR_KEY_FIELDS } from '../../../engine/provider/credentials.js';
import type { ActorAuthorship } from '../../../engine/types.js';
/**
 * Centralized reader/writer for the dashboard's two launch-related
 * storage contracts. Keeping the key strings + payload shape in
 * one file prevents the kind of drift audit F22 flagged (multiple
 * call sites hand-rolling the same parse with subtly different
 * error handling).
 *
 * Used by: SettingsPanel.launch (writes after successful /setup),
 * RunAgainItem (reads on click), ChatPanel (reads keyOverrides for
 * chat requests).
 *
 * @module paracosm/cli/dashboard/hooks/useLastLaunchConfig
 */

/** localStorage key holding the last config that succeeded on /setup, without its keys. */
export const LAST_LAUNCH_KEY = 'paracosm:lastLaunchConfig';

/** A launch config without its key fields: keys stay in this tab's storage alone. */
function withoutKeys(config: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...config };
  for (const field of VISITOR_KEY_FIELDS) delete rest[field];
  return rest;
}

/** sessionStorage key holding per-provider API key overrides. */
export const KEY_OVERRIDES_KEY = 'paracosm:keyOverrides';

/** localStorage key holding the actors of the run that the most recent
 *  /setup call kicked off. Read by SimView/ActorBar as a fallback for
 *  the live header when the SSE `status` event with `phase: 'parallel'`
 *  has not landed yet (or arrived in an order that left state.actorIds
 *  populated only with sim-event-keyed entries that don't carry the
 *  full actor metadata). Written by every /setup caller. */
export const ACTIVE_RUN_ACTORS_KEY = 'paracosm:activeRunActors';

/** localStorage key holding the id of the scenario those actors were
 *  launched on, so a form that starts from them can tell its own
 *  scenario's run from another one's. */
export const ACTIVE_RUN_SCENARIO_KEY = 'paracosm:activeRunScenarioId';

/** Minimal storage interface for tests. */
interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * Provider-keyed API key overrides. All fields optional; presence of
 * a key means the user pasted one for that provider in Settings.
 */
export interface KeyOverrides {
  openai?: string;
  anthropic?: string;
  serper?: string;
  firecrawl?: string;
  tavily?: string;
  cohere?: string;
}

/** Default seed used when the stored config lacks a numeric `seed`. */
const DEFAULT_SEED = 950;

/**
 * Read the last-launch config. Returns `null` for missing / malformed
 * payloads so callers can branch without a try/catch.
 */
export function readLastLaunchConfig(
  storage: StorageLike,
): Record<string, unknown> | null {
  try {
    const raw = storage.getItem(LAST_LAUNCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? withoutKeys(parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Whether a stored launch config was launched on this scenario. It stays
 * in storage when the person moves to another scenario, and it holds the
 * old one's leaders, start time and population. A config stored before
 * configs named their scenario does not match.
 */
export function isLastLaunchFor(
  config: Record<string, unknown>,
  scenarioId: string,
): boolean {
  return config.scenarioId === scenarioId;
}

/**
 * The address a last launch on a provider other than OpenAI and Anthropic
 * (a model on this machine) sent its calls to: the Address field of
 * Settings, as the launch posted it. A body that restores that launch's
 * provider and models restores it too, so the run goes where the last one
 * went. Undefined for a launch on OpenAI or Anthropic, or one that named no
 * address (the server's own for the provider).
 */
export function lastLaunchAddress(config: Record<string, unknown> | null | undefined): string | undefined {
  const provider = config?.provider;
  if (typeof provider !== 'string' || !provider || hasKeyField(provider)) return undefined;
  const baseUrl = config?.baseUrl;
  return typeof baseUrl === 'string' && baseUrl.trim() ? baseUrl.trim() : undefined;
}

/**
 * The provider, model and address Quickstart's own model calls (a brief's
 * compile, the leaders it writes for a scenario) take from a last launch on
 * a provider other than OpenAI and Anthropic (a model on this machine), so
 * they run where the launch they lead to runs. The model is the launch's
 * commander model, else its departments'. Empty for a launch on OpenAI or
 * Anthropic, or none: those calls are routed by the keys they carry.
 */
export function lastLaunchModelRoute(
  config: Record<string, unknown> | null | undefined,
): { provider?: string; model?: string; baseUrl?: string } {
  const provider = config?.provider;
  if (typeof provider !== 'string' || !provider || hasKeyField(provider)) return {};
  const models = config?.models && typeof config.models === 'object' ? config.models as Record<string, unknown> : {};
  const model = [models.commander, models.departments].find((m): m is string => typeof m === 'string' && m.trim() !== '');
  const baseUrl = lastLaunchAddress(config);
  return { provider, ...(model ? { model } : {}), ...(baseUrl ? { baseUrl } : {}) };
}

/** localStorage key holding the provider, model and address chosen in Settings, saved as they are chosen. */
export const MODEL_CHOICE_KEY = 'paracosm:modelChoice';

/** The provider Settings names, and for one with no tiers of its own there the model and the address typed for it. */
export interface ModelChoice {
  provider: string;
  model?: string;
  baseUrl?: string;
}

const trimmedText = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/** What a person chose in Settings, launched or not; null for nothing, or a storage that throws. */
function savedModelChoice(storage: StorageLike): ModelChoice | null {
  try {
    const saved: unknown = JSON.parse(storage.getItem(MODEL_CHOICE_KEY) ?? 'null');
    if (!saved || typeof saved !== 'object') return null;
    const { provider, model, baseUrl } = saved as Record<string, unknown>;
    const [named, onModel, address] = [provider, model, baseUrl].map(trimmedText);
    return named ? { provider: named, ...(onModel ? { model: onModel } : {}), ...(address ? { baseUrl: address } : {}) } : null;
  } catch {
    return null;
  }
}

/**
 * The provider, model and address Settings opens with: what a person chose
 * there, else the last launch's when it was on a model on this machine (one
 * saved before choices were). Null for neither.
 */
export function readModelChoice(storage: StorageLike): ModelChoice | null {
  const { provider, ...rest } = lastLaunchModelRoute(readLastLaunchConfig(storage));
  return savedModelChoice(storage) ?? (provider ? { provider, ...rest } : null);
}

/** Saves what a person chose in Settings. A browser that stores nothing keeps it in the form alone. */
export function writeModelChoice(storage: StorageLike, choice: ModelChoice): void {
  try {
    storage.setItem(MODEL_CHOICE_KEY, JSON.stringify(choice));
  } catch {
    // Best-effort.
  }
}

/**
 * The last launch as the next run takes it: its own settings, on the
 * provider, model and address chosen in Settings. Its models stay only when
 * they are for that provider. Null with neither a launch nor a choice.
 */
export function readRoutedLaunch(storage: StorageLike): Record<string, unknown> | null {
  const last = readLastLaunchConfig(storage);
  const choice = savedModelChoice(storage);
  if (!choice) return last;
  const { models, baseUrl: _address, ...rest } = last ?? {};
  const routed: Record<string, unknown> = { ...rest, provider: choice.provider };
  if (hasKeyField(choice.provider)) {
    return last?.provider === choice.provider && models ? { ...routed, models } : routed;
  }
  const { model, baseUrl } = choice;
  return {
    ...routed,
    ...(model ? { models: { commander: model, departments: model, director: model, judge: model, agentReactions: model } } : {}),
    ...(baseUrl ? { baseUrl } : {}),
  };
}

/** The provider, model and address {@link lastLaunchModelRoute} reads, as Settings names them now. */
export function settingsModelRoute(storage: StorageLike): ReturnType<typeof lastLaunchModelRoute> {
  return lastLaunchModelRoute(readRoutedLaunch(storage));
}

/**
 * What a request that makes model calls says of where they go: the provider,
 * model and address Settings names, with no key, when that is neither OpenAI
 * nor Anthropic; else the visitor's own keys, and the one of the two Settings
 * names, which decides when both have a key.
 */
export function modelCallFields(
  keys: { apiKey?: string; anthropicKey?: string },
  storage: StorageLike | null,
): { apiKey?: string; anthropicKey?: string; provider?: string; model?: string; baseUrl?: string } {
  const launch = storage ? readRoutedLaunch(storage) : null;
  const route = lastLaunchModelRoute(launch);
  if (route.provider) return route;
  const named = launch?.provider;
  return typeof named === 'string' && hasKeyField(named) ? { ...keys, provider: named } : keys;
}

/** The provider a run's file records: one on neither OpenAI nor Anthropic (a model on this machine). */
export function recordedRunProvider(run: { scenarioExtensions?: unknown } | null | undefined): string | undefined {
  const routing = (run?.scenarioExtensions as { modelRouting?: { provider?: unknown } } | undefined)?.modelRouting;
  return typeof routing?.provider === 'string' && routing.provider ? routing.provider : undefined;
}

/**
 * The provider a fork of `parent` posts. A fork runs where its parent ran:
 * a parent whose file records a provider other than OpenAI and Anthropic (a
 * model on this machine) forks on that provider, and the server takes the
 * parent's recorded models and its own address for that provider, never
 * the last launch's. A parent on OpenAI or Anthropic posts nothing here:
 * the server routes it by the keys the request brings, as before.
 */
export function forkModelRouting(parent: { scenarioExtensions?: unknown } | null | undefined): { provider?: string } {
  const provider = recordedRunProvider(parent);
  return provider ? { provider } : {};
}

/**
 * Write the last-launch config, its key fields left out. Silently
 * swallows storage errors (quota exceeded etc.) — the UI flow
 * shouldn't break on storage failure.
 */
export function writeLastLaunchConfig(
  storage: StorageLike,
  config: Record<string, unknown>,
): void {
  try {
    storage.setItem(LAST_LAUNCH_KEY, JSON.stringify(withoutKeys(config)));
  } catch {
    // Best-effort.
  }
}

/**
 * Minimal per-actor shape persisted at /setup time so the live SIM
 * header can render the right names during the SSE connect-and-replay
 * window. Trimmed deliberately: name, archetype, unit, and hexaco are
 * the four fields ActorBar reads — instructions and per-tier model
 * picks belong on RunAgainItem's heavier `lastLaunchConfig` payload, not
 * this transient header-fallback contract.
 *
 * `hexaco` is typed as a record of numeric keys rather than the
 * engine's `HexacoProfile` so callers (Quickstart's actor-generation
 * path, Settings' form, RunAgainItem's rerun-config) can write whatever
 * shape they have without a structural cast — the consumer (SimView)
 * just spreads it into ActorBar's display, and ActorBar's renderer
 * already gates on `Object.values(h).some(v => v > 0)`.
 */
export interface PersistedActor {
  aiAuthorship?: ActorAuthorship;
  instructions?: string;
  name?: string;
  archetype?: string;
  unit?: string;
  hexaco?: Record<string, number> | unknown;
}

/**
 * Write the actors of the just-launched run to localStorage.
 *
 * Accepts a structurally-loose `unknown[]` rather than `PersistedActor[]`
 * because callers pass the engine's `ActorConfig[]` directly (with the
 * full `HexacoProfile`-typed hexaco) and a structural intersection
 * would force every call site through an explicit cast. The reader
 * (`readActiveRunActors`) re-validates so unsafe shapes fail closed.
 */
export function writeActiveRunActors(
  storage: StorageLike,
  actors: ReadonlyArray<unknown>,
  scenarioId?: string,
): void {
  try {
    storage.setItem(ACTIVE_RUN_ACTORS_KEY, JSON.stringify(actors));
    // The id is written or cleared with every roster, so it never names
    // the scenario of an earlier one.
    if (scenarioId) storage.setItem(ACTIVE_RUN_SCENARIO_KEY, scenarioId);
    else storage.removeItem?.(ACTIVE_RUN_SCENARIO_KEY);
  } catch {
    // Best-effort.
  }
}

/** The scenario the stored actors were launched on, or `null` when it
 *  was not recorded. */
/**
 * Keeps the stored leaders and scenario of the run on screen as they are
 * now, and returns a function that puts them back. A launch writes its
 * leaders before it posts the run, so a launch the server refuses calls
 * this function and the stored leaders stay those of a run that exists.
 */
export function keepActiveRunActors(storage: StorageLike): () => void {
  let actors: string | null = null;
  let scenarioId: string | null = null;
  try {
    actors = storage.getItem(ACTIVE_RUN_ACTORS_KEY);
    scenarioId = storage.getItem(ACTIVE_RUN_SCENARIO_KEY);
  } catch {
    return () => undefined;
  }
  return () => {
    try {
      if (actors === null) storage.removeItem?.(ACTIVE_RUN_ACTORS_KEY);
      else storage.setItem(ACTIVE_RUN_ACTORS_KEY, actors);
      if (scenarioId === null) storage.removeItem?.(ACTIVE_RUN_SCENARIO_KEY);
      else storage.setItem(ACTIVE_RUN_SCENARIO_KEY, scenarioId);
    } catch {
      // Storage that cannot be written keeps what it holds.
    }
  };
}

export function readActiveRunScenarioId(storage: StorageLike): string | null {
  try {
    return storage.getItem(ACTIVE_RUN_SCENARIO_KEY) || null;
  } catch {
    return null;
  }
}

/**
 * Read the actors of the most recently launched run, or `null` when
 * the slot is empty / malformed. SimView uses this so the live header
 * carries names during the SSE-connect window for compiled scenarios
 * (which ship no preset leaders).
 */
export function readActiveRunActors(
  storage: StorageLike,
): PersistedActor[] | null {
  try {
    const raw = storage.getItem(ACTIVE_RUN_ACTORS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(
      (a): a is PersistedActor => !!a && typeof a === 'object' && !Array.isArray(a),
    );
  } catch {
    return null;
  }
}

/**
 * Read provider-key overrides. Returns `{}` for missing / malformed
 * payloads so consumers can spread directly into request bodies.
 */
export function readKeyOverrides(storage: StorageLike): KeyOverrides {
  try {
    const raw = storage.getItem(KEY_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const overrides: KeyOverrides = {};
    for (const provider of ['openai', 'anthropic', 'serper', 'firecrawl', 'tavily', 'cohere'] as const) {
      if (typeof parsed[provider] === 'string') overrides[provider] = parsed[provider];
    }
    return overrides;
  } catch {
    return {};
  }
}

/** Rewrites a saved last launch that still holds keys, as earlier releases' Run again saved it. */
function dropKeysFromLastLaunch(storage: StorageLike): void {
  const raw = storage.getItem(LAST_LAUNCH_KEY);
  const saved = readLastLaunchConfig(storage);
  if (raw !== null && saved !== null && raw !== JSON.stringify(saved)) writeLastLaunchConfig(storage, saved);
}

/** Moves the previous persistent overrides into the current tab on dashboard startup. */
export function migrateLegacyKeyOverrides(): void {
  try {
    const legacy = window.localStorage;
    dropKeysFromLastLaunch(legacy);
    if (legacy.getItem(KEY_OVERRIDES_KEY) === null) return;
    try {
      writeTabKeyOverrides({ ...readKeyOverrides(legacy), ...readTabKeyOverrides() });
    } finally {
      legacy.removeItem(KEY_OVERRIDES_KEY);
    }
  } catch {
    // Storage can be disabled by the browser.
  }
}

/** Reads the key overrides available to this tab. */
export function readTabKeyOverrides(): KeyOverrides {
  try {
    return readKeyOverrides(window.sessionStorage);
  } catch {
    return {};
  }
}

/**
 * The window event {@link writeTabKeyOverrides} sends after it saves the
 * keys, to the readers in the window that wrote them. The browser's own
 * `storage` event never reaches that window, and for session storage it
 * reaches no other tab either: only same-origin frames in the same tab.
 */
export const KEY_OVERRIDES_CHANGED = 'paracosm:key-overrides-changed';

/** Saves key fields to this tab, removing the entry when the fields are empty, and tells this tab's readers. */
export function writeTabKeyOverrides(overrides: KeyOverrides): void {
  try {
    const storage = window.sessionStorage;
    const filled = Object.fromEntries(Object.entries(overrides).filter(([, key]) => typeof key === 'string' && key !== ''));
    if (Object.keys(filled).length) storage.setItem(KEY_OVERRIDES_KEY, JSON.stringify(filled));
    else storage.removeItem(KEY_OVERRIDES_KEY);
  } catch {
    // The current form still works when the browser disables storage.
    return;
  }
  window.dispatchEvent(new Event(KEY_OVERRIDES_CHANGED));
}

/** Removes keys from the tab and discards any legacy copy still present. */
export function forgetTabKeyOverrides(): void {
  writeTabKeyOverrides({});
  try {
    window.localStorage.removeItem(KEY_OVERRIDES_KEY);
    dropKeysFromLastLaunch(window.localStorage);
  } catch {
    // The browser may disallow access to legacy storage.
  }
}

/**
 * Build the next-run config by bumping the seed + threading key
 * overrides through to their API field names. Pure function — does
 * not touch storage.
 *
 * Each override key maps to a specific request field name:
 * - `openai` → `apiKey` (historical naming — OpenAI is the default
 *   provider so the generic name stuck)
 * - `anthropic` → `anthropicKey`
 * - `serper` → `serperKey`
 * - `firecrawl` → `firecrawlKey`
 * - `tavily` → `tavilyKey`
 * - `cohere` → `cohereKey`
 *
 * Missing override keys are NOT added to the output (vs always
 * present with `undefined`), so the fetch body stays clean.
 */
export function buildNextRunConfig(
  prev: Record<string, unknown>,
  overrides: KeyOverrides,
): Record<string, unknown> {
  const nextSeed =
    (typeof prev.seed === 'number' ? prev.seed : DEFAULT_SEED) + 1;
  const next: Record<string, unknown> = { ...prev, seed: nextSeed };
  if (overrides.openai) next.apiKey = overrides.openai;
  if (overrides.anthropic) next.anthropicKey = overrides.anthropic;
  if (overrides.serper) next.serperKey = overrides.serper;
  if (overrides.firecrawl) next.firecrawlKey = overrides.firecrawl;
  if (overrides.tavily) next.tavilyKey = overrides.tavily;
  if (overrides.cohere) next.cohereKey = overrides.cohere;
  return next;
}
