/** The space between two leaders' lines: whose it is, where it is cut, and the scale it is drawn on. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { endLabelPlaces, layGapChart, pathOf, scaleFor, stretchesOf, tickTurns } from './chartGeometry';
import type { ResultFigure } from './runResult';

const figure = (a: Array<number | undefined>, b: Array<number | undefined>, better: 'higher' | 'lower' = 'higher'): ResultFigure => ({
  metric: { id: 'food', format: 'number' }, label: 'Food', better, turns: a.map((_, i) => i + 1), values: [a, b],
  led: [], gap: [], ahead: null, since: null,
});
/** One pixel to a unit, 100 to a turn. */
const lay = (one: ResultFigure, upTo?: number) =>
  layGapChart(one, { width: 100 * (one.turns.length - 1), height: 100 }, { left: 0, right: 0, top: 0, bottom: 0 }, upTo, { low: 0, high: 100, lines: [0, 50, 100] });

describe('the gap between two lines', () => {
  it('is cut where the lines cross, each part in the colour of whoever is ahead', () => {
    const { gaps, lines } = lay(figure([40, 20], [20, 60]));
    assert.deepEqual(lines[0].map(stretch => stretch.map(({ x, y }) => [x, y])), [[[0, 60], [100, 80]]]);
    assert.deepEqual(gaps.map(part => part.side), [0, 1]);
    // 20 apart at turn 1 and 40 the other way at turn 2: they cross a third of the way.
    const cross = gaps[0].outline[1];
    assert.ok(Math.abs(cross.x - 100 / 3) < 0.01, String(cross.x));
    assert.deepEqual(gaps[1].outline[0], cross);
  });

  it('is one part while one leader stays ahead, and the other’s where less is better', () => {
    assert.deepEqual(lay(figure([10, 20, 30], [5, 10, 12])).gaps.map(part => part.side), [0]);
    assert.deepEqual(lay(figure([10, 20, 30], [5, 10, 12], 'lower')).gaps.map(part => part.side), [1]);
  });

  it('closes where the two are equal and opens again after it', () => {
    const { gaps } = lay(figure([10, 20, 30], [10, 20, 60]));
    assert.deepEqual(gaps.map(part => [part.side, part.outline.length]), [[1, 4]]);
    assert.deepEqual(lay(figure([30, 20, 30], [10, 20, 60])).gaps.map(part => part.side), [0, 1]);
  });

  it('draws no line and no space over a turn either leader did not record', () => {
    const turnsOf = (one: ReturnType<typeof lay>) => one.lines.map(line => line.map(stretch => stretch.map(point => point.turn)));
    const broken = lay(figure([10, 20, undefined, 30, 40], [5, 10, 12, 12, 12]));
    assert.deepEqual(turnsOf(broken), [[[1, 2], [4, 5]], [[1, 2, 3, 4, 5]]]);
    assert.deepEqual(broken.gaps.map(part => [part.side, part.outline.map(point => point.x)]), [[0, [0, 100, 100, 0]], [0, [300, 400, 400, 300]]]);
    // One turn between two missing ones is a point with no space beside it, and lines that share no turns have none at all.
    assert.deepEqual(turnsOf(lay(figure([undefined, 20, undefined], [5, 10, 12])))[0], [[2]]);
    assert.deepEqual(lay(figure([undefined, 20, undefined], [5, 10, 12])).gaps, []);
    assert.deepEqual(lay(figure([10, undefined], [undefined, 10])).gaps, []);
    // While the run plays, the line waits at the last turn it has: it does not set out for one across the break.
    assert.deepEqual(turnsOf(lay(figure([10, undefined, 30], [5, 10, 12]), 2.5)), [[[1]], [[1, 2, 2.5]]]);
    assert.deepEqual(stretchesOf([undefined, 1, 0, undefined, undefined, 2]), [[1, 0], [2]]);
  });

  it('draws a part of the way to the next turn while the run plays', () => {
    const { lines } = lay(figure([10, 20, 40], [10, 10, 10]), 2.5);
    assert.deepEqual(lines[0].flat().map(point => [point.turn, point.value]), [[1, 10], [2, 20], [2.5, 30]]);
    assert.deepEqual(lay(figure([10, 20, 40], [10, 10, 10]), 2).lines[0].flat().map(point => point.turn), [1, 2]);
  });
});

describe('the scale', () => {
  it('starts at 0 with at most three lines over it, at round values', () => {
    assert.deepEqual(scaleFor([21, 113, 19]).lines, [0, 40, 80]);
    assert.deepEqual(scaleFor([99, 83]).lines, [0, 40, 80]);
    assert.deepEqual(scaleFor([0.02, 0.08]).lines, [0, 0.04, 0.08]);
    assert.deepEqual(scaleFor([556, 707]).lines, [0, 250, 500]);
    for (const values of [[1], [3, 7], [12, 60], [0], [1234, 9]]) {
      const { lines, high } = scaleFor(values);
      assert.ok(lines.length >= 1 && lines.length <= 4, `${values}: ${lines}`);
      assert.ok(high >= Math.max(...values), `${values} fits under ${high}`);
    }
  });

  it('goes under 0 only where the figure does', () => {
    const { low, lines } = scaleFor([-20, 40]);
    assert.ok(low <= -20 && lines.includes(0), String(lines));
  });
});

it('the two end labels stay apart and inside the chart', () => {
  assert.deepEqual(endLabelPlaces([20, 80], 40, { top: 10, bottom: 100 }), [20, 80]);
  assert.deepEqual(endLabelPlaces([50, 54], 40, { top: 10, bottom: 100 }), [32, 72]);
  assert.deepEqual(endLabelPlaces([98, 96], 40, { top: 10, bottom: 100 }), [100, 60]);
  assert.equal(pathOf([{ x: 0, y: 1.234 }, { x: 10, y: 2 }], true), 'M0 1.23L10 2Z');
});

describe('the turns numbered under it', () => {
  it('are all of a short run, and round ones of a long one between its first and its last', () => {
    const run = (turns: number) => Array.from({ length: turns }, (_, i) => i + 1);
    assert.deepEqual(tickTurns(run(6)), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(tickTurns(run(12)), [1, 2, 4, 6, 8, 10, 12]);
    assert.deepEqual(tickTurns(run(30)), [1, 5, 10, 15, 20, 25, 30]);
    // 100 would stand against 101.
    assert.deepEqual(tickTurns(run(101)), [1, 20, 40, 60, 80, 101]);
    for (const turns of [11, 13, 24, 47, 99, 300]) assert.ok(tickTurns(run(turns)).length <= 10, String(turns));
  });
});
