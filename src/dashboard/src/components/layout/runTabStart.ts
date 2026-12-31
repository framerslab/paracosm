/**
 * What Watch and Reports draw where a run goes.
 *
 * The page learns what run it holds from its source: the live feed's replay,
 * a saved replay, a file. Before the source has answered, the page does not
 * know. Drawing a run's page then (Watch drew two leader cards from the
 * scenario's preset or from the last launch this browser stored) or the
 * empty state (Reports said "No report yet.") showed a page the answer then
 * replaced. So until the page has read its source, both tabs draw their
 * loading shapes.
 *
 * @module paracosm/dashboard/layout/runTabStart
 */

/** A run's own page, the tab's loading shapes, or its empty state. */
export type RunTabStart = 'run' | 'loading' | 'empty';

/** What the tab reads to choose. */
export interface RunTabPage {
  /** The page holds something of a run to draw: its events, its end, or a launch on its way. */
  runDrawn: boolean;
  /** The page has read what run its source holds (useSSE's `feedRead`). */
  feedRead: boolean;
  /** The browser says it is online. Offline, no answer is coming, so the tab does not wait for one. */
  online: boolean;
  /**
   * The address asks for a saved run. There is a run then, so the tab never
   * says there is none while it has not come: it waits, and a load that fails
   * says so with its Retry.
   */
  savedRun?: boolean;
}

/**
 * The run's page when there is a run to draw. Otherwise the empty state once
 * the page knows it holds none, and the loading shapes until then.
 */
export function runTabStart({ runDrawn, feedRead, online, savedRun = false }: RunTabPage): RunTabStart {
  if (runDrawn) return 'run';
  return feedRead || !online && !savedRun ? 'empty' : 'loading';
}
