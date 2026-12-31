/**
 * Settings' row on the run on screen, as it is first drawn: it waits for a
 * run the page may be about to show, and does not say that there is none.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { LogFeed } from '../log/EventLogPanel.js';
import { LOAD_STALL_MS } from '../shared/Loading.js';
import { useRunAwaited } from './useRunAwaited.js';

const UNREAD: LogFeed = { read: false, failed: false, missing: false, retry: () => undefined };

/** Whether the row's first draw waits for a run from this feed. */
function awaited(feed?: LogFeed): boolean {
  let waits = false;
  function Probe() {
    waits = useRunAwaited(feed);
    return null;
  }
  renderToString(createElement(Probe));
  return waits;
}

test('a run may come while its feed is unread, and none does once the feed is read or holds no such run', () => {
  assert.equal(awaited(UNREAD), true);
  assert.equal(awaited({ ...UNREAD, failed: true }), true, 'a feed that has just failed can recover by itself');
  assert.equal(awaited({ ...UNREAD, read: true }), false);
  assert.equal(awaited({ ...UNREAD, read: true, missing: true }), false);
  assert.equal(awaited(), false, 'a page with no feed');
});

test('a feed that goes quiet is waited for no longer than a load may be', t => {
  let clock = 0;
  // Each look at the clock comes a whole wait after the one before.
  t.mock.method(performance, 'now', () => (clock += LOAD_STALL_MS));
  assert.equal(awaited(UNREAD), false);
});
