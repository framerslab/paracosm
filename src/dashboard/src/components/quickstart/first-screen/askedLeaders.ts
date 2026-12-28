/**
 * The leaders a verdict's Change one thing and run it again brings to Run.
 *
 * Run already holds the leaders a scenario writes and the ones the visitor
 * set. The leaders Paracosm wrote for a run are in that run alone, so Run
 * would write others for the next one. Watch leaves them here, in the tab's
 * session storage with the run's scenario, and Run takes them once, when it
 * opens on that scenario.
 *
 * @module paracosm/dashboard/quickstart/first-screen/askedLeaders
 */
import type { LeaderInfo } from '../../../hooks/useGameState.js';
import type { ScenarioClientPayload } from '../../../hooks/useScenario.js';
import { isLeader, MOST_OWN_LEADERS, placedLeaders, type ChosenLeaders, type RunLeader } from './runLeaders.js';
import { isRecord } from './scenarioStore.js';

/** Session storage key of the leaders asked for, with their run's scenario. */
const ASKED_KEY = 'paracosm:askedLeaders';

type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Read inside each caller's try: the read throws where storage is blocked. */
const tabStorage = (): TabStorage => window.sessionStorage;

/**
 * A run's leader as Run takes one: without its unit, which the server gives by
 * place. Null for a leader the run records no scores of: they would be made up.
 */
function asRunLeader(leader: LeaderInfo | null | undefined): RunLeader | null {
  if (!leader) return null;
  const { unit: _unit, quote: _quote, aiAuthorship, ...kept } = leader;
  if (!kept.traitProfile && Object.keys(kept.hexaco ?? {}).length === 0) return null;
  const next: unknown = {
    ...kept,
    ...(aiAuthorship && Array.isArray(aiAuthorship.fields) ? { aiAuthorship: { ...aiAuthorship, fields: aiAuthorship.fields.filter(field => field !== 'unit') } } : {}),
  };
  return isLeader(next) ? next : null;
}

/** Leaves the leaders of the run on screen for Run, in place of any left before; a run that does not record them all leaves none. */
export function askForLeaders(scenarioId: string, run: ReadonlyArray<LeaderInfo | null | undefined>, storage: () => TabStorage = tabStorage): void {
  const leaders = run.map(asRunLeader);
  try {
    if (leaders.length < 2 || leaders.length > MOST_OWN_LEADERS || leaders.includes(null)) storage().removeItem(ASKED_KEY);
    else storage().setItem(ASKED_KEY, JSON.stringify({ scenarioId, leaders }));
  } catch { /* storage unavailable: Run opens on the leaders it holds */ }
}

/** The leaders left for a scenario, once: they are gone from the tab after this, another scenario's too. */
export function takeAskedLeaders(scenarioId: string, storage: () => TabStorage = tabStorage): RunLeader[] | null {
  try {
    const asked: unknown = JSON.parse(storage().getItem(ASKED_KEY) ?? 'null');
    storage().removeItem(ASKED_KEY);
    return isRecord(asked) && asked.scenarioId === scenarioId && Array.isArray(asked.leaders) && asked.leaders.every(isLeader) ? asked.leaders : null;
  } catch {
    return null;
  }
}

/**
 * The visitor's leaders for a scenario with a run's own put in place, where
 * Paracosm would otherwise write a run of `size` new ones. They are kept for a
 * run of that size alone, beside the visitor's own, so neither a leader the
 * visitor wrote nor the scenario's pair gives way to them. Null where nothing
 * changes: the scenario or the visitor fills a run of that size, or the run
 * watched had another number of leaders.
 */
export function withAskedLeaders(scenario: Pick<ScenarioClientPayload, 'presets'>, size: number, chosen: ChosenLeaders, asked: readonly RunLeader[]): ChosenLeaders | null {
  const { asked: _before, ...held } = chosen;
  if (asked.length !== size || placedLeaders(scenario, size, held) !== null) return null;
  return { ...held, asked: { size, places: Object.fromEntries(asked.map((leader, index) => [index, leader])) } };
}
