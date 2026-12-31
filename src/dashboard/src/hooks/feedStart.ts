/**
 * What the feed knows before it has connected.
 *
 * The server writes into the page whether it holds a run for this visitor
 * (earlyAnswers.ts). Where it holds none, and nothing else says a run is on
 * its way, Watch and Reports have nothing to wait for: they show their empty
 * page in the first frame, and the feed that then opens agrees with it.
 *
 * @module paracosm/dashboard/hooks/feedStart
 */

/** What the page can read of its run before the feed has answered. */
export interface FeedStart {
  /** Whether the server held a run for this visitor as it sent the page; undefined where the page does not say. */
  serverHoldsRun: boolean | undefined;
  /** The address asks for a saved run. */
  savedRun: boolean;
  /** This tab holds the token of a run it started, which the server can hold for another visitor than the page's. */
  tabRun: boolean;
  /** A run is being started: the address asks for one, or a launch is on its way. */
  starting: boolean;
}

/** True when the page holds no run to wait for, and knows it. */
export function startsEmpty({ serverHoldsRun, savedRun, tabRun, starting }: FeedStart): boolean {
  return serverHoldsRun === false && !savedRun && !tabRun && !starting;
}
