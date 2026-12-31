import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LOAD_STALL_MS } from '../shared/Loading.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { LeaderWait, REPLAY_AND_FILE_LET_GO, REPLAY_LET_GO, RUN_FILE_STALLED, leaderReport } from './RunPanel.js';

(globalThis as { React?: unknown }).React = React;

test('a stalled leader offers a single Retry and another leader or attempt has its own wait', t => {
  let now = 10;
  t.mock.method(performance, 'now', () => now);
  const retry = t.mock.fn();
  const draw = (runId: string, attempt: number) =>
    renderToStaticMarkup(<LeaderWait runId={runId} attempt={attempt} retry={retry} />);
  assert.match(draw('first', 0), /library-run-leader-placeholder/);
  now += LOAD_STALL_MS;
  const stalled = draw('first', 0);
  assert.ok(stalled.includes(RUN_FILE_STALLED));
  assert.equal(stalled.match(/>Retry<\/button>/g)?.length, 1);
  assert.doesNotMatch(stalled, /library-run-leader-placeholder/);
  assert.equal(retry.mock.callCount(), 0, 'the wait itself never restarts the file');
  assert.match(draw('second', 0), /library-run-leader-placeholder/);
  assert.match(draw('first', 1), /library-run-leader-placeholder/);
});

test('only the leader whose file loaded can promise the report', () => {
  const failed = { runId: 'first', waiting: false, artifact: null, verdict: null };
  const read = { ...failed, artifact: {} as RunArtifact };
  const neutral = { ready: false, waiting: false, words: REPLAY_AND_FILE_LET_GO };
  assert.deepEqual(leaderReport('first', failed), neutral);
  assert.deepEqual(leaderReport('first', read), { ready: true, waiting: false, words: REPLAY_LET_GO });
  assert.deepEqual(leaderReport('second', read), { ...neutral, waiting: true });
  assert.deepEqual(leaderReport('second', { ...failed, runId: 'second' }), neutral);
  assert.deepEqual(leaderReport(undefined, read), neutral);
});
