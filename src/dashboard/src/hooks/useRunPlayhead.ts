import { useEffect, useLayoutEffect, useState } from 'react';
import { createWatchTurnHref, watchPlayFromHref, watchTurnFromHref, type WatchTurn } from '../tab-routing';

/** Playback multipliers for frames already in the buffer. */
export const RUN_SPEEDS = [0.5, 1, 2, 4] as const;

/** A supported playback multiplier. */
export type RunSpeed = typeof RUN_SPEEDS[number];
type Mode = 'follow' | 'hold' | 'replay';
type Reached = 'following' | 'latest' | 'key';

interface Cursor {
  identity: string | null;
  mode: Mode;
  position: WatchTurn | null;
  speed: RunSpeed;
  paused: boolean;
  endSeen: boolean;
  reached: Reached;
  /** The address asked to play from its turn (`watchPlay=1`): playback starts once the whole run is in. */
  autoplay: boolean;
  /** Playback started by itself from that ask, and no key has moved the playhead since. */
  fromAddress: boolean;
}

/** One run's shared playback state and actions. */
export interface RunPlayhead {
  mode: Mode;
  selected: WatchTurn | null;
  newest: number | null;
  turns: readonly number[];
  endReady: boolean;
  endSeen: boolean;
  reached: Reached;
  speed: RunSpeed;
  paused: boolean;
  hasBack: boolean;
  hasForward: boolean;
  select: (position: WatchTurn, pauseGrid?: boolean) => void;
  step: (direction: -1 | 1) => void;
  toggle: () => void;
  restart: () => void;
  /** Plays from a turn that has arrived. */
  playFrom: (turn: number) => void;
  latest: () => void;
  setSpeed: (speed: RunSpeed) => void;
  /**
   * Playback started by itself from an address that asked to play
   * (`watchPlay=1`), and no key has moved the playhead since: a press of a
   * playback key before the ask was answered is the visitor's own start.
   */
  startedByAddress: boolean;
  /** The address asked to play (`watchPlay=1`) and the whole run is not in yet: the turn is held until it is. */
  waitingToPlay: boolean;
}

/**
 * How long playback holds one turn at 1x, in milliseconds: long enough to read
 * the turn's crisis titles and its figures after its people have moved. Watch's
 * run bar and Visualization's controls step by it, on the pair's shared
 * playhead and on Visualization's own, so a speed is one pace on either tab.
 * Reduced motion keeps the same pace.
 */
export const TURN_STEP_MS = 6_000;

function fresh(identity: string | null, position: WatchTurn | null = null, autoplay = false): Cursor {
  return {
    identity, mode: position === null ? 'follow' : 'hold', position, speed: 1, paused: position !== null, endSeen: false, reached: 'following',
    autoplay: autoplay && typeof position === 'number', fromAddress: false,
  };
}

function restore(identity: string): WatchTurn | null {
  const entry = window.history.state?.watchPlayback;
  if (entry && (entry.identity !== identity || entry.mode === 'follow')) return null;
  return watchTurnFromHref(window.location.href);
}

/** Whether the address still asks to play from its turn: the ask leaves the address once playback starts. */
function restorePlay(): boolean {
  return watchPlayFromHref(window.location.href);
}

/**
 * Keeps a single playhead above the two views, scoped to the recorded run.
 *
 * @param endReady The run's end (its verdict) can be shown after its last turn.
 * @param runIn The whole run is in: its end is ready, or it stopped and every turn it played has arrived. An
 *   address that asks to play (`watchPlay=1`) starts playback then.
 * @param addressed The address keeps the turn, and an address that names one opens on it. A run of 3 or more
 *   leaders keeps its turn in the page alone.
 */
