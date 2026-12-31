/**
 * The loading rule's timers: a phase's timer never fires before the phase
 * is due, whatever fraction of a millisecond the load has already waited, and
 * a block goes on from those that stood in its place before it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LOAD_STALL_MS, LoadingPlace, phaseDelay, Placeholder } from './Loading.js';

(globalThis as { React?: unknown }).React = React;

test('a phase is due when its timer fires, though a browser drops the fraction of a delay', () => {
  for (const at of [400, LOAD_STALL_MS]) {
    for (const elapsed of [0, 0.1, 0.4, 0.5, 0.9, 1.3, 399.6]) {
      const fires = elapsed + Math.trunc(phaseDelay(at, elapsed));
      assert.ok(fires >= at, `${at} ms, after ${elapsed} ms: fires at ${fires}`);
      assert.ok(fires - at <= 2, `${at} ms, after ${elapsed} ms: no more than 2 ms late`);
    }
  }
});

test('a block goes on from the page\'s own, however long the first drawing takes, and a tab turned to begins its own wait', t => {
  let at = 900;
  let sent = true;
  t.mock.method(performance, 'now', () => at);
  t.mock.method(performance, 'getEntriesByName', () => [{ startTime: 200 }]);
  const page = globalThis as { document?: unknown };
  page.document = { querySelector: (selector: string) => (sent && selector === '[data-boot-frame]' ? {} : null) };
  t.after(() => { delete page.document; });
  /** How long blocks have stood in `place` for one drawn there now, in ms. */
  const stood = (place: string) => /--stood:(\d+)ms/.exec(
    renderToStaticMarkup(React.createElement(LoadingPlace.Provider, { value: place }, React.createElement(Placeholder))))?.[1];
  assert.equal(stood('studio'), '700');
  at = 1_400;
  assert.equal(stood('studio'), '1200', 'the page\'s own still stand: a slow phone is at the same drawing');
  assert.equal(stood('library'), '0');
  sent = false;
  at = 1_700;
  assert.equal(stood('studio'), '0', 'they went a while ago');
});
