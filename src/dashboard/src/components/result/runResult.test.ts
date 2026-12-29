/**
 * What the result reads of a run and what it says of it, on the hosted demo's
 * example run (the one the end-to-end specs play) and on runs written by hand
 * for the ends that run does not have.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { computeGameState } from '../../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import type { SimEvent } from '../../hooks/useSSE';
import { changesUpTo, endValues, lastTogether, leadOf, leadStrength, readRunResult, storyFigure, valuesAt, winnerOf, type PlanEffect, type ResultFigure, type ResultPlan, type RunResult } from './runResult';
import { resultStateOf } from './useRunResult';
import { amountWords, beganWith, changeWords, chartWords, figureNoun, figureTitle, headline, isMany, leadChange, leadSummary, levelWords, peopleWords, plainNumber, planWords, reason, turnFindings, valueWords, type ResultState } from './resultWords';

const frames = gunzipSync(readFileSync(new URL('../../../../../tests-e2e/fixtures/example-run.jsonl.gz', import.meta.url)))
  .toString('utf8').trim().split('\n').map(line => JSON.parse(line) as [string, Record<string, unknown>]);
const events = frames.flatMap(([event, data]): SimEvent[] =>
  event === 'sim' ? [data as unknown as SimEvent] : event === 'status' ? [{ type: 'status', leader: '', data } as unknown as SimEvent] : []);
const verdict = frames.find(([event]) => event === 'verdict')![1];

/** Mars Genesis's header figures, as GET /scenario sends them. */
const HEADERS: ScenarioHeaderMetric[] = [
  { id: 'population', format: 'number', label: 'Population', unit: '', initial: 100 },
  { id: 'morale', format: 'percent', label: 'Morale', unit: '%', max: 1, initial: 0.85 },
  { id: 'foodMonthsReserve', format: 'number', label: 'Food Reserve', unit: 'months', initial: 18 },
  { id: 'powerKw', format: 'number', label: 'Power', unit: 'kW', initial: 400 },
  { id: 'infrastructureModules', format: 'number', label: 'Modules', unit: '', initial: 3 },
  { id: 'scienceOutput', format: 'number', label: 'Science', unit: '', initial: 0 },
];
const NOUNS = { settlement: 'colony', people: 'colonists' };

const mars = readRunResult({ state: computeGameState(events, true), headers: HEADERS, measures: HEADERS, verdict });
const judged = (winner: 0 | 1 | null): ResultState => ({ kind: 'judged', winner });

