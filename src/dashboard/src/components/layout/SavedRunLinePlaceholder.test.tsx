/**
 * The lines round a saved run's page, as the build writes them into the page:
 * they say that a saved run is on and nothing of what it is or how it stands.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { RunStatusBarPlaceholder } from './RunStatusBarPlaceholder.js';
import { SavedRunLinePlaceholder } from './SavedRunLinePlaceholder.js';

// The shared parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('the saved-run line and the status line stand without a browser, and name no run and no state', () => {
  assert.equal(typeof window, 'undefined', 'nothing of a browser is here');
  assert.equal(words(renderToStaticMarkup(<SavedRunLinePlaceholder />)), 'Watching a saved run Leave the replay − × Saved run Leave ×');
  const status = renderToStaticMarkup(<RunStatusBarPlaceholder />);
  assert.equal(words(status), '');
  assert.match(status, /data-placeholder-box="run-status"/);
});

test('the line of a saved run played in place of a run says only what every such line says', () => {
  const line = renderToStaticMarkup(<SavedRunLinePlaceholder instead />);
  assert.equal(words(line), 'Add your API key in Settings Leave the replay − × Leave ×');
  assert.doesNotMatch(line, /<(a|button)\b/, 'nothing in it can be pressed yet');
});

test('a saved run that did not load is told in the status line only under a tab that does not show the run', () => {
  assert.equal(words(renderToStaticMarkup(<RunStatusBarPlaceholder failed />)), '', 'the tab says it');
  const told = renderToStaticMarkup(<RunStatusBarPlaceholder failed onRetry={() => undefined} />);
  assert.equal(words(told), 'The saved run did not load. Retry');
  assert.match(told, /role="status"/);
  assert.equal(words(renderToStaticMarkup(<RunStatusBarPlaceholder onRetry={() => undefined} />)), '', 'nothing is said while it is on its way');
});
