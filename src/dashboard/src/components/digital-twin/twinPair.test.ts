/**
 * Two runs of a twin in one chart: matched by measure, unit and turn, on one
 * scale, with no point, line or value a run did not record.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { TwinFigure } from './twinFigures.js';
import { drawnPairs, endPlaces, endsWords, onlyIn, pairFigures, pairScale, pairWords, stretches } from './twinPair.js';

const figure = (id: string, values: Readonly<Record<number, number>>, unit = '%'): TwinFigure => ({
  metric: { id, format: 'number', label: id.toUpperCase(), unit },
  label: id.toUpperCase(),
  points: Object.entries(values).map(([turn, value]) => ({ turn: Number(turn), value })),
});
const whole = { with: undefined, without: undefined };
const over = { with: true, without: true };

test('figures are matched by measure and unit, the run with the change first in its own order', () => {
  const pairs = pairFigures({
    with: [figure('hba1c', { 1: 7.7 }), figure('weight', { 1: 175 }, 'lb'), figure('bmi', { 1: 30 }, '')],
    without: [figure('weight', { 1: 81 }, 'kg'), figure('sleep', { 1: 6 }, 'hrs'), figure('hba1c', { 1: 7.9 })],
  });
  assert.deepEqual(pairs.map(({ metric, runs }) => [metric.id, metric.unit, runs.with?.points[0].value, runs.without?.points[0].value]), [
    ['hba1c', '%', 7.7, 7.9],
    // A measure in another unit is another measure: its two runs share no chart.
    ['weight', 'lb', 175, undefined],
    ['bmi', '', 30, undefined],
    ['weight', 'kg', undefined, 81],
    ['sleep', 'hrs', undefined, 6],
  ]);
  assert.equal(new Set(pairs.map(({ key }) => key)).size, pairs.length, 'each has a key of its own');
  // Which run lacks a measure is said once both are over: until then it can still come.
  assert.deepEqual(pairs.map((pair) => onlyIn(pair, over)), [null, 'with', 'with', 'without', 'without']);
  assert.deepEqual(pairs.map((pair) => onlyIn(pair, { with: true, without: false })), [null, null, null, null, null]);
});

test('a second run that is short of turns has the points it recorded and no more', () => {
  const [pair] = pairFigures({ with: [figure('hba1c', { 1: 7.7, 2: 7.6, 3: 7.5 })], without: [figure('hba1c', { 1: 7.9 })] });
  const [drawn] = drawnPairs([pair], whole);
  assert.deepEqual(drawn.points.without, [{ turn: 1, value: 7.9 }]);
  assert.equal(pairWords(drawn, null), 'HBA1C. With the change: 7.7% at turn 1, 7.6% at turn 2, 7.5% at turn 3. Without it: 7.9% at turn 1');
  assert.equal(endsWords(pair.metric, 'without', drawn.points.without), 'Without it: 7.9% at turn 1');
  assert.equal(endsWords(pair.metric, 'with', drawn.points.with), 'With the change: 7.7% at turn 1, 7.5% at turn 3, down 0.2\u00a0points');

  // Before its first turn it has none: the chart holds the first run alone, and names no other.
  const [before] = drawnPairs([pair], { with: undefined, without: 0 });
  assert.deepEqual(before.points.without, []);
  assert.doesNotMatch(pairWords(before, null), /Without/);
  assert.deepEqual(drawnPairs([pair], { with: 0, without: 0 }), [], 'a measure with no point is not drawn');
});

test('a turn with no value parts the line, so nothing is drawn across it', () => {
  const { points } = figure('hba1c', { 1: 7.8, 3: 8, 4: 8.1 });
  assert.deepEqual(stretches(points).map((line) => line.map(({ turn }) => turn)), [[1], [3, 4]]);
  assert.deepEqual(stretches([]), []);
});

test('one scale holds both lines: turn 1 to the longer run\'s last, the least value to the most of either', () => {
  const [pair] = pairFigures({ with: [figure('hba1c', { 1: 7.8, 2: 7.4 })], without: [figure('hba1c', { 1: 7.8, 2: 8, 3: 8.2 })] });
  const { x, y } = pairScale(pair, 3);
  assert.deepEqual([x(1), x(2), x(3)], [2, 50, 98]);
  assert.equal(y(8.2), 10);
  assert.equal(y(7.4), 90);
  assert.ok(Math.abs(y(7.8) - 50) < 1e-6, 'the values between stand in proportion');
  // A run still under way leaves room for the turns the other one had.
  const [early] = pairFigures({ with: [figure('hba1c', { 1: 7.8 })], without: [] });
  assert.equal(pairScale(early, 4).x(4), 98);
  assert.equal(pairScale(early, 1).x(1), 50);
  assert.equal(pairScale(early, 4).y(7.8), 50);
});

test('the names at the two ends keep the lines\' order and never touch', () => {
  assert.deepEqual(endPlaces({ with: 20, without: 80 }), { with: 20, without: 80 });
  assert.deepEqual(endPlaces({ with: 50, without: 50 }), { with: 35, without: 65 });
  assert.deepEqual(endPlaces({ with: 90, without: 88 }), { with: 85, without: 55 });
  assert.deepEqual(endPlaces({ with: 10, without: 12 }), { with: 15, without: 45 });
  assert.deepEqual(endPlaces({ with: 4, without: null }).with, 15, 'one name stands inside the chart');
});