describe('the example run', () => {
  const food = mars.figures.find(figure => figure.metric.id === 'foodMonthsReserve')!;

  it('reads every figure of both leaders, who led it and since when', () => {
    assert.deepEqual(mars.names, ['Aria Chen', 'Dietrich Voss']);
    assert.deepEqual(mars.figures.map(figure => [figure.label, figure.ahead, figure.since]), [
      ['Population', 1, 4], ['Morale', 'level', null], ['Food', 1, 2], ['Power', 0, 1], ['Modules', 1, 1], ['Science', 'level', null],
    ]);
    assert.deepEqual(valuesAt(food).map(value => Math.round(value!)), [43, 113]);
    assert.deepEqual(food.led, [0, 1, 1, 1, 1, 1]);
    assert.deepEqual(food.turns.map((_, at) => leadStrength(food, at)), [1, 3, 4, 4, 4, 4]);
    assert.equal(storyFigure(mars, winnerOf(verdict)), food, 'the result is told on the figure the winner leads by most');
  });

  it('counts the people: 30 at the start, those born and those who died', () => {
    assert.equal(mars.startedWith, 30);
    assert.deepEqual([mars.born, mars.died], [[23, 25], [16, 12]]);
    assert.deepEqual(mars.turns.at(-1)!.sides.map(side => side.people), [37, 43]);
    assert.equal(peopleWords(37, 23, 16), '37 alive, 16 died, 23 born');
  });

  it('reads each plan, how it came out and what the run recorded that it did', () => {
    const [aria] = mars.turns[1].sides[0].plans;
    assert.equal(aria.crisis, 'Perchlorate in the Water Loop');
    assert.equal(aria.crisisWhole, 'Perchlorate in the Water Loop: Quiet Poison, Slow Fallout');
    assert.deepEqual([aria.risky, aria.worked], [true, false]);
    assert.deepEqual(aria.effects.map(effect => [effect.id, Math.round(effect.amount), effect.good]), [
      ['foodMonthsReserve', -7, false], ['morale', -12, false], ['powerKw', -4, false],
    ]);
  });

  it('says who won, by how much and why, and claims a cost only where the run recorded it', () => {
    assert.equal(headline(mars, judged(1), food, NOUNS), 'Dietrich Voss wins with more than twice the food');
    assert.deepEqual(reason(mars, judged(1), food, NOUNS), [
      'Both began with the same 30 colonists.',
      'At turn 2 a risky plan failed and cost Aria Chen’s colony 7 months of food.',
      'Dietrich Voss took no risks and led from there.',
    ]);
    assert.deepEqual(leadSummary(mars, NOUNS), [
      'Dietrich Voss finished ahead on colonists, food and modules, Aria Chen on power.', 'Morale and science ended level.',
    ]);
  });

  it('gives each turn a finding of its own', () => {
    assert.deepEqual(turnFindings(mars, food, NOUNS).map(({ turn, finding, line }) => `${turn}: ${finding}. ${line}`.replace(/\u00a0/g, ' ')), [
      '1: one crisis, two plans. Both plans work. Aria Chen ends the turn ahead on food, 21 months to 19.',
      '2: both plans fail. Aria Chen’s costs 7 months of food and 12 points of morale. Dietrich Voss’s costs 8 points of morale.',
      '3: Dietrich Voss has more than twice the food. 46 months to 20.',
      '4: both lose colonists. Aria Chen’s colony goes from 40 to 37, Dietrich Voss’s from 41 to 39.',
      '5: Aria Chen gains and still falls back. Aria Chen adds 9.7 months of food, Dietrich Voss 24 months.',
      '6: the run ends. Aria Chen’s colony ends with 37 colonists, Dietrich Voss’s with 43.',
    ]);
  });

  it('ends only a run that has ended: one that stopped stops, and one still playing says neither', () => {
    const last = (ending: 'stops' | null) => turnFindings(mars, food, NOUNS, ending).at(-1)!;
    assert.deepEqual([last('stops').finding, last('stops').line], ['the run stops', 'Aria Chen’s colony stops with 37 colonists, Dietrich Voss’s with 43.']);
    assert.doesNotMatch(`${last(null).finding}. ${last(null).line}`, /the run (?:ends|stops)|(?:ends|stops) with/);
    assert.deepEqual(leadSummary(mars, NOUNS, true), ['Dietrich Voss is ahead on colonists, food and modules, Aria Chen on power.', 'Morale and science are level.']);
  });

  it('names a figure over its chart with its unit once, and reads the chart out turn by turn', () => {
    assert.deepEqual(mars.figures.map(figure => figureTitle(figure, NOUNS)), ['Colonists', 'Morale, %', 'Months of food', 'Power, kW', 'Modules', 'Science']);
    assert.equal(chartWords(food, mars.names, NOUNS),
      'Months of food, turn by turn. Aria Chen: 21, 17, 20, 23, 33, 43. Dietrich Voss: 19, 27, 46, 62, 85, 113. Dietrich Voss goes ahead at turn 2.');
    assert.equal(chartWords(food, mars.names, NOUNS, true), 'Months of food, turn by turn. Aria Chen: 21, 17, 20, 23, 33, 43.');
  });

  it('says the turn the lead changed for good, and nothing where one leader led throughout', () => {
    assert.deepEqual(mars.figures.map(leadChange), [{ side: 1, turn: 4 }, null, { side: 1, turn: 2 }, null, null, null]);
  });

  it('says how a plan came out, and counts the people up to a turn', () => {
    assert.deepEqual(mars.turns[1].sides.map(side => planWords(side.plans[0])), ['Risky choice, it failed.', 'Cautious choice, it failed.']);
    assert.equal(planWords({ ...mars.turns[1].sides[0].plans[0], worked: null }), 'Risky choice.');
    assert.equal(planWords({ ...mars.turns[1].sides[0].plans[0], risky: null, worked: null }), '');
    assert.deepEqual(changesUpTo(mars), [{ born: 23, died: 16 }, { born: 25, died: 12 }]);
    assert.deepEqual(changesUpTo(mars, 0), [{ born: 0, died: 0 }, { born: 0, died: 0 }]);
  });

  it('says a figure’s change over a turn as one colony’s, never as two leaders’', () => {
    const said = (side: 0 | 1, turn: number) => changeWords(food, side, turn).replace(/\u00a0/g, ' ');
    assert.deepEqual([said(0, 2), said(1, 2), said(0, 1)], ['Food falls from 21 to 17 months', 'Food rises from 19 to 27 months', 'Food 21 months']);
    const modules = mars.figures.find(figure => figure.metric.id === 'infrastructureModules')!;
    assert.equal(changeWords(modules, 0, 2), 'Modules hold at 3');
  });

  it('reads the run as it plays: the newest whole turn, and the turns so far', () => {
    const playing = readRunResult({ state: computeGameState(events, false), headers: HEADERS, measures: HEADERS, upTo: 3 });
    assert.equal(playing.turns.length, 3);
    const figure = storyFigure(playing, undefined);
    // Three turns in, the widest lead is on modules: 9 to 3.
    assert.equal(headline(playing, { kind: 'playing', turn: 3 }, figure, NOUNS), 'After turn 3, Dietrich Voss has three times the modules');
    assert.equal(headline(playing, { kind: 'unjudged' }, figure, NOUNS), 'No verdict came back for this run');
    assert.match(reason(playing, { kind: 'unjudged' }, figure, NOUNS).join(' '), /Dietrich Voss’s colony ended with three times the modules\./);
  });
});

