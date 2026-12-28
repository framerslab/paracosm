/**
 * A digital twin's run turn by turn: what each turn holds, from the run's
 * events and from its record, and why a run failed in words.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGameState } from '../../hooks/useGameState.js';
import type { SimEvent } from '../../hooks/useSSE.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { failureCause, failureLine, providerFailure } from './twinFailure.js';
import { arrivedTurns, twinAbout, twinTurnAt } from './twinTurns.js';
import { clockText, keyWords, twinTitle } from './twinWords.js';

const LEADER = 'Evaluator';
const event = (type: string, data: Record<string, unknown>): SimEvent => ({ type, leader: LEADER, data }) as SimEvent;

/** One whole turn, then a second one that has opened and is being read. */
const running = computeGameState([
  event('turn_start', { turn: 1, time: 1, title: 'Week 4 labs', crisis: 'Labs are in.', metrics: {} }),
  event('event_start', { turn: 1, time: 1, eventIndex: 0, totalEvents: 1, title: 'Week 4 labs', description: 'Labs are in.', category: 'clinical', aiWrittenFields: ['description'] }),
  event('specialist_start', { turn: 1, time: 1, department: 'endocrinology', eventIndex: 0 }),
  event('specialist_done', { turn: 1, time: 1, department: 'endocrinology', eventIndex: 0, summary: 'endocrinology report: HbA1c is falling.', citations: 2, forgedTools: [] }),
  event('decision_made', { turn: 1, time: 1, eventIndex: 0, decision: 'Hold the dose.', rationale: 'Labs are improving.', reasoning: 'Step by step.', selectedPolicies: ['Check in weekly.'] }),
  event('outcome', { turn: 1, time: 1, eventIndex: 0, outcome: 'conservative_success' }),
  event('turn_done', { turn: 1, time: 1, metrics: { hba1c: 7.7 } }),
  event('turn_start', { turn: 2, time: 3, title: 'Director generating...', metrics: {} }),
  event('event_start', { turn: 2, time: 3, eventIndex: 0, totalEvents: 1, title: 'Week 8 labs', description: 'More labs.', category: 'clinical' }),
  event('specialist_start', { turn: 2, time: 3, department: 'nutrition', eventIndex: 0 }),
], false);

const record = {
  metadata: { scenario: { id: 'corporate-quarterly', name: 'Q-Scope Corp' } },
  subject: { id: 'lab', name: 'Atlas Lab' },
  intervention: { id: 'delay', name: '90-day release delay', description: 'Hold the release.' },
  trajectory: { timeUnit: { singular: 'quarter', plural: 'quarters' }, timepoints: [1, 2].map((time) => ({ time, label: `Quarter ${time}`, worldSnapshot: { metrics: { morale: 0.7 } } })) },
  decisions: [
    { time: 1, actor: 'Marin Kade', choice: 'Delay the launch.', rationale: 'The audit is open.', aiWrittenFields: ['choice'], outcome: 'risky_success' },
    { time: 2, actor: 'Marin Kade', choice: 'Ship it.' },
  ],
} as unknown as RunArtifact;

test('a turn holds what happened, what the departments read and what was decided, each of its own turn', () => {
  assert.deepEqual(arrivedTurns(running, null), [1, 2]);
  const first = twinTurnAt(running, null, 1);
  assert.equal(first.closed, true);
  const [one] = first.happenings;
  assert.deepEqual([one.title, one.description], [{ text: 'Week 4 labs', authored: false }, { text: 'Labs are in.', authored: true }]);
  assert.deepEqual(one.reads, [{ department: 'endocrinology', report: { text: 'HbA1c is falling.', authored: true }, sources: 2 }]);
  assert.equal(one.decision?.choice.text, 'Hold the dose.');
  assert.equal(one.decision?.reason?.text, 'Labs are improving.');
  assert.deepEqual(one.decision?.policies.map((policy) => policy.text), ['Check in weekly.']);
  assert.equal(one.decision?.outcome, 'conservative_success');

  const second = twinTurnAt(running, null, 2);
  assert.equal(second.closed, false);
  assert.equal(second.time, 3);
  assert.equal(second.happenings[0].decision, undefined);
  assert.equal(second.happenings[0].lost, false, 'a decision on its way is not a lost one');
  assert.deepEqual(second.happenings[0].reads, [{ department: 'nutrition', sources: 0 }]);
  assert.ok(second.events.every((line) => line.turn === 2));
});

test('a run whose events the page holds none of reads its turns and its decisions from its record', () => {
  const none = computeGameState([], true);
  assert.deepEqual(arrivedTurns(none, record), [1, 2]);
  assert.deepEqual([1, 2].map((turn) => twinTurnAt(none, record, turn).happenings[0].decision?.choice), [
    { text: 'Delay the launch.', authored: true },
    { text: 'Ship it.', authored: true },
  ]);
  assert.equal(twinTurnAt(none, record, 1).happenings[0].decision?.outcome, 'risky_success');
  assert.deepEqual(arrivedTurns(none, { subject: {}, intervention: {} } as unknown as RunArtifact), []);
});

