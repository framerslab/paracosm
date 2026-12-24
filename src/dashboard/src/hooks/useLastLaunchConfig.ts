import { hasKeyField, VISITOR_KEY_FIELDS } from '../../../engine/provider/credentials.js';
import type { ActorAuthorship } from '../../../engine/types.js';
import { isEconomicsProfileId, type DashboardEconomicsProfileId } from '../components/settings/economicsProfiles.js';
import { MODEL_TIERS, type TierModels } from '../components/settings/modelTiers.js';
/**
 * Centralized reader/writer for the dashboard's launch-related storage
 * contracts: the last launch, what Settings holds and the keys. Keeping
 * the key strings + payload shape in one file prevents the kind of drift
 * audit F22 flagged (multiple call sites hand-rolling the same parse with
 * subtly different error handling).
 *
 * Used by: SettingsPanel (writes each choice as it is made, and the last
 * launch), readLaunchSettings for Start and Run again, ChatPanel (reads
 * keyOverrides for chat requests).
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

/** The fields a visitor's keys are kept under: two model providers and four search services. */
export const KEY_NAMES = ['openai', 'anthropic', 'serper', 'firecrawl', 'tavily', 'cohere'] as const satisfies ReadonlyArray<keyof KeyOverrides>;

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

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const trimmedText = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

/**
 * What this page holds for a browser that refused to store it, by storage
 * key, until the page is left. A browser refuses storage as a whole (reading
 * the property throws) or one write (a full quota). A held value is newer than
 * anything stored: a write that succeeds lets go of it.
 */
const heldByPage = new Map<string, string>();

/** localStorage key holding what a person chose in Settings, saved as it is chosen. */
export const MODEL_CHOICE_KEY = 'paracosm:modelChoice';

/** What a person chose for one provider. It stays while another provider is in use. */
export interface ProviderChoice {
  /** The roles put on a model by hand, by the key a launch posts: on OpenAI and Anthropic, whose roles take a model each. */
  roles?: TierModels;
  /** The model every role runs on, on any other provider. */
  model?: string;
  /** The address of a model on this machine. */
  baseUrl?: string;
}

/** What a person chose in Settings. What they never chose is absent, and the server's default stands for it. */
export interface ModelChoice {
  provider?: string;
  /** The cost profile, which sets the model of every role not changed by hand. */
  profileId?: DashboardEconomicsProfileId;
  /** Whether departments may search the web while a run plays. */
  webSearch?: boolean;
  byProvider?: Record<string, ProviderChoice>;
}

/** The parts of a provider's choice that hold what they should; undefined for none. */
function readProviderChoice(saved: unknown): ProviderChoice | undefined {
  if (!isRecord(saved)) return undefined;
  const { roles } = saved;
  const named = MODEL_TIERS.flatMap(tier => {
    const model = isRecord(roles) ? trimmedText(roles[tier]) : undefined;
    return model ? [[tier, model]] : [];
  });
  const [model, baseUrl] = [saved.model, saved.baseUrl].map(trimmedText);
  const choice: ProviderChoice = {
    ...(named.length ? { roles: Object.fromEntries(named) as TierModels } : {}),
    ...(model ? { model } : {}),
    ...(baseUrl ? { baseUrl } : {}),
  };
  return Object.keys(choice).length ? choice : undefined;
}

/** What a person chose in Settings, launched or not, as the browser or this page keeps it. */
function savedModelChoice(storage: StorageLike | null): ModelChoice {
  let saved: unknown;
  try {
    saved = JSON.parse(heldByPage.get(MODEL_CHOICE_KEY) ?? storage?.getItem(MODEL_CHOICE_KEY) ?? 'null');
  } catch {
    return {};
  }
  if (!isRecord(saved)) return {};
  const { profileId, webSearch } = saved;
  const provider = trimmedText(saved.provider);
  // A choice saved before this one held more than the provider has its model and address beside it.
  const each = { ...(provider ? { [provider]: saved } : {}), ...(isRecord(saved.byProvider) ? saved.byProvider : {}) };
  const byProvider: Record<string, ProviderChoice> = Object.fromEntries(Object.entries(each).flatMap(([id, value]) => {
    const choice = readProviderChoice(value);
    return choice ? [[id, choice]] : [];
  }));
  return {
    ...(provider ? { provider } : {}),
    ...(isEconomicsProfileId(profileId) ? { profileId } : {}),
    ...(typeof webSearch === 'boolean' ? { webSearch } : {}),
    ...(Object.keys(byProvider).length ? { byProvider } : {}),
  };
}

/** The provider of a last launch, with the model and the address of one on this machine. */
function launchedProvider(last: Record<string, unknown>): Pick<ModelChoice, 'provider' | 'byProvider'> {
  const provider = trimmedText(last.provider);
  if (!provider || hasKeyField(provider)) return provider ? { provider } : {};
  const models = isRecord(last.models) ? last.models : {};
  const own = readProviderChoice({ model: trimmedText(models.commander) ?? models.departments, baseUrl: last.baseUrl });
  return { provider, ...(own ? { byProvider: { [provider]: own } } : {}) };
}

/**
 * The cost profile a last launch chose. Economy is read as none: Settings
 * saved it with every free run, whatever the visitor had chosen, and a saved
 * launch does not say who paid. Economy chosen in Settings is saved there.
 */
function launchedProfile(last: Record<string, unknown>): DashboardEconomicsProfileId | undefined {
  const profileId = isRecord(last.economics) ? last.economics.profileId : undefined;
  return isEconomicsProfileId(profileId) && profileId !== 'economy' ? profileId : undefined;
}

