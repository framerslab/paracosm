/**
 * The lines round a saved run's page, as the build writes them into the page:
 * they say that a saved run is on and nothing of what it is or how it stands.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { ReplayLinePlaceholder, RunStatusLinePlaceholder } from './SavedRunFrame.js';

// The shared parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the saved-run line and the status line stand without a browser, and name no run and no state', () => {
  assert.equal(typeof window, 'undefined', 'nothing of a browser is here');
  assert.equal(words(renderToStaticMarkup(<ReplayLinePlaceholder />)), 'Watching a saved run Leave the replay − × Saved run Leave ×');
  const status = renderToStaticMarkup(<RunStatusLinePlaceholder />);
  assert.equal(words(status), '');
  assert.match(status, /data-placeholder-box="run-status"/);
});
