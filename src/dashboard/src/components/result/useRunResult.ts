/**
 * A run's result as the page draws it: its figures and turns read from the
 * run, the words made from them, and the time each turn stands at.
 *
 * @module paracosm/dashboard/result/useRunResult
 */
import { useMemo } from 'react';
import type { GameState } from '../../hooks/useGameState';
import type { ScenarioClientPayload, ScenarioHeaderMetric } from '../../hooks/useScenario';
import type { RunFacts } from '../../hooks/useSSE';
import { isJudgedPairVerdict } from '../sim/verdict-stats';
import { PLAIN_NOUNS, headline, reason, turnFindings, type ResultNouns, type ResultState, type TurnWords } from './result-words';
import { readScores } from './JudgeScores';
import { otherSide, readRunResult, storyFigure, winnerOf, type ResultFigure, type RunResult, type Side } from './run-result';

export interface RunResultReading {
  result: RunResult;
  state: ResultState;
  /** The figure the result is told on. */
  figure: ResultFigure | null;
  nouns: ResultNouns;
  title: string;
  why: readonly string[];
  /** Each turn's finding and line, in order. */
  turns: readonly TurnWords[];
  timeOf: (turn: number) => string | undefined;
}

/** The run's own words for a colony and its people; plain ones while its scenario is unknown. */
export function nounsOf(scenario: Pick<ScenarioClientPayload, 'labels'> | undefined): ResultNouns {
  return {
    settlement: scenario?.labels.settlementNoun?.trim() || PLAIN_NOUNS.settlement,
    people: scenario?.labels.populationNoun?.trim() || PLAIN_NOUNS.people,
  };
}

/** Whether the judge's four scores together put the winner it named a tenth or more ahead of the other. */
function scoredClear(verdict: Record<string, unknown> | null | undefined, winner: Side | null): boolean {
  if (winner === null) return false;
  const rows = readScores(verdict).filter(row => row.values.every(value => value !== undefined));
  const [won, lost] = [winner, otherSide(winner)].map(side => rows.reduce((sum, row) => sum + row.values[side]!, 0));
  return won > 0 && (won - lost) / won >= 0.1;
}

/** Where a run stands, for its headline: judged, over with no verdict, stopped, or still playing. */
export function resultStateOf({ verdict, over, stopped, newest, again = null }: {
  verdict: Record<string, unknown> | null | undefined;
  over: boolean;
  stopped: boolean;
  /** The last turn that ended, 0 while the first is under way. */
  newest: number;
  /** The leader of a run that went on from a turn of an earlier one. */
  again?: string | null;
}): ResultState {
  if (isJudgedPairVerdict(verdict ?? null)) {
    const winner = winnerOf(verdict) ?? null;
    return { kind: 'judged', winner, clear: scoredClear(verdict, winner) };
  }
  if (stopped) return { kind: 'stopped', turn: newest };
  if (!over) return { kind: 'playing', turn: newest };
  return again === null ? { kind: 'unjudged' } : { kind: 'again', leader: again };
}

/**
 * Reads the result of the two leaders `state` lists first, or null while
 * `wanted` is false: a page that shows no result reads no run.
 */
export function useRunResult({ wanted, state, headers, measures, start, verdict, over, stopped, scenario, again = null }: {
  wanted: boolean;
  /** The run, listing the two leaders read. */
  state: GameState;
  headers: readonly ScenarioHeaderMetric[] | undefined;
  /** Every measure the run's scenario names. */
  measures?: readonly ScenarioHeaderMetric[];
  start?: RunFacts['startingColony'];
  /** The verdict on these two leaders; null where there is none. */
  verdict: Record<string, unknown> | null | undefined;
  over: boolean;
  stopped: boolean;
  /** The run's own scenario; undefined while unknown. */
  scenario: Pick<ScenarioClientPayload, 'labels'> | undefined;
  /** The leader of a run that went on from a turn of an earlier one, which nobody judges. */
  again?: string | null;
}): RunResultReading | null {
  const settlement = scenario?.labels.settlementNoun;
  const people = scenario?.labels.populationNoun;
  return useMemo(() => {
    if (!wanted) return null;
    const nouns = nounsOf(scenario);
    const result = readRunResult({ state, headers, measures, start, verdict });
    // An old file can leave out where its turns ended: a run that is over is then read by the turns it has.
    const newest = Math.max(...result.finished) || (over || stopped ? result.turns.at(-1)?.turn ?? 0 : 0);
    const stands = resultStateOf({ verdict, over, stopped, newest, again });
    const figure = storyFigure(result, stands.kind === 'judged' ? stands.winner : undefined);
    const times = new Map(result.turns.map(one => [one.turn, one.time]));
    return {
      result, state: stands, figure, nouns,
      title: headline(result, stands, figure, nouns),
      why: reason(result, stands, figure, nouns),
      turns: turnFindings(result, figure, nouns, stands.kind === 'playing' ? null : stands.kind === 'stopped' ? 'stops' : 'ends'),
      timeOf: turn => {
        const time = times.get(turn);
        return time === undefined || time === turn ? undefined : String(time);
      },
    };
  }, [wanted, state, headers, measures, start, verdict, over, stopped, settlement, people, again]);
}
