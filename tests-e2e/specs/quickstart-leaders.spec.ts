import { expect, test, type Page } from '@playwright/test';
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
    test('the written-scenario slider starts and stops at two on ' + viewport.width + ' in ' + look, async ({ page }) => {
      test.skip(!pictures && (viewport !== phone || look !== 'light'), 'The pictures job covers the other viewports and looks.');
      const form = await openRun(page, viewport, look);
      const slider = form.getByRole('slider', { name: 'Number of parallel actors to run' });
      await expect(slider).toHaveValue('2');
      await slider.press('Home');
      await slider.press('ArrowLeft');
      await expect(slider).toHaveValue('2');
      await expect(slider).toHaveAttribute('min', '2');
      await expect(form.getByRole('button', { name: /^Generate \+ Run 2 Actors\b/ })).toBeEnabled();
      await expect(form.getByRole('button', { name: /^Generate \+ Run 1 Actor\b/ })).toHaveCount(0);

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

test('a finished written scenario offers downloads, sharing and forking without Swap', async ({ page }) => {
  const switched = await page.request.post(SERVERS.demo + '/scenario/switch', { data: { id: 'atlas-lab' } });
  expect(switched.ok()).toBe(true);
  try {
    const form = await openRun(page, desktop, 'dark');
    await waitForRunConnection(page);
    const response = await page.request.get(SERVERS.demo + '/scenario');
    expect(response.ok()).toBe(true);
    const scenario = await response.json();
    expect(scenario.id).toBe('atlas-lab');
    const preset = scenario.presets[0];
    const actors = (preset.leaders ?? preset.actors).slice(0, 2);

    await page.route('**/api/quickstart/compile-from-seed', route =>
      route.fulfill({ json: { status: 'done', jobId: 'atlas-lab-compile', scenario } }));
    await page.route('**/api/quickstart/ground-scenario', route =>
      route.fulfill({ json: { skipped: true, reason: 'not configured' } }));
    await page.route('**/api/quickstart/generate-actors', route =>
      route.fulfill({ json: { actors } }));
    await page.route('**/setup', async route => {
      // Let the Atlas Lab fixture run through the real server and stream.
      // Stay on Run so Quickstart handles its completed results in place.
      const setup = await route.fetch();
      const { redirect, ...body } = await setup.json();
      expect(setup.ok()).toBe(true);
      expect(redirect).toBeTruthy();
      await route.fulfill({ response: setup, json: body });
    });

    await form.getByRole('button', { name: /^Generate \+ Run/ }).click();
    const results = page.getByRole('region', { name: 'Quickstart results' });
    await expect(results.getByRole('article')).toHaveCount(2);
    await expect(results.getByRole('button', { name: /^Swap\b/ })).toHaveCount(0);
    await expect(results.getByRole('button', { name: /^Fork in Branches/ })).toHaveCount(2);
    await expect(results.getByRole('button', { name: 'Copy viz share link' })).toHaveCount(2);

    if (pictures) {
      await results.scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({
        path: 'test-pictures/quickstart-leaders/1440-dark-results.png',
        animations: 'disabled',
      });
    }
  } finally {
    await page.request.post(SERVERS.demo + '/clear').catch(() => undefined);
  }
});
