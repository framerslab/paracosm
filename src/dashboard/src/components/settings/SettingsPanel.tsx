import { sendRunEvent } from '../../analytics/send';
import { StoredDataControls } from './StoredDataControls';
import { useState, useCallback, useEffect, useRef } from 'react';
import { useDashboardNavigation, useRunStart, useScenarioContext, useScenarioReady } from '../../App';
import { useScenarioLabels } from '../../hooks/useScenarioLabels';
import { leaderUnit, type ScenarioLabelsInput } from '../../hooks/useScenarioLabels.helpers';
import { getActorColorVar } from '../../hooks/useGameState';
import { ActorConfig, type ActorFormData } from './ActorConfig';
import { actorForLaunch } from '../../run-payload';
import { AdminTokenField } from './AdminTokenField';
import { LoadPriorRunsCTA } from './LoadPriorRunsCTA';
import { EventLogPanel } from '../log/EventLogPanel';
import { SubTabNav } from '../shared/SubTabNav';
import { createDashboardTabHref, getDashboardTabFromHref, requestsRunSettingsFocus, resolveSetupRedirectHref, setSubTabUrlParam, settingsKeyFocusField, SETTINGS_KEY_REQUEST } from '../../tab-routing';
import { emitLaunched, markScenarioSwitched, subscribeScenarioUpdates } from '../../scenario-sync';
import { keepTabRun, readTabRun, tabRunHeader } from '../../tab-run';
import type { SimEvent } from '../../hooks/useSSE';
import {
  ECONOMICS_PROFILE_OPTIONS,
  describeServerMode,
  type DashboardEconomicsProfileId,
  type DashboardServerMode,
} from './economicsProfiles';
import {
  SETTINGS_LABEL_STYLE,
  SETTINGS_SECTION_HEADER_STYLE,
} from './shared/settingsStyles';
import {
  forgetTabKeyOverrides, readActiveRunActors, readActiveRunScenarioId, readModelChoice, readTabKeyOverrides,
  writeActiveRunActors, writeModelChoice, writeTabKeyOverrides, type KeyOverrides, type ModelChoice,
} from '../../hooks/useLastLaunchConfig';
import type { ScenarioClientPayload } from '../../hooks/useScenario';
import { hasSessionProviderKey, sessionProviderKeys, visitorKeyTransportError } from './sessionProviderKeys';
import { BACK_TO_RUN, KEY_SAVED_IN_TAB } from '../quickstart/first-screen/words';
import { safeLocalStorage } from '../quickstart/first-screen/effectiveLaunch';
import styles from './SettingsPanel.module.scss';

type SettingsSubTab = 'config' | 'log';

const SETTINGS_SUB_TABS = [
  { id: 'config' as const, label: 'Settings' },
  { id: 'log' as const, label: 'Event Log' },
];

const DEFAULT_HEXACO: Record<string, number> = {
  openness: 0.5, conscientiousness: 0.5, extraversion: 0.5,
  agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5,
};

/**
 * Model options per provider, ordered cheapest first. Labels include a
 * rough price hint so users can eyeball the cost impact before they pick.
 * Values mirror the keys in the server-side MODEL_PRICING table.
 */
const MODEL_OPTIONS: Record<'openai' | 'anthropic', Array<{ value: string; label: string }>> = {
  openai: [
    { value: 'gpt-5.4-nano',  label: 'gpt-5.4-nano  ($0.20 / $1.25 per 1M)' },
    { value: 'gpt-5.4-mini',  label: 'gpt-5.4-mini  ($0.75 / $4.50 per 1M)' },
    { value: 'gpt-5.4',       label: 'gpt-5.4       ($2.50 / $15.00 per 1M)' },
    { value: 'gpt-5.4-pro',   label: 'gpt-5.4-pro   ($30 / $180 per 1M — avoid)' },
  ],
  anthropic: [
    { value: 'claude-haiku-5-5',  label: 'Haiku 5.5    ($0.10 / $0.50 per 1M)' },
    { value: 'claude-sonnet-5-5', label: 'Sonnet 5.5   ($2 / $10 per 1M)' },
    { value: 'claude-opus-5-5',   label: 'Opus 5.5     ($4 / $20 per 1M)' },
  ],
};

type ModelTier = 'departments' | 'commander' | 'director' | 'judge' | 'agentReactions';

/**
 * Default BYO-key tier selections: flagship for forging, mid-tier for
 * structured output, cheapest for high-volume reactions.
 */
const DEFAULT_TIER_MODELS: Record<'openai' | 'anthropic', Record<ModelTier, string>> = {
  openai: {
    departments:    'gpt-5.4',
    commander:      'gpt-5.4-mini',
    director:       'gpt-5.4-mini',
    judge:          'gpt-5.4-mini',
    agentReactions: 'gpt-5.4-nano',
  },
  anthropic: {
    departments:    'claude-sonnet-5-5',
    commander:      'claude-haiku-5-5',
    director:       'claude-haiku-5-5',
    judge:          'claude-haiku-5-5',
    agentReactions: 'claude-haiku-5-5',
  },
};

const TIER_LABELS: Record<ModelTier, { label: string; help: string }> = {
  departments:    { label: 'Departments (forges)',   help: 'Writes code, schemas, test cases. Quality matters — cheap tier produces broken forges.' },
  commander:      { label: 'Commander',              help: 'Picks option from department reports. Mid-tier is fine.' },
  director:       { label: 'Event Director',         help: 'Generates crisis events as structured JSON batches.' },
  judge:          { label: 'Judge (code review)',    help: 'Reviews forged tool code for safety + correctness.' },
  agentReactions: { label: 'Agent Reactions',        help: 'One to two sentences per colonist per turn. Highest volume — pick cheapest.' },
};

/**
 * A provider as the server lists it in /admin-config: AgentOS's text
 * providers, each with whether it runs on this computer and the variables
 * its key and address are read from (src/engine/provider/providers.ts
 * `providerChoices`). The page keeps no list of its own.
 */
interface ProviderChoice {
  id: string;
  label: string;
  local: boolean;
  needsKey: boolean;
  keyEnv?: string;
  urlEnv?: string;
  defaultBaseUrl?: string;
  defaultModel?: string;
  /** True when the server's environment holds this provider's key. */
  keySet?: boolean;
}

/** True for the two providers whose keys have fields of their own on this page. */
function hasKeyFields(provider: string): provider is 'openai' | 'anthropic' {
  return provider === 'openai' || provider === 'anthropic';
}

/** True for an address on the machine that serves this page's server: localhost, 127.0.0.1 or [::1]. */
function isLoopbackAddress(address: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(address).hostname);
  } catch {
    return false;
  }
}

/**
 * What Settings says of a local provider: it needs no key, and where its
 * prompts go, read from the address typed (else the server's variable,
 * else the provider's own port on the server's machine). An address on
 * another machine is named as it is, with no claim that the prompts stay
 * on this one.
 */
function localModelNote(choice: ProviderChoice | undefined, typedAddress: string): string {
  const label = choice?.label ?? 'This provider';
  const address = typedAddress.trim();
  const where = !address
    ? `${choice?.urlEnv ?? 'the address'} in the server's .env, else ${choice?.defaultBaseUrl ?? 'its own port'} on the server's own machine`
    : isLoopbackAddress(address)
      ? `${address}, on the server's own machine`
      : address;
  return `${label} needs no key. Prompts go to ${where}. With Live Search off, nothing else is sent.`;
}

