/**
 * Pure-logic tests for useGameState's reducer. The hook wraps the
 * reducer in useMemo so tests import the extracted pure function
 * computeGameState directly, matching the dashboard's existing test
 * pattern (see useRetryStats.test.ts).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { SimEvent } from './useSSE';
import {
  computeGameState,
  getActorColorVar,
  type MetricsState,
} from './useGameState';

const baseMetrics: MetricsState = {
  population: 100, morale: 0.8, foodMonthsReserve: 12, waterLitersPerDay: 800,
  powerKw: 400, infrastructureModules: 3, lifeSupportCapacity: 120, scienceOutput: 0,
};

const mkTurnStart = (
  leader: string,
  turn: number,
  extras: Partial<MetricsState> = {},
): SimEvent => ({
  type: 'turn_start',
  leader,
  turn,
  data: {
    turn,
    time: 2035,
    title: `Turn ${turn} event`,
    metrics: { ...baseMetrics, ...extras },
  },
});

test('computeGameState: initial state has empty leaders map + empty actorIds', () => {
  const state = computeGameState([], false);
  assert.deepEqual(state.actors, {});
  assert.deepEqual(state.actorIds, []);
  assert.equal(state.turn, 0);
  assert.equal(state.isRunning, false);
  assert.equal(state.isComplete, false);
});

test('computeGameState: first turn_start for Alice appends her to actorIds', () => {
  const state = computeGameState([mkTurnStart('Alice', 1)], false);
  assert.deepEqual(state.actorIds, ['Alice']);
  assert.ok(state.actors.Alice, 'Alice has a state entry');
  assert.equal(state.actors.Alice.metrics?.population, 100);
});

test('computeGameState: second leader appended in launch order', () => {
  const events = [mkTurnStart('Alice', 1), mkTurnStart('Bob', 1)];
  const state = computeGameState(events, false);
  assert.deepEqual(state.actorIds, ['Alice', 'Bob']);
});

test('computeGameState: Bob arriving first preserves launch order (Bob at index 0)', () => {
  const events = [mkTurnStart('Bob', 1), mkTurnStart('Alice', 1)];
  const state = computeGameState(events, false);
  assert.deepEqual(state.actorIds, ['Bob', 'Alice'], 'launch order preserved');
});

test('computeGameState: third+ leader no longer capped at 2 (future arena-ready)', () => {
  const events = [
    mkTurnStart('Alice', 1),
    mkTurnStart('Bob', 1),
    mkTurnStart('Cleo', 1),
  ];
  const state = computeGameState(events, false);
  assert.deepEqual(state.actorIds, ['Alice', 'Bob', 'Cleo']);
  assert.ok(state.actors.Cleo, 'third leader stored (old hook dropped events beyond slot 2)');
});

test('computeGameState: events for an existing leader update that leader only', () => {
  const events = [
    mkTurnStart('Alice', 1, { population: 100 }),
    mkTurnStart('Alice', 2, { population: 95 }),
    mkTurnStart('Bob', 1, { population: 80 }),
  ];
  const state = computeGameState(events, false);
  assert.equal(state.actors.Alice.metrics?.population, 95, 'Alice updated');
  assert.equal(state.actors.Bob.metrics?.population, 80, 'Bob independent');
});

test('computeGameState: isComplete flag propagates', () => {
  const state = computeGameState([mkTurnStart('Alice', 1)], true);
  assert.equal(state.isComplete, true);
});

test('computeGameState: status phase=parallel with 2 actors populates both', () => {
  const statusEvent: SimEvent = {
    type: 'status',
    leader: '',
    data: {
      phase: 'parallel',
      maxTurns: 3,
      actors: [
        { name: 'Alice', archetype: 'Pragmatist', unit: 'Alpha', hexaco: {} },
        { name: 'Bob', archetype: 'Visionary', unit: 'Beta', hexaco: {} },
      ],
    },
  };
  const state = computeGameState([statusEvent], false);
  assert.equal(state.maxTurns, 3);
  assert.deepEqual(state.actorIds, ['Alice', 'Bob']);
  assert.equal(state.actors.Alice.leader?.name, 'Alice');
  assert.equal(state.actors.Bob.leader?.name, 'Bob');
});

test('computeGameState: sim_aborted in events forces isRunning=false even with parallel status', () => {
  const statusEvent: SimEvent = {
    type: 'status',
    leader: '',
    data: {
      phase: 'parallel',
      actors: [{ name: 'Alice', archetype: 'P', unit: 'A', hexaco: {} }],
    },
  };
  const abortEvent: SimEvent = {
    type: 'sim_aborted',
    leader: 'Alice',
    data: { reason: 'disconnect', turn: 1 },
  };
  const state = computeGameState([statusEvent, abortEvent], false);
  assert.equal(state.isRunning, false, 'abort overrides status-parallel-driven isRunning=true');
});

test('computeGameState: a fork runs on as its own run over the stop of the recording it branched from', () => {
  // A reopened recording that holds a stop (a reader's Stop, a provider
  // error, a server restart), then a fork of it. The page keeps the
  // recording's events as the fork's history; the fork's own events start
  // at the fork runner's first frame, a status with fork: true.
  const history: SimEvent[] = [
    { type: 'status', leader: '', data: { phase: 'parallel', actors: [
      { name: 'Alice', archetype: 'P', unit: 'A', hexaco: {} },
      { name: 'Bob', archetype: 'V', unit: 'B', hexaco: {} },
    ] } },
    { type: 'turn_done', leader: 'Alice', data: { turn: 1, time: 1, metrics: {} } },
    { type: 'sim_aborted', leader: '', data: { reason: 'user_aborted', completedTurns: 1 } },
  ];
  const forkStart: SimEvent[] = [
    { type: 'status', leader: '', data: { phase: 'starting', maxTurns: 3, fork: true } },
    { type: 'status', leader: '', data: { phase: 'fork-running', leader: { name: 'Alice', archetype: 'P', unit: 'A', hexaco: {} }, parentRunId: 'parent', atTurn: 1 } },
  ];
  const fork = computeGameState([...history, ...forkStart], false);
  assert.equal(fork.isAborted, false, 'the stop in the history is the recording’s, not the fork’s');
  assert.equal(fork.isRunning, true, 'the fork runs');

  // A stop of the fork's own is the fork's.
  const stopped = computeGameState([...history, ...forkStart,
    { type: 'sim_aborted', leader: 'Alice', data: { reason: 'user_aborted', completedTurns: 2 } }], true);
  assert.equal(stopped.isAborted, true);
  assert.equal(stopped.isRunning, false);

  // A recording whose file holds no `parallel` frame: the fork's own
  // `fork-running` frame is what says it runs.
  const bare = computeGameState([...history.slice(1), ...forkStart], false);
  assert.equal(bare.isRunning, true, 'the fork runs on its own fork-running frame');
});

test('computeGameState: a fork starts clear of the decisions left pending in the recording it branched from', () => {
  // Bob had decided and was waiting on his outcome when the recording
  // stopped. The reader forks Alice: Bob's decision never resolves in the
  // fork, so the fork's first frame ends it, while a decision Alice makes in
  // the fork stays pending until its outcome.
  const history: SimEvent[] = [
    { type: 'status', leader: '', data: { phase: 'parallel', actors: [
      { name: 'Alice', archetype: 'P', unit: 'A', hexaco: {} },
      { name: 'Bob', archetype: 'V', unit: 'B', hexaco: {} },
    ] } },
    { type: 'decision_made', leader: 'Bob', data: { decision: 'Y', rationale: 'r', reasoning: 'c', selectedPolicies: ['p'] } },
    { type: 'sim_aborted', leader: '', data: { reason: 'user_aborted', completedTurns: 1 } },
  ];
  const forkStart: SimEvent[] = [
    { type: 'status', leader: '', data: { phase: 'starting', maxTurns: 3, fork: true } },
    { type: 'status', leader: '', data: { phase: 'fork-running', leader: { name: 'Alice', archetype: 'P', unit: 'A', hexaco: {} }, parentRunId: 'parent', atTurn: 1 } },
  ];
  const fork = computeGameState([...history, ...forkStart], false);
  assert.equal(fork.isRunning, true, 'the fork runs');
  assert.equal(fork.actors.Bob.pendingDecision, '', 'Bob’s pending decision ended with the recording');
  assert.equal(fork.actors.Bob.pendingRationale, '');
  assert.equal(fork.actors.Bob.pendingReasoning, '');
  assert.deepEqual(fork.actors.Bob.pendingPolicies, []);

  const deciding = computeGameState([...history, ...forkStart,
    { type: 'decision_made', leader: 'Alice', data: { decision: 'X', rationale: 'q', reasoning: '', selectedPolicies: [] } }], false);
  assert.equal(deciding.actors.Alice.pendingDecision, 'X', 'the fork’s own decision stays pending until its outcome');
  assert.equal(deciding.actors.Bob.pendingDecision, '', 'the recording’s stays ended');
});

test('getActorColorVar: 8-slot palette + wrapping past slot 7', () => {
  // The cohort palette extends beyond the original A/B pair. Slots are:
  //   0:vis, 1:eng, 2:rust, 3:green, 4:violet, 5:coral, 6:sky, 7:olive
  // Past slot 7 the index wraps via modulo so 8 -> 0, 15 -> 7.
  assert.equal(getActorColorVar(0), 'var(--vis)');
  assert.equal(getActorColorVar(1), 'var(--eng)');
  assert.equal(getActorColorVar(2), 'var(--rust)');
  assert.equal(getActorColorVar(3), 'var(--green)');
  assert.equal(getActorColorVar(7), 'var(--olive)');
  assert.equal(getActorColorVar(8), 'var(--vis)', 'wraps to slot 0 after slot 7');
  assert.equal(getActorColorVar(15), 'var(--olive)', 'wraps to slot 7 at index 15');
});

test('computeGameState: outcome event clears pendingDecision (DECIDING chip drops)', () => {
  const decisionEvent: SimEvent = {
    type: 'decision_made',
    leader: 'Alice',
    data: { decision: 'seal_breach', rationale: 'safety first', reasoning: 'CoT', selectedPolicies: [] },
  };
  const outcomeEvent: SimEvent = {
    type: 'outcome',
    leader: 'Alice',
    data: { turn: 1, time: 2035, outcome: 'success', category: 'engineering' },
  };
  const state = computeGameState([decisionEvent, outcomeEvent], false);
  assert.equal(state.actors.Alice.pendingDecision, '', 'pending cleared after outcome');
  assert.equal(state.actors.Alice.decisions, 1, 'decision counted');
  assert.deepEqual(state.actors.Alice.events.map(event => event.type), ['outcome'], 'playback holds the folded outcome only');
  assert.equal(state.actors.Alice.events[0].data._decision, 'seal_breach', 'an older untimed decision still joins its outcome');
});

test('computeGameState: turn_start clears stale pendingDecision from a prior turn', () => {
  // Simulates the failure mode: orchestrator emitted decision_made but the
  // event-loop catch block ran (provider/schema error) so no outcome fired.
  // Next turn_start MUST reset the slot or DECIDING pins forever.
  const decisionEvent: SimEvent = {
    type: 'decision_made',
    leader: 'Alice',
    data: { decision: 'half_measure', rationale: 'unsure', reasoning: '', selectedPolicies: [] },
  };
  const nextTurn: SimEvent = {
    type: 'turn_start',
    leader: 'Alice',
    turn: 2,
    data: { turn: 2, time: 2036, title: 'Next event', metrics: { ...baseMetrics } },
  };
  const state = computeGameState([decisionEvent, nextTurn], false);
  assert.equal(state.actors.Alice.pendingDecision, '', 'stale pending cleared on new turn');
});

test('computeGameState: terminal state (isComplete) clears every actor\'s lingering pendingDecision', () => {
  // Simulates the user-reported bug: 8-actor cohort run finishes, but the
  // last turn errored mid-event-loop for 2 actors. Their pendingDecision
  // is still set when isComplete=true. The reconciliation pass must clear
  // everyone so the cards don't render DECIDING into a finished run.
  const decideAlice: SimEvent = { type: 'decision_made', leader: 'Alice', data: { decision: 'X', rationale: '', reasoning: '', selectedPolicies: [] } };
  const decideBob: SimEvent = { type: 'decision_made', leader: 'Bob', data: { decision: 'Y', rationale: '', reasoning: '', selectedPolicies: [] } };
  const outcomeAlice: SimEvent = { type: 'outcome', leader: 'Alice', data: { turn: 6, time: 2040, outcome: 'success', category: 'engineering' } };
  // Bob never gets outcome — his pendingDecision lingers.
  const state = computeGameState([decideAlice, decideBob, outcomeAlice], /* isComplete */ true);
  assert.equal(state.actors.Alice.pendingDecision, '', 'Alice cleared via outcome');
  assert.equal(state.actors.Bob.pendingDecision, '', 'Bob cleared via isComplete reconciliation');
});

