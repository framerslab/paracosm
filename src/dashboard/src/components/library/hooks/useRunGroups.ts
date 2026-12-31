/**
 * The Library's runs, one row a run: GET /api/v1/runs?group=run over the
 * filters the address holds ({@link useRunsList}).
 *
 * @module paracosm/dashboard/library/hooks/useRunGroups
 */
import * as React from 'react';
import type { RunGroupRow } from '../../../../../server/services/run-groups.js';
import { earlyFetch } from '../../../earlyAnswers';
import { pageOf, type RunsListFilters } from './useRunsList.js';
import { rangeInstants } from '../dateRange.js';
import { runsListPath } from '../libraryReads.js';

/** The grouped list's answer, as the server gives it. */
export interface RunGroupsAnswer {
  runs: RunGroupRow[];
  total: number;
  hasMore: boolean;
  page: number;
  pageCount: number;
  /** The order the rows are in: a column the list does not sort by reads as the date. */
  sortBy?: string;
  sortOrder?: string;
}

/** The query a set of filters asks the grouped list with: the range as two instants the browser computes. */
export function runGroupsQuery(filters: RunsListFilters, now = new Date()): string {
  const p = new URLSearchParams({ group: 'run' });
  if (filters.q) p.set('q', filters.q);
  if (filters.mode) p.set('mode', filters.mode);
  if (filters.scenarioId) p.set('scenario', filters.scenarioId);
  if (filters.actorConfigHash) p.set('leader', filters.actorConfigHash);
  if (filters.sortBy) p.set('sortBy', filters.sortBy);
  if (filters.sortOrder) p.set('sortOrder', filters.sortOrder);
  if (filters.range) {
    const { createdFrom, createdBefore } = rangeInstants(filters.range, now);
    if (createdFrom) p.set('createdFrom', createdFrom);
    if (createdBefore) p.set('createdBefore', createdBefore);
  }
  p.set('limit', String(filters.limit ?? 24));
  p.set('page', String(pageOf(filters)));
  return p.toString();
}

/** A list's query without its page: two queries that differ only in their page list the same runs. */
function withoutPage(query: string): string {
  const params = new URLSearchParams(query);
  params.delete('page');
  return params.toString();
}

/**
 * Reads the visitor's runs again whenever the filters or `version` change.
 * `answer` keeps the last rows until the next ones arrive; `fresh` is true
 * only while `answer` answers the filters asked now, so what it says of
 * the list (its page count) is never read for a list it does not hold, as
 * after the back key, before that list's own answer comes. `countFresh` is
 * true while `answer` answers the same list at any page, so its page count
 * holds while the next page loads and not while another filter's does.
 */
export function useRunGroups(filters: RunsListFilters, version: number): {
  answer: RunGroupsAnswer | null;
  loading: boolean;
  error: string | null;
  fresh: boolean;
  countFresh: boolean;
} {
  const [answer, setAnswer] = React.useState<RunGroupsAnswer | null>(null);
  const [answered, setAnswered] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(() => typeof fetch !== 'undefined');
  const [error, setError] = React.useState<string | null>(null);
  const query = runGroupsQuery(filters);

  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    earlyFetch(runsListPath(query), { signal: ctrl.signal })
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
        if (ctrl.signal.aborted) return;
        setAnswer(data);
        setAnswered(query);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (ctrl.signal.aborted) return;
        setError(err.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [query, version]);

  return {
    answer,
    loading,
    error,
    fresh: answered === query && !loading,
    countFresh: answered !== null && withoutPage(answered) === withoutPage(query),
  };
}
