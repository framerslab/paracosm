/** The count that keeps a long saved run from reading as stalled while it comes in. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARRIVAL_STEP_MS, createArrivals } from './feedArrivals.js';

test('frames that come together count once, frames that keep coming count on, and a quiet line counts nothing', () => {
  let now = 0;
  const arrivals = createArrivals(() => now);
  let told = 0;
  const leave = arrivals.subscribe(() => { told += 1; });
  assert.equal(arrivals.count(), 0);
  arrivals.note();
  arrivals.note();
  now = ARRIVAL_STEP_MS - 1;
  arrivals.note();
  assert.deepEqual([arrivals.count(), told], [1, 1]);
  now = ARRIVAL_STEP_MS;
  arrivals.note();
  assert.deepEqual([arrivals.count(), told], [2, 2]);
  leave();
  now = 3 * ARRIVAL_STEP_MS;
  arrivals.note();
  assert.deepEqual([arrivals.count(), told], [3, 2], 'one that has left is told nothing');
});
