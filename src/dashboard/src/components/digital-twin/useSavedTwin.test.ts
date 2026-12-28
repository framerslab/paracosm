/**
 * A saved twin read whole from one read of its replay: its events and its
 * record, for the run that stands beside the one on screen.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGameState } from '../../hooks/useGameState.js';
import { arrivedTurns } from './twinTurns.js';
import { savedTwinOf } from './useSavedTwin.js';

const LEADER = 'Evaluator';
const frame = (event: string, data: unknown): string => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const sim = (type: string, turn: number, metrics: Record<string, number>) => frame('sim', { type, leader: LEADER, data: { turn, metrics } });
const artifact = { subject: { id: 'maria', name: 'Maria Chen' }, metadata: { runId: 'twin-2' } };
const opening = frame('active_scenario', { id: 't2d-glp1-protocol', kind: 'intervention' })
  + frame('status', { phase: 'parallel', maxTurns: 1, actors: [{ name: LEADER, archetype: 'The Evaluator' }] })
  + sim('turn_start', 1, { hba1c: 7.8 }) + sim('turn_done', 1, { hba1c: 7.9 });
const result = frame('result', { leader: LEADER, artifact }) + frame('complete', {});

test('one read of the replay gives the run\'s events and its record', () => {
  const twin = savedTwinOf(opening + result + frame('replay_done', {}));
  assert.deepEqual(twin?.artifact, artifact);
  assert.deepEqual(arrivedTurns(twin!.state, null), [1], 'the events themselves say which turns arrived');
  assert.deepEqual(twin!.state.actorIds, [LEADER]);
  assert.notDeepEqual(twin!.state, computeGameState([], true));
});

test('a replay cut before its last frame is no answer, and one with no twin in it is no twin', () => {
  assert.throws(() => savedTwinOf(opening), /before its last frame/);
  assert.equal(savedTwinOf(opening + frame('result', { leader: LEADER, artifact: { metadata: {} } }) + frame('replay_done', {})), null);
});
