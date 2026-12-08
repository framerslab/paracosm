/**
 * Fetch + URL-param state for the Library tab's run list.
 * Filters live in the URL; component state is hydrated from window.location
 * on mount and written back on every change.
 */
import * as React from 'react';
import type { RunRecord } from '../../../../../server/services/run-record.js';

export interface RunsListFilters {
  q?: string;
  mode?: 'turn-loop' | 'batch-trajectory' | 'batch-point';
  scenarioId?: string;
  actorConfigHash?: string;
  limit?: number;
  offset?: number;
}

const DEFAULT_LIMIT = 24;

function readFiltersFromUrl(): RunsListFilters {
  const p = new URLSearchParams(window.location.search);
  const modeRaw = p.get('mode');
  const mode = (modeRaw === 'turn-loop' || modeRaw === 'batch-trajectory' || modeRaw === 'batch-point')
    ? modeRaw
    : undefined;
  return {
    q: p.get('q') ?? undefined,
    mode,
    scenarioId: p.get('scenario') ?? undefined,
    actorConfigHash: p.get('leader') ?? undefined,
    limit: Number(p.get('limit')) || DEFAULT_LIMIT,
    offset: Number(p.get('offset')) || 0,
  };
}

/** The query parameters the Library keeps its filters in ({@link buildQueryString}). */
const LIBRARY_FILTER_PARAMS = ['q', 'mode', 'scenario', 'leader', 'limit', 'offset'] as const;

function buildQueryString(f: RunsListFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.mode) p.set('mode', f.mode);
  if (f.scenarioId) p.set('scenario', f.scenarioId);
  if (f.actorConfigHash) p.set('leader', f.actorConfigHash);
  if (f.limit !== undefined) p.set('limit', String(f.limit));
  if (f.offset !== undefined) p.set('offset', String(f.offset));
  return p.toString();
}

/**
 * The Library's filters, kept in the address, and the leader records they
 * list. `enabled` false (the table, which lists runs through
 * useRunGroups) reads no leader record.
 */
export function useRunsList(enabled = true): {
  filters: RunsListFilters;
  setFilters: (f: RunsListFilters) => void;
  runs: RunRecord[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  refetch: () => void;
  /** Changes with each refetch, so a list read elsewhere can follow it. */
  version: number;
} {
  const [filters, setFiltersState] = React.useState<RunsListFilters>(readFiltersFromUrl);
  const [runs, setRuns] = React.useState<RunRecord[]>([]);
  const [total, setTotal] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  // Loading from the first render: the request starts in an effect, so a
  // first paint with no runs is a read under way, never an empty Library.
  const [loading, setLoading] = React.useState(() => enabled && typeof fetch !== 'undefined');
  const [error, setError] = React.useState<string | null>(null);
  const [version, setVersion] = React.useState(0);

  React.useEffect(() => {
    if (!enabled || typeof fetch === 'undefined') {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    fetch('/api/v1/runs?' + buildQueryString(filters), { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { runs: RunRecord[]; total: number; hasMore: boolean }) => {
        setRuns(data.runs);
        setTotal(data.total);
        setHasMore(data.hasMore);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => ctrl.abort();
  }, [filters, version, enabled]);

  // Only the Library's filter parameters change; every other parameter
  // (the replay, the tab, the open run, the view) stays in the address, so
  // a refresh reopens the same page.
  const refetch = React.useCallback(() => setVersion(v => v + 1), []);

  const setFilters = React.useCallback((next: RunsListFilters) => {
    setFiltersState(next);
    const qs = buildQueryString({ ...next, limit: next.limit ?? DEFAULT_LIMIT, offset: next.offset ?? 0 });
    const url = new URL(window.location.href);
    for (const key of LIBRARY_FILTER_PARAMS) url.searchParams.delete(key);
    new URLSearchParams(qs).forEach((value, key) => url.searchParams.append(key, value));
    window.history.replaceState({}, '', url.toString());
  }, []);

  return {
    filters,
    setFilters,
    runs,
    total,
    hasMore,
    loading,
    error,
    refetch,
    version,
  };
}
