/**
 * A run as its result tells it: every figure of the two leaders on screen
 * turn by turn, who led it and since when, and what each leader's plan did.
 *
 * All of it is read from the run's own events, so a saved run, a loaded file
 * and a run still playing read the same, and no model is asked anything. The
 * words made from it are resultWords.ts.
 *
 * @module paracosm/dashboard/result/runResult
 */
import type { GameState } from '../../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import type { RunFacts } from '../../hooks/useSSE';
import { headerMetricValue } from '../layout/StatsBar.helpers';
import { isAiWrittenPassage } from '../shared/authorship';
import { figureLabel, pairFigureRows } from '../sim/pair-figures';
import { pairTurnAt, type PairDecision } from '../sim/pair-turn';
import { scenarioStatRows } from '../sim/verdict-stats';

/** A leader's place on screen: the first, drawn in amber, or the second, in teal. */
export type Side = 0 | 1;
export const SIDES: readonly [Side, Side] = [0, 1];
export const otherSide = (side: Side): Side => (side === 0 ? 1 : 0);

/** Two values this close, as a share of the larger, are level: a gap nobody would call a lead. */
export const LEVEL_WITHIN = 0.03;

/** One figure of the run, in the units it is shown in: a percentage is 0 to 100. */
export interface ResultFigure {
  metric: ScenarioHeaderMetric;
  /** The scenario's own name for it: "Food", "Release Readiness". */
  label: string;
  /** Which way is better. Higher, unless the scenario says lower. */
  better: 'higher' | 'lower';
  /** The turns drawn, from 0 where the run recorded its starting colony. */
  turns: readonly number[];
  /** Each leader's value at each of `turns`; undefined where a turn recorded none. */
  values: readonly [readonly (number | undefined)[], readonly (number | undefined)[]];
  /** Who led at each of `turns`; null where a value is missing. */
  led: readonly (Side | 'level' | null)[];
  /** The gap at each of `turns`, as a share of the larger value, from 0 to 1. */
  gap: readonly number[];
  /** Who leads at the last turn both recorded. */
  ahead: Side | 'level' | null;
  /** The turn from which that leader led to the end; null while level. */
  since: number | null;
}

/** One thing a plan did to a figure, as the run recorded its outcome. */
export interface PlanEffect {
  id: string;
  label: string;
  metric: ScenarioHeaderMetric;
  /** The change, in the units the figure is shown in. */
  amount: number;
  /** The change went the figure's better way. */
  good: boolean;
  /** The change as a share of what the scenario starts the figure at: how much it says. */
  weight: number;
  /** One of the figures the result shows. */
  shown: boolean;
}

/** One crisis a leader met and what the leader did about it. */
export interface ResultPlan {
  eventIndex: number;
  /** The crisis's title up to its colon, "Perchlorate in the Water Loop", and whole. */
  crisis: string;
  crisisWhole: string;
  crisisText: string;
  crisisAuthored: boolean;
  crisisTextAuthored: boolean;
  decision: string;
  decisionAuthored: boolean;
  rationale: string;
  rationaleAuthored: boolean;
  /** What the choice put in place, each in the run's own words. */
  policies: ReadonlyArray<{ text: string; authored: boolean }>;
  /** The engine's class of the outcome, '' while it has not come. */
  outcome: string;
  /** The plan was a risk; null where the engine's class does not say. */
  risky: boolean | null;
  worked: boolean | null;
  /** What the outcome did, the largest change first. */
  effects: readonly PlanEffect[];
  /** The departments' reports on the crisis, as each came. */
  reports: PairDecision['reports'];
}

/** One leader's turn. */
export interface ResultSide {
  plans: readonly ResultPlan[];
  /** Everyone alive at the turn's end. */
  people: number | undefined;
  born: number;
  died: number;
}

export interface ResultTurn {
  turn: number;
  time: number | undefined;
  sides: readonly [ResultSide, ResultSide];
}

