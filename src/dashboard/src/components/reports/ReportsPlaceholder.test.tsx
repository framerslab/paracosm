/**
 * Reports' placeholder is written into the page by the build, so it renders
 * with nothing of a browser: the report's parts, its keys and the scores'
 * names, and none of a run's own words.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { ReportsPlaceholder } from './ReportsPlaceholder.js';

// The shared parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

test('the report\'s first screen stands with the words every report has', () => {
  assert.equal(typeof window, 'undefined', 'nothing of a browser is here');
  const html = renderToStaticMarkup(<ReportsPlaceholder />);
  assert.deepEqual([...html.matchAll(/data-placeholder-box="([^"]+)"/g)].map(match => match[1]),
    ['report-words', 'report', 'report-title', 'colony-1', 'colony-2']);
  const said = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  assert.match(said, /Result Who led Turns People Tools Sources Details/);
  for (const word of ['Share', 'Download', 'The judge’s scores, out of 10', 'Play the run']) assert.ok(said.includes(word), `${word}: ${said}`);
  assert.doesNotMatch(said, /Leader|wins|No report/, 'a bar stands for each of the run\'s own words');
  assert.doesNotMatch(html, /href=|tabindex="0"/, 'nothing in it can be pressed or reached');
});
