/**
 * A run's own scenario, for the colonies the Library's open run draws: its
 * unit and its start say what year a turn was in.
 *
 * @module paracosm/dashboard/library/hooks/useRunScenario
 */
import { useScenarioContext } from '../../../App';
import { useScenarioById, type ScenarioClientPayload } from '../../../hooks/useScenario';
import { useHeldFor } from '../../shared/Loading.js';

/** How long colonies already read wait for their scenario, so their years come with them and move no line later. */
const SCENARIO_WAIT_MS = 500;

/**
 * The scenario `scenarioId` names, read at once and beside the run itself.
 * The page's own scenario stands in for it while it is the same one.
 *
 * @param scenarioId The scenario the run names; undefined where it names none.
 * @param runIn True once the run is read and only its scenario is out.
 * @returns The scenario once known, and `waiting` while the run should wait
 *   for it: a moment, since a server may not hold it.
 */
export function useRunScenario(scenarioId: string | undefined, runIn: boolean): { scenario: ScenarioClientPayload | undefined; waiting: boolean } {
  const page = useScenarioContext();
  const own = useScenarioById(scenarioId);
  // The page's scenario before the server has sent it has no unit of time: it stands in for nothing.
  const scenario = own ?? (scenarioId !== undefined && page.id === scenarioId && page.labels.timeUnitNoun ? page : undefined);
  const out = runIn && scenarioId !== undefined && scenario === undefined;
  const late = useHeldFor(out, SCENARIO_WAIT_MS);
  return { scenario, waiting: out && !late };
}
