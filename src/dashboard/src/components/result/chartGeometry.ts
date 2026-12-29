/**
 * The drawing of one figure over a run: a line for each leader and the space
 * between them, filled in the colour of whoever is ahead, so the moment the
 * lead changed is a place on the page. Plain geometry, so it runs under
 * node:test; GapChart.tsx draws it.
 *
 * @module paracosm/dashboard/result/chartGeometry
 */
import type { ResultFigure, Side } from './runResult';

export interface Point { x: number; y: number }

/** A stretch of the space between the lines with one leader ahead. */
export interface GapPart {
  side: Side;
  /** Its outline: along the first line, then back along the second. */
  outline: readonly Point[];
}

/** The largest value the chart is drawn to and its gridlines' values, 0 first. */
export interface Scale { low: number; high: number; lines: readonly number[] }

const STEPS = [1, 2, 2.5, 4, 5, 10];

/**
 * A scale from 0 with at most three gridlines over it, at round values. It is
 * read from the whole run, so it stands still while the run plays. A figure
 * that goes under 0 starts at its lowest gridline.
 */
export function scaleFor(values: ReadonlyArray<number | undefined>): Scale {
  const known = values.filter((value): value is number => value !== undefined && Number.isFinite(value));
  const top = Math.max(0, ...known);
  const bottom = Math.min(0, ...known);
  const span = top - bottom || 1;
  const size = 10 ** Math.floor(Math.log10(span / 3));
  const step = (STEPS.find(one => one * size * 3 >= span) ?? 10) * size;
  const low = bottom < 0 ? -Math.ceil(-bottom / step) * step : 0;
  // The highest value keeps clear of the chart's top edge by the line's own width at least.
  const high = Math.max(low + step, top * 1.04);
  const lines: number[] = [];
  for (let at = low; at <= high + step * 1e-9 && lines.length < 5; at += step) lines.push(Number(at.toPrecision(12)));
  return { low, high, lines };
}

/** A value of a leader's line, where it stands in the chart. */
export interface LinePoint extends Point { turn: number; value: number }

/** A leader's line in stretches, broken at every turn that recorded no value. */
export type Line = ReadonlyArray<readonly LinePoint[]>;

export interface GapGeometry {
  lines: readonly [Line, Line];
  gaps: readonly GapPart[];
  scale: Scale;
  /** Where a turn stands along the chart, turns between two whole ones included. */
  xOf: (turn: number) => number;
  yOf: (value: number) => number;
}

/** What a line is drawn from, in stretches: nothing is drawn over a place that holds nothing. */
export function stretchesOf<T>(items: ReadonlyArray<T | undefined>): T[][] {
  const stretches: T[][] = [];
  let open: T[] | null = null;
  for (const item of items) {
    if (item === undefined) open = null;
    else if (open) open.push(item);
    else stretches.push(open = [item]);
  }
  return stretches;
}

/**
 * Lays a figure out in a box `width` by `height`, its first turn at `inset.left`
 * and its last at `width - inset.right`. `upTo` draws the run as far as a turn,
 * a part of the way to the next included (2.5 is half way from turn 2 to 3).
 */
export function layGapChart(figure: ResultFigure, size: { width: number; height: number }, inset: { left: number; right: number; top: number; bottom: number }, upTo = Number.POSITIVE_INFINITY, scale = scaleFor(figure.values.flat())): GapGeometry {
  const { turns } = figure;
  const first = turns[0] ?? 0;
  const last = turns[turns.length - 1] ?? first;
  const across = size.width - inset.left - inset.right;
  const down = size.height - inset.top - inset.bottom;
  const xOf = (turn: number) => (first === last ? size.width - inset.right : inset.left + across * (turn - first) / (last - first));
  const yOf = (value: number) => inset.top + down * (scale.high - value) / (scale.high - scale.low);

  const lineOf = (side: Side): Line => stretchesOf(turns.map((turn, i) => {
    const value = figure.values[side][i];
    return value === undefined ? undefined : { turn, value };
  })).flatMap(stretch => {
    const shown = stretch.filter(point => point.turn <= upTo);
    const next = stretch[shown.length];
    const before = shown[shown.length - 1];
    if (before && next && upTo > before.turn) {
      const share = (upTo - before.turn) / (next.turn - before.turn);
      shown.push({ turn: upTo, value: before.value + (next.value - before.value) * share });
    }
    return shown.length === 0 ? [] : [shown.map(point => ({ ...point, x: xOf(point.turn), y: yOf(point.value) }))];
  });
  const lines: GapGeometry['lines'] = [lineOf(0), lineOf(1)];
  // Cut where a turn is missing on either line: only two stretches that share turns have a space between them.
  const gaps = lines[0].flatMap(one => lines[1].flatMap(other => gapsBetween(one, other, figure.better)));
  return { lines, gaps, scale, xOf, yOf };
}

