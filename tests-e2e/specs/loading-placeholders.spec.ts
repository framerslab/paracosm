/**
 * Every dashboard view waits for its content the same calm way
 * (src/dashboard/src/components/shared/Loading.tsx):
 *
 * - For the first 400 ms of a load only the view's frame shows. A load that
 *   answers in that time never shows a placeholder.
 * - After that a still placeholder shows in the content's own layout, and the
 *   content lands in the same boxes: each placeholder box lies within 8 px of
 *   the content box that replaces it, and the panel's height changes by at
 *   most 8 px.
 * - A load that fails shows a short status line and a Retry key, never a
 *   placeholder that stays, and Retry loads the content.
 *
 * Watch and Reports open a saved six-turn pair run on its own server
 * (tests-e2e/support/six-turn-run-server.ts); Library lists the stored run of
 * tests-e2e/support/shared-run-server.ts. Each journey records the page every
 * 50 ms from navigation: the loading phase, every placeholder box shown, and
 * where each content box lands. A throttled connection is Chromium's own
 * network emulation (300 ms of latency on every request). The frames of each
 * journey at 1440 px are saved as a strip, one frame every 50 ms, under
 * test-pictures/loading-placeholders/, which CI uploads.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect, type CDPSession, type Page } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on local servers of their own.');

const SIX_TURN_SERVER = 'http://127.0.0.1:3468';
const SHARED_RUN_SERVER = 'http://127.0.0.1:3462';
const PICTURES = 'test-pictures/loading-placeholders';
/** The delay before a placeholder shows (PLACEHOLDER_DELAY_MS). */
const DELAY_MS = 400;
/** How far a placeholder box may lie from its content box, and how much the panel may change. */
const TOLERANCE = 8;
/** The mark a loading part leaves at the start of its count (LOADING_START_MARK in Loading.tsx). */
const LOADING_START_MARK = 'paracosm:loading-start';
/** One recorded frame every this many milliseconds. */
const STEP_MS = 50;
const WIDE = { width: 1440, height: 900 };

interface Box { x: number; y: number; width: number; height: number }
interface Tick {
  at: number;
  /** The phase of each loading frame on the page. */
  phases: string[];
  /** Each placeholder box shown (its frame past the delay), by name. */
  placeholders: Record<string, Box>;
  /** Each content box, by name, or null while it is absent or still a placeholder. */
  content: Record<string, Box | null>;
  panel: number | null;
}
interface Recording {
  ticks: Tick[];
  /** When the observer first saw a loading part in the document, or null. */
  mountAt: number | null;
  /** The earliest start a loading part counted from (its performance mark), or null. */
  startAt: number | null;
  navigatedAt: number;
}

/** A view's journey: its address, its panel, and its content boxes by the name of the placeholder box each replaces. */
interface View {
  name: string;
  server: string;
  path: string;
  panel: string;
  content: Record<string, string>;
  /** Boxes whose height follows their words; only their position and width are compared. */
  heightFollowsWords: string[];
  /** The content that says the view has drawn. */
  drawn: string;
}

const WATCH: View = {
  name: 'watch',
  server: SIX_TURN_SERVER,
  // The address that names the run's end opens Watch on its verdict, as the content below reads it.
  path: '/sim?replay=ID&tab=sim&watchTurn=end',
  panel: '#tabpanel-sim',
  content: {
    'run-bar': '#tabpanel-sim [data-run-bar]',
    'colony-1': '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="1"]',
    'colony-2': '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="2"]',
    verdict: '#watch-verdict-outcome',
    'run-status': 'section[aria-label="Run status"]',
  },
  // The headline wraps where its words are long, and the colonies take the height the words and the figure leave.
  heightFollowsWords: ['verdict', 'colony-1', 'colony-2'],
  drawn: '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="2"]',
};

const REPORTS: View = {
  name: 'reports',
  server: SIX_TURN_SERVER,
  path: '/sim?replay=ID&tab=reports',
  panel: '#tabpanel-reports',
  content: {
    report: '#tabpanel-reports .reports-content',
    'report-title': '#tabpanel-reports #report-result',
    'report-words': '#tabpanel-reports nav[aria-label="Report sections"]',
    'run-status': 'section[aria-label="Run status"]',
  },
  heightFollowsWords: ['report-title'],
  drawn: '#tabpanel-reports #report-result',
};