test("computeGameState: each leader keeps the orders and trait profile its run's opening roster records", () => {
  const status: SimEvent = {
    type: 'status',
    leader: '',
    data: {
      phase: 'parallel',
      actors: [
        { name: 'Alice', archetype: 'Pragmatist', unit: 'Alpha', hexaco: { openness: 0.4 }, instructions: 'You are Alice. Ration the water.' },
        { name: 'Bob', archetype: 'Optimizer', unit: 'Beta', traitProfile: { modelId: 'ai-agent', traits: { exploration: 0.8 } } },
      ],
    },
  };
  const state = computeGameState([status], false);
  assert.equal(state.actors.Alice.leader?.instructions, 'You are Alice. Ration the water.');
  assert.deepEqual(state.actors.Bob.leader?.traitProfile, { modelId: 'ai-agent', traits: { exploration: 0.8 } });
});

test("computeGameState: a leader the opening roster gives no orders takes those its result's artifact records", () => {
  const status: SimEvent = {
    type: 'status',
    leader: '',
    data: { phase: 'parallel', actors: [{ name: 'Alice', archetype: 'Pragmatist', unit: 'Alpha', hexaco: { openness: 0.4 } }] },
  };
  const results = [{
    leader: 'pragmatist',
    artifact: { scenarioExtensions: { paracosmInternal: { leader: {
      name: 'Alice', instructions: 'You are Alice. Ration the water.',
      traitProfile: { modelId: 'hexaco', traits: { openness: 0.4 } },
    } } } },
  }];
  const state = computeGameState([status], true, results);
  assert.equal(state.actors.Alice.leader?.instructions, 'You are Alice. Ration the water.');
  assert.deepEqual(state.actors.Alice.leader?.traitProfile, { modelId: 'hexaco', traits: { openness: 0.4 } });
  // The roster's own orders stand over the artifact's.
  const recorded = structuredClone(status);
  (recorded.data!.actors as Array<Record<string, unknown>>)[0].instructions = 'You are Alice. Build the dome.';
  assert.equal(computeGameState([recorded], true, results).actors.Alice.leader?.instructions, 'You are Alice. Build the dome.');
});

