/**
 * A tab keeps showing the run it started, whichever visitor id its browser
 * holds afterwards.
 *
 * A browser that opens the dashboard in two tabs before it holds the
 * `paracosm_visitor` cookie is given an id by each answer and keeps the one
 * that came last. A run the first tab started before the second one's answer
 * arrived was the first id's: after a reload or a dropped connection the
 * first tab's stream was the second id's, and the run was gone from it. A
 * Digital Twin started from that tab opened under the second id while the
 * tab's open stream was the first id's, so its progress read "Waiting for the
 * first server event" until the run was over.
 *
 * Both tabs are in one browser context. They reach the server through a line
 * of this spec's own (openLine), which passes every request on, keeps an
 * answer back until the test lets it in and cuts the event streams, as a slow
 * or a dropped connection does. The server is the Digital Twin spec's
 * (tests-e2e/support/digital-twin-server.ts): the real one, with a stub
 * engine and a pair run that holds until it is stopped. What a tab does with
 * a run that is over is on the scripted runner's
 * (tests-e2e/support/stub-runner-server.ts), whose runs end by themselves.
 */
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, request, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { twinEvents, twinRows } from '../support/digital-twin-run.js';
import { dropRunFile, openTab } from '../support/frame.js';
import { againItem, finishedRun } from '../support/run-again.js';
import { clearRunOnScreen, keyRow, removeKey, saveKey } from '../support/settings.js';
import { noRunOnPage, pressStart, pressTwinStart } from '../support/start-run.js';
import { watchPairForkableResult, watchPairReplay } from '../support/watch-pair-frames.js';
import { runAgainFrom } from '../support/report-turn.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stub engine runs on a local server of its own.');
// A key that is not there fails its own step, not the whole test's time.
test.use({ actionTimeout: 15_000 });
const SERVER = 'http://127.0.0.1:3457';
/** The server whose runs end by themselves, a few seconds after they start. */
const RUNS_END_SERVER = 'http://127.0.0.1:3475';
const TWIN_ROUTE = '/api/quickstart/simulate-intervention';
const TWIN_ROWS = twinRows(twinEvents('Cautious Methodical Evaluator'));

const running = (page: Page) => page.getByRole('status', { name: /^Simulation status: Running\./ });
const interrupted = (page: Page) => page.getByRole('status', { name: /^Simulation status: Interrupted\./ });
const connection = (page: Page) => page.locator('#main-content');
const stop = (page: Page) => page.getByRole('button', { name: 'Stop the run', exact: true });

/** What stands between the browser and the server. */
interface Line {
  url: string;
  /** The server behind it. */
  server: string;
  /** Keeps back the answer to the next request for `path`: `answered` resolves once the server has answered, and `letIn()` passes it on. */
  keepBack(path: string): { answered: Promise<void>; letIn: () => void };
  /** Cuts every open event stream and lets none through until it is called with false. */
  keepStreamsDown(down: boolean): void;
  /** Answers each stream that carries a run's token with a page of its own from here on, as a filter between a browser and its server can. */
  refuseTokenStreams(): void;
  close(): Promise<void>;
}

