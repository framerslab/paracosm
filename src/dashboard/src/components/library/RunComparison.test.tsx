/**
 * The comparison's two pure readers: each colony at its run's last turn,
 * read from the last roster alone, and the phone switch's names, which
 * stay apart for two runs of one day.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastTurnColonies, switchNames } from './RunComparison.js';
import { dateWords, type LibraryRow } from './libraryRows.js';
import type { GameState } from '../../hooks/useGameState';

const alive = { alive: true };
const dead = { alive: false };

/** A game state of the leaders given: each with its turns' rosters and the turn each systems_snapshot names. */
function state(leaders: Record<string, { name: string; turns: Array<number | undefined>; rosters: unknown[] }>): GameState {
  return {
    actorIds: Object.keys(leaders),
    actors: Object.fromEntries(Object.entries(leaders).map(([id, leader]) => [id, {
      leader: { name: leader.name },
      events: leader.turns.map(turn => ({ type: 'systems_snapshot', leader: leader.name, data: turn === undefined ? {} : { turn } })),
      agentSnapshots: leader.rosters,
    }])),
  } as unknown as GameState;
}

test('each colony is read at the turn numbered highest, whatever the order its rosters came in', () => {
  const words = lastTurnColonies(state({
    a: { name: 'Aria Chen', turns: [1, 3, 2], rosters: [[alive], [alive, alive, dead], [alive, dead]] },
    b: { name: 'Dietrich Voss', turns: [1, 2], rosters: [[alive, alive], [alive, dead, dead, dead]] },
  }));
  assert.equal(words, 'Aria Chen: 2 of 3 alive; Dietrich Voss: 1 of 4 alive');
});

test('of two rosters with one turn number the later is the last, and a roster that is not a list is passed over', () => {
  const words = lastTurnColonies(state({
    a: { name: 'Aria Chen', turns: [4, 4, 5], rosters: [[alive], [alive, alive], null] },
  }));
  assert.equal(words, 'Aria Chen: 2 of 2 alive');
});

test('a roster whose snapshot names no turn is numbered by its place, and a run with no roster records none', () => {
  assert.equal(lastTurnColonies(state({
    a: { name: 'Aria Chen', turns: [undefined, undefined], rosters: [[alive, alive], [dead]] },
  })), 'Aria Chen: 0 of 1 alive');
  assert.equal(lastTurnColonies(state({ a: { name: 'Aria Chen', turns: [], rosters: [] } })), 'Not recorded');
});

const row = (createdAt: number, key: string): LibraryRow => ({
  key, kind: 'own', scenario: 'Mars Genesis', leaders: [], leaderCount: 2, createdAt,
  outcome: { kind: 'none' }, trajectory: [], openId: key,
});

test('the switch names two runs by their day, two of one day by their time, and two of one minute by which is first', () => {
  // 09:00 in the machine's own zone, so the hour after it is on the same local day wherever the test runs.
  const morning = new Date(2026, 11, 8, 9).getTime();
  const day = (at: number) => `${dateWords(at).day} ${dateWords(at).year}`;
  const time = (at: number) => `${day(at)}, ${dateWords(at).time}`;
  const dayBefore = morning - 86_400_000;
  assert.deepEqual(switchNames(row(morning, 'a'), row(dayBefore, 'b')), [day(morning), day(dayBefore)]);
  const hourLater = morning + 3_600_000;
  assert.deepEqual(switchNames(row(morning, 'a'), row(hourLater, 'b')), [time(morning), time(hourLater)]);
  assert.deepEqual(switchNames(row(morning, 'a'), row(morning + 1_000, 'b')), [`${time(morning)}, first`, `${time(morning)}, second`]);
});
