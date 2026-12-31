/**
 * What the feed knows in the page's first frame, before it has connected. The
 * server writes into the page whether it holds a run for this visitor: where
 * it holds none, Watch and Reports show their empty page at once, unless
 * something else says a run is coming.
 */
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import * as React from 'react';
import { BOOT_ANSWERS_ID, resetEarlyAnswersForTest } from '../earlyAnswers.js';
import { useSSE, type UseSSEOptions } from './useSSE.js';

void React;

interface Page {
  /** What the server wrote into the page of this visitor's run; left out where it wrote nothing. */
  run?: boolean;
  search?: string;
  /** The tab's own storage, and the browser's. */
  tab?: Record<string, string>;
  browser?: Record<string, string>;
}

const storage = (held: Record<string, string>) => ({
  getItem: (key: string) => held[key] ?? null,
  setItem: () => undefined,
  removeItem: () => undefined,
});

/** The hook's first answer on a page, as its first render reads it. */
function firstState(t: TestContext, page: Page, options: UseSSEOptions = {}): ReturnType<typeof useSSE> {
  t.mock.method(performance, 'now', () => 5);
  const globals = globalThis as unknown as Record<string, unknown>;
  const before = { window: globals.window, document: globals.document };
  globals.window = {
    location: { href: `http://localhost/sim${page.search ?? ''}`, search: page.search ?? '' },
    sessionStorage: storage(page.tab ?? {}),
    localStorage: storage(page.browser ?? {}),
  };
  globals.document = {
    getElementById: (id: string) => (id === BOOT_ANSWERS_ID && page.run !== undefined ? { textContent: JSON.stringify({ run: page.run }) } : null),
  };
  resetEarlyAnswersForTest();
  let seen: ReturnType<typeof useSSE> | undefined;
  function Probe() {
    seen = useSSE(options);
    return null;
  }
  try {
    renderToString(<Probe />);
  } finally {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete globals[name];
      else globals[name] = value;
    }
    resetEarlyAnswersForTest();
  }
  assert.ok(seen);
  return seen;
}

test('a page the server holds no run for has read its feed in the first frame', t => {
  const first = firstState(t, { run: false, search: '?tab=sim' });
  assert.equal(first.feedRead, true);
  assert.equal(first.runKey, null);
  assert.deepEqual(first.events, []);
});

test('a page the server holds a run for, or says nothing to, waits for its feed', t => {
  assert.equal(firstState(t, { run: true, search: '?tab=sim' }).feedRead, false);
  assert.equal(firstState(t, { search: '?tab=sim' }).feedRead, false);
});

test('an address that asks for a saved run waits for it, whatever the server holds', t => {
  assert.equal(firstState(t, { run: false, search: '?tab=sim&replay=saved-1' }, { replaySessionId: 'saved-1' }).feedRead, false);
});

test('a tab that holds the token of a run it started waits for that run', t => {
  const tab = { 'paracosm:tabRun': JSON.stringify({ runKey: 'run-1', runToken: 'a'.repeat(43) }) };
  assert.equal(firstState(t, { run: false, search: '?tab=reports', tab }).feedRead, false);
});

test('a page a run is being started from waits for it', t => {
  assert.equal(firstState(t, { run: false, search: '?tab=sim&start=1' }).feedRead, false, 'the address starts one');
  assert.equal(firstState(t, { run: false, search: '?tab=sim', browser: { 'paracosm:launchPending': '1' } }).feedRead, false, 'the page before it launched one');
  assert.equal(firstState(t, { run: false, search: '?tab=sim' }, { launchedRunKey: 'run-2' }).feedRead, false, 'the page before it named the run');
  assert.equal(firstState(t, { run: false, search: '?tab=sim' }, { ownRunKey: 'twin-1' }).feedRead, false, 'a digital twin is under way');
});
