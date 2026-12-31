import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { READ_DEADLINE_MS } from '../../within.js';
import { readOpening } from './readOpening.js';

test('a scenario link stops waiting for a silent source and a new press reads it again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let late!: (res: Response) => void;
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ source: { id: 'new' } }));
  fetch.mock.mockImplementationOnce(() => new Promise<Response>(resolve => { late = resolve; }));
  const first = readOpening('mars-genesis');
  t.mock.timers.tick(READ_DEADLINE_MS);
  assert.equal((await first).answer, null);
  assert.deepEqual((await readOpening('mars-genesis')).answer?.source, { id: 'new' });
  late(Response.json({ kind: 'studio', source: { id: 'old' } }));
  await setImmediate();
  assert.equal(fetch.mock.callCount(), 2, 'the late source asks for no ownership check');
});

test('an edit shares one deadline between the source and the body of the visitor list', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let listSignal: AbortSignal | undefined;
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    if (path === '/scenarios/mine') {
      listSignal = init.signal!;
      return new Response(new ReadableStream());
    }
    return Response.json({ kind: 'studio', source: { id: 'harbour' } });
  });
  const opening = readOpening('harbour', true);
  t.mock.timers.tick(READ_DEADLINE_MS - 1);
  await setImmediate();
  assert.equal(listSignal?.aborted, false);
  t.mock.timers.tick(1);
  assert.equal((await opening).answer, null);
  assert.equal(listSignal?.aborted, true);
});
