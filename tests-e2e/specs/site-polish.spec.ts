/**
 * The site's polish, on the real pages the server sends.
 *
 * - Copy on the API docs' code samples stays hidden until its block is
 *   pointed at or holds focus, and a hidden Copy takes no press.
 * - The one header: the gap after the logotype is the same on the landing
 *   page, the dashboard and the docs at every width, one step of the spacing
 *   scale above the row's own gap from 600 px; About, Features and FAQ stand
 *   in the row or under MORE on every page, once each: About and FAQ open
 *   their pages and Features its section of the landing page; the GitHub key stands in the row at every width and opens the
 *   repository; the visitor's key status reads as a key and opens Settings
 *   on the key field.
 * - The dashboard with a run open, at 390 and 1,440 px in both looks: the
 *   run's head takes the header row's side insets, the page and the panels
 *   that scroll on their own carry thin scrollbars, nothing scrolls sideways
 *   but a one-row scroller whose arrow keys stand beside it, and the run
 *   status at the foot is one line no more than 44 px high at 320, 390 and
 *   1,440 px.
 * - The run status keeps the status, the progress track and every figure it
 *   shows whole inside its line at 320, 390 and 1,440 px, letting the cost
 *   and then the secondary figures go first, and grows with text enlarged to
 *   200 percent so nothing in it is cut.
 * - A cohort run's distribution charts fit the Watch body at 320 and 390 px,
 *   and nothing in that body lies past its edge.
 *
 * It opens the API docs the TypeDoc step builds, so CI runs it after that
 * step. The state when today's free run is spent offers Settings' key form
 * through its own link, which settings-key-field.spec.ts opens on the field.
 * The stub run of the demo server plays until it is stopped, so the run
 * status is read while it reads Running.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openTab, scaleText, SERVERS } from '../support/frame.js';
import { pressStart } from '../support/start-run.js';

const SITE = SERVERS.dashboard;
const GITHUB = 'https://github.com/framerslab/paracosm';
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];
/** The API docs' first page, the package's README, which holds code samples; /docs opens the module index, which holds none. */
const DOCS_WITH_CODE = '/docs/index.html';

const PAGES = [
  { name: 'the landing page', path: '/', bar: '.sh-bar' },
  { name: 'the dashboard', path: '/sim', bar: '#root .sh-bar' },
  { name: 'the API docs', path: '/docs', bar: '.sh-bar' },
] as const;
type Site = typeof PAGES[number];

/** The row's keys after its tabs and where each leads: About and FAQ their pages, Features the landing page's section. */
const SECTIONS = [
  { label: 'About', path: '/about', hash: '' },
  { label: 'Features', path: '/', hash: '#features' },
  { label: 'FAQ', path: '/faq', hash: '' },
] as const;

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

async function openSite(browser: Browser, site: Site, width: number, look: Look = 'dark') {
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: look, reducedMotion: 'reduce' });
  await context.addInitScript((chosen) => {
    try { localStorage.setItem('paracosm-theme', chosen); } catch { /* a page without storage keeps the default */ }
  }, look);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(`${site.path}: ${error.message}`));
  await page.goto(SITE + site.path);
  await expect(page.locator(site.bar + '[data-measured]')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator(site.bar + ' .sh-status:not([data-empty])')).toHaveCount(1, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(page);
  return { page, errors, context };
}

test.describe('Copy on the API docs', () => {
  test('Copy shows on hover or focus of its block, takes no press while hidden, and shows on a tap of the block', async ({ browser }) => {
    const desk = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      const page = await desk.newPage();
      await page.goto(SITE + DOCS_WITH_CODE);
      const block = page.locator('pre:has(> button)').first();
      await block.scrollIntoViewIfNeeded();
      const copy = block.locator('> button');
      await page.mouse.move(1, 1);
      await expect(copy).toHaveCSS('opacity', '0');
      await expect(copy, 'a hidden Copy takes no press').toHaveCSS('pointer-events', 'none');
      await block.hover();
      await expect(copy).toHaveCSS('opacity', '1');
      await expect(copy).toHaveCSS('pointer-events', 'auto');
      await page.mouse.move(1, 1);
      await expect(copy).toHaveCSS('opacity', '0');
      await block.focus();
      await expect(block, 'the block takes focus').toBeFocused();
      await expect(copy).toHaveCSS('opacity', '1');
      await page.keyboard.press('Tab');
      await expect(copy, 'Copy stays in the tab order').toBeFocused();
      await expect(copy).toHaveCSS('opacity', '1');
    } finally {
      await desk.close();
    }
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    try {
      const page = await phone.newPage();
      await page.goto(SITE + DOCS_WITH_CODE);
      const block = page.locator('pre:has(> button)').first();
      await block.scrollIntoViewIfNeeded();
      const copy = block.locator('> button');
      await expect(copy).toHaveCSS('opacity', '0');
      const box = (await block.boundingBox())!;
      await page.touchscreen.tap(box.x + 12, box.y + box.height - 8);
      await expect(copy, 'a tap on the block shows Copy').toHaveCSS('opacity', '1');
      await expect(copy).toHaveCSS('pointer-events', 'auto');
    } finally {
      await phone.close();
    }
  });
});

