import { expect, test } from '@playwright/test';

/**
 * Pictures of the landing page's first screen at 390 by 844 and 1,440 by 900
 * px in both looks, at 2x, for a pull request's before and after
 * (.github/workflows/landing-first-screen-pictures.yml runs it on the base
 * and on the head). Motion is reduced, so the replay rests on its verdict
 * and the picture holds still. The head also shows the demo video standing
 * in the page with its poster, in the "In your browser" way. Each phase also
 * takes the replay's panel at turn 0, turn 3 and the verdict, stepped on its
 * run line with motion on, so the panel's frames compare at one height.
 */
const phase = process.env.LANDING_CAPTURE;
test.skip(!phase, 'The CI pictures job runs these captures.');

test.use({ deviceScaleFactor: 2 });

// The widths between a phone and the design's 1,440 px, and one past it: turn 2 as it ends.
for (const viewport of [{ width: 320, height: 640 }, { width: 600, height: 900 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  test(`the run at ${viewport.width} by ${viewport.height} px`, async ({ browser }) => {
    test.skip(phase !== 'after', 'The page before the change has no such run.');
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: 'reduce', baseURL: 'http://127.0.0.1:3456' });
    const page = await context.newPage();
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const replay = page.locator('#lp-replay');
    await expect(replay).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
    await replay.locator('.lp-range').focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.waitForTimeout(400);
    await page.locator('.lp-first').screenshot({ path: `test-pictures/landing-first-screen/${phase}/width-${viewport.width}.png` });
    await context.close();
  });
}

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
      if (phase === 'after') {
        // Privacy and Terms are pages of their own: the head's page holds neither.
        await expect(page.locator('#privacy, #terms')).toHaveCount(0);
        // The demo video stands in the page, in the "In your browser" way, with its poster before any press.
        const way = page.locator('#get-started .lp-way').first();
        const video = way.locator('video');
        await video.scrollIntoViewIfNeeded();
        await expect(video).toBeVisible();
        await expect(page.locator('dialog')).toHaveCount(0);
        await page.waitForTimeout(600);
        await way.screenshot({ path: `test-pictures/landing-first-screen/${phase}/${viewport.width}-${look}-demo.png` });
      }
      await context.close();
    });

    // The run on the first screen as a visitor meets it: turn 2 as it ends, a
    // moment of the run playing, and a person's and a tool's card open.
    if (phase === 'after') {
      test(`the run on the first screen at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
        const context = await browser.newContext({ viewport, deviceScaleFactor: 2, baseURL: 'http://127.0.0.1:3456' });
        await context.addInitScript((chosen) => {
          try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the default look */ }
        }, look);
        const page = await context.newPage();
        const shoot = (name: string) => page.screenshot({ path: `test-pictures/landing-first-screen/${phase}/${viewport.width}-${look}-${name}.png` });
        await page.goto('/');
        await page.evaluate(() => document.fonts.ready);
        const replay = page.locator('#lp-replay');
        await expect(replay).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
        await page.waitForTimeout(700);
        await shoot('playing-start');
        await expect(replay.locator('.lp-range')).toHaveValue('2', { timeout: 20_000 });
        await page.waitForTimeout(4_000);
        await shoot('playing-turn2');
        await replay.locator('.lp-range').focus();
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowRight');
        await page.evaluate(() => (document.activeElement as HTMLElement).blur());
        await page.waitForTimeout(300);
        await shoot('turn2');
        await replay.locator('.lp-side-a .lp-person[aria-label^="Dr. Yuki Tanaka"]').hover();
        await page.waitForTimeout(400);
        await shoot('person');
        // The first leader forges at turn 1 of this run, and at turn 2 neither does.
        await replay.locator('.lp-range').press('ArrowLeft');
        await replay.locator('.lp-side-a .lp-forge').first().click();
        await page.waitForTimeout(400);
        await shoot('tool');
        await page.keyboard.press('Escape');
        await replay.locator('.lp-range').press('ArrowRight');
        await replay.locator('.lp-line-item[data-kind="report"] .lp-line-open').first().click();
        await page.waitForTimeout(400);
        await shoot('source');
        await context.close();
      });
    }

    // The replay's panel at turn 0, at turn 3 and at the verdict, stepped on
    // the run line with motion on, as a visitor who stops the replay sees it.
    test(`the replay's panel at turn 0, turn 3 and the verdict at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, baseURL: 'http://127.0.0.1:3456' });
      await context.addInitScript((chosen) => {
        try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the default look */ }
      }, look);
      const page = await context.newPage();
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      const replay = page.locator('#lp-replay');
      await expect(replay).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
      // The panel is taller than a phone's screen, so the picture scrolls
      // through it: the header keeps its place in the page but stops
      // following the scroll, so it never lands inside the picture.
      await page.addStyleTag({ content: '.sh-bar { position: static !important; }' });
      const line = replay.locator('.lp-range');
      for (const [frame, key] of [['turn0', 'Home'], ['turn3', 'ArrowRight'], ['verdict', 'End']] as const) {
        await line.focus();
        if (frame === 'turn3') {
          for (let step = 0; step < 3; step++) await page.keyboard.press(key);
        } else {
          await page.keyboard.press(key);
        }
        await page.waitForTimeout(500);
        await replay.screenshot({ path: `test-pictures/landing-first-screen/${phase}/${viewport.width}-${look}-panel-${frame}.png` });
      }
      await context.close();
    });
  }
}
