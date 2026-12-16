import test from 'node:test';
import assert from 'node:assert/strict';
import { runPairSimulations } from '../../../src/cli/pair-runner.js';
import { normalizeSimulationConfig } from '../../../src/cli/sim-config.js';
import { lunarScenario } from '../../../src/engine/scenarios/index.js';
import { runSimulation } from '../../../src/runtime/orchestrator/index.js';
import { extractColonistMemories, extractRunTurns } from '../../../src/runtime/agents/chat-agents.js';
import { computeGameState } from '../../../src/dashboard/src/hooks/useGameState.js';
import type { SimEvent } from '../../../src/dashboard/src/hooks/useSSE.js';
import { pairTurnAt } from '../../../src/dashboard/src/components/sim/pair-turn.js';
import { computeTurnDiff } from '../../../src/dashboard/src/components/sim/turn-diff.js';
import { collectMetricSeries } from '../../../src/dashboard/src/components/reports/reports-shared.js';
import { withStubOpenAi } from '../helpers/stub-openai-transport.js';

test('Watch opens Lunar Arrival before the run\'s first model call. Replay, Reports and Chat keep one turn.', async () => {
  const config = normalizeSimulationConfig({
    actors: lunarScenario.presets[0].leaders.slice(0, 2), turns: 1, population: 30,
    provider: 'openai', apiKey: 'placeholder-key-for-a-test', liveSearch: false,
    economics: { profileId: 'deterministic_first' },
  }, lunarScenario);
  const frames: SimEvent[] = [];
  const lengths: number[] = [];
  let beforePicks: SimEvent[] | undefined;
  await withStubOpenAi(() => {
    // The first request of the run is the first leader's set-up call.
    beforePicks ??= frames.slice();
    return '{}';
  }, () => runPairSimulations(config, (event, data) => {
    if (event === 'status') frames.push({ type: 'status', leader: '', data: data as Record<string, unknown> });
    if (event === 'sim') frames.push(JSON.parse(JSON.stringify(data)));
  }, undefined, lunarScenario, artifact => {
    lengths.push(artifact.trajectory?.timepoints?.length ?? 0);
  }, {}, (leader, personnel, options) => runSimulation(leader, personnel, { ...options, writeOutputFile: false })));

  assert.ok(beforePicks, 'the stub received a request');
  const opening = pairTurnAt(computeGameState(beforePicks, false), 1);
  assert.equal(opening.time, config.startTime);
  assert.equal(opening.crises[0]?.sides.find(side => side?.crisis)?.crisis?.title, 'Lunar Arrival');
  assert.deepEqual(lengths, [1, 1]);
  const replay = computeGameState(frames, true);
  const recorded = computeGameState(frames.filter(frame => frame.data?.phase !== 'turn-opening'), true);
  // Reports and the run strip fold these same per-leader events in order.
  for (const id of replay.actorIds) {
    const rows = (state: typeof replay) => state.actors[id].events.map(({ type, turn, data }) => ({ type, turn, data }));
    assert.deepEqual(rows(replay), rows(recorded));
  }
  const [a, b] = replay.actorIds.map(id => replay.actors[id].events);
  assert.deepEqual([...computeTurnDiff(a, b).keys()], [1]);
  assert.equal(pairTurnAt(replay, 1).crises.length, 1);
  const population = collectMetricSeries(replay).find(series => series.id === 'population')!;
  for (const [index, name] of replay.actorIds.entries()) {
    const events = frames.filter(frame => frame.leader === name).map(frame => ({ ...frame, data: frame.data! }));
    const start = events.find(event => event.type === 'turn_start')!;
    assert.ok(events.some(event => event.type === 'promotion'));
    assert.equal(start.data.title, 'Lunar Arrival');
    assert.ok(start.data.metrics);
    assert.deepEqual(extractRunTurns(events), [{ turn: 1, time: config.startTime }]);
    const crises = extractColonistMemories('crew', events).filter(memory => memory.type === 'crisis');
    assert.deepEqual(crises.map(memory => memory.id), ['t1-crisis-1']);
    assert.match(crises[0].text, /Lunar Arrival/);
    const done = events.find(event => event.type === 'turn_done')!;
    assert.deepEqual(index ? population.b : population.a, [{ turn: 1, value: (done.data.metrics as { population: number }).population }]);
  }
});

