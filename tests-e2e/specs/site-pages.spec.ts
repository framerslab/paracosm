/**
 * The About, FAQ and Contact pages, served by the real server at /about,
 * /faq and /contact.
 *
 * What it proves, at 390 by 844 and 1,440 by 900 px in both looks:
 * - About, FAQ and Contact open from More, which names the current page;
 * - the menu lays its rows out to its width and never scrolls sideways;
 * - the header stays one row on each page;
 * - the Contact page shows team@frame.dev as a mailto link, the GitHub issues
 *   and the repository, and no form;
 * - the FAQ page shows each question as a heading with its answer under it;
 * - body text and headings are 18 px at 12:1 or more and every other word
 *   15 px at 7:1 or more, measured from computed styles, in the page and its
 *   foot;
 * - the foot of the landing page and of each page stands 520 px tall or
 *   less at 390 px and 260 px or less at 1,440 px: each group's links share
 *   rows, 24 to 32 px tall on a fine pointer from 768 px and 44 px targets
 *   under a coarse pointer, and Frame.dev's group holds one row of social
 *   keys, X, LinkedIn, GitHub and Discord, each named and opening its
 *   account in a new tab;
 * - the sitemap the server serves lists the three pages;
 * - no page error.
 *
 * It writes a picture of each page at each width and look, at 2x, into
 * test-pictures/site-pages/ for the pull request.
 */
import { test, expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { failures, measureText, saidOf } from '../support/readability.js';
import { expectCompactFoot, expectFootHoldsLargeText, expectFootTargets } from '../support/site-foot.js';
import { scaleText, SERVERS } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The pages are read from the local servers this suite starts.');

const BASE = 'http://127.0.0.1:3456';
const OUT = 'test-pictures/site-pages';
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

const PAGES = [
  { name: 'about', path: '/about', h1: 'About Paracosm' },
  { name: 'faq', path: '/faq', h1: 'Questions people ask' },
  { name: 'contact', path: '/contact', h1: 'Contact' },
] as const;

async function open(browser: Browser, look: Look, options: BrowserContextOptions): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL: BASE, deviceScaleFactor: 2, reducedMotion: 'reduce', ...options });
  await context.addInitScript((chosen) => {
    try { localStorage.setItem('paracosm-theme', chosen); } catch { /* storage refused: the look stays the default */ }
  }, look);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  return { page, errors, close: () => context.close() };
}

async function ready(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.locator('.sh-bar[data-measured]').waitFor();
}

/** The row's keys before More, in order: every one at 1,440 px, Run, Watch and Reports on a phone. */
const ROW_KEYS = ['Run', 'Watch', 'Reports', 'Studio', 'Visualization', 'Chat', 'Library', 'Docs', 'FAQ', 'About'] as const;

/** The keys the row shows at a width, then More: every key at 1,440 px, Run, Watch and Reports under 600 px. */
function rowAt(width: number): string[] {
  return [...(width >= 1440 ? ROW_KEYS : ROW_KEYS.slice(0, 3)), 'More'];
}

/** The names of More's rows, in order. */
async function menuNames(page: Page): Promise<string[]> {
  return (await page.locator('#sh-menu .sh-item-name').allTextContents()).map(name => name.trim());
}

