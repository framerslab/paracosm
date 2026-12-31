import { useState, useEffect, useRef, useCallback } from 'react';
import { subscribeScenarioUpdates } from '../scenario-sync';
import { bootAnswer } from '../earlyAnswers';
import type { ScenarioPreset } from '../../../engine/types.js';

type ScenarioClientLeader = NonNullable<ScenarioPreset['leaders']>[number] & { unit?: string };

export interface ScenarioHeaderMetric {
  id: string;
  format: string;
  label?: string;
  unit?: string;
  /** Which way is better, where the scenario says: higher where it does not. */
  better?: string;
  max?: number;
  initial?: number;
}

export interface ScenarioClientPayload {
  id: string;
  /** Optional permalink to the scenario JSON in the public repo.
   *  Run's reader of a built-in scenario links to it, so a visitor can
   *  read or fork the scenario's source. */
  sourceUrl?: string;
  version: string;
  labels: {
    name: string;
    shortName: string;
    populationNoun: string;
    settlementNoun: string;
    currency: string;
    eventNoun?: string;
    eventNounSingular?: string;
    /** Singular display word for the swappable decision-making entity
     *  (the type the Compare view's bundles run in parallel). Default
     *  "actor"; specialized per-scenario in compiled drafts. */
    actorNoun?: string;
    /** Plural form of `actorNoun`. Default "actors". */
    actorNounPlural?: string;
    /** What one step of the scenario's time is called ("year"), and its plural; absent where it names none. */
    timeUnitNoun?: string;
    timeUnitNounPlural?: string;
    /** Optional 1-2 sentence "what is this scenario about" copy
     *  surfaced on the LoadedScenarioCTA. <=200 chars, plain prose. */
    tagline?: string;
    /** The scenario's fiction line ("Fiction. Not medical advice."), shown
     *  under a verdict of a run in it. A run's first frame carries its own
     *  scenario's line, which the verdict reads first. */
    fictionNote?: string;
  };
  theme: {
    primaryColor: string;
    accentColor: string;
  };
  setup: {
    defaultTurns: number;
    defaultSeed: number;
    defaultStartTime: number;
    defaultTimePerTurn?: number;
    defaultPopulation: number;
    /** The most events a turn may hold; the engine reads 2 when a scenario names none. */
    maxEventsPerTurn?: number;
  };
  departments: Array<{
    id: string;
    label: string;
    role: string;
    icon: string;
  }>;
  presets: Array<{
    id: string;
    label: string;
    /** Engine-side ScenarioPreset uses `leaders`. Server's
     *  projectScenarioForClient passes presets through unchanged, so
     *  the dashboard receives `leaders`, not `actors`. The legacy
     *  `actors` alias is preserved as optional so older code paths
     *  that expected it still typecheck while we migrate. */
    leaders?: ScenarioClientLeader[];
    actors?: ScenarioClientLeader[];
    personnel?: Array<{ name: string; department: string; role: string; specialization: string; age: number; featured: boolean }>;
  }>;
  ui: {
    /** `max` and `initial` are the world field's: a percent metric held on
     *  0 to 1 declares max 1, one held on 0 to 100 declares max 100. */
    headerMetrics: ScenarioHeaderMetric[];
    /** Every measure a turn of the scenario records, the header metrics among them; absent from an older server. */
    measures?: ScenarioHeaderMetric[];
    tooltipFields: string[];
    reportSections: Array<'crisis' | 'departments' | 'decision' | 'outcome' | 'quotes' | 'causality'>;
    departmentIcons: Record<string, string>;
    setupSections: string[];
  };
  policies: {
    toolForging: boolean;
    bulletin: boolean;
    characterChat: boolean;
  };
}

const MARS_FALLBACK: ScenarioClientPayload = {
  id: 'mars-genesis',
  version: '3.0.0',
  labels: { name: 'Mars Genesis', shortName: 'mars', populationNoun: 'colonists', settlementNoun: 'colony', currency: 'credits' },
  theme: { primaryColor: '#dc2626', accentColor: '#f97316' },
  setup: { defaultTurns: 6, defaultSeed: 950, defaultStartTime: 2035, defaultTimePerTurn: 8, defaultPopulation: 100 },
  departments: [
    { id: 'medical', label: 'Medical', role: 'Chief Medical Officer', icon: '🏥' },
    { id: 'engineering', label: 'Engineering', role: 'Chief Engineer', icon: '⚙️' },
    { id: 'agriculture', label: 'Agriculture', role: 'Head of Agriculture', icon: '🌱' },
    { id: 'psychology', label: 'Psychology', role: 'Colony Psychologist', icon: '🧠' },
    { id: 'governance', label: 'Governance', role: 'Governance Advisor', icon: '🏛️' },
  ],
  presets: [],
  ui: {
    headerMetrics: [
      { id: 'population', format: 'number' }, { id: 'morale', format: 'percent' },
      { id: 'foodMonthsReserve', format: 'number' }, { id: 'powerKw', format: 'number' },
      { id: 'infrastructureModules', format: 'number' }, { id: 'scienceOutput', format: 'number' },
    ],
    tooltipFields: ['boneDensityPct', 'cumulativeRadiationMsv', 'psychScore', 'marsborn'],
    reportSections: ['crisis', 'departments', 'decision', 'outcome', 'quotes'],
    departmentIcons: { medical: '🏥', engineering: '⚙️', agriculture: '🌱', psychology: '🧠', governance: '🏛️' },
    setupSections: ['actors', 'personnel', 'resources', 'departments', 'events', 'models', 'advanced'],
  },
  policies: { toolForging: true, bulletin: true, characterChat: true },
};

