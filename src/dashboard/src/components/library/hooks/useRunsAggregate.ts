import * as React from 'react';
import { earlyFetch } from '../../../earlyAnswers';
import { totalsPath, type TotalsFilters } from '../libraryReads.js';

/** The totals and how their read stands. */
export interface RunsTotals {
  stats: RunsAggregate | null;
  /** When `stats` was read, in milliseconds. */
  readAt: number | null;
  /** True when `stats` were read for the filters asked for now, false while they are an earlier filter set's. */
  current: boolean;
  loading: boolean;
  error: string | null;
  /** Reads the figures again, after a failed or stalled read. */
  retry: () => void;
}

export interface RunsAggregate {
  totalRuns: number;
  totalCostUSD: number;
  totalDurationMs: number;
  replaysAttempted: number;
  replaysMatched: number;
}

/**
 * The Library's run totals from GET /api/v1/runs/aggregate?group=run (each
 * run once), read again when the filters change and when `refreshKey`
 * changes. A refresh or a new filter set keeps the figures shown until the
 * new ones arrive. `enabled` false (a list of the examples, which has no
 * totals) reads nothing.
 */
export function useRunsAggregate(filters: TotalsFilters = {}, refreshKey = 0, enabled = true): RunsTotals {
  const [stats, setStats] = React.useState<RunsAggregate | null>(null);
  const [readAt, setReadAt] = React.useState<number | null>(null);
  // The filter set `stats` were read for.
  const [statsKey, setStatsKey] = React.useState<string | null>(null);
  // Loading from the first render: the request starts in an effect, and a
  // first paint with no figures and no error is a read under way.
  const [loading, setLoading] = React.useState(() => enabled && typeof fetch !== 'undefined');
  const [attempt, setAttempt] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const queryKey = JSON.stringify(filters);

  React.useEffect(() => {
    if (!enabled || typeof fetch === 'undefined') {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    earlyFetch(totalsPath(filters), { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: RunsAggregate) => {
        if (ctrl.signal.aborted) return;
        setStats(data);
        setStatsKey(queryKey);
        setReadAt(Date.now());
        setLoading(false);
      })
      .catch(err => {
        if (ctrl.signal.aborted) return;
        setError(err.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey, refreshKey, attempt, enabled]);

  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  return { stats, readAt, current: statsKey === queryKey, loading, error, retry };
}
