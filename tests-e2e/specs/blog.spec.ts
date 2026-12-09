/**
 * The site's blog, served by the real server at /blog and /blog/<slug>.
 *
 * What it proves, at 390 by 844 and 1,440 by 900 px in both looks:
 * - the landing page's header reaches /blog (Blog's key in the row at
 *   1,440 px, its row in More's menu at 390 px) and so does its foot;
 * - /blog and each post answer 200 with one h1, a canonical link naming the
 *   page's own address, and structured data that parses (Blog on the list,
 *   BlogPosting and BreadcrumbList on a post);
 * - Blog carries the page's mark on the blog's pages: its key where the row
 *   shows it, otherwise More and the menu's row for it;
 * - the header stays one row, and nothing scrolls the page sideways;
 * - a post's pictures load with their width and height, its code and
 *   tables scroll inside their own boxes, and a table sorts both ways from
 *   a header's key;
 * - body text and headings are 18 px at 12:1 or more and every other word
 *   15 px at 7:1 or more, in the page and its foot;
 * - no page error.
 *
 * It writes a picture of the list and of one post at each width and look,
 * at 2x, into test-pictures/blog/ for the pull request.
 */
import { test, expect, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { failures, measureText, saidOf } from '../support/readability.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The pages are read from the local server this suite starts.');

const BASE = 'http://127.0.0.1:3456';
const ORIGIN = 'https://paracosm.agentos.sh';
const OUT = 'test-pictures/blog';
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];
/** The post the suite reads whole: the one with figures, tables and a table of contents. */
const POST = '/blog/llm-multi-agent-simulation-three-runs';

async function open(browser: Browser, look: Look, viewport: { width: number; height: number }): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL: BASE, viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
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

/** The structured data blocks of the page, parsed. */
async function structuredData(page: Page): Promise<Array<Record<string, unknown>>> {
  const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
  return blocks.map(block => JSON.parse(block) as Record<string, unknown>);
}

