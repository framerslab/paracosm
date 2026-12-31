import { expect, test, type Page } from '@playwright/test';
import { axeFindings, measureReadability, rowsOnOneRow } from '../support/first-screen-measure.js';
import { ENTRY_SCRIPT, SERVERS, fetchTabsOnPress, holdScript, lookOf, openTab, routeScenario, scaleText, sectionMenuItem as menuItem } from '../support/frame.js';
import { keepOnlyInBrowser, keptRows, libraryHeading, openRun, runPanel } from '../support/library.js';
import { FIGURES, measureText, spacingFaults } from '../support/readability.js';
import {
  clearKeptButton, clearRunButton, clearRunOnScreen, deleteServerButton, deleteServerData, openTokenField, storedGroup, storedLine, storedNote,
} from '../support/settings.js';
import { FOOT_KEY, FOOT_LINKS, expectFoldedFoot, expectFootHoldsLargeText, expectShortFoot, foldKey, openFoot } from '../support/site-foot.js';
import { savedRunLine } from '../support/saved-run-line.js';
import { mkdirSync } from 'node:fs';

const LOOKS = ['light', 'dark'] as const;
type Look = typeof LOOKS[number];
const EXPECTED_LOOK = {
  light: { light: true, scheme: 'light', ground: 'rgb(240, 230, 210)', metas: ['#f0e6d2'] },
  dark: { light: false, scheme: 'dark', ground: 'rgb(10, 8, 6)', metas: ['#0a0806'] },
};

const SIM = SERVERS.dashboard + '/sim';

async function checkPaint(page: Page, look: Look): Promise<void> {
  await holdScript(page, 3_000);
  await page.goto(SIM, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.body && getComputedStyle(document.body).getPropertyValue('--bg-deep').trim());
  await expect(page.locator('#seo-shell')).toBeAttached();
  expect(await lookOf(page)).toEqual(EXPECTED_LOOK[look]);
  await expect(page.locator('#root').getByRole('banner')).toBeAttached();
  await expect(page.locator('#seo-shell')).toHaveCount(0);
  expect(await lookOf(page)).toEqual(EXPECTED_LOOK[look]);
}

test('feature 1: the first paint takes the browser’s look', async ({ browser }) => {
  for (const width of [390, 1440]) {
    for (const look of LOOKS) {
      await test.step(width + ' px, ' + look, async () => {
        const page = await browser.newPage({ viewport: { width, height: 844 }, colorScheme: look });
        try {
          await checkPaint(page, look);
        } finally {
          await page.close();
        }
      });
    }
  }
});

test('feature 1: a stored look wins, junk and a throwing storage do not', async ({ browser }) => {
  for (const [stored, look] of [['dark', 'dark'], ['system', 'light'], ['"dark"', 'light'], [null, 'light']] as const) {
    await test.step(stored ?? 'storage throws', async () => {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
      try {
        await page.addInitScript((value) => {
          if (value === null) {
            Storage.prototype.getItem = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
            Storage.prototype.setItem = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
          } else {
            window.localStorage.setItem('paracosm-theme', value);
          }
        }, stored);
        await checkPaint(page, look);
        await page.emulateMedia({ colorScheme: 'dark' });
        await expect.poll(() => lookOf(page)).toEqual(EXPECTED_LOOK.dark);
        if (stored === null) {
          await page.getByRole('button', { name: 'Switch to the light look', exact: true }).click();
          expect(await lookOf(page)).toEqual(EXPECTED_LOOK.light);
          await page.emulateMedia({ colorScheme: 'light' });
          await page.emulateMedia({ colorScheme: 'dark' });
          expect(await lookOf(page)).toEqual(EXPECTED_LOOK.light);
        }
      } finally {
        await page.close();
      }
    });
  }
});

test('feature 1: the page’s script did not load', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(ENTRY_SCRIPT, (route) => route.abort());
  for (const look of LOOKS) {
    await page.emulateMedia({ colorScheme: look });
    await page.goto(SIM);
    await expect(page.getByRole('banner').getByRole('link', { name: 'Paracosm, home', exact: true })).toBeVisible();
    const failure = page.locator('#boot-failed');
    await expect(failure).toBeVisible();
    await expect(failure).toContainText('This page did not load. Reload to try again.');
    await expect(failure.locator('svg[aria-hidden="true"]')).toBeVisible();
    const reload = failure.getByRole('link', { name: 'Reload', exact: true });
    expect(await reload.evaluate((link: HTMLAnchorElement) => link.href)).toBe(page.url());
    expect(await measureReadability(page, '.sh-bar')).toEqual([]);
    // The skip link reaches the page's words before the dashboard mounts.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to the page', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
    await expect(page.locator('#main-content #boot-failed')).toHaveCount(1);
  }
});

test('feature 1: the page’s script stopped while it ran', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(ENTRY_SCRIPT, route => route.fulfill({
    status: 200, contentType: 'text/javascript', body: 'throw new Error("The entry module stopped.");',
  }));
  await page.goto(SIM);
  const failure = page.locator('#boot-failed');
  await expect(failure).toBeVisible();
  await expect(failure).toContainText('This page did not load. Reload to try again.');
});

test('feature 1: one skip link, first in the tab order', async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const look of LOOKS) {
      await page.emulateMedia({ colorScheme: look });
      await page.goto(SIM);
      const main = page.getByRole('main');
      const skip = page.getByRole('link', { name: 'Skip to the page', exact: true });
      await expect(page.locator('#main-content')).toHaveCount(1);
      await expect(main).toHaveCount(1);
      await expect(skip).toHaveCount(1);

      await page.keyboard.press('Tab');
      await expect(skip).toBeFocused();
      const box = (await skip.boundingBox())!;
      expect(Math.abs(box.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.y)).toBeLessThanOrEqual(1);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(200);
      const [label] = await measureText(page, skip);
      expect(label?.ratio).toBeGreaterThanOrEqual(FIGURES.bodyRatio);
      await page.keyboard.press('Enter');
      await expect(main).toBeFocused();
    }
  }
});

test('the faces load early and their swap moves nothing', async ({ browser }) => {
  for (const width of [390, 1440]) {
    const viewport = { width, height: 844 };
    const loaded = await browser.newPage({ viewport });
    const fallback = await browser.newPage({ viewport });
    try {
      await fallback.route('**/brand/fonts/*.woff2', (route) => route.abort());
      await Promise.all([loaded.goto(SIM), fallback.goto(SIM)]);
      const preloads = loaded.locator('link[rel="preload"][as="font"][crossorigin]');
      await expect(preloads).toHaveCount(2);
      expect(await preloads.evaluateAll((links) => links.map((link) => link.getAttribute('href')).sort())).toEqual([
        '/brand/fonts/inter-latin-wght-normal.woff2',
        '/brand/fonts/jetbrains-mono-latin-wght-normal.woff2',
      ]);
      const [withFonts, withoutFonts] = await Promise.all([geometry(loaded), geometry(fallback)]);
      expect(Math.abs(withFonts.bannerHeight - withoutFonts.bannerHeight)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(withFonts.mainTop - withoutFonts.mainTop)).toBeLessThanOrEqual(0.5);
    } finally {
      await Promise.all([loaded.close(), fallback.close()]);
    }
  }
});

