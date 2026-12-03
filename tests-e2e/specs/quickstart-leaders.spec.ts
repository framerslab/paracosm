import { expect, test, type Page } from '@playwright/test';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { SERVERS, waitForRunConnection } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These tests use the hosted demo fixture.');
test.use({ deviceScaleFactor: 2 });

const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const brief = 'Two research leads must decide how to release a new model while its readiness checks are incomplete. '.repeat(3);
const pictures = !!process.env.QUICKSTART_LEADERS_PICTURES;

async function openRun(page: Page, viewport: typeof phone, look: 'dark' | 'light') {
  await page.setViewportSize(viewport);
  await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
  await page.addInitScript(theme => {
    localStorage.setItem('paracosm-theme', theme);
    sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-test"}');
  }, look);
  await page.goto(SERVERS.demo + '/sim');
  await page.waitForFunction(theme => document.documentElement.classList.contains('light') === (theme === 'light'), look);
  const consent = page.getByRole('region', { name: 'Analytics choices' });
  await consent.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => undefined);
  if (await consent.isVisible()) await consent.getByRole('button', { name: 'Reject all' }).click();

  const form = page.getByTestId('write-your-own');
  await form.locator('[data-quickstart-seed]').fill(brief);
  return form;
}

for (const viewport of [phone, desktop]) {
  for (const look of ['light', 'dark'] as const) {
    test('the brief uses the shared leader count on ' + viewport.width + ' in ' + look, async ({ page }) => {
      test.skip(!pictures && (viewport !== phone || look !== 'light'), 'The pictures job covers the other viewports and looks.');
      const form = await openRun(page, viewport, look);
      await expect(form.getByRole('slider')).toHaveCount(0);
      await expect(form.getByRole('button', { name: 'Compile', exact: true })).toBeEnabled();
      const leaders = page.getByTestId('run-size').getByRole('spinbutton');
      await expect(leaders).toHaveValue('2');
      await leaders.press('Home');
      await leaders.press('ArrowDown');
      await expect(leaders).toHaveValue('2');

      if (pictures) {
        await form.scrollIntoViewIfNeeded();
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({
          path: 'test-pictures/quickstart-leaders/' + viewport.width + '-' + look + '-write-your-own.png',
          animations: 'disabled',
        });
      }
    });
  }
}

test('the Digital twin tab\'s hint is at least 15 px on a phone', async ({ page }) => {
  await openRun(page, phone, 'light');
  // The twin card sits on Run's Digital twin tab, beside Simulation.
  await page.getByRole('tab', { name: /^Digital twin/ }).click();

  const hint = page.getByText(/^Define a subject \(patient, market segment/);
  await expect(hint).toBeVisible();
  expect(await hint.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(15);
});

test('a written scenario compiles without starting and can then be read or loaded', async ({ page }) => {
  const form = await openRun(page, desktop, 'dark');
  await waitForRunConnection(page);
  const scenario = marsScenario;
  await page.route('**/api/quickstart/compile-from-seed', route =>
    route.fulfill({ json: { status: 'done', jobId: 'written-world', scenario } }));
  const requests: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/setup') requests.push(request.url());
  });
  await form.getByRole('button', { name: 'Compile', exact: true }).click();
  const result = form.getByRole('region', { name: 'Compiled scenario' });
  await expect(result.getByRole('button', { name: 'Read it' })).toBeVisible();
  await expect(result.getByRole('button', { name: 'Load it' })).toBeVisible();
  expect(requests).toEqual([]);

  if (pictures) {
    await result.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.screenshot({
      path: 'test-pictures/quickstart-leaders/1440-dark-results.png',
      animations: 'disabled',
    });
  }
});
