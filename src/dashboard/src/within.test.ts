/** A read with a limit: it answers, fails in time, and leaves with whoever asked. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { within } from './within.js';

const never = () => new Promise<never>(() => undefined);

test('a read that answers in time is its answer, and its failure is its own', async () => {
  assert.equal(await within(async () => 'in'), 'in');
  await assert.rejects(within(async () => { throw new Error('HTTP 500'); }), /HTTP 500/);
});

test('a read that says nothing fails once its time is up, whether or not it listens', async () => {
  let given: AbortSignal | undefined;
  await assert.rejects(within(signal => { given = signal; return never(); }, { ms: 5 }), { name: 'TimeoutError' });
  assert.equal(given?.aborted, true, 'the request itself is let go of');
});

test('a view that leaves takes its read with it', async () => {
  const view = new AbortController();
  const read = within(never, { signal: view.signal });
  view.abort();
  await assert.rejects(read, { name: 'AbortError' });
  await assert.rejects(within(never, { signal: view.signal }), { name: 'AbortError' }, 'one that has left asks for nothing');
});