async function openLine(server: string): Promise<Line> {
  const { hostname: host, port } = new URL(server);
  const kept = new Map<string, { answered: () => void; letIn: Promise<void> }>();
  const streams = new Set<ServerResponse>();
  let refusesTokenStreams = false;
  let streamsDown = false;
  const line = createServer((req, res) => {
    const path = new URL(req.url ?? '/', server).pathname;
    if (streamsDown && path === '/events') {
      res.destroy();
      return;
    }
    if (refusesTokenStreams && path === '/events' && req.headers['x-paracosm-run-token'] !== undefined) {
      res.writeHead(403, { 'Content-Type': 'text/html' }).end('<p>Refused by a filter.</p>');
      return;
    }
    const keep = kept.get(path);
    kept.delete(path);
    const up = request({ host, port, path: req.url, method: req.method, headers: req.headers }, async answer => {
      keep?.answered();
      await keep?.letIn;
      if (res.destroyed) return;
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.on('error', () => res.destroy());
      answer.pipe(res);
    });
    up.on('error', () => res.destroy());
    // The browser left: the server is told, as it is with nothing in between.
    res.on('close', () => up.destroy());
    if (path === '/events') {
      streams.add(res);
      res.on('close', () => streams.delete(res));
    }
    req.pipe(up);
  });
  line.listen(0, '127.0.0.1');
  await once(line, 'listening');
  return {
    url: `http://127.0.0.1:${(line.address() as AddressInfo).port}`,
    server,
    keepBack(path) {
      let answered = () => {};
      let letIn = () => {};
      const isAnswered = new Promise<void>(resolve => { answered = resolve; });
      const isLetIn = new Promise<void>(resolve => { letIn = resolve; });
      kept.set(path, { answered, letIn: isLetIn });
      return { answered: isAnswered, letIn };
    },
    keepStreamsDown(down) {
      streamsDown = down;
      if (down) for (const res of streams) res.destroy();
    },
    refuseTokenStreams() {
      refusesTokenStreams = true;
    },
    async close() {
      line.closeAllConnections();
      line.close();
      await once(line, 'close');
    },
  };
}

async function visitorId(context: BrowserContext): Promise<string | undefined> {
  return (await context.cookies()).find(cookie => cookie.name === 'paracosm_visitor')?.value;
}

interface Tabs {
  context: BrowserContext;
  first: Page;
  second: Page;
  /** The id the first tab's page came with. */
  id: string;
  /** The second tab's page arrives, and its id takes the place of the first one's in the browser. */
  secondArrives: () => Promise<void>;
}

/** The id the browser holds now, once the second tab's page has arrived. */
const newerId = async ({ context }: Tabs) => String(await visitorId(context));

/** Two tabs of one browser, both asked for before it held a visitor id: the first is on `address`, the second one's page is on its way. */
async function openTwoFirstTabs(browser: Browser, line: Line, address: string): Promise<Tabs> {
  const context = await browser.newContext({ baseURL: line.url });
  const first = await context.newPage();
  const second = await context.newPage();
  const page = line.keepBack('/sim');
  // An address of its own: the browser holds a request for an address back while one for the same address is out.
  const opening = second.goto('/sim?tab=sim&second=1');
  // A test that fails before the page is let in closes the tab under it.
  opening.catch(() => undefined);
  await page.answered;
  await first.goto(address);
  const id = await visitorId(context);
  expect(id, "the first tab's page came with an id").toBeTruthy();
  return {
    context, first, second, id: id!,
    async secondArrives() {
      page.letIn();
      await opening;
      const newer = await visitorId(context);
      expect(newer).toBeTruthy();
      expect(newer, "the second tab's id replaced the first one's").not.toBe(id);
    },
  };
}

/** The key of the run the server holds for a visitor id, read as that id's own browser reads it. */
async function runHeldFor(id: string, server = SERVER): Promise<unknown> {
  const res = await fetch(`${server}/results`, { headers: { Cookie: `paracosm_visitor=${id}` } });
  return (await res.json() as { runKey?: unknown }).runKey;
}

/** Lets go of the run the server holds for a visitor id, as another page of that id's would. */
async function clearRunOf(id: string | undefined, server = SERVER): Promise<unknown> {
  const res = await fetch(`${server}/clear`, { method: 'POST', headers: { Cookie: `paracosm_visitor=${id}` } });
  return res.json();
}

/**
 * Starts a pair run from the Run tab's Start and waits until the page Start
 * opens is on the run. The page it was pressed on can read Running from its
 * stream before it goes, and until the new one has the run the browser holds
 * the launch: a tab that opens meanwhile opens on it.
 */
async function startPairRun(page: Page): Promise<void> {
  await pressStart(page);
  await page.waitForURL(url => url.searchParams.get('tab') === 'sim');
  await expect(running(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('paracosm:launchPending'))).toBeNull();
}

