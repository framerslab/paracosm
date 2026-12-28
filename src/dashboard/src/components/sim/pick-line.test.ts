import test from 'node:test';
import assert from 'node:assert/strict';
import { pickLine } from './pick-line.js';

const NAMES = ['Aria Chen', 'Dietrich Voss'] as const;

test('a pick the judge did not choose names both leaders', () => {
  assert.deepEqual(pickLine('A', { winner: 'B', winnerName: 'Dietrich Voss' }, NAMES), {
    words: 'You picked Aria Chen. The judge chose Dietrich Voss.', matched: false,
  });
  assert.deepEqual(pickLine('B', { winner: 'A', winnerName: 'Aria Chen' }, NAMES), {
    words: 'You picked Dietrich Voss. The judge chose Aria Chen.', matched: false,
  });
});

test('a pick the judge chose says they agree', () => {
  assert.deepEqual(pickLine('A', { winner: 'A', winnerName: 'Aria Chen' }, NAMES), {
    words: 'You picked Aria Chen. The judge chose Aria Chen too.', matched: true,
  });
  assert.deepEqual(pickLine('B', { winner: 'B' }, NAMES), {
    words: 'You picked Dietrich Voss. The judge chose Dietrich Voss too.', matched: true,
  });
});

test('a tie matches neither pick', () => {
  for (const pick of ['A', 'B'] as const) {
    const line = pickLine(pick, { winner: 'tie', winnerName: 'Tie' }, NAMES);
    assert.equal(line?.matched, false);
    assert.equal(line?.words, `You picked ${NAMES[pick === 'A' ? 0 : 1]}. The judge called it a tie.`);
  }
});

test('the judge’s choice takes the verdict’s own name for it, then the name of its place', () => {
  assert.equal(pickLine('A', { winner: 'B', winnerName: 'Voss' }, NAMES)?.words, 'You picked Aria Chen. The judge chose Voss.');
  for (const winnerName of [undefined, '', '   ', 7]) {
    assert.equal(pickLine('A', { winner: 'B', winnerName }, NAMES)?.words, 'You picked Aria Chen. The judge chose Dietrich Voss.', String(winnerName));
  }
});

test('an end with no judged winner says no line', () => {
  for (const verdict of [null, undefined, {}, { winner: 'C' }, { winner: '' }, { winner: 1 }, { mode: 'pair' }]) {
    assert.equal(pickLine('A', verdict, NAMES), null, JSON.stringify(verdict));
  }
});