/**
 * What Settings holds, for Settings and for everything that runs on it: Start,
 * Run again, the leaders a run writes, a brief's compile, Studio and the
 * Digital twin. It is what a person chose there, saved as they chose it; what
 * they never chose is the last launch's: its provider, its cost profile and
 * its web search. Empty for neither, and the server's defaults stand.
 */
export function readModelChoice(storage: StorageLike | null): ModelChoice {
  const saved = savedModelChoice(storage);
  const last = storage ? readLastLaunchConfig(storage) : null;
  if (!last) return saved;
  const launched: Pick<ModelChoice, 'provider' | 'byProvider'> = saved.provider ? {} : launchedProvider(last);
  const profileId = launchedProfile(last);
  const byProvider = { ...launched.byProvider, ...saved.byProvider };
  return {
    ...launched,
    ...(profileId ? { profileId } : {}),
    ...(typeof last.liveSearch === 'boolean' ? { webSearch: last.liveSearch } : {}),
    ...saved,
    ...(Object.keys(byProvider).length ? { byProvider } : {}),
  };
}

/** Saves what a person chose in Settings. Where the browser does not store it, this page holds it. */
export function writeModelChoice(storage: StorageLike | null, choice: ModelChoice): void {
  const value = JSON.stringify(choice);
  heldByPage.set(MODEL_CHOICE_KEY, value);
  try {
    storage?.setItem(MODEL_CHOICE_KEY, value);
    if (storage) heldByPage.delete(MODEL_CHOICE_KEY);
  } catch {
    // The page holds it.
  }
}

/**
 * The provider, model and address a choice sends model calls to when that is
 * a provider other than OpenAI and Anthropic (a model on this machine). Empty
 * for those two, whose calls are routed by the keys they carry.
 */
export function choiceModelRoute({ provider, byProvider }: ModelChoice): { provider?: string; model?: string; baseUrl?: string } {
  if (!provider || hasKeyField(provider)) return {};
  const own: ProviderChoice = byProvider?.[provider] ?? {};
  return { provider, ...(own.model ? { model: own.model } : {}), ...(own.baseUrl ? { baseUrl: own.baseUrl } : {}) };
}

/** Where Settings sends model calls now, as {@link choiceModelRoute} reads it. */
export function settingsModelRoute(storage: StorageLike | null): ReturnType<typeof choiceModelRoute> {
  return choiceModelRoute(readModelChoice(storage));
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
  const choice = readModelChoice(storage);
  const route = choiceModelRoute(choice);
  if (route.provider) return route;
  return choice.provider ? { ...keys, provider: choice.provider } : keys;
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
 * Write the last-launch config, its key fields left out. A storage error
 * (a full quota) never breaks a launch: the config kept before goes, since
 * Run again would start that older run as if it were this one.
 */
export function writeLastLaunchConfig(
  storage: StorageLike,
  config: Record<string, unknown>,
): void {
  try {
    storage.setItem(LAST_LAUNCH_KEY, JSON.stringify(withoutKeys(config)));
  } catch {
    try {
      storage.removeItem?.(LAST_LAUNCH_KEY);
    } catch { /* storage unavailable: nothing was kept */ }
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
export function readKeyOverrides(storage: Pick<StorageLike, 'getItem'>): KeyOverrides {
  try {
    const raw = storage.getItem(KEY_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const overrides: KeyOverrides = {};
    for (const provider of KEY_NAMES) {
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

/** The keys this tab's storage holds, without those the page alone holds. */
export function readStoredTabKeys(): KeyOverrides {
  try {
    return readKeyOverrides(window.sessionStorage);
  } catch {
    return {};
  }
}

/** The key overrides a request from this tab goes out on: its storage's, or the page's own where the browser refused to store them. */
export function readTabKeyOverrides(): KeyOverrides {
  const held = heldByPage.get(KEY_OVERRIDES_KEY);
  return held === undefined ? readStoredTabKeys() : readKeyOverrides({ getItem: () => held });
}

/**
 * The window event {@link writeTabKeyOverrides} sends after it saves the
 * keys, to the readers in the window that wrote them. The browser's own
 * `storage` event never reaches that window, and for session storage it
 * reaches no other tab either: only same-origin frames in the same tab.
 */
export const KEY_OVERRIDES_CHANGED = 'paracosm:key-overrides-changed';

/**
 * Saves key fields to this tab, removing the entry when the fields are empty,
 * and tells this tab's readers. Where the browser refuses, the page holds the
 * keys as they are now, so a key taken away there is not read back.
 */
export function writeTabKeyOverrides(overrides: KeyOverrides): void {
  const filled = Object.fromEntries(Object.entries(overrides).filter(([, key]) => typeof key === 'string' && key !== ''));
  const value = JSON.stringify(filled);
  heldByPage.set(KEY_OVERRIDES_KEY, value);
  try {
    const storage = window.sessionStorage;
    if (Object.keys(filled).length) storage.setItem(KEY_OVERRIDES_KEY, value);
    else storage.removeItem(KEY_OVERRIDES_KEY);
    heldByPage.delete(KEY_OVERRIDES_KEY);
  } catch {
    // The page holds them.
  }
  window.dispatchEvent(new Event(KEY_OVERRIDES_CHANGED));
}

/** Removes the named keys from the tab, every one with none named, and discards any legacy copy still present. */
export function forgetTabKeyOverrides(names: ReadonlyArray<keyof KeyOverrides> = KEY_NAMES): void {
  const left = readTabKeyOverrides();
  for (const name of names) delete left[name];
  writeTabKeyOverrides(left);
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
