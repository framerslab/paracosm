import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { ReportViewAdapter } from './ReportViewAdapter.js';
import { recordedValue, undeclaredMetric } from '../sim/pair-figures.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';

/** A Mars run's artifact as the turn loop writes it: one timepoint a turn, timed in years. */
function artifact(forkedFrom?: { parentRunId: string; atTurn: number }): RunArtifact {
  return {
    metadata: { runId: 'r-1', scenario: { id: 'mars-genesis', name: 'Mars Genesis' }, mode: 'turn-loop', startedAt: '2026-12-08T09:14:00.000Z', ...(forkedFrom ? { forkedFrom } : {}) },
    trajectory: {
      timeUnit: { singular: 'year', plural: 'years' },
      timepoints: [2043, 2051].map(time => ({ time, label: `Year ${time}`, worldSnapshot: { metrics: { population: 1248, morale: 0.8, foodMonthsReserve: 17.25 } } })),
    },
    decisions: [{ time: 2043, choice: 'Mine ice' }, { time: 2059, choice: 'Hold the line' }],
  } as unknown as RunArtifact;
}
const text = (html: string) => html.replaceAll('<!-- -->', '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

test('a saved report counts its turns, says each one\'s year, and lists its measures as labels and values', () => {
  const words = text(renderToString(<ReportViewAdapter artifact={artifact()} />));
  assert.match(words, /\|Turn 1\| · Year 2043\|Population\|1,248\|Morale\|80%\|Food Months Reserve\|17\.25\|Decision:\| Mine ice\|/);
  assert.match(words, /\|Turn 2\| · Year 2051\|/);
  // A decision of no turn listed says its own time, in the run's unit.
  assert.match(words, /\|Year 2059\|Decision:\| Hold the line\|/);
  assert.doesNotMatch(words, /Turn 20|[{}]/);
});

test('a compiled what-if that counts its time by the turn says each turn\'s number once', () => {
  const run = artifact();
  const turns = [1, 2].map(time => ({ time, label: `Time ${time}`, worldSnapshot: { metrics: { population: 40 } } }));
  const whatIf = { ...run, trajectory: { timeUnit: { singular: 'time', plural: 'times' }, timepoints: turns }, decisions: [] } as unknown as RunArtifact;
  const words = text(renderToString(<ReportViewAdapter artifact={whatIf} />));
  assert.match(words, /\|Turn 1\|Population\|40\|Turn 2\|Population\|40\|/);
});

test('a fork\'s report starts at the turn after the one it left its parent at', () => {
  const words = text(renderToString(<ReportViewAdapter artifact={artifact({ parentRunId: 'r-0', atTurn: 3 })} />));
  assert.match(words, /\|Turn 4\| · Year 2043\|/);
  assert.match(words, /\|Turn 5\| · Year 2051\|/);
});

test('a recorded value keeps its unit and its decimals, and a percentage reads once', () => {
  assert.equal(recordedValue(412.55, { id: 'powerKw', format: 'number', unit: 'kW' }), '412.55\u00a0kW');
  assert.equal(recordedValue(0.047, { id: 'risk', format: 'number' }), '0.047');
  assert.equal(recordedValue(0.85, { id: 'morale', format: 'percent', unit: '%', max: 1 }), '85%');
  assert.equal(recordedValue(65, { id: 'hullIntegrity', format: 'percent', max: 100 }), '65%');
  assert.equal(recordedValue(undefined, undeclaredMetric('births')), 'n/a');
});
