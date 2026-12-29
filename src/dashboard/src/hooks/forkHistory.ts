import type { SimEvent } from './useSSE';

/**
 * A fork keeps the events of the run it branched from as its history, and
 * its own events follow them. The fork's first frame is the `status` with
 * `fork: true` that `runForkSimulation` (src/cli/pair-runner.ts) writes
 * before anything else. This returns the index of the newest such frame,
 * or -1 when the events hold no fork.
 */
export function forkStartIndex(events: readonly SimEvent[]): number {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event.type === 'status' && event.data?.fork === true) return i;
  }
  return -1;
}

/** The leader of the newest fork, as its runner names them in the frame that starts the fork; null when the events hold none. */
export function forkLeader(events: readonly SimEvent[]): string | null {
  const start = forkStartIndex(events);
  if (start < 0) return null;
  for (let i = start; i < events.length; i++) {
    const leader = events[i].type === 'status' && events[i].data?.phase === 'fork-running' ? events[i].data?.leader as { name?: unknown } | undefined : undefined;
    if (typeof leader?.name === 'string' && leader.name.trim() !== '') return leader.name.trim();
  }
  return null;
}

/**
 * The run's own first event of a type: the first after the newest fork's
 * first frame. A stop or a provider error in a fork's history belongs to
 * the run it branched from.
 */
export function ownEvent(events: readonly SimEvent[], type: SimEvent['type']): SimEvent | undefined {
  for (let i = forkStartIndex(events) + 1; i < events.length; i++) {
    if (events[i].type === type) return events[i];
  }
  return undefined;
}

/** The run's own stop, never the stop of the run a fork branched from. */
export function ownAbort(events: readonly SimEvent[]): SimEvent | undefined {
  return ownEvent(events, 'sim_aborted');
}

/**
 * The events a saved file keeps: a fork's history without the stops of the
 * runs before it, and the fork's own events as they came. Events that hold
 * no fork come back unchanged.
 */
export function withoutHistoryAborts(events: readonly SimEvent[]): SimEvent[] {
  const start = forkStartIndex(events);
  if (start < 0) return [...events];
  return events.filter((event, index) => index > start || event.type !== 'sim_aborted');
}
