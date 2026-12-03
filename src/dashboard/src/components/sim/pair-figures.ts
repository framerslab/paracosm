import type { GameState } from '../../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import type { RunFacts } from '../../hooks/useSSE';
import { formatHeaderMetric, headerMetricValue } from '../layout/StatsBar.helpers';
import { statLeader } from './verdict-stats';

type Values = Record<string, unknown>;

export interface FigurePoint {
  turn: number;
  value?: number;
}

export interface FigureSide {
  value?: number;
  change?: number;
  turn?: number;
  history: FigurePoint[];
  loading: boolean;
}

export interface PairFigureRow {
  metric: ScenarioHeaderMetric;
  label: string;
  sides: readonly [FigureSide, FigureSide];
  higher: 0 | 1 | null;
}

export function figureLabel(metric: ScenarioHeaderMetric): string {
  if (metric.label) return metric.label;
  const words = metric.id.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function finite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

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
  const metrics = headers ?? [...ids].map(id => ({ id, format: id === 'morale' ? 'percent' : 'number' }));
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

export function figureValue(side: FigureSide, metric: ScenarioHeaderMetric): string {
  if (side.value === undefined) return 'n/a';
  const text = formatHeaderMetric(side.value, metric);
  if (metric.format === 'percent' || !metric.unit) return text;
  return metric.unit === '%' ? `${text}%` : `${text}\u00a0${metric.unit}`;
}

export function figureLag(side: FigureSide, turn: number): string {
  if (side.value === undefined || side.turn === undefined || side.turn === turn) return '';
  return side.turn === 0 ? 'at the start' : `at turn ${side.turn}`;
}

export function figureSent(side: FigureSide): boolean {
  return side.turn === undefined || side.value !== undefined;
}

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
