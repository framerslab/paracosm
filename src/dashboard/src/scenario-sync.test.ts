import test from 'node:test';
import assert from 'node:assert/strict';
import { emitLaunched, emitScenarioUpdated, subscribeLaunched, subscribeScenarioUpdates, type LaunchedRun } from './scenario-sync.js';

test('scenario sync subscribers are notified when a scenario update is emitted', () => {
  const target = new EventTarget();
  let count = 0;

  const unsubscribe = subscribeScenarioUpdates(target, () => {
    count++;
  });

  emitScenarioUpdated(target);
  assert.equal(count, 1);

  unsubscribe();
  emitScenarioUpdated(target);
  assert.equal(count, 1);
});

test('a launch tells the stream the run it opened and its visitor, and nothing else of the answer', () => {
  const target = new EventTarget();
  const heard: LaunchedRun[] = [];
  const unsubscribe = subscribeLaunched(target, launch => { heard.push(launch); });

  const answer = { redirect: '/sim', visitorId: 'visitor-b', runKey: 'run-1', runToken: 'a'.repeat(43) };
  emitLaunched(target, answer);
  emitLaunched(target, { visitorId: 'visitor-b' });
  for (const visitorId of [undefined, '', 7]) emitLaunched(target, { visitorId, runKey: 'run-2' });
  assert.deepEqual(heard, [{ visitorId: 'visitor-b', runKey: 'run-1' }, { visitorId: 'visitor-b' }]);

  unsubscribe();
  emitLaunched(target, answer);
  assert.equal(heard.length, 2);
});
