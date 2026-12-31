/**
 * The trace says a run has no sources and no tools only of a run that has
 * none. A saved run that opens on its first turn plays its lines in one after
 * another, and before the first of them it said "This run cited no sources".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import * as React from 'react';
import { TRACE_WAITS } from './trace.js';
import { TracePanel } from './TracePanel.js';

// The shared parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const panel = (none: boolean) => renderToStaticMarkup(
  <TracePanel lines={[]} arriving turn={1} lit={new Set()} onPoint={() => undefined} onPin={() => undefined} none={none} />);

test('with no line on screen yet the trace says what comes there, and that there is none only of a run that has none', () => {
  assert.ok(panel(false).includes(TRACE_WAITS));
  assert.doesNotMatch(panel(false), /cited no sources/);
  assert.match(panel(true), /This run cited no sources and forged no tools\./);
});
