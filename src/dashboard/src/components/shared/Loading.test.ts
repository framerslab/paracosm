/**
 * The loading rule's timers: a phase's timer never fires before the phase
 * is due, whatever fraction of a millisecond the load has already waited.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOAD_STALL_MS, phaseDelay, PLACEHOLDER_DELAY_MS } from './Loading.js';

test('a phase is due when its timer fires, though a browser drops the fraction of a delay', () => {
  for (const at of [PLACEHOLDER_DELAY_MS, LOAD_STALL_MS]) {
    for (const elapsed of [0, 0.1, 0.4, 0.5, 0.9, 1.3, 399.6]) {
      const fires = elapsed + Math.trunc(phaseDelay(at, elapsed));
      assert.ok(fires >= at, `${at} ms, after ${elapsed} ms: fires at ${fires}`);
      assert.ok(fires - at <= 2, `${at} ms, after ${elapsed} ms: no more than 2 ms late`);
    }
  }
});