/** A run whose leaders record the figures given, turn by turn, with no plan's outcome. A leader with a shorter list stopped at its end. */
function runOf(series: Record<string, readonly [readonly number[], readonly number[]]>, metrics: ScenarioHeaderMetric[], leaders = ['Mira Sol', 'Theo Reyes']): RunResult {
  const turns = Object.values(series)[0][0].length;
  const made: SimEvent[] = [{ type: 'status', leader: '', data: { phase: 'parallel', maxTurns: turns, actors: leaders.map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent];
  for (let turn = 1; turn <= turns; turn += 1) {
    leaders.forEach((leader, side) => {
      const kept = Object.values(series)[0][side].length;
      if (kept > 0 && turn > kept) return;
      made.push({
        type: 'turn_done', leader, data: { turn, time: turn, metrics: Object.fromEntries(Object.entries(series).map(([id, values]) => [id, values[side][turn - 1]])) },
      } as unknown as SimEvent);
    });
  }
  return readRunResult({ state: computeGameState(made, true), headers: metrics, measures: metrics });
}

describe('other ends', () => {
  const RATE: ScenarioHeaderMetric = { id: 'rate', format: 'percent', label: 'Spec Gaming Rate', max: 1, better: 'lower' };
  const SCORE: ScenarioHeaderMetric = { id: 'score', format: 'number', label: 'AlignmentBench', unit: 'score' };
  const lab = { settlement: 'lab', people: 'researchers' };

  it('reads which way is better, and calls two close values level', () => {
    assert.deepEqual([leadOf(0.02, 0.08, 'lower'), leadOf(0.02, 0.08), leadOf(99.1, 98.5), leadOf(0, 0), leadOf(undefined, 1)], [0, 1, 'level', 'level', null]);
    const run = runOf({ rate: [[0.08, 0.02], [0.08, 0.07]] }, [RATE]);
    assert.equal(headline(run, judged(0), storyFigure(run, 0), lab), 'Mira Sol wins with less than half the spec gaming rate');
  });

  it('says a narrow win, a tie and a win the figures do not show as what they are', () => {
    const near = runOf({ score: [[0.8, 0.86], [0.8, 0.8]] }, [SCORE]);
    assert.equal(headline(near, judged(0), storyFigure(near, 0), lab), 'Mira Sol wins narrowly');
    // The figures are close and the judge's scores are not: the win is not a narrow one.
    assert.equal(headline(near, { kind: 'judged', winner: 0, clear: true }, storyFigure(near, 0), lab), 'Mira Sol wins on the judge’s scores');
    assert.equal(headline(near, judged(null), storyFigure(near, null), lab), 'Mira Sol and Theo Reyes tie');
    assert.equal(headline(near, judged(1), storyFigure(near, 1), lab), 'Theo Reyes wins on the judge’s scores');
    assert.deepEqual(reason(near, judged(1), storyFigure(near, 1), lab), ['Mira Sol finished ahead on AlignmentBench.']);
  });

  it('says a lead in points where the figure is a percentage, and in per cent where it is not', () => {
    const ready = runOf({ ready: [[0.5, 0.82], [0.5, 0.6]] }, [{ id: 'ready', format: 'percent', label: 'Release Readiness', max: 1 }]);
    assert.equal(headline(ready, judged(0), storyFigure(ready, 0), lab), 'Mira Sol wins, 22 points ahead on release readiness');
    const revenue = runOf({ arr: [[6, 9], [6, 6]] }, [{ id: 'arr', format: 'number', label: 'ARR', unit: 'USD' }]);
    assert.equal(headline(revenue, judged(0), storyFigure(revenue, 0), lab), 'Mira Sol wins, 50% ahead on ARR');
    assert.deepEqual(reason(revenue, judged(0), storyFigure(revenue, 0), lab), ['Mira Sol went ahead on ARR at turn 2.']);
    const longer = runOf({ arr: [[6, 9, 9], [6, 6, 6]] }, [{ id: 'arr', format: 'number', label: 'ARR', unit: 'USD' }]);
    assert.deepEqual(reason(longer, judged(0), storyFigure(longer, 0), lab), ['Mira Sol went ahead on ARR at turn 2 and stayed there.']);
    assert.equal(headline(ready, { kind: 'playing', turn: 2 }, storyFigure(ready, undefined), lab), 'After turn 2, Mira Sol is ahead on release readiness, 82% to 60%');
  });

  it('says how a run nobody judged ended, the figure and its unit once', () => {
    const revenue = runOf({ arr: [[6, 9], [6, 6]] }, [{ id: 'arr', format: 'number', label: 'ARR', unit: 'USD' }]);
    assert.deepEqual(reason(revenue, { kind: 'unjudged' }, storyFigure(revenue, undefined), lab).map(said => said.replace(/\u00a0/g, ' ')),
      ['Mira Sol’s lab ended ahead on ARR, 9 USD to 6.', 'It went ahead at turn 2.']);
    const science = runOf({ scienceOutput: [[12, 18], [10, 12]] }, [HEADERS[5]]);
    assert.deepEqual(reason(science, { kind: 'stopped', turn: 2 }, storyFigure(science, undefined), NOUNS),
      ['Mira Sol’s colony ended ahead on science, 18 to 12.', 'It led from the first turn.']);
  });

  it('says what a plan did to a figure where less is better, which a failure adds to', () => {
    const run = runOf({ rate: [[0.08, 0.09], [0.08, 0.02]] }, [RATE]);
    const [figure] = run.figures;
    const effect = (amount: number, good: boolean): PlanEffect => ({ id: 'rate', label: 'Spec Gaming Rate', metric: RATE, amount, good, weight: 0.5, shown: true });
    const plan = (risky: boolean, worked: boolean, effects: PlanEffect[]) => ({ risky, worked, effects, crisis: 'A leak', reports: new Map() }) as unknown as ResultPlan;
    const [first, second] = run.turns;
    const told: RunResult = { ...run, turns: [first, { ...second, sides: [{ ...second.sides[0], plans: [plan(true, false, [effect(5, false)])] }, { ...second.sides[1], plans: [plan(false, true, [effect(-6, true)])] }] }] };
    assert.deepEqual(reason(told, judged(1), figure, lab), [
      'At turn 2 a risky plan failed and added 5 points of spec gaming rate to Mira Sol’s lab.', 'Theo Reyes took no risks.',
    ]);
    assert.deepEqual(turnFindings(told, figure, lab)[1], { turn: 2, finding: 'Mira Sol’s plan fails', line: 'It adds 5 points of spec gaming rate. Theo Reyes’s works.' });
    const gained: RunResult = { ...told, turns: [first, { ...second, sides: [{ ...second.sides[0], plans: [] }, told.turns[1].sides[1]] }] };
    assert.deepEqual(reason(gained, judged(1), figure, lab), ['At turn 2 a cautious plan worked and took off 6 points of spec gaming rate, and Theo Reyes went ahead.']);
  });

  it('says a score that runs from 0 to 1, and one of millions, in digits that say something', () => {
    assert.deepEqual([0.00042, 0.042, 0.84, 0.06, 0.8, 0, 0.999, 1.04, 9.72, 9.96, 43.4, 99_999, 6_123_456].map(plainNumber),
      ['0.00042', '0.042', '0.84', '0.06', '0.8', '0', '1', '1', '9.7', '10', '43', '99,999', '6.1M']);
    assert.equal(valueWords(-0.00042, SCORE), '−0.00042');
    const deception = { id: 'deception', format: 'number', label: 'Deception Index', better: 'lower' };
    const run = runOf({ deception: [[0.06, 0.14], [0.06, 0.12]] }, [deception]);
    assert.equal(changeWords(run.figures[0], 0, 2), 'Deception Index rises from 0.06 to 0.14');
    assert.equal(amountWords(-0.04, { metric: SCORE, label: 'AlignmentBench' }), '0.04 points of AlignmentBench');
    assert.equal(valueWords(6_123_456, { id: 'arr', format: 'number', unit: 'USD' }).replace(/\u00a0/g, ' '), '6.1M USD');
  });

  it('says a lead in points where the figure is a percentage and less of it is better', () => {
    const risk = runOf({ risk: [[0.5, 0.36], [0.5, 0.42]] }, [{ id: 'risk', format: 'percent', label: 'Deployment Risk', max: 1, better: 'lower' }]);
    assert.equal(headline(risk, judged(0), storyFigure(risk, 0), lab), 'Mira Sol wins, 6 points lower on deployment risk');
  });

  it('names a figure once where its name opens with its own unit', () => {
    const week = { metric: { id: 'sessions', format: 'number', label: 'Sessions a Week', unit: 'sessions' }, label: 'Sessions a Week' };
    const first = { metric: { id: 'first', format: 'number', label: 'Minutes to a First Result', unit: 'min', better: 'lower' }, label: 'Minutes to a First Result' };
    assert.deepEqual([figureTitle(week), amountWords(3, week), levelWords(12, week)], ['Sessions a Week', '3 sessions a week', '12 sessions a week']);
    assert.deepEqual([figureTitle(first), amountWords(5, first)], ['Minutes to a First Result', '5 minutes to a first result']);
  });

  it('reads which way is better from the scenario’s measure where the run saved its header without it', () => {
    const saved: ScenarioHeaderMetric = { id: 'hba1c', format: 'number', label: 'HbA1c' };
    const events = (['Mira Sol', 'Theo Reyes'] as const).flatMap((leader, side) => [{ type: 'turn_done', leader, data: { turn: 1, time: 1, metrics: { hba1c: side === 0 ? 8.1 : 6.4 } } } as unknown as SimEvent]);
    const roster = { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 1, actors: ['Mira Sol', 'Theo Reyes'].map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent;
    const read = (measures: ScenarioHeaderMetric[]) => readRunResult({ state: computeGameState([roster, ...events], true), headers: [saved], measures }).figures[0];
    assert.deepEqual([read([]).ahead, read([{ ...saved, better: 'lower' }]).ahead], [0, 1]);
  });

  it('counts each leader by their own turns, and says where the two are compared when one stopped first', () => {
    const roster = { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 6, actors: ['Mira Sol', 'Theo Reyes'].map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent;
    const turn = (leader: string, n: number, population: number, births: number, deaths: number, done = true) => [
      { type: 'turn_start', leader, data: { turn: n, time: n, births, deaths, metrics: { population } } },
      ...(done ? [{ type: 'turn_done', leader, data: { turn: n, time: n, metrics: { population } } }] : []),
    ] as unknown as SimEvent[];
    const run = readRunResult({ state: computeGameState([roster,
      ...turn('Mira Sol', 1, 32, 2, 0), ...turn('Theo Reyes', 1, 30, 0, 0), ...turn('Mira Sol', 2, 34, 3, 1), ...turn('Theo Reyes', 2, 28, 0, 2),
      ...turn('Mira Sol', 3, 40, 7, 1), ...turn('Theo Reyes', 3, 20, 0, 8, false)], true), headers: [HEADERS[0]] });
    assert.deepEqual([run.finished, run.alive, run.born, run.died], [[3, 2], [40, 28], [12, 0], [2, 2]]);
    assert.deepEqual(lastTogether(run), { side: 1, turn: 2 });
    assert.deepEqual(reason(run, { kind: 'stopped', turn: 3 }, run.figures[0], NOUNS).slice(0, 2).join(' ').includes('Theo Reyes stopped at turn 2, so the two are compared there.'), true);
    assert.equal(lastTogether(mars), null);
  });

  it('counts a turn run again from an earlier one as it went the last time', () => {
    const roster = { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 3, actors: [{ name: 'Mira Sol', archetype: '', unit: '', hexaco: {} }] } } as unknown as SimEvent;
    const turn = (n: number, births: number) => [
      { type: 'turn_start', leader: 'Mira Sol', data: { turn: n, time: n, births: 0, deaths: 0, metrics: { population: 30 } } },
      { type: 'turn_start', leader: 'Mira Sol', data: { turn: n, time: n, births, deaths: 0, metrics: { population: 30 + births } } },
      { type: 'turn_done', leader: 'Mira Sol', data: { turn: n, time: n, metrics: { population: 30 + births } } },
    ] as unknown as SimEvent[];
    const run = readRunResult({ state: computeGameState([roster, ...turn(1, 1), ...turn(2, 2), ...turn(3, 4), ...turn(2, 5), ...turn(3, 6)], true), headers: [HEADERS[0]] });
    assert.deepEqual(run.turns.map(one => one.sides[0].born), [1, 5, 6]);
    assert.equal(headline({ ...run, alone: false }, { kind: 'again', leader: 'Mira Sol' }, null, NOUNS), 'Mira Sol’s colony, run again');
    // Turn 3 was still under way when the run stopped, and ran again from turn 1.
    const cut = readRunResult({ state: computeGameState([roster, ...turn(1, 1), ...turn(2, 2), ...turn(3, 4).slice(0, 2), ...turn(2, 5), ...turn(3, 6)], true), headers: [HEADERS[0]] });
    assert.deepEqual(cut.turns.map(one => one.sides[0].born), [1, 5, 6]);
  });

  it('counts nothing of a leader who finished no turn, nor of the turn one stopped in', () => {
    const roster = { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 3, actors: ['Mira Sol', 'Theo Reyes'].map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent;
    const turn = (leader: string, n: number, births: number, deaths: number, done = true) => [
      { type: 'turn_start', leader, data: { turn: n, time: n, births, deaths, metrics: { population: 30 } } },
      ...(done ? [{ type: 'turn_done', leader, data: { turn: n, time: n, metrics: { population: 30 } } }] : []),
    ] as unknown as SimEvent[];
    const read = (...events: SimEvent[][]) => readRunResult({ state: computeGameState([roster, ...events.flat()], true), headers: [HEADERS[0]] });
    const none = read(turn('Mira Sol', 1, 2, 0), turn('Theo Reyes', 1, 1, 3, false), turn('Mira Sol', 2, 1, 1));
    assert.deepEqual([none.finished, none.alive, none.born, none.died], [[2, 0], [30, undefined], [3, 0], [1, 0]]);
    const early = read(turn('Mira Sol', 1, 1, 0), turn('Theo Reyes', 1, 1, 0), turn('Mira Sol', 2, 1, 0), turn('Theo Reyes', 2, 0, 4, false));
    assert.deepEqual(changesUpTo(early, 2), [{ born: 2, died: 0 }, { born: 1, died: 0 }]);
    // A record that never says a turn is done is read by the turns it has.
    const old = read(turn('Mira Sol', 1, 2, 0, false), turn('Theo Reyes', 1, 1, 3, false));
    assert.deepEqual([old.born, old.died, changesUpTo(old)], [[2, 1], [0, 3], [{ born: 2, died: 0 }, { born: 1, died: 3 }]]);
  });

  it('reads a frame that came with nothing in it, and a crisis told only in its summary', () => {
    const roster = { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 1, actors: ['Mira Sol', 'Theo Reyes'].map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent;
    const run = readRunResult({ state: computeGameState([roster,
      { type: 'event_start', leader: 'Mira Sol', data: { turn: 1, time: 1, eventIndex: 0, title: 'A leak', turnSummary: 'The loop leaks.', aiWrittenFields: ['title', 'turnSummary'] } },
      { type: 'turn_done', leader: 'Mira Sol', data: { turn: 1, time: 1 } }, { type: 'turn_done', leader: 'Theo Reyes', data: { turn: 1, time: 1 } },
    ] as unknown as SimEvent[], true), headers: [HEADERS[0]] });
    assert.deepEqual([run.startedWith, run.alive, run.born], [null, [undefined, undefined], [0, 0]]);
    const [plan] = run.turns[0].sides[0].plans;
    assert.deepEqual([plan.crisisText, plan.crisisTextAuthored], ['The loop leaks.', true]);
  });

  it('reads a percentage’s scale from the scenario’s measure where the run saved its header without it', () => {
    const saved: ScenarioHeaderMetric = { id: 'hull', format: 'percent', label: 'Hull Integrity' };
    const roster = { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 1, actors: ['Mira Sol', 'Theo Reyes'].map(name => ({ name, archetype: '', unit: '', hexaco: {} })) } } as unknown as SimEvent;
    const events = ['Mira Sol', 'Theo Reyes'].map((leader, side) => ({ type: 'turn_done', leader, data: { turn: 1, time: 1, metrics: { hull: side === 0 ? 70 : 90 } } }) as unknown as SimEvent);
    const run = readRunResult({ state: computeGameState([roster, ...events], true), headers: [saved], measures: [{ ...saved, max: 100, initial: 100 }] });
    assert.deepEqual(valuesAt(run.figures[0]), [70, 90]);
  });

  it('calls a close win clear only where the judge’s scores put its winner ahead', () => {
    const scores = (a: number, b: number) => ({ a: { survival: a, prosperity: a, morale: a, innovation: a }, b: { survival: b, prosperity: b, morale: b, innovation: b } });
    const clear = (winner: string, a: number, b: number) => {
      const state = resultStateOf({ verdict: { mode: 'pair', winner, scores: scores(a, b) }, over: true, stopped: false, newest: 3 });
      return state.kind === 'judged' ? state.clear : undefined;
    };
    assert.deepEqual([clear('A', 7, 6), clear('B', 6, 7), clear('A', 6, 7), clear('A', 7, 6.9), clear('tie', 7, 6)], [true, true, false, false, false]);
  });

  it('says one risk as one, one crisis as one, and nothing of a first turn that has not ended', () => {
    const run = runOf({ score: [[0.8, 0.9], [0.8, 0.7]] }, [SCORE]);
    const plan = (risky: boolean, crisis = '') => ({ risky, worked: true, effects: [], crisis }) as unknown as ResultPlan;
    const told = (a: ResultPlan[], b: ResultPlan[]): RunResult => ({ ...run, turns: [run.turns[0], { ...run.turns[1], sides: [{ ...run.turns[1].sides[0], plans: a }, { ...run.turns[1].sides[1], plans: b }] }] });
    assert.equal(reason(told([plan(true)], [plan(true), plan(true)]), judged(0), run.figures[0], lab).at(-1), 'Mira Sol took 1 risk, Theo Reyes 2.');
    // A crisis that reached one of them alone names itself, and two with different names are two.
    assert.equal(turnFindings(told([plan(true, 'A leak')], []), null, lab, null)[1].finding, 'A leak');
    assert.equal(turnFindings(told([plan(true, 'A leak')], [plan(true, 'A strike')]), null, lab, null)[1].finding, 'two crises, two plans');
    assert.equal(headline(run, { kind: 'playing', turn: 0 }, run.figures[0], lab), 'Turn 1 is under way');
    assert.deepEqual(reason(run, { kind: 'playing', turn: 0 }, run.figures[0], lab), []);
  });

  it('gives each leader’s own last value of a figure only one of them kept', () => {
    const run = runOf({ scienceOutput: [[12, 18], []] }, [HEADERS[5]]);
    assert.deepEqual([run.figures[0].ahead, valuesAt(run.figures[0]), endValues(run.figures[0])], [null, [undefined, undefined], [18, undefined]]);
  });

  it('keeps the sign of a figure that falls under 0', () => {
    const run = runOf({ cash: [[-3, -12], [-3, 4]] }, [{ id: 'cash', format: 'number', label: 'Cash', unit: 'USD' }]);
    const figure = storyFigure(run, undefined)!;
    assert.equal(chartWords(figure, run.names, lab), 'Cash, USD, turn by turn. Mira Sol: −3, −12. Theo Reyes: −3, 4. Theo Reyes goes ahead at turn 2.');
    assert.equal(reason(run, { kind: 'unjudged' }, figure, lab)[0].replace(/\u00a0/g, ' '), 'Theo Reyes’s lab ended ahead on cash, 4 USD to −12.');
    assert.equal(changeWords(figure, 0, 2).replace(/\u00a0/g, ' '), 'Cash falls from −3 to −12 USD');
  });

  it('reads a name that ends in s as many only where it is, and says one of a thing as one', () => {
    assert.deepEqual(['Modules', 'Sessions a Week', 'Batteries', 'Losses', 'Deaths (total)', 'people'].filter(name => !isMany(name)), []);
    assert.deepEqual(['Food', 'Power (kW)', 'Share of Users', 'Readiness', 'Status', 'Analysis', 'Logistics', 'Selection Bias'].filter(isMany), []);
    const level = runOf({ analysis: [[5, 5], [5, 5]] }, [{ id: 'analysis', format: 'number', label: 'Analysis' }]);
    assert.deepEqual([leadSummary(level, lab, true), changeWords(level.figures[0], 0, 2)], [['Analysis is level.'], 'Analysis holds at 5']);
    const one = (metric: ScenarioHeaderMetric) => ({ metric, label: metric.label ?? metric.id });
    assert.deepEqual([amountWords(1, one(HEADERS[4])), amountWords(-1, one(HEADERS[2])), amountWords(1, one(HEADERS[1])), levelWords(1, one(HEADERS[0]), NOUNS), levelWords(1, one(HEADERS[0]))],
      ['1 module', '1 month of food reserve', '1 point of morale', '1 colonist', '1 person']);
    assert.equal(valueWords(1, HEADERS[2]).replace(/\u00a0/g, ' '), '1 month');
    assert.equal(amountWords(1, { metric: { id: 'sessions', format: 'number', unit: 'sessions' }, label: 'Sessions a Week' }), '1 session a week');
    assert.equal(amountWords(3, { metric: SCORE, label: 'Readiness' }), '3 points of readiness');
    assert.deepEqual([beganWith(30, NOUNS), beganWith(1, { settlement: 'clinic', people: 'Patients' })],
      ['Both began with the same 30 colonists.', 'Both began with the same patient.']);
  });

  it('reads out a turn with nothing recorded in its place, and stops at the last one recorded', () => {
    const run = runOf({ foodMonthsReserve: [[21, Number.NaN, 20], [19, 27, Number.NaN]] }, [HEADERS[2]]);
    assert.equal(chartWords(run.figures[0], run.names), 'Months of food reserve, turn by turn. Mira Sol: 21, not recorded, 20. Theo Reyes: 19, 27.');
    const start: ResultFigure = { ...run.figures[0], turns: [0, 1, 2], values: [[30, 32, 35], [undefined, 31, 34]] };
    const long = Array.from({ length: 13 }, (_, i) => (i === 5 ? Number.NaN : 20 + i));
    const thirteen = runOf({ foodMonthsReserve: [long, long.map((_, i) => 10 + i)] }, [HEADERS[2]]);
    assert.match(chartWords(thirteen.figures[0], thirteen.names), /Mira Sol: from 20 to 32, with 1 turn not recorded\. Theo Reyes: from 10 to 22\./);
    assert.match(chartWords(start, run.names), /Mira Sol: 30, 32, 35\. Theo Reyes: not recorded, 31, 34\./);
  });

  it('compares two leaders’ risks over the turns both finished, in three sentences at most', () => {
    const run = runOf({ scienceOutput: [[12, 18, 24, 30], [10, 12]] }, [HEADERS[5]]);
    assert.deepEqual(run.finished, [4, 2]);
    const plan = (risky: boolean) => ({ risky, worked: true, effects: [], crisis: '', reports: new Map() }) as unknown as ResultPlan;
    const early: RunResult = {
      ...run, startedWith: 30,
      turns: run.turns.map((turn, i) => ({ ...turn, sides: [{ ...turn.sides[0], plans: [plan(i >= 2)] }, { ...turn.sides[1], plans: i < 2 ? [plan(false)] : [] }] as const })),
    };
    assert.deepEqual(reason(early, { kind: 'unjudged' }, early.figures[0], NOUNS), [
      'Theo Reyes stopped at turn 2, so the two are compared there.', 'Mira Sol’s colony ended ahead on science, 18 to 12.', 'It led from the first turn.',
    ]);
    // Neither has the figure at the turn one stopped at: the turn the values are of is named.
    const gap = { ...runOf({ scienceOutput: [[12, 18, 24], [10, Number.NaN]] }, [HEADERS[5]]), startedWith: null };
    assert.equal(reason(gap, { kind: 'unjudged' }, gap.figures[0], NOUNS)[0], 'Theo Reyes stopped at turn 2, so the two are compared at turn 1.');
    // A tie says what both began with only where there is room for it.
    const even = { ...runOf({ scienceOutput: [[12, 18, 24], [10, 12]], foodMonthsReserve: [[20, 20, 20], [20, 20]] }, [HEADERS[5], HEADERS[2]]), startedWith: 30 };
    assert.deepEqual(reason(even, judged(null), even.figures[0], NOUNS), ['Both began with the same 30 colonists.', 'Mira Sol finished ahead on science.', 'Food reserve ended level.']);
    assert.equal(reason(even, judged(1), even.figures[0], NOUNS).length, 3);
  });

  it('says a lead held only where a later turn shows it, and none was taken where the first turn has no record', () => {
    const now = runOf({ foodMonthsReserve: [[20, 30], [25, 27]] }, [HEADERS[2]]);
    assert.deepEqual(reason(now, { kind: 'playing', turn: 2 }, now.figures[0], NOUNS), ['Mira Sol went ahead on food reserve at turn 2.']);
    const late = runOf({ foodMonthsReserve: [[Number.NaN, 20, 25], [Number.NaN, 15, 18]] }, [HEADERS[2]]);
    assert.deepEqual(reason(late, judged(0), late.figures[0], NOUNS), ['Mira Sol led on food reserve from the first turn both recorded.']);
    assert.ok(!turnFindings(late, late.figures[0], NOUNS).some(one => /goes ahead/.test(one.finding)));
    // Theo Reyes gains most at turn 3 and is still ahead there: nobody falls back.
    const narrows = runOf({ foodMonthsReserve: [[20, 22, 35, 80], [40, 42, 50, 50]] }, [HEADERS[2]]);
    assert.ok(!turnFindings(narrows, narrows.figures[0], NOUNS).some(one => /falls back/.test(one.finding)));
  });

  it('calls nothing level that nobody can compare yet', () => {
    const run = runOf({ scienceOutput: [[12], []] }, [HEADERS[5]]);
    assert.equal(headline(run, { kind: 'playing', turn: 1 }, run.figures[0], NOUNS), 'After turn 1');
    const both = runOf({ scienceOutput: [[12], [12]] }, [HEADERS[5]]);
    assert.equal(headline(both, { kind: 'playing', turn: 1 }, both.figures[0], NOUNS), 'After turn 1, the two are level');
  });

  it('counts the people of a scenario that keeps them out of its header', () => {
    const run = runOf({ scienceOutput: [[12, 18], [10, 12]], population: [[30, 37], [30, 31]] }, [HEADERS[5]]);
    assert.deepEqual(run.figures.map(figure => figure.metric.id), ['scienceOutput']);
    assert.deepEqual(run.alive, [37, 31]);
  });

  it('leaves out a figure neither leader recorded', () => {
    const run = runOf({ population: [[30, 37], [30, 31]] }, HEADERS);
    assert.deepEqual(run.figures.map(figure => figure.metric.id), ['population']);
    assert.equal(storyFigure(runOf({ other: [[1], [1]] }, HEADERS), undefined), null);
  });

  it('writes an amount in its own unit', () => {
    const figure = (metric: ScenarioHeaderMetric) => ({ metric, label: metric.label ?? metric.id });
    assert.equal(amountWords(-7, figure(HEADERS[2])), '7 months of food reserve');
    assert.equal(amountWords(-12, figure(HEADERS[1])), '12 points of morale');
    assert.equal(amountWords(2.69, figure(HEADERS[4])), '2.7 modules');
    assert.equal(amountWords(3.2, figure(HEADERS[5])), '3.2 points of science');
    assert.equal(amountWords(4, figure(HEADERS[0]), NOUNS), '4 colonists');
    assert.deepEqual(['HbA1c', 'Red-team Coverage', 'O2 Reserve', '10-yr Mortality'].map(label => figureNoun({ metric: SCORE, label })),
      ['HbA1c', 'red-team coverage', 'O2 reserve', '10-yr mortality']);
  });

  it('tells a run of one leader with no winner and no second colony', () => {
    const alone = runOf({ population: [[30, 37], []], arr: [[6, 9], []] }, [HEADERS[0], { id: 'arr', format: 'number', label: 'Food', unit: 'months' }], ['Mira Sol']);
    assert.equal(alone.alone, true);
    assert.equal(headline(alone, { kind: 'unjudged' }, null, NOUNS), 'Mira Sol’s colony ends with 37 colonists and 9 months of food');
    assert.equal(turnFindings(alone, null, NOUNS).length, 2);
  });
});
