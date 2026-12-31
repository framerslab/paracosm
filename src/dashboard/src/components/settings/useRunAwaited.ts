/**
 * Whether a run is on its way to the screen, for the row of Settings that
 * names it: the page has not read its feed. The wait ends as a loading tab's
 * does, where the feed stays failed or takes longer than a load may, and the
 * row then says that nothing is on screen.
 *
 * @module paracosm/dashboard/settings/useRunAwaited
 */
import { useFeedArrivals } from '../../hooks/feedArrivals';
import { FEED_FAILURE_HOLD_MS } from '../layout/lazyTab';
import type { LogFeed } from '../log/EventLogPanel';
import { useHeldFor, useLoadingPhase } from '../shared/Loading';

export function useRunAwaited(feed: LogFeed | undefined): boolean {
  const failed = useHeldFor(feed?.failed === true, FEED_FAILURE_HOLD_MS);
  // A saved run that is still coming in has not stalled, however long it is.
  const arrivals = useFeedArrivals();
  return useLoadingPhase(feed !== undefined && !feed.read && !failed, { restart: arrivals }) === 'placeholder';
}
