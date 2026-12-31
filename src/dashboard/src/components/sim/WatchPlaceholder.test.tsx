/**
 * Watch's placeholder is written into the page by the build, so it renders
 * with nothing of a browser. It holds the words every run's page has and none
 * of a run's own, and names the boxes its content lands in.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { TRACE_WAITS } from './trace.js';
import { watchOpens, WatchPlaceholder } from './WatchPlaceholder.js';

// The shared parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const boxes = (html: string) => [...html.matchAll(/data-placeholder-box="([^"]+)"/g)].map(match => match[1]);

test('a run that opens on a turn: its bar, its two colonies and its trace, with nothing said of the run', () => {
  assert.equal(typeof window, 'undefined', 'nothing of a browser is here');
  const html = renderToStaticMarkup(<WatchPlaceholder />);
  assert.deepEqual(boxes(html), ['run-bar', 'colony-1', 'colony-2']);
  const said = words(html);
  for (const word of ['Back', 'Forward', 'Latest', 'Talk', 'Focus', 'Decision', 'Trace', TRACE_WAITS]) assert.ok(said.includes(word), `${word}: ${said}`);
  assert.doesNotMatch(said, /Leader|Running|is in|cited no sources|Landfall|Turn 1/, 'a bar stands for each of the run\'s own words');
});

test('a run that opens on its end: its result, and the keys that go on from it', () => {
  const html = renderToStaticMarkup(<WatchPlaceholder opens="result" />);
  assert.deepEqual(boxes(html), ['run-bar', 'verdict', 'colony-1', 'colony-2']);
  const said = words(html);
  for (const word of ['Watch it again', 'The judge’s scores, out of 10', 'Survival', 'Innovation', 'Read the report']) assert.ok(said.includes(word), `${word}: ${said}`);
  assert.doesNotMatch(said, /Leader|wins|months/, 'a bar stands for each of the run\'s own words');
});

test('the address says which page Watch opens', () => {
  assert.equal(watchOpens('http://localhost/sim?tab=sim&replay=a&watchTurn=end'), 'result');
  assert.equal(watchOpens('http://localhost/sim?tab=sim&replay=a&watchTurn=1&watchPlay=1'), 'turn');
  assert.equal(watchOpens('http://localhost/sim?tab=sim'), 'turn');
});
