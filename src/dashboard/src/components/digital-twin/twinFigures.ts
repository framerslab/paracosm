/**
 * The figures of a digital twin's run: each measure of the world it ran in,
 * by the world's own name and in its own unit, with its value at the end of
 * every turn. They are read from the run's events, and from its record where
 * the page holds no event of a turn. DOM-free, so it runs under node:test.
 *
 * @module paracosm/dashboard/digital-twin/twinFigures
 */
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { GameState } from '../../hooks/useGameState.js';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario.js';
import { headerMetricValue } from '../layout/StatsBar.helpers.js';
import { keyWords } from './twinWords.js';

type Values = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const holdsFigures = (value: unknown): value is Values => isRecord(value) && Object.values(value).some(finite);

/**
 * The measures of the world a twin runs in when its request names none
 * (TWIN_DEFAULT_WORLD in twin-run.ts). No request can read that world by its
 * id, so its measures stand here as scenarios/t2d-glp1-protocol.json states
 * them, in the shape GET /scenario answers another world's in: the ones its
 * `ui.headerMetrics` names, then the rest.
 */
export const TWIN_DEFAULT_MEASURES: readonly ScenarioHeaderMetric[] = [
  { id: 'hba1c', format: 'number', label: 'HbA1c', unit: '%', max: 14, initial: 7.8 },
  { id: 'weight', format: 'number', label: 'Weight', unit: 'lb', max: 500, initial: 178 },
  { id: 'bmi', format: 'number', label: 'BMI', unit: 'kg/m²', max: 60, initial: 31 },
  { id: 'exerciseAdherence', format: 'percent', label: 'Exercise Adh.', unit: '%', max: 1, initial: 0.05 },
  { id: 'qualityOfLife', format: 'percent', label: 'QoL', unit: '%', max: 1, initial: 0.55 },
  { id: 'mortalityRisk', format: 'percent', label: '10-yr Mortality', unit: '%', max: 1, initial: 0.18 },
  { id: 'population', format: 'number', label: 'Care Team Size', unit: 'people', initial: 1 },
  { id: 'fastingGlucose', format: 'number', label: 'Fasting Glucose', unit: 'mg/dL', max: 500, initial: 156 },
  { id: 'sleepHours', format: 'number', label: 'Sleep', unit: 'hrs/night', max: 14, initial: 6.2 },
  { id: 'cardioFitness', format: 'percent', label: 'Cardio Fitness', unit: '%', max: 1, initial: 0.45 },
  { id: 'sideEffectBurden', format: 'percent', label: 'Side Effects', unit: '%', max: 1, initial: 0.05 },
  { id: 'appointmentsPerMonth', format: 'number', label: 'Visits/Month', unit: 'visits', initial: 2 },
  { id: 'labDrawsPerMonth', format: 'number', label: 'Lab Draws/Month', unit: 'draws', initial: 1 },
];

/** What the kernel keeps for a colony in every run: no measure of a world that does not declare it. */
const COLONY_DEFAULTS: ReadonlySet<string> = new Set([
  'powerKw', 'foodMonthsReserve', 'waterLitersPerDay', 'pressurizedVolumeM3',
  'lifeSupportCapacity', 'infrastructureModules', 'scienceOutput',
]);

/** A world's measure as the view reads it: one written in percent and held as a share of 1 reads as a percentage, whatever its format says. */
function asShown(metric: ScenarioHeaderMetric): ScenarioHeaderMetric {
  const ceiling = metric.max ?? metric.initial;
  return metric.format !== 'percent' && metric.unit === '%' && ceiling !== undefined && ceiling <= 1
    ? { ...metric, format: 'percent' }
    : metric;
}

/**
 * The measures a run shows, in order: the ones its world declares, of those
 * the run recorded. Where the world is unknown, its record's own list of
 * declared keys stands in (`scenarioExtensions.declaredMetricKeys`): every
 * recorded key but a colony default the list lacks, by its key in words. A
 * run that names no world at all (`named` false) reads the server's own twin
 * world's measures where it recorded any: that is the world of a request that
 * names none.
 */
