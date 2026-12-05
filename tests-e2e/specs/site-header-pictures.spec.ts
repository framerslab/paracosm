/**
 * Pictures of the header over the landing page, the dashboard (on Run, and
 * on Settings and Studio) and the API docs at 390 and 1,440 px in both
 * looks, at 2x, for a pull request's before and after; the header over the
 * landing page with More open at 390, 768 and 1,440 px in both looks; the
 * landing page at 390 px with no look saved and the
 * system's look light; the docs' foot at 320 and 390 px; and the header at
 * 320 px over the landing page, the docs and the dashboard with a run open,
 * with MORE open over that run; the dashboard with a run open at 390 and
 * 1,440 px in both looks, at the top (the run's head under the header) and
 * at the foot (the run status line); and a landing page code sample at rest
 * and pointed at, for its Copy key. It runs only when SITE_HEADER_CAPTURE names the phase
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
/** Two more dashboard tabs, whose header is pictured beside Run's. */
const MORE_TABS = [['dashboard-settings', '/sim?tab=settings'], ['dashboard-studio', '/sim?tab=studio']] as const;
/** The hosted demo's server with a stub runner, where a picture opens a run. */
const DEMO = 'http://127.0.0.1:3470';

test.skip(!PHASE, 'set SITE_HEADER_CAPTURE to before or after');

for (const [name, path] of [...PAGES, ...MORE_TABS]) {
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
          if (path.startsWith('/sim')) await page.locator('#root header').first().waitFor({ timeout: 20_000 });
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await page.waitForTimeout(1_000);
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({ path: `${OUT}/${PHASE}-${name}-${width}-${look}.png`, clip: { x: 0, y: 0, width, height: width < 600 ? 240 : 180 } });
          if (path === '/' || path === '/sim') {
            await page.getByRole('contentinfo').screenshot({
              path: `${OUT}/${PHASE}-${name}-foot-${width}-${look}.png`,
              animations: 'disabled',
            });
          }
        } finally {
          await context.close();
        }
      });
    }
  }
}

// The header with More open over the landing page: the row's keys and the
// menu under it, the keys the row does not show above More's own rows.
for (const width of [390, 768, 1440]) {
  for (const look of ['dark', 'light'] as const) {
    test(`the header with More open over the landing page at ${width} px, ${look}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, colorScheme: look, reducedMotion: 'reduce' });
      await context.addInitScript((chosen) => {
        try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the page keeps its default look */ }
      }, look);
      try {
        const page = await context.newPage();
        await page.goto(SITE + '/');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(1_000);
        await page.locator('.sh-bar .sh-more').click();
        await expect(page.locator('#sh-menu')).toBeVisible();
        await page.waitForTimeout(500);
        mkdirSync(OUT, { recursive: true });
        await page.screenshot({ path: `${OUT}/${PHASE}-landing-more-${width}-${look}.png` });
      } finally {
        await context.close();
      }
    });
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
        await expect(page.locator('#root .sh-bar #run-actions-key')).toBeAttached({ timeout: 20_000 });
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

// The dashboard with a run open: the run's head under the header, and the
// foot of the page with the run status line, once the run has ended so the
// before and the after picture show the same state. The stub run plays until
// it is stopped, so the test stops it and waits for the ended status; a run
// that does not end fails the test rather than giving a picture of it running.
for (const [index, [width, look]] of ([[390, 'dark'], [390, 'light'], [1440, 'dark'], [1440, 'light']] as const).entries()) {
  test(`the dashboard with a run open at ${width} px, ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: look, reducedMotion: 'reduce',
      // An address of its own on each attempt, since an attempt spends its day's run.
      extraHTTPHeaders: { 'x-real-ip': `192.0.2.${174 + index * 3 + test.info().retry}` },
    });
    await context.addInitScript((chosen) => {
      try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the page keeps its default look */ }
    }, look);
    try {
      const page = await context.newPage();
      await page.goto(DEMO + '/sim');
      await pressStart(page);
      await expect(page.locator('#root .sh-bar #run-actions-key')).toBeVisible({ timeout: 20_000 });
      // The analytics choices bar stands over the foot of the page: answer it, so the run status line shows.
      await page.getByRole('region', { name: 'Analytics choices' }).getByRole('button', { name: 'Reject all', exact: true })
        .click({ timeout: 5_000 }).catch(() => undefined);
      // Stop the run from its head, unless it has ended already, and require the ended status.
      const ended = page.getByRole('status', { name: /^Simulation status: (Complete|Interrupted)/ });
      const stop = page.locator('#watch-stop-key');
      await expect(stop.or(ended).first()).toBeAttached({ timeout: 20_000 });
      if (await stop.isVisible()) {
        await stop.click();
        await page.locator('#tabpanel-sim section[aria-label="Run"]').getByRole('button', { name: 'Stop the run', exact: true }).click();
      }
      await expect(ended, 'the run has ended before the pictures').toBeAttached({ timeout: 30_000 });
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.waitForTimeout(1_000);
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: `${OUT}/${PHASE}-dashboard-run-${width}-${look}-top.png` });
      await page.evaluate(() => {
        const scroller = document.querySelector('main#main-content')?.parentElement;
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/${PHASE}-dashboard-run-${width}-${look}-foot.png` });
    } finally {
      await context.request.post(DEMO + '/clear').catch(() => undefined);
      await context.close();
    }
  });
}

// A landing page code sample at rest, the pointer away from it, and pointed at.
for (const width of [390, 1440]) {
  test(`a landing page code sample at rest and pointed at, ${width} px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      await page.goto(SITE + '/');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const sample = page.locator('#example-quickstart .lp-code').first();
      await sample.scrollIntoViewIfNeeded();
      await page.mouse.move(1, 899);
      await page.waitForTimeout(500);
      mkdirSync(OUT, { recursive: true });
      await sample.screenshot({ path: `${OUT}/${PHASE}-landing-code-${width}-rest.png` });
      await sample.hover();
      await page.waitForTimeout(300);
      await sample.screenshot({ path: `${OUT}/${PHASE}-landing-code-${width}-pointed-at.png` });
    } finally {
      await context.close();
    }
  });
}

for (const width of [390, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test(`the small pages at ${width} px, ${look}`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 900 },
        colorScheme: look,
        deviceScaleFactor: 2,
        reducedMotion: 'reduce',
      });
      await context.addInitScript(chosen => localStorage.setItem('paracosm-theme', chosen), look);
      try {
        const page = await context.newPage();
        for (const [name, path] of [
          ['about', '/about'], ['faq', '/faq'], ['contact', '/contact'], ['docs', '/docs'],
          ['not-found', '/no-such-small-page'], ['unsubscribe', '/unsubscribe?t=aaaa'],
          // The Privacy and Terms pages exist on the head alone: the base answers 404 at both addresses.
          ...(PHASE === 'after' ? [['privacy', '/privacy'], ['terms', '/terms']] : []),
        ]) {
          const response = await page.goto(SITE + path);
          expect(response?.status()).toBe(name === 'not-found' || name === 'unsubscribe' ? 404 : 200);
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          mkdirSync(OUT, { recursive: true });
          await page.screenshot({ path: `${OUT}/${PHASE}-small-${name}-${width}-${look}.png` });
          if (await page.getByRole('contentinfo').count() === 1) {
            await page.getByRole('contentinfo').screenshot({ path: `${OUT}/${PHASE}-small-${name}-foot-${width}-${look}.png` });
          }
        }
      } finally {
        await context.close();
      }
    });
  }
}