/** The names of the keys in the navigation row. */
async function rowNames(page: Page): Promise<string[]> {
  return page.locator('.sh-bar .sh-keys > .sh-key').evaluateAll(keys => keys
    .filter(key => key.getClientRects().length > 0)
    .map(key => (key.querySelector('.sh-label')?.textContent ?? '').trim()));
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`About, FAQ and Contact open from the header and hold their floors at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      // Four pages in one walk, each measured word by word and pictured at 2x.
      test.setTimeout(120_000);
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        await page.goto('/');
        await ready(page);
        for (const target of PAGES) {
          const bar = page.locator('.sh-bar');
          const more = bar.locator('.sh-more');
          expect(await rowNames(page)).toEqual(rowAt(viewport.width));
          await expect(bar.locator('.sh-github + .sh-look')).toBeVisible();
          await expect(bar.locator('.sh-status, .sh-how')).toHaveCount(0);
          await more.click();
          const menu = page.locator('#sh-menu');
          await expect(menu).toBeVisible();
          const names = await menuNames(page);
          // More's groups close the menu; the keys the row does not show stand above them.
          expect(names.slice(-8)).toEqual(['Settings', 'How it works', 'Features', 'Contact', 'AgentOS', 'Blog', 'GitHub', 'npm']);
          expect(names.filter(name => ['FAQ', 'About', 'Contact'].includes(name)))
            .toEqual(viewport.width >= 1440 ? ['Contact'] : ['FAQ', 'About', 'Contact']);
          expect(await menu.evaluate(el => el.scrollWidth - el.clientWidth), 'the menu does not scroll sideways').toBeLessThanOrEqual(0);
          // About and FAQ open from their keys where the row shows them, Contact from More's menu.
          const key = bar.locator(`.sh-keys > a.sh-key[href="${target.path}"]`);
          if (await key.isVisible()) {
            await page.keyboard.press('Escape');
            await key.click();
          } else {
            await menu.locator(`a.sh-item[href="${target.path}"]`).click();
          }
          await expect(page).toHaveURL(BASE + target.path);
          await ready(page);
          expect(await page.evaluate(() => document.documentElement.classList.contains('light')), `the ${look} look holds`).toBe(look === 'light');
          await expect(page.locator('h1')).toHaveText(target.h1);
          await expect(page.locator('h1')).toHaveCount(1);

          // The page's own key carries the page's mark where the row shows it;
          // otherwise More and its menu's row for the page carry it.
          expect(await rowNames(page)).toEqual(rowAt(viewport.width));
          await expect(more).toHaveAccessibleName(viewport.width < 600 ? 'Menu' : 'More');
          const own = bar.locator(`.sh-keys > a.sh-key[href="${target.path}"]`);
          if (await own.isVisible()) {
            await expect(own).toHaveAttribute('aria-current', 'page');
            await expect(more).not.toHaveAttribute('aria-current', 'page');
          } else {
            await expect(more).toHaveAttribute('aria-current', 'page');
            await more.click();
            await expect(menu.locator(`a.sh-item[href="${target.path}"]`)).toHaveAttribute('aria-current', 'page');
            await page.keyboard.press('Escape');
          }

          // The header is one row: every control it shows overlaps every other from top to bottom.
          const rows = await page.locator('.sh-row').evaluate((row) => {
            const shown = [...row.querySelectorAll<HTMLElement>(':scope > *, .sh-keys > *')].filter(el => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0);
            const boxes = shown.map(el => el.getBoundingClientRect());
            return boxes.every(a => boxes.every(b => Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)));
          });
          expect(rows, 'the header is one row').toBe(true);

          if (target.name === 'about') {
            await expect(page.locator('main a[href="https://github.com/framerslab/paracosm"]').first()).toBeVisible();
            await expect(page.locator('main a[href="https://www.npmjs.com/package/paracosm"]').first()).toBeVisible();
          }
          if (target.name === 'faq') {
            const groups = await page.locator('main h2').allTextContents();
            expect(groups.map(g => g.trim())).toContain('The project');
            for (const question of ['Is Paracosm free?', 'Can I use my own API keys?', 'What data does Paracosm keep?', 'Who builds Paracosm?']) {
              const heading = page.getByRole('heading', { level: 3, name: question, exact: true });
              await expect(heading, `"${question}" is a heading`).toHaveCount(1);
              await expect(heading).toBeVisible();
            }
            await expect(page.locator('main details')).toHaveCount(0);
          }
          if (target.name === 'contact') {
            const mail = page.locator('main').getByRole('link', { name: 'team@frame.dev', exact: true });
            await expect(mail.first()).toBeVisible();
            expect(await mail.count(), 'the address is a link').toBeGreaterThan(0);
            for (const href of await mail.evaluateAll(links => links.map(link => link.getAttribute('href')))) {
              expect(href, 'every team@frame.dev link writes to the team').toBe('mailto:team@frame.dev');
            }
            await expect(page.locator('main a[href="https://github.com/framerslab/paracosm/issues"]')).toBeVisible();
            await expect(page.locator('main a[href="https://github.com/framerslab/paracosm"]').first()).toBeVisible();
            await expect(page.locator('main form, main input, main textarea')).toHaveCount(0);
          }

          // The floors, in the page and its foot.
          for (const part of [page.locator('main'), page.locator('footer')]) {
            const measured = await measureText(page, part);
            expect(measured.length, 'the part has words to measure').toBeGreaterThan(0);
            expect(measured.some(m => m.role === 'body'), 'the part marks its body text').toBe(true);
            expect(measured.some(m => m.role === 'heading'), 'the part marks its headings').toBe(true);
            expect(failures(measured).map(saidOf), `words under their floors on ${target.path} at ${viewport.width} px, ${look}`).toEqual([]);
          }

          // The pull request's picture: the whole page where it is short, the first screen of the FAQ.
          mkdirSync(OUT, { recursive: true });
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: `${OUT}/${target.name}-${viewport.width}-${look}.png`, fullPage: target.name !== 'faq' });
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the foot is compact and carries Frame.dev's social keys on every page at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        for (const path of ['/', '/about', '/faq', '/contact']) {
          await page.goto(path);
          await ready(page);
          await expectCompactFoot(page, viewport.width, `${path} in the ${look} look`);
          if (viewport.width >= 768) await expectFootTargets(page, 'fine', `${path} at ${viewport.width} px in the ${look} look`);
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('no link of the foot stands alone on a row at 320 and 360 px, and with text at twice its size each link wraps inside the column', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 320, height: 844 } });
  try {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/', '/about', '/faq', '/contact']) {
        await page.goto(path);
        await ready(page);
        await expectCompactFoot(page, width, `${path} in the dark look`);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/contact');
    await ready(page);
    await scaleText(page, 2);
    await expectFootHoldsLargeText(page, '/contact at 390 px');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('under a coarse pointer every link and key of the foot is a 44 px target', async ({ browser }) => {
  for (const viewport of VIEWPORTS) {
    const { page, errors, close } = await open(browser, 'dark', { viewport, hasTouch: true });
    try {
      await page.goto('/contact');
      await ready(page);
      expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches), 'the page sees a coarse pointer').toBe(true);
      await expectFootTargets(page, 'coarse', `/contact at ${viewport.width} px under a coarse pointer`);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

test('the sitemap the server serves lists the About, FAQ and Contact pages', async ({ request }) => {
  const res = await request.get(BASE + '/sitemap.xml');
  expect(res.status()).toBe(200);
  const xml = await res.text();
  for (const path of ['/about', '/faq', '/contact']) {
    expect(xml, `the sitemap lists ${path}`).toContain(`<loc>https://paracosm.agentos.sh${path}</loc>`);
  }
});

