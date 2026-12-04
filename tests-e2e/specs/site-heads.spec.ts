/**
 * The head of every page the sitemap lists, as the real server serves it
 * after the API docs build (`npm run docs`).
 *
 * What it proves:
 * - every address the served sitemap lists answers 200 at that address,
 *   with no redirect;
 * - each of those pages holds exactly one `<title>`, one description and
 *   one canonical link in its head, none empty, and the canonical link names
 *   the page's own address in the sitemap;
 * - no two of those pages share a title, a description or a canonical link;
 * - /docs answers a permanent redirect to the docs home, which shows one h1
 *   and the lead under it at 390 and 1,440 px, and whose share tags carry its
 *   title and description;
 * - /sim's share card names leader comparison and digital twins, has a large-image
 *   Twitter card and an og:image the server answers as a PNG;
 * - llms.txt and llms-full.txt carry the package description, word for word,
 *   as their summary line.
 *
 * It writes a picture of the card a link to /sim and to the docs home
 * unfurls into, drawn from the tags the server serves, at 2x, into
 * test-pictures/share-cards/ for the pull request.
 */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The pages are read from the local server this suite starts.');

const BASE = 'http://127.0.0.1:3456';
const ORIGIN = 'https://paracosm.agentos.sh';
const OUT = 'test-pictures/share-cards';
const DOCS_HOME = '/docs/modules.html';
const DOCS_HOME_HEADING = 'Digital twins you can fork, replay and run from your code.';
const DOCS_HOME_LEAD_START = 'Paracosm runs a digital twin of a person, a team or a world through a what-if, with and without the change, from the same seed.';

/** The package description, the one sentence the README, npm and the llms files repeat. */
const SUMMARY = (JSON.parse(readFileSync('package.json', 'utf8')) as { description: string }).description;

interface Head {
  titles: string[];
  descriptions: string[];
  canonicals: string[];
  meta: (key: string) => string[];
}

/** Parses the server's HTML without running the page's JavaScript. */
async function headOf(html: string, page: Page): Promise<Head> {
  const { titles, descriptions, canonicals, metaTags } = await page.evaluate(markup => {
    const { head } = new DOMParser().parseFromString(markup, 'text/html');
    const attributes = (selector: string, name: string) =>
      Array.from(head.querySelectorAll(selector), tag => tag.getAttribute(name)?.trim() ?? '');
    return {
      titles: Array.from(head.querySelectorAll('title'), tag => tag.textContent?.trim() ?? ''),
      descriptions: attributes('meta[name="description" i]', 'content'),
      canonicals: attributes('link[rel~="canonical" i]', 'href'),
      metaTags: Array.from(head.querySelectorAll('meta'), tag => ({
        name: tag.getAttribute('name'),
        property: tag.getAttribute('property'),
        content: tag.getAttribute('content')?.trim() ?? '',
      })),
    };
  }, html);
  return {
    titles,
    descriptions,
    canonicals,
    meta: key => metaTags.filter(tag => tag.property === key || tag.name === key).map(tag => tag.content),
  };
}

