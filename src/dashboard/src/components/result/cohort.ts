/**
 * A run of three leaders or more, read as a whole: how every leader stands on
 * each of the run's figures turn by turn, what a typical one came to, and who
 * stands out. All of it is read from the run's own events, and the sentences
 * are made by rule: no model is asked.
 *
 * @module paracosm/dashboard/result/cohort
 */
import type { GameState } from '../../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import { headerMetricValue } from '../layout/StatsBar.helpers';
import { figureLabel, undeclaredMetric } from '../sim/pair-figures';
import { levelWords, listed, valueWords, type ResultNouns } from './resultWords';
import { withScale } from './runResult';

/** One figure of every leader, in the units it is shown in. */
export interface CohortFigure {
  metric: ScenarioHeaderMetric;
  label: string;
  better: 'higher' | 'lower';
  /** By a leader's place in the run, then by the cohort's turns; undefined where a turn recorded none. */
  values: ReadonlyArray<readonly (number | undefined)[]>;
}

export interface Cohort {
  /** Every leader's name, in the run's order. */
  names: readonly string[];
  /** Whether a model wrote each of them. */
  authored: readonly boolean[];
  turns: readonly number[];
  figures: readonly CohortFigure[];
}

/** How the leaders stand on a figure at a turn. */
export interface Standing {
  /** Each leader's value there, or at their last turn before it; undefined for a leader with none. */
  values: readonly (number | undefined)[];
  low: number;
  high: number;
  /** Half of the leaders are at or over it, half at or under. */
  middle: number;
  /** The places of those who stand best; none where every leader is level. */
  best: readonly number[];
  /** The places of the best quarter. */
  leading: ReadonlySet<number>;
}

/**
 * Reads every leader's figures. `headers` are the scenario's; without them,
 * every figure a leader recorded. `measures` say which way is better, and the
 * scale, for a header a run saved without them.
 */
export function readCohort(state: GameState, headers: readonly ScenarioHeaderMetric[] | undefined, measures: readonly ScenarioHeaderMetric[] = []): Cohort {
  const frames = state.actorIds.map(id => {
    const turns = new Map<number, Record<string, unknown>>();
    for (const event of state.actors[id]?.events ?? []) {
      const metrics = event.data?.metrics;
      if (event.type === 'turn_done' && typeof event.turn === 'number' && metrics && typeof metrics === 'object') turns.set(event.turn, metrics as Record<string, unknown>);
    }
    return turns;
  });
  const turns = [...new Set(frames.flatMap(one => [...one.keys()]))].sort((a, b) => a - b);
  const ids = headers ? [] : [...new Set(frames.flatMap(one => [...one.values()].flatMap(metrics => Object.keys(metrics).filter(id => typeof metrics[id] === 'number'))))];
  const figures = (withScale(headers, measures) ?? ids.map(undeclaredMetric)).flatMap((metric): CohortFigure[] => {
    const values = frames.map(one => turns.map(turn => {
      const raw = one.get(turn)?.[metric.id];
      return typeof raw === 'number' && Number.isFinite(raw) ? headerMetricValue(raw, metric) : undefined;
    }));
    if (!values.some(line => line.some(value => value !== undefined))) return [];
    const better = metric.better ?? measures.find(one => one.id === metric.id)?.better;
    return [{ metric, label: figureLabel(metric), better: better === 'lower' ? 'lower' : 'higher', values }];
  });
  return {
    names: state.actorIds.map(id => state.actors[id]?.leader?.name?.trim() || id),
    authored: state.actorIds.map(id => state.actors[id]?.leader?.aiAuthorship?.fields?.includes('name') === true),
    turns, figures,
  };
}

/** How the leaders stand at the cohort's turn `at` (its place among the turns), the last when left out; null where nobody recorded the figure by then. */
export function standingAt(figure: CohortFigure, at = Number.POSITIVE_INFINITY): Standing | null {
  const values = figure.values.map(line => line.findLast((value, i) => value !== undefined && i <= at));
  const placed = values.flatMap((value, place) => (value === undefined ? [] : [{ value, place }]))
    .sort((a, b) => (figure.better === 'lower' ? a.value - b.value : b.value - a.value));
  if (placed.length === 0) return null;
  const half = (placed.length - 1) / 2;
  const middle = (placed[Math.floor(half)].value + placed[Math.ceil(half)].value) / 2;
  const [first, last] = [placed[0].value, placed[placed.length - 1].value];
  // Level is what reads the same, its sign and all: 10 and −10 are as far apart as they look.
  const said = (value: number) => valueWords(value, figure.metric);
  const level = said(first) === said(last);
  const quarter = placed[Math.ceil(placed.length / 4) - 1].value;
  const better = (value: number, than: number) => (figure.better === 'lower' ? value < than : value > than);
  return {
    values, middle, low: Math.min(first, last), high: Math.max(first, last),
    best: level ? [] : placed.filter(one => said(one.value) === said(first)).map(one => one.place),
    leading: new Set(level ? [] : placed.filter(one => !better(quarter, one.value) && better(one.value, middle)).map(one => one.place)),
  };
}

/** The most columns a figure's line is drawn in. */
const COLUMNS = 24;

/**
 * The leaders along a line from the lowest to the highest of them, in columns
 * of near values: whole numbers have a column each where they fit. Everyone
 * level stands in one column, in the line's middle.
 */
