import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { READ_DEADLINE_MS } from '../../../within.js';
import { readRunByKey } from './useRunByKey.js';

test('a link whose lookup stalls fails, and a retry can find the run or confirm it is missing', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const run = { key: 'one/two' };
  const replies = [new Response(new ReadableStream()), Response.json({ runs: [run] }), Response.json({ runs: [] })];
  let path = '';
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    path = url;
    return replies.shift()!;
  });
  const lookup = () => readRunByKey(run.key, new AbortController().signal);
  const first = lookup();
  await setImmediate();
  assert.equal(path, '/api/v1/runs?group=run&limit=1&runKey=one%2Ftwo');
  t.mock.timers.tick(READ_DEADLINE_MS);
  assert.deepEqual(await first, { status: 'failed' });
  assert.deepEqual(await lookup(), { status: 'found', run });
  assert.deepEqual(await lookup(), { status: 'none' });
});
