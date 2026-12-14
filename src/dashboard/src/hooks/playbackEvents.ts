import { turnBucket, watchedBucket } from '../../../analytics/first-screen-events.js';
import type { WatchTurn } from '../tab-routing';

/** How a run's playback started: by itself from the home page, the Library or a link; by the play key; or again from the verdict. */
export type PlaybackSource = 'library' | 'link' | 'home' | 'key' | 'again';

type Mode = 'follow' | 'hold' | 'replay';

/** What the playback analytics have recorded of one run, kept across renders. */
export interface Watched {
  /** The run, by the pair playhead's identity; null while no pair run is on the page. */
  identity: string | null;
  /** When the run first came on screen on Watch, from the page's clock; null before it did. */
  since: number | null;
  /** The turns already reported by `turn_reached`. */
  turns: Set<number>;
  /** Whether `verdict_seen` was sent. */
  verdict: boolean;
  /** The playhead's mode and turn at the render before. */
  mode: Mode;
  selected: WatchTurn | null;
}

/** One render's view of the run's playback. */
export interface PlaybackView {
  identity: string | null;
  /** Watch shows the run now (its tab is open). */
  shown: boolean;
  /** A restore that will play the run from turn 1 is about to start: what the playhead holds now never reaches the screen. */
  held: boolean;
  mode: Mode;
  selected: WatchTurn | null;
  speed: number;
  /** The run has a verdict to show. */
  verdict: boolean;
  /** Playback started by itself from the address's ask to play, and no key has moved it since. */
  startedByAddress: boolean;
  /** How the next playback starts, when the page knows it (the Library's Watch key on a run kept in this browser). */
  source: 'library' | null;
  /** The page's clock now. */
  now: number;
}

/** One named event of src/analytics/first-screen-events.ts to send. */
export interface PlaybackEvent {
  name: 'replay_played' | 'turn_reached' | 'verdict_seen';
  fields: Record<string, string>;
}

/** Nothing recorded yet: no run. */
export function noneWatched(): Watched {
  return { identity: null, since: null, turns: new Set(), verdict: false, mode: 'follow', selected: null };
}

/**
 * The playback events one render sends, and what is recorded after it.
 *
 * A run's milestones are its own: they start again for another run, never
 * because Watch was hidden a while, so a turn or a verdict is reported once a
 * run. `replay_played` is sent when playback starts on Watch, `turn_reached`
 * for each turn Watch shows (with the seconds since the run first came on
 * screen, in ranges) and `verdict_seen` once when Watch shows the verdict.
 * While a restore to turn 1 is held, nothing is reported. `sourceTaken` says
 * the view's `source` named the playback that started and is spent.
 *
 * @param arrival Where an address that played by itself was opened from.
 */
export function stepPlayback(previous: Watched, view: PlaybackView, arrival: () => PlaybackSource): {
  next: Watched;
  events: PlaybackEvent[];
  sourceTaken: boolean;
} {
  const next: Watched = previous.identity === view.identity
    ? { ...previous, turns: new Set(previous.turns) }
    : { identity: view.identity, since: null, turns: new Set(), verdict: false, mode: view.mode, selected: view.selected };
  const events: PlaybackEvent[] = [];
  let sourceTaken = false;
  if (!view.identity || view.held) return { next, events, sourceTaken };
  if (view.shown && next.since === null) next.since = view.now;
  if (view.shown && view.mode === 'replay' && next.mode !== 'replay') {
    const source: PlaybackSource = view.source ?? (view.startedByAddress ? arrival() : next.selected === 'end' ? 'again' : 'key');
    sourceTaken = view.source !== null;
    events.push({ name: 'replay_played', fields: { source, speed: String(view.speed) } });
  }
  next.mode = view.mode;
  next.selected = view.selected;
  if (!view.shown) return { next, events, sourceTaken };
  if (typeof view.selected === 'number' && !next.turns.has(view.selected)) {
    next.turns.add(view.selected);
    const turn = turnBucket(view.selected);
    const seconds = watchedBucket((view.now - (next.since ?? view.now)) / 1000);
    if (turn && seconds) events.push({ name: 'turn_reached', fields: { turn, seconds } });
  }
  if (view.selected === 'end' && view.verdict && !next.verdict) {
    next.verdict = true;
    events.push({ name: 'verdict_seen', fields: {} });
  }
  return { next, events, sourceTaken };
}

/**
 * The pair playhead's identity for the run on Watch, which its playback and
 * these analytics are keyed on: a live run by its key, a saved replay by its
 * session, and a run loaded in this page (a run kept in this browser, a file)
 * by the count of runs loaded so far. A run loaded over a saved replay is a
 * run of its own although the address still names the replay, so two runs
 * restored one after the other each report their own turns and verdict.
 *
 * @param replayOnScreen The saved replay Watch shows, or null when none is
 *   shown or a run loaded in this page has taken its place.
 */
export function pairPlaybackIdentity(runKey: string | null, replayOnScreen: string | null, loadedRuns: number): string {
  return runKey ?? (replayOnScreen ? `replay:${replayOnScreen}` : `recording:${loadedRuns}`);
}

/**
 * What becomes of the Library's ask to play a restored run from turn 1.
 * `wait` until the restored run is in and the playhead holds a turn of it;
 * `play` then; `end` once another run has taken its place: a run loaded
 * after it, or a live run that names itself while the count of loaded runs
 * stays where the restore left it. A restored run that never plays as a pair
 * (three colonies or more) leaves the ask waiting until then, and it never
 * applies to the run that follows.
 *
 * @param asked The count of loaded runs the restore brings.
 * @param runIn The shown pair run is whole (its end is ready, or it stopped with every turn in).
 * @param holdsTurn The pair playhead holds a turn or the verdict.
 */
export function restoreAsk(asked: number, loadedRuns: number, runKey: string | null, runIn: boolean, holdsTurn: boolean): 'wait' | 'play' | 'end' {
  if (loadedRuns > asked || loadedRuns === asked && runKey !== null) return 'end';
  if (loadedRuns < asked || !runIn || !holdsTurn) return 'wait';
  return 'play';
}