const tabRun = (page: Page) => page.evaluate(() => window.sessionStorage.getItem('paracosm:tabRun'));
/** The run a tab holds the token of, and the header that says so. */
async function heldByTab(page: Page): Promise<{ runKey: string; header: string }> {
  const { runKey, runToken } = JSON.parse(await tabRun(page) ?? '{}') as { runKey: string; runToken: string };
  expect(runToken, 'the tab holds the token of the run it started').toBeTruthy();
  return { runKey, header: `${runKey}.${runToken}` };
}

/** What the page shows, on a computer and on a phone, for whoever reads the run's pictures. */
async function photograph(page: Page, name: string): Promise<void> {
  const size = page.viewportSize()!;
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `test-pictures/tab-keeps-its-run/${name}-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize(size);
}

/** The page's next request for `path`, a POST. */
const sentTo = (page: Page, path: string) =>
  page.waitForRequest(sent => sent.method() === 'POST' && new URL(sent.url()).pathname === path);

/** Clear local data, from the run actions menu. */
async function clearLocalData(page: Page): Promise<void> {
  page.once('dialog', dialog => { void dialog.accept(); });
  await page.getByRole('button', { name: 'Open run actions menu' }).click();
  await page.getByRole('menuitem', { name: 'Clear local data' }).click();
}

/** The connection of each page given drops, `meanwhile` happens, and it comes back. */
async function whileDown(line: Line, pages: Page[], meanwhile: () => Promise<void>): Promise<void> {
  line.keepStreamsDown(true);
  for (const page of pages) await expect(connection(page)).toHaveAttribute('data-run-connection', 'error');
  await meanwhile();
  line.keepStreamsDown(false);
  // The page tries again after a pause that doubles each time.
  for (const page of pages) await expect(connection(page)).toHaveAttribute('data-run-connection', 'connected', { timeout: 20_000 });
}

/** Starts a run on the server whose runs end by themselves, and waits until the page Start opens has its end. */
async function startShortRun(page: Page): Promise<void> {
  await pressStart(page);
  await page.waitForURL(url => url.searchParams.get('tab') === 'sim');
  await expect(finishedRun(page)).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('paracosm:launchPending'))).toBeNull();
}

/**
 * The tab has let go of the run its older id held and is on the one it has
 * just started, which the id its browser holds now has.
 */
async function expectNextRun(tabs: Tabs, before: string, server = SERVER): Promise<void> {
  // Run again loads the page anew: a read while it goes is a read to make again.
  await expect.poll(async () => {
    const kept = await tabRun(tabs.first).catch(() => null);
    return kept === null ? before : (JSON.parse(kept) as { runKey: string }).runKey;
  }, 'the tab keeps the token of its new run').not.toBe(before);
  expect(await runHeldFor(tabs.id, server), 'the run before it is let go of').toBeNull();
  await expect.poll(async () => (await heldByTab(tabs.first)).runKey).toBe(await runHeldFor(await newerId(tabs), server));
}

/** A Digital Twin's view on Watch, by where its run stands. */
const twinIn = (page: Page, phase: 'running' | 'over') => page.locator(`[data-testid="twin-run"][data-twin-phase="${phase}"]`);
/** The heading of a finished twin's Result, and the key that takes it off the page. */
const twinResult = (page: Page) => page.getByRole('heading', { name: 'Result', exact: true });
const clearTwin = (page: Page) => page.getByRole('group', { name: 'Result actions' }).getByRole('button', { name: 'Clear', exact: true });

/** Runs the Digital Twin card's first example and waits until the server has answered, while `answer` keeps that from the page. */
async function runTwin(page: Page, answer: { answered: Promise<void> }): Promise<void> {
  await page.getByRole('button', { name: 'Patient · treatment' }).click();
  await pressTwinStart(page);
  // The server answers once the run is over: what the page shows from here came on its stream.
  await answer.answered;
  await expect(twinIn(page, 'running')).toBeVisible();
}

/** The whole run is on the twin's view: each turn's block, with its lines of the log. */
async function expectTwinProgress(page: Page): Promise<void> {
  await expect(page.locator('[data-twin-log]')).toHaveCount(TWIN_ROWS);
  await expect(page.locator('[data-twin-turn="2"] [data-twin-read]')).toContainText('Turn 2: HbA1c is falling.');
  await expect(page.getByText('Waiting for the first turn')).toHaveCount(0);
}

async function withTabs(browser: Browser, address: string, body: (tabs: Tabs, line: Line) => Promise<void>, server = SERVER): Promise<void> {
  const line = await openLine(server);
  try {
    const tabs = await openTwoFirstTabs(browser, line, address);
    try {
      await body(tabs, line);
    } finally {
      const newer = await visitorId(tabs.context);
      await tabs.context.close();
      // A pair run on this server holds until it is stopped.
      for (const id of new Set([tabs.id, newer])) await clearRunOf(id, server);
    }
  } finally {
    await line.close();
  }
}

test("a reload shows the run the tab started before another tab's id replaced its own, and Stop reaches it", async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, second, id, secondArrives }) => {
    await startPairRun(first);
    const runKey = await runHeldFor(id);
    expect(runKey).toBeTruthy();
    await secondArrives();

    await first.reload();
    await expect(running(first)).toBeVisible();
    await expect(first.getByText('Aria Chen').filter({ visible: true }).first()).toBeVisible();
    // The second tab started nothing, and its id has no run.
    await expect(noRunOnPage(second)).toBeVisible();

    await stop(first).click();
    await expect(first.getByRole('button', { name: 'Keep watching', exact: true })).toBeFocused();
    await stop(first).click();
    await expect(first.getByText('You stopped the run at turn 1.', { exact: true })).toBeVisible();
    expect(await runHeldFor(id), 'the server let the run go').toBeNull();
  });
});

test('a connection that drops comes back to the run the tab started', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, id, secondArrives }, line) => {
    await startPairRun(first);
    await secondArrives();
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');

    line.keepStreamsDown(true);
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'error');
    line.keepStreamsDown(false);
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected', { timeout: 20_000 });
    await expect(running(first)).toBeVisible();
    // The server lets the run go and tells whoever watches it.
    expect(await clearRunOf(id)).toMatchObject({ cleared: true });
    await expect(noRunOnPage(first)).toBeVisible();
    expect(await tabRun(first), 'the tab keeps no token of a run that is gone').toBeNull();
  });
});

test('a tab whose run went while it was away shows the run of the id its browser holds', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, second, id, secondArrives }) => {
    await startPairRun(first);
    await secondArrives();
    expect(await tabRun(first)).not.toBeNull();
    await first.goto('about:blank');
    expect(await clearRunOf(id)).toMatchObject({ cleared: true });
    await startPairRun(second);

    await first.goto('/sim?tab=sim');
    await expect(running(first)).toBeVisible();
    expect(await tabRun(first), 'the tab let its token go').toBeNull();
  });
});

test('a tab that watches its run as the server lets it go shows the run of the id its browser holds', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async tabs => {
    const { first, second, id, secondArrives } = tabs;
    await startPairRun(first);
    await secondArrives();
    await startPairRun(second);
    await first.reload();
    await expect(running(first)).toBeVisible();
    expect(await tabRun(first), 'the tab is on the run it started').not.toBeNull();

    expect(await clearRunOf(id)).toMatchObject({ cleared: true });
    await expect.poll(() => tabRun(first), 'the tab let its token go').toBeNull();
    await expect(running(first)).toBeVisible();
    // It is the second tab's run: Stop in the first tab reaches that one.
    await stop(first).click();
    await stop(first).click();
    await expect.poll(async () => runHeldFor(await newerId(tabs))).toBeNull();
  });
});

test("a Digital Twin's progress shows its events as they arrive, though its tab's stream opened under another id", async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart&make=twin', async ({ first, secondArrives }, line) => {
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
    await secondArrives();

    const answer = line.keepBack(TWIN_ROUTE);
    await runTwin(first, answer);
    await expectTwinProgress(first);

    answer.letIn();
    await expect(twinResult(first)).toBeVisible();
    // Its last turn, picked on the run line, shows every turn with every line of the log.
    await first.locator('[data-run-mark="2"]').click();
    await expectTwinProgress(first);
  });
});

test("a run another tab starts shows in a tab whose Digital Twin it replaced, also when it opened while the connection was down", async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart&make=twin', async (tabs, line) => {
    const { first, second, secondArrives } = tabs;
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
    await secondArrives();
    const id = await newerId(tabs);
    const answer = line.keepBack(TWIN_ROUTE);
    await runTwin(first, answer);
    await expectTwinProgress(first);
    const twinKey = await runHeldFor(id);

    line.keepStreamsDown(true);
    await pressStart(second);
    // Start lets the twin's run go first: the run is there once the server names another key.
    await expect.poll(async () => {
      const key = await runHeldFor(id);
      return typeof key === 'string' && key !== twinKey;
    }, "the second tab's run takes the twin's place").toBe(true);
    line.keepStreamsDown(false);
    // The page tries again after a pause that doubles each time.
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected', { timeout: 20_000 });
    // The twin's own views keep its events, and its result; closed, they leave the tab the run its feed holds.
    answer.letIn();
    await expect(twinResult(first)).toBeVisible();
    await clearTwin(first).click();
    // Clear goes back to the twin's card on the Run tab; Watch shows the feed's run.
    await openTab(first, 'sim');
    await expect(running(first)).toBeVisible();
  });
});

test('a tab whose Digital Twin opened and went while its connection was down shows the run another tab starts next', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart&make=twin', async (tabs, line) => {
    const { first, second, secondArrives } = tabs;
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
    await secondArrives();
    const answer = line.keepBack(TWIN_ROUTE);
    line.keepStreamsDown(true);
    await runTwin(first, answer);
    expect(await clearRunOf(await newerId(tabs))).toMatchObject({ cleared: true });
    line.keepStreamsDown(false);
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected', { timeout: 20_000 });

    answer.letIn();
    await expect(twinResult(first)).toBeVisible();
    await clearTwin(first).click();
    await startPairRun(second);
    await openTab(first, 'sim');
    await expect(running(first)).toBeVisible();
  });
});

test('a tab whose Digital Twin the server refused shows the run another tab starts next', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart&make=twin', async ({ first, second, secondArrives }) => {
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
    await secondArrives();
    await first.route(`**${TWIN_ROUTE}`, route => route.fulfill({ status: 503, json: { error: 'The server is running 3 simulations right now.' } }));
    await first.getByRole('button', { name: 'Patient · treatment' }).click();
    await pressTwinStart(first);
    await expect(first.getByRole('alert').filter({ hasText: 'The server is running 3 simulations right now.' }).first()).toBeVisible();

    await startPairRun(second);
    await openTab(first, 'sim');
    await expect(running(first)).toBeVisible();
    expect(await tabRun(first), 'the tab keeps no token of a run that never opened').toBeNull();
  });
});

test('Clear local data lets go of the Digital Twin a tab waits for by its key and token, and the tab shows the run another tab starts next', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart&make=twin', async ({ first, second, secondArrives }) => {
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
    await secondArrives();
    // The launch gets no answer and opens no run, as while the server compiles the twin's scenario.
    await first.route(`**${TWIN_ROUTE}`, () => undefined);
    const launch = first.waitForRequest(`**${TWIN_ROUTE}`);
    await first.getByRole('button', { name: 'Patient · treatment' }).click();
    await pressTwinStart(first);
    const { runKey, runToken } = (await launch).postDataJSON() as { runKey: string; runToken: string };
    await expect(twinIn(first, 'running')).toBeVisible();

    // The page also posts a /clear that names no run, for the one its browser's id has.
    const clear = first.waitForRequest(sent => new URL(sent.url()).pathname === '/clear' && sent.postData() !== null);
    await clearLocalData(first);
    const sent = await clear;
    expect(sent.postDataJSON()).toEqual({ runKey });
    expect(sent.headers()['x-paracosm-run-token']).toBe(`${runKey}.${runToken}`);

    await startPairRun(second);
    await openTab(first, 'sim');
    await expect(running(first)).toBeVisible();
    expect(await tabRun(first), 'the tab keeps no token of a run it let go of').toBeNull();
  });
});

test('where the stream with the token will not open, a Digital Twin shows its events by the visitor cookie', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart&make=twin', async ({ first }, line) => {
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
    line.refuseTokenStreams();
    const answer = line.keepBack(TWIN_ROUTE);
    await runTwin(first, answer);
    await expectTwinProgress(first);
    answer.letIn();
    await expect(twinResult(first)).toBeVisible();
  });
});

test('where the stream with the token will not open, a reload comes up on the id the browser holds', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, secondArrives }, line) => {
    await startPairRun(first);
    await secondArrives();
    line.refuseTokenStreams();
    await first.reload();
    await expect(noRunOnPage(first)).toBeVisible();
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
  });
});

test("the run's token goes with the tab's own requests alone: in no address, no body and no saved file", async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, second, secondArrives }, line) => {
    const asked: Array<{ page: Page; url: string; headers: string; body: string }> = [];
    for (const page of [first, second]) {
      page.on('request', sent => {
        asked.push({ page, url: sent.url(), headers: JSON.stringify(sent.headers()), body: sent.postData() ?? '' });
      });
    }
    await startPairRun(first);
    await secondArrives();
    await first.reload();
    await expect(running(first)).toBeVisible();

    const { runToken } = JSON.parse(await tabRun(first) ?? '{}') as { runToken?: string };
    expect(runToken, 'the tab keeps the token of the run it started').toMatch(/^[\w-]{43}$/);
    expect(await tabRun(second), 'the other tab holds none').toBeNull();

    await stop(first).click();
    await stop(first).click();
    await expect(first.getByText('You stopped the run at turn 1.', { exact: true })).toBeVisible();
    const download = first.waitForEvent('download');
    await first.getByRole('button', { name: 'Open run actions menu' }).click();
    await first.getByRole('menuitem', { name: 'Save', exact: true }).click();
    expect(readFileSync(await (await download).path(), 'utf8')).not.toContain(runToken);

    expect(asked.filter(({ url, body }) => url.includes(runToken!) || body.includes(runToken!))).toEqual([]);
    const carried = asked.filter(({ headers }) => headers.includes(runToken!));
    expect([...new Set(carried.map(({ url }) => new URL(url).pathname))].sort()).toEqual(['/clear', '/events']);
    expect(carried.every(({ page, url }) => page === first && new URL(url).origin === line.url)).toBe(true);
    expect(first.url()).not.toContain(runToken);
    expect(await first.evaluate(() => JSON.stringify({ ...window.localStorage }))).not.toContain(runToken);
    expect(await tabRun(first), 'a stopped run leaves no token').toBeNull();
  });
});

test('a run that went while the connection was down reads as interrupted, in the tab that started it and in one that watched', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async (tabs, line) => {
    const { first, second, secondArrives } = tabs;
    await secondArrives();
    await startPairRun(second);
    await first.goto('/sim?tab=sim');
    await expect(running(first)).toBeVisible();
    expect(await tabRun(first), 'the first tab only watches').toBeNull();

    await whileDown(line, [first, second], async () => {
      expect(await clearRunOf(await newerId(tabs))).toMatchObject({ cleared: true });
    });
    await photograph(second, 'run-gone');
    await expect(second.getByText('The run stopped at turn 1: the server let it go.').filter({ visible: true }).first()).toBeVisible();
    // A reload would find nothing of it, so the notice offers none.
    await expect(second.getByText('The server has let this run go. What it did stays on this page.', { exact: true }).first()).toBeVisible();
    for (const page of [first, second]) {
      await expect(interrupted(page)).toBeVisible();
      await expect(running(page)).toHaveCount(0);
      await expect(stop(page), 'there is nothing left to stop').toHaveCount(0);
      await expect(page.getByText('Aria Chen').filter({ visible: true }).first(), 'what the run did stays').toBeVisible();
    }
  });
});

test("a run held for the tab's older visitor id reads as interrupted once it is gone", async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, id, secondArrives }, line) => {
    await startPairRun(first);
    await secondArrives();
    await whileDown(line, [first], async () => {
      expect(await clearRunOf(id)).toMatchObject({ cleared: true });
    });
    await expect(interrupted(first)).toBeVisible();
  });
});

test('a page whose stream with the token will not open goes on showing its run as running', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, id, secondArrives }, line) => {
    await startPairRun(first);
    await secondArrives();
    // The stream with the token does not open: that says nothing of the run, which goes on.
    line.refuseTokenStreams();
    line.keepStreamsDown(true);
    line.keepStreamsDown(false);
    await expect.poll(() => tabRun(first), { message: 'the tab goes on without its token', timeout: 20_000 }).toBeNull();
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected', { timeout: 20_000 });
    expect(await runHeldFor(id)).toBeTruthy();
    await expect(running(first)).toBeVisible();
    await expect(interrupted(first)).toHaveCount(0);
  });
});

test('a finished run the server let go of stays finished on the page', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, id, secondArrives }, line) => {
    await startShortRun(first);
    await secondArrives();
    await whileDown(line, [first], async () => {
      expect(await clearRunOf(id, line.server)).toMatchObject({ cleared: true });
    });
    await expect.poll(() => tabRun(first), 'the server said the run is gone').toBeNull();
    await expect(first.getByRole('status', { name: /^Simulation status: Complete\./ }).first()).toBeVisible();
    await expect(interrupted(first)).toHaveCount(0);
  }, RUNS_END_SERVER);
});

test('another Start lets go of the run the tab started under its older visitor id', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async tabs => {
    const { first, secondArrives } = tabs;
    await startPairRun(first);
    const { runKey } = await heldByTab(first);
    await secondArrives();
    await pressStart(first);
    await first.waitForURL(url => url.searchParams.get('tab') === 'sim');
    await expectNextRun(tabs, runKey);
    await expect(running(first)).toBeVisible();
  });
});

test('A key removed in Settings reaches the run the tab started under its older visitor id', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=settings', async ({ first, id, secondArrives }) => {
    await saveKey(first, 'openai', 'fixture-openai');
    await startPairRun(first);
    const { runKey } = await heldByTab(first);
    await secondArrives();
    await openTab(first, 'settings');
    // Another key is none of this run's: the server lets go of that key, and the run goes on.
    await saveKey(first, 'anthropic', 'fixture-anthropic');
    await removeKey(first, 'anthropic');
    await expect(keyRow(first, 'anthropic').getByRole('status')).toHaveText(/^Key removed\./);
    expect(await runHeldFor(id), 'a run on another key stays').toBe(runKey);
    // The key it runs on, taken away, has the server let go of it.
    await removeKey(first, 'openai');
    await expect.poll(() => runHeldFor(id), 'the run on that key is gone').toBeNull();
  });
});

test('Run again lets go of the run the tab started under its older visitor id', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async tabs => {
    const { first, secondArrives } = tabs;
    await startShortRun(first);
    const { runKey } = await heldByTab(first);
    await secondArrives();
    await (await againItem(first)).click();
    await expectNextRun(tabs, runKey, RUNS_END_SERVER);
  }, RUNS_END_SERVER);
});

test('a fork lets go of the run the tab started under its older visitor id', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async tabs => {
    const { first, secondArrives } = tabs;
    await startShortRun(first);
    const { runKey } = await heldByTab(first);
    await secondArrives();
    // The scripted runs hold no snapshot to fork from; a run file's do. The page reads a file's results from
    // where the run it showed left off, two leaders in, so the one to fork from comes third.
    const results = [...['Aria Chen', 'Dietrich Voss'].map(leader => ({ leader, summary: {} })), watchPairForkableResult('Aria Chen', 3)];
    await dropRunFile(first, { ...watchPairReplay(3, true), results });
    await openTab(first, 'reports');
    await runAgainFrom(first, 1);
    await first.getByRole('dialog', { name: 'Run again from turn 1' }).getByRole('button', { name: 'Fork', exact: true }).click();
    await expectNextRun(tabs, runKey, RUNS_END_SERVER);
  }, RUNS_END_SERVER);
});

test("a question on the run the tab started, and Clear on the Chat tab, bring the run's token", async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, secondArrives }) => {
    await startShortRun(first);
    await secondArrives();
    const { runKey, header } = await heldByTab(first);
    // Answered here, so no model is asked.
    await first.route('**/chat', route => (route.request().method() === 'POST'
      ? route.fulfill({ json: { reply: 'The greenhouse held.', colonist: 'Lena Ortiz' } })
      : route.fallback()));
    await openTab(first, 'chat');
    const chat = first.getByRole('region', { name: 'Talk with the people of this run', exact: true });
    await chat.getByRole('option', { name: /^Lena Ortiz,/ }).first().click();
    const field = chat.getByRole('textbox', { name: 'Message to Lena', exact: true });
    await field.fill('How was the year?');
    const asked = sentTo(first, '/chat');
    await field.press('Enter');
    const question = await asked;
    expect(question.postDataJSON()).toMatchObject({ runKey });
    expect(question.headers()['x-paracosm-run-token']).toBe(header);
    await expect(chat.getByRole('log').getByText('The greenhouse held.')).toBeVisible();

    await chat.getByRole('button', { name: 'Clear', exact: true }).click();
    const forgets = sentTo(first, '/chat/forget');
    await chat.getByRole('group', { name: 'Clear this conversation with Lena?', exact: true }).getByRole('button', { name: 'Clear it', exact: true }).click();
    expect((await forgets).headers()['x-paracosm-run-token']).toBe(header);
  }, RUNS_END_SERVER);
});

test('a Clear that does not reach the server keeps the run in reach of the tab, and the next Clear lets it go', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, id, secondArrives }) => {
    await startPairRun(first);
    const { runKey } = await heldByTab(first);
    await secondArrives();
    await first.route('**/clear', route => route.abort());
    const failed = first.waitForEvent('requestfailed', sent => new URL(sent.url()).pathname === '/clear' && sent.postData() !== null);
    await clearLocalData(first);
    await failed;
    expect(await runHeldFor(id)).toBe(runKey);
    expect((await heldByTab(first)).runKey, 'the tab keeps the token of a run that goes on').toBe(runKey);

    await first.unroute('**/clear');
    // The page holds no run now, so the header offers no run actions: Settings, which Clear opened, has the control too.
    await clearRunOnScreen(first);
    await expect.poll(() => runHeldFor(id), 'the server let the run go').toBeNull();
    await expect.poll(() => tabRun(first)).toBeNull();
  });
});

test('Clear on a saved replay leaves the run the tab started in its reach', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart', async ({ first, id, secondArrives }) => {
    await startPairRun(first);
    const { runKey } = await heldByTab(first);
    await secondArrives();

    const session = 'a-saved-run';
    const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    await first.route(url => url.pathname === `/sessions/${session}`, route => route.fulfill({ json: {} }));
    await first.route(url => url.pathname === `/sessions/${session}/replay`, route => route.fulfill({
      headers: { 'Content-Type': 'text/event-stream' },
      body: [
        sse('active_scenario', { id: 'mars-genesis', name: 'Mars Genesis', runKey: 'the-replayed-run', forkedFrom: null }),
        ...watchPairReplay(1).events.map(event => sse('sim', event)),
        sse('complete', {}),
        sse('replay_done', {}),
      ].join(''),
    }));
    await first.goto(`/sim?tab=sim&replay=${session}`);
    await expect(first.getByText('Aria Chen').filter({ visible: true }).first()).toBeVisible();
    const cleared = first.waitForResponse(answer => new URL(answer.url()).pathname === '/clear' && answer.request().postData() !== null);
    await clearLocalData(first);
    expect((await cleared).request().postDataJSON()).toEqual({ runKey: 'the-replayed-run' });
    expect(await (await cleared).json()).toMatchObject({ cleared: false });
    expect(await runHeldFor(id)).toBe(runKey);
    expect((await heldByTab(first)).runKey).toBe(runKey);
    await first.goto('/sim?tab=sim');
    await expect(running(first)).toBeVisible();
  });
});
