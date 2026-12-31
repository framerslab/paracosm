/**
 * Every dashboard view waits for its content the same calm way
 * (src/dashboard/src/components/shared/Loading.tsx):
 *
 * - A view never stands blank. From its first frame it shows its placeholder,
 *   drawn in the content's own layout, or its content.
 * - The content lands in the same boxes: each placeholder box lies within 8 px
 *   of the content box that replaces it, and the panel's height changes by at
 *   most 8 px.
 * - A saved run is drawn once, whole: nothing is said of a run half in, and
 *   its page is not drawn a second time.
 * - A page with no run says so in its first frame.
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
import { openTab } from '../support/frame.js';
import { openHeldReplay, pageSaysRun } from '../support/held-feed.js';
import { frame } from '../support/run-frames.js';
import { sixTurnPairRunFrames } from '../support/six-turn-run.js';
import { holdReads } from '../support/waiting-screens.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on local servers of their own.');

const SIX_TURN_SERVER = 'http://127.0.0.1:3468';
const SHARED_RUN_SERVER = 'http://127.0.0.1:3462';
const PICTURES = 'test-pictures/loading-placeholders';
/** How far a placeholder box may lie from its content box, and how much the panel may change. */
const TOLERANCE = 8;
/** One recorded frame every this many milliseconds. */
const STEP_MS = 50;
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

interface Box { x: number; y: number; width: number; height: number }
interface Tick {
  at: number;
  /** The phase of each loading frame on the page. */
  phases: string[];
  /** Each placeholder box shown, by name. */
  placeholders: Record<string, Box>;
  /** Each content box, by name, or null while it is absent or still a placeholder. */
  content: Record<string, Box | null>;
  panel: number | null;
  /** Whether the panel itself holds a placeholder or a content box: what stands beside it says nothing of it. */
  held: boolean;
}
interface Recording {
  ticks: Tick[];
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
  /** The window it opens in; 1440 px wide when left out. */
  size?: { width: number; height: number };
}

/** A saved run opened by its address: Watch opens on its first turn and plays, the two colonies side by side. */
const WATCH: View = {
  name: 'watch',
  server: SIX_TURN_SERVER,
  path: '/sim?replay=ID&tab=sim',
  panel: '#tabpanel-sim',
  content: {
    'run-bar': '#tabpanel-sim [data-run-bar]',
    'colony-1': '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="1"]',
    'colony-2': '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="2"]',
    'run-status': 'section[aria-label="Run status"]',
  },
  // The colonies take the height their figures and decisions leave.
  heightFollowsWords: ['colony-1', 'colony-2'],
  drawn: '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="2"]',
};

/** The same address on a phone: one colony, its map at full height, over the docked bar. */
const WATCH_PHONE: View = {
  ...WATCH,
  name: 'watch-phone',
  size: PHONE,
  content: {
    'run-bar': '#tabpanel-sim [data-run-bar]',
    'colony-1': '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="1"]',
    'run-status': 'section[aria-label="Run status"]',
  },
  heightFollowsWords: [],
  drawn: '#tabpanel-sim [data-testid="watch-grid-panel"][data-place="1"]',
};

const WATCH_END: View = {
  name: 'watch-end',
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
  (window as unknown as { __ticks: unknown[] }).__ticks = ticks;
  const boxOf = (element: Element) => {
    const r = element.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  };
  const tick = () => {
    const frames = Array.from(document.querySelectorAll<HTMLElement>('[data-loading-phase]'));
    // A placeholder box counts as shown when the browser draws it, whatever
    // its frame's phase says.
    const panel = document.querySelector(config.panel);
    let held = false;
    const placeholders: Record<string, unknown> = {};
    for (const box of Array.from(document.querySelectorAll<HTMLElement>('[data-loading-phase] [data-placeholder-box], [data-loading-phase][data-placeholder-box]'))) {
      if (box.dataset.placeholderBox && box.checkVisibility({ visibilityProperty: true, opacityProperty: true })) {
        placeholders[box.dataset.placeholderBox] = boxOf(box);
        held ||= panel?.contains(box) === true;
      }
    }
    const content: Record<string, unknown> = {};
    for (const [name, selector] of Object.entries(config.content)) {
      const element = document.querySelector(selector);
      content[name] = element && !element.closest('[data-loading-phase]') ? boxOf(element) : null;
      held ||= content[name] !== null && panel?.contains(element) === true;
    }
    ticks.push({
      at: performance.now(),
      phases: frames.map(frame => frame.dataset.loadingPhase ?? ''),
      placeholders,
      content,
      panel: panel ? panel.getBoundingClientRect().height : null,
      held,
    });
  };
  setInterval(tick, config.step);
}

