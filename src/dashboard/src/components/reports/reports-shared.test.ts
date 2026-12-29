import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectMetricSeries,
} from './reports-shared.js';
import type { GameState } from '../../hooks/useGameState';

test('collectMetricSeries extracts six metrics per side from turn_done events', () => {
  const state = {
    actorIds: ['Alice', 'Bob'],
    actors: {
      Alice: {
        events: [
          { id: '1', type: 'turn_done', turn: 1, data: { metrics: { population: 30, morale: 0.8, foodMonthsReserve: 100, powerKw: 500, infrastructureModules: 5, scienceOutput: 10 } } },
          { id: '2', type: 'turn_done', turn: 2, data: { metrics: { population: 28, morale: 0.7, foodMonthsReserve: 95, powerKw: 480, infrastructureModules: 6, scienceOutput: 15 } } },
        ],
      },
      Bob: {
        events: [
          { id: '3', type: 'turn_done', turn: 1, data: { metrics: { population: 29, morale: 0.75, foodMonthsReserve: 90, powerKw: 450, infrastructureModules: 5, scienceOutput: 12 } } },
        ],
      },
    },
  } as unknown as GameState;

  const metrics = collectMetricSeries(state);
  assert.equal(metrics.length, 6);
  const pop = metrics.find(m => m.id === 'population');
  assert.ok(pop);
  assert.deepEqual(pop!.a, [{ turn: 1, value: 30 }, { turn: 2, value: 28 }]);
  assert.deepEqual(pop!.b, [{ turn: 1, value: 29 }]);
  const morale = metrics.find(m => m.id === 'morale');
  assert.ok(morale);
  assert.deepEqual(morale!.a, [{ turn: 1, value: 0.8 }, { turn: 2, value: 0.7 }]);
});

test('collectMetricSeries drops events without a metrics payload', () => {
  const state = {
    actorIds: ['Alice', 'Bob'],
    actors: {
      Alice: {
        events: [
          { id: '1', type: 'turn_start', turn: 1, data: {} },
          { id: '2', type: 'turn_done', turn: 1, data: { metrics: { population: 30, morale: 0.8, foodMonthsReserve: 100, powerKw: 500, infrastructureModules: 5, scienceOutput: 10 } } },
          { id: '3', type: 'agent_reactions', turn: 1, data: {} },
        ],
      },
      Bob: { events: [] },
    },
  } as unknown as GameState;

  const metrics = collectMetricSeries(state);
  const pop = metrics.find(m => m.id === 'population');
  assert.deepEqual(pop!.a, [{ turn: 1, value: 30 }]);
});