test('a turn of two events takes the decisions it lost from the record, each beside its own event', () => {
  const two = { ...record, decisions: [{ time: 1, choice: 'Delay the launch.' }, { time: 1, choice: 'Tell the board.' }] } as unknown as RunArtifact;
  const decided = (index: number, decision: string) => event('decision_made', { turn: 1, time: 1, eventIndex: index, decision, aiWrittenFields: ['decision'] });
  const opened = (index: number, title: string) => event('event_start', { turn: 1, time: 1, eventIndex: index, totalEvents: 2, title, category: 'market' });
  const read = (...events: SimEvent[]) => twinTurnAt(computeGameState(events, true), two, 1).happenings
    .map((one) => [one.title?.text, one.decision?.choice.text]);
  const [first, second] = [opened(0, 'An audit opens'), opened(1, 'A board call')];
  assert.deepEqual(read(first, decided(0, 'Delay it.'), second), [['An audit opens', 'Delay it.'], ['A board call', 'Tell the board.']], 'one of the two was lost');
  assert.deepEqual(read(second), [[undefined, 'Delay the launch.'], ['A board call', 'Tell the board.']], 'the first event was lost whole');
  assert.deepEqual(read(first, second), [['An audit opens', 'Delay the launch.'], ['A board call', 'Tell the board.']], 'both decisions were lost');
  // A record with one decision for two events says of neither whose it is.
  const one = { ...two, decisions: [{ time: 1, choice: 'Tell the board.' }] } as unknown as RunArtifact;
  assert.deepEqual(twinTurnAt(computeGameState([first, second], true), one, 1).happenings.map((each) => each.decision), [undefined, undefined]);
});

test('turns that stand at one time have a recorded decision each, or none where the record does not tell them apart', () => {
  const none = computeGameState([], true);
  const at = (decisions: string[]) => {
    const same = {
      ...record, trajectory: { timepoints: [1, 1].map((time) => ({ time, worldSnapshot: { metrics: { morale: 0.7 } } })) }, decisions: decisions.map((choice) => ({ time: 1, choice })),
    } as unknown as RunArtifact;
    return [1, 2].map((turn) => twinTurnAt(none, same, turn).happenings.map((one) => one.decision?.choice.text));
  };
  assert.deepEqual(at(['Hold.', 'Ship it.']), [['Hold.'], ['Ship it.']]);
  assert.deepEqual(at(['Hold.', 'Wait.', 'Ship it.']), [[], []]);
});

test('a twin is named by its record once there is one, and by what it was started with until then', () => {
  const inputs = {
    subject: { id: 'dana', name: 'Dana Okafor' },
    intervention: { id: 'setup', name: 'Three-step setup', description: '', run: { world: 'First Week With a Tool', worldId: 'product-first-week', decider: 'Rosa', turns: 3 } },
  };
  const started = twinAbout(inputs, null);
  assert.equal(twinTitle(started.names), 'Dana Okafor under Three-step setup');
  assert.deepEqual([started.world, started.decider, started.worldId], ['First Week With a Tool', 'Rosa', 'product-first-week']);
  const kept = twinAbout(null, record);
  assert.equal(twinTitle(kept.names), 'Atlas Lab under 90-day release delay');
  assert.deepEqual([kept.world, kept.decider, kept.worldId], ['Q-Scope Corp', 'Marin Kade', 'corporate-quarterly']);
  assert.equal(twinTitle(null), 'Digital twin');
  // The run of a subject with no change says so, from its start and from its record.
  const none = { ...inputs, intervention: { id: '', name: 'No change', description: '' } };
  assert.equal(twinTitle(twinAbout(none, null).names), 'Dana Okafor with no change');
  assert.equal(twinTitle(twinAbout(null, { ...record, intervention: undefined } as unknown as RunArtifact).names), 'Atlas Lab with no change');
});

test('a failure says its turn and its cause, and offers the same twin again only where that may work', () => {
  const refused = failureCause('Could not reach the server. Check your connection and press Start again.');
  assert.equal(failureLine({ opened: false, cause: refused }, 0), 'The run did not start: Could not reach the server.');
  assert.equal(failureLine({ opened: true, cause: failureCause('Intervention run failed: stub engine failed') }, 1), 'The run stopped at turn 1: stub engine failed.');
  assert.equal(failureLine({ opened: true, cause: failureCause('Intervention run failed:') }, 0), 'The run stopped before the first turn: the server gave no reason.');
  assert.equal(failureLine({ opened: true, cause: failureCause('The run with no change failed: stub engine failed') }, 1), 'The run stopped at turn 1: stub engine failed.');
  const silent = providerFailure({ kind: 'network', provider: 'openai' });
  assert.equal(failureLine({ opened: true, cause: silent.cause }, 2), 'The run stopped at turn 2: the model provider did not answer.');
  assert.deepEqual(['auth', 'quota', 'rate_limit', 'network'].map((kind) => providerFailure({ kind }).again), [false, false, true, true]);
});

test('keys, names and the clock read as words', () => {
  assert.deepEqual(['yearsWithT2D', 'foundedYear', 'hba1c', 'spec_gaming_rate', 'avgARPU_USD', 'sessions a week'].map(keyWords),
    ['Years with T2D', 'Founded year', 'HbA1c', 'Spec gaming rate', 'Avg ARPU USD', 'Sessions a week']);
  assert.deepEqual([0, 41, 725, 3_729].map(clockText), ['00:00', '00:41', '12:05', '1:02:09']);
});