test.describe('the one header', () => {
  test('the gap after the logotype is the same on the three pages at every width, 16 px from 600 px', async ({ browser }) => {
    test.setTimeout(120_000);
    const opened = [];
    for (const site of PAGES) opened.push({ site, ...(await openSite(browser, site, 1440)) });
    try {
      for (const width of [320, 390, 768, 1440]) {
        const gaps: number[] = [];
        for (const { page, site } of opened) {
          await page.setViewportSize({ width, height: 844 });
          await settle(page);
          await settle(page);
          gaps.push(await page.locator(site.bar).evaluate((bar) => {
            const home = bar.querySelector('.sh-home')!.getBoundingClientRect();
            const first = Array.from(bar.querySelectorAll('.sh-keys > *')).find(key => key.getClientRects().length > 0)!;
            return Math.round(first.getBoundingClientRect().left - home.right);
          }));
        }
        expect(gaps[1], `the dashboard's gap at ${width} px`).toBe(gaps[0]);
        expect(gaps[2], `the docs' gap at ${width} px`).toBe(gaps[0]);
        if (width >= 600) expect(gaps[0], `one spacing step above the row's 8 px at ${width} px`).toBe(16);
      }
      for (const { errors } of opened) expect(errors).toEqual([]);
    } finally {
      for (const { context } of opened) await context.close();
    }
  });

  for (const width of [390, 1440] as const) {
    test(`About, Features and FAQ stand in the header or under MORE on every page at ${width} px, in that order`, async ({ browser }) => {
      test.setTimeout(120_000);
      for (const site of PAGES) {
        const { page, errors, context } = await openSite(browser, site, width);
        try {
          const bar = page.locator(site.bar);
          const rowLabels = await bar.locator('.sh-keys > .sh-key').evaluateAll(keys => keys
            .filter(key => key.getClientRects().length > 0)
            .map(key => (key.querySelector('.sh-label')?.textContent ?? '').trim()));
          let reached: string[];
          if (rowLabels.includes('About')) {
            reached = rowLabels.filter(label => SECTIONS.some(section => section.label === label));
            const reports = rowLabels.indexOf('Reports');
            if (reports >= 0) expect(rowLabels.indexOf('About'), `${site.name}: the sections follow Reports`).toBeGreaterThan(reports);
          } else {
            await bar.locator('.sh-more').click();
            const menu = bar.getByRole('menu', { name: 'Sections' });
            await expect(menu).toBeVisible();
            reached = (await menu.locator('.sh-item-name').allTextContents()).map(text => text.trim()).filter(label => SECTIONS.some(section => section.label === label));
            await page.keyboard.press('Escape');
          }
          // The menu always holds the About and FAQ pages, so a folded key is listed once.
          expect([...reached].sort(), `${site.name} at ${width} px`).toEqual(SECTIONS.map(section => section.label).sort());
          if (width === 1440) expect(rowLabels, `${site.name}: the sections stand in the row at 1,440 px`).toEqual(expect.arrayContaining(['About', 'Features', 'FAQ']));
          expect(errors).toEqual([]);
        } finally {
          await context.close();
        }
      }
    });
  }

  test('About and FAQ open their pages and Features its landing page section, from every page', async ({ browser }) => {
    test.setTimeout(120_000);
    const cases = [
      { site: PAGES[0], width: 1440, section: SECTIONS[1] },
      { site: PAGES[1], width: 1440, section: SECTIONS[0] },
      { site: PAGES[2], width: 390, section: SECTIONS[2] },
    ];
    for (const { site, width, section } of cases) {
      const { page, context } = await openSite(browser, site, width);
      try {
        const bar = page.locator(site.bar);
        const inRow = bar.locator('.sh-keys > .sh-key').filter({ hasText: new RegExp(`^${section.label}$`) });
        if (await inRow.isVisible()) {
          await inRow.click();
        } else {
          await bar.locator('.sh-more').click();
          await bar.getByRole('menu', { name: 'Sections' }).getByRole('menuitem', { name: new RegExp(`^${section.label}( |$)`) }).click();
        }
        await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).hash, `${site.name}: ${section.label}`).toBe(section.path + section.hash);
        if (section.hash) {
          await expect(page.locator(section.hash)).toBeAttached();
          await expect(page.locator('details#features')).toHaveAttribute('open', '');
        } else {
          await expect(page.locator('h1')).toHaveCount(1);
        }
      } finally {
        await context.close();
      }
    }
  });

  for (const width of [320, 390, 1440] as const) {
    test(`the GitHub key stands in the header row on every page at ${width} px and opens the repository`, async ({ browser }) => {
      test.setTimeout(120_000);
      for (const site of PAGES) {
        const { page, errors, context } = await openSite(browser, site, width);
        try {
          await context.route('https://github.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>GitHub</title>' }));
          const key = page.locator(site.bar).locator('.sh-row').getByRole('link', { name: 'Paracosm on GitHub', exact: true });
          await expect(key, `${site.name} at ${width} px`).toBeVisible();
          await expect(key).toHaveAttribute('href', GITHUB);
          const box = (await key.boundingBox())!;
          expect(box.x + box.width, `${site.name}: inside the window`).toBeLessThanOrEqual(width);
          expect(box.height, `${site.name}: a 44 px target`).toBeGreaterThanOrEqual(44);
          await expect(key.locator('svg'), `${site.name}: the GitHub mark`).toBeVisible();
          if (width === 1440) await expect(key, `${site.name}: the word beside the mark`).toHaveText('GitHub');
          const opened = context.waitForEvent('page');
          await key.click();
          const repo = await opened;
          expect(repo.url(), `${site.name}: the key opens the repository`).toBe(GITHUB);
          await repo.close();
          expect(errors).toEqual([]);
        } finally {
          await context.close();
        }
      }
    });
  }

  test('the key status reads as a key on a server running on its own keys and opens Settings on the key field', async ({ browser }) => {
    const { page, errors, context } = await openSite(browser, PAGES[1], 1440);
    try {
      const status = page.locator('#root .sh-bar .sh-status');
      await expect(status).toHaveText('Use your own key', { useInnerText: true });
      const edge = await status.evaluate(el => getComputedStyle(el).borderTopWidth);
      expect(parseFloat(edge), 'the status carries a key\'s edge').toBeGreaterThanOrEqual(1);
      await status.click();
      await expect(page.locator('#key-openai')).toBeFocused();
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

test.describe('the dashboard with a run open', () => {
  for (const [index, look] of LOOKS.entries()) {
    test(`the run's head takes the header's insets, scrollbars are thin, and the run status is one line, ${look}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const visitor = { 'x-real-ip': `192.0.2.${200 + index * 3 + test.info().retry}` };
      const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, colorScheme: look, reducedMotion: 'reduce', extraHTTPHeaders: visitor });
      await context.addInitScript((chosen) => {
        try { localStorage.setItem('paracosm-theme', chosen); } catch { /* the default look */ }
      }, look);
      try {
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(SERVERS.demo + '/sim');
        await pressStart(page);
        const head = page.locator('#tabpanel-sim section[aria-label="Run"]').first();
        await expect(head, 'a run is open on Watch').toBeVisible({ timeout: 20_000 });
        const status = page.locator('section[aria-label="Run status"]');
        await expect(status).toBeVisible({ timeout: 20_000 });

        const statusLine = async (width: number) => {
          await page.setViewportSize({ width, height: 844 });
          await settle(page);
          await status.scrollIntoViewIfNeeded();
          const line = await status.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const parts = Array.from(el.children).filter(child => child.getClientRects().length > 0).map(child => child.getBoundingClientRect());
            const middles = parts.map(part => part.top + part.height / 2);
            return {
              height: box.height,
              spread: middles.length ? Math.max(...middles) - Math.min(...middles) : 0,
              outside: parts.filter(part => part.top < box.top - 1 || part.bottom > box.bottom + 1).length,
            };
          });
          expect(line.height, `the run status at ${width} px is 44 px or less`).toBeLessThanOrEqual(44);
          expect(line.spread, `the run status at ${width} px is one row`).toBeLessThanOrEqual(2);
          expect(line.outside, `nothing in the run status at ${width} px spills out of its line`).toBe(0);
        };
        // Read while the run plays: the line reads Running, with its full words in its name.
        for (const width of [320, 390, 1440]) await statusLine(width);
        await expect(page.getByRole('status', { name: /^Simulation status: / })).toHaveAttribute('aria-label', /\. .+/);

        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: 844 });
          await settle(page);
          await settle(page);
          const name = `at ${width} px, ${look}`;
          const insets = await page.evaluate(() => {
            const row = document.querySelector('#root .sh-row')!;
            const rowBox = row.getBoundingClientRect();
            const rowStyle = getComputedStyle(row);
            const runHead = document.querySelector('#tabpanel-sim section[aria-label="Run"]')!;
            const headBox = runHead.getBoundingClientRect();
            const headStyle = getComputedStyle(runHead);
            const scroller = document.querySelector('main#main-content')!.parentElement!;
            return {
              rowStart: rowBox.left + parseFloat(rowStyle.paddingLeft),
              rowEnd: rowBox.right - parseFloat(rowStyle.paddingRight),
              headStart: headBox.left + parseFloat(headStyle.paddingLeft),
              headEnd: headBox.right - parseFloat(headStyle.paddingRight),
              padTop: parseFloat(headStyle.paddingTop),
              padBottom: parseFloat(headStyle.paddingBottom),
              gutter: scroller.offsetWidth - scroller.clientWidth,
              keys: Array.from(runHead.querySelectorAll('button, a')).filter(el => el.getClientRects().length > 0).map(el => el.getBoundingClientRect().height),
            };
          });
          expect(Math.abs(insets.headStart - insets.rowStart), `${name}: the run's head starts where the header's row does`).toBeLessThanOrEqual(1);
          expect(insets.headEnd, `${name}: the run's head ends inside the header row's end`).toBeLessThanOrEqual(insets.rowEnd + 1);
          expect(insets.rowEnd - insets.headEnd, `${name}: the run's head ends where the header's row does, less the page's scrollbar`).toBeLessThanOrEqual(insets.gutter + 1);
          expect(insets.padTop, `${name}: the run's head has its top padding`).toBeGreaterThanOrEqual(8);
          expect(insets.padBottom, `${name}: the run's head has its bottom padding`).toBeGreaterThanOrEqual(8);
          for (const height of insets.keys) expect(height, `${name}: a 44 px key in the run's head`).toBeGreaterThanOrEqual(44);

          // Scroll to the foot, then read every box that scrolls.
          await page.evaluate(() => {
            const scroller = document.querySelector('main#main-content')!.parentElement!;
            scroller.scrollTop = scroller.scrollHeight;
            window.scrollTo(0, document.documentElement.scrollHeight);
          });
          await settle(page);
          const scrollers = await page.evaluate(() => {
            const found: { what: string; sideways: boolean; arrowRow: boolean; bar: string }[] = [];
            // An arrow key beside a row: a named button that shows.
            const arrowKey = (key: Element | null) => key instanceof HTMLButtonElement && !key.hidden
              && key.getClientRects().length > 0 && Boolean(key.getAttribute('aria-label'));
            for (const el of Array.from(document.querySelectorAll('*'))) {
              if (el.getClientRects().length === 0) continue;
              const style = getComputedStyle(el);
              const down = /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1;
              const across = /(auto|scroll)/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1;
              if (!down && !across) continue;
              const label = el.getAttribute('aria-label') || el.id || String((el as HTMLElement).className || el.tagName).slice(0, 48);
              // The rows allowed to scroll sideways: the dashboard's one-row
              // scroller and the header's row of keys, both marked by their
              // edge fades, each with its Previous key before it and its Next
              // key after it.
              const arrowRow = el.matches('[data-fade-end]') && arrowKey(el.previousElementSibling) && arrowKey(el.nextElementSibling);
              found.push({ what: label, sideways: across, arrowRow, bar: style.scrollbarWidth });
            }
            const root = document.scrollingElement as HTMLElement;
            if (root.scrollHeight > root.clientHeight + 1) found.push({ what: 'the document', sideways: false, arrowRow: false, bar: getComputedStyle(root).scrollbarWidth });
            return found;
          });
          for (const box of scrollers) {
            if (box.sideways) {
              expect(box.arrowRow, `${name}: ${box.what} scrolls sideways, which only a one-row scroller with its arrow keys may`).toBe(true);
              expect(box.bar, `${name}: ${box.what} scrolls sideways with no bar`).toBe('none');
            } else expect(['thin', 'none'], `${name}: ${box.what} scrolls with a thin bar`).toContain(box.bar);
          }
        }
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.request.post(SERVERS.demo + '/clear').catch(() => undefined);
        await context.close();
      }
    });
  }
});