/** The addresses the served sitemap lists. */
async function sitemapAddresses(request: APIRequestContext): Promise<string[]> {
  const res = await request.get(`${BASE}/sitemap.xml`);
  expect(res.status()).toBe(200);
  const locs = [...(await res.text()).matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(match => match[1]);
  expect(locs.length, 'the sitemap lists addresses').toBeGreaterThan(0);
  return locs;
}

async function servedHead(request: APIRequestContext, page: Page, path: string): Promise<Head> {
  const res = await request.get(`${BASE}${path}`, { maxRedirects: 0 });
  expect(res.status(), `${path} answers 200 at its own address`).toBe(200);
  return headOf(await res.text(), page);
}

test('every page the sitemap lists has one title, one description and one canonical link, none shared', async ({ request, page }) => {
  const seen = { title: new Map<string, string>(), description: new Map<string, string>(), canonical: new Map<string, string>() };
  for (const loc of await sitemapAddresses(request)) {
    expect(loc.startsWith(`${ORIGIN}/`), `${loc} is on ${ORIGIN}`).toBe(true);
    const path = new URL(loc).pathname;
    const head = await servedHead(request, page, path);

    expect(head.titles, `${path}: one <title>`).toHaveLength(1);
    expect(head.descriptions, `${path}: one description`).toHaveLength(1);
    expect(head.canonicals, `${path}: one canonical link`).toHaveLength(1);
    const [title] = head.titles;
    const [description] = head.descriptions;
    const [canonical] = head.canonicals;
    expect(title, `${path}: the title has words`).not.toBe('');
    expect(description, `${path}: the description has words`).not.toBe('');
    expect(new URL(canonical).href, `${path}: the canonical link names the page's own address`).toBe(new URL(loc).href);

    for (const [kind, value] of [['title', title], ['description', description], ['canonical', new URL(canonical).href]] as const) {
      const other = seen[kind].get(value);
      expect(other, `${path} and ${other} share the ${kind} "${value}"`).toBeUndefined();
      seen[kind].set(value, path);
    }
  }
});

test('counts mixed-case metadata as duplicates in a served page', async ({ request, page }) => {
  const response = await request.get(`${BASE}/sim`);
  expect(response.status()).toBe(200);
  const html = (await response.text()).replace(
    /<\/head>/i,
    "<TITLE>Duplicate title</TITLE><META NAME='DESCRIPTION' CONTENT='Duplicate description'>" +
    "<LINK REL='CANONICAL' HREF='https://paracosm.agentos.sh/sim'></head>",
  );
  const head = await headOf(html, page);
  expect(head.titles).toHaveLength(2);
  expect(head.descriptions).toHaveLength(2);
  expect(head.canonicals).toHaveLength(2);
});

test('/docs opens the docs home, whose h1 and lead a visitor sees', async ({ page, request }) => {
  const redirect = await request.get(`${BASE}/docs`, { maxRedirects: 0 });
  expect(redirect.status()).toBe(301);
  expect(redirect.headers().location).toBe(DOCS_HOME);

  const head = await servedHead(request, page, DOCS_HOME);
  expect(head.meta('og:title')).toEqual(head.titles);
  expect(head.meta('og:description')).toEqual(head.descriptions);
  expect(head.meta('og:url')).toEqual([`${ORIGIN}${DOCS_HOME}`]);
  expect(head.meta('twitter:card')).toEqual(['summary_large_image']);

  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${BASE}/docs`);
    await expect(page).toHaveURL(`${BASE}${DOCS_HOME}`);
    const headings = page.getByRole('heading', { level: 1 });
    await expect(headings, `one h1 at ${viewport.width} px`).toHaveCount(1);
    await expect(headings).toHaveText(DOCS_HOME_HEADING);
    await expect(headings).toBeVisible();
    const lead = page.locator('.pdh-home-lead');
    await expect(lead).toBeVisible();
    await expect(lead).toContainText(DOCS_HOME_LEAD_START);
  }
});

test("/sim's share card names leader comparisons and digital twins", async ({ request, page }) => {
  const head = await servedHead(request, page, '/sim');
  const titles = head.meta('og:title');
  const descriptions = head.meta('og:description');
  expect(titles).toEqual(['Compare leaders or run a digital twin | Paracosm']);
  expect(descriptions).toEqual([
    'Compare how different leaders handle the same scenario, turn by turn, or run a digital twin of a person through a change.',
  ]);
  expect(head.meta('twitter:title')).toEqual(titles);
  expect(head.meta('twitter:description')).toEqual(descriptions);
  expect(head.meta('twitter:card')).toEqual(['summary_large_image']);
  const images = head.meta('og:image');
  expect(images).toHaveLength(1);
  expect(head.meta('twitter:image')).toEqual(images);
  const image = await request.get(`${BASE}${new URL(images[0]).pathname}`);
  expect(image.status(), `${images[0]} answers on this server`).toBe(200);
  expect(image.headers()['content-type']).toContain('image/png');
});

test('llms.txt and llms-full.txt open with the package description', async ({ request }) => {
  for (const path of ['/llms.txt', '/llms-full.txt']) {
    const res = await request.get(`${BASE}${path}`);
    expect(res.status()).toBe(200);
    const summary = (await res.text()).split('\n').find(line => line.startsWith('> '));
    expect(summary, `${path}: its summary line is the package description`).toBe(`> ${SUMMARY}`);
  }
});

test('captures the share cards of /sim and the docs home', async ({ browser, request }) => {
  mkdirSync(OUT, { recursive: true });
  const context = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 560, height: 520 } });
  const page = await context.newPage();
  for (const { name, path } of [{ name: 'sim', path: '/sim' }, { name: 'docs-home', path: DOCS_HOME }]) {
    const head = await servedHead(request, page, path);
    const [image] = head.meta('og:image');
    const [title] = head.meta('og:title');
    const [description] = head.meta('og:description');
    expect(image && title && description, `${path} carries og:image, og:title and og:description`).toBeTruthy();
    // The card a link unfurls into: the picture at 1.91:1 over the host, the
    // title and the start of the description. The picture is read from this
    // server, so the card shows what this build serves.
    await page.setContent(`<!doctype html><html><body style="margin:0;padding:20px;background:#ffffff;font-family:system-ui,sans-serif">
<figure style="margin:0;width:520px;border:1px solid #cfd9de;border-radius:16px;overflow:hidden;background:#ffffff">
  <img src="${BASE}${new URL(image).pathname}" alt="" style="display:block;width:520px;height:272px;object-fit:cover">
  <figcaption style="padding:12px 16px 14px;color:#0f1419">
    <div style="font-size:14px;color:#536471">${new URL(head.canonicals[0] ?? image).host}</div>
    <div style="font-size:16px;font-weight:700;margin-top:2px">${title}</div>
    <div style="font-size:15px;color:#536471;margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${description}</div>
  </figcaption>
</figure></body></html>`);
    await page.locator('img').evaluate((img: HTMLImageElement) => img.decode());
    await page.locator('figure').screenshot({ path: `${OUT}/${name}.png` });
  }
  await context.close();
});