export function shownMeasures(
  recorded: readonly string[],
  world: readonly ScenarioHeaderMetric[] | null,
  declared: ReadonlySet<string> = new Set(),
  named = false,
): ScenarioHeaderMetric[] {
  const kept = new Set(recorded);
  const known = (world ?? []).filter((metric) => kept.has(metric.id)).map(asShown);
  if (known.length > 0) return known;
  const own = named ? [] : TWIN_DEFAULT_MEASURES.filter((metric) => metric.id !== 'population' && kept.has(metric.id));
  if (own.length > 0) return own.map((metric) => ({ ...metric }));
  return recorded
    .filter((id) => !COLONY_DEFAULTS.has(id) || declared.has(id))
    .map((id) => ({ id, format: id === 'morale' ? 'percent' : 'number', label: keyWords(id) }));
}

/** A turn the engine skipped, once its model provider had ended the run: its `turn_done` is marked aborted, and nothing of it was played. */
export const wasSkipped = (event: { type: string; data: Readonly<Record<string, unknown>> }): boolean =>
  event.type === 'turn_done' && event.data.aborted === true;

/** One measure of a run: its value at the end of each turn that recorded it. */
export interface TwinFigure {
  metric: ScenarioHeaderMetric;
  label: string;
  /** The value the run opened on, before its first turn; absent where none was recorded. */
  start?: number;
  points: ReadonlyArray<{ turn: number; value: number }>;
}

/** The values a run opened on, and those at the end of each turn. */
function readings(state: GameState, artifact: RunArtifact | null): { start?: Values; turns: Map<number, Values> } {
  const turns = new Map<number, Values>();
  let start: Values | undefined;
  const leader = state.actorIds[0];
  for (const event of leader === undefined ? [] : state.actors[leader]?.events ?? []) {
    const values = event.data.metrics;
    if (event.turn === undefined || event.turn < 1 || !holdsFigures(values) || wasSkipped(event)) continue;
    if (event.type === 'turn_done') turns.set(event.turn, values);
    else if (event.type === 'turn_start' && event.turn === 1) start ??= values;
  }
  // A file's JSON can hold anything where the record names its turns.
  const trajectory = artifact?.trajectory as {
    timepoints?: unknown; points?: unknown; sampleTimepoint?: unknown; timepointCount?: unknown;
  } | undefined;
  const valuesOf = (point: unknown): unknown => {
    if (!isRecord(point)) return undefined;
    return isRecord(point.worldSnapshot) ? point.worldSnapshot.metrics : point.metrics;
  };
  for (const list of [trajectory?.timepoints, trajectory?.points]) {
    for (const [index, point] of (Array.isArray(list) ? list : []).entries()) {
      const values = valuesOf(point);
      if (!turns.has(index + 1) && holdsFigures(values)) turns.set(index + 1, values);
    }
  }
  // A shortened record: its first turn, and the values the run ended on, which are one turn's where it had one alone. A
  // run cut before its first turn ended on the values it was to open on, and played none.
  const last = (artifact?.finalState as { metrics?: unknown } | undefined)?.metrics;
  const cut = artifact as { aborted?: unknown; providerError?: unknown } | null;
  if (turns.size === 0 && holdsFigures(last) && cut?.aborted !== true && !cut?.providerError) {
    const first = valuesOf(trajectory?.sampleTimepoint);
    const count = trajectory?.timepointCount;
    if (holdsFigures(first) && count !== 1) turns.set(1, first);
    turns.set(Math.max(turns.size + 1, finite(count) ? count : 1), last);
  }
  return { start, turns };
}

/** The turns whose figures a run's events or its record hold, in order. */
export function figureTurns(state: GameState, artifact: RunArtifact | null): number[] {
  return [...readings(state, artifact).turns.keys()].sort((a, b) => a - b);
}

/**
 * The figures of a twin's run, one a measure that recorded a value. The count
 * of a world of one person is no figure of its subject, and is left out.
 */
