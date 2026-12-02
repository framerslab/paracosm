import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

/**
 * Pictures of the whole landing page, top to foot, at 390 by 844 and 1,440
 * by 900 px in both looks, for a pull request's before and after
 * (.github/workflows/landing-first-screen-pictures.yml runs it on the base
 * and on the head). Motion is reduced and every fold rests as a visitor
 * meets it. Beside each picture it writes the page's height in CSS pixels,
 * which the workflow's height job holds the head to: no taller than the base.
 * The pictures are 1x: a whole page at 2x passes the browser's largest
 * picture.
 */
const phase = process.env.LANDING_CAPTURE;
test.skip(!phase, 'The CI pictures job runs these captures.');

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  for (const look of ['dark', 'light'] as const) {
    test(`the whole page at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce', baseURL: 'http://127.0.0.1:3456' });
      await context.addInitScript((chosen) => {
        try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the default look */ }
      }, look);
      const page = await context.newPage();
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const replay = page.locator('#lp-replay');
      if (await replay.count()) await expect(replay).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
      // Scroll through once, so anything that shows on reaching the view has shown, then back to the top.
      await page.evaluate(async () => {
        const step = window.innerHeight;
        for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
          window.scrollTo(0, y);
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(1800);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      const dir = `test-pictures/landing-full-page/${phase}`;
      mkdirSync(dir, { recursive: true });
      writeFileSync(`${dir}/${viewport.width}-${look}.json`, JSON.stringify({ width: viewport.width, look, height }));
      await page.screenshot({ path: `${dir}/${viewport.width}-${look}.png`, fullPage: true });
      await context.close();
    });
  }
}

/**
 * Parts below the first screen at 2x, beside the whole page: the opened
 * comparison at 1,440 by 900 px, the "In your browser" way at 320 px and the
 * foot at 390 and 1,440 px, in both looks.
 */
const PARTS = [
  { name: 'compare-1440', viewport: { width: 1440, height: 900 }, part: 'details#compare', open: true },
  { name: 'browser-row-320', viewport: { width: 320, height: 700 }, part: '#get-started .lp-way:first-child', open: false },
  { name: 'foot-390', viewport: { width: 390, height: 844 }, part: 'footer[role="contentinfo"]', open: false },
  { name: 'foot-1440', viewport: { width: 1440, height: 900 }, part: 'footer[role="contentinfo"]', open: false },
] as const;

for (const { name, viewport, part, open } of PARTS) {
  for (const look of ['dark', 'light'] as const) {
    test(`the part ${name} in the ${look} look`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce', baseURL: 'http://127.0.0.1:3456' });
      await context.addInitScript((chosen) => {
        try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the default look */ }
      }, look);
      const page = await context.newPage();
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const target = page.locator(part).first();
      if (open) await target.evaluate((fold) => { (fold as HTMLDetailsElement).open = true; });
      await target.scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      const dir = `test-pictures/landing-full-page/${phase}`;
      mkdirSync(dir, { recursive: true });
      await target.screenshot({ path: `${dir}/${name}-${look}.png` });
      await context.close();
    });
  }
}
