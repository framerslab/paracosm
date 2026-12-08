/**
 * The names of the scenarios this visitor can run (GET /scenarios), by id,
 * so a run's row reads "Mars Genesis" rather than its id. Read once; a
 * failed read leaves the rows naming each scenario from its id's words.
 *
 * @module paracosm/dashboard/library/hooks/useScenarioNames
 */
import * as React from 'react';

/** The names of the scenarios this visitor can run, by id; empty until GET /scenarios answers. */
export function useScenarioNames(): ReadonlyMap<string, string> {
  const [names, setNames] = React.useState<ReadonlyMap<string, string>>(() => new Map());
  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    fetch('/scenarios', { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { scenarios?: Array<{ id?: unknown; name?: unknown }> }) => {
        const map = new Map<string, string>();
        for (const scenario of data.scenarios ?? []) {
          if (typeof scenario.id === 'string' && typeof scenario.name === 'string') map.set(scenario.id, scenario.name);
        }
        setNames(map);
      })
      .catch(() => { /* The rows name each scenario from its id. */ });
    return () => ctrl.abort();
  }, []);
  return names;
}
