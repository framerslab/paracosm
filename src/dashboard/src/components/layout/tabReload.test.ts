/**
 * A page open across releases asks for a tab's file by the name its own
 * release gave it. A release keeps the files of the releases before it for 3
 * days, then removes them; after that, Try again asks for the same missing
 * file for good. So a tab whose file the server no longer has reloads the
 * page, once, and the reloaded page asks for the current release's file.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { TAB_FILE_CHECK_MS, TAB_RELOAD_GUARD_MS, TAB_RELOAD_KEY, createTabReload } from './tabReload';

const FILE = new URL('https://paracosm.example/assets/ReportView-abc123.js#tab-retry-1');

function page(answer: number | Error, stored = new Map<string, string>(), at = 1_000_000) {
  const asked: string[] = [];
  let reloads = 0;
  let now = at;
  const reload = createTabReload({
    origin: () => 'https://paracosm.example',
    head: async url => {
      asked.push(url);
      if (answer instanceof Error) throw answer;
      return answer;
    },
    storage: () => ({
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => { stored.set(key, value); },
    }),
    reload: () => { reloads += 1; },
    now: () => now,
  });
  return {
    reload,
    asked,
    stored,
    get reloads() { return reloads; },
    wait(ms: number) { now += ms; },
  };
}

test('a tab whose file the server answers 404 for reloads the page once', async () => {
  const tab = page(404);
  assert.equal(await tab.reload(FILE), true);
  assert.equal(tab.reloads, 1);
  // The server is asked for the file itself, without the retry's fragment.
  assert.deepEqual(tab.asked, ['https://paracosm.example/assets/ReportView-abc123.js']);
  assert.equal(tab.stored.get(TAB_RELOAD_KEY), '1000000');
});

test('a file answered 410 is gone too', async () => {
  const tab = page(410);
  assert.equal(await tab.reload(FILE), true);
  assert.equal(tab.reloads, 1);
});

test('the reloaded page does not reload again for a missing file within the guard time', async () => {
  const stored = new Map<string, string>();
  const first = page(404, stored);
  assert.equal(await first.reload(FILE), true);
  // The reloaded page shares the browser tab's session storage.
  const second = page(404, stored, 1_000_000 + 2_000);
  assert.equal(await second.reload(FILE), false);
  assert.equal(second.reloads, 0);
  const later = page(404, stored, 1_000_000 + TAB_RELOAD_GUARD_MS - 1);
  assert.equal(await later.reload(FILE), false);
  assert.equal(later.reloads, 0);
});

test('after the guard time a missing file reloads the page again', async () => {
  const stored = new Map([[TAB_RELOAD_KEY, '1000000']]);
  const tab = page(404, stored, 1_000_000 + TAB_RELOAD_GUARD_MS);
  assert.equal(await tab.reload(FILE), true);
  assert.equal(tab.reloads, 1);
});

test('a stamp from a clock set back does not hold the page off', async () => {
  const stored = new Map([[TAB_RELOAD_KEY, String(1_000_000 + 60_000)]]);
  const tab = page(404, stored);
  assert.equal(await tab.reload(FILE), true);
});

test('a file the server still has, or an answer from a server that is restarting, keeps the page', async () => {
  for (const status of [200, 304, 500, 502, 503]) {
    const tab = page(status);
    assert.equal(await tab.reload(FILE), false, String(status));
    assert.equal(tab.reloads, 0, String(status));
  }
});

test('no answer at all (offline, a dropped connection) keeps the page', async () => {
  const tab = page(new TypeError('Failed to fetch'));
  assert.equal(await tab.reload(FILE), false);
  assert.equal(tab.reloads, 0);
});

test('a check the server never answers gives up after its deadline, so the tab shows its failure', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal: AbortSignal | undefined;
  let reloads = 0;
  const reload = createTabReload({
    origin: () => 'https://paracosm.example',
    head: (_url, abort) => { signal = abort; return new Promise<number>(() => {}); },
    storage: () => ({ getItem: () => null, setItem: () => {} }),
    reload: () => { reloads += 1; },
    now: () => 0,
  });
  let answer: boolean | undefined;
  const asked = reload(FILE).then(value => { answer = value; });
  t.mock.timers.tick(TAB_FILE_CHECK_MS - 1);
  await Promise.resolve();
  assert.equal(answer, undefined, 'still waiting before the deadline');
  t.mock.timers.tick(1);
  await asked;
  assert.equal(answer, false);
  assert.equal(reloads, 0);
  assert.equal(signal?.aborted, true, 'the request is cancelled');
});

test('without a file to ask about, the page stays', async () => {
  const tab = page(404);
  assert.equal(await tab.reload(undefined), false);
  assert.deepEqual(tab.asked, []);
});

test('a file on another site is not asked about', async () => {
  const tab = page(404);
  assert.equal(await tab.reload(new URL('https://cdn.example/assets/x.js')), false, 'only the page itself is judged');
  assert.equal(tab.reloads, 0);
});

test('without session storage there is no guard, so the page does not reload', async () => {
  let reloads = 0;
  const reload = createTabReload({
    origin: () => 'https://paracosm.example',
    head: async () => 404,
    storage: () => { throw new DOMException('denied', 'SecurityError'); },
    reload: () => { reloads += 1; },
    now: () => 0,
  });
  assert.equal(await reload(FILE), false);
  assert.equal(reloads, 0);
});

test('two tabs that miss their files at once reload the page once', async () => {
  const tab = page(404);
  const answers = await Promise.all([tab.reload(FILE), tab.reload(new URL('https://paracosm.example/assets/SwarmViz-def456.js'))]);
  assert.deepEqual(answers, [true, true]);
  assert.equal(tab.reloads, 1);
});