const LIBRARY: View = {
  name: 'library',
  server: SHARED_RUN_SERVER,
  path: '/sim?tab=library',
  panel: '#tabpanel-library',
  // The tab can turn into a visitor's list or a first visit's examples, so its placeholder holds what both have:
  // the heading, and the open run beside the runs. Where a first visit's row and verdict land is
  // library-runs-table.spec.ts's.
  content: {
    'library-title': '#tabpanel-library h2',
    'run-panel': '#tabpanel-library [data-testid="library-run-panel"]',
  },
  heightFollowsWords: [],
  drawn: '#tabpanel-library [data-run-card]',
};

/** Records the page every 50 ms from the document's start into window.__ticks. */
function recordTicks(config: { panel: string; content: Record<string, string>; step: number }): void {
  const ticks: unknown[] = [];
  const page = window as unknown as { __ticks: unknown[]; __mountAt: number | null };
  page.__ticks = ticks;
  page.__mountAt = null;
  const boxOf = (element: Element) => {
    const r = element.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  };
  const mounted = () => {
    if (page.__mountAt === null && document.querySelector('[data-loading-phase]')) page.__mountAt = performance.now();
  };
  const tick = () => {
    mounted();
    const frames = Array.from(document.querySelectorAll<HTMLElement>('[data-loading-phase]'));
    // A placeholder box counts as shown when the browser draws it, whatever
    // its frame's phase says.
    const placeholders: Record<string, unknown> = {};
    for (const box of Array.from(document.querySelectorAll<HTMLElement>('[data-loading-phase] [data-placeholder-box], [data-loading-phase][data-placeholder-box]'))) {
      if (box.dataset.placeholderBox && box.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
        placeholders[box.dataset.placeholderBox] = boxOf(box);
      }
    }
    const content: Record<string, unknown> = {};
    for (const [name, selector] of Object.entries(config.content)) {
      const element = document.querySelector(selector);
      content[name] = element && !element.closest('[data-loading-phase]') ? boxOf(element) : null;
    }
    const panel = document.querySelector(config.panel);
    ticks.push({
      at: performance.now(),
      phases: frames.map(frame => frame.dataset.loadingPhase ?? ''),
      placeholders,
      content,
      panel: panel ? panel.getBoundingClientRect().height : null,
    });
  };
  new MutationObserver(mounted).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-loading-phase'] });
  setInterval(tick, config.step);
}

async function recordingOf(page: Page, navigatedAt: number): Promise<Recording> {
  const { ticks, mountAt, startAt } = await page.evaluate(mark => {
    const record = window as unknown as { __ticks: Tick[]; __mountAt: number | null };
    const starts = performance.getEntriesByName(mark, 'mark').map(entry => entry.startTime);
    return { ticks: record.__ticks, mountAt: record.__mountAt, startAt: starts.length ? Math.min(...starts) : null };
  }, LOADING_START_MARK);
  return { ticks, mountAt, startAt, navigatedAt };
}

