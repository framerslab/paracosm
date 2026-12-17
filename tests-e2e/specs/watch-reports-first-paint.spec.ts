/**
 * Watch and Reports draw the current state from their first paint: the run
 * the page shows, the saved run it replays, or the empty state when it holds
 * none. No page of another run, and no empty state before a run, paints
 * first and is then replaced.
 *
 * The server is the real one over HTTP (tests-e2e/support/shared-run-server.ts):
 * one finished Mars Genesis pair run of Aria Chen and Dietrich Voss is stored
 * as a session, and no visitor holds a live run there.
 *
 * A frame callback and a mutation observer record the panel from the
 * first document through the expected feed marker and settled view.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { frameCount, observeFeed, openHeldFeed } from '../support/held-feed.js';
import { pairRunFrames } from '../support/pair-run.js';
import { openTab } from '../support/frame.js';
import { forge, frame, sim } from '../support/run-frames.js';
import { pressStart } from '../support/start-run.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored run lives on a local server of its own.');

const SERVER = 'http://127.0.0.1:3462';
const PICTURES = 'test-pictures/watch-first-paint';
/** The heading of each tab's empty state (src/dashboard/src/components/layout/frameWords.ts). */
const EMPTY = { sim: 'No run yet.', reports: 'No report yet.' } as const;
/** The saved run's leaders. */
const SAVED_LEADERS = /Aria Chen|Dietrich Voss/;
const DISTINCT_LEADERS = /Mara Vale|Ellis Shaw/;
const STORED_LEADERS = /Ines Okafor|Tomas Reyes/;
const COMPLETE = /^Simulation status: Complete\./;
/** The leaders a browser stored at its last launch, of a run the server no longer holds. */
const LAUNCHED = [
  { name: 'Ines Okafor', archetype: 'The Engineer' },
  { name: 'Tomas Reyes', archetype: 'The Medic' },
];
/** The key the Run tab stores its last launch's leaders under (src/dashboard/src/hooks/useLastLaunchConfig.ts). */
const LAUNCHED_KEY = 'paracosm:activeRunActors';

test.use({ baseURL: SERVER });

interface Paint {
  /** Milliseconds since the document started. */
  at: number;
  loading: boolean;
  /** The empty state's heading, or null when the panel shows none. */
  empty: string | null;
  /** The panel's words, spaces collapsed. */
  text: string;
}
type Kind = 'loading' | 'empty' | 'run';

/** The loading shapes or a panel with nothing in it yet, the empty state, or a run's page. */
function kindOf(paint: Paint): Kind {
  if (paint.loading || paint.text === '') return 'loading';
  if (paint.empty !== null) return 'empty';
  return 'run';
}

/** Records every state of the open tab's panel from the document's start into window.__paints. */
function recordPaints(): void {
  const paints: Array<Record<string, unknown>> = [];
  (window as unknown as { __paints: typeof paints }).__paints = paints;
  let last = '';
  const record = () => {
    const panel = document.querySelector<HTMLElement>('#tabpanel-sim, #tabpanel-reports');
    if (!panel) return;
    const state = {
      loading: panel.querySelector('[data-testid="tab-loading"]') !== null,
      empty: panel.querySelector('h2[data-text="heading"]')?.textContent ?? null,
      // The closed saved-run menu contains other runs in the DOM.
      text: panel.innerText.replace(/\s+/g, ' ').trim(),
    };
    const key = JSON.stringify(state);
    if (key === last) return;
    last = key;
    paints.push({ at: Math.round(performance.now()), ...state });
  };
  new MutationObserver(record).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  const beforePaint = () => {
    record();
    requestAnimationFrame(beforePaint);
  };
  requestAnimationFrame(beforePaint);
}

async function paintsOf(page: Page): Promise<Paint[]> {
  return page.evaluate(() => (window as unknown as { __paints: Paint[] }).__paints ?? []);
}

