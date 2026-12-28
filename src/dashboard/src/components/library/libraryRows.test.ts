/**
 * How a run kept in this browser reads as a row's outcome: the turn a
 * failed run failed at, and the verdict a fork of one leader keeps from
 * its parent, which is not the fork's own. An example's row names two
 * leaders and a search reads every one. A digital twin's saved run is a
 * row that says so, by its subject and its change.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { browserRow, exampleRow, ownRow, ownTitle, resultName, resultWord, rowInScenario, rowMatches, rowName, rowOutcome, savedRow, sortKeyWords, sortWords } from './libraryRows.js';
import type { LocalHistoryEntry } from '../../hooks/useLocalHistory.helpers';
import type { SimEvent } from '../../hooks/useSSE';

const turnDone = (turn: number, leader = 'Aria Chen'): SimEvent => ({ type: 'turn_done', leader, turn, data: { turn } } as SimEvent);
const event = (type: string): SimEvent => ({ type, leader: 'Aria Chen', data: {} } as SimEvent);

function entry(over: Partial<LocalHistoryEntry>): LocalHistoryEntry {
  return {
    id: 1,
    createdAt: '2026-12-08T09:14:00.000Z',
    events: [],
    results: [],
    scenarioShortName: 'mars',
    summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 0, eventCount: 0 },
    ...over,
  };
}

test('a run that failed says the turn it failed at, not the placeholder turns written after the error', () => {
  const failed = entry({
    events: [turnDone(1), event('provider_error'), turnDone(2), turnDone(3)],
    summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 3, eventCount: 4 },
  });
  assert.deepEqual(browserRow(failed, new Map()).outcome, { kind: 'failed', turn: 2 });
});

test('a run that failed before its first turn ended failed at turn 1', () => {
  assert.deepEqual(browserRow(entry({ events: [event('provider_error')] }), new Map()).outcome, { kind: 'failed', turn: 1 });
});

test('a fork of one leader shows no verdict of its own, though it keeps its parent\'s for Reports', () => {
  const fork = entry({
    summary: { actorNames: ['Aria Chen'], turnCount: 6, eventCount: 6 },
    verdict: { winner: 'B', winnerName: 'Dietrich Voss' },
    results: [{ leader: 'Aria Chen', forkedFrom: { parentRunId: 'run-1', atTurn: 3 } }],
  });
  assert.deepEqual(browserRow(fork, new Map()).outcome, { kind: 'none' });
});

test('a pair run keeps its own verdict as its outcome', () => {
  const pair = entry({ verdict: { winner: 'B', winnerName: 'Dietrich Voss' } });
  assert.deepEqual(browserRow(pair, new Map()).outcome, { kind: 'verdict', name: 'Dietrich Voss' });
});

test('a saved replay whose stored scenario name differs from its id is one of that scenario\'s runs', () => {
  const names = new Map<string, string>();
  const replay = savedRow({ id: 'replay-1', createdAt: 1, eventCount: 0, scenarioId: 'custom-one', scenarioName: 'Recorded Name' }, names);
  // The filter's choice reads "Custom One"; the row keeps the name it was saved with.
  assert.equal(replay.scenario, 'Recorded Name');
  assert.equal(rowInScenario(replay, 'custom-one', names), true);
  assert.equal(rowInScenario(replay, 'mars-genesis', names), false);
  // An older replay that names only its scenario's name is matched by the name.
  const older = savedRow({ id: 'replay-2', createdAt: 1, eventCount: 0, scenarioName: 'Mars Genesis' }, names);
  assert.equal(rowInScenario(older, 'mars-genesis', names), true);
  assert.equal(rowInScenario(older, undefined, names), true);
});

test('an example of three leaders names two and is found by a search for the third', () => {
  const example: Parameters<typeof exampleRow>[0] = {
    id: 'example-3', title: 'Three leaders', createdAt: Date.parse('2026-12-08T09:00:00.000Z'),
    leaders: ['Aria Chen', 'Dietrich Voss', 'Priya Nair'], outcome: { kind: 'none' }, trajectory: [],
  };
  const row = exampleRow(example, new Map());
  assert.deepEqual(row.leaders.map(leader => leader.name), ['Aria Chen', 'Dietrich Voss']);
  assert.equal(row.leaderCount, 3);
  assert.equal(rowMatches(row, 'priya'), true);
  assert.equal(rowMatches(row, 'nobody'), false);
});

test('an example leads its name with its own title, and its result line says whose population it draws', () => {
  const row = exampleRow({
    id: 'example-2', title: 'B Engineers Mars into Prosperity', scenarioName: 'Mars Genesis', createdAt: Date.parse('2026-11-18T18:10:00.000Z'),
    leaders: ['Aria Chen', 'Dietrich Voss'], turns: 6, costUSD: 0.35, outcome: { kind: 'verdict', name: 'Dietrich Voss' }, trajectory: [30, 34, 37],
  }, new Map());
  assert.equal(ownTitle(row), 'B Engineers Mars into Prosperity');
  assert.match(rowName(row), /^B Engineers Mars into Prosperity, Example run, Mars Genesis, Aria Chen and Dietrich Voss, 6 turns, /);
  assert.equal(resultName(row), 'Population of Aria Chen’s colony by turn, 3 points, from 30 to 37');
  // A title that is only the scenario's name is no title of the run's own.
  assert.equal(ownTitle({ title: 'Mars Genesis', scenario: 'Mars Genesis' }), undefined);
});

test('Sort by reads the date as newest or oldest first, and run time as longest or shortest first', () => {
  assert.equal(sortKeyWords('date', 'desc'), 'Newest first');
  assert.equal(sortKeyWords('date', 'asc'), 'Oldest first');
  assert.equal(sortKeyWords('runtime', 'desc'), 'Run time, longest first');
  assert.equal(sortWords('runtime', 'asc'), 'Run time, shortest first');
  assert.equal(sortKeyWords('cost', 'desc'), 'Cost, highest first');
});

test('the result line names the metric it draws: population for a run the engine makes, a forecast\'s metric, else Trajectory', () => {
  assert.equal(resultWord({ trajectoryMetric: 'population' }), 'Population');
  assert.equal(resultWord({ trajectoryMetric: 'morale' }), 'Morale');
  assert.equal(resultWord({ trajectoryMetric: 'food_reserve' }), 'Food reserve');
  assert.equal(resultWord({}), 'Trajectory');
  const run = {
    runKey: 'b-1', runIds: ['b-1-0'], leaderCount: 1, leaders: [{ runId: 'b-1-0', name: 'Aria Chen' }], scenarioId: 'mars-genesis',
    createdAt: '2026-12-08T09:14:00.000Z', outcome: { kind: 'none' as const }, trajectory: [0.5, 0.6],
  };
  // A turn loop's record from before the metric was kept drew population, which every turn loop records.
  assert.equal(resultWord(ownRow({ ...run, mode: 'turn-loop' }, new Map())), 'Population');
  assert.equal(resultWord(ownRow({ ...run, mode: 'batch-trajectory' }, new Map())), 'Trajectory');
  assert.equal(resultName(ownRow({ ...run, mode: 'batch-trajectory', trajectoryMetric: 'morale', trajectoryLeader: 'Aria Chen' }, new Map())), 'Morale of Aria Chen’s colony by turn, 2 points, from 0.5 to 0.6');
  // The line names whose colony it is only where the server says: the verdict's winner may not be whose line it is.
  const won = { ...run, outcome: { kind: 'verdict' as const, name: 'Dietrich Voss' } };
  assert.equal(resultName(ownRow(won, new Map())), 'Population by turn, 2 points, from 0.5 to 0.6');
  assert.equal(resultName(ownRow({ ...won, trajectoryLeader: 'Aria Chen' }, new Map())), 'Population of Aria Chen’s colony by turn, 2 points, from 0.5 to 0.6');
});

test('a digital twin\'s saved run is a row that says so, named by its subject and its change, and draws no line', () => {
  const row = savedRow({
    id: 'twin-1', createdAt: Date.parse('2026-12-08T09:14:00.000Z'), eventCount: 21, kind: 'digital-twin',
    twin: { subject: 'Maria Chen', intervention: 'Semaglutide' }, scenarioId: 't2d-glp1-protocol', scenarioName: 'T2D + GLP-1 Care',
    leaderA: 'Cautious Methodical Evaluator', turnCount: 2, totalCostUSD: 0.018, trajectory: [1, 1], launchKey: 'launch-1',
  }, new Map());
  // The key this browser's own copy of the run carries: a delete takes that copy by it.
  assert.equal(row.launchKey, 'launch-1');
  assert.equal(row.key, 'saved:twin-1');
  assert.deepEqual(row.twin, { subject: 'Maria Chen', intervention: 'Semaglutide' });
  assert.equal(ownTitle(row), 'Maria Chen, Semaglutide');
  // Population by turn says nothing of a run about one subject.
  assert.deepEqual(row.trajectory, []);
  assert.match(rowName(row), /^Maria Chen, Semaglutide, Digital twin, T2D \+ GLP-1 Care, Cautious Methodical Evaluator, 2 turns, /);
  // No judge compares a twin, so its row says nothing of a verdict; a Simulation's run with none says so.
  assert.equal(rowOutcome(row), '');
  assert.doesNotMatch(rowName(row), /verdict/i);
  assert.equal(rowOutcome({ outcome: { kind: 'none' } }), 'No verdict');
  // The search finds it by its subject, by its change and by its leader; the scenario filter by its world.
  assert.equal(rowMatches(row, 'maria'), true);
  assert.equal(rowMatches(row, 'semaglutide'), true);
  assert.equal(rowMatches(row, 'evaluator'), true);
  assert.equal(rowMatches(row, 'dietrich'), false);
  assert.equal(rowInScenario(row, 't2d-glp1-protocol', new Map()), true);
});

test('a twin\'s row that names neither its subject nor its change is still a twin\'s, titled by its scenario', () => {
  const row = savedRow({ id: 'twin-2', createdAt: 1, eventCount: 3, kind: 'digital-twin', scenarioName: 'T2D + GLP-1 Care' }, new Map());
  assert.deepEqual(row.twin, { subject: '', intervention: '' });
  assert.equal(ownTitle(row), undefined);
  assert.match(rowName(row), /^Digital twin, T2D \+ GLP-1 Care, /);
});

test('a twin run with no change is named by its subject and by that, and the search finds it by both', () => {
  const row = savedRow({ id: 'twin-3', createdAt: 1, eventCount: 3, kind: 'digital-twin', twin: { subject: 'Maria Chen', intervention: null }, baselineOf: 'twin-1', scenarioName: 'T2D + GLP-1 Care' }, new Map());
  assert.equal(ownTitle(row), 'Maria Chen, no change');
  assert.match(rowName(row), /^Maria Chen, no change, Digital twin, T2D \+ GLP-1 Care, /);
  assert.equal(rowMatches(row, 'no change'), true);
  assert.equal(rowMatches(row, 'semaglutide'), false);
});

test('each of a twin\'s two runs says the other one is kept, while the list holds both', () => {
  const twin = (links: { baseline?: string; baselineOf?: string }, intervention: string | null) => savedRow({
    id: 'twin-4', createdAt: 1, eventCount: 3, kind: 'digital-twin', twin: { subject: 'Maria Chen', intervention }, scenarioName: 'T2D + GLP-1 Care', ...links,
  }, new Map());
  assert.equal(rowOutcome(twin({ baseline: 'twin-5' }, 'Semaglutide')), 'Beside its run with no change');
  assert.equal(rowOutcome(twin({ baselineOf: 'twin-3' }, null)), 'Beside its run with the change');
  assert.match(rowName(twin({ baseline: 'twin-5' }, 'Semaglutide')), /, Beside its run with no change$/);
  assert.equal(rowOutcome(twin({}, 'Semaglutide')), '', 'the other one was deleted, or never ran');
});

test('a Simulation\'s saved run is no twin\'s, whatever names its row carries', () => {
  const row = savedRow({ id: 'replay-3', createdAt: 1, eventCount: 3, title: 'A title', twin: { subject: 'Maria Chen', intervention: 'Semaglutide' } }, new Map());
  assert.equal(row.twin, undefined);
  assert.equal(row.title, 'A title');
});

test('a run this browser keeps is a twin\'s when its results hold a twin\'s artifact', () => {
  const artifact = { subject: { id: 'patient-maria', name: 'Maria Chen' }, intervention: { id: 'glp1', name: 'Semaglutide' } };
  const kept = entry({
    summary: { actorNames: ['Cautious Methodical Evaluator'], turnCount: 2, eventCount: 18 },
    results: [{ leader: 'Cautious Methodical Evaluator', artifact }],
  });
  const row = browserRow(kept, new Map());
  assert.deepEqual(row.twin, { subject: 'Maria Chen', intervention: 'Semaglutide' });
  assert.equal(ownTitle(row), 'Maria Chen, Semaglutide');
  assert.match(rowName(row), /^Maria Chen, Semaglutide, Kept in this browser only, Digital twin, /);
  assert.equal(browserRow(entry({ results: [{ leader: 'Aria Chen', artifact: { metadata: { runId: 'r' } } }] }), new Map()).twin, undefined);
});