/** The frames Chromium paints from before navigation, kept with their times. */
async function startFrames(page: Page): Promise<{ client: CDPSession; frames: Array<{ at: number; data: string }> }> {
  const client = await page.context().newCDPSession(page);
  const frames: Array<{ at: number; data: string }> = [];
  client.on('Page.screencastFrame', ({ data, sessionId, metadata }) => {
    frames.push({ at: (metadata.timestamp ?? Date.now() / 1000) * 1000, data });
    void client.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
  return { client, frames };
}

/**
 * Saves the strip of a journey: the frame on screen every 50 ms from
 * navigation for `span` milliseconds, laid out ten to a row and labelled
 * with its time, drawn by the browser itself.
 */
async function saveStrip(page: Page, recorded: { client: CDPSession; frames: Array<{ at: number; data: string }> }, startedAt: number, name: string, span = 1_500): Promise<void> {
  await recorded.client.send('Page.stopScreencast').catch(() => {});
  await recorded.client.detach().catch(() => {});
  const shots: Array<{ at: number; data: string | null }> = [];
  for (let at = 0; at <= span; at += STEP_MS) {
    const shown = recorded.frames.filter(frame => frame.at <= startedAt + at).at(-1);
    shots.push({ at, data: shown?.data ?? null });
  }
  mkdirSync(PICTURES, { recursive: true });
  const strip = await page.context().newPage();
  try {
    await strip.setViewportSize({ width: 2000, height: 600 });
    const cells = shots.map(shot => `<figure>${shot.data ? `<img src="data:image/jpeg;base64,${shot.data}">` : '<div class="none"></div>'}<figcaption>${shot.at} ms</figcaption></figure>`).join('');
    await strip.setContent(`<!doctype html><style>
      body { margin: 0; padding: 12px; background: #fff; font: 14px/1.4 system-ui, sans-serif; color: #111; }
      main { display: grid; grid-template-columns: repeat(10, 192px); gap: 8px; }
      figure { margin: 0; }
      img, .none { display: block; width: 192px; height: 120px; object-fit: cover; object-position: top left; border: 1px solid #999; background: #eee; }
      figcaption { padding-top: 2px; }
    </style><main>${cells}</main>`);
    await strip.screenshot({ path: `${PICTURES}/${name}.png`, fullPage: true });
  } finally {
    await strip.close();
  }
}

async function savedRunId(page: Page, server: string): Promise<string> {
  const res = await page.request.get(`${server}/sessions`);
  expect(res.ok()).toBe(true);
  const { sessions } = await res.json() as { sessions: Array<{ id: string }> };
  expect(sessions.length).toBeGreaterThan(0);
  return sessions[0].id;
}

/** Opens `view` at 1440 px, optionally on a throttled connection, and records it until its content has drawn and settled. */
async function journey(page: Page, view: View, { throttled, strip, holdData }: { throttled: boolean; strip: string; holdData?: (url: URL) => boolean }): Promise<Recording> {
  await page.setViewportSize(WIDE);
  const id = view.path.includes('ID') ? await savedRunId(page, view.server) : '';
  await page.addInitScript(recordTicks, { panel: view.panel, content: view.content, step: STEP_MS });
  const recorded = await startFrames(page);
  if (throttled) {
    const network = await page.context().newCDPSession(page);
    await network.send('Network.enable');
    await network.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: -1, uploadThroughput: -1 });
  }
  // The view's own data answers a second late, so its placeholder shows
  // whatever else the connection is quick to send.
  if (holdData) {
    await page.route(holdData, async route => {
      await new Promise(resolve => setTimeout(resolve, 1_000));
      await route.fallback();
    });
  }
  const startedAt = Date.now();
  try {
    await page.goto(`${view.server}${view.path.replace('ID', encodeURIComponent(id))}`);
    await expect(page.locator(view.drawn).first()).toBeVisible({ timeout: 30_000 });
    // Let the content settle: its fade, a late figure, the fonts.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(600);
    return await recordingOf(page, startedAt);
  } finally {
    // The strip is saved for a failed journey too; a failure to save it never hides the test's own error.
    await saveStrip(page, recorded, startedAt, strip, throttled ? 3_000 : 1_500).catch(() => {});
  }
}

function said(recording: Recording): string {
  return recording.ticks.map(tick => `${Math.round(tick.at)} ms [${tick.phases.join(',')}] placeholders: ${Object.keys(tick.placeholders).join(',') || '-'}; content: ${Object.entries(tick.content).filter(([, box]) => box).map(([name]) => name).join(',') || '-'}; panel ${tick.panel === null ? '-' : Math.round(tick.panel)}`).join('\n');
}

/** The rule in both connections: no placeholder before 400 ms from the load's start, and none at all when the content came first. */
function expectDelayRule(recording: Recording, view: View, label: string): void {
  const { ticks, mountAt, startAt } = recording;
  if (mountAt === null) return;
  // The page counts from the render that started the load, a few ms before
  // the observer sees the part in the document: read that start from its mark.
  expect(startAt, `${label}: the loading part marks the start of its count`).not.toBeNull();
  const start = startAt as number;
  expect(start, `${label}: the count starts no later than the part shows`).toBeLessThanOrEqual(mountAt);
  const shown = ticks.filter(tick => Object.keys(tick.placeholders).length > 0);
  expect(shown.filter(tick => tick.at < start + DELAY_MS).map(tick => Math.round(tick.at - start)),
    `${label}: no placeholder in the first ${DELAY_MS} ms\n${said(recording)}`).toEqual([]);
  const first = Object.keys(view.content)[0];
  const drawnAt = ticks.find(tick => tick.content[first] !== null)?.at;
  if (drawnAt !== undefined && drawnAt < start + DELAY_MS) {
    expect(shown.length, `${label}: the content came within ${DELAY_MS} ms, so no placeholder showed\n${said(recording)}`).toBe(0);
  }
}

