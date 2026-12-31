/**
 * Watch and Reports with no run, as the build writes them into the page: with
 * no browser and no address the words and the way to Run are the same ones the
 * open dashboard shows.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { EmptyTabPage } from './EmptyTabPage.js';

// The page's parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('Watch and Reports say there is no run, with the way to one', () => {
  assert.equal(typeof window, 'undefined', 'nothing of a browser is here');
  const watch = renderToStaticMarkup(<EmptyTabPage kind="watch" />);
  assert.match(words(watch), /^No run yet\. .* Go to Run Verdict$/);
  assert.match(watch, /href="\/sim\?tab=quickstart"/);
  const reports = renderToStaticMarkup(<EmptyTabPage kind="reports" />);
  assert.match(words(reports), /^No report yet\. .* Go to Run$/);
  assert.match(renderToStaticMarkup(<EmptyTabPage kind="twin" />), /href="\/sim\?tab=sim"/, 'a digital twin is read on Watch');
});

test('a visitor whose last run the server holds has the way back to it, and a saved run that is gone says so', () => {
  assert.match(words(renderToStaticMarkup(<EmptyTabPage kind="watch" lastRunHref="/sim?replay=a" />)), /Watch your last run again/);
  assert.match(renderToStaticMarkup(<EmptyTabPage kind="watch" missingReplay />), /role="alert"[^]*could not be found/);
});
