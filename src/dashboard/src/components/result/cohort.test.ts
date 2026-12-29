/** A run of three leaders or more read as a whole: how each stands, who stands out, and what the page says of it. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeGameState } from '../../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import type { SimEvent } from '../../hooks/useSSE';
import { cohortReason, cohortTitle, columnsOf, readCohort, readRanking, standingAt, standouts, type Cohort } from './cohort';

const HEADERS: ScenarioHeaderMetric[] = [
  { id: 'population', format: 'number', label: 'Population', unit: '', initial: 30 },
  { id: 'morale', format: 'percent', label: 'Morale', unit: '%', max: 1, initial: 0.85 },
  { id: 'risk', format: 'percent', label: 'Risk', unit: '%', max: 1, better: 'lower' },
  { id: 'scienceOutput', format: 'number', label: 'Science', unit: '', initial: 0 },
];
const NOUNS = { settlement: 'colony', people: 'colonists' };

/** A run whose leaders record the figures given, turn by turn; a leader with fewer turns stopped there. */
function runOf(leaders: ReadonlyArray<ReadonlyArray<Record<string, number>>>) {
  const names = leaders.map((_, place) => `Leader ${place + 1}`);
  const events = [{ type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 6, actors: names.map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent];
  leaders.forEach((turns, place) => turns.forEach((metrics, i) => events.push({ type: 'turn_done', leader: names[place], data: { turn: i + 1, time: i + 1, metrics } } as unknown as SimEvent)));
  return readCohort(computeGameState(events, true), HEADERS);
}

const FIVE = runOf([
  [{ population: 30, morale: 0.8, risk: 0.4 }, { population: 41, morale: 0.94, risk: 0.1 }],
  [{ population: 30, morale: 0.8, risk: 0.4 }, { population: 38, morale: 0.9, risk: 0.3 }],
  [{ population: 30, morale: 0.8, risk: 0.4 }, { population: 44, morale: 0.7, risk: 0.2 }],
  [{ population: 30, morale: 0.8, risk: 0.4 }, { population: 38, morale: 0.88, risk: 0.5 }],
  [{ population: 30, morale: 0.8, risk: 0.4 }],
]);
const figure = (id: string) => FIVE.figures.find(one => one.metric.id === id)!;

describe('how the leaders stand', () => {
  it('reads every figure somebody recorded, and leaves out the one nobody did', () => {
    assert.deepEqual(FIVE.names, ['Leader 1', 'Leader 2', 'Leader 3', 'Leader 4', 'Leader 5']);
    assert.deepEqual(FIVE.authored, [false, false, false, false, false]);
    assert.deepEqual(FIVE.turns, [1, 2]);
    assert.deepEqual(FIVE.figures.map(one => one.label), ['Population', 'Morale', 'Risk']);
  });

  it('reads a percentage’s scale from the scenario’s measure where the run saved its header without it', () => {
    const saved = { id: 'hull', format: 'percent', label: 'Hull Integrity' };
    const state = computeGameState([
      { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 1, actors: ['Ada', 'Bo', 'Cy'].map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } },
      ...['Ada', 'Bo', 'Cy'].map((leader, i) => ({ type: 'turn_done', leader, data: { turn: 1, time: 1, metrics: { hull: 70 + i } } })),
    ] as unknown as Parameters<typeof computeGameState>[0], true);
    assert.deepEqual(readCohort(state, [saved], [{ ...saved, max: 100, initial: 100 }]).figures[0].values, [[70], [71], [72]]);
  });

  it('finds the middle, the two ends and who stands best, reading which way is better', () => {
    const people = standingAt(figure('population'))!;
    // A leader that stopped stands where it stopped.
    assert.deepEqual(people.values, [41, 38, 44, 38, 30]);
    assert.deepEqual([people.low, people.middle, people.high, people.best], [30, 38, 44, [2]]);
    const risk = standingAt(figure('risk'))!;
    assert.deepEqual([risk.low, risk.high, risk.best, [...risk.leading]], [10, 50, [0], [0, 2]]);
    // At the first turn everyone is level: nobody stands best.
    assert.deepEqual([standingAt(figure('population'), 0)!.best, standingAt(figure('population'), 0)!.middle], [[], 30]);
  });

  it('reads a figure on both sides of 0 by its sign: −10 is not level with 10', () => {
    const cash: ScenarioHeaderMetric[] = [{ id: 'cash', format: 'number', label: 'Cash', unit: 'USD' }];
    const standing = (...values: number[]) => standingAt(readCohort(computeGameState([
      { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 1, actors: values.map((_, place) => ({ name: `Leader ${place + 1}`, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent,
      ...values.map((value, place) => ({ type: 'turn_done', leader: `Leader ${place + 1}`, data: { turn: 1, time: 1, metrics: { cash: value } } }) as unknown as SimEvent),
    ], true), cash).figures[0])!;
    assert.deepEqual([standing(-10, 0, 10).best, standing(10, -10, -20).best, standing(-10, -10, -10).best], [[2], [0], []]);
  });

  it('heaps the leaders in columns from the lowest of them to the highest', () => {
    const now = columnsOf(standingAt(figure('population'))!);
    // Whole numbers from 30 to 44: a column for each.
    assert.equal(now.columns.length, 15);
    assert.deepEqual(now.columns.flatMap((places, column) => (places.length > 0 ? [[30 + column, places]] : [])), [[30, [4]], [38, [1, 3]], [41, [0]], [44, [2]]]);
    assert.deepEqual([now.centre(30), now.centre(37), now.centre(44)].map(Math.round), [3, 50, 97]);
    const many = runOf(Array.from({ length: 300 }, (_, place) => [{ population: 1000 + place }]));
    const spread = columnsOf(standingAt(many.figures[0])!);
    assert.equal(spread.columns.length, 24);
    assert.equal(spread.columns.flat().length, 300);
    assert.ok(spread.centre(1299) < 100 && spread.centre(1000) > 0);
    // Everyone level: one column in the middle.
    const level = runOf([[{ population: 5 }], [{ population: 5 }], [{ population: 5 }]]);
    const one = columnsOf(standingAt(level.figures[0])!);
    assert.deepEqual([one.columns, one.centre(5)], [[[0, 1, 2]], 50]);
  });

  it('says what a typical leader ended with and who stands out, in the scenario’s words', () => {
    assert.deepEqual(standouts(FIVE), { places: [0], count: 3, of: 3 });
    assert.deepEqual(cohortReason(FIVE, NOUNS), [
      'A typical colony ended with 38 colonists and 88% morale.',
      'Leader 1 stands in the top quarter on 3 of 3 figures, more than anyone else.',
    ]);
    // While it plays nothing has ended.
    assert.equal(cohortReason(FIVE, NOUNS, true)[0], 'So far a typical colony has 38 colonists and 88% morale.');
    const level = runOf([[{ population: 5 }], [{ population: 5 }], [{ population: 5 }]]);
    assert.equal(standouts(level), null);
    assert.deepEqual(cohortReason(level, NOUNS), ['A typical colony ended with 5 colonists.']);
  });
});

it('says nobody stands out where everybody does, and marks a middle between two whole numbers between them', () => {
  const figureOf = (id: string, ...values: number[]) => ({ metric: { id, format: 'number' as const }, label: id, better: 'higher' as const, values: values.map(value => [value]) });
  const each: Cohort = {
    names: ['Mira Sol', 'Theo Reyes', 'Ada Kern'], authored: [false, false, false], turns: [1],
    figures: [figureOf('a', 9, 1, 1), figureOf('b', 9, 1, 1), figureOf('c', 1, 9, 1), figureOf('d', 1, 9, 1), figureOf('e', 1, 1, 9), figureOf('f', 1, 1, 9)],
  };
  assert.equal(standouts(each), null);
  const two = columnsOf(standingAt(figureOf('people', 10, 10, 11, 11))!);
  assert.deepEqual([10, 10.5, 11].map(two.centre), [25, 50, 75]);
  // What reads level has nobody in front.
  assert.equal(standingAt(figureOf('food', 10.04, 10, 10, 9.96))!.leading.size, 0);
});

describe('the judge’s ranking', () => {
  const entry = (rank: number, actorName: string, scores: unknown = { survival: 8, prosperity: 7, morale: 6, innovation: 5 }) => ({ rank, actorName, actorIndex: rank - 1, rationale: 'Kept a reserve.', scores });

  it('reads it first to last, and drops an entry an older file left without a rank or a name', () => {
    const verdict = { mode: 'cohort', winner: 'Mira Sol', rankings: [entry(2, 'Theo Reyes'), entry(1, 'Mira Sol', { survival: 9 }), { actorName: '', rank: 'x' }, null] };
    assert.deepEqual(readRanking(verdict).map(one => [one.rank, one.name, one.scores]), [[1, 'Mira Sol', [9, undefined, undefined, undefined]], [2, 'Theo Reyes', [8, 7, 6, 5]]]);
    assert.deepEqual(readRanking({ ...verdict, mode: 'pair' }), []);
  });

  it('heads the page with who came first of those ranked, or says nobody ranked them', () => {
    const title = (verdict: Record<string, unknown> | null, leaders = 4, playing = false) => cohortTitle({ verdict, leaders, turn: 2, maxTurns: 6, playing });
    assert.equal(title({ mode: 'cohort', rankings: [entry(1, 'Mira Sol'), entry(2, 'Theo Reyes'), entry(3, 'Ada Kern')] }), 'Mira Sol ranks first of 3');
    assert.equal(title({ mode: 'cohort', rankings: [entry(1, 'Mira Sol'), entry(1, 'Theo Reyes'), entry(3, 'Ada Kern')] }), 'Mira Sol and Theo Reyes tie for first of 3');
    assert.equal(title({ mode: 'cohort', rankings: [entry(1, 'Mira Sol')] }), 'Mira Sol is the one leader the judge ranked');
    // An older file that lost the first entry names nobody as first.
    assert.equal(title({ mode: 'cohort', rankings: [entry(2, 'Theo Reyes'), entry(3, 'Ada Kern'), { rank: 1, actorName: '' }] }), 'The judge ranked 2 leaders');
    // The winner it still names ranked first, with or without a ranking left.
    assert.equal(title({ mode: 'cohort', winner: 'Mira Sol', rankings: [entry(2, 'Theo Reyes')] }), 'Mira Sol ranks first');
    assert.equal(title({ mode: 'cohort', winner: 'Mira Sol', rankings: [] }), 'Mira Sol ranks first');
    assert.equal(title(null), 'No verdict came back for this run');
    assert.equal(title({ skipped: true, mode: 'cohort' }, 300), '300 leaders, compared by their figures');
    assert.equal(title(null, 4, true), '4 leaders, turn 2 of 6');
    assert.equal(cohortTitle({ verdict: null, leaders: 4, turn: 2, maxTurns: 6, playing: false, stopped: true }), 'The run stopped at turn 2');
    // Two leaders and a third who took over one of their runs: nobody judges that one.
    assert.equal(cohortTitle({ verdict: null, leaders: 3, turn: 6, maxTurns: 6, playing: false, again: 'Ada Kern’s colony' }), 'Ada Kern’s colony, run again');
  });
});
