/**
 * The Library's first reads, asked for as the pointer, the keyboard or a
 * finger comes to the tab's key in the header, so the tab opens on its page.
 *
 * @module paracosm/dashboard/library/readLibraryEarly
 */
import { readEarly } from '../../earlyAnswers';
import { runGroupsQuery } from './hooks/useRunGroups.js';
import { readFiltersFromUrl } from './hooks/useRunsList.js';
import {
  EXAMPLES_FILTER, EXAMPLES_PATH, filtersForServer, runsListPath, SCENARIO_COUNTS_PATH, SCENARIO_NAMES_PATH, totalsFiltersOf, totalsPath,
} from './libraryReads.js';

/** Asks for what a first opening of the Library reads, as the address in view has its list. */
export function readLibraryEarly(): void {
  const { filters } = readFiltersFromUrl();
  readEarly(runsListPath(runGroupsQuery(filtersForServer(filters))));
  readEarly(EXAMPLES_PATH);
  readEarly('/sessions');
  readEarly(SCENARIO_NAMES_PATH);
  readEarly(SCENARIO_COUNTS_PATH);
  // The figures count the visitor's own runs: a list of the examples has none.
  if (filters.scenarioId !== EXAMPLES_FILTER) readEarly(totalsPath(totalsFiltersOf(filters)));
}