/** Wait for the source to finish its replay and for the last update to paint. */
async function settle(page: Page): Promise<Paint[]> {
  await expect.poll(() => frameCount(page, 'replay_done'), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  return paintsOf(page);
}

/** Record Chromium's compositor frames from before navigation to settlement. */
async function captureFrames(page: Page, name: string): Promise<() => Promise<void>> {
  const client = await page.context().newCDPSession(page);
  const directory = `${PICTURES}/${name}`;
  mkdirSync(directory, { recursive: true });
  const acknowledgements: Array<Promise<unknown>> = [];
  let images = 0;
  client.on('Page.screencastFrame', ({ data, sessionId }) => {
    const image = String(++images).padStart(4, '0');
    // A frame that arrives as the screencast stops is acknowledged to a page that is closing: that answer
    // can fail, and the recording does not depend on it.
    acknowledgements.push(client.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined));
    writeFileSync(`${directory}/${image}.png`, Buffer.from(data, 'base64'));
  });
  await client.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  return async () => {
    await client.send('Page.stopScreencast');
    await Promise.all(acknowledgements);
    await client.detach();
    expect(images, name).toBeGreaterThan(0);
    await page.screenshot({ path: `${directory}/settled.png` });
  };
}

async function recordPage(page: Page): Promise<void> {
  await page.addInitScript(recordPaints);
  await observeFeed(page);
}

/** The recorded states as lines a failure prints. */
function said(paints: Paint[]): string {
  return paints.map(paint => `${paint.at} ms ${kindOf(paint)}: ${paint.text.slice(0, 120)}`).join('\n');
}

/** Opens Watch and Reports in `context` and checks each paints its empty state and nothing of a run. */
async function expectEmptyFromFirstPaint(context: BrowserContext, leaders: RegExp | null, label: string): Promise<void> {
  for (const tab of ['sim', 'reports'] as const) {
    const page = await context.newPage();
    await recordPage(page);
    const finishPictures = await captureFrames(page, `${label}-${tab}`);
    try {
      await page.goto(`/sim?tab=${tab}`);
      await expect(page.locator(`#tabpanel-${tab}`).getByRole('heading', { name: EMPTY[tab], exact: true })).toBeVisible({ timeout: 20_000 });
      const paints = await settle(page);
      await finishPictures();
      expect(paints.length, `${label}, ${tab}: states recorded`).toBeGreaterThan(0);
      const final = paints.at(-1)!;
      expect(kindOf(final), `${label}, ${tab}: the settled state\n${said(paints)}`).toBe('empty');
      expect(paints.filter(paint => kindOf(paint) === 'run').map(paint => paint.text),
        `${label}, ${tab}: no state shows a run's page\n${said(paints)}`).toEqual([]);
      expect(paints.filter(paint => kindOf(paint) === 'empty' && paint.empty !== EMPTY[tab]).map(paint => paint.empty),
        `${label}, ${tab}: the empty state is the tab's own`).toEqual([]);
      if (leaders) {
        expect(paints.filter(paint => leaders.test(paint.text)).map(paint => paint.text),
          `${label}, ${tab}: no state names another run's leaders\n${said(paints)}`).toEqual([]);
      }
    } finally {
      await page.close();
    }
  }
}

async function savedRunId(page: Page): Promise<string> {
  const res = await page.request.get(`${SERVER}/sessions`);
  expect(res.ok()).toBe(true);
  const { sessions } = await res.json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  return sessions[0].id;
}

test('a fresh browser paints the empty Watch and Reports and nothing of a run', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER });
  try {
    await expectEmptyFromFirstPaint(context, null, 'fresh');
  } finally {
    await context.close();
  }
});

test('a browser that watched the saved run paints none of it on the next Watch and Reports', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER });
  try {
    const watching = await context.newPage();
    const id = await savedRunId(watching);
    await watching.goto(`/sim?replay=${encodeURIComponent(id)}&tab=sim`);
    await expect(watching.getByRole('status').filter({ hasText: /^Watching a saved run/i })).toBeVisible();
    const watch = watching.locator('#tabpanel-sim');
    await expect(watch.locator('#watch-turn-heading')).toBeVisible({ timeout: 20_000 });
    await expect(watch.getByRole('button', { name: 'Aria Chen', exact: true })).toBeVisible();
    await watching.close();

    await expectEmptyFromFirstPaint(context, SAVED_LEADERS, 'after-replay');
  } finally {
    await context.close();
  }
});

test('a browser whose last launch the server no longer holds paints none of its leaders', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER });
  try {
    await context.addInitScript(([key, value]) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
    }, [LAUNCHED_KEY, JSON.stringify(LAUNCHED)] as const);
    await expectEmptyFromFirstPaint(context, /Ines Okafor|Tomas Reyes/, 'after-launch');
  } finally {
    await context.close();
  }
});

