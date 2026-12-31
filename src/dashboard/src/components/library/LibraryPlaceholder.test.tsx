/**
 * The Library's placeholder is sent with the page: it draws with no window,
 * holds the boxes both of the tab's pages have, and nothing only one has.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { LibraryPlaceholder, libraryOpens } from './LibraryPlaceholder.js';
import { ColoniesPlaceholder, RankedPlaceholder } from './ColoniesPlaceholder.js';

// The dashboard's parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const boxes = (html: string): string[] => [...html.matchAll(/data-placeholder-box="([^"]+)"/g)].map(match => match[1]!);

test('the placeholder draws with no window: the heading, a list of runs and the open run', () => {
  assert.equal(typeof window, 'undefined');
  const html = renderToStaticMarkup(<LibraryPlaceholder />);
  assert.match(html, /<h2[^>]*>Library<\/h2>/);
  for (const box of ['library-title', 'sentence', 'run-row-1', 'run-row-2', 'run-panel', 'run-title', 'colony-1', 'colony-2', 'run-outcome', 'run-keys']) {
    assert.ok(boxes(html).includes(box), `a block for ${box}`);
  }
});

test('the placeholder holds no control: a first visit has no search, no filter and no view switch', () => {
  assert.doesNotMatch(renderToStaticMarkup(<LibraryPlaceholder />), /<(?:input|button|select|a)\b/);
});

test('a run\'s colonies wait as many as it has: one alone, a pair, and two of a larger run', () => {
  const colonies = (count: number) => boxes(renderToStaticMarkup(<ColoniesPlaceholder count={count} names={['Aria Chen']} />));
  assert.deepEqual(colonies(1), ['colony-1']);
  assert.deepEqual(colonies(2), ['colony-1', 'colony-2']);
  assert.deepEqual(colonies(12), ['colony-1', 'colony-2']);
});

test('the ranked leaders\' block is as tall as their list: a row a leader and its two rules, and five rows at most', () => {
  const height = (count: number) => /block-size:(\d+)px;overflow/.exec(renderToStaticMarkup(<RankedPlaceholder count={count} />))?.[1];
  assert.equal(height(3), '146');
  assert.equal(height(4), '194');
  assert.equal(height(5), '240');
  assert.equal(height(300), '240');
});

test('an address with a run open, or the table view, waits in that page', () => {
  assert.equal(libraryOpens('http://localhost/sim?tab=library'), 'list');
  assert.equal(libraryOpens('http://localhost/sim?tab=library&view=table'), 'table');
  assert.equal(libraryOpens('http://localhost/sim?tab=library&view=table&runId=a'), 'run');
  assert.match(renderToStaticMarkup(<LibraryPlaceholder opens="run" />), /data-opens="run"[\s\S]*data-placeholder-box="run-panel"/);
  assert.doesNotMatch(renderToStaticMarkup(<LibraryPlaceholder opens="table" />), /run-panel/, 'the table has no run beside it');
});
