/**
 * A saved run in Library opens its replay from the server that stores it, and
 * Leave the replay returns to the empty Watch.
 *
 * The server is the real one over HTTP (tests-e2e/support/shared-run-server.ts):
 * one finished Mars Genesis pair run is stored as a session, its two leaders
 * forge tools, so the Watch's evidence bar shows once the replay ends.
 *
 * - Leave the replay drops every part of the saved run the Watch showed: the
 *   page reads "No run yet." as a fresh /sim?tab=sim does, with none of the
 *   run's leaders, evidence bar, Re-run key or Complete status left, the
 *   address is /sim?tab=sim, and Back returns to the replay.
 * - The evidence bar's words read at 15 px or more and at 7:1 or more in both
 *   looks, and its keys stand on one row.
 */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { openDemoReplay, runReplayLink, waitForRunCompletion } from '../../scripts/remotion/demo-controls.mjs';
import { openTab } from '../support/frame.js';
import { failures, measureText, saidOf, settle } from '../support/readability.js';
import { openRun, runPanel } from '../support/library.js';
import { savedRunLine } from '../support/saved-run-line.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored run lives on a local server of its own.');

const SERVER = 'http://127.0.0.1:3462';
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;
const LOOKS = ['light', 'dark'] as const;
const PICTURES = 'test-pictures/watch-leave-replay';

test.use({ baseURL: SERVER });

async function savedRunId(page: Page): Promise<string> {
  const res = await page.request.get(`${SERVER}/sessions`);
  expect(res.ok()).toBe(true);
  const { sessions } = await res.json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  return sessions[0].id;
}

async function openLook(browser: Browser, size: { width: number; height: number }, look: 'light' | 'dark'): Promise<Page> {
  const context = await browser.newContext({
    baseURL: SERVER, viewport: size, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce',
  });
  await context.addInitScript((theme) => { window.localStorage.setItem('paracosm-theme', theme); }, look);
  return context.newPage();
}

test('a saved run picked in Library opens its replay', async ({ page }) => {
  const id = await savedRunId(page);

  await page.goto('/sim?tab=sim');
  await openTab(page, 'library');
  await openRun(page, /Aria Chen/);
  await runPanel(page).getByRole('link', { name: 'Watch', exact: true }).click();

  await page.waitForURL(url => url.searchParams.get('replay') === id);
  expect(new URL(page.url()).searchParams.get('tab')).toBe('sim');
  await expect(page.getByRole('status').filter({ hasText: /^Watching a saved run/i })).toBeVisible();
});

test('the demo can fall back to the saved Mars run offered on Run', async ({ page }) => {
  const id = await savedRunId(page);
  await page.goto('/sim');
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  const replay = runReplayLink(page);
  await expect(replay).toHaveAccessibleName('Replay last run: Mars Genesis');
  await openDemoReplay(page);
  await page.waitForURL(url => url.searchParams.get('replay') === id);
});

test('the demo can open the saved Mars replay directly from Reports', async ({ page }) => {
  const id = await savedRunId(page);
  await page.goto('/sim');
  await openTab(page, 'reports');
  await openDemoReplay(page, `${SERVER}/sim?replay=${encodeURIComponent(id)}&tab=sim`);
  await expect(page.getByRole('status').filter({ hasText: /^Watching a saved run/i })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('replay')).toBe(id);
});

test('a zero recording cap lets the demo continue to the saved Mars replay', async ({ page }) => {
  test.setTimeout(15_000);
  const id = await savedRunId(page);
  await page.goto('/sim');
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  await expect(runReplayLink(page)).toBeVisible();
  await waitForRunCompletion(page, 0);
  await openDemoReplay(page);
  await page.waitForURL(url => url.searchParams.get('replay') === id);
});

test('the demo can find the saved Mars replay from populated Reports without a direct link', async ({ page }) => {
  const id = await savedRunId(page);
  await page.goto(`/sim?replay=${encodeURIComponent(id)}&tab=sim`);
  await expect(page.getByRole('slider', { name: 'Run line' })).toBeVisible();
  await openTab(page, 'reports');
  await expect(page.getByRole('navigation', { name: 'Report sections' })).toBeVisible();
  await expect(runReplayLink(page)).toHaveCount(0);

  await openDemoReplay(page);
  await page.waitForURL(url => url.searchParams.get('replay') === id && url.searchParams.get('tab') === 'sim');
  await expect(page.getByRole('slider', { name: 'Run line' })).toBeVisible();
});

