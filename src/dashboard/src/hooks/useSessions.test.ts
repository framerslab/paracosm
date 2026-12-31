/**
 * The saved-run list every picker reads (Quickstart's "Replay last run",
 * Load Prior Run, the Run menu): one shared list, fetched when a picker
 * mounts or opens and again when a run's save lands.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { READ_DEADLINE_MS } from '../within.js';
import { createSavedSessionsStore, refreshOnSimSaved } from './useSessions.js';

/** A /sessions endpoint that answers each fetch with the next list, and counts the fetches. */
function endpoint(lists: Array<Array<{ id: string; createdAt: number; eventCount: number; title?: string }>>) {
  let calls = 0;
  const load = async () => {
    const sessions = lists[Math.min(calls, lists.length - 1)];
    calls += 1;
    return new Response(JSON.stringify({ sessions }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  return { load, calls: () => calls };
}

test('a refresh that fails keeps the sessions read before, and says it failed', async () => {
  const answers: Array<() => Promise<Response>> = [
    async () => new Response(JSON.stringify({ sessions: [{ id: 'kept', createdAt: 1, eventCount: 3 }] }), { status: 200 }),
    async () => { throw new TypeError('Failed to fetch'); },
    async () => new Response('{}', { status: 500 }),
    async () => new Response(JSON.stringify({ sessions: [] }), { status: 200 }),
  ];
  const store = createSavedSessionsStore(() => answers.shift()!());
  await store.refresh();
  for (const failure of ['the connection dropped', 'the server failed']) {
    await store.refresh();
    assert.equal(store.getSnapshot().status, 'error', failure);
    assert.deepEqual(store.getSnapshot().sessions.map(s => s.id), ['kept'], failure);
  }
  // An answer that holds none is an answer.
  await store.refresh();
  assert.deepEqual(store.getSnapshot(), { sessions: [], status: 'ready' });
});

test('a save that lands refreshes the one list every mounted picker reads', async () => {
  const older = { id: 'older', createdAt: 1, eventCount: 10 };
  const fresh = { id: 'new', createdAt: 2, eventCount: 12 };
  const server = endpoint([[older], [fresh, older], [{ ...fresh, title: 'A titled run' }, older]]);
  const store = createSavedSessionsStore(server.load);
  const seen = { quickstart: 0, runMenu: 0 };
  const stopQuickstart = store.subscribe(() => { seen.quickstart += 1; });
  const stopRunMenu = store.subscribe(() => { seen.runMenu += 1; });

  // A picker mounting fetches the list.
  await store.refresh();
  assert.deepEqual(store.getSnapshot().sessions.map(s => s.id), ['older']);
  assert.equal(store.getSnapshot().status, 'ready');

  // A skipped save changes nothing and fetches nothing.
  await refreshOnSimSaved(store, { status: 'skipped', reason: 'partial_completion' });
  assert.equal(server.calls(), 1);

  const before = { ...seen };
  await refreshOnSimSaved(store, { status: 'saved', id: 'new' });
  assert.equal(server.calls(), 2);
  assert.deepEqual(store.getSnapshot().sessions.map(s => s.id), ['new', 'older'], 'the new run is listed without a reload');
  assert.ok(seen.quickstart > before.quickstart && seen.runMenu > before.runMenu, 'every mounted picker hears of it');

  // The title lands later, and the list shows it.
  await refreshOnSimSaved(store, { status: 'titled', id: 'new', title: 'A titled run' });
  assert.equal(store.getSnapshot().sessions[0].title, 'A titled run');

  stopQuickstart();
  stopRunMenu();
});

test('a list that never answers says so in time, and nothing of it lands afterwards', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let answer!: (response: Response) => void;
  let ended: AbortSignal | undefined;
  const store = createSavedSessionsStore((_opening, signal) => {
    ended = signal;
    return new Promise(resolve => { answer = resolve; });
  });
  const read = store.refresh();
  assert.equal(store.getSnapshot().status, 'loading');
  t.mock.timers.tick(READ_DEADLINE_MS);
  await read;
  assert.equal(store.getSnapshot().status, 'error');
  assert.equal(ended?.aborted, true);
  answer(new Response(JSON.stringify({ sessions: [{ id: 'late', createdAt: 1, eventCount: 1 }] })));
  await new Promise(resolve => { setImmediate(resolve); });
  assert.deepEqual(store.getSnapshot(), { sessions: [], status: 'error' });
});
