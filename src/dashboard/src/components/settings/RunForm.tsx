/**
 * The run form: the scenario list, the leaders, the run's figures and
 * Launch, with the saved runs to replay above them. It stands whole behind
 * one shut row of Settings until Run can do all it does. The provider, the
 * models and web search are chosen in their own places above it, and a launch
 * from here posts them as Run's Start does (chosenRunFields).
 *
 * @module paracosm/dashboard/settings/RunForm
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sendRunEvent } from '../../analytics/send';
import { useDashboardNavigation, useRunStart, useScenarioContext, useScenarioReady } from '../../App';
import { getActorColorVar } from '../../hooks/useGameState';
import {
  readActiveRunActors, readActiveRunScenarioId, writeActiveRunActors, type KeyOverrides, type ModelChoice,
} from '../../hooks/useLastLaunchConfig';
import type { ScenarioClientPayload } from '../../hooks/useScenario';
import { useScenarioLabels } from '../../hooks/useScenarioLabels';
import { leaderUnit, type ScenarioLabelsInput } from '../../hooks/useScenarioLabels.helpers';
import { actorForLaunch } from '../../run-payload';
import { emitLaunched, markScenarioSwitched, subscribeScenarioUpdates } from '../../scenario-sync';
import { getDashboardTabFromHref, resolveSetupRedirectHref } from '../../tab-routing';
import { keepTabRun, readTabRun, tabRunHeader } from '../../tab-run';
import { chosenRunFields, safeLocalStorage } from '../quickstart/first-screen/effectiveLaunch';
import type { AdminConfigState } from '../quickstart/first-screen/useServerFacts';
import { ActorConfig, type ActorFormData } from './ActorConfig';
import { LoadPriorRunsCTA } from './LoadPriorRunsCTA';
import { isTieredProvider } from './modelTiers';
import { onHostKeys, runProvider } from './runChoices';
import { hasSessionProviderKey, sessionProviderKeys, visitorKeyTransportError } from './sessionProviderKeys';
import styles from './RunForm.module.scss';

const DEFAULT_HEXACO: Record<string, number> = {
  openness: 0.5, conscientiousness: 0.5, extraversion: 0.5,
  agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5,
};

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

/** The figures of a run, which Run settings opens. */
export const RUN_SETTINGS_ID = 'run-settings';

/** What a free run is held to where the server has not named its own figures. */
const DEMO_CAPS = { maxTurns: 6, maxPopulation: 30, maxActiveDepartments: 3 };

export interface RunFormProps {
  /** The keys of this tab, as a launch posts them. */
  overrides: KeyOverrides;
  /** The provider, the cost profile, the models and web search as chosen above. */
  choice: ModelChoice;
  server: AdminConfigState;
}

