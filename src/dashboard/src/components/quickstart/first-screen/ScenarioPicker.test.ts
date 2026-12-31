/** The scenario dropdown's list, which a compiled scenario's own text waits for: that wait ends. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { READ_DEADLINE_MS } from '../../../within.js';
import { readScenarios } from './ScenarioPicker.js';

test('a list that never answers, or stops partway through its body, fails in time, and one asked for again lands', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rows = [{ id: 'harbour-town', name: 'Harbour Town' }];
  const answers = [new Promise<Response>(() => undefined), new Response(new ReadableStream()), Response.json({ scenarios: rows })];
  const asked: string[] = [];
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    asked.push(path);
    return answers.shift()!;
  });
  for (const quiet of ['no answer', 'no end to its body']) {
    const read = readScenarios();
    await setImmediate();
    t.mock.timers.tick(READ_DEADLINE_MS);
    await assert.rejects(read, { name: 'TimeoutError' }, quiet);
  }
  assert.deepEqual(await readScenarios(), rows);
  assert.deepEqual(asked, ['/scenarios', '/scenarios', '/scenarios']);
});
