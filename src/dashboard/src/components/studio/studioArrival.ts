/**
 * How a visit reached Studio's Author tab, for the `studio_arrive` event:
 * by the frame's tab row, by an address that names the tab (a bookmark, a
 * typed or pasted address, a reload), or by the browser's back or forward
 * key onto such an address.
 *
 * The dashboard changes tabs in place, so only the page's first showing of
 * the tab can be an address or a history arrival; every later one in the
 * same page is a press of the tab row.
 *
 * @module paracosm/dashboard/studio/studioArrival
 */

/** The ways in the event names; `edit` is Edit this scenario, sent by its own link. */
export type StudioArrival = 'tab' | 'address' | 'history' | 'edit';

let shownOnce = false;

/**
 * The way this showing of the tab was reached. `openedByAddress` says the
 * page was loaded on an address that names the tab.
 */
export function studioArrivalFrom(openedByAddress: boolean, w: Window | undefined = typeof window === 'undefined' ? undefined : window): StudioArrival {
  const first = !shownOnce;
  shownOnce = true;
  if (!first || !openedByAddress) return 'tab';
  const [navigation] = w?.performance?.getEntriesByType?.('navigation') ?? [];
  return (navigation as PerformanceNavigationTiming | undefined)?.type === 'back_forward' ? 'history' : 'address';
}

/** Forgets that the tab was shown, for a test that loads a page anew. */
export function resetStudioArrivalForTest(): void {
  shownOnce = false;
}
