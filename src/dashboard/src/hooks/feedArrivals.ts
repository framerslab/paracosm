/**
 * Whether a saved run is still coming in.
 *
 * A saved run is drawn once, whole (feedHold.ts), and a long one on a slow
 * line takes longer than a wait may stand before it counts as stalled
 * (components/shared/Loading.tsx). While its frames keep coming it has not
 * stalled: this count goes up every few seconds that one came in, and the
 * views that wait for the run start their own count over with it.
 *
 * @module paracosm/dashboard/hooks/feedArrivals
 */
import { useSyncExternalStore } from 'react';

/** The least time between two steps of the count: a run's frames can come by the thousand. */
export const ARRIVAL_STEP_MS = 5_000;

/** A count of arrivals and whoever follows it; `now` is the clock it steps by. */
export function createArrivals(now: () => number = () => performance.now()) {
  let steps = 0;
  let lastAt = Number.NEGATIVE_INFINITY;
  const listeners = new Set<() => void>();
  return {
    /** Something has come in. */
    note(): void {
      const at = now();
      if (at - lastAt < ARRIVAL_STEP_MS) return;
      lastAt = at;
      steps += 1;
      for (const listener of [...listeners]) listener();
    },
    count: (): number => steps,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

const savedRun = createArrivals();

/** A frame of the saved run has come in. */
export const noteFeedArrival = savedRun.note;

/** The count, which changes while a saved run's frames come in and stands still once none do. */
export function useFeedArrivals(): number {
  return useSyncExternalStore(savedRun.subscribe, savedRun.count, () => 0);
}