/** The head, the header's mark, one row, no sideways scroll and the floors of a blog page. */
async function expectBlogPage(page: Page, path: string, width: number, look: Look): Promise<void> {
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', ORIGIN + path);
  expect(await page.evaluate(() => document.documentElement.classList.contains('light')), `the ${look} look holds`).toBe(look === 'light');

  const bar = page.locator('.sh-bar');
  const more = bar.locator('.sh-more');
  const key = bar.locator('.sh-keys > a.sh-key[data-fold-key="blog"]');
  if (await key.isVisible()) {
    await expect(key).toHaveAttribute('aria-current', 'page');
    await expect(more).not.toHaveAttribute('aria-current', 'page');
  } else {
    await expect(more).toHaveAttribute('aria-current', 'page');
    await more.click();
    await expect(page.locator('#sh-menu a.sh-item[href="/blog"]')).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
  }
  const oneRow = await page.locator('.sh-row').evaluate((row) => {
    const shown = [...row.querySelectorAll<HTMLElement>(':scope > *, .sh-keys > *')].filter(el => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0);
    const boxes = shown.map(el => el.getBoundingClientRect());
    return boxes.every(a => boxes.every(b => Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)));
  });
  expect(oneRow, 'the header is one row').toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'nothing scrolls the page sideways').toBeLessThanOrEqual(0);

  for (const part of [page.locator('main'), page.locator('footer')]) {
    const measured = await measureText(page, part);
    expect(measured.length, 'the part has words to measure').toBeGreaterThan(0);
    expect(failures(measured).map(saidOf), `words under their floors on ${path} at ${width} px, ${look}`).toEqual([]);
  }
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the blog opens from the header and the foot, and its list and a post hold their head and floors at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      test.setTimeout(90_000);
      const { page, errors, close } = await open(browser, look, viewport);
      try {
        // From the landing page's header: Blog's key in the row, or its row in More's menu.
        await page.goto('/');
        await ready(page);
        const bar = page.locator('.sh-bar');
        const key = bar.locator('.sh-keys > a.sh-key[href="/blog"]');
        if (viewport.width >= 1440) await expect(key).toBeVisible();
        if (await key.isVisible()) {
          await key.click();
        } else {
          await bar.locator('.sh-more').click();
          await page.locator('#sh-menu a.sh-item[href="/blog"]').click();
        }
        await expect(page).toHaveURL(BASE + '/blog');
        await ready(page);

        // The list.
        const list = await page.request.get('/blog');
        expect(list.status()).toBe(200);
        await expect(page.locator('h1')).toHaveText('Paracosm blog');
        const listData = await structuredData(page);
        expect(listData.map(block => block['@type'])).toEqual(['Blog']);
        await expect(page.locator('.bl-item')).not.toHaveCount(0);
        await expectBlogPage(page, '/blog', viewport.width, look);
        mkdirSync(OUT, { recursive: true });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${OUT}/blog-${viewport.width}-${look}.png`, fullPage: true });

        // The foot links the blog too, in the same tab.
        const footBlog = page.locator('footer').getByRole('navigation', { name: 'Footer', exact: true }).getByRole('link', { name: 'Blog', exact: true });
        await expect(footBlog).toHaveAttribute('href', '/blog');
        await expect(footBlog).not.toHaveAttribute('target', '_blank');

        // One post, opened from the list.
        await page.locator(`.bl-item a[href="${POST}"]`).click();
        await expect(page).toHaveURL(BASE + POST);
        await ready(page);
        const post = await page.request.get(POST);
        expect(post.status()).toBe(200);
        const postData = await structuredData(page);
        expect(postData.map(block => block['@type'])).toEqual(['BlogPosting', 'BreadcrumbList']);
        expect(postData[0].url).toBe(ORIGIN + POST);
        await expectBlogPage(page, POST, viewport.width, look);

        // Its pictures keep their room and load; its tables scroll inside their own boxes.
        const pictures = page.locator('main .bl-figure img');
        expect(await pictures.count()).toBeGreaterThan(0);
        for (const picture of await pictures.all()) {
          await expect(picture).toHaveAttribute('width', /^\d+$/);
          await expect(picture).toHaveAttribute('height', /^\d+$/);
          await picture.scrollIntoViewIfNeeded();
          await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
        }
        for (const table of await page.locator('main .bl-table').all()) {
          expect(await table.evaluate(el => el.getBoundingClientRect().right <= document.documentElement.clientWidth + 1), 'a table box stays in the column').toBe(true);
        }
        // A table sorts both ways from a header's key: ascending, then descending.
        if (viewport.width === 1440 && look === 'dark') {
          const table = page.locator('main .bl-table table').first();
          const header = table.locator('thead th').first();
          const firstColumn = () => table.locator('tbody tr td:first-child').allTextContents();
          const written = await firstColumn();
          await header.getByRole('button').click();
          await expect(header).toHaveAttribute('aria-sort', 'ascending');
          const ascending = await firstColumn();
          await header.getByRole('button').click();
          await expect(header).toHaveAttribute('aria-sort', 'descending');
          expect(await firstColumn()).toEqual([...ascending].reverse());
          expect([...ascending].sort()).toEqual([...written].sort());
        }
        // A long post has its table of contents, and each of its links names a heading on the page.
        const toc = page.locator('nav.bl-toc a');
        expect(await toc.count()).toBeGreaterThanOrEqual(4);
        for (const href of await toc.evaluateAll(links => links.map(link => link.getAttribute('href')!))) {
          await expect(page.locator(`[id="${href.slice(1)}"]`)).toHaveCount(1);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${OUT}/post-${viewport.width}-${look}.png`, fullPage: false });
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('the feed is Atom and every post links back to the list and the feed', async ({ request }) => {
  const feed = await request.get(`${BASE}/blog/feed.xml`);
  expect(feed.status()).toBe(200);
  expect(feed.headers()['content-type']).toMatch(/^application\/atom\+xml/);
  const xml = await feed.text();
  const ids = [...xml.matchAll(/<id>([^<]+)<\/id>/g)].map(m => m[1]);
  expect(ids[0]).toBe(`${ORIGIN}/blog`);
  expect(ids.length).toBeGreaterThan(1);
  for (const id of ids.slice(1)) {
    const page = await request.get(BASE + new URL(id).pathname);
    expect(page.status(), `${id} answers`).toBe(200);
    const html = await page.text();
    expect(html).toContain('<a href="/blog">All posts</a>');
    expect(html).toContain('<link rel="alternate" type="application/atom+xml" title="Paracosm blog" href="/blog/feed.xml">');
  }
});