async function geometry(page: Page) {
  const banner = page.getByRole('banner');
  const main = page.getByRole('main');
  await expect(main).toBeVisible();
  const family = await page.evaluate(async () => {
    await document.fonts.ready;
    return getComputedStyle(document.body).fontFamily;
  });
  expect(family).toMatch(/^["']?Inter["']?,/);
  return { bannerHeight: (await banner.boundingBox())!.height, mainTop: (await main.boundingBox())!.y };
}

const runMenu = (page: Page) => page.getByRole('button', { name: 'RUN', exact: true });
const replayStatus = (page: Page) => page.getByRole('status').filter({ hasText: /^Watching a saved run/i });
const runStatus = (page: Page) => page.getByRole('region', { name: 'Run status' });
/** Opens the stored Mars Genesis run of Aria Chen in Library, and answers its Watch key, a link to its saved replay. */
async function savedPair(page: Page) {
  await openRun(page, /Mars Genesis, Aria Chen/);
  return runPanel(page).getByRole('link', { name: 'Watch', exact: true });
}
const start = (page: Page) => page.getByRole('button', { name: /^Start\b/i });

test('the RUN menu leaves, and saved runs are in Library', async ({ page }) => {
  await page.goto(SERVERS.replay + '/sim');
  for (const tab of ['quickstart', 'sim', 'reports', 'settings', 'studio', 'library'] as const) {
    await openTab(page, tab);
    await expect(runMenu(page)).toHaveCount(0);
  }
  await expect(libraryHeading(page)).toBeVisible();
  const watch = await savedPair(page);
  await expect(watch).toBeVisible();
  const replay = new URL((await watch.getAttribute('href'))!, page.url());
  expect(replay.searchParams.get('replay')).toBeTruthy();
  expect(replay.searchParams.get('tab')).toBe('sim');
  await watch.click();
  // The run opens on Watch on turn 1 and plays from there, so its address
  // names the turn on screen beside the run.
  await expect(page).toHaveURL(url => url.pathname === replay.pathname
    && url.searchParams.get('replay') === replay.searchParams.get('replay')
    && url.searchParams.get('tab') === 'sim'
    && /^\d+$/.test(url.searchParams.get('watchTurn') ?? ''));
  await expect(replayStatus(page)).toBeVisible();
});

test('runs kept in this browser are in Library', async ({ page }) => {
  await page.goto(SERVERS.replay + '/sim?tab=library');
  await (await savedPair(page)).click();
  await expect(runStatus(page).getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();
  // The browser's copy of a run the server has let go of is a row of its own.
  await keepOnlyInBrowser(page);
  await page.goto(SERVERS.replay + '/sim?tab=library');
  await expect(keptRows(page).first()).toBeVisible();
  await keptRows(page).first().click();
  await expect(runPanel(page).getByText('Kept in this browser only. Export it to keep a file.')).toBeVisible();
  await runPanel(page).getByRole('button', { name: 'Watch', exact: true }).click();
  await expect(page).toHaveURL(/[?&]tab=sim/);
  await expect(runStatus(page)).toBeVisible();
  // The browser's copy plays from turn 1, as a saved run's Watch key does.
  await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen$/);
  await expect(page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  // With a run on screen, Watch asks first; Keep it leaves the Library as it was.
  await openTab(page, 'library');
  await keptRows(page).first().click();
  await runPanel(page).getByRole('button', { name: 'Watch', exact: true }).click();
  const question = page.getByRole('alertdialog', { name: 'Replace the run on screen with this one?' });
  await expect(question).toBeVisible();
  await expect(question.getByRole('button', { name: 'Keep it', exact: true })).toBeFocused();
  await question.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]tab=library/);
  await expect(runStatus(page)).toBeVisible();
  // On a phone its keys stand one above the other, each 44 px tall or more.
  await page.setViewportSize({ width: 390, height: 844 });
  await runPanel(page).getByRole('button', { name: 'Watch', exact: true }).click();
  await expect(question).toBeVisible();
  const keys = await question.getByRole('button', { name: /^(Keep it|Replace)$/ })
    .evaluateAll(els => els.map(el => el.getBoundingClientRect()).map(b => ({ top: b.top, height: b.height })));
  expect(keys).toHaveLength(2);
  expect(keys[1]!.top).toBeGreaterThan(keys[0]!.top);
  for (const key of keys) expect(key.height).toBeGreaterThanOrEqual(44);
  await question.getByRole('button', { name: 'Keep it', exact: true }).click();
  await expect(question).toHaveCount(0);
});

test('a kept run and a run file wait while a run is live', async ({ page }) => {
  // One run kept in this browser, as the history ring stores it.
  await page.addInitScript(() => {
    window.localStorage.setItem('paracosm-local-history-v2', JSON.stringify([{
      id: 1, createdAt: '2026-11-20T00:00:00.000Z', scenarioShortName: 'mars', results: [], verdict: null,
      events: [{ type: 'turn_start', leader: 'Aria Chen', data: { turn: 1, time: 1, title: 'Turn 1' } }],
      summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 1, eventCount: 1 },
    }]));
  });
  await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.91' });
  await page.goto(SERVERS.demo + '/sim');
  await expect(start(page)).toBeEnabled();
  try {
    await start(page).click();
    await expect(runStatus(page).getByRole('status', { name: /^Simulation status: Running/ })).toBeVisible();
    await openTab(page, 'library');
    // Watching a kept run into a live stream would mix the kept run with the live one.
    await keptRows(page).first().click();
    await expect(runPanel(page).getByRole('button', { name: 'Watch', exact: true })).toBeDisabled();
    await expect(runPanel(page).getByText('Watch opens once the run on screen ends.')).toBeVisible();
    await openTab(page, 'studio');
    await expect(page.getByRole('main', { name: 'Studio', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose a file', exact: true })).toBeEnabled();
    await expect(page.getByText('A run opens once the run on screen ends.', { exact: true })).toBeVisible();
    // A run file dropped on the page now opens its preview, and confirming it
    // leaves the live run on screen.
    const contents = JSON.stringify({
      schemaVersion: 3,
      events: ['turn_start', 'turn_done'].map(type => ({
        type, leader: 'A', data: { turn: 1, time: 1, title: 'Turn 1' },
      })),
    });
    const dataTransfer = await page.evaluateHandle(body => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([body], 'run.json', { type: 'application/json' }));
      return transfer;
    }, contents);
    await page.locator('body').dispatchEvent('drop', { dataTransfer });
    const preview = page.getByRole('dialog', { name: 'Load simulation' });
    await expect(preview).toBeVisible();
    await preview.getByRole('button', { name: /^(Load|Load anyway|Replace current simulation)$/ }).click();
    await expect(preview).toHaveCount(0);
    await expect(runStatus(page).getByRole('status', { name: /^Simulation status: Running/ })).toBeVisible();
  } finally {
    await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
  }
});

test('the add-key link lands on the key field when Settings loads late', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Settings' module answers after the page has loaded and the browser has
  // looked for the fragment's target.
  await page.route('**/assets/SettingsPanel-*.js', async route => {
    await new Promise(resolve => setTimeout(resolve, 2_000));
    await route.continue();
  });
  await page.goto(SIM + '?tab=settings#key-openai');
  const field = page.locator('#key-openai');
  await expect(field).toBeVisible({ timeout: 20_000 });
  await expect(field).toBeInViewport();
});

test('a run file opens from Studio, or dropped anywhere', async ({ page }) => {
  await page.goto(SIM);
  await openTab(page, 'studio');
  const contents = JSON.stringify({
    schemaVersion: 3,
    events: ['turn_start', 'turn_done'].map(type => ({
      type, leader: 'A', data: { turn: 1, time: 1, title: 'Turn 1' },
    })),
  });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose a file', exact: true }).click(),
  ]);
  await chooser.setFiles({ name: 'run.json', mimeType: 'application/json', buffer: Buffer.from(contents) });
  const preview = page.getByRole('dialog', { name: 'Load simulation' });
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Cancel' }).click();
  await openTab(page, 'quickstart');
  const dataTransfer = await page.evaluateHandle(body => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([body], 'run.json', { type: 'application/json' }));
    return transfer;
  }, contents);
  await page.locator('body').dispatchEvent('drop', { dataTransfer });
  await expect(preview).toBeVisible();
});

test('the run actions leave the idle page and stay in Settings', async ({ page }) => {
  await page.goto(SERVERS.admin + '/sim?tab=settings');
  const actions = page.getByRole('button', { name: 'Open run actions menu' });
  await expect(storedGroup(page)).toBeVisible();
  await expect(actions).toHaveCount(0);
  await clearRunButton(page).click();
  await page.keyboard.press('Escape');
  await expect(clearRunButton(page)).toBeFocused();
  await (await openTokenField(page)).fill('e2e-admin-token');
  await page.keyboard.press('Enter');
  const wipe = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === '/admin/data/wipe');
  await page.route('**/admin/data/wipe', route => route.fulfill({ status: 200, json: { ok: true } }));
  await deleteServerData(page);
  await wipe;

  await page.goto(SERVERS.replay + '/sim?tab=library');
  await (await savedPair(page)).click();
  await expect(runStatus(page)).toBeVisible();
  await actions.click();
  for (const name of ['Save', 'Share viz link', 'Copy', 'Clear local data']) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  }
});