/** On a throttled connection: the placeholder showed, each of its boxes lies within 8 px of its content box, and the panel kept its height. */
function expectContentLandsInPlace(recording: Recording, view: View, label: string): void {
  const { ticks } = recording;
  const settled = ticks.at(-1)!;
  const shown = ticks.filter(tick => Object.keys(tick.placeholders).length > 0);
  expect(shown.length, `${label}: the placeholder showed on a slow load\n${said(recording)}`).toBeGreaterThan(0);
  const report: string[] = [];
  for (const name of Object.keys(view.content)) {
    const placeholder = [...shown].reverse().find(tick => tick.placeholders[name])?.placeholders[name];
    const content = settled.content[name];
    expect(placeholder, `${label}: a placeholder box for ${name}\n${said(recording)}`).toBeTruthy();
    expect(content, `${label}: the content box ${name} drew`).toBeTruthy();
    const off = {
      x: Math.abs(placeholder!.x - content!.x),
      y: Math.abs(placeholder!.y - content!.y),
      width: Math.abs(placeholder!.width - content!.width),
      height: view.heightFollowsWords.includes(name) ? 0 : Math.abs(placeholder!.height - content!.height),
    };
    report.push(`${name}: placeholder ${JSON.stringify(placeholder)} content ${JSON.stringify(content)}`);
    for (const [side, by] of Object.entries(off)) {
      expect.soft(by, `${label}: ${name} ${side} within ${TOLERANCE} px\n${report.join('\n')}`).toBeLessThanOrEqual(TOLERANCE);
    }
  }
  const lastShown = shown.at(-1)!;
  expect(lastShown.panel, `${label}: the panel stood while the placeholder showed`).not.toBeNull();
  expect(Math.abs(settled.panel! - lastShown.panel!), `${label}: the panel's height when the content arrived\n${said(recording)}`).toBeLessThanOrEqual(TOLERANCE);
  writeFileSync(`${PICTURES}/${label}-boxes.txt`, report.join('\n') + '\n');
}

test.describe('loading placeholders at 1440 px', () => {
  for (const view of [WATCH, REPORTS]) {
    test(`${view.name}: on a normal connection no placeholder shows before 400 ms, and none when the content comes first`, async ({ page }) => {
      const recording = await journey(page, view, { throttled: false, strip: `${view.name}-normal-1440` });
      expectDelayRule(recording, view, `${view.name}, normal`);
    });

    test(`${view.name}: on a throttled connection the content lands in the placeholder's boxes`, async ({ page }) => {
      test.setTimeout(120_000);
      const recording = await journey(page, view, {
        throttled: true,
        strip: `${view.name}-throttled-1440`,
      });
      expectDelayRule(recording, view, `${view.name}, throttled`);
      expectContentLandsInPlace(recording, view, `${view.name}-throttled`);
    });
  }
});

/** From the tab's first frame to the settled page: its blocks or its content, and never both of two pages or neither. */
function expectNeverBlank(recording: Recording, view: View, label: string): void {
  const standing = recording.ticks.filter(tick => tick.panel !== null);
  expect(standing.length, `${label}: the panel stood\n${said(recording)}`).toBeGreaterThan(0);
  for (const name of Object.keys(view.content)) {
    const blank = standing.filter(tick => !tick.placeholders[name] && !tick.content[name]);
    expect(blank.map(tick => Math.round(tick.at)), `${label}: ${name} has its block or its content in every frame\n${said(recording)}`).toEqual([]);
  }
}

test.describe('the Library stands whole from its first frame at 1440 px', () => {
  test('library: on a normal connection its frame holds from the first frame to the list', async ({ page }) => {
    const recording = await journey(page, LIBRARY, { throttled: false, strip: 'library-normal-1440' });
    expectNeverBlank(recording, LIBRARY, 'library, normal');
  });

  test('library: on a throttled connection the content lands in the placeholder\'s boxes', async ({ page }) => {
    test.setTimeout(120_000);
    const recording = await journey(page, LIBRARY, {
      throttled: true,
      strip: 'library-throttled-1440',
      holdData: url => url.pathname === '/api/v1/runs' || url.pathname === '/api/v1/runs/aggregate',
    });
    expectNeverBlank(recording, LIBRARY, 'library, throttled');
    expectContentLandsInPlace(recording, LIBRARY, 'library-throttled');
  });
});