export function RunForm({ overrides, choice, server }: RunFormProps) {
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
  const [launching, setLaunching] = useState(false);
  const [status, setStatus] = useState('');
  const [scenarios, setScenarios] = useState<Array<{ id: string; name: string; description: string; departments: number }>>([]);
  const [activeId, setActiveId] = useState(scenario.id);

  // A run on the hosted demo's keys is held to the demo's figures, so its fields are shut at them.
  const locked = onHostKeys(overrides, server);
  const caps = { ...DEMO_CAPS, ...server.demoCaps };
  // An OpenAI or Anthropic key goes with a run on one of those two alone: a model on this computer takes none, and
  // another provider reads its key from the server's environment.
  const ownKey = isTieredProvider(locked ? 'openai' : runProvider(choice, overrides, server)) && hasSessionProviderKey(overrides);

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
    const keys: Record<string, unknown> = ownKey ? { ...sessionProviderKeys(overrides) } : {};
    if (overrides.serper) keys.serperKey = overrides.serper;
    if (overrides.firecrawl) keys.firecrawlKey = overrides.firecrawl;
    if (overrides.tavily) keys.tavilyKey = overrides.tavily;
    if (overrides.cohere) keys.cohereKey = overrides.cohere;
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
        turns, seed, startTime, timePerTurn: timePerTurn || undefined, population,
        activeDepartments: scenario.departments.map(d => d.id),
        // The choices above as Start posts them: the profile with only the
        // roles changed by hand, or every role on a provider's one model
        // (else its default) at the address named (else OLLAMA_BASE_URL, else
        // its own port). None of them on the host's keys.
        ...chosenRunFields(server, { overrides, lastLaunch: null, choice }),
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
      const res = await fetch('/setup', {
        method: 'POST',
        // The token of the run this tab started before, which this one replaces.
        headers: { 'Content-Type': 'application/json', ...tabRunHeader(readTabRun()?.runKey) },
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
        runStart(typeof data.runKey === 'string' ? data.runKey : undefined, ownKey);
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
  }, [actors, turns, seed, startTime, timePerTurn, population, choice, server, navigateTab, runStart, scenario, scenarioReady, overrides, ownKey]);

  /** What a figure a free run is held to says beside its name and on its field. */
  const heldAt = (figure: number, noun: string) => (locked
    ? { tag: <span className={styles.held}>{figure} on a free run</span>, title: `A free run takes ${figure} ${noun}. A key of your own lifts this.` }
    : { tag: null, title: undefined });
  const heldTurns = heldAt(caps.maxTurns, 'turns');
  const heldPeople = heldAt(caps.maxPopulation, 'people');

  return (
    <div className={styles.form} data-testid="settings-run-form">
      {/* Prior-runs CTA — surfaces saved sessions at the top so users
          who don't want to spend credits can replay an existing run
          turn-by-turn without touching any API keys. Hides itself when
          no saved runs exist or the session store is unavailable. */}
      <LoadPriorRunsCTA />
      {/* Scenario Selector */}
      {scenarios.length > 0 && (
        <div className={styles.scenarioRow}>
          <label htmlFor="scenario-select" className={styles.label}>Scenario</label>
          <select
            id="scenario-select"
            className={`pc-select ${styles.input}`}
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
          <span className={styles.scenarioActive}>Active: <strong>{activeId}</strong></span>
        </div>
      )}

      <h3 className={styles.scenarioName}>{scenario.labels.name}</h3>
      {scenario.labels.tagline && <p className={styles.lead}>{scenario.labels.tagline}</p>}
      <p className={styles.lead}>
        Configure your leaders and launch. {scenario.departments.length} departments: {scenario.departments.map(d => d.label).join(', ')}.
      </p>
      {scenario.sourceUrl && (
        <p className={styles.lead}>
          <a href={scenario.sourceUrl} target="_blank" rel="noopener noreferrer">View scenario JSON on GitHub</a>
        </p>
      )}

      {/* Leaders grid. Renders N actor forms (2 ≤ N ≤ MAX_ACTORS).
          Pair-mode runs (2 actors) layout in the responsive-grid-2
          column pair; cohort runs (3+) flow into a responsive grid so
          larger cohorts stack two-per-row instead of one column per
          slot. Each card carries a Remove button when the cohort is
          past MIN_ACTORS; the bottom of the section has an "Add
          actor" CTA that pushes a slot-defaulted new actor until the
          cohort hits MAX_ACTORS. */}
      <div className={`${actors.length > 2 ? styles.cohortGrid : 'responsive-grid-2'} ${styles.leadersGrid}`}>
        {actors.map((actor, idx) => (
          <div key={idx} className={styles.leaderCard}>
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
                className={styles.leaderRemove}
                aria-label={`Remove ${actor.name || `actor ${idx + 1}`} from the cohort`}
                title="Remove this actor"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      <div className={styles.leadersAdd}>
        {actors.length < MAX_ACTORS ? (
          <button type="button" onClick={addActor} className={styles.button} aria-label="Add another actor to the cohort">
            + Add actor ({actors.length}/{MAX_ACTORS})
          </button>
        ) : (
          <span>Max {MAX_ACTORS} actors from Settings · use Quickstart's generate-N flow for larger cohorts.</span>
        )}
      </div>

      {/* Simulation config */}
      <fieldset className={styles.fieldset} id={RUN_SETTINGS_ID} tabIndex={-1}>
        <legend className={styles.legend}>Simulation</legend>
        {/* What a free run is held to, said beside the figures the server
            would otherwise cut (applyDemoCaps), before Launch is pressed. */}
        {locked && (
          <p className={styles.lead}>
            A free run takes {caps.maxTurns} turns, {caps.maxPopulation} people and {caps.maxActiveDepartments} departments at most. A key of your own lifts these limits.
          </p>
        )}
        <div className={`responsive-grid-4 ${styles.figures}`}>
          <div>
            <label htmlFor="turns-input" className={styles.label}>Turns {heldTurns.tag}</label>
            <input
              id="turns-input"
              type="number"
              value={locked ? caps.maxTurns : turns}
              onChange={e => { editedSetupFields.current.add('turns'); setTurns(parseInt(e.target.value) || scenario.setup.defaultTurns); }}
              min={1}
              max={20}
              disabled={locked}
              className={styles.input}
              title={heldTurns.title}
            />
          </div>
          <div>
            <label htmlFor="ypt-input" className={styles.label}>{labels.Times}/Turn</label>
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
            <label htmlFor="seed-input" className={styles.label}>Seed</label>
            <input id="seed-input" type="number" value={seed} onChange={e => { editedSetupFields.current.add('seed'); setSeed(parseInt(e.target.value) || scenario.setup.defaultSeed); }} className={styles.input} />
          </div>
          <div>
            <label htmlFor="time-input" className={styles.label}>Start {labels.Time}</label>
            <input id="time-input" type="number" value={startTime} onChange={e => { editedSetupFields.current.add('startTime'); setStartTime(parseInt(e.target.value) || scenario.setup.defaultStartTime); }} className={styles.input} />
          </div>
          <div>
            <label htmlFor="pop-input" className={styles.label}>Population {heldPeople.tag}</label>
            <input
              id="pop-input"
              type="number"
              value={locked ? caps.maxPopulation : population}
              onChange={e => { editedSetupFields.current.add('population'); setPopulation(parseInt(e.target.value) || scenario.setup.defaultPopulation); }}
              disabled={locked}
              className={styles.input}
              title={heldPeople.title}
            />
          </div>
        </div>
      </fieldset>

      {/* Launch */}
      <div className={styles.launchRow}>
        <button
          type="button"
          onClick={launch}
          disabled={launching || !scenarioReady}
          aria-label={launching ? 'Simulation running' : scenarioReady ? 'Launch simulation' : 'Loading scenario'}
          className={styles.launch}
          data-read-exception="primary-key-label"
        >
          {launching ? 'Running...' : scenarioReady ? 'Launch Simulation' : 'Loading scenario…'}
        </button>
        {status && <span role="status">{status}</span>}
      </div>
    </div>
  );
}