export interface RunResult {
  names: readonly [string, string];
  /** A run of one leader has no second side: its words and pictures leave it out. */
  alone: boolean;
  figures: readonly ResultFigure[];
  turns: readonly ResultTurn[];
  /** The people both colonies began with; null where the two differ or the run does not say. */
  startedWith: number | null;
  /** The last turn each leader finished, 0 for one that has finished none. */
  finished: readonly [number, number];
  /** Alive at that turn, and born and died up to it, by leader. */
  alive: readonly [number | undefined, number | undefined];
  born: readonly [number, number];
  died: readonly [number, number];
}

/** Which of two leaders came less far, and the turn they last finished together; null where both finished the same. */
export function lastTogether({ alone, finished }: Pick<RunResult, 'alone' | 'finished'>): { side: Side; turn: number } | null {
  if (alone || finished[0] === finished[1]) return null;
  const side: Side = finished[0] < finished[1] ? 0 : 1;
  return { side, turn: finished[side] };
}

/** The header's figures with their scale. A run saved before a figure carried its own reads it from the scenario's measure. */
export function withScale<T extends readonly ScenarioHeaderMetric[] | undefined>(headers: T, measures: readonly ScenarioHeaderMetric[]): T {
  return headers?.map(metric => {
    const measure = measures.find(one => one.id === metric.id);
    return measure ? { ...metric, max: metric.max ?? measure.max, initial: metric.initial ?? measure.initial } : metric;
  }) as unknown as T;
}

/** Which of two values leads, reading the figure's direction. */
export function leadOf(a: number | undefined, b: number | undefined, better: 'higher' | 'lower' = 'higher'): Side | 'level' | null {
  if (a === undefined || b === undefined) return null;
  const larger = Math.max(Math.abs(a), Math.abs(b));
  if (Math.abs(a - b) <= larger * LEVEL_WITHIN) return 'level';
  return (better === 'lower' ? a < b : a > b) ? 0 : 1;
}

/** The gap between two values as a share of the larger, from 0 to 1. */
export function gapOf(a: number | undefined, b: number | undefined): number {
  if (a === undefined || b === undefined) return 0;
  const larger = Math.max(Math.abs(a), Math.abs(b));
  return larger === 0 ? 0 : Math.min(1, Math.abs(a - b) / larger);
}