const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 15_000;

/** The scenario the server wrote into the page, where it wrote one. */
function bootScenario(): ScenarioClientPayload | undefined {
  const answer = bootAnswer('/scenario') as Partial<ScenarioClientPayload> | null | undefined;
  return typeof answer?.id === 'string' && Array.isArray(answer.ui?.headerMetrics) ? answer as ScenarioClientPayload : undefined;
}

/**
 * The active scenario. The server writes it into the page, so the first
 * drawing has it; where it did not, `scenario` is the Mars Genesis fallback
 * until GET /scenario answers, so the page has something to draw. `ready` is
 * true only while `scenario` is the server's answer. A run must wait for it:
 * the fallback's leaders and setup values belong to another world, and no
 * part of the page may paint the fallback's name or figures as the
 * scenario's. A failed fetch tries again, with `ready` false, after 2
 * seconds and then at doubling gaps up to 15 seconds; `failed` is true from
 * a failed fetch until one succeeds. `retryNow()` asks at once and settles
 * when that answer is in; a page that comes back online asks at once too.
 */
export function useScenario() {
  const [boot] = useState(bootScenario);
  const [scenario, setScenario] = useState<ScenarioClientPayload>(boot ?? MARS_FALLBACK);
  const [ready, setReady] = useState(boot !== undefined);
  const [failed, setFailed] = useState(false);
  const loadRef = useRef<() => Promise<void>>(() => Promise.resolve());

  useEffect(() => {
    let latestRequest = 0;
    let failures = 0;
    let lastFailed = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const loadScenario = (): Promise<void> => {
      const request = ++latestRequest;
      clearTimeout(retryTimer);
      setReady(false);
      const tryAgain = () => {
        if (request !== latestRequest) return;
        lastFailed = true;
        setFailed(true);
        retryTimer = setTimeout(loadScenario, Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS));
        failures += 1;
      };
      return fetch('/scenario', { signal: AbortSignal.timeout(8_000) })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (request !== latestRequest) return;
          if (data?.id) {
            failures = 0;
            lastFailed = false;
            setFailed(false);
            setScenario(data);
            setReady(true);
          } else {
            tryAgain();
          }
        })
        .catch(tryAgain);
    };

    loadRef.current = loadScenario;
    const onOnline = () => {
      if (lastFailed) void loadScenario();
    };
    if (!boot) void loadScenario();
    const unsubscribe = subscribeScenarioUpdates(window, loadScenario);
    window.addEventListener('online', onOnline);
    return () => {
      latestRequest += 1;
      clearTimeout(retryTimer);
      unsubscribe();
      window.removeEventListener('online', onOnline);
      loadRef.current = () => Promise.resolve();
    };
  }, [boot]);

  const retryNow = useCallback((): Promise<void> => loadRef.current(), []);

  return { scenario, ready, failed, retryNow };
}

/**
 * A scenario read by its id, for a saved run that is not of the current
 * pick: undefined until it answers, and for one this server does not hold.
 */
export function useScenarioById(scenarioId: string | undefined): ScenarioClientPayload | undefined {
  const [scenario, setScenario] = useState<ScenarioClientPayload>();

  useEffect(() => {
    if (!scenarioId) return;
    const controller = new AbortController();
    const load = () => {
      void fetch(`/scenario?${new URLSearchParams({ id: scenarioId })}`, { signal: controller.signal })
        .then(response => response.ok ? response.json() as Promise<ScenarioClientPayload> : undefined)
        .then(found => {
          if (!controller.signal.aborted && found && found.id === scenarioId && Array.isArray(found.ui?.headerMetrics)) setScenario(found);
        })
        .catch(() => { /* The recording's raw readings are still available. */ });
    };
    load();
    window.addEventListener('online', load);
    return () => {
      controller.abort();
      window.removeEventListener('online', load);
    };
  }, [scenarioId]);

  return scenario?.id === scenarioId ? scenario : undefined;
}

/** Older recordings can resolve their own scenario by ID. Never use the current pick. */
export function useRecordedHeaderMetrics(scenarioId: string | undefined, recorded: ScenarioHeaderMetric[] | undefined) {
  const own = useScenarioById(recorded ? undefined : scenarioId);
  return recorded ?? own?.ui.headerMetrics;
}