for (const tab of ['reports', 'sim'] as const) {
  test(`the saved run's replay on ${tab === 'sim' ? 'Watch' : 'Reports'} never paints the empty state or another run first`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: SERVER });
    try {
      // The browser also holds the leaders of a launch the server does not
      // hold, which the page drew before the stream answered: a run's page
      // that names them is another run's.
      await context.addInitScript(([key, value]) => {
        if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
      }, [LAUNCHED_KEY, JSON.stringify(LAUNCHED)] as const);
      const probe = await context.newPage();
      const id = await savedRunId(probe);
      await probe.close();
      const page = await context.newPage();
      if (tab === 'sim') await page.setViewportSize({ width: 390, height: 844 });
      await recordPage(page);
      let beginReplay = () => {};
      const replayHeld = new Promise<void>(resolve => { beginReplay = resolve; });
      const renameLeaders = (body: string) => body.replaceAll('Aria Chen', 'Mara Vale').replaceAll('Dietrich Voss', 'Ellis Shaw');
      await page.route(`**/sessions/${id}`, async route => {
        const response = await route.fetch();
        await route.fulfill({ response, body: renameLeaders(await response.text()) });
      });
      await page.route('**/sessions/*/replay*', async route => {
        await replayHeld;
        const body = renameLeaders([...pairRunFrames(), frame('replay_done', {})].join(''));
        await route.fulfill({ contentType: 'text/event-stream', body });
      });
      const finishPictures = await captureFrames(page, `replay-${tab}`);
      const scenario = page.waitForResponse(response => new URL(response.url()).pathname === '/scenario');
      try {
        await page.goto(`/sim?replay=${encodeURIComponent(id)}&tab=${tab}`);
        expect((await scenario).ok()).toBe(true);
        const panel = page.locator(`#tabpanel-${tab}`);
        await expect(panel.getByTestId('tab-loading')).toBeVisible();
        beginReplay();

        await expect(page.getByRole('status', { name: COMPLETE })).toBeVisible();
        // While the run plays on a phone its saved-run sentence is folded into one line (#581): the leaders
        // show on the page itself, as each colony's key.
        await expect(panel.getByText(DISTINCT_LEADERS).filter({ visible: true }).first()).toBeVisible();
        if (tab === 'sim') {
          await expect(panel.locator('#watch-turn-heading')).toContainText(/Turn [12]/);
        } else {
          await expect(panel.locator('#turn-2')).toBeVisible();
        }
        const paints = await settle(page);
        await finishPictures();
        expect(kindOf(paints.at(-1)!), `replay, ${tab}: the settled state\n${said(paints)}`).toBe('run');
        expect(paints.filter(paint => paint.empty === EMPTY[tab] ||
          SAVED_LEADERS.test(paint.text) || STORED_LEADERS.test(paint.text))
          .map(paint => paint.text.slice(0, 120)), said(paints)).toEqual([]);
      } finally {
        beginReplay();
      }
    } finally {
      await context.close();
    }
  });
}

for (const tab of ['sim', 'reports'] as const) {
  for (const failure of ['slow', '503'] as const) {
    test(`${tab} waits for the scenario on a ${failure} response`, async ({ page }) => {
      const feed = await openHeldFeed(page, [
        frame('connected', {}),
        frame('active_scenario', { id: 'atlas-lab', runKey: 'old-atlas-run' }),
        frame('complete', {}),
        frame('replay_done', {}),
      ]);
      await page.addInitScript(recordPaints);
      let answerScenario = () => {};
      const scenarioHeld = new Promise<void>(resolve => { answerScenario = resolve; });
      let requests = 0;
      await page.route('**/scenario', async route => {
        if (++requests === 1 && failure === '503') {
          await route.fulfill({ status: 503 });
          return;
        }
        await scenarioHeld;
        await route.continue();
      });
      try {
        await page.goto(`/sim?tab=${tab}`);
        await expect.poll(() => frameCount(page, 'replay_done')).toBe(1);
        const panel = page.locator(`#tabpanel-${tab}`);
        await expect(panel.getByText('Checking the scenario. Retrying.', { exact: true })).toBeVisible({ timeout: 12_000 });
        await expect(page.getByRole('status', { name: COMPLETE })).toHaveCount(0);
        await expect(panel.getByRole('heading', { name: EMPTY[tab], exact: true })).toHaveCount(0);

        answerScenario();
        await expect(panel.getByRole('heading', { name: EMPTY[tab], exact: true })).toBeVisible();
        const paints = await settle(page);
        expect(paints.filter(paint => kindOf(paint) === 'run'), said(paints)).toEqual([]);
      } finally {
        answerScenario();
        await page.close();
        feed.close();
      }
    });
  }
}

