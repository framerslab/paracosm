/** The figures of a run of three leaders or more: the band its charts draw, the end table's order and the lines a download holds. */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Cohort } from '../result/cohort';
import { cohortBand, finalFigureLines, ordered } from './LeaderFigures';

const NOUNS = { settlement: 'colony', people: 'colonists' };
const COHORT: Cohort = {
  names: ['Mira Sol', 'Theo Reyes', 'Ada Kern', 'Ben Ito'],
  authored: [false, false, true, false],
  turns: [1, 2],
  figures: [
    { metric: { id: 'population', format: 'number', label: 'Population' }, label: 'Population', better: 'higher', values: [[30, 41], [30, 38], [30, 44], [30, undefined]] },
    { metric: { id: 'morale', format: 'percent', label: 'Morale', max: 1 }, label: 'Morale', better: 'higher', values: [[80, 94], [80, 90], [80, 90], [undefined, undefined]] },
  ],
};

test('a turn’s band is its middle and its middle half, of those who recorded it', () => {
  assert.deepEqual(cohortBand(COHORT.figures[0], COHORT.turns), [
    { turn: 1, low: 30, middle: 30, high: 30, of: 4 }, { turn: 2, low: 39.5, middle: 41, high: 42.5, of: 3 },
  ]);
  assert.deepEqual(cohortBand({ ...COHORT.figures[1], values: [[undefined, 90]] }, COHORT.turns), [{ turn: 2, low: 90, middle: 90, high: 90, of: 1 }]);
});

test('the end table keeps the run’s order until a head sorts it, and one with nothing recorded stands last either way', () => {
  assert.deepEqual(ordered(COHORT, { by: 'place', down: false }), [0, 1, 2, 3]);
  assert.deepEqual(ordered(COHORT, { by: 'name', down: false }), [2, 3, 0, 1]);
  // A leader that stopped stands where it stopped: 30 colonists.
  assert.deepEqual(ordered(COHORT, { by: 'population', down: true }), [2, 0, 1, 3]);
  assert.deepEqual(ordered(COHORT, { by: 'population', down: false }), [3, 1, 0, 2]);
  assert.deepEqual(ordered(COHORT, { by: 'morale', down: true }), [0, 1, 2, 3]);
  assert.deepEqual(ordered(COHORT, { by: 'morale', down: false }), [1, 2, 0, 3]);
});

test('a download has every leader on a line, with their number in the run', () => {
  assert.deepEqual(finalFigureLines(COHORT, NOUNS), [
    'A1 Mira Sol: Colonists 41, Morale 94%.', 'A2 Theo Reyes: Colonists 38, Morale 90%.',
    'A3 Ada Kern: Colonists 44, Morale 90%.', 'A4 Ben Ito: Colonists 30, Morale not recorded.',
  ]);
});
