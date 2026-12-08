/**
 * The Library's runs, one row a run: GET /api/v1/runs?group=run over the
 * filters the address holds ({@link useRunsList}).
 *
 * @module paracosm/dashboard/library/hooks/useRunGroups
 */
import * as React from 'react';
import type { RunGroupRow } from '../../../../../server/services/run-groups.js';
import type { RunsListFilters } from './useRunsList.js';

/** The grouped list's answer, as the server gives it. */
export interface RunGroupsAnswer {
  runs: RunGroupRow[];
  total: number;
  hasMore: boolean;
  page: number;
  pageCount: number;
}

/** The query a set of filters asks the grouped list with. */
export function runGroupsQuery(filters: RunsListFilters): string {
  const p = new URLSearchParams({ group: 'run' });
  if (filters.q) p.set('q', filters.q);
  if (filters.mode) p.set('mode', filters.mode);
  if (filters.scenarioId) p.set('scenario', filters.scenarioId);
  if (filters.actorConfigHash) p.set('leader', filters.actorConfigHash);
  p.set('limit', String(filters.limit ?? 24));
  if (filters.offset) p.set('offset', String(filters.offset));
  return p.toString();
}

/**
 * Reads the visitor's runs again whenever the filters or `version` change.
 * `answer` keeps the last rows until the next ones arrive; `answered` turns
 * true with the first answer, so a first visit (no run at all) can be told
 * from a list still on its way.
 */
export function useRunGroups(filters: RunsListFilters, version: number): {
  answer: RunGroupsAnswer | null;
  loading: boolean;
  error: string | null;
} {
  const [answer, setAnswer] = React.useState<RunGroupsAnswer | null>(null);
  const [loading, setLoading] = React.useState(() => typeof fetch !== 'undefined');
  const [error, setError] = React.useState<string | null>(null);
  const query = runGroupsQuery(filters);

  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetch(`/api/v1/runs?${query}`, { signal: ctrl.signal })
      .then(async r => {
        if (r.ok) return r.json();
        // A server that keeps its run history private (the hosted demo's
        // default) lists none: the Library shows its examples, as on a
        // first visit, rather than a failure.
        const body = await r.json().catch(() => null) as { error?: unknown } | null;
        if (r.status === 403 && body?.error === 'run_history_routes_disabled') {
          return { runs: [], total: 0, hasMore: false, page: 1, pageCount: 1 };
        }
        throw new Error(`HTTP ${r.status}`);
      })
      .then((data: RunGroupsAnswer) => {
        setAnswer(data);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => ctrl.abort();
  }, [query, version]);

  return { answer, loading, error };
}
