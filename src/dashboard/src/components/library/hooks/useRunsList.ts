/**
 * The Library's list state, kept in the address, and the leader records it
 * lists for the gallery.
 *
 * The address names: `q` (search), `scenario`, `sortBy` and `sortOrder`,
 * `range` (a preset) or `from` and `to` (a custom range of local days),
 * and `page`. An old link's `offset` is read once and rewritten as `page`;
 * its `mode` and `leader` still filter, and the screen shows them.
 */
import * as React from 'react';
import type { RunRecord } from '../../../../../server/services/run-record.js';
import { RUN_SORT_KEYS, type RunSortKey, type RunSortOrder } from '../../../../../server/services/run-groups.js';
import { rangeFromParams, rangeToParams, type DateRange } from '../dateRange.js';

export interface RunsListFilters {
  q?: string;
  mode?: 'turn-loop' | 'batch-trajectory' | 'batch-point';
  scenarioId?: string;
  actorConfigHash?: string;
  limit?: number;
  offset?: number;
  sortBy?: RunSortKey;
  sortOrder?: RunSortOrder;
  range?: DateRange;
}

/** Runs a page. */
export const PAGE_SIZE = 24;

/** The page a set of filters shows, from 1. */
export function pageOf(f: RunsListFilters): number {
  return Math.floor((f.offset ?? 0) / (f.limit ?? PAGE_SIZE)) + 1;
}

/** The list state the address names, and whether the address has it in an old link's words. */
export function readFiltersFromUrl(): { filters: RunsListFilters; corrected: boolean } {
  const p = new URLSearchParams(window.location.search);
  const modeRaw = p.get('mode');
  const mode = (modeRaw === 'turn-loop' || modeRaw === 'batch-trajectory' || modeRaw === 'batch-point')
    ? modeRaw
    : undefined;
  // A page holds PAGE_SIZE runs whatever an old link's `limit` said: the
  // address keeps only the page, so its first run is read on the page that
  // holds it, the same on the first read and after a reload.
  const limit = PAGE_SIZE;
  const pageRaw = Number(p.get('page'));
  const oldFirst = Math.max(0, Number(p.get('offset')) || 0);
  const offset = Number.isSafeInteger(pageRaw) && pageRaw >= 1 ? (pageRaw - 1) * limit : Math.floor(oldFirst / limit) * limit;
  const sortRaw = p.get('sortBy');
  const sortBy = sortRaw === null ? undefined : (RUN_SORT_KEYS as readonly string[]).includes(sortRaw) ? sortRaw as RunSortKey : 'date';
  const orderRaw = p.get('sortOrder');
  const sortOrder = sortBy === undefined && orderRaw === null ? undefined : orderRaw === 'asc' && sortRaw === sortBy ? 'asc' : 'desc';
  const range = rangeFromParams(p);
  return {
    filters: {
      q: p.get('q') || undefined,
      mode,
      scenarioId: p.get('scenario') || undefined,
      actorConfigHash: p.get('leader') || undefined,
      limit,
      offset,
      sortBy,
      sortOrder,
      range: range.kind === 'preset' && range.preset === 'all' ? undefined : range,
    },
    // An old offset, or a column the list does not sort by, is written back in the address's own names.
    corrected: p.has('offset') || (sortRaw !== null && sortRaw !== sortBy) || p.has('limit'),
  };
}

/** The query parameters the Library keeps its list in. */
const LIBRARY_FILTER_PARAMS = ['q', 'mode', 'scenario', 'leader', 'limit', 'offset', 'page', 'sortBy', 'sortOrder', 'range', 'from', 'to'] as const;

/** Writes the list's state into the address, keeping every other parameter. */
function writeFilters(f: RunsListFilters): void {
  const url = new URL(window.location.href);
  for (const key of LIBRARY_FILTER_PARAMS) url.searchParams.delete(key);
  if (f.q) url.searchParams.set('q', f.q);
  if (f.mode) url.searchParams.set('mode', f.mode);
  if (f.scenarioId) url.searchParams.set('scenario', f.scenarioId);
  if (f.actorConfigHash) url.searchParams.set('leader', f.actorConfigHash);
  if (f.sortBy) {
    url.searchParams.set('sortBy', f.sortBy);
    url.searchParams.set('sortOrder', f.sortOrder ?? 'desc');
  }
  if (f.range) rangeToParams(f.range, url.searchParams);
  const page = pageOf(f);
  if (page > 1) url.searchParams.set('page', String(page));
  window.history.replaceState({}, '', url.toString());
}

/** The leader-record query of the gallery. */
function buildQueryString(f: RunsListFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.mode) p.set('mode', f.mode);
  if (f.scenarioId) p.set('scenario', f.scenarioId);
  if (f.actorConfigHash) p.set('leader', f.actorConfigHash);
  p.set('limit', String(f.limit ?? PAGE_SIZE));
  p.set('offset', String(f.offset ?? 0));
  return p.toString();
}

/**
 * The Library's filters, kept in the address, and the leader records they
 * list. `enabled` false (the table, which lists runs through
 * useRunGroups) reads no leader record. The back key and a reload restore
 * the list from the address.
 */
export function useRunsList(enabled = true): {
  filters: RunsListFilters;
  /** A new list state; `replace` corrects the address in place, with no new entry for the back key. */
  setFilters: (f: RunsListFilters, options?: { replace?: boolean }) => void;
  runs: RunRecord[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  refetch: () => void;
  /** Changes with each refetch, so a list read elsewhere can follow it. */
  version: number;
} {
  const [filters, setFiltersState] = React.useState<RunsListFilters>(() => readFiltersFromUrl().filters);
  const [runs, setRuns] = React.useState<RunRecord[]>([]);
  const [total, setTotal] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  // Loading from the first render: the request starts in an effect, so a
  // first paint with no runs is a read under way, never an empty Library.
  const [loading, setLoading] = React.useState(() => enabled && typeof fetch !== 'undefined');
  const [error, setError] = React.useState<string | null>(null);
  const [version, setVersion] = React.useState(0);

  // An old link's names are written once in the address's own.
  React.useEffect(() => {
    const read = readFiltersFromUrl();
    if (read.corrected) writeFilters(read.filters);
  }, []);

  // The back key restores the list the address names.
  React.useEffect(() => {
    const onPop = () => setFiltersState(readFiltersFromUrl().filters);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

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

  const refetch = React.useCallback(() => setVersion(v => v + 1), []);

  /**
   * A new list state: written in the address as a new entry, so the back
   * key returns to the list before it. Every other parameter (the replay,
   * the tab, the open run, the view) stays.
   */
  const setFilters = React.useCallback((next: RunsListFilters, options: { replace?: boolean } = {}) => {
    setFiltersState(next);
    const before = window.location.href;
    writeFilters(next);
    const after = window.location.href;
    if (after !== before && !options.replace) {
      window.history.replaceState({}, '', before);
      window.history.pushState({}, '', after);
    }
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
