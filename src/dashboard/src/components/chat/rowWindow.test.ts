/**
 * Which rows of a long list Chat draws: never more than 40, around the
 * rows in view (docs/design/chat-redesign-2026-12-06, FEATURES.md feature 1).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROWS_DRAWN, rowWindow, scrollToRow } from './rowWindow.js';

test('a list of 40 rows or fewer is drawn whole', () => {
  assert.deepEqual(rowWindow(0, 56, 0, 336), { first: 0, end: 0, above: 0, below: 0 });
  assert.deepEqual(rowWindow(40, 56, 900, 336), { first: 0, end: 40, above: 0, below: 0 });
});

test('a longer list draws 40 rows around the ones in view, and keeps its whole length', () => {
  const count = 2_000;
  const rowHeight = 78;
  const view = 468;
  for (const scrollTop of [0, 77, 78, 5_000, 80_000, count * rowHeight - view, count * rowHeight + 500]) {
    const drawn = rowWindow(count, rowHeight, scrollTop, view);
    assert.equal(drawn.end - drawn.first, ROWS_DRAWN, `at ${scrollTop}`);
    assert.ok(drawn.first >= 0 && drawn.end <= count, `at ${scrollTop}`);
    assert.equal(drawn.above + ROWS_DRAWN * rowHeight + drawn.below, count * rowHeight, `the list keeps its length at ${scrollTop}`);
    // Every row in view is among the rows drawn.
    const top = Math.min(count - 1, Math.floor(Math.min(scrollTop, count * rowHeight - view) / rowHeight));
    const bottom = Math.min(count - 1, Math.floor((Math.min(scrollTop, count * rowHeight - view) + view - 1) / rowHeight));
    assert.ok(drawn.first <= top && bottom < drawn.end, `rows ${top} to ${bottom} are drawn at ${scrollTop}`);
  }
  assert.deepEqual(rowWindow(count, rowHeight, 0, view), { first: 0, end: 40, above: 0, below: 1_960 * rowHeight });
  assert.equal(rowWindow(count, rowHeight, count * rowHeight, view).end, count);
});

test('a row out of view is scrolled to the nearest place that shows it whole', () => {
  // In view already: the scroller stays.
  assert.equal(scrollToRow(3, 56, 100, 336), 100);
  // Above the view: its top comes to the view's top.
  assert.equal(scrollToRow(1, 56, 100, 336), 56);
  // Below the view: its foot comes to the view's foot.
  assert.equal(scrollToRow(10, 56, 100, 336), 10 * 56 + 56 - 336);
});
