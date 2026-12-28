/**
 * Two runs of one twin side by side: the run with the change and the run of
 * the same subject with none. Their figures are matched by measure and unit
 * and their points by turn, and one scale holds both lines. Nothing is made
 * up: a turn a run recorded no value of has no point, and no line crosses it.
 * DOM-free, so it runs under node:test.
 *
 * @module paracosm/dashboard/digital-twin/twinPair
 */
import type { ScenarioHeaderMetric } from '../../hooks/useScenario.js';
import { measureChange, measureText, pointsTo, type TwinFigure } from './twinFigures.js';

/** Which of the two runs: the one with the change, or the one without it. */
export type Side = 'with' | 'without';

/** The two runs in the order every chart, line and row has them. */
export const SIDES: readonly Side[] = ['with', 'without'];

export const otherSide = (side: Side): Side => (side === 'with' ? 'without' : 'with');

/** What each run is called beside the other. */
export const SIDE_NAMES: Readonly<Record<Side, string>> = { with: 'With the change', without: 'Without it' };

/** What two runs of a model can and cannot say, once over the charts. */
export const TWO_RUNS = 'These are two runs of a model: either could come out differently if it ran again, so a gap between the lines is no proof of what the change does.';

type Points = TwinFigure['points'];

/** One measure of the two runs. A run that recorded none of it has null. */
export interface PairFigure {
  /** The measure and its unit, which tell it from the others. */
  key: string;
  metric: ScenarioHeaderMetric;
  label: string;
  runs: Readonly<Record<Side, TwinFigure | null>>;
}

const measureKey = ({ metric }: TwinFigure): string => [metric.id, metric.format, metric.unit?.trim() ?? ''].join(' ');

/** The figures of the two runs, matched by measure and unit: the ones of the run with the change in its order, then those the other run alone has. */
export function pairFigures(figures: Readonly<Record<Side, readonly TwinFigure[]>>): PairFigure[] {
  const without = new Map(figures.without.map((figure) => [measureKey(figure), figure]));
  const paired = figures.with.map((figure): PairFigure => {
    const key = measureKey(figure);
    const other = without.get(key) ?? null;
    without.delete(key);
    return { key, metric: figure.metric, label: figure.label, runs: { with: figure, without: other } };
  });
  return [...paired, ...Array.from(without, ([key, figure]): PairFigure => ({ key, metric: figure.metric, label: figure.label, runs: { with: null, without: figure } }))];
}

/** A measure with the points each run has drawn of it. */
export interface DrawnPair {
  figure: PairFigure;
  points: Readonly<Record<Side, Points>>;
}

/** The measures with a point to draw, each run up to its own turn; every turn with none given. */
export function drawnPairs(figures: readonly PairFigure[], upTo: Readonly<Record<Side, number | undefined>>): DrawnPair[] {
  return figures.flatMap((figure) => {
    const of = (side: Side): Points => {
      const run = figure.runs[side];
      return run ? pointsTo(run, upTo[side]) : [];
    };
    const points = { with: of('with'), without: of('without') };
    return points.with.length + points.without.length > 0 ? [{ figure, points }] : [];
  });
}

/** Where a turn and a value stand in the chart, in hundredths of its box: one scale for both lines. */
export interface PairScale {
  x: (turn: number) => number;
  y: (value: number) => number;
}

/**
 * The scale both lines of a measure share: the turns from 1 to `last`, the
 * longer run's, and the values from the least to the most either run has
 * recorded of it. It holds while the reader steps through the turns.
 */
export function pairScale(figure: PairFigure, last: number): PairScale {
  const all = SIDES.flatMap((side) => figure.runs[side]?.points ?? []);
  const end = Math.max(last, ...all.map((point) => point.turn));
  const values = all.map((point) => point.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return {
    x: (turn) => (end <= 1 ? 50 : 2 + (96 * (turn - 1)) / (end - 1)),
    y: (value) => (low === high ? 50 : 10 + (80 * (high - value)) / (high - low)),
  };
}

/** A run's points as the lines to draw: turns that follow each other are joined, and a turn with no value parts them. */
export function stretches(points: Points): Points[] {
  const lines: Array<Array<Points[number]>> = [];
  for (const point of points) {
    const line = lines.at(-1);
    if (line && line[line.length - 1].turn === point.turn - 1) line.push(point);
    else lines.push([point]);
  }
  return lines;
}

/** The least room between the names at the two ends, and between a name and the chart's edge, in hundredths of its height. */
const NAME_ROOM = 30;

/** Where the names stand beside the lines' ends: each at its own line's height, moved apart where the two would touch. */
export function endPlaces(ends: Readonly<Record<Side, number | null>>): Readonly<Record<Side, number>> {
  const half = NAME_ROOM / 2;
  const inside = (place: number): number => Math.min(100 - half, Math.max(half, place));
  const [a, b] = [inside(ends.with ?? 50), inside(ends.without ?? 50)];
  if (ends.with === null || ends.without === null || Math.abs(a - b) >= NAME_ROOM) return { with: a, without: b };
  const middle = Math.min(100 - NAME_ROOM, Math.max(NAME_ROOM, (a + b) / 2));
  // The higher line's name stays the higher one; where the two end alike, the run with the change stands first.
  return ends.with <= ends.without ? { with: middle - half, without: middle + half } : { with: middle + half, without: middle - half };
}

/** The run that recorded none of a measure the other has, once both are over; null while either can still record it. */
export function onlyIn(figure: PairFigure, over: Readonly<Record<Side, boolean>>): Side | null {
  if (!over.with || !over.without) return null;
  return figure.runs.without === null ? 'with' : figure.runs.with === null ? 'without' : null;
}

/** Said under a measure one run alone recorded. */
export const ONLY_IN: Readonly<Record<Side, string>> = {
  with: 'Only the run with the change has this figure.',
  without: 'Only the run with no change has this figure.',
};

/** One run's line in words, under the chart: "Without it: 7.9% at turn 1, 8.1% at turn 3, up 0.2 points". */
export function endsWords(metric: ScenarioHeaderMetric, side: Side, points: Points): string {
  const [first, last] = [points[0], points[points.length - 1]];
  const at = (point: Points[number]): string => `${measureText(metric, point.value)} at turn ${point.turn}`;
  return `${SIDE_NAMES[side]}: ${points.length > 1 ? `${at(first)}, ${at(last)}, ${measureChange(metric, first.value, last.value)}` : at(first)}`;
}

/** The whole chart in words, for its name: both runs' values at every turn drawn, and which run alone has the measure. */
export function pairWords({ figure, points }: DrawnPair, only: Side | null): string {
  const lines = SIDES.filter((side) => points[side].length > 0)
    .map((side) => `${SIDE_NAMES[side]}: ${points[side].map((point) => `${measureText(figure.metric, point.value)} at turn ${point.turn}`).join(', ')}`);
  return [figure.label, ...lines, ...(only ? [ONLY_IN[only].replace(/\.$/, '')] : [])].join('. ');
}
