import test from 'node:test';
import assert from 'node:assert/strict';
import { chartMetricsFor, formatProfileValue, metricLabel, shownMetricKeys } from './DigitalTwinPanel.js';

test('a profile year prints as an ungrouped integer', () => {
  assert.equal(formatProfileValue(2018, 'foundedYear'), '2018');
  assert.equal(formatProfileValue(2018, 'FOUNDEDYEAR'), '2018');
});

test('other profile numbers use grouping and up to two decimal places', () => {
  assert.equal(formatProfileValue(1234.5, 'headcount'), '1,234.5');
  assert.equal(formatProfileValue(1234.567, 'headcount'), '1,234.57');
  assert.equal(formatProfileValue(2018.5, 'foundedYear'), '2,018.5');
});

test('a run of First Week With a Tool shows its person\'s measures by their labels and charts setup, the return and confidence', () => {
  // As the kernel leaves a run of it: the roster's head count and morale beside the scenario's own measures and capacities.
  const start = { population: 100, morale: 0.6, setupDone: 0.1, minutesToFirstResult: 24, returnsNextDay: 0.45, confidence: 0.35, breakMinutes: 15 };
  const points = [{ worldSnapshot: { metrics: start } }, { worldSnapshot: { metrics: { ...start, setupDone: 0.34, confidence: 0.47 } } }];
  assert.deepEqual(chartMetricsFor(points), ['setupDone', 'returnsNextDay', 'confidence']);
  assert.deepEqual(shownMetricKeys(Object.keys(start), new Set(['setupDone', 'minutesToFirstResult', 'returnsNextDay', 'confidence', 'breakMinutes'])), ['setupDone', 'minutesToFirstResult', 'returnsNextDay', 'confidence']);
  assert.deepEqual(['setupDone', 'minutesToFirstResult', 'returnsNextDay', 'quitRisk'].map(metricLabel), ['Setup Done', 'Minutes to a First Result', 'Comes Back Next Day', 'Chance of Quitting']);
});

test('a run of the patient twin keeps its own measures and its three series', () => {
  const metrics = { population: 100, hba1c: 7.8, weight: 178, exerciseAdherence: 0.05, sleepHours: 6.2 };
  assert.deepEqual(chartMetricsFor([{ worldSnapshot: { metrics } }]), ['hba1c', 'weight', 'exerciseAdherence']);
  assert.deepEqual(shownMetricKeys(Object.keys(metrics), new Set()), ['hba1c', 'weight', 'exerciseAdherence', 'sleepHours']);
});

test('a run of any other scenario keeps its keys but the colony defaults it does not declare', () => {
  assert.deepEqual(shownMetricKeys(['morale', 'powerKw', 'marketShare', 'scienceOutput'], new Set(['scienceOutput'])), ['morale', 'marketShare', 'scienceOutput']);
});