async function recordingOf(page: Page): Promise<Recording> {
  return { ticks: await page.evaluate(() => (window as unknown as { __ticks: Tick[] }).__ticks) };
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

/** Opens `view` at its size, optionally on a throttled connection, and records it until its content has drawn and settled. */
async function journey(page: Page, view: View, { throttled, strip, holdData }: { throttled: boolean; strip: string; holdData?: (url: URL) => boolean }): Promise<Recording> {
  await page.setViewportSize(view.size ?? WIDE);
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
    // Let the content settle: a late figure, the fonts.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(600);
    return await recordingOf(page);
  } finally {
    // The strip is saved for a failed journey too; a failure to save it never hides the test's own error.
    await saveStrip(page, recorded, startedAt, strip, throttled ? 3_000 : 1_500).catch(() => {});
  }
}

function said(recording: Recording): string {
  return recording.ticks.map(tick => `${Math.round(tick.at)} ms [${tick.phases.join(',')}] placeholders: ${Object.keys(tick.placeholders).join(',') || '-'}; content: ${Object.entries(tick.content).filter(([, box]) => box).map(([name]) => name).join(',') || '-'}; panel ${tick.panel === null ? '-' : Math.round(tick.panel)}`).join('\n');
}

/** The rule in both connections: from the panel's first frame to the settled page it holds the view's placeholder or its content. */
function expectNeverBlank(recording: Recording, view: View, label: string): void {
  const { ticks } = recording;
  const open = ticks.filter(tick => tick.panel !== null);
  expect(open.length, `${label}: the panel was recorded`).toBeGreaterThan(0);
  expect(open.filter(tick => !tick.held).map(tick => Math.round(tick.at)), `${label}: no frame of the panel is blank\n${said(recording)}`).toEqual([]);
  // Once a box holds its content it never goes back to its placeholder.
  for (const name of Object.keys(view.content)) {
    const drawnAt = open.findIndex(tick => tick.content[name] !== null);
    if (drawnAt < 0) continue;
    expect(open.slice(drawnAt).filter(tick => tick.placeholders[name]).map(tick => Math.round(tick.at)),
      `${label}: ${name} stays once it is there\n${said(recording)}`).toEqual([]);
  }
}

