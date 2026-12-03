import { expect, test } from '@playwright/test';

/**
 * Pictures of the landing page's first screen at 390 by 844 and 1,440 by 900
 * px in both looks, at 2x, for a pull request's before and after
 * (.github/workflows/landing-first-screen-pictures.yml runs it on the base
 * and on the head). Motion is reduced, so the replay rests on its verdict
 * and the picture holds still. The head also shows both legal disclosures
 * closed at desktop width.
 */
const phase = process.env.LANDING_CAPTURE;
test.skip(!phase, 'The CI pictures job runs these captures.');

test.use({ deviceScaleFactor: 2 });

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  for (const look of ['dark', 'light'] as const) {
    test(`the first screen at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce', baseURL: 'http://127.0.0.1:3456' });
      await context.addInitScript((chosen) => {
        try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the default look */ }
      }, look);
      const page = await context.newPage();
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const replay = page.locator('#lp-replay');
      if (await replay.count()) await expect(replay).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: `test-pictures/landing-first-screen/${phase}/${viewport.width}-${look}.png` });
      if (phase === 'after' && viewport.width === 1440) {
        for (const id of ['privacy', 'terms']) {
          await expect(page.locator(`#${id} details`)).toHaveJSProperty('open', false);
        }
        await page.locator('#privacy').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
        await expect(page.locator('#terms summary')).toBeInViewport({ ratio: 1 });
        await page.screenshot({ path: `test-pictures/landing-first-screen/${phase}/1440-${look}-legal.png` });
      }
      if (phase === 'after') {
        await page.getByRole('button', { name: /^Watch the .+ demo$/ }).click();
        const dialog = page.getByRole('dialog', { name: 'Paracosm demo' });
        await expect(dialog).toBeVisible();
        const bounds = await dialog.boundingBox();
        if (!bounds) throw new Error('The open dialog has no bounds.');
        expect(bounds.x + bounds.width / 2).toBeCloseTo(viewport.width / 2, 0);
        expect(bounds.y + bounds.height / 2).toBeCloseTo(viewport.height / 2, 0);
        await page.screenshot({ path: `test-pictures/landing-first-screen/${phase}/${viewport.width}-${look}-demo.png` });
      }
      await context.close();
    });
  }
}
