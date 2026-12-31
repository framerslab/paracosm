/**
 * Start's band as it is first drawn: its run line says how the run ends and
 * marks its turns only once the page knows them. A run of three leaders ends
 * in a report and not in a pair's verdict, and each scenario has turns of its
 * own.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ScenarioContext } from '../../../App.js';
import { BOOT_ANSWERS_ID, resetEarlyAnswersForTest } from '../../../earlyAnswers.js';
import { StartBand } from './StartBand.js';
import { StartWaiting } from './StartWaiting.js';
import { ServerFactsProvider } from './useServerFacts.js';

(globalThis as { React?: unknown }).React = React;

const SCENARIO = {
  id: 'harbour-town', labels: { name: 'Harbour Town' }, setup: { defaultTurns: 8, defaultPopulation: 40 }, departments: [], presets: [],
} as unknown as React.ContextType<typeof ScenarioContext>;

/** What the run line shows: its marks, one a turn, and its end word, which is empty where a bar stands in its place. */
const runLineIn = (html: string) => ({
  marks: html.split('data-run-mark').length - 1,
  end: /data-testid="run-end">([^<]*)</.exec(html)?.[1],
});

/** The band of a run of three leaders on a page the server wrote these answers into. */
function bandOf(answers: Record<string, unknown>): string {
  const page = globalThis as { document?: unknown };
  page.document = {
    getElementById: (id: string) => (id === BOOT_ANSWERS_ID ? { textContent: JSON.stringify(answers) } : null),
    querySelector: () => null,
  };
  resetEarlyAnswersForTest();
  try {
    return renderToStaticMarkup(
      <ScenarioContext.Provider value={SCENARIO}>
        <ServerFactsProvider><StartBand entry={null} size={3} onStart={() => undefined} /></ServerFactsProvider>
      </ScenarioContext.Provider>,
    );
  } finally {
    delete page.document;
    resetEarlyAnswersForTest();
  }
}

test('the bar the page opens with marks no turn and names no end', () => {
  assert.deepEqual(runLineIn(renderToStaticMarkup(<StartWaiting />)), { marks: 0, end: '' });
});

test('the band names its run\'s end and marks its turns once the page knows them, and not before', t => {
  t.mock.method(performance, 'now', () => 5);
  assert.deepEqual(runLineIn(bandOf({})), { marks: 0, end: '' }, 'whose keys pay, which decides the size, is not in');
  assert.deepEqual(runLineIn(bandOf({ '/admin-config': { hostedDemo: false } })), { marks: 8, end: 'Report' });
});
