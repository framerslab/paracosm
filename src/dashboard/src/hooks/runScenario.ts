/**
 * The scenario a saved run played, read while the run is on its way.
 *
 * A run recorded before runs kept their own figures names them, and its
 * colony, its people and its time, by its scenario. Asked for once the run was
 * drawn, the answer renamed four figures and set the two fields to another
 * width under the reader. So the feed asks for it as the saved run is opened
 * (useSSE.ts), waits a moment for it, and the page draws the run with its own
 * words in its first frame.
 *
 * @module paracosm/dashboard/hooks/runScenario
 */
import { useScenarioById, type ScenarioClientPayload, type ScenarioHeaderMetric } from './useScenario';

/** How long a saved run that is all in waits for its scenario: past it the run is drawn, and the scenario's words follow. */
export const RUN_SCENARIO_WAIT_MS = 3_000;

/** The scenario of the saved run the page opened last; null before one is read. */
let held: ScenarioClientPayload | null = null;
/** Which read is the last: the answer to one asked for before it is no longer wanted. */
let latest = 0;

/**
 * Reads the scenario a saved run played, for the views that draw the run.
 * Resolves once the read is over, with or without an answer: a scenario this
 * server does not hold leaves the run its raw figures.
 */
export async function readRunScenario(id: string): Promise<void> {
  const read = ++latest;
  try {
    const response = await fetch(`/scenario?${new URLSearchParams({ id })}`);
    const found = response.ok ? await response.json() as ScenarioClientPayload | null : null;
    if (read === latest && found?.id === id && Array.isArray(found.ui?.headerMetrics)) held = found;
  } catch { /* The recording's raw readings are still available. */ }
}

/** Forgets the scenario read for a saved run: the page has left that run. */
export function forgetRunScenario(): void {
  latest += 1;
  held = null;
}

/** Resolves when `read` does, or after {@link RUN_SCENARIO_WAIT_MS}, whichever comes first. */
export async function orAMoment(read: Promise<void>, ms = RUN_SCENARIO_WAIT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([read, new Promise<void>(resolve => { timer = setTimeout(resolve, ms); })]);
  clearTimeout(timer);
}

/** The scenario with this id: the one read with the saved run on screen, there from the first frame, else one asked for now. */
export function useRunScenario(id: string | undefined): ScenarioClientPayload | undefined {
  const read = id !== undefined && held?.id === id ? held : undefined;
  const asked = useScenarioById(read ? undefined : id);
  return read ?? asked;
}

/** The figures a run is read by: those it recorded, else its own scenario's. Never the current pick's. */
export function useRunHeaderMetrics(scenarioId: string | undefined, recorded: ScenarioHeaderMetric[] | undefined): ScenarioHeaderMetric[] | undefined {
  const own = useRunScenario(recorded ? undefined : scenarioId);
  return recorded ?? own?.ui.headerMetrics;
}