test('feature 13: the foot ends every tab, folded until this browser opens it', async ({ page, context }) => {
  test.setTimeout(180_000);
  const foot = page.getByRole('contentinfo');
  // The one short foot of every page of the site, with the same links in the same order.
  const nav = foot.getByRole('navigation', { name: 'Footer', exact: true });
  const pages = ['quickstart', 'sim', 'reports', 'studio', 'viz', 'library', 'settings'] as const;
  for (const look of LOOKS) {
    await page.emulateMedia({ colorScheme: look });
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      // A browser that has not chosen: the foot starts folded on every tab, so the tab's content keeps the screen.
      await page.goto(SIM);
      await page.evaluate(key => localStorage.removeItem(key), FOOT_KEY);
      await page.reload();
      for (const tab of width === 390 ? pages : (['quickstart'] as const)) {
        await openTab(page, tab);
        await expectFoldedFoot(page, width, `the ${tab} tab at ${width} px, ${look}`);
      }
      // Show links opens it, and it stays open on every tab and after a reload.
      await openFoot(page);
      expect(await page.evaluate(key => localStorage.getItem(key), FOOT_KEY)).toBe('open');
      await page.goto(SIM);
      for (const tab of pages) {
        await openTab(page, tab);
        await expect(foot).toHaveCount(1);
        await expect(page.getByRole('main').getByRole('contentinfo')).toHaveCount(0);
        await expect(foot).not.toContainText('Under 18?');
        await expect(foot).toContainText('Paracosm · Apache-2.0 · Frame.dev · Built on AgentOS');
        await expect(foldKey(page)).toHaveAccessibleName('Hide foot');
        const before = (await foot.boundingBox())!.y;
        await foot.scrollIntoViewIfNeeded();
        expect((await foot.boundingBox())!.y).toBeLessThan(before);
        for (const { label, href, external } of FOOT_LINKS) {
          const link = nav.getByRole('link', { name: label, exact: true });
          await expect(link).toHaveAttribute('href', href);
          expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          if (external) await expect(link).toHaveAttribute('target', '_blank');
        }
        await expect(foot.locator('img, canvas')).toHaveCount(0);
        await expect(runStatus(page)).toHaveCount(0);
        expect(await measureReadability(page, '[role="contentinfo"]')).toEqual([]);
      }
      await context.setOffline(true);
      await expect(nav.getByRole('link')).toHaveText(FOOT_LINKS.map(link => link.label));
      await context.setOffline(false);
    }
    await page.goto(SIM);
    await expect(foot).toHaveCount(1);
    // One row of links at every width, scrolling sideways with its arrow keys where it is wider than the foot,
    // with the closing line and Hide foot under it.
    for (const width of [320, 360, 390, 430, 480, 600, 768, 1100, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expectShortFoot(page, width, `the dashboard at ${width} px, ${look}`);
    }
    // With text at twice its size on a phone the row stays one row and each link whole, and no word is cut or stands over another.
    await page.setViewportSize({ width: 320, height: 844 });
    await scaleText(page, 2);
    await expectFootHoldsLargeText(page, `the dashboard at 320 px, ${look}`);
    expect(await spacingFaults(foot)).toEqual({ cut: [], overlaps: [] });
    expect(await foot.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
});

test('feature 13: on Watch at 390 px a saved run keeps the screen, the foot folded to one line', async ({ browser }) => {
  test.setTimeout(120_000);
  mkdirSync('test-pictures/sim-frame', { recursive: true });
  for (const look of LOOKS) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: look, deviceScaleFactor: 2 });
    try {
      await page.goto(SERVERS.replay + '/sim?tab=library');
      await (await savedPair(page)).click();
      await expect(savedRunLine(page)).toBeVisible();
      await expectFoldedFoot(page, 390, `Watch at 390 px, ${look}`);
      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-pictures/sim-frame/foot-watch-390-${look}-folded.png` });
      // Show links opens it where the visitor asks.
      await openFoot(page);
      await expectShortFoot(page, 390, `Watch at 390 px, ${look}, opened`);
      await page.getByRole('contentinfo').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-pictures/sim-frame/foot-watch-390-${look}-open.png` });
    } finally {
      await page.close();
    }
  }
});

test('feature 13: one Analytics choices control', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SERVERS.consent + '/sim?tab=reports');
  await page.getByRole('button', { name: 'Reject all', exact: true }).click();
  const choices = page.getByRole('button', { name: 'Analytics choices', exact: true });
  await expect(choices).toHaveCount(1);
  await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Analytics choices' }).getByRole('switch')).toHaveCount(3);
  await page.goto(SIM);
  await expect(choices).toHaveCount(0);
});

test('the run’s status bar shows only while a run exists', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.82' });
  await page.goto(SERVERS.demo + '/sim');
  await expect(start(page)).toBeEnabled();
  await expect(runStatus(page)).toHaveCount(0);
  try {
    await start(page).click();
    await expect(runStatus(page).getByRole('status', { name: /^Simulation status: Running/ })).toBeVisible();
    await expect(page.getByRole('contentinfo')).toHaveCount(1);
  } finally {
    await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
  }
});

test('one way to start a run, and Start lands on Watch', async ({ page }) => {
  for (const [index, width] of [390, 1440].entries()) {
    await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.' + (83 + index) });
    await page.setViewportSize({ width, height: 844 });
    await page.goto(SERVERS.demo + '/sim');
    await expect(start(page)).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^(RUN|Run New Simulation|Run Simulation)$/ })).toHaveCount(0);
    try {
      await start(page).click();
      await expect(page).toHaveURL(/[?&]tab=sim/);
      await expect(page.getByTestId('watch-grid-panel')).toHaveCount(2);
    } finally {
      await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
    }
  }
});

test('no tour', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    await Promise.all([390, 1440].map(async width => {
      const page = await context.newPage();
      await page.setViewportSize({ width, height: 844 });
      await page.goto(SIM);
      // How it works stands in the row at 1,440 px and in MORE's menu at 390 px.
      await expect(page.locator('#root .sh-bar[data-measured]')).toHaveCount(1);
      await page.waitForTimeout(30_000);
      await expect(page.locator('[data-tour-overlay]')).toHaveCount(0);
      await expect(page.getByRole('dialog', { name: /Guided tour/i })).toHaveCount(0);
      await expect(page.getByText('Take the guided tour')).toHaveCount(0);
      const card = page.getByRole('dialog', { name: 'How it works' });
      await openHow(page);
      await expect(card).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(card).toHaveCount(0);
      await openHow(page);
      await expect(card).toBeVisible();
    }));
  } finally {
    await context.close();
  }
});

// The dashboard's header is the one header of every page (assets/site-header.js
// and assets/site-header.css; tests-e2e/specs/site-header.spec.ts holds it to
// the landing page's and the docs'). These tests read it on the dashboard.
const banner = (page: Page) => page.locator('#root').getByRole('banner');
const home = (page: Page) => banner(page).getByRole('link', { name: 'Paracosm, home' });
const switchLook = (page: Page, look?: Look) => banner(page).getByRole('button', {
  name: look ? `Switch to the ${look} look` : /^Switch to the (light|dark) look$/,
});
const demo = SERVERS.demo + '/sim';
/** The row's keys before More, in order. */
const ROW_KEYS = ['Run', 'Watch', 'Studio', 'Visualization', 'Library', 'Docs', 'About', 'Blog'];
/**
 * More's four groups' rows, in order: Reports, Chat and Settings; How it
 * works, Features, Digital twin API, FAQ and Contact; AgentOS and its four
 * AgentOS Docs guides; GitHub and npm.
 */
const GROUP_ITEMS = [
  'Reports',
  'Chat',
  'Settings',
  'How it works',
  'Features',
  'Digital twin API',
  'FAQ',
  'Contact',
  'AgentOS',
  'AgentOS Docs Home',
  'AgentOS Paracosm Guide',
  'Digital Twin API Guide',
  'TypeScript SDK Reference',
  'GitHub',
  'npm',
];

/** The words of the keys the row shows, More last. */
async function rowLabels(page: Page): Promise<string[]> {
  return banner(page).locator('.sh-keys > .sh-key').evaluateAll(keys => keys
    .filter(key => key.getClientRects().length > 0)
    .map(key => (key.querySelector('.sh-label')?.textContent ?? '').trim()));
}

/**
 * More's rows where the row shows the given keys: the keys it does not show,
 * in the row's order, then the groups.
 */
function menuFor(labels: string[]): string[] {
  return [...ROW_KEYS.slice(labels.filter(label => label !== 'More').length), ...GROUP_ITEMS];
}

/**
 * The row: a run of the keys from Run, then More, with at least Run, Watch
 * and Studio and every key at 1,440 px. GitHub and the look switch follow.
 */
async function expectHeader(page: Page): Promise<void> {
  const width = page.viewportSize()!.width;
  await expect(banner(page)).toHaveAttribute('data-measured', '');
  const run = 'a run of the keys from Run, then More';
  await expect.poll(async () => {
    const labels = await rowLabels(page);
    const keys = labels.slice(0, -1);
    // Run and Watch beside the mark at every width, Studio from 390 px.
    const count = width >= 1440 ? ROW_KEYS.length : Math.max(width >= 390 ? 3 : 2, keys.length);
    return labels.join(', ') === [...ROW_KEYS.slice(0, count), 'More'].join(', ') ? run : labels.join(', ');
  }, { message: `the row's keys at ${width} px` }).toBe(run);
  const row = banner(page).locator('.sh-row');
  await expect(row.locator('.sh-github + .sh-look')).toBeVisible();
  await expect(banner(page).locator('.sh-status, .sh-how')).toHaveCount(0);
}

async function openHow(page: Page): Promise<void> {
  await more(page).click();
  await sectionMenu(page).getByRole('menuitem', { name: /^How it works / }).click();
}

test('feature 1: the row on a first visit', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.85' });
  for (const [width, look] of [[1440, 'light'], [390, 'dark']] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: look });
    await page.goto(demo);
    expect(await lookOf(page)).toEqual(EXPECTED_LOOK[look]);
    await expect(switchLook(page, look === 'light' ? 'dark' : 'light')).toBeVisible();
    await expectHeader(page);
    await expect(page.getByTestId('notice-count')).toContainText('You have 1 of 1 free runs left today.');
    if (width === 1440) await expect(home(page)).toHaveText('PARACOSM');
    await more(page).click();
    await expect(sectionMenu(page).locator('.sh-item-name')).toHaveText(menuFor(await rowLabels(page)));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(10_000);
    await expect(page.locator('[data-tour-overlay]')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: /Guided tour/i })).toHaveCount(0);
  }
});

