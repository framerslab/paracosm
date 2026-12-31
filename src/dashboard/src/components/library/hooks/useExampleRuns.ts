/**
 * The example runs a server lets every visitor open (GET /sessions/examples),
 * read when `enabled` turns true and again on each Retry.
 *
 * @module paracosm/dashboard/library/hooks/useExampleRuns
 */
import * as React from 'react';
import type { ExampleRun } from '../../../../../server/services/run-groups.js';
import { earlyFetch } from '../../../earlyAnswers';
import { EXAMPLES_PATH } from '../libraryReads.js';

/**
 * The server's example runs, read once `enabled` turns true. `attempt`
 * changes on each Retry, so a loading part restarts its stall count.
 */
export function useExampleRuns(enabled: boolean): {
  examples: ExampleRun[] | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  /** Changes with each Retry, so a loading part starts its count over. */
  attempt: number;
} {
  const [examples, setExamples] = React.useState<ExampleRun[] | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    if (!enabled || typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    earlyFetch(EXAMPLES_PATH, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { examples?: ExampleRun[] }) => {
        if (ctrl.signal.aborted) return;
        setExamples(Array.isArray(data.examples) ? data.examples : []);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (ctrl.signal.aborted) return;
        setError(err.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [enabled, attempt]);

  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  return { examples, loading, error, retry, attempt };
}