function readFigure(row: ReturnType<typeof pairFigureRows>[number], label: string, better: 'higher' | 'lower'): ResultFigure {
  const histories = row.sides.map(side => side.history);
  const turns = histories[0].map(point => point.turn);
  const values = histories.map(history => history.map(point => point.value)) as unknown as ResultFigure['values'];
  const led = turns.map((_, i) => leadOf(values[0][i], values[1][i], better));
  const gap = turns.map((_, i) => gapOf(values[0][i], values[1][i]));
  const last = led.findLastIndex(one => one !== null);
  const ahead = last < 0 ? null : led[last];
  let since: number | null = null;
  if (ahead === 0 || ahead === 1) {
    since = turns[last];
    for (let i = last - 1; i >= 0; i -= 1) {
      if (led[i] === null) continue;
      if (led[i] !== ahead) break;
      since = turns[i];
    }
  }
  return { metric: row.metric, label, better, turns, values, led, gap, ahead, since };
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** Whether a record lists a field among the ones a model wrote. */
const wrote = (source: Record<string, unknown> | undefined, field: string): boolean =>
  Array.isArray(source?.aiWrittenFields) && source.aiWrittenFields.includes(field);

/** A crisis's title up to its colon, where words follow it: the rest opens with the crisis. */
export function shortTitle(title: string): string {
  const colon = title.indexOf(':');
  return colon > 3 && colon < title.length - 1 ? title.slice(0, colon).trim() : title;
}

/** A measure the run's words can name, with which way is better. */
interface Measure { metric: ScenarioHeaderMetric; label: string; better: 'higher' | 'lower'; shown: boolean }

function readEffects(deltas: unknown, measures: ReadonlyMap<string, Measure>): PlanEffect[] {
  if (!deltas || typeof deltas !== 'object') return [];
  return Object.entries(deltas as Record<string, unknown>).flatMap(([id, raw]) => {
    const known = measures.get(id);
    if (!known || typeof raw !== 'number' || !Number.isFinite(raw) || raw === 0) return [];
    const { metric, label, better, shown } = known;
    const amount = headerMetricValue(raw, metric);
    const scale = Math.abs(headerMetricValue(metric.initial ?? 0, metric)) || 100;
    return [{ id, label, metric, amount, good: better === 'lower' ? amount < 0 : amount > 0, weight: Math.abs(amount) / scale, shown }];
  }).sort((a, b) => b.weight - a.weight);
}

function readPlan(side: PairDecision | undefined, eventIndex: number, measures: Parameters<typeof readEffects>[1]): ResultPlan | null {
  if (!side?.crisis && !side?.choice && !side?.outcome) return null;
  const crisisWhole = text(side.crisis?.title);
  const told = text(side.crisis?.description) ? 'description' : 'turnSummary';
  const crisisText = text(side.crisis?.[told]);
  const decision = text(side.choice?.decision);
  const rationale = text(side.choice?.rationale);
  const outcome = text(side.outcome?.outcome);
  return {
    eventIndex,
    crisis: shortTitle(crisisWhole), crisisWhole, crisisText,
    crisisAuthored: wrote(side.crisis, 'title'), crisisTextAuthored: wrote(side.crisis, told),
    decision, decisionAuthored: isAiWrittenPassage(side.choice, 'decision', decision),
    rationale, rationaleAuthored: isAiWrittenPassage(side.choice, 'rationale', rationale),
    policies: (Array.isArray(side.choice?.selectedPolicies) ? side.choice.selectedPolicies as unknown[] : [])
      .flatMap(policy => (text(policy) ? [{ text: text(policy), authored: isAiWrittenPassage(side.choice, 'selectedPolicies', text(policy)) }] : [])),
    outcome,
    risky: /^risky_/.test(outcome) ? true : /^conservative_/.test(outcome) ? false : null,
    worked: /_success$/.test(outcome) ? true : /_failure$/.test(outcome) ? false : null,
    effects: readEffects(side.outcome?.systemDeltas, measures),
    reports: side.reports,
  };
}

/** The people of a colony as a turn left them, whether or not the scenario puts them in its header. */
function peopleAt(state: GameState, id: string | undefined, turn: number): number | undefined {
  const done = id ? state.actors[id]?.events.findLast(event => event.type === 'turn_done' && event.turn === turn) : undefined;
  const people = (done?.data?.metrics as Record<string, unknown> | undefined)?.population;
  return typeof people === 'number' && Number.isFinite(people) ? people : undefined;
}

/**
 * Born and died in a turn, as the kernel counted them when the turn opened. A
 * turn opens with no counts while its crisis is written and again with them,
 * so its newest opening has them, and a turn run again from an earlier one
 * counts as it went the last time.
 */
function changesOf(state: GameState, id: string | undefined, turn: number): { born: number; died: number } {
  const opened = id ? state.actors[id]?.events.findLast(event => event.type === 'turn_start' && event.turn === turn) : undefined;
  return { born: Number(opened?.data?.births) || 0, died: Number(opened?.data?.deaths) || 0 };
}

/** Whether a leader's turn is one of theirs that ended. A record that never says a turn is done is read by the turns it has. */
const endedFor = (finished: RunResult['finished'], side: Side, turn: number): boolean =>
  turn <= finished[side] || finished.every(last => last === 0);

/**
 * Reads the run's result for the two leaders in `state` (the first two of its
 * list; a run of one leader has one).
 *
 * @param headers The figures the scenario puts in its header; without them,
 *   every figure either leader recorded.
 * @param measures Every measure the scenario names, for what an outcome changed.
 * @param verdict The run's verdict, whose final rows carry the scores' own
 *   labels and which way is better.
 * @param upTo The last turn to read. The newest when left out.
 */
export function readRunResult({ state, headers, measures = [], start, verdict, upTo }: {
  state: GameState;
  headers: readonly ScenarioHeaderMetric[] | undefined;
  measures?: readonly ScenarioHeaderMetric[];
  start?: RunFacts['startingColony'];
  verdict?: Record<string, unknown> | null;
  upTo?: number;
}): RunResult {
  const ids = state.actorIds.slice(0, 2);
  const names = SIDES.map(side => {
    const id = ids[side];
    return (id && (state.actors[id]?.leader?.name?.trim() || id)) || `Leader ${side + 1}`;
  }) as unknown as RunResult['names'];
  const done = new Set<number>();
  for (const id of ids) {
    for (const event of state.actors[id]?.events ?? []) {
      if (event.type === 'turn_done' && typeof event.turn === 'number' && (upTo === undefined || event.turn <= upTo)) done.add(event.turn);
    }
  }
  // A run whose record never says a turn is done, or whose first turn is still under way, is read by the turns it has.
  if (done.size === 0) {
    for (const id of ids) {
      for (const { turn } of state.actors[id]?.events ?? []) {
        if (typeof turn === 'number' && turn > 0 && (upTo === undefined || turn <= upTo)) done.add(turn);
      }
    }
  }
  const numbers = [...done].sort((a, b) => a - b);
  const last = numbers.at(-1) ?? 0;

  const scored = new Map((scenarioStatRows(verdict?.finalStats) ?? []).map(row => [row.id, row]));
  // A run saved before a header figure carried its direction reads it from the scenario's own measure.
  const directionOf = (metric: ScenarioHeaderMetric): 'higher' | 'lower' =>
    (scored.get(metric.id)?.better ?? metric.better ?? measures.find(one => one.id === metric.id)?.better) === 'lower' ? 'lower' : 'higher';
  const labelOf = (metric: ScenarioHeaderMetric): string => scored.get(metric.id)?.label?.trim() || figureLabel(metric);

  const rows = last > 0
    ? pairFigureRows({ ...state, actorIds: ids }, last, withScale(headers, measures), start).map(row => readFigure(row, labelOf(row.metric), directionOf(row.metric)))
    : [];
  // A figure neither leader recorded has nothing to draw or to compare.
  const figures = rows.filter(figure => figure.values.some(values => values.some(value => value !== undefined)));
  const shown = new Set(figures.map(figure => figure.metric.id));
  const known = new Map([...measures, ...rows.map(row => row.metric)].map(metric =>
    [metric.id, { metric, label: labelOf(metric), better: directionOf(metric), shown: shown.has(metric.id) }] as const));

  const turns = numbers.map((turn): ResultTurn => {
    const data = pairTurnAt({ ...state, actorIds: ids }, turn);
    return {
      turn,
      time: data.time,
      sides: SIDES.map((side): ResultSide => ({
        plans: data.crises.flatMap(crisis => readPlan(crisis.sides[side], crisis.index, known) ?? []),
        people: peopleAt(state, ids[side], turn),
        ...changesOf(state, ids[side], turn),
      })) as unknown as ResultTurn['sides'],
    };
  });

  const finished = SIDES.map(side => {
    const id = ids[side];
    return Math.max(0, ...(id ? state.actors[id]?.events ?? [] : []).flatMap(event => (
      event.type === 'turn_done' && typeof event.turn === 'number' && (upTo === undefined || event.turn <= upTo) ? [event.turn] : [])));
  }) as unknown as RunResult['finished'];
  const until = (side: Side) => turns.filter(turn => endedFor(finished, side, turn.turn));
  const sum = (side: Side, key: 'born' | 'died') => until(side).reduce((all, turn) => all + turn.sides[side][key], 0);
  const began = ids.map(id => {
    if (start) return start.population;
    const first = state.actors[id]?.events.find(event => event.type === 'turn_start' && event.turn === numbers[0])?.data;
    const people = (first?.metrics as Record<string, unknown> | undefined)?.population;
    // The first turn's own births and deaths are in its opening figure.
    return typeof people === 'number' && Number.isFinite(people) ? people - (Number(first?.births) || 0) + (Number(first?.deaths) || 0) : null;
  });
  return {
    names, alone: ids.length < 2, figures, turns,
    startedWith: began.length > 0 && began[0] !== null && began.every(one => one === began[0]) ? began[0] : null,
    finished,
    alive: SIDES.map(side => until(side).findLast(turn => turn.sides[side].people !== undefined)?.sides[side].people) as unknown as RunResult['alive'],
    born: [sum(0, 'born'), sum(1, 'born')],
    died: [sum(0, 'died'), sum(1, 'died')],
  };
}

/** Everyone born and everyone who died in each colony up to a turn, that turn included, and no further than the leader's own last. */
export function changesUpTo(result: RunResult, turn = Number.POSITIVE_INFINITY): ReadonlyArray<{ born: number; died: number }> {
  return SIDES.map(side => result.turns.filter(one => one.turn <= turn && endedFor(result.finished, side, one.turn))
    .reduce((all, one) => ({ born: all.born + one.sides[side].born, died: all.died + one.sides[side].died }), { born: 0, died: 0 }));
}

/** The side a pair's verdict names, null on a tie, undefined where no judge named one. */
export function winnerOf(verdict: Record<string, unknown> | null | undefined): Side | null | undefined {
  if (verdict?.winner === 'A') return 0;
  if (verdict?.winner === 'B') return 1;
  return verdict?.winner === 'tie' ? null : undefined;
}

/**
 * The figure the result is told on: the one `winner` leads by the widest
 * share at the end, the scenario's own order settling a draw. With no winner,
 * or one that leads on nothing, the figure the two differ on most.
 */
export function storyFigure(result: RunResult, winner: Side | null | undefined): ResultFigure | null {
  const widest = (figures: readonly ResultFigure[]) => figures.reduce<ResultFigure | null>((most, one) => {
    const gap = endGap(one);
    return gap > 0 && (most === null || gap > endGap(most)) ? one : most;
  }, null);
  const led = winner === 0 || winner === 1 ? result.figures.filter(figure => figure.ahead === winner) : [];
  return widest(led) ?? widest(result.figures.filter(figure => figure.ahead === 0 || figure.ahead === 1)) ?? result.figures[0] ?? null;
}

/** The gap at the last turn both leaders recorded. */
export function endGap(figure: ResultFigure): number {
  const last = figure.led.findLastIndex(one => one !== null);
  return last < 0 ? 0 : figure.gap[last];
}

/** Both leaders' values at a turn, or at the last one both recorded. */
export function valuesAt(figure: ResultFigure, turn?: number): readonly [number | undefined, number | undefined] {
  const at = turn === undefined ? figure.led.findLastIndex(one => one !== null) : figure.turns.indexOf(turn);
  return at < 0 ? [undefined, undefined] : [figure.values[0][at], figure.values[1][at]];
}

/** What each leader came to: at the last turn both recorded, or each one's own last where no turn has both. */
export function endValues(figure: ResultFigure): readonly [number | undefined, number | undefined] {
  return figure.led.some(one => one !== null) ? valuesAt(figure)
    : [figure.values[0].findLast(value => value !== undefined), figure.values[1].findLast(value => value !== undefined)];
}

/**
 * How strongly a tile of who led is drawn, by how wide the lead was: 1 under
 * a tenth of the larger value, 2 under a quarter, 3 under a half, 4 from
 * there. 0 where the two were level or one recorded none.
 */
export function leadStrength(figure: ResultFigure, at: number): 0 | 1 | 2 | 3 | 4 {
  if (figure.led[at] !== 0 && figure.led[at] !== 1) return 0;
  const gap = figure.gap[at];
  return gap < 0.1 ? 1 : gap < 0.25 ? 2 : gap < 0.5 ? 3 : 4;
}