test("computeGameState: a fork's own leader, with its orders and scores, stands from the fork's first frame", () => {
  const history: SimEvent[] = [
    { type: 'status', leader: '', data: { phase: 'parallel', actors: [{ name: 'Alice', archetype: 'P', unit: 'A', hexaco: { openness: 0.4 } }] } },
  ];
  const forkOf = (leader: Record<string, unknown>): SimEvent[] => [
    { type: 'status', leader: '', data: { phase: 'starting', maxTurns: 3, fork: true } },
    { type: 'status', leader: '', data: { phase: 'fork-running', leader, parentRunId: 'parent', atTurn: 1 } },
  ];
  // A fork led by another leader names them, their orders and their trait profile.
  const carol = computeGameState([...history, ...forkOf({
    name: 'Carol', archetype: 'Q', unit: 'Forked Branch', instructions: 'You are Carol. Hold the reserve.',
    traitProfile: { modelId: 'ai-agent', traits: { exploration: 0.2 } },
  })], false);
  assert.equal(carol.actors.Carol?.leader?.instructions, 'You are Carol. Hold the reserve.');
  assert.deepEqual(carol.actors.Carol?.leader?.traitProfile, { modelId: 'ai-agent', traits: { exploration: 0.2 } });
  assert.equal(carol.actors.Alice.leader?.instructions, undefined, "the recording's leader keeps its own record");
  // A fork of the same leader takes the orders its frame carries, keeping what the recording named.
  const alice = computeGameState([...history, ...forkOf({ name: 'Alice', archetype: 'P', unit: 'Forked Branch', hexaco: { openness: 0.4 }, instructions: 'You are Alice. Ration the water.' })], false);
  assert.equal(alice.actors.Alice.leader?.instructions, 'You are Alice. Ration the water.');
  assert.deepEqual(alice.actors.Alice.leader?.hexaco, { openness: 0.4 });
});