test.describe('the run status line', () => {
  test('keeps the status, the track and every figure whole at 320, 390 and 1,440 px, and grows with text at 200 percent', async ({ browser }) => {
    test.setTimeout(150_000);
    const visitor = { 'x-real-ip': `192.0.2.${230 + test.info().retry}` };
    const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce', extraHTTPHeaders: visitor });
    try {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(SERVERS.demo + '/sim');
      await pressStart(page);
      const status = page.locator('section[aria-label="Run status"]');
      await expect(status).toBeVisible({ timeout: 20_000 });

      // Every part the line shows: its own children and the figures' row's,
      // each with its box, against the line's inner edges.
      const readLine = () => status.evaluate((bar) => {
        const box = bar.getBoundingClientRect();
        const style = getComputedStyle(bar);
        const start = box.left + parseFloat(style.paddingLeft);
        const end = box.right - parseFloat(style.paddingRight);
        const shown = (el: Element) => el.getClientRects().length > 0 && !el.closest('.sr-only');
        const parts = Array.from(bar.children).flatMap(child => [child, ...Array.from(child.children)]).filter(shown);
        const track = bar.querySelector('[role="progressbar"]');
        const trackBox = track?.getBoundingClientRect();
        return {
          height: box.height,
          clipped: bar.scrollHeight - bar.clientHeight,
          outside: parts.filter((el) => {
            const part = el.getBoundingClientRect();
            return part.left < start - 1 || part.right > end + 1 || part.top < box.top - 1 || part.bottom > box.bottom + 1;
          }).map(el => el.getAttribute('aria-label') || el.getAttribute('data-drop') || el.textContent?.trim().slice(0, 24) || el.tagName),
          // A row of figures that cuts what it holds hides a part of it.
          cut: Array.from(bar.querySelectorAll('div')).filter(el => shown(el) && getComputedStyle(el).overflowX === 'hidden' && el.scrollWidth > el.clientWidth + 1).length,
          track: trackBox ? { width: trackBox.width, inside: trackBox.left >= start - 1 && trackBox.right <= end + 1 } : null,
        };
      });

      // On Watch a pair's line holds the status, the in-sim time and the seed
      // (Watch has its own scrubber); on any other tab it holds the turn and
      // the progress track too.
      for (const tab of ['sim', 'reports'] as const) {
        if (tab === 'reports') {
          await openTab(page, 'reports');
          await expect(status.getByRole('progressbar'), 'the line shows the track off Watch').toBeAttached({ timeout: 20_000 });
        }
        for (const width of [320, 390, 1440]) {
          await page.setViewportSize({ width, height: 844 });
          await settle(page);
          await status.scrollIntoViewIfNeeded();
          await settle(page);
          const line = await readLine();
          const where = `on ${tab === 'sim' ? 'Watch' : 'Reports'} at ${width} px`;
          expect(line.height, `the run status ${where} is 44 px or less`).toBeLessThanOrEqual(44);
          expect(line.outside, `every part of the run status ${where} lies inside its line`).toEqual([]);
          expect(line.cut, `no figure of the run status ${where} is cut`).toBe(0);
          if (tab === 'reports') {
            expect(line.track, `the progress track shows whole ${where}`).toMatchObject({ inside: true });
            expect(line.track!.width, `the progress track keeps its width ${where}`).toBeGreaterThanOrEqual(40);
          }
        }
      }

      // Text enlarged on its own, to 200 percent, on the narrowest phone, with the track shown: the line grows with it.
      await page.setViewportSize({ width: 320, height: 844 });
      await settle(page);
      await scaleText(page, 2);
      await settle(page);
      await settle(page);
      const enlarged = await readLine();
      expect(enlarged.clipped, 'the run status at 200 percent text cuts nothing off at its foot').toBeLessThanOrEqual(0);
      expect(enlarged.height, 'the run status grows with enlarged text').toBeGreaterThan(32);
      expect(enlarged.outside, 'every part of the run status at 200 percent text lies inside its line').toEqual([]);
      expect(enlarged.track, 'the progress track shows whole at 200 percent text').toMatchObject({ inside: true });
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.request.post(SERVERS.demo + '/clear').catch(() => undefined);
      await context.close();
    }
  });
});

