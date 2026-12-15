import test from 'node:test';
import assert from 'node:assert/strict';

import { aliveOnlyHere, latestTurn } from './watch-grid.helpers.js';
import type { CellSnapshot, TurnSnapshot } from '../viz/viz-types';

const roster = (turn: number): TurnSnapshot => ({ turn, time: 2035 + turn, cells: [], population: 30, morale: 0.8, deaths: 0, births: 0 });

test('latestTurn: a fork resumed after turn 3 reads its own turn number, and no roster reads 0', () => {
  assert.equal(latestTurn([roster(4), roster(5)]), 5);
  assert.equal(latestTurn([]), 0);
  assert.equal(latestTurn(undefined), 0);
});

test('aliveOnlyHere: the people alive in one colony and dead in the other at the same turn, and no one the other never had', () => {
  const person = (agentId: string, alive: boolean): CellSnapshot => ({
    agentId, name: agentId, department: 'medical', role: 'doctor', rank: 'junior', alive, marsborn: false, psychScore: 0.5,
    childrenIds: [], featured: false, mood: 'neutral', shortTermMemory: [],
  });
  const here = { ...roster(3), cells: [person('both', true), person('kept', true), person('lost', false), person('born here', true)] };
  const there = { ...roster(3), cells: [person('both', true), person('kept', false), person('lost', true)] };
  assert.deepEqual([...aliveOnlyHere(here, there)], ['kept']);
  assert.deepEqual([...aliveOnlyHere(there, here)], ['lost']);
  // A colony a turn behind is not compared, and neither is one with no roster.
  assert.equal(aliveOnlyHere(here, { ...there, turn: 2 }).size, 0);
  assert.equal(aliveOnlyHere(here, undefined).size, 0);
});
