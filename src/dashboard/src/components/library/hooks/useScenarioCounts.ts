/**
 * Every scenario the visitor has run, with its count of runs, read from
 * the server (GET /api/v1/runs/scenarios), not from the page in view, for
 * the scenario filter. Read again when `version` moves.
 *
 * @module paracosm/dashboard/library/hooks/useScenarioCounts
 */
import * as React from 'react';
import { earlyFetch } from '../../../earlyAnswers';
import { SCENARIO_COUNTS_PATH } from '../libraryReads.js';

/**
 * Reads every scenario the visitor has run, with its count of runs.
 *
 * @param version Changes when the visitor's runs may have changed: read again.
 * @returns The server's scenarios, most runs first, or null while unread and
 *   after a read that failed, when the filter lists the scenarios of the
 *   rows it has instead.
 */
export function useScenarioCounts(version = 0): Array<{ scenarioId: string; runs: number }> | null {
  const [scenarios, setScenarios] = React.useState<Array<{ scenarioId: string; runs: number }> | null>(null);
  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    earlyFetch(SCENARIO_COUNTS_PATH, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { scenarios?: Array<{ scenarioId: string; runs: number }> }) => { if (!ctrl.signal.aborted) setScenarios(data.scenarios ?? []); })
      .catch(() => { if (!ctrl.signal.aborted) setScenarios(null); });
    return () => ctrl.abort();
  }, [version]);
  return scenarios;
}
