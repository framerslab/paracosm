/** The count that keeps a long saved run from reading as stalled while it comes in. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARRIVAL_STEP_MS, createArrivals } from './feedArrivals.js';

test('frames that come together count once, frames that keep coming count on, and a quiet line counts nothing', () => {
  let now = 0;
  const waiting: Array<{ step: () => void; ms: number }> = [];
  const arrivals = createArrivals(() => now, (step, ms) => { waiting.push({ step, ms }); });
  let told = 0;
  const leave = arrivals.subscribe(() => { told += 1; });
  assert.equal(arrivals.count(), 0);
  arrivals.note();
  assert.deepEqual([arrivals.count(), told], [1, 1]);
  now = ARRIVAL_STEP_MS - 100;
  arrivals.note();
  arrivals.note();
  assert.deepEqual([arrivals.count(), told], [1, 1]);
  assert.deepEqual(waiting.map(({ ms }) => ms), [100], 'the frames of one stretch wait for one step');
  now = ARRIVAL_STEP_MS;
  waiting.pop()!.step();
  assert.deepEqual([arrivals.count(), told], [2, 2], 'a view counts on from the last frame, not from the step before it');
  now = 3 * ARRIVAL_STEP_MS;
  assert.equal(arrivals.count(), 2);
  leave();
  arrivals.note();
  assert.deepEqual([arrivals.count(), told], [3, 2], 'one that has left is told nothing');
  assert.deepEqual(waiting, []);
});

test('a step owed to a run the page has left is not taken, and the next run counts from its own first frame', () => {
  let now = 0;
  const waiting: Array<() => void> = [];
  const arrivals = createArrivals(() => now, step => { waiting.push(step); });
  arrivals.note();
  now = 1_000;
  arrivals.note();
  arrivals.forget();
  waiting.pop()!();
  assert.equal(arrivals.count(), 1);
  arrivals.note();
  assert.equal(arrivals.count(), 2);
});
