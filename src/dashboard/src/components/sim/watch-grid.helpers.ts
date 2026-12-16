/**
 * What the Sim tab's grid panels work out before they draw: which roster
 * each leader's panel shows, and how the run counts its time.
 *
 * @module paracosm/dashboard/sim/watch-grid.helpers
 */
import type { TurnSnapshot } from '../viz/viz-types';
import { pluralize } from '../../hooks/useScenarioLabels.helpers';
import { turnTime } from '../shared/turnTime';

/** The turn of a leader's latest roster; 0 before its first. */
export function latestTurn(snaps: readonly TurnSnapshot[] | undefined): number {
  return snaps && snaps.length > 0 ? snaps[snaps.length - 1].turn : 0;
}

/** Select recorded frames of one place, allowing the first frame as the legacy start. */
export function colonyHistory(
  recorded: TurnSnapshot[],
  turn: number | undefined,
  start?: TurnSnapshot,
): TurnSnapshot[] {
  const past = recorded.filter(snapshot => turn === undefined || snapshot.turn <= turn);
  if (start && (turn === undefined || turn >= start.turn) && !past.some(snapshot => snapshot.turn === start.turn)) {
    return [start, ...past];
  }
  return turn === 0 && past.length === 0 && recorded.length > 0 ? recorded.slice(0, 1) : past;
}

/**
 * The people alive in this colony and dead in the other one at the same turn:
 * the marks where the two fields differ. A person the other colony never had
 * (a child born in one alone) is no gap, and two colonies on different turns
 * have none yet.
 */
export function aliveOnlyHere(here: TurnSnapshot | undefined, there: TurnSnapshot | undefined): Set<string> {
  if (!here || !there || here.turn !== there.turn) return new Set();
  const dead = new Set(there.cells.filter(cell => !cell.alive).map(cell => cell.agentId));
  return new Set(here.cells.filter(cell => cell.alive && dead.has(cell.agentId)).map(cell => cell.agentId));
}

/** How a run's own scenario counts time: its unit ("year", "years") and where it starts. */
export interface RunClock {
  unit?: string;
  units?: string;
  start?: number;
}

/** The parts of a scenario that say how it counts time. */
interface ScenarioTime {
  labels: { timeUnitNoun?: string; timeUnitNounPlural?: string };
  setup?: { defaultStartTime?: number };
}

/**
 * The clock of a run's own scenario.
 *
 * @param scenarioId The scenario the run names; undefined where it names none.
 * @param scenario That scenario, once loaded.
 * @returns Undefined where the run names no scenario. A run whose scenario is
 *   named and loading has a clock with no unit and no start.
 */
export function runClock(scenarioId: string | undefined, scenario: ScenarioTime | undefined): RunClock | undefined {
  if (!scenarioId) return undefined;
  return { unit: scenario?.labels.timeUnitNoun, units: scenario?.labels.timeUnitNounPlural, start: scenario?.setup?.defaultStartTime };
}

/**
 * Where a run's colonies count their time from: the run's recorded starting
 * colony, else the start of the run's own scenario. Only a run with no clock
 * of its own, one whose scenario is unknown, counts from the page's scenario.
 *
 * @param recorded The time of the run's recorded starting colony.
 * @param clock The run's own clock (`runClock`).
 * @param pageStart The start of the page's scenario.
 */
export function colonyStartTime(recorded: number | undefined, clock: RunClock | undefined, pageStart: number | undefined): number | undefined {
  return recorded ?? (clock ? clock.start : pageStart);
}

/**
 * A turn's time on the Library's open run: "Year 2075, 40 years in". The
 * second part only where the scenario's clock starts at a date; one that
 * counts from 1 says how far in it is already.
 */
export function libraryTime(turn: number, time: number, clock: RunClock | undefined): string | undefined {
  const at = turnTime(turn, time, clock?.unit)?.replaceAll(' ', '\u00a0');
  const past = clock?.start !== undefined && clock.start > 1 ? time - clock.start : 0;
  if (!at || !clock?.unit || past <= 0) return at;
  return `${at}, ${`${past} ${past === 1 ? clock.unit : clock.units ?? pluralize(clock.unit)} in`.replaceAll(' ', '\u00a0')}`;
}