test("computeGameState: a fork's leader with no orders or trait profile shows none of the recording's", () => {
  const events: SimEvent[] = [
    { type: 'status', leader: '', data: { phase: 'parallel', actors: [{
      name: 'Alice', archetype: 'P', unit: 'A', hexaco: { openness: 0.4 },
      instructions: 'You are Alice. Build the dome.', traitProfile: { modelId: 'ai-agent', traits: { exploration: 0.2 } },
    }] } },
    { type: 'status', leader: '', data: { phase: 'starting', maxTurns: 3, fork: true } },
    { type: 'status', leader: '', data: { phase: 'fork-running', leader: { name: 'Alice', archetype: 'P', unit: 'Forked Branch', hexaco: { openness: 0.9 } }, parentRunId: 'parent', atTurn: 1 } },
  ];
  // The forked-from run's result comes under the same name.
  const results = [{
    leader: 'Alice',
    artifact: { scenarioExtensions: { paracosmInternal: { leader: {
      name: 'Alice', instructions: 'You are Alice. Build the dome.', traitProfile: { modelId: 'ai-agent', traits: { exploration: 0.2 } },
    } } } },
  }];
  const leader = computeGameState(events, true, results).actors.Alice.leader;
  assert.equal(leader?.instructions, undefined);
  assert.equal(leader?.traitProfile, undefined);
  assert.deepEqual(leader?.hexaco, { openness: 0.9 });
});

