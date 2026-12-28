/**
 * A pair's optional pick, "Who do you think will win?": the place of the
 * leader a visitor picked on Run, kept in this browser tab alone.
 *
 * The pick is made before the run starts, for the scenario on screen, and is
 * kept by the leader's place, never by a name. When Start's launch is taken
 * and the run is a pair, the pick goes with that run's key, so Watch reads it
 * at that run's verdict and at no other's: a saved run, an example and a run
 * this tab did not start have none. It lives in the tab's session storage,
 * beside the run the tab keeps (tab-run.ts), which a reload keeps and no
 * other tab reads. It is in no request, address, saved file or link, and the
 * run's engine never reads it.
 *
 * @module paracosm/dashboard/quickstart/first-screen/runPick
 */
import type { ScenarioClientPayload } from '../../../hooks/useScenario.js';
import { placedLeaders, writtenLeaders, type ChosenLeaders } from './runLeaders.js';
import { unnamedLeader } from './words.js';

/** The leader picked, by its place in the pair: `A` the first and `B` the second, as a verdict names its winner. */
export type PickSide = 'A' | 'B';

/** Session storage key of the pick standing on Run, with the scenario it was made for. */
const PENDING_KEY = 'paracosm:pick';
/** Session storage key of the pick that went with the run this tab started last. */
const RUN_PICK_KEY = 'paracosm:runPick';

type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Read inside each caller's try: the read throws where storage is blocked. */
const tabStorage = (): TabStorage => window.sessionStorage;

const isSide = (value: unknown): value is PickSide => value === 'A' || value === 'B';

/** What a key holds, as an object; null for nothing, for text that is no object and for blocked storage. */
function kept(key: string, storage: () => TabStorage): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(storage().getItem(key) ?? 'null');
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** The pick standing on Run for a scenario; null where none was made, or the one kept is another scenario's. */
export function readPendingPick(scenarioId: string, storage: () => TabStorage = tabStorage): PickSide | null {
  const pick = kept(PENDING_KEY, storage);
  return pick && pick.scenarioId === scenarioId && isSide(pick.side) ? pick.side : null;
}

/** Keeps the pick made on Run for a scenario, in place of the one before it; null clears it. */
export function writePendingPick(scenarioId: string, side: PickSide | null, storage: () => TabStorage = tabStorage): void {
  try {
    if (side === null) storage().removeItem(PENDING_KEY);
    else storage().setItem(PENDING_KEY, JSON.stringify({ scenarioId, side }));
  } catch { /* storage unavailable: the screen shows the pick while it is open, and no run takes it */ }
}

/**
 * Gives the pick standing on Run to the run Start has just launched. A pair
 * of that scenario takes it under the run's own key, and the pick on Run is
 * spent, so the next run starts with none. Any other launch (three leaders
 * or more, a pair with no pick, an answer that names no run) takes none, and
 * the pick of the run before it goes: the tab keeps one run's pick at most.
 */
export function bindPickToRun(runKey: unknown, scenarioId: string, leaders: number, storage: () => TabStorage = tabStorage): void {
  const side = readPendingPick(scenarioId, storage);
  try {
    if (typeof runKey === 'string' && runKey && leaders === 2 && side) {
      storage().setItem(RUN_PICK_KEY, JSON.stringify({ runKey, side }));
      storage().removeItem(PENDING_KEY);
    } else {
      storage().removeItem(RUN_PICK_KEY);
    }
  } catch { /* storage unavailable */ }
}

/** The pick that went with a run, by the run's key; null for a run with none and for a run this tab did not start. */
export function readRunPick(runKey: string | null | undefined, storage: () => TabStorage = tabStorage): PickSide | null {
  if (!runKey) return null;
  const pick = kept(RUN_PICK_KEY, storage);
  return pick && pick.runKey === runKey && isSide(pick.side) ? pick.side : null;
}

/** The runs whose pick line this page has counted. */
const shownFor = new Set<string>();

/**
 * True the first time a run's pick line shows on this page and false every
 * time after, so a verdict that comes back on screen (played again, or Watch
 * opened again) is counted once.
 */
export function pickShownOnce(run: string): boolean {
  if (shownFor.has(run)) return false;
  shownFor.add(run);
  return true;
}

/**
 * The two names the question offers, by place: each leader as its card on
 * Run names it, the visitor's own version included, and a leader Paracosm
 * writes when the run starts by its place ("Leader 1").
 */
export function pickNames(scenario: Pick<ScenarioClientPayload, 'presets'>, chosen: ChosenLeaders = {}): [string, string] {
  const placed = placedLeaders(scenario, 2, chosen);
  const written = writtenLeaders(scenario).length;
  const nameAt = (index: number): string => {
    // A pair the scenario does not fill keeps the leaders it does write on their cards, as LeaderPair draws them.
    const leader = placed ? placed[index] : index < written ? placedLeaders(scenario, index + 1, { places: chosen.places })?.[index] : undefined;
    return leader?.leader.name ?? unnamedLeader(index + 1);
  };
  return [nameAt(0), nameAt(1)];
}
