/** The Library's offline words, and the few answers it keeps to show a run read before. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { inactiveKeysWords, keepLast, offlineName } from './offline.js';

test('a control says it is inactive in its name only while offline', () => {
  assert.equal(offlineName('Next page', true), 'Next page');
  assert.equal(offlineName('Next page', false), 'Next page, inactive while offline');
});

test('the panel names its inactive keys in one sentence', () => {
  assert.equal(inactiveKeysWords(['Compare', 'Replay', 'Export', 'Delete']), 'Compare, Replay, Export and Delete are inactive while offline.');
  assert.equal(inactiveKeysWords(['Compare', 'Delete']), 'Compare and Delete are inactive while offline.');
  assert.equal(inactiveKeysWords(['Compare']), 'Compare is inactive while offline.');
});

test('the last answers are kept, the oldest let go first, and one read again is the newest', () => {
  const kept = new Map<string, number>();
  for (const [key, value] of [['a', 1], ['b', 2], ['a', 3], ['c', 4]] as const) keepLast(kept, key, value, 2);
  assert.deepEqual([...kept], [['a', 3], ['c', 4]]);
});
