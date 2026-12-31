/**
 * The feed's frames that wait: a live run's for the page's scenario, and a
 * saved run's for its last one.
 *
 * The page shows a run from the live feed only when the run is in the
 * page's scenario, and every run opens with an `active_scenario` frame that
 * names its scenario. The feed can answer before GET /scenario does. A run
 * that opens then cannot be judged yet. Shown at once, a run in another
 * scenario (a Digital Twin run, a run from before a switch) drew on Watch
 * and Reports until the scenario answered, and the page dropped it after.
 *
 * So the frames of such a run wait here, in the order the server sent them,
 * and run once the page knows its scenario: each is judged then, as a frame
 * that arrived later would be. Nothing of the run reaches the page's state
 * before that. Failed scenario requests are retried while the frames wait.
 *
 * A saved run is over before the page opens it, so the page draws it once,
 * whole. Drawn as its frames came, a run that ended long ago read "Running",
 * "Turn 3 is in" and "This run cited no sources" on its way in, and the page
 * was laid out again for each. So every frame of a saved run waits for the end
 * of its replay, and they all run in one update of the page.
 *
 * @module paracosm/dashboard/hooks/feedHold
 */

/** What the frames wait for: the page's own scenario, or the whole of a saved run. */
export type HoldFor = 'scenario' | 'whole';

/** The frames of the feed that wait, and what lets them through. */
export interface FeedHold {
  /** True while frames wait. */
  readonly holding: boolean;
  /**
   * Starts keeping frames until what they wait for is here. A hold that keeps
   * frames already goes on waiting for what it was started for.
   */
  start(until: HoldFor): void;
  /**
   * Runs `frame` now when no frame waits. While frames wait it goes behind
   * them, so the page reads the feed in the order the server sent it.
   */
  take(frame: () => void): void;
  /**
   * What the frames wait for is here: runs them in the order they came, and
   * lets later frames through. A frame that throws is reported and the rest
   * still run. Frames that wait for something else go on waiting.
   */
  release(here: HoldFor): void;
  /**
   * Forgets the waiting frames and lets later frames through. Their
   * connection has ended, and the next one replays the run from its start.
   */
  drop(): void;
}

/** A hold that keeps no frame until `start()` is called. */
export function createFeedHold(): FeedHold {
  let held: Array<() => void> | null = null;
  let waitsFor: HoldFor | null = null;
  const hold: FeedHold = {
    get holding() {
      return held !== null;
    },
    start(until) {
      if (held) return;
      held = [];
      waitsFor = until;
    },
    take(frame) {
      if (held) held.push(frame);
      else frame();
    },
    release(here) {
      if (!held || waitsFor !== here) return;
      const frames = held;
      held = null;
      waitsFor = null;
      for (const frame of frames) {
        try {
          frame();
        } catch (error) {
          console.error('[SSE] A held frame failed:', error);
        }
      }
    },
    drop() {
      held = null;
      waitsFor = null;
    },
  };
  return hold;
}

/**
 * True when an `active_scenario` frame opens a run the page has to judge by
 * its scenario: the frame names a scenario, and the run is not the one this
 * page started itself (`ownRunKey`), which the page shows whichever scenario
 * it is in. A frame that names no scenario opens a run from before runs
 * named theirs, which the page shows as it always did.
 */
export function opensRunToJudge(frameData: unknown, ownRunKey: string | null): boolean {
  if (typeof frameData !== 'string') return false;
  let frame: { id?: unknown; runKey?: unknown } | null;
  try {
    frame = JSON.parse(frameData) as { id?: unknown; runKey?: unknown } | null;
  } catch {
    return false;
  }
  if (frame === null || typeof frame !== 'object' || typeof frame.id !== 'string') return false;
  return ownRunKey === null || frame.runKey !== ownRunKey;
}
