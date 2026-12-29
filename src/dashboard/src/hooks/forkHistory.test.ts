/** Whose run a fork is, read from the frames its runner writes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { forkLeader } from './forkHistory';
import type { SimEvent } from './useSSE';

const status = (data: Record<string, unknown>) => ({ type: 'status', leader: '', data }) as unknown as SimEvent;

test('the newest fork names its leader, and a run that is none has nobody to name', () => {
  const pair = [status({ phase: 'parallel', actors: [{ name: 'Mira Sol' }, { name: 'Theo Reyes' }] })];
  const fork = (name: string) => [status({ phase: 'starting', fork: true }), status({ phase: 'fork-running', leader: { name }, atTurn: 2 })];
  assert.equal(forkLeader(pair), null);
  assert.equal(forkLeader([...pair, ...fork('Mira Sol')]), 'Mira Sol');
  assert.equal(forkLeader([...pair, ...fork('Mira Sol'), ...fork('Ada Kern')]), 'Ada Kern');
  // It has started, and its leader is not named yet.
  assert.equal(forkLeader([...pair, status({ phase: 'starting', fork: true })]), null);
});
