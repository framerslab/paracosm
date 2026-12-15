import test from 'node:test';
import assert from 'node:assert/strict';
import { timeInUnit, turnTime } from './turnTime.js';

test('a turn says its time in the scenario\'s own unit, and nothing where the time is the turn\'s number', () => {
  assert.equal(turnTime(1, 2043, 'year'), 'Year 2043');
  assert.equal(turnTime(2, 3, 'day'), 'Day 3');
  // A compiled what-if that counts its time by the turn, with a unit and without.
  assert.equal(turnTime(2, 2, 'month'), undefined);
  assert.equal(turnTime(2, 2, undefined), undefined);
  assert.equal(turnTime(2, undefined, 'year'), undefined);
});

test('a scenario that names no unit says the bare time, never the placeholder an artifact holds for it', () => {
  assert.equal(turnTime(1, 2043, undefined), '2043');
  assert.equal(turnTime(1, 2043, 'time'), '2043');
  assert.equal(timeInUnit(2059, 'year'), 'Year 2059');
});
