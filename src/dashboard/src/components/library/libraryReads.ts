/**
 * The addresses the Library reads, in one place: a read asked for early, as
 * the pointer comes to the tab's key (readLibraryEarly.ts), and the tab's own
 * read of the same thing are the same address, letter for letter, so the
 * second takes the first one's answer.
 *
 * @module paracosm/dashboard/library/libraryReads
 */
import { rangeInstants } from './dateRange.js';
import type { RunsListFilters } from './hooks/useRunsList.js';

/** The scenario filter's last entry: the server's example runs, listed in place of the visitor's own. */
export const EXAMPLES_FILTER = 'example-runs';

/** The example runs a server lets every visitor open. */
export const EXAMPLES_PATH = '/sessions/examples';
/** The scenarios this visitor can run, with their names. */
export const SCENARIO_NAMES_PATH = '/scenarios';
/** Every scenario the visitor has run, with its count of runs. */
export const SCENARIO_COUNTS_PATH = '/api/v1/runs/scenarios';

/** The visitor's runs, one row a run, as `query` (runGroupsQuery) asks for them. */
export function runsListPath(query: string): string {
  return `/api/v1/runs?${query}`;
}

/** What the four figures count: the runs these filters leave. */
export interface TotalsFilters {
  mode?: string;
  scenario?: string;
  leader?: string;
  q?: string;
  createdFrom?: string;
  createdBefore?: string;
}

/** The filters the server is asked with: "Example runs" is a choice of this page's, and names no scenario. */
export function filtersForServer(filters: RunsListFilters): RunsListFilters {
  return filters.scenarioId === EXAMPLES_FILTER ? { ...filters, scenarioId: undefined } : filters;
}

/** The figures' filters for a list's own, its range as the two instants the browser computes. */
export function totalsFiltersOf(filters: RunsListFilters, now = new Date()): TotalsFilters {
  const asked = filtersForServer(filters);
  return {
    mode: asked.mode, scenario: asked.scenarioId, leader: asked.actorConfigHash, q: asked.q,
    ...(asked.range ? rangeInstants(asked.range, now) : {}),
  };
}

/** The figures over the list. A run counts once, whatever its number of leaders, as the list has it. */
export function totalsPath(filters: TotalsFilters): string {
  const query = new URLSearchParams({ group: 'run' });
  if (filters.mode) query.set('mode', filters.mode);
  if (filters.scenario) query.set('scenario', filters.scenario);
  if (filters.leader) query.set('leader', filters.leader);
  if (filters.q) query.set('q', filters.q);
  if (filters.createdFrom) query.set('createdFrom', filters.createdFrom);
  if (filters.createdBefore) query.set('createdBefore', filters.createdBefore);
  return `/api/v1/runs/aggregate?${query.toString()}`;
}

/** A saved run, read whole. */
export function savedRunPath(sessionId: string): string {
  return `/sessions/${encodeURIComponent(sessionId)}/replay`;
}
