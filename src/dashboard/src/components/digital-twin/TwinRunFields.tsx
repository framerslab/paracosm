/**
 * The world, the decider and the turns of a digital twin's run, on the Run
 * tab's Digital twin card: three fields on one row, as Duration, Unit and
 * Adherence stand, and under them one line that names the world, the
 * decider and the turns in full, whatever the fields have room to show.
 *
 * World lists the scenarios a twin can run in: the server's own twin world,
 * then the server's list (GET /scenarios, the list Run's scenario dropdown
 * reads), the built-ins before the visitor's own. Every scenario that list
 * names opens by its id on the twin route, and any runnable scenario
 * carries a twin, so none is left out for its kind. The control opens on
 * the chosen example's own scenario, else on the scenario loaded on Run. A
 * choice here stays on this card: it loads nothing on Simulation and posts
 * no /scenario/switch.
 *
 * Decider offers the default evaluator and the chosen world's own leaders,
 * the ones Run offers for that scenario; a choice of another world puts the
 * default back. Turns takes 1 to 6, and on the hosted demo's keys no more
 * than the demo's turn cap, which is said under the fields while it is the
 * smaller.
 *
 * A list that did not load says so and is asked for again, at 2 seconds
 * and then at doubling gaps up to 15; the twin runs meanwhile in the world
 * the card names. A world the visitor chose that the server has let go
 * says so, and the twin runs in the world the card opens on.
 *
 * @module paracosm/dashboard/digital-twin/TwinRunFields
 */
import { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { ScenarioContext, useScenarioReady } from '../../App';
import type { ScenarioClientPayload } from '../../hooks/useScenario';
import { KEY_OVERRIDES_CHANGED, modelCallFields, readTabKeyOverrides } from '../../hooks/useLastLaunchConfig';
import { subscribeScenarioUpdates } from '../../scenario-sync';
import type { CatalogScenario } from '../quickstart/ScenarioCatalogGrid';
import { orderScenarios } from '../quickstart/first-screen/ScenarioPicker';
import { hostTurnCap, payer, safeLocalStorage } from '../quickstart/first-screen/effectiveLaunch';
import { useServerFactsIfProvided } from '../quickstart/first-screen/useServerFacts';
import { YOURS, freeRunLimit } from '../quickstart/first-screen/words';
import { sessionProviderKeys } from '../settings/sessionProviderKeys';
import styles from './InterventionDemoCard.module.scss';
import {
  DEFAULT_DECIDER,
  DEFAULT_RUN_DRAFT,
  TWIN_DEFAULT_WORLD,
  TWIN_MOST_PEOPLE,
  TWIN_TURN_BOUNDS,
  turnsFieldText,
  turnsOf,
  twinRunLine,
  twinSizeLine,
  twinWorld,
  twinWorldChoices,
  worldClock,
  worldDeciders,
  worldSize,
  type TwinDecider,
  type TwinRunDraft,
  type TwinWorld,
  type TwinWorldSize,
  type WorldClock,
} from './twin-run';

/** What the server answered: nothing yet, an answer, a failure that is asked again, or that it holds no such thing. */
type Answer<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'failed' } | { status: 'gone' };

const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 15_000;

/**
 * The server's answer for `key`, asked when the key is first given and
 * again by `again`. A failed read is asked again at 2 seconds and then at
 * doubling gaps up to 15, and at once when the browser comes back online;
 * an answer in hand stands while a later read fails. `ask` answers null for
 * what the server does not hold, which is not asked again. A null key asks
 * nothing.
 */