test('computeGameState: the verdict joins the run\'s cost as a stage of its own, and no leader\'s', () => {
  const spent = (leader: string, departments: number, judge: number): SimEvent => ({
    type: 'turn_done', leader, turn: 1,
    data: {
      turn: 1,
      _cost: {
        totalTokens: 1_000, totalCostUSD: departments + judge, llmCalls: 4,
        breakdown: {
          departments: { totalTokens: 800, totalCostUSD: departments, calls: 3 },
          judge: { totalTokens: 200, totalCostUSD: judge, calls: 1 },
        },
      },
    },
  });
  const events = [spent('Alice', 0.2, 0.01), spent('Bob', 0.3, 0.02)];
  const verdict = {
    winner: 'A', _cost: { totalTokens: 500, totalCostUSD: 0.05, llmCalls: 1, breakdown: { verdict: { totalTokens: 500, totalCostUSD: 0.05, calls: 1 } } },
  };
  const { cost, costByActor } = computeGameState(events, true, [], verdict);
  assert.equal(cost.totalCostUSD, 0.58);
  assert.equal(cost.totalTokens, 2_500);
  assert.equal(cost.llmCalls, 9);
  assert.deepEqual(Object.fromEntries(Object.entries(cost.breakdown ?? {}).map(([stage, spend]) => [stage, spend.totalCostUSD])),
    { departments: 0.5, judge: 0.03, verdict: 0.05 });
  assert.deepEqual(Object.values(costByActor).map(leader => leader.totalCostUSD), [0.2 + 0.01, 0.3 + 0.02]);

  // A run saved before the verdict was counted reads as it did, and says nothing of the verdict's cost.
  const older = computeGameState(events, true, [], { winner: 'A' });
  assert.equal(older.cost.totalCostUSD, 0.53);
  assert.equal(older.cost.breakdown?.verdict, undefined);
  assert.equal(computeGameState(events, true, [], null).cost.totalCostUSD, 0.53);
});
