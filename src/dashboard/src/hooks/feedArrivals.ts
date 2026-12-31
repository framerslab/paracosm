/**
 * Whether a saved run is still coming in.
 *
 * A saved run is drawn once, whole (feedHold.ts), and a long one on a slow
 * line takes longer than a wait may stand before it counts as stalled
 * (components/shared/Loading.tsx). While its frames keep coming it has not
 * stalled: this count goes up every few seconds that one came in, and the
 * views that wait for the run start their own count over with it. The last
 * step comes at or after the last frame, so no view counts from before it.
 *
 * @module paracosm/dashboard/hooks/feedArrivals
 */
import { useSyncExternalStore } from 'react';

/** The least time between two steps of the count: a run's frames can come by the thousand. */
export const ARRIVAL_STEP_MS = 5_000;

/** A count of arrivals and whoever follows it; `now` is the clock it steps by, and `later` runs a step that waits. */
export function createArrivals(
  now: () => number = () => performance.now(),
  later: (step: () => void, ms: number) => void = (step, ms) => { setTimeout(step, ms); },
) {
  let steps = 0;
  let lastAt = Number.NEGATIVE_INFINITY;
  /** The step that waits for its time, null where none does. */
  let owed: object | null = null;
  const listeners = new Set<() => void>();
  const step = (): void => {
    owed = null;
    lastAt = now();
    steps += 1;
    for (const listener of [...listeners]) listener();
  };
  return {
    /** Something has come in: a step now, or, soon after one, a step when its time is up. */
    note(): void {
      if (owed) return;
      const left = lastAt + ARRIVAL_STEP_MS - now();
      if (left <= 0) step();
      else {
        const mine = owed = {};
        later(() => { if (owed === mine) step(); }, left);
      }
    },
    /** The page has left what was coming in: a step still owed to it is no sign of what comes next. */
    forget(): void {
      owed = null;
      lastAt = Number.NEGATIVE_INFINITY;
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

/** The page has left the saved run that was coming in. */
export const forgetFeedArrivals = savedRun.forget;

/** The count, which changes while a saved run's frames come in and stands still once none do. */
export function useFeedArrivals(): number {
  return useSyncExternalStore(savedRun.subscribe, savedRun.count, () => 0);
}
