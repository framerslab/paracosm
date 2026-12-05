/**
 * The live feed's frames that wait for the page's scenario.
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
 * before that. A scenario that never answers (GET /scenario failing or
 * stalled while the feed stays open) does not keep the run off the page:
 * the frames run after a time limit, as they did before the hold.
 *
 * @module paracosm/dashboard/hooks/feedHold
 */

/** The frames of the live feed that wait, and what lets them through. */
export interface FeedHold {
  /** True while frames wait. */
  readonly holding: boolean;
  /** Starts keeping frames: the feed opened a run the page cannot judge yet. */
  start(): void;
  /**
   * Runs `frame` now when no frame waits. While frames wait it goes behind
   * them, so the page reads the feed in the order the server sent it.
   */
  take(frame: () => void): void;
  /**
   * Runs the waiting frames in the order they came, and lets later frames
   * through. A frame that throws is reported and the rest still run.
   */
  release(): void;
  /**
   * Forgets the waiting frames and lets later frames through. Their
   * connection has ended, and the next one replays the run from its start.
   */
  drop(): void;
}

/** How long frames wait for the page's scenario before they run anyway. */
export const FEED_HOLD_LIMIT_MS = 8_000;

/** The clock a hold's time limit runs on; tests pass their own. */
export interface FeedHoldOptions {
  limitMs?: number;
  schedule?: (run: () => void, ms: number) => unknown;
  cancel?: (timer: unknown) => void;
}

/**
 * A hold that keeps no frame until `start()` is called. From `start()` the
 * frames wait at most `limitMs`, then run as a `release()` runs them.
 */
export function createFeedHold({
  limitMs = FEED_HOLD_LIMIT_MS,
  schedule = (run, ms) => setTimeout(run, ms),
  cancel = timer => clearTimeout(timer as ReturnType<typeof setTimeout>),
}: FeedHoldOptions = {}): FeedHold {
  let held: Array<() => void> | null = null;
  let timer: unknown = null;
  const endLimit = () => {
    if (timer !== null) cancel(timer);
    timer = null;
  };
  const hold: FeedHold = {
    get holding() {
      return held !== null;
    },
    start() {
      if (held) return;
      held = [];
      timer = schedule(() => {
        timer = null;
        hold.release();
      }, limitMs);
    },
    take(frame) {
      if (held) held.push(frame);
      else frame();
    },
    release() {
      endLimit();
      const frames = held;
      held = null;
      if (!frames) return;
      for (const frame of frames) {
        try {
          frame();
        } catch (error) {
          console.error('[SSE] A held frame failed:', error);
        }
      }
    },
    drop() {
      endLimit();
      held = null;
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
