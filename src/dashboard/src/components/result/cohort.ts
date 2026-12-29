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
import { levelWords, listed, plainNumber, type ResultNouns } from './result-words';

/** One figure of every leader, in the units it is shown in. */
export interface CohortFigure {
  metric: ScenarioHeaderMetric;
  label: string;
  better: 'higher' | 'lower';
  /** By a leader's place in the run, then by the cohort's turns; undefined where a turn recorded none. */
  values: ReadonlyArray<readonly (number | undefined)[]>;
  /** The least and the most any leader came to at any turn: the ends of the figure's line. */
  least: number;
  most: number;
}

export interface Cohort {
  /** Every leader's name, in the run's order. */
  names: readonly string[];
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

/** Reads every leader's figures. `headers` are the scenario's; without them, every figure a leader recorded. */
export function readCohort(state: GameState, headers: readonly ScenarioHeaderMetric[] | undefined): Cohort {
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
  const figures = (headers ?? ids.map(undeclaredMetric)).flatMap((metric): CohortFigure[] => {
    const values = frames.map(one => turns.map(turn => {
      const raw = one.get(turn)?.[metric.id];
      return typeof raw === 'number' && Number.isFinite(raw) ? headerMetricValue(raw, metric) : undefined;
    }));
    let [least, most] = [Infinity, -Infinity];
    for (const line of values) {
      for (const value of line) {
        if (value === undefined) continue;
        least = Math.min(least, value);
        most = Math.max(most, value);
      }
    }
    return least > most ? [] : [{ metric, label: figureLabel(metric), better: metric.better === 'lower' ? 'lower' : 'higher', values, least, most }];
  });
  return { names: state.actorIds.map(id => state.actors[id]?.leader?.name?.trim() || id), turns, figures };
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
  const level = plainNumber(first) === plainNumber(last);
  const quarter = placed[Math.ceil(placed.length / 4) - 1].value;
  const better = (value: number, than: number) => (figure.better === 'lower' ? value < than : value > than);
  return {
    values, middle, low: Math.min(first, last), high: Math.max(first, last),
    best: level ? [] : placed.filter(one => plainNumber(one.value) === plainNumber(first)).map(one => one.place),
    leading: new Set(placed.filter(one => !better(quarter, one.value) && better(one.value, middle)).map(one => one.place)),
  };
}

/** The most columns a figure's line is drawn in. */
const COLUMNS = 24;

/**
 * The leaders along a figure's line, in columns of near values from its least
 * to its most: a figure counted in whole numbers has a column for each where
 * they fit. The columns stand at the same places at every turn.
 */
export function columnsOf(figure: CohortFigure, standing: Standing): { columns: number[][]; centre: (value: number) => number } {
  const { least, most } = figure;
  const whole = figure.values.every(line => line.every(value => value === undefined || Number.isInteger(value)));
  const count = least === most ? 1 : whole && most - least < COLUMNS ? most - least + 1 : COLUMNS;
  const columnOf = (value: number) => (count === 1 ? 0 : whole && most - least < COLUMNS ? value - least : Math.min(count - 1, Math.floor((value - least) / (most - least) * count)));
  const columns = Array.from({ length: count }, (): number[] => []);
  standing.values.forEach((value, place) => { if (value !== undefined) columns[columnOf(value)].push(place); });
  return { columns, centre: value => (columnOf(value) + 0.5) / count * 100 };
}

/** The leaders in the best quarter of the most figures, and of how many of how many; null where nobody is in more than one. */
export function standouts(cohort: Cohort): { places: readonly number[]; count: number; of: number } | null {
  const told = cohort.figures.map(figure => standingAt(figure)).filter((one): one is Standing => one !== null && one.best.length > 0);
  const counts = cohort.names.map((_, place) => told.filter(one => one.leading.has(place)).length);
  const count = Math.max(0, ...counts);
  return count < 2 ? null : { places: counts.flatMap((one, place) => (one === count ? [place] : [])), count, of: told.length };
}

/** How a run of many leaders came out: what a typical one ended with, and who stands out. */
export function cohortReason(cohort: Cohort, nouns: ResultNouns): string[] {
  const people = cohort.figures.find(figure => figure.metric.id === 'population');
  const shown = [people, ...cohort.figures.filter(figure => figure !== people)].filter((figure): figure is CohortFigure => figure !== undefined).slice(0, 2);
  const typical = shown.flatMap(figure => {
    const standing = standingAt(figure);
    return standing ? [levelWords(standing.middle, figure, nouns)] : [];
  });
  const said: string[] = [];
  if (typical.length > 0) said.push(`A typical ${nouns.settlement} ended with ${listed(typical)}.`);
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

/** The heading of a run of many leaders: who the judge put first, or that nobody judged it. */
export function cohortTitle({ verdict, leaders, turn, maxTurns, playing }: {
  verdict: Record<string, unknown> | null | undefined;
  leaders: number;
  turn: number;
  maxTurns: number;
  playing: boolean;
}): string {
  if (playing) return `${leaders} leaders, turn ${turn} of ${maxTurns}`;
  const ranking = verdict?.skipped ? [] : readRanking(verdict);
  if (ranking.length > 0) return `${ranking[0].name} ranks first of ${ranking.length}`;
  return leaders > 50 ? `${leaders} leaders, compared by their figures` : 'No verdict came back for this run';
}