test('after a run key is pressed, Watch keeps the words the press began with until turn 1', async ({ page }) => {
  const feed = await openHeldFeed(page, [frame('connected', {}), frame('replay_done', {})]);
  // The page the press opened hands its wait on as it loads the run's page (onePress.ts, carryOnePressWait).
  await page.addInitScript(actors => {
    localStorage.setItem('paracosm:launchPending', '1');
    localStorage.setItem('paracosm:activeRunActors', actors);
    sessionStorage.setItem('paracosm:one-press-wait', JSON.stringify({ since: Date.now() - 2000, carry: Date.now() }));
  }, JSON.stringify(LAUNCHED));
  try {
    await page.goto('/sim?tab=sim');
    await expect.poll(() => frameCount(page, 'replay_done')).toBe(1);
    const watch = page.locator('#tabpanel-sim');
    const wait = watch.getByTestId('one-press-status');
    await expect(wait).toHaveAttribute('data-stage', 'starting');
    await expect(wait.getByText('Turn 1 shows here as soon as it arrives.', { exact: true })).toBeVisible();
    await expect(wait.getByTestId('one-press-clock')).toHaveText(/^\d+ s so far\.$/);
    await expect(watch.getByText('Launching Simulation...', { exact: true })).toHaveCount(0);

    feed.send(frame('active_scenario', { id: 'mars-genesis', runKey: 'new-quickstart' }),
      frame('status', { phase: 'starting', maxTurns: 2 }));
    await expect.poll(() => frameCount(page, 'active_scenario')).toBe(1);
    await expect(wait).toBeVisible();
    await expect(watch.getByText('Launching Simulation...', { exact: true })).toHaveCount(0);
    const actors = [
      { name: 'Mara Vale', archetype: 'The Engineer' },
      { name: 'Ellis Shaw', archetype: 'The Medic' },
    ];
    feed.send(frame('status', { phase: 'parallel', actors }));
    await expect(watch.getByRole('button', { name: actors[0].name, exact: true })).toBeVisible();
    await expect(wait).toHaveCount(0);
  } finally {
    await page.close();
    feed.close();
  }
});

/**
 * Opens the run's page a run key's press led to: the page before handed on
 * the press's wait, begun `ago` milliseconds back. The visitor holds a key of
 * their own, so the Run tab's Start can start a run of theirs. The page is
 * set up once: the page a later launch opens is left as that launch makes it.
 */
async function openPressLedPage(page: Page, ago: number) {
  const feed = await openHeldFeed(page, [frame('connected', {}), frame('replay_done', {})]);
  await page.addInitScript(({ actors, ago }) => {
    if (sessionStorage.getItem('test:press-led')) return;
    sessionStorage.setItem('test:press-led', '1');
    sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-fixture"}');
    localStorage.setItem('paracosm:launchPending', '1');
    localStorage.setItem('paracosm:activeRunActors', actors);
    sessionStorage.setItem('paracosm:one-press-wait', JSON.stringify({ since: Date.now() - ago, carry: Date.now() }));
  }, { actors: JSON.stringify(LAUNCHED), ago });
  await page.goto('/sim?tab=sim');
  await expect.poll(() => frameCount(page, 'replay_done')).toBe(1);
  return feed;
}

/** Presses the Run tab's Start; the server takes the run and the page opens it on Watch, with no frame of it yet. */
async function startFromRunTab(page: Page): Promise<void> {
  await page.route('**/setup', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ redirect: '/sim', runKey: 'run-tab-launch' }),
  }), { times: 1 });
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  await pressStart(page);
  await page.waitForURL(url => url.searchParams.get('tab') === 'sim', { waitUntil: 'load' });
  await expect.poll(() => frameCount(page, 'replay_done')).toBe(1);
}