test.describe('a failed load shows a status line and Retry', () => {
  for (const view of [WATCH, REPORTS]) {
    test(`${view.name}: a saved run whose replay fails says so, and Retry loads it`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(WIDE);
      const id = await savedRunId(page, view.server);
      let failing = true;
      // Once the replay may answer, it waits for the Retry press: the feed's
      // own reconnects never recover before the key under test is pressed.
      let pressRetry = () => {};
      const pressed = new Promise<void>(resolve => { pressRetry = resolve; });
      await page.route('**/sessions/*/replay*', async route => {
        if (failing) {
          await route.fulfill({ status: 503, body: 'unavailable' });
          return;
        }
        await pressed;
        await route.fallback();
      });
      await page.goto(`${view.server}${view.path.replace('ID', encodeURIComponent(id))}`);
      const panel = page.locator(view.panel);
      await expect(panel.getByText('The run did not load.', { exact: true })).toBeVisible({ timeout: 20_000 });
      const retry = panel.getByRole('button', { name: 'Retry', exact: true });
      await expect(retry).toBeVisible();
      await expect(panel.locator('[data-loading-phase="placeholder"]')).toHaveCount(0);
      await page.screenshot({ path: `${PICTURES}/${view.name}-failed-1440.png` });

      failing = false;
      await retry.click();
      pressRetry();
      await expect(page.locator(view.drawn).first()).toBeVisible({ timeout: 20_000 });
      await expect(panel.getByText('The run did not load.', { exact: true })).toHaveCount(0);
    });
  }

  test('library: the table view waits on the Library\'s placeholder while the runs are slow, and the whole table replaces it', async ({ page }) => {
    await page.setViewportSize(WIDE);
    await page.route(url => url.pathname === '/api/v1/runs', async route => {
      await new Promise(resolve => setTimeout(resolve, 1_500));
      await route.fallback();
    });
    await page.goto(`${SHARED_RUN_SERVER}${LIBRARY.path}&view=table`);
    const panel = page.locator(LIBRARY.panel);
    const placeholder = panel.locator('[data-testid="library-placeholder"]');
    await expect(placeholder).toHaveAttribute('data-loading-phase', 'placeholder', { timeout: 10_000 });
    // Nothing of the table's page shows before its rows: no header, no search, no figure.
    await expect(panel.locator('thead')).toHaveCount(0);
    await expect(panel.getByRole('searchbox')).toHaveCount(0);
    await expect(panel.locator('table tbody tr[data-run-card]').first()).toBeVisible({ timeout: 20_000 });
    await expect(placeholder).toHaveCount(0);
  });

  test('library: runs and totals that fail to load say so, and Retry loads them', async ({ page }) => {
    await page.setViewportSize(WIDE);
    let failing = true;
    await page.route(url => url.pathname === '/api/v1/runs' || url.pathname === '/api/v1/runs/aggregate', async route => {
      if (failing) await route.fulfill({ status: 500, body: 'unavailable' });
      else await route.fallback();
    });
    await page.goto(`${SHARED_RUN_SERVER}${LIBRARY.path}`);
    const panel = page.locator(LIBRARY.panel);
    await expect(panel.getByText('Your runs did not load.', { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(panel.getByText('The totals did not load.', { exact: true })).toBeVisible();
    await expect(panel.locator('[data-loading-phase="placeholder"]')).toHaveCount(0);
    await page.screenshot({ path: `${PICTURES}/library-failed-1440.png` });

    failing = false;
    // One Retry reads the runs and the totals again.
    await panel.locator('[data-load-problem]').filter({ hasText: 'Your runs did not load.' }).getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.locator(LIBRARY.drawn).first()).toBeVisible({ timeout: 20_000 });
    await expect(panel.locator('[data-testid="library-stats"]')).toBeVisible();
    await expect(panel.getByText(/did not load/)).toHaveCount(0);
  });
});
