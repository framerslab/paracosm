/**
 * The scenario figures Watch compares for a pair: each leader's reading at
 * the selected turn, its change, and its history for the chart.
 *
 * @module paracosm/dashboard/sim/pair-figures
 */
import type { GameState } from '../../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import type { RunFacts } from '../../hooks/useSSE';
import { formatHeaderMetric, headerMetricValue } from '../layout/StatsBar.helpers';
import { statLeader } from './verdict-stats';

type Values = Record<string, unknown>;

/** One turn of a leader's chart line; `value` is absent where that turn recorded none. */
export interface FigurePoint {
  turn: number;
  value?: number;
}

/** One leader's reading of one figure at the selected turn. */
export interface FigureSide {
  /** The recorded value, as the run sent it; absent where none was recorded. */
  value?: number;
  /** The change from the leader's last earlier reading, in the figure's display units. */
  change?: number;
  /**
   * The turn the reading is from: the selected turn, or the leader's latest
   * recorded turn before it while the selected turn has not come for that
   * leader. Absent while the leader has recorded nothing up to the selected turn.
   */
  turn?: number;
  /** The leader's value on every turn either leader has recorded, up to the selected turn. */
  history: FigurePoint[];
  /**
   * True at turn 0 of a live run that has no starting colony and no reading
   * from either leader yet: the figure is still on its way.
   */
  loading: boolean;
}

/** One figure's row: both leaders' readings and which one is higher. */
export interface PairFigureRow {
  metric: ScenarioHeaderMetric;
  label: string;
  sides: readonly [FigureSide, FigureSide];
  /**
   * The place whose value is higher; null on a tie, when either value is
   * missing, or when the two readings are from different turns.
   */
  higher: 0 | 1 | null;
}

/** A figure's label: the scenario's own, or its id split into words with a capital first letter. */
export function figureLabel(metric: ScenarioHeaderMetric): string {
  if (metric.label) return metric.label;
  const words = metric.id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** How a figure its scenario does not declare reads: morale is a fraction in every run, anything else a number. */
export function undeclaredMetric(id: string): ScenarioHeaderMetric {
  return { id, format: id === 'morale' ? 'percent' : 'number' };
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/**
 * Every figure's row at `turn` for the first two leaders. Turn 0 reads the
 * supplied starting colony for both leaders. A leader whose `turn` has not
 * come reads its latest earlier turn (see {@link FigureSide.turn}); a turn
 * that came without a figure reads none. Rows follow `headers`; without
 * them, every figure either leader recorded with a number.
 */
export function pairFigureRows(
  state: GameState, turn: number, headers: readonly ScenarioHeaderMetric[] | undefined,
  start?: RunFacts['startingColony'],
): PairFigureRow[] {
  const readings = (place: number) => {
    const turns = new Map<number, Values>();
    if (start) turns.set(0, { ...start.metrics, population: start.population, morale: start.morale });
    for (const event of state.actors[state.actorIds[place]]?.events ?? []) {
      if (event.type !== 'turn_done' || event.turn === undefined || event.turn > turn) continue;
      const values = event.data?.metrics;
      turns.set(event.turn, values && typeof values === 'object' ? values as Values : {});
    }
    return turns;
  };
  const left = readings(0);
  const right = readings(1);
  const turns = [...new Set([...left.keys(), ...right.keys(), turn])].sort((a, b) => a - b);
  const ids = new Set<string>();
  if (!headers) {
    for (const values of [...left.values(), ...right.values()]) {
      for (const [id, value] of Object.entries(values)) if (finite(value) !== undefined) ids.add(id);
    }
  }
  const metrics = headers ?? [...ids].map(undeclaredMetric);
  return metrics.map(metric => {
    const series = (frames: Map<number, Values>): FigureSide => {
      const valueAt = (n: number) => {
        const raw = finite(frames.get(n)?.[metric.id]);
        return raw === undefined ? undefined : headerMetricValue(raw, metric);
      };
      const recorded = [...frames.keys()];
      const from = frames.has(turn) ? turn : recorded.length > 0 ? Math.max(...recorded) : undefined;
      const value = from === undefined ? undefined : finite(frames.get(from)?.[metric.id]);
      const history = turns.map(n => ({ turn: n, value: valueAt(n) }));
      const previous = from === undefined ? undefined
        : history.filter(point => point.turn < from).findLast(point => point.value !== undefined)?.value;
      return {
        value,
        change: value === undefined || previous === undefined ? undefined : headerMetricValue(value, metric) - previous,
        turn: from,
        history,
        loading: turn === 0 && !start && !state.isComplete && left.size === 0 && right.size === 0,
      };
    };
    const a = series(left);
    const b = series(right);
    const higher = a.turn === b.turn ? statLeader(a.value, b.value) : null;
    return { metric, label: figureLabel(metric), sides: [a, b], higher: higher === 'a' ? 0 : higher === 'b' ? 1 : null };
  });
}

/** A figure's printed number with its unit, where it has one a percentage does not already say. */
function withUnit(text: string, metric: ScenarioHeaderMetric): string {
  if (metric.format === 'percent' || !metric.unit) return text;
  return metric.unit === '%' ? `${text}%` : `${text}\u00a0${metric.unit}`;
}

/** The value as Watch prints it with its unit, or "n/a" where none was recorded. */
export function figureValue(side: FigureSide, metric: ScenarioHeaderMetric): string {
  return side.value === undefined ? 'n/a' : withUnit(formatHeaderMetric(side.value, metric), metric);
}

/**
 * A value as a saved report prints it with its unit: a percentage as Watch
 * prints it, any other number to two decimals (three below 1), since the
 * report is the record and Watch's one decimal would drop part of it.
 */
export function recordedValue(value: unknown, metric: ScenarioHeaderMetric): string {
  const number = finite(value);
  if (number === undefined) return typeof value === 'string' || typeof value === 'boolean' ? String(value) : 'n/a';
  if (metric.format === 'percent') return formatHeaderMetric(number, metric);
  return withUnit(number.toLocaleString(undefined, { maximumFractionDigits: Math.abs(number) < 1 ? 3 : 2 }), metric);
}

/**
 * "at turn N" (or "at the start") when the reading is from an earlier turn
 * than `turn` because the leader's `turn` has not come; empty otherwise.
 */
export function figureLag(side: FigureSide, turn: number): string {
  if (side.value === undefined || side.turn === undefined || side.turn === turn) return '';
  return side.turn === 0 ? 'at the start' : `at turn ${side.turn}`;
}

/**
 * False when the reading's turn came without this figure, so Watch says the
 * run did not send it; true when a value was recorded or no turn has come.
 */
export function figureSent(side: FigureSide): boolean {
  return side.turn === undefined || side.value !== undefined;
}

/**
 * The line under a value: its lag (see {@link figureLag}), "at the start"
 * at turn 0, "no change", or "up"/"down" with the amount (in points for a
 * percentage); empty when there is no value or no earlier reading.
 */
export function figureChange(side: FigureSide, metric: ScenarioHeaderMetric, turn: number): string {
  if (side.value === undefined) return '';
  const lag = figureLag(side, turn);
  if (lag) return lag;
  if (turn === 0) return 'at the start';
  if (side.change === undefined) return '';
  const amount = Number(Math.abs(side.change).toFixed(2));
  if (amount === 0) return 'no change';
  const points = metric.format === 'percent' || metric.unit === '%' ? `\u00a0${amount === 1 ? 'point' : 'points'}` : '';
  return `${side.change < 0 ? 'down' : 'up'} ${amount}${points}`;
}
