import test from 'node:test';
import assert from 'node:assert/strict';
import { ECONOMICS_PROFILE_OPTIONS } from './economicsProfiles.js';

test('economics profile options stay ordered from cheapest to most expensive', () => {
  assert.deepEqual(
    ECONOMICS_PROFILE_OPTIONS.map(option => option.value),
    ['economy', 'balanced', 'quality', 'deterministic_first'],
  );
});
