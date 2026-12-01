/**
 * Pictures of the header over the landing page, the dashboard and the API
 * docs at 390 and 1,440 px in both looks, at 2x, for a pull request's
 * before and after; the landing page at 390 px with no look saved and the
 * system's look light; the docs' foot at 320 and 390 px; and the header at
 * 320 px over the landing page, the docs and the dashboard with a run open,
 * with MORE open over that run. It runs only when SITE_HEADER_CAPTURE names the phase
 * (`before` or `after`); .github/workflows/site-header-pictures.yml runs it
 * on the base and on the head and keeps the pictures as artifacts.
 */
import { mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { pressStart } from '../support/start-run.js';

const PHASE = process.env.SITE_HEADER_CAPTURE;
const SITE = 'http://127.0.0.1:3456';
const OUT = 'test-pictures/site-header';
const PAGES = [['landing', '/'], ['dashboard', '/sim'], ['docs', '/docs']] as const;
/** The hosted demo's server with a stub runner, where a picture opens a run. */
const DEMO = 'http://127.0.0.1:3470';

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

test('the landing page at 390 px with no look saved and the system\'s look light', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light', reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto(SITE + '/');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(1_000);
    mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: `${OUT}/${PHASE}-landing-390-system-light.png` });
  } finally {
    await context.close();
  }
});

for (const width of [320, 390]) {
  test(`the docs' foot at ${width} px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.goto(SITE + '/docs');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(1_000);
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: `${OUT}/${PHASE}-docs-foot-${width}.png` });
    } finally {
      await context.close();
    }
  });
}

for (const [name, path] of PAGES) {
  test(`the header over ${name} at 320 px${path === '/sim' ? ' with a run open' : ''}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 320, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark', reducedMotion: 'reduce',
      extraHTTPHeaders: { 'x-real-ip': `192.0.2.${170 + test.info().retry}` },
    });
    try {
      const page = await context.newPage();
      if (path === '/sim') {
        await page.goto(DEMO + '/sim');
        await pressStart(page);
        await expect(page.locator('#root .sh-bar #run-actions-key')).toBeVisible({ timeout: 20_000 });
      } else {
        await page.goto(SITE + path);
      }
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(1_000);
      mkdirSync(OUT, { recursive: true });
      const file = path === '/sim' ? 'dashboard-run' : name;
      await page.screenshot({ path: `${OUT}/${PHASE}-${file}-320-dark.png`, clip: { x: 0, y: 0, width: 320, height: 240 } });
      if (path === '/sim') {
        await page.locator('#root .sh-bar .sh-more').click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${OUT}/${PHASE}-dashboard-run-more-320-dark.png` });
      }
    } finally {
      if (path === '/sim') await context.request.post(DEMO + '/clear').catch(() => undefined);
      await context.close();
    }
  });
}
