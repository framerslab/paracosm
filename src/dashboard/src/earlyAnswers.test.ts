/** The answers the page has before a view asks: what the server wrote, and what was read early. */
import test, { beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { BOOT_ANSWERS_ID, bootAnswer, earlyFetch, forgetEarly, readEarly, resetEarlyAnswersForTest, takeBootAnswer } from './earlyAnswers.js';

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

test('a view that leaves, or asks again after a change, gets nothing of an early read', async () => {
  let answer!: (response: Response) => void;
  mock.method(globalThis, 'fetch', () => new Promise<Response>(resolve => { answer = resolve; }));
  readEarly('/a');
  const view = new AbortController();
  const read = earlyFetch('/a', { signal: view.signal });
  view.abort();
  await assert.rejects(read, { name: 'AbortError' });
  answer(new Response('{"late":true}'));

  mock.restoreAll();
  mock.method(performance, 'now', () => 500);
  let asked = 0;
  mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ n: ++asked })));
  readEarly('/sessions');
  forgetEarly('/sessions');
  assert.deepEqual(await (await earlyFetch('/sessions')).json(), { n: 2 }, 'the list is read again after a delete');
});
