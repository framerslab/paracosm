/**
 * Watch and Reports draw a run's page only for a run the page holds, and
 * their empty state only once the page knows it holds none. Before the
 * page's source has answered they draw loading shapes: Watch drew two
 * leader cards of an earlier launch there, and Reports its empty state,
 * each replaced when the answer came.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { runTabStart } from './runTabStart';

test('a page that has not read its source draws neither a run nor the empty state', () => {
  assert.equal(runTabStart({ runDrawn: false, feedRead: false, online: true }), 'loading');
});

test('a page that read its source and holds no run draws the empty state', () => {
  assert.equal(runTabStart({ runDrawn: false, feedRead: true, online: true }), 'empty');
});

test('a run the page holds is drawn, whether or not the source has been read to its end', () => {
  assert.equal(runTabStart({ runDrawn: true, feedRead: false, online: true }), 'run');
  assert.equal(runTabStart({ runDrawn: true, feedRead: true, online: true }), 'run');
  assert.equal(runTabStart({ runDrawn: true, feedRead: false, online: false }), 'run');
});

test('a saved run that has not come is waited for, offline too: there is one, so the tab never says there is none', () => {
  assert.equal(runTabStart({ runDrawn: false, feedRead: false, online: false, savedRun: true }), 'loading');
  assert.equal(runTabStart({ runDrawn: false, feedRead: false, online: true, savedRun: true }), 'loading');
  assert.equal(runTabStart({ runDrawn: true, feedRead: true, online: true, savedRun: true }), 'run');
});

test('offline, the tab does not wait for an answer that cannot come', () => {
  assert.equal(runTabStart({ runDrawn: false, feedRead: false, online: false }), 'empty');
  assert.equal(runTabStart({ runDrawn: false, feedRead: true, online: false }), 'empty');
});
