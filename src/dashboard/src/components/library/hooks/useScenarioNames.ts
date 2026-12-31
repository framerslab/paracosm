/**
 * The names of the scenarios this visitor can run (GET /scenarios), by id,
 * so a run's row reads "Mars Genesis" rather than its id. Read once; a
 * failed read leaves the rows naming each scenario from its id's words.
 *
 * @module paracosm/dashboard/library/hooks/useScenarioNames
 */
import * as React from 'react';
import { earlyFetch } from '../../../earlyAnswers';
import { SCENARIO_NAMES_PATH } from '../libraryReads.js';

/** What stands for the names until they are read: no name, and told apart from an answer with none by being this map. */
export const NAMES_UNREAD: ReadonlyMap<string, string> = new Map();

/** The names of the scenarios this visitor can run, by id; {@link NAMES_UNREAD} until GET /scenarios answers. */
export function useScenarioNames(): ReadonlyMap<string, string> {
  const [names, setNames] = React.useState<ReadonlyMap<string, string>>(NAMES_UNREAD);
  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    earlyFetch(SCENARIO_NAMES_PATH, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { scenarios?: Array<{ id?: unknown; name?: unknown }> }) => {
        const map = new Map<string, string>();
        for (const scenario of data.scenarios ?? []) {
          if (typeof scenario.id === 'string' && typeof scenario.name === 'string') map.set(scenario.id, scenario.name);
        }
        setNames(map);
      })
      .catch((err: Error) => {
        // The rows name each scenario from its id.
        if (err.name !== 'AbortError') setNames(new Map());
      });
    return () => ctrl.abort();
  }, []);
  return names;
}
