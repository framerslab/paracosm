/**
 * The world a digital twin ran in, as its view reads it: the names and units
 * of its measures, and how it counts time. The page holds two of them: the
 * scenario loaded on Run, and the server's own twin world, which no request
 * can read. Any other is asked for by its id, and until it answers, or when
 * the server holds it no more, the view reads the run's own keys as words.
 *
 * @module paracosm/dashboard/digital-twin/useTwinWorld
 */
import { useMemo } from 'react';
import { useScenarioContext, useScenarioReady } from '../../App';
import type { ScenarioClientPayload, ScenarioHeaderMetric } from '../../hooks/useScenario';
import { runClock, type RunClock } from '../sim/watch-grid.helpers';
import { TWIN_DEFAULT_WORLD } from './twin-run';
import { TWIN_DEFAULT_MEASURES } from './twinFigures';
import { askWorld, useAnswer } from './useAnswer';

/** What the view reads of a twin's world. */
export interface TwinWorldFacts {
  /** The world's measures; null while the world is unknown. */
  measures: readonly ScenarioHeaderMetric[] | null;
  /** How it counts time. */
  clock: RunClock | undefined;
}

/** The facts of the world with this id. */
export function useTwinWorld(id: string | undefined): TwinWorldFacts {
  const page = useScenarioContext();
  const ready = useScenarioReady();
  const own = id === TWIN_DEFAULT_WORLD.id;
  const onPage = ready && id !== undefined && page.id === id;
  const { answer } = useAnswer<ScenarioClientPayload>(id === undefined || own || onPage ? null : id, askWorld);
  const world = onPage ? page : answer.status === 'ready' ? answer.value : undefined;
  return useMemo(() => {
    if (own) {
      const { unit, start } = TWIN_DEFAULT_WORLD.clock;
      return { measures: TWIN_DEFAULT_MEASURES, clock: { ...(unit ? { unit: unit.one, units: unit.many } : {}), start } };
    }
    const measures = world?.ui?.measures ?? world?.ui?.headerMetrics;
    return { measures: Array.isArray(measures) ? measures : null, clock: runClock(id, world) };
  }, [own, id, world]);
}