test('feature 1: the switch keeps the choice', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(SIM);
  await switchLook(page, 'dark').click();
  expect(await lookOf(page)).toEqual(EXPECTED_LOOK.dark);
  for (const locator of [page.locator('html'), banner(page)]) {
    expect(await locator.evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  }
  await page.reload();
  await expect(switchLook(page, 'light')).toBeVisible();
  expect(await lookOf(page)).toEqual(EXPECTED_LOOK.dark);
});

test('feature 1: one row from 320 px', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.86' });
  for (const look of LOOKS) {
    await page.emulateMedia({ colorScheme: look });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(demo);
    for (const width of [320, 360, 390, 430, 480, 768, 1440]) {
      await test.step(`${width} px, ${look}`, async () => {
        await page.setViewportSize({ width, height: 844 });
        await expectHeader(page);
        // The mark is the link home at the bar's left end at every width.
        await expect(home(page).locator('svg.sh-mark')).toBeVisible();
        if (width < 600) await expect(home(page).getByText('PARA')).toBeHidden();
        else await expect(home(page).getByText('PARA')).toBeVisible();
        const row = banner(page).locator('[data-row="Header"]');
        expect((await banner(page).boundingBox())!.height).toBe(56);
        expect(await rowsOnOneRow(page)).toEqual([]);
        expect(await row.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await expect(start(page)).toHaveCount(1);
        // MORE and the look switch.
        await expect(banner(page).getByRole('button')).toHaveCount(2);
      });
    }
  }
});

test('feature 1: names, sizes and the live tokens', async ({ page }) => {
  test.setTimeout(90_000);
  for (const look of LOOKS) {
    await page.emulateMedia({ colorScheme: look });
    await page.setViewportSize({ width: 1440, height: 844 });
    await page.goto(SIM);
    await expect(home(page)).toBeVisible();
    await expect(switchLook(page, look === 'light' ? 'dark' : 'light')).toBeVisible();
    await expect(banner(page)).toHaveCSS('background-color', EXPECTED_LOOK[look].ground);
    await expect(home(page)).toHaveCSS('color', look === 'light' ? 'rgb(26, 18, 8)' : 'rgb(245, 240, 228)');
    await expect(home(page).getByText('COSM')).toHaveCSS('color', look === 'light' ? 'rgb(107, 71, 0)' : 'rgb(232, 180, 74)');
    expect(await measureReadability(page, '[role="banner"]')).toEqual([]);
    expect(await axeFindings(page, '[role="banner"]')).toEqual([]);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await home(page).boundingBox()).toMatchObject({ width: 44, height: 44 });
      const [key, toggle] = await Promise.all([more(page).boundingBox(), switchLook(page).boundingBox()]);
      expect(key!.height).toBe(44);
      expect(toggle).toMatchObject({ width: 44, height: 44 });
    }
  }
});

test('the Run screen reports a free run before Start and the limit after it is spent', async ({ page }, info) => {
  await page.setExtraHTTPHeaders({ 'x-real-ip': `192.0.2.${87 + info.retry}` });
  await page.goto(demo);
  await expectHeader(page);
  await expect(page.getByTestId('notice-count')).toContainText('You have 1 of 1 free runs left today.');
  try {
    await start(page).click();
    await expect(page).toHaveURL(/[?&]tab=sim/);
    await expect(page.getByTestId('watch-grid-panel')).toHaveCount(2);
  } finally {
    await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
  }
  await page.goto(demo);
  await expectHeader(page);
  await expect(page.getByTestId('at-limit-reset')).toContainText('Your internet address has no free runs left today.');
});

test('feature 1: the same row on every tab, and offline', async ({ page, context }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(SIM);
    await expectHeader(page);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const keys = () => Promise.all([home(page).boundingBox(), switchLook(page).boundingBox()]);
    const before = await keys();
    for (const tab of ['sim', 'reports'] as const) {
      await openTab(page, tab);
      await expect(page).toHaveURL(new RegExp(`[?&]tab=${tab}\\b`));
      expect(await keys()).toEqual(before);
    }
    await context.setOffline(true);
    try {
      const card = page.getByRole('dialog', { name: 'How it works' });
      await openHow(page);
      await expect(card).toBeVisible();
      // The same key closes it; on a phone the sheet is modal and a press on the page behind it closes it.
      const key = (await more(page).boundingBox())!;
      await page.mouse.click(key.x + key.width / 2, key.y + key.height / 2);
      await expect(card).toHaveCount(0);
      if (await sectionMenu(page).isVisible()) await page.keyboard.press('Escape');
      const opposite = (await lookOf(page)).light ? 'dark' : 'light';
      await switchLook(page, opposite).click();
      expect(await lookOf(page)).toEqual(EXPECTED_LOOK[opposite]);
    } finally {
      await context.setOffline(false);
    }
  }
});