test('a stop while choosing heads leaves no played turn or crisis for Chat', async () => {
  const controller = new AbortController();
  const leader = lunarScenario.presets[0].leaders[0];
  const frames: SimEvent[] = [{ type: 'status', leader: '', data: { phase: 'parallel', actors: [leader] } }];
  const scenario = { ...lunarScenario, hooks: { ...lunarScenario.hooks, getMilestoneEvent: () => null } };
  const artifact = await withStubOpenAi(request => {
    if (request.lastUser.includes('You must promote')) controller.abort('user_aborted');
    return '{}';
  }, () => runSimulation(leader, [], {
    scenario, maxTurns: 1, provider: 'openai', apiKey: 'placeholder-key-for-a-test',
    signal: controller.signal, writeOutputFile: false,
    onTurnOpening: opening => frames.push({ type: 'status', leader: '', data: { phase: 'turn-opening', leader: leader.name, opening } }),
    onEvent: event => frames.push(JSON.parse(JSON.stringify(event))),
  }));
  assert.equal(frames[1].data?.phase, 'turn-opening');
  const waiting = pairTurnAt(computeGameState(frames.slice(0, 2), false), 1);
  assert.equal(waiting.time, scenario.setup.defaultStartTime);
  assert.deepEqual(waiting.crises, []);
  assert.equal(frames.at(-1)?.type, 'sim_aborted');
  assert.equal(frames.at(-1)?.data?.completedTurns, 0);
  assert.equal(pairTurnAt(computeGameState(frames, false), 1).time, undefined);
  assert.equal(artifact.trajectory?.timepoints?.length ?? 0, 0);
  assert.ok(!frames.some(frame => frame.type === 'turn_start' || frame.type === 'turn_done'));
});

test('a provider failure during head selection withdraws the opening before the run rejects', async () => {
  const leader = lunarScenario.presets[0].leaders[0];
  const openings: Array<string | undefined | null> = [];
  const events: string[] = [];
  await withStubOpenAi(request => {
    if (request.lastUser.includes('You must promote')) throw new Error('Provider refused the promotion request');
    return '{}';
  }, () => assert.rejects(runSimulation(leader, [], {
    scenario: lunarScenario, maxTurns: 1, provider: 'openai', apiKey: 'placeholder-key-for-a-test',
    stayOnProvider: true, writeOutputFile: false,
    onTurnOpening: opening => openings.push(opening === null ? null : opening.title),
    onEvent: event => events.push(event.type),
  })));
  assert.deepEqual(openings, ['Lunar Arrival', null]);
  assert.ok(!events.includes('turn_start') && !events.includes('turn_done'));
});

test('a provider error that ends the run at its first call withdraws the opening', async () => {
  const leader = lunarScenario.presets[0].leaders[0];
  const openings: Array<string | undefined | null> = [];
  const events: string[] = [];
  await withStubOpenAi(() => { throw Object.assign(new Error('Incorrect API key provided: placeholder'), { status: 401 }); }, () =>
    runSimulation(leader, [], {
      scenario: lunarScenario, maxTurns: 1, provider: 'openai', apiKey: 'placeholder-key-for-a-test',
      stayOnProvider: true, writeOutputFile: false,
      onTurnOpening: opening => openings.push(opening === null ? null : opening.title),
      onEvent: event => events.push(event.type),
    }).catch(() => undefined));
  assert.equal(openings[0], 'Lunar Arrival');
  assert.ok(events.includes('provider_error'), `the run reports the provider error: ${events.join(', ')}`);
  assert.equal(openings.at(-1), null);
  assert.ok(!events.includes('turn_start'));
});