export function twinFigures(
  state: GameState, artifact: RunArtifact | null, world: readonly ScenarioHeaderMetric[] | null, named = false,
): TwinFigure[] {
  const { start, turns } = readings(state, artifact);
  const order = [...turns.keys()].sort((a, b) => a - b);
  const recorded = new Set<string>();
  for (const values of [start ?? {}, ...order.map((turn) => turns.get(turn) ?? {})]) {
    for (const [id, value] of Object.entries(values)) if (finite(value)) recorded.add(id);
  }
  const listed = (artifact?.scenarioExtensions as { declaredMetricKeys?: unknown } | null | undefined)?.declaredMetricKeys;
  const declared = new Set<string>(Array.isArray(listed) ? listed.filter((key: unknown): key is string => typeof key === 'string') : []);
  return shownMeasures([...recorded], world, declared, named).flatMap((metric) => {
    const points = order.flatMap((turn) => {
      const value = turns.get(turn)?.[metric.id];
      return finite(value) ? [{ turn, value }] : [];
    });
    const opened = start?.[metric.id];
    if (points.length === 0 && !finite(opened)) return [];
    if (metric.id === 'population' && [...points.map((point) => point.value), finite(opened) ? opened : 0].every((people) => people <= 1)) return [];
    return [{ metric, label: metric.label?.trim() || keyWords(metric.id), ...(finite(opened) ? { start: opened } : {}), points }];
  });
}

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const SMALL = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const TENTHS = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

/** A number as the view writes it: "7.6", "0.042", "1,234.5", "850k", "6M". */
export function numberText(value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  const size = Math.abs(value);
  if (size >= 1_000_000) return `${NUMBER.format(value / 1_000_000)}M`;
  if (size >= 10_000) return `${TENTHS.format(value / 1_000)}k`;
  return size < 1 ? SMALL.format(value) : NUMBER.format(value);
}

/** A measure's value in its world's unit: "7.6%", "178 lb", "45%", "6M USD". */
export function measureText(metric: ScenarioHeaderMetric, value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  if (metric.format === 'percent') return `${TENTHS.format(headerMetricValue(value, metric))}%`;
  const unit = metric.unit?.trim();
  const figure = numberText(value);
  if (!unit) return figure;
  return unit === '%' ? `${figure}%` : `${figure}\u00a0${unit}`;
}

/**
 * How far a measure moved between two of its values: "up 8 points", "down
 * 0.2", or "no change". A percentage moves in points. Up is not better: a
 * patient's HbA1c is meant to fall.
 */
export function measureChange(metric: ScenarioHeaderMetric, from: number, to: number): string {
  if (measureText(metric, from) === measureText(metric, to)) return 'no change';
  const percent = metric.format === 'percent' || metric.unit?.trim() === '%';
  const moved = Math.abs(headerMetricValue(to, metric) - headerMetricValue(from, metric));
  const amount = metric.format === 'percent' ? TENTHS.format(moved) : numberText(moved);
  const points = percent ? `\u00a0${amount === '1' ? 'point' : 'points'}` : '';
  return `${to < from ? 'down' : 'up'} ${amount}${points}`;
}

/** One figure that moved in a turn: its value at the turn before, and at this one. */
export interface FigureMove {
  figure: TwinFigure;
  from: number;
  to: number;
}

/**
 * The figures a turn moved, each from its value at the turn before: the last
 * earlier turn that recorded it, or, for the first, the value the run opened
 * on. A figure that reads the same before and after has not moved.
 */
export function movedIn(figures: readonly TwinFigure[], turn: number): FigureMove[] {
  return figures.flatMap((figure) => {
    const to = figure.points.find((point) => point.turn === turn)?.value;
    const from = figure.points.findLast((point) => point.turn < turn)?.value ?? figure.start;
    if (to === undefined || from === undefined || measureText(figure.metric, from) === measureText(figure.metric, to)) return [];
    return [{ figure, from, to }];
  });
}

/** A figure's points up to a turn; every point with none given. */
export function pointsTo(figure: TwinFigure, turn: number | undefined): TwinFigure['points'] {
  return turn === undefined ? figure.points : figure.points.filter((point) => point.turn <= turn);
}

/** The figures with a point to draw, each with its points up to a turn; every turn with none given. */
export function drawnFigures(figures: readonly TwinFigure[], upTo: number | undefined): Array<{ figure: TwinFigure; points: TwinFigure['points'] }> {
  return figures.flatMap((figure) => {
    const points = pointsTo(figure, upTo);
    return points.length > 0 ? [{ figure, points }] : [];
  });
}

/** A figure's line in words, for its name: "HbA1c: 7.7% at turn 1, 7.6% at turn 2". */
export function lineWords(figure: TwinFigure, points: TwinFigure['points']): string {
  return `${figure.label}: ${points.map((point) => `${measureText(figure.metric, point.value)} at turn ${point.turn}`).join(', ')}`;
}
