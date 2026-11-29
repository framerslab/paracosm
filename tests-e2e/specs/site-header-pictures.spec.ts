/**
 * Pictures of the header over the landing page, the dashboard and the API
 * docs at 390 and 1,440 px in both looks, at 2x, for a pull request's
 * before and after. It runs only when SITE_HEADER_CAPTURE names the phase
 * (`before` or `after`); .github/workflows/site-header-pictures.yml runs it
 * on the base and on the head and keeps the pictures as artifacts.
 */
import { mkdirSync } from 'node:fs';
import { test } from '@playwright/test';

const PHASE = process.env.SITE_HEADER_CAPTURE;
const SITE = 'http://127.0.0.1:3456';
const OUT = 'test-pictures/site-header';
const PAGES = [['landing', '/'], ['dashboard', '/sim'], ['docs', '/docs']] as const;

test.skip(!PHASE, 'set SITE_HEADER_CAPTURE to before or after');

for (const [name, path] of PAGES) {
  for (const width of [390, 1440]) {
    for (const look of ['dark', 'light'] as const) {
      test(`the header over ${name} at ${width} px, ${look}`, async ({ browser }) => {
        const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, colorScheme: look, reducedMotion: 'reduce' });
        await context.addInitScript((chosen) => {
          try {
            localStorage.setItem('paracosm-theme', chosen);
            localStorage.setItem('tsd-theme', chosen);
          } catch { /* the page keeps its default look */ }
        }, look);
        try {
          const page = await context.newPage();
          await page.goto(SITE + path);
          if (path === '/sim') await page.locator('#root header').first().waitFor({ timeout: 20_000 });
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await page.waitForTimeout(1_000);
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({ path: `${OUT}/${PHASE}-${name}-${width}-${look}.png`, clip: { x: 0, y: 0, width, height: width < 600 ? 240 : 180 } });
        } finally {
          await context.close();
        }
      });
    }
  }
}