/** The providers /admin-config lists, read from its answer; an answer with none lists none. */
function readProviderChoices(value: unknown): ProviderChoice[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is ProviderChoice =>
    !!entry && typeof entry === 'object'
    && typeof (entry as ProviderChoice).id === 'string'
    && typeof (entry as ProviderChoice).label === 'string');
}

/**
 * Generic per-slot defaults so the Settings panel can render N actor
 * forms instead of just the original two. Indexes 0/1 keep their
 * legacy names (Actor A / Actor B + Visionary / Engineer archetypes)
 * so pair-mode runs feel identical to the pre-cohort UX; cohort slots
 * fall through to numbered defaults. Units are named for the scenario's
 * settlement.
 */
const COHORT_ARCHETYPES = [
  'The Visionary',
  'The Engineer',
  'The Diplomat',
  'The Maverick',
  'The Guardian',
  'The Strategist',
  'The Steward',
  'The Innovator',
];

function defaultLeader(idx: number, scenario: ScenarioLabelsInput): ActorFormData {
  const slotLetter = String.fromCharCode(65 + (idx % 26));
  return {
    name: `Actor ${slotLetter}`,
    archetype: COHORT_ARCHETYPES[idx] ?? 'The Strategist',
    unit: leaderUnit(scenario, idx),
    hexaco: { ...DEFAULT_HEXACO },
  };
}

/** A leader as /setup stored it after the last launch (readActiveRunActors). */
type StoredLeader = { aiAuthorship?: ActorFormData['aiAuthorship']; name?: string; archetype?: string; unit?: string; instructions?: string; description?: string; hexaco?: Record<string, number> };

/**
 * The default preset's leaders. Server's projectScenarioForClient ships
 * ScenarioPreset.leaders (engine-side field name); the legacy `actors`
 * alias is read for older fixtures.
 */
function presetLeadersOf(scenario: ScenarioClientPayload) {
  const preset = scenario.presets.find(p => p.id === 'default');
  return preset?.leaders ?? preset?.actors;
}

/**
 * Put `scenario`'s preset leaders into the form, `previous` being the
 * scenario the form showed before. `edits` holds what the person has
 * changed in each slot since the page opened, which stays. A slot the
 * preset does not fill keeps its person. Its unit takes the new scenario's
 * word when it is the previous scenario's default, or when this scenario
 * has leaders of its own and the stored roster that slot came from was
 * launched on another scenario (or does not say which). A slot the preset
 * fills takes the preset's leader; its unit stays when the stored roster
 * was launched on this scenario and the unit is not the previous
 * scenario's default. The hexaco is spread so per-trait edits never
 * mutate the preset shared through the scenario context.
 */
function withPresetLeaders(
  prev: ActorFormData[],
  previous: ScenarioLabelsInput,
  scenario: ScenarioClientPayload,
  rosterScenarioId: string | null,
  edits: ReadonlyArray<Partial<ActorFormData> | undefined>,
): ActorFormData[] {
  const leaders = presetLeadersOf(scenario);
  return prev.map((existing, idx) => {
    const edited = edits[idx];
    const preset = leaders?.[idx];
    const unitIsPreviousDefault = existing.unit === leaderUnit(previous, idx);
    if (!preset) {
      const rosterIsOtherScenario = leaders !== undefined && rosterScenarioId !== scenario.id;
      const unitIsStale = rosterIsOtherScenario || unitIsPreviousDefault;
      return unitIsStale && edited?.unit === undefined ? { ...existing, unit: leaderUnit(scenario, idx) } : existing;
    }
    const keepUnit = rosterScenarioId === scenario.id && !!existing.unit && !unitIsPreviousDefault;
    return {
      name: preset.name,
      archetype: preset.archetype,
      unit: keepUnit ? existing.unit : preset.unit ?? leaderUnit(scenario, idx),
      instructions: preset.instructions,
      description: preset.description,
      aiAuthorship: preset.aiAuthorship,
      hexaco: { ...preset.hexaco },
      ...edited,
    };
  });
}

/** Lower bound — Sim API rejects under 2 actors (non-fork paths). */
const MIN_ACTORS = 2;
/** Upper bound for the Settings panel UI. The server accepts up to
 *  300 (matches the Quickstart slider), but past ~8 the per-actor
 *  HEXACO form scroll becomes a lot to manage from this surface.
 *  Users wanting larger cohorts should use Quickstart's generate-N
 *  flow which produces actor configs from a single prompt. */
const MAX_ACTORS = 8;

export interface SettingsPanelProps {
  onClearLocal?: () => void;
  onWipeServer?: () => void;
  onOpenStoredData?: () => void;
  /** SSE events to feed the embedded EventLogPanel sub-tab. Optional
   *  so callers that don't care about Log (or mount Settings before the
   *  SSE pipe is ready) can omit it; the sub-tab just renders an empty
   *  log in that case. */
  events?: SimEvent[];
  /** Sub-tab to land on. Used by tab-routing redirects: `?tab=log`
   *  lands on `settings?subTab=log` for backward compat with deep
   *  links from before the merge. */
  initialSubTab?: SettingsSubTab;
}

/** Whether this page load already showed the field its address names. */
let fragmentShown = false;

/**
 * The element id the page's address names, such as `key-openai` from the
 * Run tab's add-key link. Hashes that hold parameters (`log=...`) name none.
 */
function fragmentId(): string | null {
  try {
    const id = decodeURIComponent(window.location.hash.slice(1));
    return /^[A-Za-z][\w-]*$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * Settings loads on demand, often after the browser looked for the
 * address's target and found none: the panel shows that field itself once,
 * when it renders.
 */
function useShowFragmentTarget() {
  useEffect(() => {
    const id = fragmentId();
    if (fragmentShown || !id) return undefined;
    const show = () => {
      const target = document.getElementById(id);
      if (!target) return false;
      fragmentShown = true;
      target.scrollIntoView({ block: 'center' });
      return true;
    };
    if (show()) return undefined;
    const watch = new MutationObserver(() => { if (show()) watch.disconnect(); });
    watch.observe(document.body, { childList: true, subtree: true });
    const stop = window.setTimeout(() => watch.disconnect(), 10_000);
    return () => {
      watch.disconnect();
      window.clearTimeout(stop);
    };
  }, []);
}

/** The Simulation settings, which Run settings opens. */
const RUN_SETTINGS_ID = 'run-settings';

/** The first Simulation setting a visitor can change, or the settings' group when the hosted demo locks them all. */
function runSettingsTarget(): HTMLElement | null {
  const group = document.getElementById(RUN_SETTINGS_ID);
  if (!group) return null;
  return group.querySelector<HTMLElement>('input:not([disabled]), select:not([disabled]), textarea:not([disabled])') ?? group;
}

/** What the visitor does that ends the hold on the Simulation settings: a key, a press, a touch or a wheel. */
const VISITOR_ACTS = ['keydown', 'pointerdown', 'touchstart', 'wheel'] as const;

/**
 * Holds the focus Run settings asked for while the tab settles: until the
 * visitor acts, a focus the page loses to its body (a field the tab renders
 * late, replaces or disables while its answers arrive, as on a slow phone)
 * goes back to the first Simulation setting the visitor can change. Focus
 * the page moves to another control stays there. Returns the release.
 */
function holdRunSettingsFocus(): () => void {
  let frame = 0;
  const restore = () => {
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      runSettingsTarget()?.focus();
    });
  };
  const watch = new MutationObserver(restore);
  watch.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'hidden', 'inert', 'class', 'style'],
  });
  document.addEventListener('focusout', restore, true);
  const release = () => {
    watch.disconnect();
    window.cancelAnimationFrame(frame);
    document.removeEventListener('focusout', restore, true);
    for (const act of VISITOR_ACTS) document.removeEventListener(act, release, true);
  };
  for (const act of VISITOR_ACTS) document.addEventListener(act, release, { capture: true, passive: true });
  restore();
  return release;
}

