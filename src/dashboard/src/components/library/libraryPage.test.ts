/**
 * Which page the Library is: nothing of either page while a read that tells
 * them apart is out.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isFirstVisit, pageWaits, type LibraryReads } from './libraryPage.js';

/** A first visit with everything read; each case takes one read away. */
const FIRST: LibraryReads = {
  online: true,
  runs: { total: 0, current: true, failed: false, stalled: false },
  filtered: false,
  examplesChosen: false,
  sessions: 'ready',
  keysRead: true,
  copiesWaiting: false,
  kept: 0,
  examples: 'settled',
};
const reads = (over: Partial<LibraryReads>): LibraryReads => ({ ...FIRST, ...over });

test('a first visit is known once the runs, the saved replays, the kept keys and the examples are in', () => {
  assert.equal(pageWaits(FIRST), false);
  assert.equal(isFirstVisit(FIRST), true);
  // A server with no session store answers that it has none.
  assert.equal(pageWaits(reads({ sessions: 'unavailable' })), false);
  assert.equal(isFirstVisit(reads({ sessions: 'unavailable' })), true);
});

test('neither page shows while a read a first visit needs is out', () => {
  const out: Array<[string, Partial<LibraryReads>]> = [
    ['the runs', { runs: { total: null, current: false, failed: false, stalled: false } }],
    ['the saved replays', { sessions: 'loading' }],
    ['the kept keys', { keysRead: false }],
    ['whether a kept run is a copy of an example', { copiesWaiting: true }],
    ['the examples', { examples: 'waiting' }],
  ];
  for (const [name, over] of out) assert.equal(pageWaits(reads(over)), true, `waits for ${name}`);
  assert.equal(pageWaits(reads({ runs: { total: null, current: false, failed: false, stalled: false }, examples: 'waiting', sessions: 'loading' })), true);
});

test('a list of the visitor\'s own waits for its runs alone', () => {
  const list = reads({ runs: { total: 16, current: true, failed: false, stalled: false }, sessions: 'loading', keysRead: false, examples: 'waiting' });
  assert.equal(pageWaits(list), false);
  assert.equal(isFirstVisit(list), false);
  // A page past the last is answered with no row, and the list asks for the last page.
  assert.equal(pageWaits(reads({ runs: { total: 16, current: false, failed: false, stalled: false } })), true);
  // A run no record holds is a run of the visitor's.
  assert.equal(pageWaits(reads({ kept: 1, examples: 'waiting' })), false);
  assert.equal(isFirstVisit(reads({ kept: 1 })), false);
});

test('a narrowed list is the visitor\'s own once it has answered, whatever it holds', () => {
  assert.equal(pageWaits(reads({ filtered: true, sessions: 'loading', examples: 'waiting' })), false);
  assert.equal(isFirstVisit(reads({ filtered: true })), false);
  assert.equal(pageWaits(reads({ filtered: true, runs: { total: null, current: false, failed: false, stalled: false } })), true);
});

test('the example runs chosen in the filter wait for the examples and for nothing else', () => {
  const chosen = { examplesChosen: true, filtered: true, runs: { total: null, current: false, failed: false, stalled: false } };
  assert.equal(pageWaits(reads({ ...chosen, examples: 'waiting' })), true);
  assert.equal(pageWaits(reads({ ...chosen, examples: 'settled' })), false);
});

test('a read that failed or stalled draws the list\'s page, which says so', () => {
  const failed = reads({ runs: { total: null, current: false, failed: true, stalled: false }, sessions: 'loading', examples: 'waiting' });
  assert.equal(pageWaits(failed), false);
  assert.equal(isFirstVisit(failed), false);
  assert.equal(pageWaits(reads({ runs: { total: null, current: false, failed: false, stalled: true } })), false);
  // A first visit whose runs are read again, and slowly, stays the page it is.
  assert.equal(isFirstVisit(reads({ runs: { total: 0, current: false, failed: false, stalled: true } })), true);
  // Saved replays that did not load tell nothing: no first visit is made of them.
  assert.equal(pageWaits(reads({ sessions: 'error' })), false);
  assert.equal(isFirstVisit(reads({ sessions: 'error' })), false);
});

test('offline the page waits for nothing', () => {
  assert.equal(pageWaits(reads({ online: false, runs: { total: null, current: false, failed: false, stalled: false }, sessions: 'loading', examples: 'waiting' })), false);
});
