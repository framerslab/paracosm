/**
 * How much of a turn has played: the one clock Watch's tiles and trace keep,
 * so a tile's generation and a line's arrival stop when the run is paused and
 * go on from there. On a phone it also paces the strip that shows the trace one
 * line at a time.
 *
 * @module paracosm/dashboard/sim/turnClock
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TURN_STEP_MS } from '../../hooks/useRunPlayhead';
import { arrivalAt, arrivedBy, STRIP_LINES, stripPicks, type TraceLine } from './trace';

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

/**
 * How far a change that takes `ms` of the turn's start has come, from 0 to 1,
 * easing out: a line that runs on to the turn's value, and stands from then
 * on. 1 at once on a turn that does not play, and under reduced motion.
 */
export function useTurnProgress(clock: TurnClock, ms: number, plays: boolean): number {
  const [, redraw] = useState(0);
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const share = !plays || still ? 1 : Math.min(1, clock.elapsed() / ms);
  useEffect(() => {
    if (!plays || still || !clock.running || share >= 1) return;
    const frame = requestAnimationFrame(() => redraw(n => n + 1));
    return () => cancelAnimationFrame(frame);
  });
  return 1 - (1 - share) ** 3;
}

/** How long a line stands on the strip before the next takes its place, in milliseconds at 1x: an even share of the turn's hold. */
export const STRIP_STAND_MS = TURN_STEP_MS / STRIP_LINES;
/** The least a line stands, at 1x: none comes on when less than this is left of the turn's hold. */
export const STRIP_LEAST_MS = 1_500;

interface Strip { key: string; shown: readonly string[]; since: number }

/**
 * The line a phone's strip shows of the turn that plays (`lines`, the whole
 * turn's, those still to arrive included), each long enough to read. The
 * first stands from the turn's start. A line a live run records later waits
 * until the one on the strip has stood its time. Undefined while the strip is
 * off, on a turn with no lines, and where less than its least time is left of
 * the turn when the strip opens. `whose` names the leaders whose lines these
 * are: another leader chosen in the turn starts with the strip's places free.
 */
export function useStripLine(lines: readonly TraceLine[], clock: TurnClock, on: boolean, whose = ''): TraceLine | undefined {
  const key = `${clock.key}|${whose}`;
  const [held, setHeld] = useState<Strip>({ key, shown: [], since: 0 });
  const [tick, redraw] = useState(0);
  const strip = held.key === key ? held : { key, shown: [], since: 0 };
  const next = on ? stripPicks(lines, strip.shown)[0] : undefined;
  const elapsed = clock.elapsed();
  const due = strip.shown.length === 0 ? 0 : strip.since + STRIP_STAND_MS;
  const fits = (at: number) => at + STRIP_LEAST_MS <= TURN_STEP_MS;
  if (next && elapsed >= due && fits(elapsed)) setHeld({ key, shown: [...strip.shown, next.id], since: elapsed });
  const waits = next !== undefined && elapsed < due && fits(due);
  useEffect(() => {
    if (!waits || !clock.running) return;
    const timer = window.setTimeout(() => redraw(n => n + 1), Math.max(0, (due - clock.elapsed()) / clock.speed) + 1);
    return () => window.clearTimeout(timer);
    // `tick` sets another timer when one fired before its time.
  }, [waits, due, clock, tick]);
  const standing = strip.shown.at(-1);
  return on ? lines.find(line => line.id === standing) : undefined;
}
