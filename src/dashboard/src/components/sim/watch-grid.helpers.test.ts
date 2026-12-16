import test from 'node:test';
import assert from 'node:assert/strict';

import { aliveOnlyHere, colonyStartTime, latestTurn, libraryTime, runClock } from './watch-grid.helpers.js';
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

const mars = { labels: { timeUnitNoun: 'year', timeUnitNounPlural: 'years' }, setup: { defaultStartTime: 2035 } };
const ward = { labels: { timeUnitNoun: 'day', timeUnitNounPlural: 'days' }, setup: { defaultStartTime: 1 } };

test('colonyStartTime: a recorded starting colony first, then the run\'s own start, and the page\'s start only for a run whose scenario is unknown', () => {
  // A run that recorded its starting colony counts from it.
  assert.equal(colonyStartTime(2040, runClock('mars', mars), 1), 2040);
  assert.equal(colonyStartTime(2040, runClock(undefined, undefined), 1), 2040);
  // A run of another scenario counts from its own start, never the page's.
  assert.equal(colonyStartTime(undefined, runClock('mars', mars), 1), 2035);
  assert.equal(colonyStartTime(undefined, runClock('ward', ward), 2035), 1);
  // Its scenario named but not loaded: no start, and still not the page's.
  assert.equal(colonyStartTime(undefined, runClock('mars', undefined), 1), undefined);
  // A run that names no scenario counts from the page's scenario's start.
  assert.equal(colonyStartTime(undefined, runClock(undefined, undefined), 2035), 2035);
  assert.equal(colonyStartTime(undefined, undefined, 2035), 2035);
});

test('libraryTime: a turn says its time and how far in it is, counted from the run\'s own start', () => {
  const nb = (text: string) => text.replaceAll(' ', '\u00a0');
  assert.equal(libraryTime(3, 2075, runClock('mars', mars)), `${nb('Year 2075')}, ${nb('40 years in')}`);
  assert.equal(libraryTime(1, 2036, runClock('mars', mars)), `${nb('Year 2036')}, ${nb('1 year in')}`);
  // A unit named without its plural takes the usual plural.
  assert.equal(libraryTime(2, 2045, { unit: 'year', start: 2035 }), `${nb('Year 2045')}, ${nb('10 years in')}`);
  // A clock that counts from 1 says the time alone, and so does a time at the start.
  assert.equal(libraryTime(4, 5, runClock('ward', ward)), nb('Day 5'));
  assert.equal(libraryTime(1, 2035, runClock('mars', mars)), nb('Year 2035'));
  // No unit, or no clock: the bare time.
  assert.equal(libraryTime(3, 2075, { start: 2035 }), '2075');
  assert.equal(libraryTime(3, 2075, undefined), '2075');
  // A time that is the turn's own number says nothing.
  assert.equal(libraryTime(3, 3, runClock('mars', mars)), undefined);
});