/** Watch on a page a Run tab launch opened: the launch's own spinner, not the press's words or clock. */
async function expectOwnWait(page: Page): Promise<void> {
  const watch = page.locator('#tabpanel-sim');
  await expect(watch.getByText('Launching Simulation...', { exact: true })).toBeVisible();
  await expect(watch.getByTestId('one-press-status')).toHaveCount(0);
  await expect(watch.getByTestId('one-press-clock')).toHaveCount(0);
}

test('a Run tab launch from the run a press led to shows its own wait, not the press’s', async ({ page }) => {
  // A press begun two minutes back: a carried wait would show its clock past 100 s.
  const feed = await openPressLedPage(page, 120_000);
  try {
    const watch = page.locator('#tabpanel-sim');
    await expect(watch.getByTestId('one-press-status')).toHaveAttribute('data-stage', 'starting');
    feed.send(frame('active_scenario', { id: 'mars-genesis', runKey: 'new-quickstart' }),
      frame('status', { phase: 'parallel', actors: [
        { name: 'Mara Vale', archetype: 'The Engineer' },
        { name: 'Ellis Shaw', archetype: 'The Medic' },
      ] }));
    await expect(watch.getByRole('button', { name: 'Mara Vale', exact: true })).toBeVisible();
    await expect(watch.getByTestId('one-press-status')).toHaveCount(0);

    await startFromRunTab(page);
    await expectOwnWait(page);
  } finally {
    await page.close();
    feed.close();
  }
});

test('a Run tab launch made while a press’s run is still starting shows its own wait, not the press’s', async ({ page }) => {
  const feed = await openPressLedPage(page, 120_000);
  try {
    await expect(page.locator('#tabpanel-sim').getByTestId('one-press-status')).toHaveAttribute('data-stage', 'starting');
    await startFromRunTab(page);
    await expectOwnWait(page);
  } finally {
    await page.close();
    feed.close();
  }
});

// The visitor leaves Watch before the press's run draws. A Settings launch from the page later, made before or
// after that run drew with Watch closed, shows the launch's own wait when its run opens on Watch.
for (const drawn of [false, true]) {
  test(`a Settings launch made after leaving Watch ${drawn ? 'while the press’s run drew' : 'before the press’s run drew'} shows its own wait, not the press’s`, async ({ page }) => {
    const feed = await openPressLedPage(page, 120_000);
    try {
      const watch = page.locator('#tabpanel-sim');
      await expect(watch.getByTestId('one-press-status')).toHaveAttribute('data-stage', 'starting');
      await openTab(page, 'settings');
      await expect(watch).toHaveCount(0);
      feed.send(frame('active_scenario', { id: 'mars-genesis', runKey: 'new-quickstart' }),
        frame('status', { phase: 'starting', maxTurns: 2 }));
      await expect.poll(() => frameCount(page, 'active_scenario')).toBe(1);
      // The press's run draws its leaders' column with its first turn while Watch is closed.
      if (drawn) {
        feed.send(sim('Mara Vale', 'turn_start', { turn: 1 }));
        await expect.poll(() => frameCount(page, 'sim')).toBe(1);
      }

      await page.route('**/setup', route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ redirect: '/sim', runKey: 'settings-launch' }),
      }), { times: 1 });
      const launch = page.getByRole('button', { name: 'Launch simulation', exact: true });
      await expect(launch).toBeEnabled();
      await launch.click();
      await page.waitForURL(url => url.searchParams.get('tab') === 'sim');
      // The server opens the Settings launch's run on the feed before its first turn.
      feed.send(frame('active_scenario', { id: 'mars-genesis', runKey: 'settings-launch' }),
        frame('status', { phase: 'starting', maxTurns: 2 }));
      await expect.poll(() => frameCount(page, 'active_scenario')).toBe(2);
      await expectOwnWait(page);
    } finally {
      await page.close();
      feed.close();
    }
  });
}

