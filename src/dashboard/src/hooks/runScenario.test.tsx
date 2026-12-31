/**
 * A saved run is drawn with its own scenario's names for its figures in the
 * first frame: the scenario is read while the run is on its way, and the run
 * waits only a moment for it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import * as React from 'react';
import { forgetRunScenario, orAMoment, readRunScenario, useRunHeaderMetrics, useRunScenario } from './runScenario.js';

void React;

const ATLAS = { id: 'atlas-lab', labels: { name: 'Atlas Lab' }, ui: { headerMetrics: [{ id: 'uptime', format: 'percent', label: 'Uptime' }] } };

/** What a view's first render reads of the scenario with this id, and of the figures of a run in it. */
function firstRender(id: string, recorded?: Parameters<typeof useRunHeaderMetrics>[1]) {
  let seen: { name?: string; figures?: string[] } = {};
  function Probe() {
    const scenario = useRunScenario(id);
    const metrics = useRunHeaderMetrics(id, recorded);
    seen = { name: scenario?.labels.name, figures: metrics?.map(metric => metric.label ?? metric.id) };
    return null;
  }
  renderToString(<Probe />);
  return seen;
}

test('a scenario read with the saved run is there in the first render, and gone once the page leaves the run', async t => {
  const fetched = t.mock.method(globalThis, 'fetch', async (_address: RequestInfo | URL) => new Response(JSON.stringify(ATLAS)));
  assert.deepEqual(firstRender('atlas-lab'), { name: undefined, figures: undefined });

  await readRunScenario('atlas-lab');
  assert.equal(String(fetched.mock.calls[0]!.arguments[0]), '/scenario?id=atlas-lab');
  assert.deepEqual(firstRender('atlas-lab'), { name: 'Atlas Lab', figures: ['Uptime'] });
  assert.deepEqual(firstRender('mars-genesis'), { name: undefined, figures: undefined }, 'another run is not read by it');
  assert.deepEqual(firstRender('atlas-lab', [{ id: 'crew', format: 'number', label: 'Crew' }]).figures, ['Crew'], 'a run that kept its own figures is read by those');

  forgetRunScenario();
  assert.deepEqual(firstRender('atlas-lab'), { name: undefined, figures: undefined });
});

test('a scenario the server does not hold, or cannot answer, ends the read and leaves the run its raw figures', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{"error":"Unknown scenario"}', { status: 404 }));
  await readRunScenario('gone');
  assert.deepEqual(firstRender('gone'), { name: undefined, figures: undefined });
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  await readRunScenario('gone');
  assert.deepEqual(firstRender('gone'), { name: undefined, figures: undefined });
});

test('a run that is all in waits only a moment for a scenario that does not come', async () => {
  const began = performance.now();
  await orAMoment(new Promise(() => undefined), 20);
  assert.ok(performance.now() - began >= 15, 'it waited its moment');
  await orAMoment(Promise.resolve(), 60_000);
});

test('a scenario that answers after the page has asked for another run\'s takes nothing from it', async t => {
  const answers = new Map<string, (response: Response) => void>();
  t.mock.method(globalThis, 'fetch', (address: RequestInfo | URL) => new Promise<Response>(resolve => { answers.set(String(address), resolve); }));
  const first = readRunScenario('mars-genesis');
  forgetRunScenario();
  const second = readRunScenario('atlas-lab');
  answers.get('/scenario?id=atlas-lab')!(new Response(JSON.stringify(ATLAS)));
  await second;
  answers.get('/scenario?id=mars-genesis')!(new Response(JSON.stringify({ ...ATLAS, id: 'mars-genesis', labels: { name: 'Mars Genesis' } })));
  await first;
  assert.equal(firstRender('atlas-lab').name, 'Atlas Lab');
  assert.equal(firstRender('mars-genesis').name, undefined);
  forgetRunScenario();
});