/** The space between a stretch of each line, cut where the two cross. */
function gapsBetween(first: readonly LinePoint[], second: readonly LinePoint[], better: ResultFigure['better']): GapPart[] {
  const other = new Map(second.map(point => [point.turn, point]));
  const both = first.flatMap(point => {
    const match = other.get(point.turn);
    return match ? [{ turn: point.turn, a: point, b: match }] : [];
  });
  const parts: GapPart[] = [];
  let open: { side: Side; top: Point[]; under: Point[] } | null = null;
  const close = () => {
    if (open && open.top.length > 1) parts.push({ side: open.side, outline: [...open.top, ...open.under.slice().reverse()] });
    open = null;
  };
  const aheadOf = (one: (typeof both)[number]): Side | null => {
    if (one.a.value === one.b.value) return null;
    return (better === 'lower' ? one.a.value < one.b.value : one.a.value > one.b.value) ? 0 : 1;
  };
  const start = (side: Side, a: Point, b: Point) => { open = { side, top: [{ x: a.x, y: a.y }], under: [{ x: b.x, y: b.y }] }; };
  both.forEach((one, i) => {
    const side = aheadOf(one);
    const before = both[i - 1];
    if (!before) {
      if (side !== null) start(side, one.a, one.b);
      return;
    }
    const was = aheadOf(before);
    if (was !== null && side !== null && was !== side) {
      // The lines cross between these two turns: the part ahead ends there and the other's begins.
      const [d0, d1] = [before.a.y - before.b.y, one.a.y - one.b.y];
      const share = d0 / (d0 - d1);
      const cross = { x: before.a.x + (one.a.x - before.a.x) * share, y: before.a.y + (one.a.y - before.a.y) * share };
      open?.top.push(cross);
      open?.under.push(cross);
      close();
      start(side, cross, cross);
    } else if (!open && (side ?? was) !== null) {
      start((side ?? was)!, before.a, before.b);
    }
    open?.top.push({ x: one.a.x, y: one.a.y });
    open?.under.push({ x: one.b.x, y: one.b.y });
    if (side === null) close();
  });
  close();
  return parts;
}

/** Points as an SVG path. */
export function pathOf(points: readonly Point[], closed = false): string {
  if (points.length === 0) return '';
  const said = points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${Number(x.toFixed(2))} ${Number(y.toFixed(2))}`).join('');
  return closed ? `${said}Z` : said;
}

/**
 * Where the two end labels stand down the chart, each as near its line's end
 * as it can be with `apart` between their middles and both inside the box.
 */
export function endLabelPlaces(ends: readonly [number | undefined, number | undefined], apart: number, box: { top: number; bottom: number }): readonly [number, number] {
  const clamp = (y: number) => Math.min(box.bottom, Math.max(box.top, y));
  const [a, b] = [clamp(ends[0] ?? box.bottom), clamp(ends[1] ?? box.bottom)];
  if (ends[0] === undefined || ends[1] === undefined || Math.abs(a - b) >= apart) return [a, b];
  const middle = Math.min(box.bottom - apart / 2, Math.max(box.top + apart / 2, (a + b) / 2));
  const [upper, under] = [middle - apart / 2, middle + apart / 2];
  return a <= b ? [upper, under] : [under, upper];
}

/**
 * The turns that carry a number under the chart: all of them up to `most`,
 * else every second, fifth or tenth and so on with the first and the last. A
 * number that would stand too near the last gives way to it.
 */
export function tickTurns(turns: readonly number[], most = 10): readonly number[] {
  if (turns.length <= most) return turns;
  const [first, last] = [turns[0], turns[turns.length - 1]];
  const step = [2, 5, 10, 20, 25, 50, 100].find(one => (last - first) / one <= most - 2) ?? Math.ceil((last - first) / (most - 2));
  return turns.filter(turn => turn === first || turn === last
    || (turn % step === 0 && turn - first >= step / 2 && last - turn >= step / 2));
}
