import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setImmediate } from 'node:timers/promises';

test('a read replaced by Retry cannot write state or change the saved replay kept offline', async t => {
  // Run each hook's own effect and its cleanup, counting every write after cleanup.
  const react = createRequire(import.meta.url)('react') as typeof import('react');
  const writes: unknown[] = [];
  let leave!: () => void;
  t.mock.method(react, 'useEffect', (effect: () => () => void) => { leave = effect(); });
  t.mock.method(react, 'useState', (initial: unknown) => [initial, (value: unknown) => writes.push(value)]);
  t.mock.method(react, 'useCallback', (fn: unknown) => fn);
  t.mock.method(react, 'useRef', (current: unknown) => ({ current }));
  const { useRunGroups } = await import('./useRunGroups.js');
  const { useRunsAggregate } = await import('./useRunsAggregate.js');
  const { useSavedRun } = await import('./useSavedRun.js');
  let answer!: () => Promise<Response>;
  t.mock.method(globalThis, 'fetch', () => answer());

  // The current replay is the only one that should still be there after a late success or 410.
  const replay = () => useSavedRun('saved');
  answer = async () => new Response('');
  replay();
  await setImmediate();
  const kept = writes.find(value => value !== null && typeof value === 'object');
  assert.ok(kept);
  leave();

  for (const start of [() => useRunGroups({}, 0), () => useRunsAggregate(), replay]) {
    for (const fail of [false, true]) {
      let body!: ReadableStreamDefaultController<Uint8Array>;
      answer = async () => new Response(new ReadableStream<Uint8Array>({ start(controller) { body = controller; } }));
      start();
      await setImmediate();
      leave();
      writes.length = 0;
      if (fail) body.error(new Error('late failure'));
      else {
        body.enqueue(new TextEncoder().encode('{}'));
        body.close();
      }
      await setImmediate();
      assert.deepEqual([...writes], []);
    }
  }
  let late!: (res: Response) => void;
  answer = () => new Promise(resolve => { late = resolve; });
  replay();
  leave();
  writes.length = 0;
  late(new Response('', { status: 410 }));
  await setImmediate();
  assert.deepEqual([...writes], []);

  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
  t.after(() => { Reflect.deleteProperty(navigator, 'onLine'); });
  answer = async () => { throw new Error('offline'); };
  replay();
  await setImmediate();
  assert.ok(writes.includes(kept));
  leave();
});
