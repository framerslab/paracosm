import * as React from 'react';

export interface RunsAggregate {
  totalRuns: number;
  totalCostUSD: number;
  totalDurationMs: number;
  replaysAttempted: number;
  replaysMatched: number;
}

/**
 * The Library's run totals and replay counters from GET /api/v1/runs/aggregate,
 * read again when the filters change and when `refreshKey` changes (the
 * Library moves it after each replay the server counts). A refresh keeps
 * the figures it has until the new ones arrive; a new filter set drops
 * them, since they are another set's.
 */
export function useRunsAggregate(filters: { mode?: string; scenario?: string; leader?: string } = {}, refreshKey = 0): {
  stats: RunsAggregate | null;
  loading: boolean;
  error: string | null;
  /** Reads the figures again, after a failed or stalled read. */
  retry: () => void;
} {
  const [stats, setStats] = React.useState<RunsAggregate | null>(null);
  // Loading from the first render: the request starts in an effect, and a
  // first paint with no figures and no error is a read under way.
  const [loading, setLoading] = React.useState(() => typeof fetch !== 'undefined');
  const [attempt, setAttempt] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const queryKey = JSON.stringify(filters);
  // The filter set the figures in `stats` were read for.
  const statsKey = React.useRef(queryKey);

  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    if (statsKey.current !== queryKey) {
      statsKey.current = queryKey;
      setStats(null);
    }
    setLoading(true);
    setError(null);
    // A run counts once, whatever its number of leaders, as the table lists it.
    const qs = new URLSearchParams({ group: 'run' });
    if (filters.mode) qs.set('mode', filters.mode);
    if (filters.scenario) qs.set('scenario', filters.scenario);
    if (filters.leader) qs.set('leader', filters.leader);
    fetch('/api/v1/runs/aggregate?' + qs.toString(), { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: RunsAggregate) => { setStats(data); setLoading(false); })
      .catch(err => { if (err.name !== 'AbortError') { setError(err.message); setLoading(false); } });
    return () => ctrl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, refreshKey, attempt]);

  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  return { stats, loading, error, retry };
}