function useAnswer<T>(
  key: string | null,
  ask: (key: string, signal: AbortSignal) => Promise<T | null>,
): { answer: Answer<T>; again: () => void } {
  const [held, setHeld] = useState<{ key: string; answer: Answer<T> } | null>(null);
  const reload = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (key === null) return undefined;
    const controller = new AbortController();
    let failures = 0;
    let failed = false;
    let latest = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (): void => {
      const request = ++latest;
      clearTimeout(timer);
      void ask(key, controller.signal).then((value) => {
        if (controller.signal.aborted || request !== latest) return;
        failures = 0;
        failed = false;
        setHeld({ key, answer: value === null ? { status: 'gone' } : { status: 'ready', value } });
      }).catch(() => {
        if (controller.signal.aborted || request !== latest) return;
        failed = true;
        setHeld((was) => (was !== null && was.key === key && was.answer.status === 'ready' ? was : { key, answer: { status: 'failed' } }));
        timer = setTimeout(load, Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS));
        failures += 1;
      });
    };
    const online = (): void => {
      if (failed) load();
    };
    reload.current = load;
    load();
    window.addEventListener('online', online);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('online', online);
      reload.current = () => undefined;
    };
  }, [key, ask]);
  const again = useCallback(() => reload.current(), []);
  return { answer: held !== null && held.key === key ? held.answer : { status: 'loading' }, again };
}

/** The one key the list of worlds is asked under. */
const WORLDS = 'worlds';

