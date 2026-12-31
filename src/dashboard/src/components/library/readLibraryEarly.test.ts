/**
 * The Library's early reads: each address is the one the tab's own read asks
 * for, so the tab takes the early answer and asks nothing twice.
 */
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { earlyFetch, resetEarlyAnswersForTest } from '../../earlyAnswers';
import { readLibraryEarly } from './readLibraryEarly.js';
import { runGroupsQuery } from './hooks/useRunGroups.js';
import { EXAMPLES_PATH, runsListPath, SCENARIO_COUNTS_PATH, SCENARIO_NAMES_PATH, totalsPath } from './libraryReads.js';

const host = globalThis as unknown as { window?: unknown; fetch: typeof fetch };
const realFetch = host.fetch;
let asked: string[] = [];

/** Opens the page on `search`, with every read counted. */
function open(search: string): void {
  host.window = { location: { search, href: `http://localhost/sim${search}` } };
}

beforeEach(() => {
  resetEarlyAnswersForTest();
  asked = [];
  host.fetch = (async (input: unknown) => {
    asked.push(String(input));
    return new Response('{}', { status: 200 });
  }) as typeof fetch;
});

afterEach(() => {
  resetEarlyAnswersForTest();
  delete host.window;
  host.fetch = realFetch;
});

test('the first opening\'s reads are asked for early, and the tab\'s own reads take their answers', async () => {
  open('?tab=quickstart');
  readLibraryEarly();
  const list = runsListPath(runGroupsQuery({ limit: 24, offset: 0 }));
  const first = [list, EXAMPLES_PATH, '/sessions', SCENARIO_NAMES_PATH, SCENARIO_COUNTS_PATH, totalsPath({})];
  assert.deepEqual(asked, first);
  assert.equal(list, '/api/v1/runs?group=run&limit=24&page=1');
  // The pointer that comes back to the key asks nothing again.
  readLibraryEarly();
  assert.equal(asked.length, first.length);
  for (const path of first) assert.equal((await earlyFetch(path)).ok, true);
  assert.equal(asked.length, first.length, 'the tab asked for nothing the early reads had');
  // A second read of the same thing is a read of its own.
  await earlyFetch(EXAMPLES_PATH);
  assert.equal(asked.length, first.length + 1);
});

test('an address with a search and a scenario is read as it is, and the example runs name no scenario to the server', () => {
  open('?tab=library&q=Aria&scenario=mars-genesis&page=2');
  readLibraryEarly();
  assert.ok(asked.includes('/api/v1/runs?group=run&q=Aria&scenario=mars-genesis&limit=24&page=2'), asked.join('\n'));
  assert.ok(asked.includes('/api/v1/runs/aggregate?group=run&scenario=mars-genesis&q=Aria'), asked.join('\n'));
  resetEarlyAnswersForTest();
  asked = [];
  open('?tab=library&scenario=example-runs');
  readLibraryEarly();
  assert.ok(asked.includes('/api/v1/runs?group=run&limit=24&page=1'), asked.join('\n'));
  assert.equal(asked.some(path => path.startsWith('/api/v1/runs/aggregate')), false, 'a list of examples has no figures');
});