test('feature 1: large text in the header', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${SIM}?tab=library`);
    // Under 600 px More is the menu icon named Menu; it holds Library, so it carries the page's mark.
    await expect(more(page)).toHaveAccessibleName('Menu');
    await expect(more(page)).toHaveAttribute('aria-current', 'page');
    await expect(switchLook(page)).toBeVisible();
    const next = (await lookOf(page)).light ? 'dark' : 'light';
    await scaleText(page, 2);
    await expect(more(page)).toHaveAccessibleName('Menu');
    await expect(more(page)).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => spacingFaults(banner(page))).toEqual({ cut: [], overlaps: [] });
    await expect.poll(() => banner(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    if (await switchLook(page, next).isVisible()) {
      await switchLook(page, next).focus();
      await page.keyboard.press('Enter');
    } else {
      const opener = more(page);
      await opener.focus();
      await page.keyboard.press('Enter');
      const action = sectionMenu(page).getByRole('menuitem', { name: `Switch to the ${next} look`, exact: true });
      await expect(action).toBeVisible();
      await expect.poll(() => sectionMenu(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await action.focus();
      await page.keyboard.press('Enter');
    }
    await expect.poll(() => lookOf(page)).toEqual(EXPECTED_LOOK[next]);
  }
});

const sections = (page: Page) => page.getByRole('navigation', { name: 'Sections' });
// getByRole has no `has` option: the filter picks More out of the row's arrow keys.
const more = (page: Page) => sections(page).getByRole('button').filter({ has: page.locator('[data-more-label]') });
const sectionLink = (page: Page, name: string) => sections(page).getByRole('link', { name, exact: true });
const sectionMenu = (page: Page) => page.getByRole('menu', { name: 'Sections' });

/**
 * Enlarges the text until the row's keys scroll behind the arrows, past the
 * last fold. The menu icon keeps its size, so at 320 px the row still holds
 * Run, the icon, the GitHub mark and the look switch at 4 times the text
 * size; the keys scroll at a larger size.
 */
async function scaleUntilKeysScroll(page: Page): Promise<void> {
  for (const factor of [4, 5, 6, 8, 10, 12, 16]) {
    await setTextScale(page, factor);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (await banner(page).getAttribute('data-scroll') !== null) return;
  }
}

test('feature 2: the keys on one row', async ({ page }) => {
  for (const look of LOOKS) {
    await page.emulateMedia({ colorScheme: look });
    await page.goto(SIM);
    for (const width of [320, 360, 390, 430, 480, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expectHeader(page);
      const keys = sections(page).getByRole('link').or(more(page));
      await expect(keys).toHaveText(await rowLabels(page));
      const boxes = await Promise.all((await keys.all()).map(key => key.boundingBox()));
      for (const [index, key] of (await keys.all()).entries()) {
        await expect(key).toHaveCSS('font-size', '15px');
        expect(boxes[index]!.y).toBe(boxes[0]!.y);
        expect(boxes[index]!.height).toBe(44);
        expect(boxes[index]!.width).toBeGreaterThanOrEqual(44);
      }
      await expect(sections(page).getByRole('button', { name: 'Next sections' })).toHaveCount(0);
      await expect.poll(() => sections(page).evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    }
  }
});

test('feature 2 and 1: one row at every width', async ({ page }) => {
  await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.96' });
  await page.goto(demo);
  for (const width of [1440, 1100, 768, 600, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expectHeader(page);
    const [brand, nav, toggle] = await Promise.all([home(page), sections(page), switchLook(page)].map(key => key.boundingBox()));
    expect((await banner(page).boundingBox())!.height).toBe(56);
    expect(nav!.x).toBeGreaterThan(brand!.x);
    expect(nav!.x + nav!.width).toBeLessThanOrEqual(toggle!.x);
    expect(Math.abs(nav!.y + nav!.height / 2 - (brand!.y + brand!.height / 2))).toBeLessThanOrEqual(1);
    if (width === 1440) expect(brand!.x).toBe(120);
  }
  await more(page).click();
  await expect(sectionMenu(page).locator('.sh-item-name')).toHaveText(menuFor(await rowLabels(page)));
});

test('feature 2: More lists each key the row does not show and its four groups, each row once', async ({ page }) => {
  await page.goto(SIM);
  const menu = sectionMenu(page);
  const lines: Record<string, string> = {
    Reports: 'A verdict for a pair, a ranking for 3 or more leaders.', Studio: 'Open run files and branch a run.', Visualization: 'Everyone in the run, drawn as a living map.',
    Chat: 'Talk with a character from the run.', Library: 'Your saved runs.', Settings: 'Your API keys, models and stored data.',
    About: 'What Paracosm is and who builds it.', FAQ: 'Answers to the questions people ask first.', Contact: 'Write to the team at team@frame.dev.',
    Docs: 'The API reference and guides.', GitHub: 'The source code.', npm: 'The package to install.',
  };
  for (const [width, menuWidth] of [[390, 358], [1100, 360], [1440, 360]]) {
    await page.setViewportSize({ width, height: 844 });
    await expectHeader(page);
    const labels = await rowLabels(page);
    const listed = menuFor(labels);
    await more(page).click();
    expect((await menu.boundingBox())!.width).toBe(menuWidth);
    await expect(menu).toHaveCSS('position', 'fixed');
    await expect(menu.locator('.sh-item-name')).toHaveText(listed);
    // A rule parts the keys the row does not show from the groups; with every key in the row the groups stand alone.
    await expect(menu.getByRole('separator')).toHaveCount(labels.length - 1 < ROW_KEYS.length ? 1 : 0);
    await expect(menu.getByRole('group')).toHaveCount(4);
    for (const label of Object.keys(lines).filter(label => listed.includes(label))) {
      await expect(menuItem(page, label)).toHaveAccessibleName(`${label} ${lines[label]}`);
    }
    for (const [label, href] of [['Docs', '/docs'], ['About', '/about'], ['FAQ', '/faq']]) {
      if (listed.includes(label)) await expect(menuItem(page, label)).toHaveAttribute('href', href);
      else await expect(sectionLink(page, label)).toHaveAttribute('href', href);
    }
    await expect(menuItem(page, 'Contact')).toHaveAttribute('href', '/contact');
    for (const [label, href] of [['GitHub', 'https://github.com/framerslab/paracosm'], ['npm', 'https://www.npmjs.com/package/paracosm']]) {
      await expect(menuItem(page, label)).toHaveAttribute('href', href);
      await expect(menuItem(page, label)).toHaveAttribute('target', '_blank');
      await expect(menuItem(page, label)).toHaveAttribute('rel', 'noopener noreferrer');
    }
    await expect(page.locator('#root .sh-bar .sh-github')).toBeVisible();
    expect(await menu.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Escape');
  }
  await more(page).click();
  await menuItem(page, 'Settings').click();
  await expect(page).toHaveURL(/[?&]tab=settings/);
  await expect(more(page)).toHaveAccessibleName('More');
  await expect(more(page)).toHaveAttribute('aria-current', 'page');

  await routeScenario(page, scenario => ({
    ...scenario, policies: { ...scenario.policies, characterChat: false },
  }));
  await page.goto(SIM);
  await expect(page.getByTestId('scenario-figures')).toBeVisible();
  // A scenario with no character chat shows Chat neither in the row nor in the menu.
  await expect(sectionLink(page, 'Chat')).toHaveCount(0);
  await more(page).click();
  await expect(menuItem(page, 'Chat')).toHaveCount(0);
  await expect(menuItem(page, 'Reports')).toBeVisible();
  await page.keyboard.press('Escape');
  // While Chat is the open tab More's menu keeps its row, marked as the page, and More carries the mark.
  const served = page.waitForResponse(response => response.url().endsWith('/scenario'));
  await page.goto(SIM + '?tab=chat');
  await served;
  await expect(banner(page)).toHaveAttribute('data-current', 'chat');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(sectionLink(page, 'Chat')).toHaveCount(0);
  await expect(more(page)).toHaveAttribute('aria-current', 'page');
  await more(page).click();
  await expect(menuItem(page, 'Chat')).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
});

test('feature 2: RUN, by keyboard, saved links and old addresses', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.goto(SIM + '?tab=sim');
  await expect(sectionLink(page, 'Watch')).toHaveAttribute('aria-current', 'page');
  await sectionLink(page, 'Run').click();
  await expect(page).toHaveURL(/[?&]tab=quickstart/);
  await expect(sectionLink(page, 'Run')).toHaveAttribute('aria-current', 'page');
  // Blog is the row's last key at 1,440 px, so Tab from it reaches More.
  await sectionLink(page, 'Blog').focus();
  await page.keyboard.press('Tab');
  await expect(more(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menuItem(page, 'Reports')).toBeFocused();
  for (const name of ['Chat', 'Settings', 'How it works', 'Features', 'Digital twin API', 'FAQ']) {
    await page.keyboard.press('ArrowDown');
    await expect(menuItem(page, name)).toBeFocused();
  }
  await page.keyboard.press('End');
  await expect(menuItem(page, 'npm')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(menuItem(page, 'Reports')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sectionMenu(page)).toBeHidden();
  await expect(more(page)).toBeFocused();

  // At 1,440 px the row holds every tab's key but Reports', Chat's and Settings', which More holds.
  for (const [suffix, name] of [['?tab=library', 'Library'], ['?tab=branches', 'Studio'], ['?tab=log', 'Settings'], ['?tab=reports', 'Reports'], ['#sim', 'Watch']]) {
    await page.goto(SIM + suffix);
    await expect(page.getByRole('main', { name })).toBeVisible();
    await expect(more(page)).toHaveAccessibleName('More');
    if (name === 'Settings' || name === 'Reports') {
      await expect(more(page)).toHaveAttribute('aria-current', 'page');
    } else {
      await expect(sectionLink(page, name)).toHaveAttribute('aria-current', 'page');
      await expect(more(page)).not.toHaveAttribute('aria-current', 'page');
    }
  }
  await page.goto(SIM + '?tab=branches');
  await expect(page.getByRole('tab', { name: 'Branches' })).toHaveAttribute('aria-selected', 'true');
  await page.goto(SIM + '?tab=log');
  await expect(page.getByRole('tab', { name: 'Event Log' })).toHaveAttribute('aria-selected', 'true');
  await page.goto(SIM + '?tab=about');
  await expect(page).toHaveURL(SERVERS.dashboard + '/about');
  await page.goto(SERVERS.replay + '/sim?tab=viz&replay=missing');
  await expect(more(page)).toHaveAccessibleName('More');
  await expect(sectionLink(page, 'Visualization')).toHaveAttribute('aria-current', 'page');
  await expect(more(page)).not.toHaveAttribute('aria-current', 'page');

  await page.setViewportSize({ width: 700, height: 844 });
  await page.goto(SIM);
  await more(page).click();
  await expect(sectionMenu(page)).toBeVisible();
  await page.setViewportSize({ width: 500, height: 844 });
  await expect(sectionMenu(page)).toBeHidden();
  await expect(more(page)).toBeFocused();

  await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.97' });
  await page.goto(demo);
  await expect(start(page)).toBeEnabled();
  try {
    await more(page).click();
    await expect(sectionMenu(page)).toBeVisible();
    // Activate Start without a pointer press, which would close the menu
    // before the run changes tabs.
    await start(page).evaluate(button => (button as HTMLButtonElement).click());
    await expect(sectionLink(page, 'Watch')).toHaveAttribute('aria-current', 'page');
    await expect(sectionMenu(page)).toBeHidden();
  } finally {
    await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
  }
});

test('feature 2: the row read aloud', async ({ page }) => {
  await page.goto(SIM);
  await expect(sections(page)).toBeVisible();
  await expect(sectionLink(page, 'Run')).toHaveAttribute('aria-current', 'page');
  await expect(sectionLink(page, 'Watch')).toBeVisible();
  await expect(sectionLink(page, 'Studio')).toBeVisible();
  const key = sections(page).getByRole('button', { name: 'More', exact: true });
  await expect(key).toHaveAttribute('aria-haspopup', 'menu');
  await expect(key).toHaveAttribute('aria-expanded', 'false');
});

test('feature 2: large text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SIM);
  await expect(sections(page)).toBeVisible();
  await scaleText(page, 2);
  await expect.poll(() => spacingFaults(sections(page))).toEqual({ cut: [], overlaps: [] });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.reload();
  await expect(sections(page)).toBeVisible();
  await expect(banner(page)).toHaveAttribute('data-measured', '');
  await scaleUntilKeysScroll(page);
  await expect(banner(page)).toHaveAttribute('data-scroll', '');
  const nav = sections(page);
  const previous = nav.getByRole('button', { name: 'Previous sections' });
  const next = nav.getByRole('button', { name: 'Next sections' });
  const row = nav.locator('[data-fade-end]');
  await expect(next).toBeVisible();
  await expect.poll(() => row.evaluate(element => element.clientWidth)).toBeGreaterThan(0);
  await expect.poll(() => row.evaluate(element => element.scrollLeft)).toBe(0);
  await expect.poll(() => row.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(1);
  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();
  for (const key of [previous, next]) expect(await key.boundingBox()).toMatchObject({ width: 44, height: 44 });
  expect(await banner(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await next.click();
  await expect.poll(() => row.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
  // The arrows read as the dashboard's other one-row scrollers do, and a
  // focused arrow whose end the row reaches hands focus to the other one.
  await expect(previous).toHaveAccessibleName('Show previous sections');
  await expect(next).toHaveAccessibleName('Show next sections');
  await next.focus();
  for (let step = 0; step < 8 && await next.isEnabled(); step++) {
    await next.press('Enter');
    await page.waitForTimeout(400);
  }
  await expect(next).toBeDisabled();
  await expect(previous).toBeFocused();
});

test('feature 3: no old words from the header down', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(SIM);
  // To the end of the Start band. The compiler and its instructions use
  // Compile as the action name and have their own browser coverage.
  const band = page.getByTestId('start-band');
  await expect(band).toBeAttached();
  const words = await band.evaluate(end => {
    const range = document.createRange();
    range.setStartBefore(document.querySelector('[role=banner]')!);
    range.setEndAfter(end);
    const fragment = range.cloneContents();
    fragment.querySelectorAll('[data-testid="leader-orders"], [data-testid="hexaco-note"], [data-testid="scenario-prompt"], [data-testid="scenario-reader"], [data-testid="write-your-own"], [aria-label="How to run a scenario"], select, [role="listbox"], [hidden], [aria-hidden=true], .sr-only')
      .forEach(element => element.remove());
    return fragment.textContent ?? '';
  });
  expect(words).not.toMatch(/\b(HEXACO|typed world|LLM|actor|seed|compile|Quickstart)\b/i);
});

test('the banner holds seven controls on the idle first screen at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SIM);
  await expectHeader(page);
  await expect(banner(page).getByRole('link').or(banner(page).getByRole('button'))).toHaveCount(7);
  await expect(banner(page).getByRole('link', { name: 'Paracosm on GitHub', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Skip to the page' })).toHaveCount(1);
});

test('reduced motion: MORE and the row move at once', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(SIM);
  await more(page).click();
  const menu = sectionMenu(page);
  await expect(menu).toHaveCSS('opacity', '1');
  expect(await menu.evaluate(element => element.getAnimations().length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(more(page)).toBeFocused();
  await scaleUntilKeysScroll(page);
  await expect(banner(page)).toHaveAttribute('data-scroll', '');
  const next = sections(page).getByRole('button', { name: 'Next sections' });
  await expect(next).toBeEnabled();
  // The row has measured its keys behind the arrows before the press.
  await expect.poll(() => sections(page).locator('[data-fade-end]').evaluate(row => row.scrollWidth - row.clientWidth)).toBeGreaterThan(1);
  const left = await next.evaluate(key => {
    (key as HTMLButtonElement).click();
    return key.parentElement!.querySelector('[data-fade-end]')!.scrollLeft;
  });
  expect(left).toBeGreaterThan(0);
});

const tabScripts = '**/assets/*.js';
const tabFailure = 'This tab did not load.';
const tabOffline = 'You are offline. This tab loads when you are back online.';
const emptyTitle = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const goToRun = (page: Page) => page.getByRole('link', { name: 'Go to Run', exact: true });

test('feature 2: Watch and Reports with no run', async ({ page }) => {
  for (const width of [390, 1440]) {
    for (const look of LOOKS) {
      await test.step(width + ' px, ' + look, async () => {
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme: look });
        await page.goto(SIM);

        await openTab(page, 'sim');
        await expect(emptyTitle(page, 'No run yet.')).toBeVisible();
        const watch = page.getByRole('region', { name: 'Watch', exact: true });
        await expect(watch).toContainText('Set up a run on the Run tab, then press Start. The run shows here, turn by turn.');
        const line = watch.getByTestId('empty-run-line');
        await expect(line).toHaveAttribute('aria-hidden', 'true');
        await expect(line.locator('li')).toHaveCount(6);
        await expect(line).toContainText('Verdict');
        await expect(watch.getByRole('button', { name: /^(Start|Run|Launch)\b/i })).toHaveCount(0);
        await expect(watch.getByText(/guided tour/i)).toHaveCount(0);
        expect((await goToRun(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await goToRun(page).click();
        await expect(page.getByTestId('run-first-screen')).toBeVisible();
        await expect(sectionLink(page, 'Run')).toHaveAttribute('aria-current', 'page');

        await openTab(page, 'reports');
        await expect(emptyTitle(page, 'No report yet.')).toBeVisible();
        const reports = page.getByRole('region', { name: 'Reports', exact: true });
        await expect(reports).toContainText('A report is written when a run ends: a verdict for a pair, a ranking by quarters for 3 or more leaders.');
        const tracks = reports.getByTestId('empty-score-tracks');
        await expect(tracks).toHaveAttribute('aria-hidden', 'true');
        await expect(tracks.locator('li')).toHaveCount(4);
        await expect(reports.getByRole('button', { name: /^(Start|Run|Launch)\b/i })).toHaveCount(0);
        await expect(reports.getByText(/guided tour/i)).toHaveCount(0);
        await goToRun(page).click();
        await expect(page.getByTestId('run-first-screen')).toBeVisible();
      });
    }
  }
});

test('feature 2: Watch your last run again', async ({ page }) => {
  const launchPaths: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/setup' || path.startsWith('/api/quickstart')) launchPaths.push(path);
  });
  for (const [width, look, tab] of [[390, 'light', 'sim'], [1440, 'dark', 'reports']] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: look });
    await page.goto(SERVERS.replay + '/sim');
    // The Run screen reads its own scenario before the replay action.
    await expect(page.getByTestId('scenario-figures')).toBeVisible();
    await openTab(page, 'sim');
    const replay = page.getByRole('link', { name: 'Watch your last run again', exact: true });
    for (const target of ['sim', 'reports'] as const) {
      await openTab(page, target);
      await expect(replay).toBeVisible();
      const box = (await replay.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual((await goToRun(page).boundingBox())!.y + 44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await openTab(page, tab);
    const href = (await replay.getAttribute('href'))!;
    expect(new URL(href, page.url()).searchParams.get('replay')).toBeTruthy();
    launchPaths.length = 0;
    await replay.click();
    await expect(savedRunLine(page)).toBeVisible();
    await expect(page.getByTestId('watch-grid-panel')).toHaveCount(2);
    expect(launchPaths).toEqual([]);
  }
});

test('feature 2: a tab that did not load, and Try again', async ({ page }) => {
  await fetchTabsOnPress(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SIM);
  await expect(start(page)).toBeVisible();
  await page.route(tabScripts, route => route.abort());
  await openTab(page, 'reports');
  await expect(sections(page)).toBeVisible();
  const problem = page.getByRole('status').filter({ hasText: tabFailure });
  await expect(problem).toBeVisible();
  await expect(problem.locator('svg[aria-hidden="true"]')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Try again', exact: true });
  const box = (await retry.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(96);

  await page.unroute(tabScripts);
  await page.route(tabScripts, async route => {
    await new Promise(resolve => setTimeout(resolve, 2_000));
    await route.continue();
  });
  const reportAssets: number[] = [];
  page.on('response', response => {
    if (/\/assets\/ReportView-[^/]+\.js$/.test(new URL(response.url()).pathname)) {
      reportAssets.push(response.status());
    }
  });
  await retry.click();
  await expect(page.getByRole('button', { name: 'Trying…', exact: true })).toBeDisabled();
  await expect.poll(() => reportAssets, { message: 'Reports retries the built script on the dashboard server' }).toContain(200);
  await expect(emptyTitle(page, 'No report yet.')).toBeVisible();
});

test('a tab whose file a release removed reloads the page once, on that tab', async ({ page }) => {
  await fetchTabsOnPress(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SIM);
  await expect(start(page)).toBeVisible();
  const loads: string[] = [];
  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) loads.push(request.url());
  });
  // The page came from a release whose Reports file the server no longer has.
  const reportScript = '**/assets/ReportView-*.js';
  await page.route(reportScript, route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' }));
  await openTab(page, 'reports');

  // The page reloads on Reports. The reloaded page finds the file gone too
  // and says so instead of reloading again: it shows the failure only once
  // it has decided not to reload.
  const problem = page.getByRole('status').filter({ hasText: tabFailure });
  await expect(problem).toBeVisible();
  expect(loads, 'one reload').toHaveLength(1);
  expect(new URL(loads[0]).searchParams.get('tab')).toBe('reports');

  await page.unroute(reportScript);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(emptyTitle(page, 'No report yet.')).toBeVisible();
  expect(loads).toHaveLength(1);
});

test('feature 2: a slow tab shows its shapes, offline says so', async ({ page, context }) => {
  await fetchTabsOnPress(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [i, look] of LOOKS.entries()) {
    await page.emulateMedia({ colorScheme: look });
    await page.goto(SIM);
    await expect(start(page)).toBeVisible();
    if (i === 0) {
      await page.route(tabScripts, async route => {
        await new Promise(resolve => setTimeout(resolve, 2_000));
        await route.continue();
      });
      await openTab(page, 'reports');
      await expect(page.getByTestId('tab-loading')).toBeVisible();
      await expectHeader(page);
      // More's menu holds Reports at every width, so the menu key carries the page's mark.
      await expect(more(page)).toHaveAttribute('aria-current', 'page');
      await expect(more(page)).toHaveAccessibleName('Menu');
      await expect(emptyTitle(page, 'No report yet.')).toBeVisible();
      await page.unroute(tabScripts);
    }
    await openTab(page, 'sim');
    await expect(emptyTitle(page, 'No run yet.')).toBeVisible();
    await openTab(page, 'quickstart');
    await context.setOffline(true);
    try {
      await openTab(page, 'sim');
      await expect(emptyTitle(page, 'No run yet.')).toBeVisible();
      await openTab(page, 'quickstart');
      await expect(page.getByTestId('run-first-screen')).toBeVisible();
      await openTab(page, 'library');
      const problem = page.getByRole('status').filter({ hasText: tabOffline });
      await expect(problem).toBeVisible();
      await expect(problem.locator('svg[aria-hidden="true"]')).toBeVisible();
      if (i === 1) await page.route(tabScripts, route => route.abort());
    } finally {
      await context.setOffline(false);
    }
    if (i === 0) {
      await expect(libraryHeading(page)).toBeVisible();
    } else {
      await expect(page.getByRole('status').filter({ hasText: tabFailure })).toBeVisible();
      const retry = page.getByRole('button', { name: 'Try again', exact: true });
      await retry.click();
      await expect(retry).toBeEnabled();
      await expect(page.getByRole('status').filter({ hasText: tabFailure })).toBeVisible();
      await page.unroute(tabScripts);
    }
  }
});

test('feature 2: nothing refused at the day’s limit', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [i, look] of LOOKS.entries()) {
    await page.emulateMedia({ colorScheme: look });
    await page.setExtraHTTPHeaders({ 'x-real-ip': '192.0.2.' + (104 + i + info.retry * 2) });
    await page.goto(demo);
    await expect(start(page)).toBeEnabled();
    try {
      await start(page).click();
      await expect(page.getByTestId('watch-grid-panel')).toHaveCount(2);
    } finally {
      await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
    }
    await page.goto(demo);
    await expect(page.getByTestId('at-limit-reset')).toContainText('Your internet address has no free runs left today.');
    for (const [tab, name] of [['sim', 'Watch'], ['reports', 'Reports'], ['quickstart', 'Run']] as const) {
      await openTab(page, tab);
      await expect(page.getByRole('main', { name, exact: true })).toBeVisible();
    }
    await more(page).click();
    await expect(sectionMenu(page)).toBeVisible();
    await menuItem(page, 'Library').click();
    await expect(libraryHeading(page)).toBeVisible();
  }
});

test('legal L8: the run screen’s event label reads 4.5 to 1', async ({ page }) => {
  await page.goto(SERVERS.replay + '/sim?tab=library');
  const href = await (await savedPair(page)).getAttribute('href');
  expect(href).toBeTruthy();
  for (const width of [390, 1440]) {
    for (const look of LOOKS) {
      await test.step(width + ' px, ' + look, async () => {
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
        await page.goto(new URL(href!, page.url()).href);
        await expect(savedRunLine(page)).toBeVisible();
        const labels = page.getByTestId('watch-crisis-kind').filter({ visible: true });
        await expect(labels.first()).toBeVisible();
        for (const label of await labels.all()) {
          const words = await measureText(page, label);
          expect(words.length).toBeGreaterThan(0);
          for (const word of words) expect(word.ratio, word.selector).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});

test('sweep: the frame at 320, 390 and 1,440 px in both looks', async ({ page }) => {
  test.setTimeout(240_000);
  const layoutExpect = expect.configure({ soft: true });
  const foot = page.getByRole('contentinfo');
  const chrome = ['[role="banner"]', '[role="contentinfo"]'];
  const menu = '[role="menu"][aria-label="Sections"]';
  const tabs = [
    ['quickstart', 'Run'], ['sim', 'Watch'], ['reports', 'Reports'], ['library', 'Library'],
  ] as const;

  for (const look of LOOKS) {
    await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const [tab, name] of tabs) {
        await test.step(`${name}, ${width} px, ${look}`, async () => {
          await page.goto(`${demo}?tab=${tab}`);
          await expectHeader(page);
          await expect(page.getByRole('main', { name, exact: true })).toBeVisible();
          expect(await lookOf(page)).toEqual(EXPECTED_LOOK[look]);
          expect.soft(await rowsOnOneRow(page)).toEqual([]);
          // The mark is drawn in the page's own HTML; the header holds no other picture.
          await expect(banner(page).locator('svg.sh-mark')).toHaveCount(1);
          await expect(banner(page).locator('img, picture, canvas, video')).toHaveCount(0);
          await expect(foot.locator('img, picture, canvas, video')).toHaveCount(0);

          await foot.scrollIntoViewIfNeeded();
          for (const root of chrome) {
            expect.soft(await measureReadability(page, root), root).toEqual([]);
            expect.soft(await axeFindings(page, root), root).toEqual([]);
          }

          await more(page).click();
          await expect(sectionMenu(page)).toBeVisible();
          // At phone widths the menu puts the description below each key's name.
          if (width === 1440) expect.soft(await rowsOnOneRow(page)).toEqual([]);
          await expect(sectionMenu(page).locator('img, picture, canvas, video')).toHaveCount(0);
          expect.soft(await measureReadability(page, menu)).toEqual([]);
          expect.soft(await axeFindings(page, menu)).toEqual([]);
          await layoutExpect.poll(() => page.evaluate(() => {
            const root = document.documentElement;
            return root.scrollWidth - root.clientWidth;
          })).toBeLessThanOrEqual(1);

          await page.keyboard.press('Escape');
          await expect(sectionMenu(page)).toHaveCount(0);
          await scaleText(page, 2);
          for (const row of [banner(page), sections(page), foot]) {
            await layoutExpect.poll(() => spacingFaults(row)).toEqual({ cut: [], overlaps: [] });
          }
          const nav = sections(page);
          if (await nav.getByRole('button', { name: 'Show next sections', exact: true }).isVisible()) {
            const viewport = nav.locator('[data-fade-start][data-fade-end]');
            for (const key of await viewport.locator(':scope > :is(a, button):visible').all()) {
              await key.scrollIntoViewIfNeeded();
              const [box, view] = await Promise.all([key.boundingBox(), viewport.boundingBox()]);
              expect(box!.x).toBeGreaterThanOrEqual(view!.x - 1);
              expect(box!.x + box!.width).toBeLessThanOrEqual(view!.x + view!.width + 1);
              expect(await spacingFaults(key)).toEqual({ cut: [], overlaps: [] });
            }
          }
        });
      }
    }
  }
});

test('pictures', async ({ browser }, info) => {
  test.setTimeout(120_000);
  for (const [lookIndex, look] of LOOKS.entries()) {
    for (const [widthIndex, width] of [390, 1440].entries()) {
      await test.step(`${width} px, ${look}`, async () => {
        const context = await browser.newContext({
          viewport: { width, height: 844 },
          deviceScaleFactor: 2,
          colorScheme: look,
          reducedMotion: 'reduce',
          extraHTTPHeaders: { 'x-real-ip': `192.0.2.${120 + lookIndex * 2 + widthIndex + info.retry * 4}` },
        });
        const page = await context.newPage();
        await fetchTabsOnPress(page);
        const capture = async (state: string) => {
          await expect(page.locator('#pcc')).toBeHidden();
          await page.screenshot({
            path: `test-pictures/sim-frame/${width}-${look}-${state}.png`,
            animations: 'disabled',
          });
        };

        try {
          await page.goto(demo);
          await page.getByRole('button', { name: 'Reject all', exact: true }).click();
          await expect(start(page)).toBeEnabled();
          await expect(page.getByTestId('notice-count')).toContainText('You have 1 of 1 free runs left today.');
          await expect(page.getByTestId('scenario-figures')).toBeVisible();
          await capture('free-run');

          await more(page).click();
          await expect(sectionMenu(page)).toBeVisible();
          await capture('more');
          await page.keyboard.press('Escape');

          await openTab(page, 'sim');
          await expect(emptyTitle(page, 'No run yet.')).toBeVisible();
          await capture('empty-watch');

          const foot = page.getByRole('contentinfo');
          await foot.scrollIntoViewIfNeeded();
          // The scroll position can round a fractional CSS pixel at the foot's edge.
          await expect(foot).toBeInViewport({ ratio: 0.99 });
          await expect(foot.getByRole('button', { name: 'Analytics choices', exact: true })).toBeInViewport({ ratio: 1 });
          await capture('foot');

          await page.route(tabScripts, route => route.abort());
          // More's menu asked for its first tab's code as it opened for its picture: a page loaded again holds none.
          await page.reload();
          await expect(page.getByRole('heading', { name: 'No run yet.', exact: true })).toBeVisible();
          await openTab(page, 'reports');
          await expect(page.getByRole('status').filter({ hasText: tabFailure })).toBeVisible();
          await capture('tab-did-not-load');
          await page.unroute(tabScripts);

          await openTab(page, 'quickstart');
          await expect(start(page)).toBeEnabled();
          try {
            await start(page).click();
            await expect(page.getByTestId('watch-grid-panel')).toHaveCount(2);
          } finally {
            await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
          }
          await page.goto(demo);
          await expect(page.getByTestId('at-limit-reset')).toContainText('Your internet address has no free runs left today.');
          await capture('no-free-run');
        } finally {
          await context.close();
        }
      });
    }
  }
});

/**
 * Sets every text size to the page's own times `factor`, from the sizes it
 * had before any scaling. The reset and the new sizes land in one task, so
 * the rows never measure the unscaled page in between.
 */
async function setTextScale(page: Page, factor: number): Promise<void> {
  await page.evaluate((scale) => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>('body, body *'));
    for (const element of elements) {
      element.style.removeProperty('font-size');
      element.style.removeProperty('line-height');
    }
    if (scale === 1) return;
    const sizes = elements.map(element => {
      const style = getComputedStyle(element);
      return { element, fontSize: parseFloat(style.fontSize), lineHeight: style.lineHeight };
    });
    for (const { element, fontSize, lineHeight } of sizes) {
      if (Number.isFinite(fontSize)) element.style.setProperty('font-size', fontSize * scale + 'px', 'important');
      if (lineHeight.endsWith('px')) element.style.setProperty('line-height', parseFloat(lineHeight) * scale + 'px', 'important');
    }
  }, factor);
}

test('feature 2: the More menu closes when the row refolds', async ({ page }) => {
  // After text enlargement the open menu closes when the row returns to its usual size.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SIM);
  await expectHeader(page);
  const original = await rowLabels(page);
  await scaleText(page, 4);
  await expect(sectionLink(page, 'Watch')).toBeHidden();
  await more(page).focus();
  await page.keyboard.press('Enter');
  await expect(sectionMenu(page).getByRole('menuitem').first()).toBeFocused();
  await setTextScale(page, 1);
  await expect.poll(() => rowLabels(page)).toEqual(original);
  await expect(sectionLink(page, 'Watch')).toBeVisible();
  await expect(sectionMenu(page)).toHaveCount(0);
  await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(more(page)).toBeFocused();
});

test('feature 2: the More menu stays in place when the row scrolls', async ({ page }) => {
  // Past the last fold the keys scroll behind the arrows. On a phone MORE's
  // menu is a sheet across the page's column under the header, so a wheel or
  // a swipe on the row leaves it open where it stands.
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(SIM);
  await expect(banner(page)).toHaveAttribute('data-measured', '');
  await scaleUntilKeysScroll(page);
  await expect(banner(page)).toHaveAttribute('data-scroll', '');
  const row = sections(page).locator('[data-fade-end]');
  await expect.poll(() => row.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(1);
  await more(page).focus();
  await page.keyboard.press('Enter');
  await expect(sectionMenu(page)).toBeVisible();
  const place = () => sectionMenu(page).evaluate(menu => {
    const box = menu.getBoundingClientRect();
    const bar = document.querySelector('#root .sh-bar')!.getBoundingClientRect();
    return { left: Math.round(box.left), width: Math.round(box.width), top: Math.round(box.top - bar.bottom) };
  });
  expect(await place()).toEqual({ left: 16, width: 288, top: 0 });
  const before = await more(page).evaluate(key => key.getBoundingClientRect().left);
  await row.evaluate(element => { element.scrollLeft = element.scrollLeft > 0 ? 0 : element.scrollWidth; });
  await expect.poll(() => more(page).evaluate(key => key.getBoundingClientRect().left)).not.toBe(before);
  await expect(sectionMenu(page)).toBeVisible();
  expect(await place()).toEqual({ left: 16, width: 288, top: 0 });
});

test('feature 2: a tab whose stylesheet did not load, and Try again', async ({ page }) => {
  await fetchTabsOnPress(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SIM);
  await expect(start(page)).toBeVisible();
  const refused: string[] = [];
  const styles = '**/assets/*.css';
  await page.route(styles, route => {
    refused.push(route.request().url());
    return route.abort();
  });
  await openTab(page, 'studio');
  await expect(page.getByRole('status').filter({ hasText: tabFailure })).toBeVisible();
  expect(refused.length).toBeGreaterThan(0);
  await page.unroute(styles);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: tabFailure })).toHaveCount(0);
  // Studio shows with every stylesheet it asked for loaded, not unstyled.
  await expect.poll(() => page.evaluate(urls => urls.every(url => Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .some(link => link.href === url && link.sheet !== null)), refused)).toBe(true);
});

test('the run actions menu moves by its arrow keys', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.goto(SERVERS.replay + '/sim');
  await expect(page.getByTestId('scenario-figures')).toBeVisible();
  await openTab(page, 'sim');
  await page.getByRole('link', { name: 'Watch your last run again', exact: true }).click();
  await expect(replayStatus(page)).toBeVisible();
  await banner(page).getByRole('button', { name: 'Open run actions menu' }).click();
  const items = banner(page).getByRole('menu').getByRole('menuitem');
  const count = await items.count();
  expect(count).toBeGreaterThan(1);
  await items.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(items.last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('End');
  await expect(items.nth(count - 1)).toBeFocused();
  // Tab leaves the menu, as it leaves the More menu: closed, focus on its key.
  await page.keyboard.press('Tab');
  await expect(banner(page).getByRole('menu')).toHaveCount(0);
  await expect(banner(page).getByRole('button', { name: 'Open run actions menu' })).toBeFocused();
});

test('feature 2: two tabs that retry while one stylesheet still loads', async ({ page }) => {
  await fetchTabsOnPress(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(SIM);
  await expect(start(page)).toBeVisible();
  const assets = '**/assets/*.{js,css}';
  await page.route(assets, route => route.abort());
  for (const tab of ['studio', 'library'] as const) {
    await openTab(page, tab);
    await expect(page.getByRole('status').filter({ hasText: tabFailure })).toBeVisible();
  }
  await page.unroute(assets);
  // The stylesheets answer slowly. Opening a tab that failed retries it, so
  // Library retries while Studio's stylesheet is still on its way.
  await page.route('**/assets/*.css', async route => {
    await new Promise(resolve => setTimeout(resolve, 3_000));
    await route.continue();
  });
  await openTab(page, 'studio');
  await expect(page.getByTestId('tab-loading')).toBeVisible();
  await openTab(page, 'library');
  await expect(libraryHeading(page)).toBeVisible({ timeout: 20_000 });
  await openTab(page, 'studio');
  await expect(page.getByRole('status').filter({ hasText: tabFailure })).toHaveCount(0);
  await expect(page.getByTestId('tab-loading')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole('main', { name: 'Studio', exact: true })).toBeVisible();
});

test('Settings opens where the browser refuses local storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
    });
  });
  await page.goto(SIM + '?tab=settings');
  await expect(storedLine(page, 'runs')).toHaveText('This browser keeps nothing for this site.');
  await expect(clearKeptButton(page)).toHaveCount(0);
  // Clear of the run on screen lets go of the server's run and resets the page all the same.
  await page.route('**/clear', route => route.fulfill({ status: 200, json: { ok: true } }));
  const released = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === '/clear');
  await clearRunOnScreen(page);
  await released;
  await expect(storedNote(page, 'run-on-screen')).toHaveText('Cleared.');
});

test('Watch of a kept run while a started run has sent nothing yet asks first', async ({ page }) => {
  await page.goto(SERVERS.replay + '/sim?tab=library');
  await (await savedPair(page)).click();
  await expect(runStatus(page).getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();
  await keepOnlyInBrowser(page);
  // Start was pressed and the page moved on, and the run's first frame has not come.
  await page.route('**/events', () => undefined);
  await page.evaluate(() => localStorage.setItem('paracosm:launchPending', '1'));
  await page.goto(SERVERS.replay + '/sim?tab=library');
  await expect(keptRows(page).first()).toBeVisible();
  await keptRows(page).first().click();
  await runPanel(page).getByRole('button', { name: 'Watch', exact: true }).click();
  const question = page.getByRole('alertdialog', { name: 'Replace the run on screen with this one?' });
  await expect(question).toBeVisible({ timeout: 10_000 });
  await question.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]tab=library/);
});

test('Delete server data appears once a failed admin read is answered, with Settings open', async ({ page }) => {
  // A token is saved before the page loads, and every admin-config request fails until the server answers again.
  await page.addInitScript(() => localStorage.setItem('paracosm:adminToken', 'e2e-admin-token'));
  let failing = true;
  let asked = 0;
  await page.route('**/admin-config', route => {
    asked += 1;
    return failing ? route.abort() : route.continue();
  });
  await page.goto(SERVERS.admin + '/sim?tab=settings');
  await expect(clearRunButton(page)).toBeVisible();
  await expect.poll(() => asked, 'the page, Settings and the editor each asked').toBeGreaterThanOrEqual(3);
  await expect(deleteServerButton(page)).toHaveCount(0);

  // The server answers again while Settings stays open: no reopen, no menu.
  failing = false;
  await expect(deleteServerButton(page)).toBeVisible({ timeout: 30_000 });
});