export function SettingsPanel({ events = [], initialSubTab = 'config', onClearLocal, onWipeServer, onOpenStoredData }: SettingsPanelProps = {}) {
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);
  const openAiField = useRef<HTMLInputElement>(null);
  const anthropicField = useRef<HTMLInputElement>(null);
  const focusedKeyField = useRef(false);
  useEffect(() => {
    if (focusedKeyField.current) return undefined;
    const href = window.location.href;
    const named = settingsKeyFocusField(href);
    // Run settings focuses the run's turns, the first of the Simulation settings, and holds them while the tab settles.
    if (named === null && requestsRunSettingsFocus(href)) {
      focusedKeyField.current = true;
      runSettingsTarget()?.focus();
      return holdRunSettingsFocus();
    }
    // A key link focuses its provider's key field.
    const target = named === 'anthropic' ? anthropicField.current
      : named === 'openai' ? openAiField.current : null;
    if (!target) return undefined;
    focusedKeyField.current = true;
    target.focus();
    return undefined;
  }, [subTab]);
  useShowFragmentTarget();
  // Persist sub-tab in the URL so refresh / shared links land back on
  // the user's last open panel. 'config' is the default — omit the
  // param for that case to keep the URL clean.
  const handleSubTabChange = useCallback((next: SettingsSubTab) => {
    setSubTab(next);
    setSubTabUrlParam(next === 'config' ? null : next);
  }, []);
  // The header's status asks for the key field while this tab may already be
  // open, on its form or on Event Log: show the form and focus the field. The
  // ask is held while Forget my keys disables the fields (below).
  const [keyAsked, setKeyAsked] = useState(false);
  useEffect(() => {
    const ask = () => {
      handleSubTabChange('config');
      setKeyAsked(true);
    };
    window.addEventListener(SETTINGS_KEY_REQUEST, ask);
    return () => window.removeEventListener(SETTINGS_KEY_REQUEST, ask);
  }, [handleSubTabChange]);
  const scenario = useScenarioContext();
  const scenarioReady = useScenarioReady();
  const labels = useScenarioLabels();
  const navigateTab = useDashboardNavigation();
  const runStart = useRunStart();

  // The form starts from the leaders of the most recent /setup launch (or
  // slot defaults), so a run with 3+ actors resumes here with its full
  // roster, and a compiled scenario (which ships no presets) shows the
  // actors its last run was launched with. The scenario's preset leaders
  // then go in by one rule (withPresetLeaders), at once when the scenario
  // is already loaded (Settings opened from another tab) and when GET
  // /scenario answers after a fresh load, so both show the same form.
  // Reading the property throws where the browser refuses storage, so it
  // goes through safeLocalStorage and the form starts from the defaults.
  const storage = safeLocalStorage();
  const persistedActors = storage ? readActiveRunActors(storage) : null;
  const [rosterScenarioId] = useState(() => (storage ? readActiveRunScenarioId(storage) : null));
  const [actors, setActors] = useState<ActorFormData[]>(() => {
    const count = Math.max(
      MIN_ACTORS,
      Math.min(MAX_ACTORS, Math.max(presetLeadersOf(scenario)?.length ?? 0, persistedActors?.length ?? 0)),
    );
    const stored = Array.from({ length: count }, (_, idx): ActorFormData => {
      const fallback = persistedActors?.[idx] as StoredLeader | undefined;
      if (!fallback?.name) return defaultLeader(idx, scenario);
      return {
        name: fallback.name,
        archetype: fallback.archetype ?? '',
        unit: fallback.unit ?? leaderUnit(scenario, idx),
        instructions: fallback.instructions,
        description: fallback.description,
        aiAuthorship: fallback.aiAuthorship,
        hexaco: { ...(fallback.hexaco ?? DEFAULT_HEXACO) },
      };
    });
    return withPresetLeaders(stored, scenario, scenario, rosterScenarioId, []);
  });

  // Re-populate from presets when scenario data loads (async fetch).
  // Depend on presets length because the fallback has presets:[] but
  // the same id. What the person has changed in each slot since the page
  // opened stays.
  const edits = useRef<Array<Partial<ActorFormData>>>([]);
  const lastScenario = useRef<ScenarioLabelsInput>(scenario);
  useEffect(() => {
    const previous = lastScenario.current;
    lastScenario.current = scenario;
    setActors(prev => withPresetLeaders(prev, previous, scenario, rosterScenarioId, edits.current));
  }, [scenario.id, scenario.presets.length]);

  const updateActor = useCallback((idx: number, next: ActorFormData) => {
    setActors(prev => prev.map((a, i) => {
      if (i !== idx) return a;
      const changed = (Object.keys(next) as Array<keyof ActorFormData>).filter(key => next[key] !== a[key]);
      edits.current[idx] = { ...edits.current[idx], ...Object.fromEntries(changed.map(key => [key, next[key]])) };
      return next;
    }));
  }, []);

  const addActor = useCallback(() => {
    setActors(prev => (prev.length < MAX_ACTORS ? [...prev, defaultLeader(prev.length, scenario)] : prev));
  }, [scenario]);

  const removeActor = useCallback((idx: number) => {
    edits.current.splice(idx, 1);
    setActors(prev => (prev.length > MIN_ACTORS ? prev.filter((_, i) => i !== idx) : prev));
  }, []);
  const [turns, setTurns] = useState(scenario.setup.defaultTurns);
  const [seed, setSeed] = useState(scenario.setup.defaultSeed);
  const [startTime, setStartTime] = useState(scenario.setup.defaultStartTime);
  const [timePerTurn, setTimePerTurn] = useState(scenario.setup.defaultTimePerTurn || 0);
  const [population, setPopulation] = useState(scenario.setup.defaultPopulation);
  // Follow the active scenario. useScenario starts with the Mars Genesis
  // fallback until GET /scenario resolves, so a form mounted before that
  // would otherwise keep Mars's start time, seed and population and
  // launch a different scenario with them. The effect also picks up a
  // scenario that changes under a mounted form. A field the person has
  // already typed in keeps their value; the scenario dropdown reloads the
  // page, which starts the form over.
  const editedSetupFields = useRef(new Set<'turns' | 'seed' | 'startTime' | 'timePerTurn' | 'population'>());
  useEffect(() => {
    const edited = editedSetupFields.current;
    if (!edited.has('turns')) setTurns(scenario.setup.defaultTurns);
    if (!edited.has('seed')) setSeed(scenario.setup.defaultSeed);
    if (!edited.has('startTime')) setStartTime(scenario.setup.defaultStartTime);
    if (!edited.has('timePerTurn')) setTimePerTurn(scenario.setup.defaultTimePerTurn || 0);
    if (!edited.has('population')) setPopulation(scenario.setup.defaultPopulation);
  }, [
    scenario.id,
    scenario.setup.defaultTurns,
    scenario.setup.defaultSeed,
    scenario.setup.defaultStartTime,
    scenario.setup.defaultTimePerTurn,
    scenario.setup.defaultPopulation,
  ]);
  // Settings opens on the provider chosen here last, launched or not.
  const [choiceAtOpen] = useState(() => {
    const storage = safeLocalStorage();
    return storage ? readModelChoice(storage) : null;
  });
  const [provider, setProvider] = useState(choiceAtOpen?.provider ?? 'openai');
  // The providers the server lists, and for one with no tiers of its own
  // here (a model on this computer) the model and the address its calls go to.
  const [providerChoices, setProviderChoices] = useState<ProviderChoice[]>([]);
  const [providerModel, setProviderModel] = useState(choiceAtOpen?.model ?? '');
  const [providerBaseUrl, setProviderBaseUrl] = useState(choiceAtOpen?.baseUrl ?? '');
  /** Saved as it is chosen: the Digital twin tab, Studio and Quickstart send their model calls here with no launch first. */
  const rememberChoice = (choice: ModelChoice) => {
    const storage = safeLocalStorage();
    if (storage) writeModelChoice(storage, choice);
  };
  /**
   * Choose a provider. A model or an address typed for one provider is
   * that provider's: a switch to another clears them, so its calls take
   * its own default.
   */
  const chooseProvider = (next: string) => {
    if (next === provider) return;
    setProvider(next);
    setProviderModel('');
    setProviderBaseUrl('');
    rememberChoice({ provider: next });
  };
  const [liveSearch, setLiveSearch] = useState(false);
  const [economicsProfile, setEconomicsProfile] = useState<DashboardEconomicsProfileId>('balanced');
  const [launching, setLaunching] = useState(false);
  const [status, setStatus] = useState('');
  const [scenarios, setScenarios] = useState<Array<{ id: string; name: string; description: string; departments: number }>>([]);
  const [activeId, setActiveId] = useState(scenario.id);

  // API key state: env flags tell us what's configured server-side; overrides are user-entered values
  const [envKeys, setEnvKeys] = useState<Record<string, boolean>>({});
  const [hostedDemo, setHostedDemo] = useState(false);
  // The server's ADMIN_WRITE setting, from /admin-config: the Admin Token
  // field shows only where admin writes are on.
  const [adminWrite, setAdminWrite] = useState(false);
  const [serverMode, setServerMode] = useState<DashboardServerMode>('local_demo');
  // Demo caps fetched from the server so lock labels read the current
  // effective numbers (driven by PARACOSM_DEMO_MAX_TURNS env var on
  // prod) instead of a stale client-side constant.
  const [demoCaps, setDemoCaps] = useState<{ maxTurns: number; maxPopulation: number; maxActiveDepartments: number }>({
    maxTurns: 6, maxPopulation: 30, maxActiveDepartments: 3,
  });
  const [keyOverrides, setKeyOverrides] = useState(readTabKeyOverrides);
  const [keyIdleMinutes, setKeyIdleMinutes] = useState<number | null>(null);
  const [forgettingKeys, setForgettingKeys] = useState(false);
  const [keyNotice, setKeyNotice] = useState('');
  // The status's ask for the key field, once the field takes focus again.
  useEffect(() => {
    if (!keyAsked || forgettingKeys) return;
    openAiField.current?.focus();
    setKeyAsked(false);
  }, [keyAsked, forgettingKeys]);
  const transportNotice = visitorKeyTransportError();
  const keyEntry = useRef<{ provider: keyof KeyOverrides; started: number } | null>(null);

  function updateKey(provider: keyof KeyOverrides, value: string) {
    const next = { ...keyOverrides, [provider]: value };
    writeTabKeyOverrides(next);
    setKeyOverrides(next);
    setKeyNotice('');
  }

  async function forgetKeys() {
    setForgettingKeys(true);
    forgetTabKeyOverrides();
    setKeyOverrides({});
    setKeyNotice('');
    try {
      // The run this tab started holds a key of the visitor's too, also where
      // the browser's visitor id is not the one it was started under.
      const response = await fetch('/forget-keys', { method: 'POST', headers: tabRunHeader(readTabRun()?.runKey) });
      if (!response.ok) throw new Error('Server cleanup failed');
      setKeyNotice('Keys forgotten. Your held run and chat agents have been cleared.');
    } catch {
      setKeyNotice('Keys cleared from this tab. Select Forget my keys again to retry server cleanup.');
    } finally {
      setForgettingKeys(false);
    }
  }

  // Per-tier model choices for BYO-key users. Initialised from defaults for
  // the currently selected provider; reset whenever the provider changes so
  // the UI never shows claude-* values while provider='openai' (or vice
  // versa). Hidden entirely when the server is in hosted-demo mode and no
  // user override has been entered — the server forces DEMO_MODELS on that
  // path so user-picked values would be ignored.
  const [tierModels, setTierModels] = useState<Record<ModelTier, string>>(
    DEFAULT_TIER_MODELS[provider as 'openai' | 'anthropic'] ?? DEFAULT_TIER_MODELS.openai,
  );
  useEffect(() => {
    const p = (provider as 'openai' | 'anthropic');
    if (DEFAULT_TIER_MODELS[p]) setTierModels(DEFAULT_TIER_MODELS[p]);
  }, [provider]);

  // Show the per-tier model picker when ANY LLM key is available AND the
  // server is not operating as a hosted demo. On local dev the .env keys
  // belong to the user, so env presence is enough. On the hosted Linode
  // the server sets PARACOSM_HOSTED_DEMO=true and env keys belong to the
  // host — picker then requires an explicit session override from the user.
  // A key counts as the server reads it: a blank or masked value (`sk-...`)
  // is no key, so it neither unlocks the page nor is posted.
  const hasSessionLlmKey = hasSessionProviderKey(keyOverrides);
  // Saved means this tab holds the provider keys the form shows: a write the
  // browser refused leaves the old value, or none, behind.
  const formProviderKeys = sessionProviderKeys(keyOverrides);
  const tabProviderKeys = sessionProviderKeys(readTabKeyOverrides());
  const savedProvider = hasSessionLlmKey
    && tabProviderKeys.apiKey === formProviderKeys.apiKey
    && tabProviderKeys.anthropicKey === formProviderKeys.anthropicKey;
  const hasEnvLlmKey = !!envKeys.openai || !!envKeys.anthropic;
  const canPickModels = hasSessionLlmKey || (!hostedDemo && hasEnvLlmKey);
  // `hasUserLlmKey` controls whether launch() attaches `config.models`.
  // The server only honors tier picks when the request includes a session
  // key OR when hosted-demo mode is off (local dev trusts env keys as the
  // user's own). Same contract as applyDemoCaps on the server side.
  const hasUserLlmKey = hasSessionLlmKey || (!hostedDemo && hasEnvLlmKey);
  const effectiveEconomicsProfile: DashboardEconomicsProfileId =
    hostedDemo && !hasSessionLlmKey ? 'economy' : economicsProfile;
  const serverModeInfo = describeServerMode(serverMode);
  const isLocked = hostedDemo && !hasSessionLlmKey;
  // A host-paid run on the hosted demo runs on OpenAI whatever the page
  // posts (applyDemoCaps on the server), so the locked page shows and
  // posts OpenAI.
  const effectiveProvider = isLocked ? 'openai' : provider;
  // The provider's facts as the server gave them; a provider other than
  // OpenAI and Anthropic takes a model name, and one on this computer an
  // address, in place of the key fields and the tier picker.
  const providerChoice = providerChoices.find(choice => choice.id === effectiveProvider);
  const keyFieldProvider = hasKeyFields(effectiveProvider);
  const localProvider = providerChoice?.local === true;
  const providerOptions = providerChoices.some(choice => choice.id === effectiveProvider)
    ? providerChoices
    : [{ id: effectiveProvider, label: effectiveProvider === 'openai' ? 'OpenAI' : effectiveProvider === 'anthropic' ? 'Anthropic' : effectiveProvider, local: false, needsKey: true }, ...providerChoices];

  const refreshScenarioCatalog = useCallback(() => {
    fetch('/scenarios')
      .then(r => r.json())
      .then(d => {
        setScenarios(d.scenarios || []);
        setActiveId(d.active);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshScenarioCatalog();
    // Fetch which API keys are configured from .env + hosted-demo flag
    fetch('/admin-config')
      .then(r => r.json())
      .then(data => {
        if (data.keys) setEnvKeys(data.keys);
        if (typeof data.visitorKeyIdleMinutes === 'number') setKeyIdleMinutes(data.visitorKeyIdleMinutes);
        if (typeof data.hostedDemo === 'boolean') setHostedDemo(data.hostedDemo);
        if (typeof data.adminWrite === 'boolean') setAdminWrite(data.adminWrite);
        if (typeof data.serverMode === 'string') setServerMode(data.serverMode as DashboardServerMode);
        setProviderChoices(readProviderChoices(data.providers));
        if (data.demoCaps && typeof data.demoCaps.maxTurns === 'number') {
          setDemoCaps({
            maxTurns: data.demoCaps.maxTurns,
            maxPopulation: data.demoCaps.maxPopulation ?? 30,
            maxActiveDepartments: data.demoCaps.maxActiveDepartments ?? 3,
          });
        }
      })
      .catch(() => {});
    return subscribeScenarioUpdates(window, refreshScenarioCatalog);
  }, [refreshScenarioCatalog]);

  const switchScenario = async (id: string) => {
    if (id === activeId) return;
    try {
      const res = await fetch('/scenario/switch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        // The pick is this visitor's cookie now; the reload loads it and
        // skips the run the server still holds from before.
        markScenarioSwitched();
        window.location.reload();
      }
    } catch {}
  };

  const launch = useCallback(async () => {
    if (!scenarioReady) return;
    // OpenAI and Anthropic keys go with a run on one of those two only: a
    // model on this computer takes none, and another provider reads its
    // key from the server's environment.
    const keys: Record<string, unknown> = keyFieldProvider ? { ...sessionProviderKeys(keyOverrides) } : {};
    if (keyOverrides.serper) keys.serperKey = keyOverrides.serper;
    if (keyOverrides.firecrawl) keys.firecrawlKey = keyOverrides.firecrawl;
    if (keyOverrides.tavily) keys.tavilyKey = keyOverrides.tavily;
    if (keyOverrides.cohere) keys.cohereKey = keyOverrides.cohere;
    const transportError = visitorKeyTransportError(keys);
    if (transportError) {
      setStatus(transportError);
      return;
    }
    const started = performance.now();
    setLaunching(true);
    setStatus('Starting...');
    try {
      const config: Record<string, unknown> = {
        actors: actors.map(actorForLaunch),
        provider: effectiveProvider, turns, seed, startTime, timePerTurn: timePerTurn || undefined, population, liveSearch,
        activeDepartments: scenario.departments.map(d => d.id),
        economics: { profileId: effectiveEconomicsProfile },
        // A provider with no tiers here runs every role on the model named
        // (else the provider's default), at the address named for a model on
        // this computer (else OLLAMA_BASE_URL, else its own port).
        ...(!keyFieldProvider && providerModel.trim()
          ? { models: { commander: providerModel.trim(), departments: providerModel.trim(), director: providerModel.trim(), judge: providerModel.trim(), agentReactions: providerModel.trim() } }
          : {}),
        // An address is only ever typed for a model on this computer, so one
        // saved is sent before the server's list of providers is in too.
        ...(!keyFieldProvider && providerBaseUrl.trim() ? { baseUrl: providerBaseUrl.trim() } : {}),
        // Names the scenario this config is for, so the re-run button
        // never posts it to another one (isLastLaunchFor).
        scenarioId: scenario.id,
      };
      // Persist the last-launched config shape so a "re-run with seed+1"
      // button on the completed-sim screen can reuse it without asking
      // the user to fill the Settings form again. Only store
      // non-sensitive fields — API keys already live under
      // paracosm:keyOverrides with their own retention semantics.
      try {
        localStorage.setItem('paracosm:lastLaunchConfig', JSON.stringify(config));
      } catch { /* quota or privacy mode — silent */ }
      // Persist the leaders the user is about to launch so the live SIM
      // header has names available during the SSE connect-and-replay
      // window. Without this, compiled-scenario runs render the
      // alphabetic placeholder until status:parallel lands.
      const launchStorage = safeLocalStorage();
      if (launchStorage) writeActiveRunActors(launchStorage, actors, scenario.id);
      // Per-tier model overrides only apply when the user is paying. The
      // server enforces DEMO_MODELS otherwise, so sending these without a
      // key would be silently overwritten.
      if (hasUserLlmKey && keyFieldProvider) {
        config.models = { ...tierModels };
      }
      const res = await fetch('/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Tier 2 Spec 2B: UI-initiated runs capture kernel snapshots
        // so every turn is fork-eligible from the Reports tab.
        body: JSON.stringify({ ...config, ...keys, captureSnapshots: true }),
      });
      const data = await res.json();
      if (res.status === 429) {
        sendRunEvent('daily_limit_reached', performance.now() - started);
        sendRunEvent('simulation_failed', performance.now() - started);
        setStatus(`Rate limited: ${data.error || 'too many simulations'}`);
        setLaunching(false);
        return;
      }
      if (data.redirect) {
        sendRunEvent('simulation_started', performance.now() - started);
        // The server took the run: it replaces the Digital Twin views.
        runStart(typeof data.runKey === 'string' ? data.runKey : undefined, hasSessionLlmKey);
        setStatus('Running...');
        keepTabRun(data.runKey, data.runToken);
        emitLaunched(window, data);
        const targetHref = resolveSetupRedirectHref(window.location.href, data.redirect);
        const resolvedTab = getDashboardTabFromHref(targetHref);
        navigateTab(resolvedTab === 'about' ? 'sim' : resolvedTab as Exclude<typeof resolvedTab, 'about'>);
      } else {
        sendRunEvent('simulation_failed', performance.now() - started);
        setStatus(`Error: ${data.error || 'unknown'}`);
        setLaunching(false);
      }
    } catch (err) {
      sendRunEvent('simulation_failed', performance.now() - started);
      setStatus(`Failed: ${err}`);
      setLaunching(false);
    }
  }, [actors, turns, seed, startTime, timePerTurn, population, effectiveProvider, liveSearch, navigateTab, runStart, scenario, scenarioReady, keyOverrides, tierModels, hasUserLlmKey, hasSessionLlmKey, effectiveEconomicsProfile, keyFieldProvider, providerModel, providerBaseUrl]);

  const inputCls = (locked: boolean) =>
    [styles.input, locked ? styles.locked : ''].filter(Boolean).join(' ');

  return (
    <div className={styles.root}>
      <SubTabNav
        options={SETTINGS_SUB_TABS}
        active={subTab}
        onChange={handleSubTabChange}
        ariaLabel="Settings sub-navigation"
      />
      {subTab === 'log' && <EventLogPanel events={events} />}
      {subTab === 'config' && (
    <div className={`settings-content ${styles.content}`}>
      {/* Prior-runs CTA — surfaces saved sessions at the top so users
          who don't want to spend credits can replay an existing run
          turn-by-turn without touching any API keys. Hides itself when
          no saved runs exist or the session store is unavailable. */}
      <LoadPriorRunsCTA />
      {/* Scenario Selector */}
      {scenarios.length > 0 && (
        <div className={`responsive-stack ${styles.scenarioRow}`}>
          <label htmlFor="scenario-select" style={SETTINGS_LABEL_STYLE} className={styles.scenarioLabel}>
            Scenario
          </label>
          <select
            id="scenario-select"
            className={`pc-select ${styles.scenarioSelect}`}
            value={activeId}
            onChange={e => switchScenario(e.target.value)}
          >
            {scenarios.map(s => {
              const sourceTag = s.description?.includes('(memory)')
                ? ' [memory]'
                : s.description?.includes('(disk)')
                ? ' [disk]'
                : s.description?.includes('compiled')
                ? ' [compiled]'
                : '';
              return (
                <option key={s.id} value={s.id}>
                  {s.id === activeId ? '● ' : ''}{s.name} ({s.departments} depts){sourceTag}
                </option>
              );
            })}
          </select>
          <span className={styles.scenarioActiveTag}>
            Active: <strong className={styles.scenarioActiveValue}>{activeId}</strong>
          </span>
        </div>
      )}

      <h2 className={styles.h2}>{scenario.labels.name}</h2>
      {scenario.labels.tagline && (
        <p className={styles.scenarioTagline}>{scenario.labels.tagline}</p>
      )}
      <p className={styles.lead}>
        Configure your leaders and launch. {scenario.departments.length} departments: {scenario.departments.map(d => d.label).join(', ')}.
      </p>
      {scenario.sourceUrl && (
        <p className={styles.scenarioSourceLink}>
          <a
            href={scenario.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            View scenario JSON on GitHub →
          </a>
        </p>
      )}
      <p className={styles.leadHint}>
        Server mode: <strong className={styles.leadStrong}>{serverModeInfo.label}</strong>. {serverModeInfo.description}
      </p>

      {/* Leaders grid. Renders N actor forms (2 ≤ N ≤ MAX_ACTORS).
          Pair-mode runs (2 actors) layout in the responsive-grid-2
          column pair; cohort runs (3+) flow into a responsive grid so
          larger cohorts stack two-per-row instead of one column per
          slot. Each card carries a Remove button when the cohort is
          past MIN_ACTORS; the bottom of the section has an "Add
          actor" CTA that pushes a slot-defaulted new actor until the
          cohort hits MAX_ACTORS. */}
      <div className={`${actors.length > 2 ? 'responsive-grid-cohort' : 'responsive-grid-2'} ${styles.leadersGrid}`}>
        {actors.map((actor, idx) => (
          <div key={idx} className={styles.leaderCardWrap} style={{ position: 'relative' }}>
            <ActorConfig
              label={`Commander ${String.fromCharCode(65 + (idx % 26))}`}
              sideColor={getActorColorVar(idx)}
              data={actor}
              onChange={(next) => updateActor(idx, next)}
            />
            {actors.length > MIN_ACTORS && (
              <button
                type="button"
                onClick={() => removeActor(idx)}
                className={styles.leaderRemoveBtn}
                aria-label={`Remove ${actor.name || `actor ${idx + 1}`} from the cohort`}
                title="Remove this actor"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      <div className={styles.leadersAddRow}>
        {actors.length < MAX_ACTORS ? (
          <button
            type="button"
            onClick={addActor}
            className={styles.leaderAddBtn}
            aria-label="Add another actor to the cohort"
          >
            + Add actor ({actors.length}/{MAX_ACTORS})
          </button>
        ) : (
          <span className={styles.leaderAddCap}>
            Max {MAX_ACTORS} actors from Settings · use Quickstart's generate-N flow for larger cohorts.
          </span>
        )}
      </div>

      {/* Simulation config */}
      <fieldset className={styles.fieldset} id={RUN_SETTINGS_ID} tabIndex={-1}>
        <legend style={SETTINGS_SECTION_HEADER_STYLE} className={styles.legend}>
          Simulation
        </legend>
        {/* Demo-mode cap hint: rendered inline with the Simulation
            fieldset so users see what values the server will force
            before they hit Launch. Mirrors applyDemoCaps on the
            backend. Disappears once a session LLM key is entered. */}
        {isLocked && (
          <div className={styles.demoBanner}>
            <strong className={styles.demoBannerLabel}>Demo caps will apply:</strong>{' '}
            turns clamped to {demoCaps.maxTurns}, population to {demoCaps.maxPopulation}, active departments to {demoCaps.maxActiveDepartments}.
            Values you enter below are honored up to those ceilings. Add a
            session API key above to lift the caps.
          </div>
        )}
        <div className={`responsive-grid-4 ${styles.simRow5}`}>
          <div>
            <label htmlFor="turns-input" style={SETTINGS_LABEL_STYLE}>
              Turns
              {isLocked && (
                <span className={styles.lockTag} title={`Hosted demo caps turns at ${demoCaps.maxTurns}. Add a session API key to unlock.`}>
                  🔒 demo:{demoCaps.maxTurns}
                </span>
              )}
            </label>
            <input
              id="turns-input"
              type="number"
              value={isLocked ? demoCaps.maxTurns : turns}
              onChange={e => { editedSetupFields.current.add('turns'); setTurns(parseInt(e.target.value) || scenario.setup.defaultTurns); }}
              min={1}
              max={20}
              disabled={isLocked}
              className={inputCls(isLocked)}
              title={isLocked ? `Locked at ${demoCaps.maxTurns} in hosted demo mode. Add your own OpenAI or Anthropic key above to unlock full scope.` : ''}
            />
          </div>
          <div>
            <label htmlFor="ypt-input" style={SETTINGS_LABEL_STYLE}>{labels.Times}/Turn</label>
            <input
              id="ypt-input"
              type="number"
              value={timePerTurn}
              onChange={e => { editedSetupFields.current.add('timePerTurn'); setTimePerTurn(parseInt(e.target.value) || 0); }}
              min={0}
              max={50}
              placeholder="auto"
              title={`${labels.Times} per turn. 0 = accelerating schedule (default). 1 = 1 ${labels.time} per turn. 5 = 5 ${labels.times} per turn.`}
              className={styles.input}
            />
          </div>
          <div>
            <label htmlFor="seed-input" style={SETTINGS_LABEL_STYLE}>Seed</label>
            <input id="seed-input" type="number" value={seed} onChange={e => { editedSetupFields.current.add('seed'); setSeed(parseInt(e.target.value) || scenario.setup.defaultSeed); }} className={styles.input} />
          </div>
          <div>
            <label htmlFor="time-input" style={SETTINGS_LABEL_STYLE}>Start {labels.Time}</label>
            <input id="time-input" type="number" value={startTime} onChange={e => { editedSetupFields.current.add('startTime'); setStartTime(parseInt(e.target.value) || scenario.setup.defaultStartTime); }} className={styles.input} />
          </div>
          <div>
            <label htmlFor="pop-input" style={SETTINGS_LABEL_STYLE}>
              Population
              {isLocked && (
                <span className={styles.lockTag} title="Hosted demo caps population at 30. Add a session API key to unlock.">
                  🔒 demo:30
                </span>
              )}
            </label>
            <input
              id="pop-input"
              type="number"
              value={isLocked ? 30 : population}
              onChange={e => { editedSetupFields.current.add('population'); setPopulation(parseInt(e.target.value) || scenario.setup.defaultPopulation); }}
              disabled={isLocked}
              className={inputCls(isLocked)}
              title={isLocked ? 'Locked at 30 in hosted demo mode. Add your own OpenAI or Anthropic key above to unlock full scope.' : ''}
            />
          </div>
        </div>
        <div className={`responsive-grid-3 ${styles.grid3}`}>
          <div>
            <label htmlFor="provider-select" style={SETTINGS_LABEL_STYLE}>
              Provider
              {isLocked && <span className={styles.lockTag}>🔒 demo:openai</span>}
            </label>
            <select
              id="provider-select"
              className={`pc-select ${inputCls(isLocked)}`}
              value={effectiveProvider}
              onChange={e => chooseProvider(e.target.value)}
              disabled={isLocked}
              title={isLocked ? 'Locked to OpenAI in hosted demo mode. Add your own OpenAI or Anthropic key above to choose the provider.' : ''}
            >
              {providerOptions.map(choice => (
                <option key={choice.id} value={choice.id}>
                  {choice.local ? `${choice.label} (this computer)` : choice.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="search-select" style={SETTINGS_LABEL_STYLE}>Live Search</label>
            <select id="search-select" className={`pc-select ${styles.input}`} value={String(liveSearch)} onChange={e => setLiveSearch(e.target.value === 'true')}>
              <option value="false">Off</option>
              <option value="true">On (requires search API keys)</option>
            </select>
          </div>
          <div>
            <label htmlFor="economics-select" style={SETTINGS_LABEL_STYLE}>
              Economics
              {isLocked && <span className={styles.lockTag}>🔒 forced:economy</span>}
            </label>
            <select
              id="economics-select"
              className={`pc-select ${inputCls(isLocked)}`}
              value={effectiveEconomicsProfile}
              onChange={e => setEconomicsProfile(e.target.value as DashboardEconomicsProfileId)}
              disabled={isLocked}
              title={ECONOMICS_PROFILE_OPTIONS.find(option => option.value === effectiveEconomicsProfile)?.description}
            >
              {ECONOMICS_PROFILE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <div className={styles.fieldHint}>
              {ECONOMICS_PROFILE_OPTIONS.find(option => option.value === effectiveEconomicsProfile)?.description}
            </div>
          </div>
        </div>
        {!keyFieldProvider && (
          <div className={`responsive-grid-2 ${styles.grid2} ${styles.providerFields}`} data-testid="settings-provider-model">
            <div>
              <label htmlFor="provider-model-input">Model</label>
              <input
                id="provider-model-input"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={providerModel}
                onChange={e => {
                  setProviderModel(e.target.value);
                  rememberChoice({ provider, model: e.target.value, baseUrl: providerBaseUrl });
                }}
                placeholder={providerChoice?.defaultModel ?? 'Model name'}
                className={styles.input}
                aria-describedby="provider-model-hint"
              />
              <div id="provider-model-hint" className={styles.fieldHint}>
                {localProvider
                  ? `Every role runs on this model. Pull it first: ollama pull ${providerModel.trim() || providerChoice?.defaultModel || '<model>'}.`
                  : 'Every role runs on this model.'}
                {providerChoice?.defaultModel && ` Empty: ${providerChoice.defaultModel}.`}
              </div>
            </div>
            {localProvider && (
              <div>
                <label htmlFor="provider-base-url-input">Address</label>
                <input
                  id="provider-base-url-input"
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={providerBaseUrl}
                  onChange={e => {
                    setProviderBaseUrl(e.target.value);
                    rememberChoice({ provider, model: providerModel, baseUrl: e.target.value });
                  }}
                  placeholder={providerChoice?.defaultBaseUrl ?? 'http://localhost:11434'}
                  className={styles.input}
                  aria-describedby="provider-base-url-hint"
                />
                <div id="provider-base-url-hint" className={styles.fieldHint}>
                  {`Where ${providerChoice?.label ?? 'the model'} listens on this computer. Empty: ${providerChoice?.urlEnv ?? 'the address variable'} in the server's .env, else ${providerChoice?.defaultBaseUrl ?? 'its default port'}.`}
                </div>
              </div>
            )}
          </div>
        )}
      </fieldset>

      {/* API Keys */}
      <fieldset className={`${styles.fieldset} ${styles.keyGroup}`} data-testid="settings-key-group">
        <legend className={styles.legend} data-text="heading">
          API Keys
        </legend>
        <div className={styles.keysIntro} data-text="body">
          <p className={styles.keysIntroPara}>
            <strong className={styles.keysIntroBoldNeutral}>How key resolution works:</strong> The server checks for keys in this order:
            this tab's keys below, then the server .env file.
          </p>
          <p className={styles.keysIntroPara}>
            <strong className={styles.keysIntroBoldGreen}>Rate limiting:</strong> The hosted demo limits simulations per IP per day when using the server's API keys.
            Provide your own <strong>OpenAI</strong> or <strong>Anthropic</strong> key to bypass the rate limit and run unlimited simulations.
            Only one LLM provider key is required. If both are provided, the simulation uses whichever you select as the provider.
          </p>
          <p className={styles.keysIntroPara}>
            <strong className={styles.keysIntroBoldAmber}>Research and citations:</strong> Live web search requires at least one search key (Serper, Firecrawl, Tavily).
            Without any search key, departments fall back to the scenario's built-in research bundle. Cohere enables neural reranking of search results for higher-quality citations.
            These are optional enhancements, not required to run a simulation.
          </p>
          <p className={styles.keysIntroParaLast}>
            <strong className={styles.keysIntroBoldRust}>No keys at all?</strong> If neither a server .env key nor a session override exists for any LLM provider,
            the simulation cannot run. You need at least one OpenAI or Anthropic key configured somewhere{hostedDemo ? '.' : ', or a model on this computer: choose Ollama under Provider.'}
          </p>
        </div>
        {!keyFieldProvider && (
          <p className={styles.keysIntroPara} data-testid="settings-provider-key-note">
            {localProvider
              ? localModelNote(providerChoice, providerBaseUrl)
              : providerChoice?.keyEnv
                ? `${providerChoice.label} reads its key from ${providerChoice.keyEnv} in the server's .env${providerChoice.keySet ? ', which is set' : ', which is not set yet'}.`
                : `${providerChoice?.label ?? effectiveProvider} needs no key here.`}
          </p>
        )}
        {transportNotice && <p role="status" className={styles.launchStatus}>{transportNotice}</p>}
        <div className={`responsive-grid-2 ${styles.grid2}`}>
          {([
            ['openai', 'OpenAI', 'Required (or Anthropic). Powers commander, departments, crisis director.'],
            ['anthropic', 'Anthropic', 'Required (or OpenAI). Alternative LLM provider for all simulation roles.'],
            ['serper', 'Serper (search)', 'Optional. Enables live Google search for department research citations.'],
            ['firecrawl', 'Firecrawl (scrape)', 'Optional. Enables web page scraping for deeper research context.'],
            ['tavily', 'Tavily (search)', 'Optional. Additional search provider. Multiple providers improve coverage.'],
            ['cohere', 'Cohere (rerank)', 'Optional. Neural reranking of search results for citation quality.'],
          ] as const).filter(([key]) => keyFieldProvider || !hasKeyFields(key)).map(([key, label, desc]) => (
            <div key={key}>
              <label htmlFor={`key-${key}`}>
                {label}
                {envKeys[key] && <span className={styles.keyEnvTag}>(.env active)</span>}
              </label>
              <input
                id={`key-${key}`}
                ref={key === 'openai' ? openAiField : key === 'anthropic' ? anthropicField : undefined}
                type="password"
                autoComplete="off"
                data-clarity-mask="True"
                value={keyOverrides[key] ?? ''}
                disabled={forgettingKeys}
                onFocus={() => {
                  keyEntry.current = !keyOverrides[key]?.trim() ? { provider: key, started: performance.now() } : null;
                }}
                onChange={e => updateKey(key, e.target.value)}
                onBlur={e => {
                  const entry = keyEntry.current;
                  keyEntry.current = null;
                  if (entry?.provider === key && e.currentTarget.value.trim()) {
                    sendRunEvent('keys_added', performance.now() - entry.started);
                  }
                }}
                placeholder={envKeys[key] ? 'Using .env value' : 'Not configured'}
                className={`${styles.input} ph-no-capture ph-mask`}
              />
              <div className={styles.fieldHint}>{desc}</div>
            </div>
          ))}
        </div>
        <div className={styles.keyActions}>
          <button type="button" className={styles.leaderAddBtn} disabled={forgettingKeys} onClick={forgetKeys}>
            Forget my keys
          </button>
          {savedProvider && (
            <div className={styles.savedKey}>
              <span role="status">{KEY_SAVED_IN_TAB}</span>
              <a className={styles.keyLink} href={createDashboardTabHref(window.location.href, 'quickstart')}>{BACK_TO_RUN}</a>
            </div>
          )}
        </div>
        {keyNotice && <p className={styles.fieldHint} role="status">{keyNotice}</p>}
        <div className={styles.keysIntro} data-testid="visitor-key-notes" data-text="body">
          <p className={styles.keysIntroPara}>Runs on your key are billed to your OpenAI or Anthropic account, under your agreement with them.</p>
          {keyIdleMinutes !== null && (
            <p className={styles.keysIntroPara}>We send your key to our server for each run and chat you start. It stays in our server's memory while they are in use, for {keyIdleMinutes} minutes at most after you stop, and is never written to disk or to a log.</p>
          )}
          <p className={styles.keysIntroPara}>This browser tab keeps your key until you close it. &quot;Forget my keys&quot; removes it now.</p>
          <p className={styles.keysIntroPara}>Use a separate key with a spending limit, and delete it at your provider when you are done.</p>
          <p className={styles.keysIntroParaLast}>Or <a href="/#get-started">run paracosm on your own computer</a>, and your key never leaves it.</p>
        </div>
      </fieldset>

      {/* Per-tier model picker. Visible when the caller is paying for
          the run — either a session override is set, or env keys are
          configured and the server is not in hosted-demo mode (local
          dev). Matches the server-side contract: in hosted-demo mode,
          applyDemoCaps overwrites whatever models the client posts. */}
      {canPickModels && (provider === 'openai' || provider === 'anthropic') && (
        <fieldset className={styles.fieldset}>
          <legend style={SETTINGS_SECTION_HEADER_STYLE} className={styles.legend}>
            Model Tiers
          </legend>
          <div className={styles.modelTiersIntro}>
            Assign a model to each agent tier. Departments do the forging and benefit most from the flagship class.
            Agent reactions fan out to hundreds of parallel calls per turn and should be the cheapest class available.
            These overrides are only used when you run against your own API key.
          </div>
          <div className={`responsive-grid-2 ${styles.grid2}`}>
            {(Object.keys(TIER_LABELS) as ModelTier[]).map(tier => (
              <div key={tier}>
                <label htmlFor={`model-${tier}`} style={SETTINGS_LABEL_STYLE}>
                  {TIER_LABELS[tier].label}
                </label>
                <select
                  id={`model-${tier}`}
                  className={`pc-select ${styles.input}`}
                  value={tierModels[tier]}
                  onChange={e => setTierModels(prev => ({ ...prev, [tier]: e.target.value }))}
                >
                  {MODEL_OPTIONS[provider as 'openai' | 'anthropic'].map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <div className={styles.fieldHint}>
                  {TIER_LABELS[tier].help}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
      )}

      {!canPickModels && keyFieldProvider && (
        <div className={styles.demoMode}>
          <strong className={styles.demoModeStrong}>Demo mode.</strong>{' '}
          {hostedDemo
            ? `Runs against the host API keys are capped to ${demoCaps.maxTurns} turns, ${demoCaps.maxPopulation} colonists, ${demoCaps.maxActiveDepartments} departments, and the cheapest model class. Add your own OpenAI or Anthropic key above to unlock full scope and per-tier model selection.`
            : 'No API key configured. Add an OpenAI or Anthropic key above or set one in .env to enable simulations and the per-tier model picker.'}
        </div>
      )}

      {/* Admin token: the credential Save to Disk, the server wipe and the
          scenario delete send. Shown only where the server takes admin writes. */}
      {adminWrite && (
        <fieldset className={styles.fieldset}>
          <legend style={SETTINGS_SECTION_HEADER_STYLE} className={styles.legend}>
            Admin Token
          </legend>
          <AdminTokenField />
        </fieldset>
      )}

      {onClearLocal && (
        <StoredDataControls onClearLocal={onClearLocal} onWipeServer={onWipeServer} onOpen={onOpenStoredData} />
      )}

      {/* Scenarios are made and edited in Studio: one line where the editor stood. */}
      <p className={styles.scenariosLine} data-testid="settings-scenarios-line">
        Scenarios are made and edited in Studio. <a href="/sim?tab=studio">Open Studio</a>
      </p>

      {/* Launch */}
      <div className={`responsive-stack ${styles.launchRow}`}>
        <button
          onClick={launch}
          disabled={launching || !scenarioReady}
          aria-label={launching ? 'Simulation running' : scenarioReady ? 'Launch simulation' : 'Loading scenario'}
          className={styles.launchBtn}
        >
          {launching ? 'Running...' : scenarioReady ? 'Launch Simulation' : 'Loading scenario…'}
        </button>
        {status && <span role="status" className={styles.launchStatus}>{status}</span>}
      </div>
    </div>
      )}
    </div>
  );
}