test('Watch shows only the launch indicator until the run sends its roster', async ({ page }) => {
  const feed = await openHeldFeed(page, [frame('connected', {}), frame('replay_done', {})]);
  await page.addInitScript(actors => {
    localStorage.setItem('paracosm:launchPending', '1');
    localStorage.setItem('paracosm:activeRunActors', actors);
  }, JSON.stringify(LAUNCHED));
  try {
    await page.goto('/sim?tab=sim');
    await expect.poll(() => frameCount(page, 'replay_done')).toBe(1);
    const watch = page.locator('#tabpanel-sim');
    await expect(watch.getByText('Launching Simulation...', { exact: true })).toBeVisible();
    await expect(watch.locator('.leaders-row')).toHaveCount(0);
    await expect(watch.getByText(/Aria Chen|Dietrich Voss|Ines Okafor|Tomas Reyes/).filter({ visible: true })).toHaveCount(0);

    feed.send(frame('active_scenario', { id: 'mars-genesis', runKey: 'new-quickstart' }),
      frame('status', { phase: 'starting', maxTurns: 2 }));
    await expect.poll(() => frameCount(page, 'active_scenario')).toBe(1);
    await expect(watch.getByText('Launching Simulation...', { exact: true })).toBeVisible();
    await expect(watch.locator('.leaders-row')).toHaveCount(0);
    const actors = [
      { name: 'Mara Vale', archetype: 'The Engineer' },
      { name: 'Ellis Shaw', archetype: 'The Medic' },
    ];
    feed.send(frame('status', { phase: 'parallel', actors }));
    await expect(watch.getByRole('button', { name: actors[0].name, exact: true })).toBeVisible();
  } finally {
    await page.close();
    feed.close();
  }
});

test('Reports waits for the first turn of an identified run that is starting', async ({ page }) => {
  const [opener, starting, ...remaining] = pairRunFrames();
  const feed = await openHeldFeed(page, [frame('connected', {}), opener, starting, frame('replay_done', {})]);
  await page.addInitScript(recordPaints);
  try {
    await page.goto('/sim?tab=reports');
    const reports = page.locator('#tabpanel-reports');
    await expect(reports.getByRole('status').filter({ hasText: 'Awaiting first turn' })).toBeVisible();
    feed.send(...remaining);
    await expect(reports.locator('#turn-2')).toBeVisible();
    const paints = await settle(page);
    expect(paints.filter(paint => paint.empty === EMPTY.reports), said(paints)).toEqual([]);
  } finally {
    await page.close();
    feed.close();
  }
});

test('Watch never resolves to empty when the first feed connection fails and its retry finds a run', async ({ page }) => {
  const initial = [frame('connected', {}), ...pairRunFrames(), frame('replay_done', {})];
  const feed = await openHeldFeed(page, initial);
  await page.addInitScript(recordPaints);
  let attempts = 0;
  await page.route('**/events', async route => {
    if (++attempts > 1) {
      await route.fallback();
      return;
    }
    await expect(page.locator('#tabpanel-sim').getByTestId('tab-loading')).toBeVisible();
    await route.fulfill({ status: 503 });
  });
  try {
    await page.goto('/sim?tab=sim');
    await expect(page.getByRole('status', { name: COMPLETE })).toBeVisible();
    const paints = await settle(page);
    expect(paints.filter(paint => paint.empty === EMPTY.sim), said(paints)).toEqual([]);
  } finally {
    await page.close();
    feed.close();
  }
});

test('a live forge after the replay marker toasts even when both frames waited for the scenario', async ({ page }) => {
  const [opener, starting, parallel] = pairRunFrames();
  const feed = await openHeldFeed(page, [
    frame('connected', {}), opener, starting, parallel,
    forge('Aria Chen', 1, 2035, 'engineering', 'earlier_forge', 'Historical forge.', 0.98),
    frame('replay_done', {}),
    forge('Aria Chen', 1, 2035, 'engineering', 'held_live_forge', 'New live forge.', 0.98),
  ]);
  let answerScenario = () => {};
  const scenarioHeld = new Promise<void>(resolve => { answerScenario = resolve; });
  await page.route('**/scenario', async route => {
    await scenarioHeld;
    await route.continue();
  });
  await page.addInitScript(() => localStorage.setItem('paracosm:forgeToasts', '1'));
  try {
    await page.goto('/sim?tab=sim');
    await expect.poll(() => frameCount(page, 'sim')).toBe(2);
    answerScenario();
    const notifications = page.getByRole('status', { name: 'Notifications' });
    await expect(notifications.getByText('ENGINEERING · forged held_live_forge', { exact: true })).toBeVisible();
    await expect(notifications.getByText(/earlier_forge/)).toHaveCount(0);
  } finally {
    answerScenario();
    await page.close();
    feed.close();
  }
});