/** GET /scenarios: the scenarios this visitor can run a twin in. */
async function askWorlds(_key: string, signal: AbortSignal): Promise<CatalogScenario[]> {
  const res = await fetch('/scenarios', { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json() as { scenarios?: unknown } | null;
  const scenarios: unknown = body ? body.scenarios : undefined;
  const rows: unknown[] = Array.isArray(scenarios) ? scenarios : [];
  return rows.filter((row): row is CatalogScenario => typeof row === 'object' && row !== null && typeof (row as { id?: unknown }).id === 'string');
}

/** GET /scenario?id=: one world's clock, leaders and size, or null where the server holds no scenario of that id. */
async function askWorld(id: string, signal: AbortSignal): Promise<ScenarioClientPayload | null> {
  const res = await fetch(`/scenario?${new URLSearchParams({ id })}`, { signal });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const found = await res.json() as ScenarioClientPayload | null;
  if (!found || found.id !== id) throw new Error('The answer is another scenario.');
  return found;
}

/** The chosen example's own scenario, with its people and turns as the card holds them. */
export interface TwinExampleWorld extends TwinWorld {
  size: TwinWorldSize;
}

/** The run's three settings as the card reads and sets them. */
export interface TwinRun {
  /** What is kept with the card's other fields. */
  draft: TwinRunDraft;
  /** The world the twin runs in. */
  world: TwinWorld;
  /** The worlds the World control offers: the built-ins, then the visitor's own. */
  choices: { bundled: TwinWorld[]; yours: TwinWorld[] };
  /** The leader the twin runs under; null for the default decider. */
  decider: TwinDecider | null;
  /** The decider's name, the default's among them. */
  deciderName: string;
  /** The leaders the Decider control offers beside the default. */
  deciders: TwinDecider[];
  /** The Turns field's text: what is kept, or the demo's turn cap where the field stands at the default and the cap is under it. */
  turnsText: string;
  /** The turns the run takes; null while the field holds none it can take. */
  turns: number | null;
  /** The most turns the run can take here. */
  mostTurns: number;
  /** True where the hosted demo's turn cap is the smaller bound. */
  turnsCapped: boolean;
  /** The world's clock; null until it is in hand. */
  clock: WorldClock | null;
  /** True once the read of the world's clock failed; it is asked again. */
  clockFailed: boolean;
  /** What the twin runs of its world where that is less than the world names, on the hosted demo or for the example's own world. */
  sizeLine: string | null;
  /** What to say of the list of worlds: that it did not load, or that the chosen world is gone. */
  notice: string | null;
  chooseWorld(id: string): void;
  chooseDecider(name: string): void;
  setTurns(text: string): void;
  /** An example was chosen: the world follows it again, under the default decider. */
  followExample(): void;
  /** The card was cleared. */
  clear(): void;
  /** Asks the server for its list of worlds again. */
  refreshWorlds(): void;
}

/**
 * The run's world, decider and turns: what the visitor set, kept in
 * `draft`, and what follows from it and from the server's answers.
 * `example` is the chosen example's own scenario, when it has one.
 */
export function useTwinRun(kept: TwinRunDraft, example: TwinExampleWorld | null): TwinRun {
  const [draft, setDraft] = useState<TwinRunDraft>(kept);
  const facts = useServerFactsIfProvided();

  // The scenario loaded on Run. Until its first answer the page holds a stand-in, which is no world of the visitor's;
  // while it is read again, the one last answered stands.
  const scenario = useContext(ScenarioContext);
  const scenarioReady = useScenarioReady();
  const loaded = useRef<ScenarioClientPayload | null>(null);
  if (scenario && scenarioReady) loaded.current = scenario;
  const onRun = loaded.current;
  const onRunWorld: TwinWorld | null = onRun ? { id: onRun.id, name: onRun.labels?.name?.trim() || onRun.id } : null;

  const { answer: worlds, again: refreshWorlds } = useAnswer<CatalogScenario[]>(WORLDS, askWorlds);
  useEffect(() => subscribeScenarioUpdates(window, refreshWorlds), [refreshWorlds]);
  const listed = worlds.status === 'ready' ? new Set(worlds.value.map((row) => row.id)) : null;
  const { world, letGo } = twinWorld({ chosen: draft.world, example, onRun: onRunWorld, listed });
  const ordered = worlds.status === 'ready' ? orderScenarios(worlds.value) : { bundled: [], yours: [] };
  const choices = twinWorldChoices({ ...ordered, known: onRunWorld ? [world, onRunWorld] : [world] });

  // The world's clock, leaders and size: the card's own for the server's twin world, the page's for the scenario loaded
  // on Run, else read by the world's id.
  const own = world.id === TWIN_DEFAULT_WORLD.id;
  const isOnRun = onRun !== null && onRun.id === world.id;
  const { answer: read } = useAnswer<ScenarioClientPayload>(own || isOnRun ? null : world.id, askWorld);
  const details = isOnRun ? onRun : read.status === 'ready' ? read.value : null;
  // A world the server answers it does not hold: the list is read again, which leaves it out.
  const gone = !own && !isOnRun && read.status === 'gone';
  useEffect(() => {
    if (gone) refreshWorlds();
  }, [gone, refreshWorlds]);
  const clock = own ? TWIN_DEFAULT_WORLD.clock : details ? worldClock(details) : null;
  const size = own ? TWIN_DEFAULT_WORLD.size
    : details ? worldSize(details)
      : example && example.id === world.id ? example.size : null;

  // The world's own leaders once they are in hand; until then, the one kept.
  const written = own ? [] : details ? worldDeciders(details) : null;
  const keptDecider = draft.decider;
  const decider = keptDecider === null ? null
    : written === null ? keptDecider
      : written.find((leader) => leader.name === keptDecider.name) ?? null;
  const deciders = written ?? (keptDecider ? [keptDecider] : []);

  // Who pays is read as the request reads it, and again when a key is saved or forgotten: the demo's caps hold its own keys only.
  const [, redraw] = useState(0);
  useEffect(() => {
    const refresh = (): void => redraw((revision) => revision + 1);
    window.addEventListener(KEY_OVERRIDES_CHANGED, refresh);
    return () => window.removeEventListener(KEY_OVERRIDES_CHANGED, refresh);
  }, []);
  const posted = modelCallFields(sessionProviderKeys(readTabKeyOverrides()), safeLocalStorage());
  const onHostKeys = facts !== null && payer(facts, { openai: posted.apiKey, anthropic: posted.anthropicKey }) === 'host';
  const turnCap = onHostKeys && facts ? hostTurnCap(facts) : undefined;
  const mostTurns = turnCap !== undefined && turnCap >= TWIN_TURN_BOUNDS.min ? Math.min(TWIN_TURN_BOUNDS.max, turnCap) : TWIN_TURN_BOUNDS.max;
  const turnsText = turnsFieldText(draft.turns, mostTurns);
  const turns = turnsOf(turnsText, mostTurns);
  const peopleCap = onHostKeys ? facts?.adminConfig.demoCaps?.maxPopulation : undefined;
  const mostPeople = typeof peopleCap === 'number' && peopleCap >= 1 ? peopleCap : TWIN_MOST_PEOPLE;
  const sizeLine = size !== null && turns !== null && ((example !== null && example.id === world.id) || facts?.adminConfig.hostedDemo === true)
    ? twinSizeLine(size, turns, mostPeople)
    : null;

  const notice = letGo
    ? `The server does not hold ${letGo.name}, the world this twin was set to. It runs in ${world.name}.`
    : worlds.status === 'failed'
      ? `The list of worlds did not load. This twin runs in ${world.name}.`
      : null;

  return {
    draft,
    world,
    choices,
    decider,
    deciderName: decider?.name ?? DEFAULT_DECIDER,
    deciders,
    turnsText,
    turns,
    mostTurns,
    turnsCapped: mostTurns < TWIN_TURN_BOUNDS.max,
    clock,
    clockFailed: clock === null && read.status === 'failed',
    sizeLine,
    notice,
    chooseWorld: (id) => {
      const picked = [...choices.bundled, ...choices.yours].find((choice) => choice.id === id);
      if (!picked) return;
      // The world the card would open on is no choice of the visitor's: the card follows it again.
      const opensOn = twinWorld({ chosen: null, example, onRun: onRunWorld, listed }).world;
      setDraft((was) => ({ ...was, world: picked.id === opensOn.id ? null : picked, decider: null }));
    },
    chooseDecider: (name) => setDraft((was) => ({ ...was, decider: deciders.find((leader) => leader.name === name) ?? null })),
    setTurns: (text) => setDraft((was) => ({ ...was, turns: text })),
    followExample: () => setDraft((was) => ({ ...was, world: null, decider: null })),
    clear: () => setDraft(DEFAULT_RUN_DRAFT),
    refreshWorlds,
  };
}

/** The Run group of the card: World, Decider and Turns on one row, and the line that says them in full. */
export function TwinRunFields({ run, disabled }: { run: TwinRun; disabled: boolean }) {
  const capId = useId();
  return (
    <fieldset className={`${styles.formCell} ${styles.formCellWide}`} disabled={disabled}>
      <legend className={styles.formLegend}>Run</legend>
      <div className={styles.fieldRow}>
        <label className={`${styles.field} ${styles.fieldThird}`}>
          <span className={styles.fieldLabel}>World</span>
          <select
            value={run.world.id}
            onChange={(e) => run.chooseWorld(e.target.value)}
            onFocus={run.refreshWorlds}
            className={styles.input}
          >
            {run.choices.bundled.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
            {run.choices.yours.length > 0 && (
              <optgroup label={YOURS}>
                {run.choices.yours.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
              </optgroup>
            )}
          </select>
        </label>
        <label className={`${styles.field} ${styles.fieldThird}`}>
          <span className={styles.fieldLabel}>Decider</span>
          <select
            value={run.decider?.name ?? ''}
            onChange={(e) => run.chooseDecider(e.target.value)}
            className={styles.input}
          >
            <option value="">{DEFAULT_DECIDER}</option>
            {run.deciders.map((leader) => <option key={leader.name} value={leader.name}>{leader.name}</option>)}
          </select>
        </label>
        <label className={`${styles.field} ${styles.fieldThird}`}>
          <span className={styles.fieldLabel}>Turns</span>
          <input
            type="number"
            inputMode="numeric"
            min={TWIN_TURN_BOUNDS.min}
            max={run.mostTurns}
            step={1}
            value={run.turnsText}
            onChange={(e) => run.setTurns(e.target.value)}
            aria-invalid={run.turns === null || undefined}
            aria-describedby={run.turnsCapped ? capId : undefined}
            className={styles.input}
          />
        </label>
      </div>
      <p className={styles.note} data-testid="twin-run-line">{twinRunLine(run.world.name, run.deciderName, run.turns)}</p>
      {run.turnsCapped && <p id={capId} className={styles.note}>{freeRunLimit(run.mostTurns)}</p>}
      {run.notice && <p className={styles.note} role="status" data-testid="twin-world-notice">{run.notice}</p>}
    </fieldset>
  );
}
