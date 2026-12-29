import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CellSnapshot, TurnSnapshot } from '../viz/viz-types';
import { readFates } from './fates';

const cell = (agentId: string, name: string, alive: boolean): CellSnapshot => ({
  agentId, name, department: 'engineering', role: 'Engineer', rank: 'senior', alive, marsborn: false, psychScore: 0.5,
  childrenIds: [], featured: false, mood: 'neutral', shortTermMemory: [],
});
const roster = (turn: number, ...cells: CellSnapshot[]): TurnSnapshot => ({ turn, time: 2035 + turn, cells, population: cells.length, morale: 0.5, deaths: 0, births: 0 });

test('people alive in one colony and dead in the other, in the order they died', () => {
  const first = [
    roster(1, cell('a', 'Amara Osei', true), cell('b', 'Bo Lind', true), cell('c', 'Carl Fine', true)),
    roster(2, cell('a', 'Amara Osei', true), cell('b', 'Bo Lind', false), cell('c', 'Carl Fine', true)),
    roster(3, cell('a', 'Amara Osei', false), cell('b', 'Bo Lind', false), cell('c', 'Carl Fine', true)),
  ];
  const second = [
    roster(1, cell('a', 'Amara Osei', true), cell('b', 'Bo Lind', true), cell('c', 'Carl Fine', true)),
    roster(2, cell('a', 'Amara Osei', true), cell('b', 'Bo Lind', true), cell('c', 'Carl Fine', false)),
    roster(3, cell('a', 'Amara Osei', true), cell('b', 'Bo Lind', true), cell('c', 'Carl Fine', false)),
  ];
  assert.deepEqual(readFates([first, second]).map(fate => [fate.name, ...fate.died]), [
    ['Bo Lind', 2, null], ['Carl Fine', null, 2], ['Amara Osei', 3, null],
  ]);
  // At an earlier turn, only who had died by then.
  assert.deepEqual(readFates([first, second], 1), []);
  assert.deepEqual(readFates([first, second], 2).map(fate => fate.name), ['Bo Lind', 'Carl Fine']);
});

test('someone dead in both, or known to one colony alone, is no such person, nor are two children under one id', () => {
  const first = [roster(1, cell('a', 'Amara Osei', false), cell('n', 'Nia', true), cell('kid', 'Una Chen', true))];
  const second = [roster(1, cell('a', 'Amara Osei', false), cell('kid', 'Max Voss', false))];
  assert.deepEqual(readFates([first, second]), []);
  assert.deepEqual(readFates([first, undefined]), []);
});