export function columnsOf(standing: Standing): { columns: number[][]; centre: (value: number) => number } {
  const { low, high } = standing;
  const each = high - low < COLUMNS && standing.values.every(value => value === undefined || Number.isInteger(value));
  const count = low === high ? 1 : each ? high - low + 1 : COLUMNS;
  const columnOf = (value: number) => (count === 1 ? 0 : each ? Math.round(value - low) : Math.min(count - 1, Math.floor((value - low) / (high - low) * count)));
  const columns = Array.from({ length: count }, (): number[] => []);
  standing.values.forEach((value, place) => { if (value !== undefined) columns[columnOf(value)].push(place); });
  // Between two whole numbers the middle one can stand between their columns.
  return { columns, centre: value => ((count > 1 && each ? value - low : columnOf(value)) + 0.5) / count * 100 };
}

/** The leaders in the best quarter of the most figures, and of how many of how many; null where nobody is in more than one. */
export function standouts(cohort: Cohort): { places: readonly number[]; count: number; of: number } | null {
  const told = cohort.figures.map(figure => standingAt(figure)).filter((one): one is Standing => one !== null && one.best.length > 0);
  const counts = cohort.names.map((_, place) => told.filter(one => one.leading.has(place)).length);
  const count = Math.max(0, ...counts);
  const places = counts.flatMap((one, place) => (one === count ? [place] : []));
  // Nobody stands out where everybody does.
  return count < 2 || places.length === cohort.names.length ? null : { places, count, of: told.length };
}

/** How a run of many leaders came out, or stands while it plays: what a typical one ended with, and who stands out. */
export function cohortReason(cohort: Cohort, nouns: ResultNouns, playing = false): string[] {
  const people = cohort.figures.find(figure => figure.metric.id === 'population');
  const shown = [people, ...cohort.figures.filter(figure => figure !== people)].filter((figure): figure is CohortFigure => figure !== undefined).slice(0, 2);
  const typical = shown.flatMap(figure => {
    const standing = standingAt(figure);
    return standing ? [levelWords(standing.middle, figure, nouns)] : [];
  });
  const said: string[] = [];
  if (typical.length > 0) said.push(`${playing ? `So far a typical ${nouns.settlement} has` : `A typical ${nouns.settlement} ended with`} ${listed(typical)}.`);
  const out = standouts(cohort);
  if (out) {
    const one = out.places.length === 1;
    const who = out.places.length > 3 ? `${out.places.length} leaders` : listed(out.places.map(place => cohort.names[place]));
    said.push(`${who} ${one ? 'stands' : 'stand'} in the top quarter on ${out.count} of ${out.of} figures, more than ${one ? 'anyone else' : 'the rest'}.`);
  }
  return said;
}

/** One leader as the judge ranked them. */
export interface RankedLeader {
  rank: number;
  /** The leader's place in the run. */
  place: number;
  name: string;
  /** Survival, prosperity, morale and innovation, out of 10; undefined for one it did not give. */
  scores: readonly (number | undefined)[];
  why: string;
}

export const RANKED_ON = [['survival', 'Survival'], ['prosperity', 'Prosperity'], ['morale', 'Morale'], ['innovation', 'Innovation']] as const;

/** The judge's ranking, first to last. A saved verdict's entry without a rank or a name is left out. */
export function readRanking(verdict: Record<string, unknown> | null | undefined): RankedLeader[] {
  const entries: unknown[] = verdict?.mode === 'cohort' && Array.isArray(verdict.rankings) ? verdict.rankings : [];
  return entries.flatMap((raw): RankedLeader[] => {
    if (!raw || typeof raw !== 'object') return [];
    const { rank, actorName, actorIndex, rationale, scores } = raw as Record<string, unknown>;
    if (typeof rank !== 'number' || !Number.isFinite(rank) || typeof actorName !== 'string' || actorName.trim() === '') return [];
    const given = scores && typeof scores === 'object' ? scores as Record<string, unknown> : {};
    return [{
      rank, name: actorName.trim(), place: typeof actorIndex === 'number' && Number.isInteger(actorIndex) ? actorIndex : -1,
      scores: RANKED_ON.map(([id]) => (typeof given[id] === 'number' && Number.isFinite(given[id]) ? given[id] : undefined)),
      why: typeof rationale === 'string' ? rationale.trim() : '',
    }];
  }).sort((a, b) => a.rank - b.rank);
}

/** The heading of a run of many leaders: who the judge put first, that it stopped, or that nobody judged it. */
export function cohortTitle({ verdict, leaders, turn, maxTurns, playing, stopped = false, again = null }: {
  verdict: Record<string, unknown> | null | undefined;
  leaders: number;
  turn: number;
  maxTurns: number;
  playing: boolean;
  stopped?: boolean;
  /** Whose run went on from a turn of an earlier one: "Mira Sol’s colony". */
  again?: string | null;
}): string {
  if (playing) return `${leaders} leaders, turn ${Math.max(1, turn)} of ${maxTurns}`;
  const ranking = verdict?.skipped ? [] : readRanking(verdict);
  const firsts = ranking.filter(one => one.rank === 1).map(one => one.name);
  if (firsts.length > 1) return `${firsts.length > 3 ? `${firsts.length} leaders` : listed(firsts)} tie for first of ${ranking.length}`;
  if (firsts.length === 1) return ranking.length > 1 ? `${firsts[0]} ranks first of ${ranking.length}` : `${firsts[0]} is the one leader the judge ranked`;
  // An older file can have lost the first of the ranking, or all of it: the winner it names came first, and nobody else is said to have.
  const winner = verdict?.mode === 'cohort' && !verdict.skipped && typeof verdict.winner === 'string' ? verdict.winner.trim() : '';
  if (winner) return `${winner} ranks first`;
  if (ranking.length > 0) return `The judge ranked ${ranking.length} ${ranking.length === 1 ? 'leader' : 'leaders'}`;
  if (stopped) return `The run stopped at turn ${turn}`;
  if (again) return `${again}, run again`;
  return leaders > 50 ? `${leaders} leaders, compared by their figures` : 'No verdict came back for this run';
}
