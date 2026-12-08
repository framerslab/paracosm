/**
 * Every scenario the visitor has run, with its count of runs, read from
 * the server (GET /api/v1/runs/scenarios), not from the page in view, for
 * the scenario filter. Read again when `version` moves.
 *
 * @module paracosm/dashboard/library/hooks/useScenarioCounts
 */
import * as React from 'react';

export function useScenarioCounts(version = 0): Array<{ scenarioId: string; runs: number }> {
  const [scenarios, setScenarios] = React.useState<Array<{ scenarioId: string; runs: number }>>([]);
  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    fetch('/api/v1/runs/scenarios', { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { scenarios?: Array<{ scenarioId: string; runs: number }> }) => setScenarios(data.scenarios ?? []))
      .catch(() => { /* The filter lists the scenarios of the page in view. */ });
    return () => ctrl.abort();
  }, [version]);
  return scenarios;
}
