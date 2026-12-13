import test from 'node:test';
import assert from 'node:assert/strict';
import { heldAnnouncement, runningTurnLine } from './run-line.js';
import { isJudgedPairVerdict } from './verdict-stats.js';

test('the last turn is running until each colony is done with it; then all turns have arrived', () => {
  // A six-turn run: turn 6's crisis is in, its decisions are not.
  assert.equal(runningTurnLine(6, false, 6), 'Turn 6 is running.');
  assert.equal(runningTurnLine(6, true, 6), 'All turns have arrived.');
  assert.equal(runningTurnLine(3, false, 6), 'Turn 3 is running.');
  assert.equal(runningTurnLine(3, true, 6), 'Turn 4 is running.');
});

test('the run line says a turn once, as it comes, though its title arrives after it', () => {
  // A live turn: its turn_start comes first, its crisis and title a moment later.
  let said = heldAnnouncement({ position: 1, text: 'Turn 1: Dust storm. Turn 1 of 6.' }, 2, 'Turn 2. Turn 2 of 6.');
  assert.deepEqual(said, { position: 2, text: 'Turn 2. Turn 2 of 6.' });
  const again = heldAnnouncement(said, 2, 'Turn 2, year 2041: Reactor fault. Turn 2 of 6.');
  assert.equal(again, said, 'the same turn keeps what was said');
  said = heldAnnouncement(again, 'end', 'Verdict');
  assert.deepEqual(said, { position: 'end', text: 'Verdict' });
});

test('only a verdict Watch shows as judged counts as a verdict seen', () => {
  for (const winner of ['A', 'B', 'tie']) assert.equal(isJudgedPairVerdict({ winner }), true, winner);
  // A loaded recording whose verdict names no side Watch knows: Watch says no verdict came back.
  for (const verdict of [{ winner: 'C' }, { winner: 'Aria Chen' }, { winner: '' }, {}, null, undefined]) {
    assert.equal(isJudgedPairVerdict(verdict), false, JSON.stringify(verdict));
  }
});