export function useRunPlayhead(identity: string | null, arrivedTurns: readonly number[], endReady: boolean, runIn = endReady, addressed = true): RunPlayhead {
  const [started, setStarted] = useState(identity !== null || !addressed);
  const opens = identity !== null && addressed;
  const [cursor, setCursor] = useState(() => fresh(identity, opens ? restore(identity) : null, opens ? restorePlay() : false));
  if (cursor.identity !== identity) {
    setCursor(fresh(identity, !started && identity ? restore(identity) : null, !started && identity ? restorePlay() : false));
    if (!started && identity) setStarted(true);
  }
  const current = cursor.identity === identity ? cursor : fresh(identity);
  const newest = arrivedTurns.at(-1) ?? null;
  const first = arrivedTurns[0] ?? null;
  const positions: WatchTurn[] = endReady ? [...arrivedTurns, 'end'] : [...arrivedTurns];
  const waitingForAddress = current.position !== null && !positions.includes(current.position)
    && !endReady && (current.position === 'end' || newest === null || current.position > newest);
  const selected = current.mode === 'follow'
    ? (endReady ? 'end' : newest)
    : current.position !== null && positions.includes(current.position)
      ? current.position
      : current.position === null ? first : newest;
  const endSeen = current.endSeen || selected === 'end';
  const index = selected === null ? -1 : positions.indexOf(selected);
  const next = positions[index + 1];
  const previous = positions[index - 1];

  useEffect(() => {
    if (!identity || !addressed || waitingForAddress) return;
    const url = createWatchTurnHref(window.location.href, selected);
    window.history.replaceState({
      ...window.history.state,
      watchPlayback: { identity, mode: current.mode },
    }, '', url);
  }, [identity, selected, current.mode, waitingForAddress, addressed]);

  // An address that asks to play (`watchPlay=1`) holds its turn until the whole run is in, then plays from it,
  // and the ask leaves the address: a reload from then on holds the turn it reached. A press of a playback key
  // before then answers the ask instead. It is answered before the run's first paint, so a run that opens playing
  // never shows its Play key first.
  useLayoutEffect(() => {
    if (!current.autoplay || !identity || !runIn || selected === null || selected === 'end') return;
    setCursor(latest => latest.identity === identity && latest.autoplay
      ? { ...latest, autoplay: false, fromAddress: true, mode: 'replay', position: selected, paused: false, reached: 'following' } : latest);
    const url = new URL(window.location.href);
    url.searchParams.delete('watchPlay');
    window.history.replaceState(window.history.state, '', url.toString());
  }, [current.autoplay, identity, runIn, selected]);

  useEffect(() => {
    if (selected !== 'end' || current.endSeen || !identity) return;
    setCursor(latest => latest.identity === identity ? { ...latest, endSeen: true } : latest);
  }, [identity, selected, current.endSeen]);

  // Playback steps one turn a hold. With no next turn it follows the run: at once while turns may still
  // arrive, and after the last turn's own hold once the whole run is in and has no verdict to come (a stopped
  // run), so that turn moves in and stands as long as the others before playback parks on it.
  useEffect(() => {
    if (current.mode !== 'replay' || !identity) return;
    const toFollow = (latest: Cursor): Cursor => latest.identity === identity && latest.mode === 'replay'
      ? { ...latest, mode: 'follow', position: null } : latest;
    if (next === undefined && !runIn) {
      setCursor(toFollow);
      return;
    }
    const timer = window.setTimeout(() => {
      setCursor(latest => next === undefined ? toFollow(latest)
        : latest.identity === identity && latest.mode === 'replay' ? { ...latest, position: next } : latest);
    }, TURN_STEP_MS / current.speed);
    return () => window.clearTimeout(timer);
  }, [current.mode, current.speed, identity, next, selected, runIn]);

  const move = (position: WatchTurn | null, mode: Mode, reached: Reached = 'key', pauseGrid = mode === 'hold') => {
    setCursor(latest => latest.identity === identity
      ? {
        ...latest, mode, position, reached, endSeen: endSeen || position === 'end',
        paused: pauseGrid || mode === 'hold' && latest.paused,
        // A playback key pressed before an address's ask to play is answered takes its place.
        autoplay: false,
        fromAddress: false,
      }
      : latest);
    if (current.autoplay) {
      const url = new URL(window.location.href);
      url.searchParams.delete('watchPlay');
      window.history.replaceState(window.history.state, '', url.toString());
    }
  };
  const select = (position: WatchTurn, pauseGrid = true) => {
    if (positions.includes(position)) move(position, 'hold', 'key', pauseGrid);
  };
  return {
    mode: current.mode,
    selected,
    newest,
    turns: arrivedTurns,
    endReady,
    endSeen,
    reached: current.reached,
    speed: current.speed,
    paused: current.paused,
    hasBack: previous !== undefined,
    hasForward: next !== undefined && selected !== null,
    select,
    step: direction => {
      const target = direction === -1 ? previous : next;
      if (target !== undefined && selected !== null) select(target);
    },
    toggle: () => {
      if (selected === 'end') {
        if (first !== null) move(first, 'replay');
      } else if (current.mode !== 'hold') {
        move(selected, 'hold');
      } else {
        move(selected, next === undefined ? 'follow' : 'replay', 'following');
      }
    },
    restart: () => { if (first !== null) move(first, 'replay', 'following'); },
    playFrom: turn => { if (positions.includes(turn)) move(turn, 'replay', 'following'); },
    latest: () => move(null, 'follow', 'latest'),
    setSpeed: speed => setCursor(latest => latest.identity === identity ? { ...latest, speed } : latest),
    startedByAddress: current.fromAddress,
    waitingToPlay: current.autoplay,
  };
}
