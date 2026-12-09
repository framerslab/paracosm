import test from 'node:test';
import assert from 'node:assert/strict';
import { timeFigure } from './HeroStatsStrip.js';

test('a run time under a minute is written in seconds, from a minute on in minutes', () => {
  assert.equal(timeFigure(29_000), '29 s');
  assert.equal(timeFigure(30_000), '30 s');
  assert.equal(timeFigure(59_000), '59 s');
  assert.equal(timeFigure(60_000), '1 min');
  assert.equal(timeFigure(89_000), '1 min');
  assert.equal(timeFigure(39 * 60_000), '39 min');
});

test('a run time of an hour and more is written in hours and minutes, the short form without "min"', () => {
  assert.equal(timeFigure(105 * 60_000), '1 h 45 min');
  assert.equal(timeFigure(105 * 60_000, true), '1 h 45');
  assert.equal(timeFigure(0), '0 s');
});