for (const look of LOOKS) {
  for (const size of SIZES) {
    test(`Leave the replay returns to the empty Watch, and the evidence bar reads, at ${size.width}px in ${look}`, async ({ browser }) => {
      test.setTimeout(90_000);
      const page = await openLook(browser, size, look);
      try {
        const id = await savedRunId(page);
        await page.goto(`/sim?replay=${encodeURIComponent(id)}&tab=sim&watchTurn=end`);
        const reject = page.getByRole('button', { name: 'Reject all', exact: true });
        if (await reject.isVisible()) await reject.click();

        // The replay plays to its end: the run line stands on the verdict and the run is Complete.
        const line = page.getByRole('slider', { name: 'Run line' });
        await expect(line).toHaveAttribute('aria-valuetext', 'Verdict', { timeout: 30_000 });
        await expect(page.getByRole('status', { name: /^Simulation status: Complete\./ })).toBeVisible();
        const evidence = page.getByRole('region', { name: 'Simulation evidence' });
        await expect(evidence).toBeVisible();
        // Run again stands in the header's run actions menu.
        const actions = page.getByRole('button', { name: 'Open run actions menu' });
        await actions.click();
        await expect(page.getByRole('menuitem', { name: /Run again with seed\+1/ })).toBeVisible();
        await page.keyboard.press('Escape');

        await test.step('the evidence bar meets the type floor and keeps its keys on one row', async () => {
          await settle(evidence);
          const words = (await measureText(page, evidence, { unroundedContrast: true }))
            .filter(word => /[\p{L}\p{N}]/u.test(word.text));
          expect.soft(words.length, 'words measured in the evidence bar').toBeGreaterThan(0);
          expect.soft(failures(words).map(saidOf), `${look}, ${size.width}px, evidence bar`).toEqual([]);
          const rows = await evidence.evaluate((bar) => {
            const keys = Array.from(bar.querySelectorAll('button'))
              .map(key => key.getBoundingClientRect())
              .filter(box => box.width > 0 && box.height > 0);
            const lowestTop = Math.max(...keys.map(box => box.top));
            const highestBottom = Math.min(...keys.map(box => box.bottom));
            return { keys: keys.length, oneRow: lowestTop < highestBottom };
          });
          expect.soft(rows.keys, 'keys in the evidence bar').toBeGreaterThan(0);
          expect.soft(rows.oneRow, 'the evidence keys stand on one row').toBe(true);
          await page.screenshot({ path: `${PICTURES}/replay-end-${size.width}-${look}.png`, animations: 'disabled' });
          await evidence.screenshot({ path: `${PICTURES}/evidence-bar-${size.width}-${look}.png`, animations: 'disabled' });
        });

        await page.getByRole('button', { name: 'Leave the replay' }).click();

        // The empty Watch, as a fresh /sim?tab=sim shows it, and nothing of the saved run.
        await expect(page.getByRole('heading', { name: 'No run yet.', exact: true })).toBeVisible({ timeout: 5_000 });
        await expect(evidence).toHaveCount(0);
        await expect(page.getByRole('button', { name: /Run again/ })).toHaveCount(0);
        await expect(page.getByRole('status', { name: /^Simulation status:/ })).toHaveCount(0);
        await expect(page.getByText('Complete', { exact: true }).filter({ visible: true })).toHaveCount(0);
        await expect(page.getByText(/Aria Chen|Dietrich Voss/).filter({ visible: true })).toHaveCount(0);
        await expect(page.getByRole('status').filter({ hasText: /^Watching a saved run/i })).toHaveCount(0);
        const left = new URL(page.url());
        expect(left.pathname).toBe('/sim');
        expect(left.search).toBe('?tab=sim');
        await page.screenshot({ path: `${PICTURES}/after-leave-${size.width}-${look}.png`, animations: 'disabled' });

        // Back returns to the replay.
        await page.goBack();
        await page.waitForURL(url => url.searchParams.get('replay') === id);
        await expect(savedRunLine(page)).toBeVisible();
        await expect(line).toHaveAttribute('aria-valuetext', 'Verdict', { timeout: 30_000 });
      } finally {
        await page.context().close();
      }
    });
  }
}
