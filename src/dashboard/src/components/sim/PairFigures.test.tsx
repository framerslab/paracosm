import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import * as React from 'react';

import { PairFigures } from './PairFigures.js';
import type { FigureSide, PairFigureRow } from './pair-figures';

const FOOD = { id: 'foodMonthsReserve', format: 'number', label: 'Food Reserve', unit: 'months' };

/** One leader's food reserve: 18.4 months at turn 1 and 23.3 at turn 2, read at `from`. */
function reading(from: number, turn: number): FigureSide {
  const history = [{ turn: 1, value: 18.4 }, { turn: 2, value: 23.3 }, ...(turn > 2 ? [{ turn }] : [])];
  return { value: 23.3, change: 4.9, turn: from, history, loading: false };
}

function rows(from: number, turn: number): PairFigureRow[] {
  return [{ metric: FOOD, label: 'Food Reserve', sides: [reading(from, turn), reading(from, turn)], higher: null }];
}

/** The figure column's figures as the first render prints them. */
function figures(from: number, turn: number, count: boolean, paused = false): string[] {
  const html = renderToString(<PairFigures rows={rows(from, turn)} names={['Aria Chen', 'Dietrich Voss']} authored={[false, false]}
    turn={turn} place={0} choose={() => {}} reportHref="/sim?tab=reports" onReport={() => {}} count={count} paused={paused} />);
  return [...html.matchAll(/data-type-role="figure">([^<]*)</g)].map(match => match[1]);
}

test('a turn that comes by playback counts each figure in from its reading at the turn before', () => {
  assert.deepEqual(figures(2, 2, true), ['18.4 months', '18.4 months']);
});

test('a live turn whose colonies are still deciding holds the reading from the turn before, with no count', () => {
  // Turn 3 has come but its readings have not: the column reads turn 2's, which already counted in on turn 2.
  assert.deepEqual(figures(2, 3, true), ['23.3 months', '23.3 months']);
});

test('a turn shown with no motion prints its figures at once, the unit apart from the number at an ordinary space', () => {
  assert.deepEqual(figures(2, 2, false), ['23.3 months', '23.3 months']);
});

test('a figure put on screen while playback is paused prints its value at once, though its turn came by playback', () => {
  assert.deepEqual(figures(2, 2, true, true), ['23.3 months', '23.3 months']);
});
