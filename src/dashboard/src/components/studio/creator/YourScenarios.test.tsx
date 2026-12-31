import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { READ_DEADLINE_MS } from '../../../within.js';
import { NOTHING_SAVED } from '../startWords.js';
import { mineOf, type MineAnswer } from './scenarioServer.js';
import { MineStatus, readYourScenarios } from './YourScenarios.js';

(globalThis as { React?: unknown }).React = React;

const line = (mine: MineAnswer | null | undefined, empty = true) =>
  renderToStaticMarkup(<MineStatus mine={mine} empty={empty} retry={() => {}} />);

test('only an answered list with no rows here or on the server says nothing is saved', () => {
  assert.match(line(undefined), /data-placeholder="your-scenarios"/);
  assert.equal(line(undefined, false), '');
  for (const mine of [mineOf({ visitor: false }), mineOf({ visitor: true, scenarios: [] })]) {
    assert.ok(line(mine).includes(NOTHING_SAVED));
    assert.equal(line(mine, false), '');
  }
});

test('a failed or stalled list offers Retry even with local rows and a retry can answer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answers = [new Response('', { status: 500 }), new Response('{'), Response.json({ visitor: true }),
    new Response(new ReadableStream()), Response.json({ visitor: true, scenarios: [{ id: 'mars' }] })];
  t.mock.method(globalThis, 'fetch', async () => answers.shift()!);
  const read = () => readYourScenarios(new AbortController().signal);
  for (let i = 0; i < 4; i++) {
    const pending = read();
    if (i === 3) t.mock.timers.tick(READ_DEADLINE_MS);
    const mine = await pending;
    assert.equal(mine, null);
    for (const empty of [true, false]) {
      const html = line(mine, empty);
      assert.match(html, /Your scenarios on this server did not load\./);
      assert.match(html, />Retry<\/button>/);
      assert.ok(!html.includes(NOTHING_SAVED));
    }
  }
  assert.equal((await read())?.rows[0].id, 'mars');
});
