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
 * engine and a pair run that holds until it is stopped.
 */
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer, request, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { twinEvents, twinRows } from '../support/digital-twin-run.js';
import { openTab } from '../support/frame.js';
import { noRunOnPage, pressStart } from '../support/start-run.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stub engine runs on a local server of its own.');
const PORT = 3457;
const SERVER = `http://127.0.0.1:${PORT}`;
const TWIN_ROUTE = '/api/quickstart/simulate-intervention';
const TWIN_ROWS = twinRows(twinEvents('Cautious Methodical Evaluator'));

const running = (page: Page) => page.getByRole('status', { name: /^Simulation status: Running\./ });
const connection = (page: Page) => page.locator('#main-content');
const stop = (page: Page) => page.getByRole('button', { name: 'Stop the run', exact: true });

/** What stands between the browser and the server. */
interface Line {
  url: string;
  /** Keeps back the answer to the next request for `path`: `answered` resolves once the server has answered, and `letIn()` passes it on. */
  keepBack(path: string): { answered: Promise<void>; letIn: () => void };
  /** Cuts every open event stream and lets none through until it is called with false. */
  keepStreamsDown(down: boolean): void;
  /** Answers each stream that carries a run's token with a page of its own from here on, as a filter between a browser and its server can. */
  refuseTokenStreams(): void;
  close(): Promise<void>;
}

async function openLine(): Promise<Line> {
  const kept = new Map<string, { answered: () => void; letIn: Promise<void> }>();
  const streams = new Set<ServerResponse>();
  let refusesTokenStreams = false;
  let streamsDown = false;
  const line = createServer((req, res) => {
    const path = new URL(req.url ?? '/', SERVER).pathname;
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
    const up = request({ host: '127.0.0.1', port: PORT, path: req.url, method: req.method, headers: req.headers }, async answer => {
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
async function runHeldFor(id: string): Promise<unknown> {
  const res = await fetch(`${SERVER}/results`, { headers: { Cookie: `paracosm_visitor=${id}` } });
  return (await res.json() as { runKey?: unknown }).runKey;
}

/** Lets go of the run the server holds for a visitor id, as another page of that id's would. */
async function clearRunOf(id: string | undefined): Promise<unknown> {
  const res = await fetch(`${SERVER}/clear`, { method: 'POST', headers: { Cookie: `paracosm_visitor=${id}` } });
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

/** Runs the Digital Twin card's first example and waits until the server has answered, while `answer` keeps that from the page. */
async function runTwin(page: Page, answer: { answered: Promise<void> }): Promise<void> {
  await page.getByRole('button', { name: 'Patient · treatment' }).click();
  await page.getByRole('button', { name: 'Run digital twin' }).click();
  // The server answers once the run is over: what the page shows from here came on its stream.
  await answer.answered;
  await expect(page.getByRole('heading', { name: /Digital Twin · Running/ })).toBeVisible();
}

/** The whole run is on the twin's progress view. */
async function expectTwinProgress(page: Page): Promise<void> {
  await expect(page.getByText(`${TWIN_ROWS} events`, { exact: true })).toBeVisible();
  await expect(page.getByText('Turn 2: HbA1c is falling.')).toBeVisible();
  await expect(page.getByText('Waiting for the first server event')).toHaveCount(0);
}

async function withTabs(browser: Browser, address: string, body: (tabs: Tabs, line: Line) => Promise<void>): Promise<void> {
  const line = await openLine();
  try {
    const tabs = await openTwoFirstTabs(browser, line, address);
    try {
      await body(tabs, line);
    } finally {
      const newer = await visitorId(tabs.context);
      await tabs.context.close();
      // A pair run on this server holds until it is stopped.
      for (const id of new Set([tabs.id, newer])) await clearRunOf(id);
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
    await expect(first.getByRole('heading', { name: 'Digital Twin · Intervention Result' })).toBeVisible();
    await expect(first.getByRole('heading', { name: `Playback · ${TWIN_ROWS} / ${TWIN_ROWS} events` })).toBeVisible();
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
    await expect(first.getByRole('heading', { name: 'Digital Twin · Intervention Result' })).toBeVisible();
    await first.getByRole('button', { name: 'Clear · run another' }).click();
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
    await expect(first.getByRole('heading', { name: 'Digital Twin · Intervention Result' })).toBeVisible();
    await first.getByRole('button', { name: 'Clear · run another' }).click();
    await startPairRun(second);
    await expect(running(first)).toBeVisible();
  });
});

test('a tab whose Digital Twin the server refused shows the run another tab starts next', async ({ browser }) => {
  await withTabs(browser, '/sim?tab=quickstart&make=twin', async ({ first, second, secondArrives }) => {
    await expect(connection(first)).toHaveAttribute('data-run-connection', 'connected');
    await secondArrives();
    await first.route(`**${TWIN_ROUTE}`, route => route.fulfill({ status: 503, json: { error: 'The server is running 3 simulations right now.' } }));
    await first.getByRole('button', { name: 'Patient · treatment' }).click();
    await first.getByRole('button', { name: 'Run digital twin' }).click();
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
    await first.getByRole('button', { name: 'Run digital twin' }).click();
    const { runKey, runToken } = (await launch).postDataJSON() as { runKey: string; runToken: string };
    await expect(first.getByRole('heading', { name: /Digital Twin · Running/ })).toBeVisible();

    first.once('dialog', dialog => { void dialog.accept(); });
    // The page also posts a /clear that names no run, for the one its browser's id has.
    const clear = first.waitForRequest(sent => new URL(sent.url()).pathname === '/clear' && sent.postData() !== null);
    await first.getByRole('button', { name: 'Open run actions menu' }).click();
    await first.getByRole('menuitem', { name: 'Clear local data' }).click();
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
    await expect(first.getByRole('heading', { name: 'Digital Twin · Intervention Result' })).toBeVisible();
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
