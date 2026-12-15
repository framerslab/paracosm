/**
 * How much of a turn has played: the one clock Watch's tiles and trace keep,
 * so a tile's generation and a line's arrival stop when the run is paused and
 * go on from there.
 *
 * @module paracosm/dashboard/sim/turnClock
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TURN_STEP_MS } from '../../hooks/useRunPlayhead';
import { arrivalAt, arrivedBy } from './trace';

export interface TurnClock {
  /** What the clock counts for: it starts again from 0 when this changes. */
  key: string;
  running: boolean;
  speed: number;
  /** Milliseconds played since the turn came on screen, counted at 1x: a pause adds none, and 2x counts double. */
  elapsed: () => number;
  /** The clock has run for this key: a turn opened held has not. */
  hasRun: () => boolean;
}

interface Held { key: string; banked: number; since: number | null; speed: number; ran: boolean }

/** A clock for `key` that runs while `running`, `speed` times as fast as the page's own. */
export function useTurnClock(key: string, running: boolean, speed: number): TurnClock {
  const held = useRef<Held | null>(null);
  if (held.current === null || held.current.key !== key) {
    held.current = { key, banked: 0, since: running ? performance.now() : null, speed, ran: running };
  }
  useLayoutEffect(() => {
    const clock = held.current!;
    const now = performance.now();
    if (clock.since !== null) clock.banked += (now - clock.since) * clock.speed;
    clock.since = running ? now : null;
    clock.speed = speed;
    if (running) clock.ran = true;
  }, [running, speed]);
  return useMemo(() => ({
    key, running, speed,
    elapsed: () => {
      const clock = held.current!;
      return clock.banked + (clock.since === null ? 0 : (performance.now() - clock.since) * clock.speed);
    },
    hasRun: () => held.current!.ran,
  }), [key, running, speed]);
}

/**
 * How many of a turn's `count` lines have come. While a saved run plays, they
 * come one after another through the turn's hold (`scheduled`); every one is
 * there at once on a turn opened held, on a live run, whose lines come as they
 * are recorded, and from a pause on, so a reader who stops a turn has all of it.
 */
export function useArrivals(count: number, clock: TurnClock, scheduled: boolean): number {
  const [whole, setWhole] = useState<string | null>(scheduled ? null : clock.key);
  const [, redraw] = useState(0);
  if (!scheduled && whole !== clock.key) setWhole(clock.key);
  const all = !scheduled || whole === clock.key;
  const arrived = all ? count : arrivedBy(clock.elapsed(), count, TURN_STEP_MS);
  useEffect(() => {
    if (all || arrived >= count || !clock.running) return;
    const wait = Math.max(0, (arrivalAt(arrived, count, TURN_STEP_MS) - clock.elapsed()) / clock.speed);
    const timer = window.setTimeout(() => redraw(n => n + 1), wait + 1);
    return () => window.clearTimeout(timer);
  }, [all, arrived, count, clock]);
  return arrived;
}