/** The server of stored runs of 3, 24 and 300 leaders (tests-e2e/support/cohort-replay-server.ts). */
const COHORT_REPLAYS = 'http://127.0.0.1:3471';

test.describe('a cohort run on a phone', () => {
  test('the distribution charts fit the Watch body at 320 and 390 px, and nothing in it lies past its edge', async ({ browser }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      const page = await context.newPage();
      const listed = await page.request.get(`${COHORT_REPLAYS}/sessions`);
      expect(listed.ok(), 'the server of stored runs lists them').toBe(true);
      const { sessions } = await listed.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
      const run = sessions.find(row => row.scenarioName === 'Mars Genesis · 3 leaders');
      expect(run, 'a stored run of 3 leaders').toBeDefined();
      await page.goto(`${COHORT_REPLAYS}/sim?replay=${encodeURIComponent(run!.id)}&tab=sim`);
      const constellation = page.locator('button[data-layout="constellation"]');
      await expect(constellation).toBeVisible({ timeout: 60_000 });
      await constellation.click();
      const panel = page.locator('[aria-label="Distribution across actors"]');
      await expect(panel).toBeVisible({ timeout: 30_000 });
      await expect(panel.locator('svg[role="img"]').first()).toBeVisible();

      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        await settle(page);
        await panel.scrollIntoViewIfNeeded();
        await settle(page);
        const read = await panel.evaluate((el) => {
          // The Watch body: the first box above the panel that clips or scrolls.
          let body = el.parentElement!;
          while (body.parentElement && getComputedStyle(body).overflowX === 'visible') body = body.parentElement;
          const bodyBox = body.getBoundingClientRect();
          const left = bodyBox.left + body.clientLeft;
          const right = left + body.clientWidth;
          const charts = Array.from(el.querySelectorAll('svg[role="img"]')).map((chart) => {
            const box = chart.getBoundingClientRect();
            return { width: box.width, inside: box.left >= left - 1 && box.right <= right + 1 };
          });
          // What lies past the body's edge with no box of its own between to scroll to it.
          const scrolls = (from: Element) => {
            for (let up = from.parentElement; up && up !== body; up = up.parentElement) {
              if (getComputedStyle(up).overflowX !== 'visible') return true;
            }
            return false;
          };
          const past = Array.from(body.querySelectorAll('*')).filter((part) => {
            if (part.getClientRects().length === 0 || part.closest('.sr-only')) return false;
            const box = part.getBoundingClientRect();
            if (box.width === 0) return false;
            return (box.right > right + 1 || box.left < left - 1) && !scrolls(part);
          }).map(part => part.getAttribute('aria-label') || String((part as HTMLElement).className || part.tagName).slice(0, 48));
          return { charts, past };
        });
        expect(read.charts.length, `the distribution charts at ${width} px`).toBeGreaterThan(0);
        for (const [index, chart] of read.charts.entries()) {
          expect(chart.inside, `distribution chart ${index + 1} lies inside the Watch body at ${width} px`).toBe(true);
          expect(chart.width, `distribution chart ${index + 1} shows at ${width} px`).toBeGreaterThan(200);
        }
        expect(read.past, `nothing in the Watch body lies past its edge at ${width} px`).toEqual([]);
      }
    } finally {
      await context.close();
    }
  });
});