/** A page that stands whole from its first frame: every one of its boxes holds its block or its content in every frame. */
function expectEveryBoxHeld(recording: Recording, view: View, label: string): void {
  const open = recording.ticks.filter(tick => tick.panel !== null);
  for (const name of Object.keys(view.content)) {
    expect(open.filter(tick => !tick.placeholders[name] && !tick.content[name]).map(tick => Math.round(tick.at)),
      `${label}: ${name} has its block or its content in every frame\n${said(recording)}`).toEqual([]);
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

test.describe('loading placeholders', () => {
  for (const view of [WATCH, WATCH_PHONE, WATCH_END, REPORTS, LIBRARY]) {
    const width = (view.size ?? WIDE).width;
    test(`${view.name}: on a normal connection the view is never blank`, async ({ page }) => {
      const recording = await journey(page, view, { throttled: false, strip: `${view.name}-normal-${width}` });
      expectNeverBlank(recording, view, `${view.name}, normal`);
      if (view === LIBRARY) expectEveryBoxHeld(recording, view, `${view.name}, normal`);
    });

    test(`${view.name}: on a throttled connection the content lands in the placeholder's boxes`, async ({ page }) => {
      test.setTimeout(120_000);
      const recording = await journey(page, view, {
        throttled: true,
        strip: `${view.name}-throttled-${width}`,
        holdData: view === LIBRARY ? url => url.pathname === '/api/v1/runs' || url.pathname === '/api/v1/runs/aggregate' : undefined,
      });
      expectNeverBlank(recording, view, `${view.name}, throttled`);
      if (view === LIBRARY) expectEveryBoxHeld(recording, view, `${view.name}, throttled`);
      expectContentLandsInPlace(recording, view, `${view.name}-throttled`);
    });
  }
});

/** What Watch or Reports showed at one moment of its opening. */
interface Sight {
  at: number;
  /** The panel's words, spaces collapsed. */
  text: string;
  waits: boolean;
  /** Whether the run's own page is there, and how opaque it is drawn. */
  drawn: number | null;
  /** The run's status line, as a screen reader names it. */
  status: string | null;
  /** The run bar's keys, by name. */
  keys: string[];
}

/**
 * Records what the open tab's panel shows at every change and every frame,
 * from the document's start. The run's page is marked the first time it is
 * seen, so a page drawn anew in its place has no mark.
 */
function recordSights(): void {
  const page = window as unknown as { __sights: unknown[] };
  page.__sights = [];
  let last = '';
  const record = () => {
    const panel = document.querySelector<HTMLElement>('#tabpanel-sim, #tabpanel-reports');
    if (!panel) return;
    const run = panel.querySelector<HTMLElement>('[data-watch-root], [data-testid="run-result"]');
    if (run && !page.__sights.some(sight => (sight as { drawn: number | null }).drawn !== null)) run.dataset.firstDrawn = '';
    const sight = {
      text: panel.innerText.replace(/\s+/g, ' ').trim(),
      // The page's own first frame, which the server sends, waits as the tab does.
      waits: panel.querySelector('[data-testid="tab-loading"], [data-placeholder-box]') !== null || panel.closest('[data-boot-frame]') !== null,
      drawn: run ? Number(getComputedStyle(run).opacity) : null,
      status: document.querySelector('section[aria-label="Run status"] [role="status"]')?.getAttribute('aria-label') ?? null,
      keys: Array.from(panel.querySelectorAll('[data-watch-play-keys] button'), key => key.getAttribute('aria-label') ?? ''),
    };
    const key = JSON.stringify(sight);
    if (key === last) return;
    last = key;
    page.__sights.push({ at: Math.round(performance.now()), ...sight });
  };
  new MutationObserver(record).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  const everyFrame = () => {
    record();
    requestAnimationFrame(everyFrame);
  };
  requestAnimationFrame(everyFrame);
}

const sightsOf = (page: Page): Promise<Sight[]> => page.evaluate(() => (window as unknown as { __sights: Sight[] }).__sights);
const told = (sights: Sight[]): string => sights.map(sight =>
  `${sight.at} ms ${sight.waits ? 'waits' : 'open'}, run ${sight.drawn ?? '-'}, status ${sight.status ?? '-'}: ${sight.text.slice(0, 160)}`).join('\n');

test.describe('a saved run is drawn once, whole', () => {
  for (const tab of ['sim', 'reports'] as const) {
    test(`${tab === 'sim' ? 'Watch' : 'Reports'} says nothing of a run half in, and draws its page once`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize(WIDE);
      const id = await savedRunId(page, SIX_TURN_SERVER);
      const frames = sixTurnPairRunFrames();
      const half = Math.floor(frames.length / 2);
      const replay = await openHeldReplay(page, frames.slice(0, half));
      await page.addInitScript(recordSights);
      // A launch whose page was never opened leaves this mark: a saved run opens on itself all the same.
      await page.addInitScript(() => { localStorage.setItem('paracosm:launchPending', '1'); });
      try {
        await page.goto(`${SIX_TURN_SERVER}/sim?replay=${encodeURIComponent(id)}&tab=${tab}`);
        const panel = page.locator(`#tabpanel-${tab}`);
        await expect.poll(() => page.evaluate(() => (window as unknown as { feedFrames?: Record<string, number> }).feedFrames?.sim ?? 0),
          'half the run has reached the page').toBeGreaterThan(10);
        await page.waitForTimeout(500);
        await expect(panel.getByTestId('tab-loading'), 'half a run is one wait').toBeVisible();
        await expect(page.getByRole('status', { name: /^Simulation status:/ })).toHaveCount(0);

        replay.send(...frames.slice(half), frame('replay_done', {}));
        await expect(page.getByRole('status', { name: /^Simulation status: Complete\./ })).toBeVisible({ timeout: 20_000 });
        await expect(panel.locator('[data-watch-root], [data-testid="run-result"]').first()).toBeVisible();
        await page.waitForTimeout(1_000);

        const sights = await sightsOf(page);
        const all = told(sights);
        expect(sights.length, 'the opening was recorded').toBeGreaterThan(1);
        expect(sights.filter(sight => sight.text === '').map(sight => sight.at), `the panel is never empty\n${all}`).toEqual([]);
        expect(sights.filter(sight => !sight.waits && sight.drawn === null).map(sight => sight.at), `it waits or shows the run, and nothing else\n${all}`).toEqual([]);
        expect(sights.filter(sight => sight.drawn !== null && sight.drawn < 1).map(sight => sight.at), `the run lands at once, with no fade\n${all}`).toEqual([]);
        expect(sights.filter(sight => /Running/.test(sight.status ?? '')).map(sight => sight.status), `a run that is over never reads as running\n${all}`).toEqual([]);
        expect(sights.filter(sight => /cited no sources|No run yet|No report yet/.test(sight.text)).map(sight => sight.text.slice(0, 200)),
          `nothing untrue is said on the way\n${all}`).toEqual([]);
        expect(sights.flatMap(sight => sight.keys).filter(key => /^Turn \d+ is in$/.test(key)), `no turn arrives in a run that is over\n${all}`).toEqual([]);
        // One wait, then the run: it never goes back to waiting.
        const landed = sights.findIndex(sight => sight.drawn !== null);
        expect(sights.slice(landed).filter(sight => sight.waits).map(sight => sight.at), `the run stays once it is there\n${all}`).toEqual([]);
        await expect(panel.locator('[data-first-drawn]'), `the run's page is the one that was drawn first\n${all}`).toHaveCount(1);
      } finally {
        await page.close();
        replay.close();
      }
    });
  }
});

test.describe('a page with no run says so in its first frame', () => {
  for (const [tab, title] of [['sim', 'No run yet.'], ['reports', 'No report yet.']] as const) {
    test(`${tab === 'sim' ? 'Watch' : 'Reports'} waits for nothing while its feed has not answered`, async ({ page }) => {
      await page.setViewportSize(WIDE);
      await pageSaysRun(page, false);
      // The feed never answers: what the page shows it knows from the server's own page.
      await page.route('**/events', () => new Promise<void>(() => undefined));
      await page.addInitScript(recordSights);
      await page.goto(`${SIX_TURN_SERVER}/sim?tab=${tab}`);
      await expect(page.locator(`#tabpanel-${tab}`).getByRole('heading', { name: title, exact: true })).toBeVisible();
      await page.waitForTimeout(300);
      const sights = await sightsOf(page);
      expect(sights.length, 'the opening was recorded').toBeGreaterThan(0);
      expect(sights.filter(sight => !sight.text.includes(title)).map(sight => sight.text.slice(0, 160)),
        `every frame is the empty page\n${told(sights)}`).toEqual([]);
    });
  }
});

test('a tab pressed while another still waits begins a wait of its own, with no grey brought over', async ({ page }) => {
  await page.setViewportSize(WIDE);
  const release = await holdReads(page, '/scenario', '/admin-config', '/rate-limit', '/api/v1/runs', '/api/v1/runs/aggregate');
  await page.goto(`${SHARED_RUN_SERVER}/sim`);
  const greyIn = (panel: string) => page.evaluate(within => Array.from(document.querySelectorAll(`${within} [data-placeholder]`))
    .some(block => block.getClientRects().length > 0 && Number(getComputedStyle(block).opacity) > 0.02), panel);
  await expect.poll(() => greyIn('#tabpanel-quickstart'), 'Run waits, and its blocks have come in').toBe(true);
  // From the first frame that has the Library's blocks to the first in which one can be seen.
  const unseenFor = page.evaluate(() => new Promise<number>(resolve => {
    let came: number | null = null;
    const read = () => {
      const blocks = Array.from(document.querySelectorAll('#tabpanel-library [data-placeholder]')).filter(block => block.getClientRects().length > 0);
      if (blocks.length > 0) came ??= performance.now();
      if (blocks.some(block => Number(getComputedStyle(block).opacity) > 0.02)) resolve(performance.now() - came!);
      else requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  }));
  await openTab(page, 'library');
  expect(await unseenFor).toBeGreaterThan(250);
  release();
  await expect(page.locator(LIBRARY.drawn).first()).toBeVisible({ timeout: 20_000 });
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

  test('watch: a saved run whose stream keeps breaking off settles on the failure, and opens once it comes whole', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(WIDE);
    const id = await savedRunId(page, SIX_TURN_SERVER);
    const frames = sixTurnPairRunFrames();
    let whole = false;
    let reads = 0;
    await page.route('**/sessions/*/replay*', async route => {
      reads += 1;
      const sent = whole ? [...frames, frame('replay_done', {})] : frames.slice(0, Math.floor(frames.length / 2));
      await route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }, body: sent.join('') });
    });
    await page.addInitScript(recordSights);
    await page.goto(`${SIX_TURN_SERVER}${WATCH.path.replace('ID', encodeURIComponent(id))}`);
    const failure = page.locator(WATCH.panel).getByText('The run did not load.', { exact: true });
    await expect(failure).toBeVisible({ timeout: 30_000 });
    // The page goes on asking by itself, and says the same meanwhile.
    const before = reads;
    await expect.poll(() => reads, { timeout: 20_000 }).toBeGreaterThan(before);
    await page.waitForTimeout(500);
    const sights = await sightsOf(page);
    const said = sights.findIndex(sight => sight.text.includes('The run did not load.'));
    expect(sights.slice(said).filter(sight => !sight.text.includes('The run did not load.')).map(sight => sight.at), told(sights)).toEqual([]);

    whole = true;
    await expect(page.locator(WATCH.drawn).first()).toBeVisible({ timeout: 30_000 });
    await expect(failure).toHaveCount(0);
  });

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