test('each page answers with its own title and canonical link', async ({ request }) => {
  for (const { path } of PAGES) {
    const res = await request.get(BASE + path);
    expect(res.status(), `${path} answers 200`).toBe(200);
    const html = await res.text();
    expect(html).toContain(`<link rel="canonical" href="https://paracosm.agentos.sh${path}">`);
  }
});

for (const viewport of [{ width: 320, height: 844 }, ...VIEWPORTS]) {
  for (const look of LOOKS) {
    test(`the shared page frame works on a missing page and a mail link at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, close } = await open(browser, look, { viewport, colorScheme: look, hasTouch: viewport.width < 600 });
      try {
        const missing = '/no-such-small-page';
        const badMail = '/unsubscribe?t=aaaa';
        const message = await page.request.post('http://127.0.0.1:3465/test-mail');
        expect(message.ok()).toBe(true);
        const { unsubscribe } = await message.json() as { unsubscribe: string };
        const mailLink = SERVERS.consent + unsubscribe;
        for (const [path, status, current] of [
          [missing, 404, null], [badMail, 404, null], [mailLink, 200, null],
          ['/about', 200, '/about'], ['/faq', 200, '/faq'], ['/contact', 200, '/contact'], ['/docs', 200, '/docs'],
        ] as const) {
          const requests: string[] = [];
          const record = (request: { url(): string }) => requests.push(request.url());
          page.on('request', record);
          const response = await page.goto(path);
          page.off('request', record);
          if (path === badMail || path === mailLink) expect(requests).toEqual([new URL(path, BASE).href]);
          expect(response?.status()).toBe(status);
          await expect(page.locator('.sh-bar')).toHaveCount(1);
          await expect(page.getByRole('contentinfo')).toHaveCount(1);
          await ready(page);
          await expect(page.locator('h1')).toHaveCount(1);
          expect(await page.evaluate(() => document.documentElement.classList.contains('light'))).toBe(look === 'light');
          const header = page.getByRole('banner');
          await expect(header.getByRole('navigation', { name: 'Site', exact: true })).toHaveCount(1);
          expect(await rowNames(page)).toEqual(rowAt(viewport.width));
          await expect(header.locator('.sh-look')).toBeVisible();
          await page.keyboard.press('Tab');
          const skip = page.getByRole('link', { name: 'Skip to the page' });
          await expect(skip).toBeFocused();
          await page.keyboard.press('Enter');
          expect(await skip.evaluate(el => '#' + document.activeElement?.id === el.getAttribute('href'))).toBe(true);

          // The page's key carries its mark where the row shows it; More's menu marks the page otherwise.
          const inRow = current ? await header.locator(`.sh-keys > a.sh-key[href="${current}"]`).isVisible() : false;
          if (inRow) await expect(header.locator(`.sh-keys > a.sh-key[href="${current}"]`)).toHaveAttribute('aria-current', 'page');
          const more = header.getByRole('button', { name: viewport.width < 600 ? 'Menu' : 'More', exact: true });
          await more.click();
          const menu = page.getByRole('menu', { name: 'Sections', exact: true });
          await expect(menu.locator('[aria-current="page"]')).toHaveCount(current && !inRow ? 1 : 0);
          if (current && !inRow) await expect(menu.locator('[aria-current="page"]')).toHaveAttribute('href', current);
          expect(await menu.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
          await page.keyboard.press('Escape');
          await expect(more).toBeFocused();
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), new URL(path, BASE).pathname).toBeLessThanOrEqual(1);

          const foot = page.getByRole('navigation', { name: 'Footer', exact: true });
          await expect(foot.getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', '/#privacy');
          await expect(foot.getByRole('link', { name: 'Terms', exact: true })).toHaveAttribute('href', '/#terms');
          expect(failures(await measureText(page, page.getByRole('contentinfo'))).map(saidOf)).toEqual([]);
          if (path === badMail || path === mailLink) {
            await expect(foot.getByRole('link')).toHaveCount(3);
            await expect(foot.getByRole('link', { name: 'team@frame.dev' })).toHaveAttribute('href', 'mailto:team@frame.dev');
          }
          if (path === mailLink) {
            const action = page.getByRole('button', { name: 'Unsubscribe', exact: true });
            const [words, key] = await Promise.all([
              page.locator('.sp-actions p').boundingBox(), action.boundingBox(),
            ]);
            expect(words!.y).toBeLessThan(key!.y + key!.height);
            expect(key!.y).toBeLessThan(words!.y + words!.height);
            await expect(page.locator('form[method="post"]')).toHaveAttribute('action', unsubscribe);
            const submitted = page.waitForResponse(res => res.request().method() === 'POST' && res.url() === mailLink);
            await action.click();
            expect((await submitted).status()).toBe(200);
            await expect(page.getByRole('heading', { level: 1 })).toHaveText('You are unsubscribed');
          }
          if (path === missing) {
            await expect(page.getByRole('link', { name: 'Go to the home page', exact: true })).toHaveAttribute('href', '/');
          }
        }
      } finally {
        await close();
      }
    });
  }
}

test('the missing and unsubscribe pages keep navigation and legal links when scripts are disabled', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const path of ['/no-such-small-page', '/unsubscribe?t=aaaa']) {
      await page.goto(path);
      await expect(page.getByRole('banner').getByRole('link', { name: 'Run', exact: true })).toHaveAttribute('href', '/sim');
      await expect(page.getByRole('navigation', { name: 'Footer', exact: true }).getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', '/#privacy');
    }
  } finally {
    await context.close();
  }
});

test('missing resources use a plain response and missing documents carry the frame', async ({ request }) => {
  for (const path of ['/no-such-small-page', '/docs/no-such-page.html']) {
    const asset = await request.get(BASE + path, { headers: { Accept: '*/*' } });
    expect(asset.status()).toBe(404);
    expect(asset.headers()['content-type']).toMatch(/^text\/plain/);
    expect(await asset.text()).toBe('Not found');

    const document = await request.get(BASE + path, { headers: { Accept: 'text/html' } });
    expect(document.status()).toBe(404);
    expect(document.headers()['content-type']).toMatch(/^text\/html/);
    expect(await document.text()).toContain('Go to the home page');
  }
});
