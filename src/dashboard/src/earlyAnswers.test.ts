/** The answers the page has before a view asks: what the server wrote, and what was read early. */
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { BOOT_ANSWERS_ID, EARLY_LIFE_MS, bootAnswer, earlyFetch, forgetEarly, readEarly, resetEarlyAnswersForTest, takeBootAnswer } from './earlyAnswers.js';

const page = (text: string | null) => {
  (globalThis as { document?: unknown }).document = { getElementById: (id: string) => (id === BOOT_ANSWERS_ID && text !== null ? { textContent: text } : null) };
};

beforeEach(() => {
  resetEarlyAnswersForTest();
  mock.restoreAll();
  mock.method(performance, 'now', () => 500);
  page(null);
});

test('a view reads what the server wrote, and nothing where it wrote nothing', () => {
  assert.equal(bootAnswer('/rate-limit'), undefined);
  resetEarlyAnswersForTest();
  page(JSON.stringify({ '/rate-limit': { remaining: 2 }, run: false }));
  assert.deepEqual(bootAnswer('/rate-limit'), { remaining: 2 });
  assert.equal(bootAnswer('run'), false);
  assert.equal(bootAnswer('/scenario'), undefined);
  resetEarlyAnswersForTest();
  page('{ not json');
  assert.equal(bootAnswer('run'), undefined);
});

test('an answer the page came with is not used once the page is old, and a view that comes back reads its own', () => {
  page(JSON.stringify({ '/scenarios/mine': { scenarios: [] } }));
  assert.deepEqual(takeBootAnswer('/scenarios/mine'), { scenarios: [] });
  assert.equal(takeBootAnswer('/scenarios/mine'), undefined);
  mock.restoreAll();
  mock.method(performance, 'now', () => 10_001);
  assert.equal(bootAnswer('/scenarios/mine'), undefined);
});

test('a read asked for early serves the view\'s read once, and the next goes to the server', async () => {
  const asked: string[] = [];
  mock.method(globalThis, 'fetch', async (path: string) => {
    asked.push(path);
    return new Response(JSON.stringify({ n: asked.length }), { status: 200 });
  });
  readEarly('/a');
  readEarly('/a');
  assert.deepEqual(asked, ['/a'], 'a read on its way is not asked for twice');
  assert.deepEqual(await (await earlyFetch('/a')).json(), { n: 1 });
  assert.deepEqual(await (await earlyFetch('/a')).json(), { n: 2 });
});

test('an early read that failed, or grew old, is asked for again by the view', async () => {
  let now = 0;
  mock.restoreAll();
  mock.method(performance, 'now', () => now);
  let status = 500;
  mock.method(globalThis, 'fetch', async () => new Response('{}', { status }));
  readEarly('/a');
  await new Promise(resolve => setImmediate(resolve));
  status = 200;
  assert.equal((await earlyFetch('/a')).status, 200);
  readEarly('/b');
  now = 3_001;
  status = 404;
  assert.equal((await earlyFetch('/b')).status, 404, 'the old answer is not used');
  status = 403;
  readEarly('/c');
  await new Promise(resolve => setImmediate(resolve));
  status = 500;
  assert.equal((await earlyFetch('/c')).status, 403, 'a refusal is an answer, not a failure');
});

test('a view that leaves, or asks again after a change, gets nothing of an early read, which ends on its way', async () => {
  let answer!: (response: Response) => void;
  const signals: AbortSignal[] = [];
  mock.method(globalThis, 'fetch', (_path: string, init: RequestInit) => {
    signals.push(init.signal!);
    return new Promise<Response>(resolve => { answer = resolve; });
  });
  readEarly('/a');
  const view = new AbortController();
  const read = earlyFetch('/a', { signal: view.signal });
  assert.equal(signals[0].aborted, false);
  view.abort();
  await assert.rejects(read, { name: 'AbortError' });
  assert.equal(signals[0].aborted, true);
  answer(new Response('{"late":true}'));
  readEarly('/b');
  forgetEarly();
  assert.equal(signals[1].aborted, true);

  mock.restoreAll();
  mock.method(performance, 'now', () => 500);
  let asked = 0;
  mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ n: ++asked })));
  readEarly('/sessions');
  forgetEarly('/sessions');
  assert.deepEqual(await (await earlyFetch('/sessions')).json(), { n: 2 }, 'the list is read again after a delete');
});

test('an early read no view came for ends with its life, and one a view took goes on past it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const signals: AbortSignal[] = [];
  const answers: Array<(response: Response) => void> = [];
  t.mock.method(globalThis, 'fetch', (_path: string, init: RequestInit) => {
    signals.push(init.signal!);
    return new Promise<Response>(resolve => { answers.push(resolve); });
  });
  readEarly('/left');
  readEarly('/taken');
  const read = earlyFetch('/taken');
  t.mock.timers.tick(EARLY_LIFE_MS);
  assert.deepEqual(signals.map(signal => signal.aborted), [true, false]);
  answers[1](new Response('{"n":1}'));
  assert.deepEqual(await (await read).json(), { n: 1 });
});
