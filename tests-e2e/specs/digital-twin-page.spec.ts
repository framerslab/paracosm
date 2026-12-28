/**
 * The digital twin API page at /digital-twin, served by the real server, as
 * FEATURES.md of its design round gives it
 * (docs/design/digital-twin-page-2026-12-08/FEATURES.md).
 *
 * What it proves, at 390 by 844 and 1,440 by 900 px in both looks:
 * - feature 1: one h1 reading "Digital twin API: run one person with your
 *   change and without it", on 2 lines at 1,440, 1,100 and 768 px, 3 at
 *   390 and 4 at 320, none ending on one word; the quiet line on which kind
 *   of twin inside the first 844 px of a phone; the h1 at weight 600, the
 *   lead 18 px at 1.55, the quiet line 15 px, every word at its floor; no
 *   small uppercase word above a heading; at 200 per cent text no word cut
 *   or over another;
 * - the shared frame: the one header in one row, the column, h1 and lead
 *   set as /about's, and the one foot; nothing scrolls sideways at 320 px;
 * - feature 8: the title, description, canonical link, Open Graph tags and
 *   TechArticle structured data the server serves, and the served sitemap's
 *   dated entry for the page;
 * - feature 2: Run a digital twin opens the demo's Digital twin tab with the
 *   worked example chosen and filled in (Dana Okafor, Three-step setup), and
 *   a run from it names the example's scenario, product-first-week; API
 *   request lands on "The call" with focus on its heading; Copy copies
 *   "npm install paracosm" and reads Copied for two seconds, and a refused
 *   copy says so under the row and selects the line; the run key and API
 *   request share one row with the install line under them from 320 to
 *   480 px and all three stand in one row at 768 px, each 44 px tall or
 *   more; the keyboard order and its ring; "On this server's keys" here and
 *   "A free run, 2 turns" on the hosted demo; the demo-open and copy events
 *   the page sends, counted under its own path;
 * - feature 5: the request, the 200 response and the TypeScript example in
 *   the site's code panes, each Copy shown without pointing at it; a copy
 *   of the request, and a refused copy of the TypeScript example said in
 *   its pane; the docs link; the request and the response side by side at
 *   1,440 px and stacked at 390 and 768 px;
 * - feature 4: "One run, two arms" and where each arm runs; this build
 *   draws the recorded run (assets/digital-twin-recording.json); the page written with a
 *   recording of test data at 1, 2 and 6 turns draws With the change over
 *   Control with a turn over the same turn at 1,440 px, and at 390 px a
 *   switch of two radios that the arrow keys move, each value with the
 *   other arm's under it, with no sideways scroll;
 * - feature 6: what a twin run is for, "Runs on this server use its own
 *   API keys." here, the closing sentence's five links, 18 px text at 1.55
 *   and at most 72 characters a line;
 * - feature 7: More's row "Digital twin API" with its line above the FAQ,
 *   the menu closing by Escape and by a press outside, More and the row
 *   marked on the page at 390 and 1,440 px in both looks, the header in one
 *   row at 360, 430 and 480 px, the foot's link after Docs, the home page's
 *   lead link, the FAQ answer's link and the llms files' line;
 * - no page error.
 *
 * It writes a picture of the page at each width and look, at 2x, into
 * test-pictures/digital-twin-page/ for the pull request.
 */
import { test, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { TWIN_REQUEST, TWIN_RESPONSE, TWIN_TYPESCRIPT } from '../../src/server/digital-twin-example.js';
import { sitePageHtml } from '../../src/server/site-pages.js';
import { readTwinRecording } from '../../src/server/digital-twin-recording.js';
import { twinRecordingFixture } from '../support/twin-recording-fixture.js';
import { failures, measureText, saidOf, spacingFaults } from '../support/readability.js';
import { footOf } from '../support/site-foot.js';
import { pressTwinStart, twinStartKey } from '../support/start-run.js';
import { scaleText } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The page is read from the local server this suite starts.');

const BASE = 'http://127.0.0.1:3456';
/** The hosted demo's server with its analytics on (tests-e2e/support/consent-server.ts) and its count sink. */
const HOSTED = 'http://127.0.0.1:3464';
const SINK = 'http://127.0.0.1:3465';
/** The analytics vendors' own scripts answer empty: the page's load waits on no outside host. */
const VENDOR_HOSTS = (url: URL) => /(^|\.)(googletagmanager\.com|google-analytics\.com|clarity\.ms|plausible\.io|analytics\.manic\.agency|posthog\.com)$/.test(url.hostname);
const ORIGIN = 'https://paracosm.agentos.sh';
const PATH = '/digital-twin';
const OUT = 'test-pictures/digital-twin-page';
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

const TITLE = 'Digital twin API in TypeScript, for people and teams | Paracosm';
const DESCRIPTION = 'Digital twin API in TypeScript. Describe one person, team or market and one change, then run it with the change and without it from the same seed. Open source.';
const H1 = 'Digital twin API: run one person with your change and without it';
const LEAD = 'Paracosm is an open-source digital twin API. Describe one person, team or market and the change you are weighing. AI agents play it forward turn by turn, once with the change and once without it, from the same seed.';
const KIND = 'A twin here is a person, a team or a market, and it models decisions. The machine kind of digital twin, fed by sensors, is a different tool.';

/** The h1's lines at each width (FEATURES.md, feature 1, QA step 2). */
const H1_LINES: ReadonlyArray<readonly [number, number]> = [[1440, 2], [1100, 2], [768, 2], [390, 3], [320, 4]];

async function open(browser: Browser, look: Look, options: BrowserContextOptions & { base?: string; refuseCopy?: boolean; route?: (url: URL) => boolean }): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const { base = BASE, refuseCopy = false, route, ...contextOptions } = options;
  const context = await browser.newContext({ baseURL: base, deviceScaleFactor: 2, reducedMotion: 'reduce', ...contextOptions });
  if (route) await context.route(route, answer => answer.fulfill({ contentType: 'text/javascript', body: '' }));
  if (refuseCopy) {
    // A browser that refuses the clipboard: every write is turned down.
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('refused', 'NotAllowedError')) } });
    });
  } else {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  }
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

/** The computed type of a part. */
function typeOf(part: Locator): Promise<{ family: string; size: string; weight: string; line: string }> {
  return part.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { family: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight, line: cs.lineHeight };
  });
}

/** The lines a block of text is drawn on, each line's words in order. */
function linesOf(part: Locator): Promise<string[]> {
  return part.evaluate((el) => {
    const lines: Array<{ top: number; words: string[] }> = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      for (const match of text.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index!);
        range.setEnd(node, match.index! + match[0].length);
        const top = Math.round(range.getBoundingClientRect().top);
        const line = lines.find(l => Math.abs(l.top - top) < 4);
        if (line) line.words.push(match[0]); else lines.push({ top, words: [match[0]] });
      }
    }
    return lines.sort((a, b) => a.top - b.top).map(l => l.words.join(' '));
  });
}

/** The contrast of the filled key's label against the key. */
function keyLabelRatio(key: Locator): Promise<number> {
  return key.evaluate((el) => {
    const lum = (rgb: string) => {
      const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const a = lum(getComputedStyle(el.querySelector('.lp-key-label') as HTMLElement).color);
    const b = lum(getComputedStyle(el).backgroundColor);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

/** The boxes of the run key, API request and the install field. */
function rowBoxes(page: Page): Promise<Array<{ name: string; top: number; bottom: number; left: number; right: number; height: number }>> {
  return page.locator('main .sp-ways').evaluate((row) => [
    ['run', row.querySelector('.sp-run')],
    ['request', row.querySelector('.sp-request')],
    ['install', row.querySelector('.lp-install-field')],
    ['copy', row.querySelector('.lp-copy')],
  ].map(([name, el]) => {
    const box = (el as HTMLElement).getBoundingClientRect();
    return { name: name as string, top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height };
  }));
}

/** Whether two boxes share a row. */
const sameRow = (a: { top: number; bottom: number }, b: { top: number; bottom: number }) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;

/** The count events the hosted server forwarded for one browser, by its user agent. */
async function forwarded(agent: string): Promise<Array<{ name?: string; url?: string; props?: Record<string, string> }>> {
  const all = await (await fetch(`${SINK}/received`)).json() as Array<{ body: { name?: string; url?: string; props?: Record<string, string> }; userAgent: string | null }>;
  return all.filter(event => event.userAgent === agent).map(event => event.body);
}

/** Whether the header's controls stand in one row. */
function headerInOneRow(page: Page): Promise<boolean> {
  return page.locator('.sh-row').evaluate((row) => {
    const shown = [...row.querySelectorAll<HTMLElement>(':scope > *, .sh-keys > *')].filter(el => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0);
    const boxes = shown.map(el => el.getBoundingClientRect());
    return boxes.every(a => boxes.every(b => Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)));
  });
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the digital twin API page's first screen holds its words and floors in the shared frame at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      test.setTimeout(120_000);
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        // What /about sets, which the page matches: its header, h1, lead and column.
        await page.goto('/about');
        await ready(page);
        const about = {
          header: (await page.locator('.sh-bar').boundingBox())!.height,
          h1: await typeOf(page.locator('main h1')),
          column: await page.locator('main .lp-sec-col').first().evaluate((el) => {
            const box = el.getBoundingClientRect();
            return { left: Math.round(box.left), width: Math.round(box.width) };
          }),
          foot: await footOf(page).evaluate(el => el.innerHTML),
        };

        const response = await page.goto(PATH);
        expect(response?.status(), `${PATH} answers 200`).toBe(200);
        await ready(page);
        expect(await page.evaluate(() => document.documentElement.classList.contains('light')), `the ${look} look holds`).toBe(look === 'light');
        await expect(page).toHaveTitle(TITLE);

        // Feature 1, QA step 1: one h1, the page's own.
        const h1 = page.locator('h1');
        await expect(h1).toHaveCount(1);
        await expect(h1).toHaveText(H1);
        await expect(page.locator('main .sp-head .lp-sec-lead')).toHaveText(LEAD);
        const kind = page.locator('main .sp-head .sp-kind');
        await expect(kind).toHaveText(KIND);

        // QA step 2: the h1's lines at this width, none ending on one word alone.
        const lines = await linesOf(h1);
        expect(lines.length, `the h1 is on ${H1_LINES.find(([w]) => w === viewport.width)![1]} lines at ${viewport.width} px: ${JSON.stringify(lines)}`).toBe(H1_LINES.find(([w]) => w === viewport.width)![1]);
        expect(lines.every(line => line.split(' ').length > 1), `no line of the h1 holds one word: ${JSON.stringify(lines)}`).toBe(true);

        // QA step 3: on a phone the quiet line is inside the first 844 px.
        if (viewport.width === 390) {
          const box = (await kind.boundingBox())!;
          expect(box.y + box.height, 'the quiet line ends inside the first 844 px').toBeLessThanOrEqual(844);
        }

        // QA step 4: the computed type, and every word at its floor.
        expect((await typeOf(h1)).weight).toBe('600');
        expect(await typeOf(h1), 'the h1 is set as /about\'s').toEqual(about.h1);
        const lead = await typeOf(page.locator('main .sp-head .lp-sec-lead'));
        expect(lead.size).toBe('18px');
        expect(parseFloat(lead.line) / 18).toBeCloseTo(1.55, 2);
        expect((await typeOf(kind)).size).toBe('15px');
        const measured = await measureText(page, page.locator('main'));
        expect(measured.some(m => m.role === 'body'), 'the page marks its body text').toBe(true);
        expect(measured.some(m => m.role === 'heading'), 'the page marks its heading').toBe(true);
        expect(measured.some(m => m.role === 'other'), 'the quiet line is other words').toBe(true);
        // The filled key's label is the page's named exception, held to 4.5 to 1 below, as on the home page.
        expect(failures(measured).filter(word => !/lp-key/.test(word.selector)).map(saidOf), `words under their floors at ${viewport.width} px, ${look}`).toEqual([]);
        expect(await keyLabelRatio(page.locator('main a.lp-key')), 'the run key\'s label holds 4.5 to 1').toBeGreaterThanOrEqual(4.5);
        expect(failures(await measureText(page, page.locator('footer'))).map(saidOf), 'the foot\'s words under their floors').toEqual([]);

        // QA step 5: no small uppercase word above a heading.
        const labels = await page.locator('main').evaluate((main) => [...main.querySelectorAll<HTMLElement>('h1, h2, h3')].flatMap((heading) => {
          const before = heading.previousElementSibling as HTMLElement | null;
          if (!before) return [];
          const text = (before.textContent ?? '').trim();
          const cs = getComputedStyle(before);
          return cs.textTransform === 'uppercase' || (text.length > 0 && text.length < 40 && text === text.toUpperCase() && /[A-Z]/.test(text)) ? [text] : [];
        }));
        expect(labels, 'no ornamental label above a heading').toEqual([]);

        // The shared frame: the header's height and one row, the column and the one foot of /about.
        expect((await page.locator('.sh-bar').boundingBox())!.height, 'the header is as tall as /about\'s').toBe(about.header);
        expect(await headerInOneRow(page), 'the header is one row').toBe(true);
        expect(await page.locator('main .lp-sec-col').first().evaluate((el) => {
          const box = el.getBoundingClientRect();
          return { left: Math.round(box.left), width: Math.round(box.width) };
        }), 'the column is /about\'s').toEqual(about.column);
        expect(await footOf(page).evaluate(el => el.innerHTML), 'the foot is /about\'s, mark for mark').toBe(about.foot);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);

        // The pull request's picture: the whole page.
        mkdirSync(OUT, { recursive: true });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${OUT}/page-${viewport.width}-${look}.png`, fullPage: true });

        // QA step 6: at 200 per cent text no word of the three texts is cut or over another.
        await scaleText(page, 2);
        for (const text of [h1, page.locator('main .sp-head .lp-sec-lead'), kind]) {
          const faults = await spacingFaults(text);
          expect(faults.cut, 'no word cut at 200 per cent text').toEqual([]);
          expect(faults.overlaps, 'no word over another at 200 per cent text').toEqual([]);
        }
        // The install command scrolls inside its own box at that size (feature 2), and the box stays clear of Copy.
        const [line, copyKey] = await Promise.all([page.locator('main .sp-ways .lp-install-line').boundingBox(), page.locator('main .sp-ways .lp-copy').boundingBox()]);
        expect(line && copyKey, 'the install command and Copy are drawn').toBeTruthy();
        expect(line!.x + line!.width, 'the install command\'s box ends before Copy').toBeLessThanOrEqual(copyKey!.x + 1);
        expect(await page.locator('main .sp-ways .lp-install-line').evaluate(el => getComputedStyle(el).overflowX), 'the command scrolls inside its box').toBe('auto');
        // Two lines of one text never meet: each line height is at least its type, and each line stands under the one before.
        for (const part of [h1, page.locator('main .sp-head .lp-sec-lead'), kind]) {
          const type = await typeOf(part);
          expect(parseFloat(type.line), 'the line height is at least the type').toBeGreaterThanOrEqual(parseFloat(type.size));
          const boxes = await part.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el);
            const rows: Array<{ top: number; bottom: number }> = [];
            for (const rect of Array.from(range.getClientRects())) {
              if (rect.width === 0) continue;
              const row = rows.find(r => Math.abs(r.top - rect.top) < 2);
              if (row) row.bottom = Math.max(row.bottom, rect.bottom); else rows.push({ top: rect.top, bottom: rect.bottom });
            }
            return rows.sort((a, b) => a.top - b.top);
          });
          for (let i = 1; i < boxes.length; i += 1) {
            expect(boxes[i].top, `line ${i + 1} stands under line ${i}`).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 1);
          }
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('the h1 keeps its line count at 1,100, 768 and 320 px, and nothing scrolls sideways at 320 px', async ({ browser }) => {
  for (const look of LOOKS) {
    for (const [width, count] of H1_LINES) {
      if (width === 390 || width === 1440) continue;
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: 900 } });
      try {
        await page.goto(PATH);
        await ready(page);
        const lines = await linesOf(page.locator('h1'));
        expect(lines.length, `the h1 is on ${count} lines at ${width} px in the ${look} look: ${JSON.stringify(lines)}`).toBe(count);
        expect(lines.every(line => line.split(' ').length > 1), `no line of the h1 holds one word at ${width} px`).toBe(true);
        expect(await headerInOneRow(page), `the header is one row at ${width} px`).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `nothing scrolls sideways at ${width} px`).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  }
});

test('the page\'s head carries its title, description, canonical link, Open Graph tags and TechArticle, and the served sitemap lists it with a date', async ({ request }) => {
  const res = await request.get(BASE + PATH, { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toMatch(/^text\/html/);
  expect(res.headers()['x-robots-tag'] ?? '', 'no noindex header').not.toMatch(/noindex/i);
  const html = await res.text();
  const head = html.slice(0, html.indexOf('</head>'));
  const address = `${ORIGIN}${PATH}`;
  expect(head.match(/<title>/g) ?? []).toHaveLength(1);
  expect(head).toContain(`<title>${TITLE}</title>`);
  const description = head.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? '';
  expect(description).toBe(DESCRIPTION);
  expect(description.startsWith('Digital twin API')).toBe(true);
  expect(description.length).toBeLessThan(160);
  expect(head.match(/<link rel="canonical"/g) ?? []).toHaveLength(1);
  expect(head).toContain(`<link rel="canonical" href="${address}">`);
  expect(head).toContain(`<meta property="og:title" content="${TITLE}">`);
  expect(head).toContain(`<meta property="og:description" content="${DESCRIPTION}">`);
  expect(head).toContain(`<meta property="og:url" content="${address}">`);
  // The page's picture is its clip's poster, served by this server.
  expect(head).toContain('<meta property="og:image" content="https://paracosm.agentos.sh/demo/digital-twin-first-week-poster.jpg">');
  const image = head.match(/<meta property="og:image" content="https:\/\/paracosm\.agentos\.sh(\/[^"]+)">/)![1];
  const card = await request.get(BASE + image);
  expect(card.status(), 'the poster the page names is served').toBe(200);
  expect(card.headers()['content-type']).toMatch(/^image\/jpeg/);
  const blocks = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]) as Record<string, unknown>);
  expect(blocks).toHaveLength(1);
  expect(blocks[0]['@type']).toBe('TechArticle');
  expect(blocks[0].headline).toBe(H1);
  expect(blocks[0].url).toBe(address);
  for (const field of ['description', 'dateModified', 'isPartOf', 'about', 'publisher', 'image']) {
    expect(blocks[0][field], `the TechArticle carries ${field}`).toBeTruthy();
  }

  const sitemap = await (await request.get(BASE + '/sitemap.xml')).text();
  const entry = sitemap.match(new RegExp(`<url>\\s*<loc>${address}</loc>[\\s\\S]*?</url>`))?.[0] ?? '';
  expect(entry, `the served sitemap lists ${address}`).not.toBe('');
  expect(entry.match(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/)?.[1], 'its entry carries the page\'s dateModified').toBe(blocks[0].dateModified);

  const slashed = await request.get(BASE + PATH + '/', { maxRedirects: 0 });
  expect(slashed.status()).toBe(301);
  expect(slashed.headers().location).toBe(PATH);
});

test('Run a digital twin opens the demo\'s Digital twin tab with the worked example filled in, its run names the example\'s scenario, and its second line says this server\'s keys', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(PATH);
    await ready(page);
    const key = page.getByRole('link', { name: "Run a digital twin, on this server's keys", exact: true });
    await expect(key).toBeVisible();
    await expect(key.locator('.lp-key-line')).toHaveText("On this server's keys");
    await expect(key).toHaveAttribute('href', '/sim?tab=quickstart&make=twin&twin=product-first-week');
    let posted: { scenarioId?: string; subject?: unknown; intervention?: unknown } | undefined;
    await page.route('**/api/quickstart/simulate-intervention', async (route) => {
      posted = route.request().postDataJSON();
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Held by the test.' }) });
    });
    await key.click();
    // The tab reads the worked example from the address, then drops the parameter, so a reload keeps the visitor's edits.
    await expect(page).toHaveURL(BASE + '/sim?tab=quickstart&make=twin');
    await expect(twinStartKey(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Person · product change', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('twin-example-blurb')).toHaveText('First Week With a Tool: a shift nurse new to the tool meets a three-step setup in short breaks on a phone.');
    const subject = page.getByRole('group', { name: 'Subject', exact: true });
    await expect(subject.getByLabel('ID', { exact: true })).toHaveValue('persona-dana');
    await expect(subject.getByLabel('Name', { exact: true })).toHaveValue('Dana Okafor');
    const change = page.getByRole('group', { name: 'Intervention', exact: true });
    await expect(change.getByLabel('Name', { exact: true })).toHaveValue('Three-step setup');
    // No patient and no clinical measure is in the filled fields.
    const filled = await page.locator('[class*="formGrid"]').first().evaluate((root) => [...root.querySelectorAll('input, textarea')].map((field) => (field as HTMLInputElement).value).join(' '));
    expect(filled).not.toMatch(/patient|hba1c|glucose|semaglutide|bmi/i);
    await pressTwinStart(page);
    await expect.poll(() => posted?.scenarioId, { message: 'the run names the worked example\'s scenario' }).toBe('product-first-week');
    // The tab's run sends the docs' example whole: the request the page shows, with the tab's own run key and keys.
    const shown = JSON.parse(TWIN_REQUEST) as { subject: unknown; intervention: unknown; scenarioId: string; options: unknown };
    expect(posted?.subject).toEqual(shown.subject);
    expect(posted?.intervention).toEqual(shown.intervention);
    expect(posted?.scenarioId).toBe(shown.scenarioId);
    expect((posted as { options?: unknown } | undefined)?.options).toEqual(shown.options);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('on the hosted demo the run key says a free run of 2 turns, and the page counts its demo-open and copy under its own path', async ({ browser }) => {
  const agent = `paracosm-twin-page-e2e/${Math.random().toString(36).slice(2, 10)}`;
  const { page, errors, close } = await open(browser, 'light', { base: HOSTED, viewport: { width: 1440, height: 900 }, userAgent: agent, route: VENDOR_HOSTS });
  try {
    await page.goto(PATH);
    await ready(page);
    const consent = page.getByRole('region', { name: 'Analytics choices' });
    await consent.getByRole('button', { name: 'Accept all', exact: true }).click();
    await expect(consent).toBeHidden();
    const key = page.getByRole('link', { name: 'Run a digital twin, a free run, 2 turns', exact: true });
    await expect(key.locator('.lp-key-line')).toHaveText('A free run, 2 turns');
    await page.locator('main .sp-ways').getByRole('button', { name: 'Copy the install command' }).click();
    await expect(page.locator('main .sp-ways .lp-copy')).toHaveText('Copied');
    await key.click();
    await expect(page).toHaveURL(HOSTED + '/sim?tab=quickstart&make=twin');
    await expect.poll(() => forwarded(agent), { timeout: 10_000 }).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'lp_demo_open', url: 'https://paracosm.agentos.sh/digital-twin', props: { from: 'twin_page', state: 'unknown' } }),
      expect.objectContaining({ name: 'lp_copy', url: 'https://paracosm.agentos.sh/digital-twin', props: { what: 'install', result: 'copied' } }),
    ]));
    const sent = (await forwarded(agent)).filter(event => event.name === 'lp_demo_open' || event.name === 'lp_copy');
    expect(sent, 'one demo-open and one copy').toHaveLength(2);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('API request lands on "The call" with focus on its heading', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  try {
    await page.goto(PATH);
    await ready(page);
    await page.getByRole('link', { name: 'API request', exact: true }).click();
    const heading = page.getByRole('heading', { level: 2, name: 'The call', exact: true });
    await expect(heading).toBeFocused();
    await expect(page).toHaveURL(BASE + PATH + '#the-call');
    const box = (await heading.boundingBox())!;
    expect(box.y, 'the heading is in view').toBeGreaterThanOrEqual(0);
    expect(box.y, 'the heading stands near the top of the view').toBeLessThan(200);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('Copy on the install line copies the command without its prompt and reads Copied for two seconds', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(PATH);
    await ready(page);
    const copy = page.locator('main .sp-ways').getByRole('button', { name: 'Copy the install command', exact: true });
    await expect(copy).toBeVisible();
    expect(await copy.evaluate(el => getComputedStyle(el).opacity), 'Copy is shown at rest').toBe('1');
    await copy.click();
    await expect(copy).toHaveText('Copied');
    await expect(page.locator('main .sp-ways .lp-copy-status')).toHaveText('The line was copied.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install paracosm');
    await expect(copy).toHaveText('Copy', { timeout: 3_500 });
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('a refused copy of the install line says so under the row and selects the line', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 390, height: 844 }, refuseCopy: true });
  try {
    await page.goto(PATH);
    await ready(page);
    await page.locator('main .sp-ways').getByRole('button', { name: 'Copy the install command', exact: true }).click();
    const status = page.locator('main .sp-ways .lp-copy-status');
    await expect(status).toHaveText('The browser did not copy the line. Select it and copy it.');
    await expect(status).toBeVisible();
    expect(await page.evaluate(() => String(window.getSelection()))).toBe('npm install paracosm');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('the run key and API request share a row with the install line under them on a phone, and the three stand in one row at 768 px', async ({ browser }) => {
  for (const look of LOOKS) {
    for (const width of [320, 360, 390, 430, 480, 768]) {
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: 900 } });
      try {
        await page.goto(PATH);
        await ready(page);
        const [run, request, install, copy] = await rowBoxes(page);
        for (const control of [run, request, install, copy]) {
          expect(control.height, `${control.name} is 44 px tall or more at ${width} px`).toBeGreaterThanOrEqual(44);
        }
        expect(sameRow(run, request), `the run key and API request share a row at ${width} px`).toBe(true);
        expect(request.left, `API request stands after the run key, clear of it, at ${width} px`).toBeGreaterThanOrEqual(run.right);
        if (width < 768) {
          expect(install.top, `the install line stands under the keys at ${width} px`).toBeGreaterThanOrEqual(Math.max(run.bottom, request.bottom));
          expect(request.right - request.left, `API request is 88 px wide or more at ${width} px`).toBeGreaterThanOrEqual(88);
        } else {
          expect(sameRow(run, install), 'the three stand in one row at 768 px').toBe(true);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `nothing scrolls sideways at ${width} px`).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  }
});

test('the keyboard goes from the heading to the run key, API request, the install line and Copy, each with its ring', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(PATH);
    await ready(page);
    await page.locator('h1').evaluate((el) => { (el as HTMLElement).tabIndex = -1; (el as HTMLElement).focus(); });
    const order: Array<{ name: string; ring: boolean }> = [];
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const cs = getComputedStyle(el);
        return { name: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '', ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 };
      }));
    }
    expect(order.map(o => o.name)).toEqual(["Run a digital twin, on this server's keys", 'API request', 'Install command', 'Copy the install command']);
    for (const stop of order) expect(stop.ring, `${stop.name} shows its ring`).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

// Feature 3: the clip of the worked example under the keys.
const clip = (page: Page) => page.locator('main figure.sp-clip');
const clipVideo = (page: Page) => clip(page).locator('video');
const playKey = (page: Page) => clip(page).locator('.sp-clip-play');
/** The clip's state as the browser holds it. */
const clipState = (page: Page) => clipVideo(page).evaluate((video: HTMLVideoElement) => ({
  paused: video.paused,
  time: video.currentTime,
  controls: video.controls,
  preload: video.preload,
  buffered: video.buffered.length ? video.buffered.end(video.buffered.length - 1) : 0,
  duration: video.duration,
}));

test('feature 3, QA 1 and 2: the clip shows its poster, nothing plays, and nothing of the clip is fetched before a press', async ({ browser }) => {
  for (const [look, viewport] of [['light', { width: 1440, height: 900 }], ['dark', { width: 390, height: 844 }]] as const) {
    const { page, errors, close } = await open(browser, look, { viewport });
    try {
      // The network log before any press: the poster loads, the clip's files do not.
      const fetched: string[] = [];
      page.on('request', (request) => { if (/\/demo\/digital-twin-first-week\.(?:mp4|webm)$/.test(new URL(request.url()).pathname)) fetched.push(request.url()); });
      await page.goto(PATH);
      await ready(page);
      await expect(clipVideo(page)).toBeVisible();
      await expect(clipVideo(page)).toHaveAttribute('poster', '/demo/digital-twin-first-week-poster.jpg');
      await expect(clipVideo(page)).toHaveAccessibleName("A twin run in the demo's Digital twin tab");
      await expect(clip(page).locator('figcaption')).toHaveText("A twin run in the demo's Digital twin tab: the subject and the change go in, the turns arrive, the result opens.");
      await page.waitForTimeout(1500);
      const state = await clipState(page);
      expect(state.paused, 'nothing plays before a press').toBe(true);
      expect(state.time).toBe(0);
      expect(state.controls, 'no control is drawn over the poster').toBe(false);
      // At about half a megabyte, a metadata preload reads the whole clip, so the page preloads none of it.
      expect(state.preload).toBe('none');
      expect(state.buffered, 'nothing of the clip is buffered before a press').toBe(0);
      expect(fetched, 'no request for the clip before a press').toEqual([]);
      if (viewport.width === 390) {
        // The first 120 px of the clip are inside the first 844 px of a phone.
        const box = await clipVideo(page).boundingBox();
        expect(box && box.y + 120 <= 844, `the clip starts at ${box?.y}`).toBe(true);
      }
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

test('feature 3, QA 3: Play the clip plays it from the keyboard and reads Pause the clip, and a second press pauses it', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(PATH);
    await ready(page);
    const key = playKey(page);
    await expect(key).toBeVisible();
    await expect(key).toHaveText('Play the clip');
    await expect(key).toHaveAttribute('aria-pressed', 'false');
    await key.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await clipState(page)).paused, { message: 'the clip plays' }).toBe(false);
    await expect(key).toHaveText('Pause the clip');
    await expect(key).toHaveAttribute('aria-pressed', 'true');
    expect((await clipState(page)).controls, 'the player\'s own controls show once it plays').toBe(true);
    await expect.poll(async () => (await clipState(page)).time).toBeGreaterThan(0);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await clipState(page)).paused, { message: 'the clip pauses' }).toBe(true);
    await expect(key).toHaveText('Play the clip');
    await expect(key).toHaveAttribute('aria-pressed', 'false');
    await expect(clip(page).locator('.sp-clip-error')).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('feature 3, QA 4 and 5: under reduced motion the poster stands until a press, and a clip that does not load says so under it', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    await page.route(/\/demo\/digital-twin-first-week\.(webm|mp4)$/, (route) => route.abort());
    await page.goto(PATH);
    await ready(page);
    expect((await clipState(page)).paused).toBe(true);
    await playKey(page).click();
    await expect(clip(page).locator('.sp-clip-error')).toHaveText("The clip did not load. The picture shows the same run's result.");
    await expect(clip(page).locator('.sp-clip-error')).toBeVisible();
    await expect(clipVideo(page)).toHaveAttribute('poster', '/demo/digital-twin-first-week-poster.jpg');
    await expect(playKey(page)).toHaveText('Play the clip');
    // The error stands under the poster, not over it.
    const frame = await clip(page).locator('.sp-clip-frame').boundingBox();
    const said = await clip(page).locator('.sp-clip-error').boundingBox();
    expect(frame && said && said.y >= frame.y + frame.height).toBe(true);
    // A second press tries the clip again and says so again.
    await playKey(page).click();
    await expect(clip(page).locator('.sp-clip-error')).toBeVisible();
    await expect(playKey(page)).toHaveText('Play the clip');
    await expect(playKey(page)).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('feature 3, QA 6: What the clip shows opens the clip\'s caption lines as a list, in place', async ({ browser, request }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 390, height: 844 } });
  try {
    await page.goto(PATH);
    await ready(page);
    const vtt = await (await request.get(BASE + '/demo/digital-twin-first-week.vtt')).text();
    const cues = vtt.replace(/\r/g, '').split(/\n{2,}/).flatMap((block) => {
      const rows = block.split('\n').map((row) => row.trim()).filter(Boolean);
      const at = rows.findIndex((row) => row.includes('-->'));
      return at === -1 ? [] : [rows.slice(at + 1).join(' ')];
    });
    expect(cues.length).toBe(3);
    const fold = clip(page).locator('details.sp-clip-lines');
    const title = fold.locator('summary');
    await expect(title).toHaveText('What the clip shows');
    expect((await title.boundingBox())?.height ?? 0, 'the fold\'s title row is 48 px tall').toBeGreaterThanOrEqual(48);
    await title.click();
    await expect(fold).toHaveAttribute('open', '');
    await expect(fold.locator('li')).toHaveText(cues);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const look of LOOKS) {
  test(`feature 3, QA 8: nothing is drawn over the poster, and Play the clip and What the clip shows share one row at 320, 390 and 1440 px, ${look}`, async ({ browser }) => {
    for (const width of [320, 390, 1440]) {
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: 900 } });
      try {
        await page.goto(PATH);
        await ready(page);
        const frame = await clip(page).locator('.sp-clip-frame').boundingBox();
        expect(frame, `${width} px: the clip's frame`).not.toBeNull();
        // At 16 to 9, the column's width.
        expect(Math.abs(frame!.width / frame!.height - 16 / 9), `${width} px: 16 to 9`).toBeLessThan(0.02);
        const onTop = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null, { x: frame!.x + frame!.width / 2, y: frame!.y + frame!.height / 2 });
        expect(onTop, `${width} px: the poster is what the middle of the frame shows`).toBe('VIDEO');
        const key = await playKey(page).boundingBox();
        const title = await clip(page).locator('summary').boundingBox();
        expect(key && title, `${width} px: both are shown`).toBeTruthy();
        expect(key!.y, `${width} px: the row is under the poster`).toBeGreaterThanOrEqual(frame!.y + frame!.height);
        expect(Math.abs((key!.y + key!.height / 2) - (title!.y + title!.height / 2)), `${width} px: one row`).toBeLessThan(6);
        expect(key!.height, `${width} px: Play the clip is 44 px tall`).toBeGreaterThanOrEqual(44);
        expect(key!.width, `${width} px: Play the clip is 120 px wide or more`).toBeGreaterThanOrEqual(120);
        expect(title!.x, `${width} px: the fold's title beside the key`).toBeGreaterThan(key!.x + key!.width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} px: no sideways scroll`).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  });
}

test('feature 3, QA 8 at 200 per cent text: Play the clip and Pause the clip wrap inside the key, no word cut, at 320 px', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 320, height: 900 } });
  try {
    await page.goto(PATH);
    await ready(page);
    await scaleText(page, 2);
    const key = playKey(page);
    for (const label of ['Play the clip', 'Pause the clip']) {
      // The page's script writes these two labels; each is set here as it sets them.
      await key.evaluate((el, words) => { el.textContent = words; }, label);
      const fit = await key.evaluate((el) => ({ over: el.scrollWidth - el.clientWidth, wraps: getComputedStyle(el).whiteSpace }));
      expect(fit.wraps, `${label}: the label may wrap`).not.toBe('nowrap');
      expect(fit.over, `${label}: no word runs past the key`).toBeLessThanOrEqual(1);
      const faults = await spacingFaults(key);
      expect(faults.cut, `${label}: no word cut at 200 per cent text`).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no sideways scroll').toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the call holds the docs' request, response and TypeScript example, each Copy shown at rest, at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        await page.goto(PATH);
        await ready(page);
        const call = page.locator('main section.sp-call');
        await expect(call.getByRole('heading', { level: 2 })).toHaveText('The call');
        expect(await call.getByRole('heading', { level: 3 }).allTextContents()).toEqual(['Over HTTP', 'In TypeScript, with the control arm']);
        const panes = [
          { region: 'The request', copy: 'Copy the request', code: TWIN_REQUEST },
          { region: 'The 200 response', copy: 'Copy the response', code: TWIN_RESPONSE },
          { region: 'The TypeScript example', copy: 'Copy the TypeScript example', code: TWIN_TYPESCRIPT },
        ];
        for (const pane of panes) {
          const region = call.getByRole('region', { name: pane.region, exact: true });
          expect(await region.evaluate(el => el.textContent), `${pane.region} is the docs' own`).toBe(pane.code);
          const copy = call.getByRole('button', { name: pane.copy, exact: true });
          await expect(copy).toBeVisible();
          expect(await copy.evaluate(el => getComputedStyle(el).opacity), `${pane.copy} is shown without pointing at it`).toBe('1');
          const box = (await copy.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(88);
          expect(await region.evaluate(el => el.getBoundingClientRect().height), `${pane.region} is 480 px tall or less`).toBeLessThanOrEqual(481);
        }
        await expect(call.getByRole('link', { name: 'Every field and status code', exact: true })).toHaveAttribute('href', 'https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md#post-apiquickstartsimulate-intervention');
        const [request, response] = await Promise.all(['The request', 'The 200 response'].map(name => call.getByRole('region', { name, exact: true }).boundingBox()));
        expect(request && response, 'both panes are drawn').toBeTruthy();
        const span = (box: { y: number; height: number }) => ({ top: box.y, bottom: box.y + box.height });
        if (viewport.width >= 1440) expect(sameRow(span(request!), span(response!)), 'the request and the response stand side by side').toBe(true);
        else expect(response!.y, 'the response stands under the request').toBeGreaterThanOrEqual(request!.y + request!.height);
        const measured = await measureText(page, call);
        expect(failures(measured).map(saidOf), `words under their floors in the call at ${viewport.width} px, ${look}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the page does not scroll sideways').toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('the panes stack at 768 px and the page does not scroll sideways at 320 px', async ({ browser }) => {
  for (const width of [320, 768]) {
    const { page, errors, close } = await open(browser, 'dark', { viewport: { width, height: 900 } });
    try {
      await page.goto(PATH);
      await ready(page);
      const call = page.locator('main section.sp-call');
      const [request, response] = await Promise.all(['The request', 'The 200 response'].map(name => call.getByRole('region', { name, exact: true }).boundingBox()));
      expect(response!.y, `the response stands under the request at ${width} px`).toBeGreaterThanOrEqual(request!.y + request!.height);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `the page does not scroll sideways at ${width} px`).toBeLessThanOrEqual(1);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

test('Copy on the request copies the whole request and reads Copied for two seconds', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(PATH);
    await ready(page);
    const copy = page.getByRole('button', { name: 'Copy the request', exact: true });
    await copy.click();
    await expect(copy).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(TWIN_REQUEST);
    await expect(copy).toHaveText('Copy', { timeout: 3_500 });
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('a refused copy of the TypeScript example is said in its pane\'s status line', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 390, height: 844 }, refuseCopy: true });
  try {
    await page.goto(PATH);
    await ready(page);
    await page.getByRole('button', { name: 'Copy the TypeScript example', exact: true }).click();
    const pane = page.locator('main section.sp-call .lp-code').filter({ has: page.getByRole('region', { name: 'The TypeScript example', exact: true }) });
    await expect(pane.locator('.lp-code-status')).toHaveText('The browser did not copy the code. Select it and copy it.');
    await expect(pane.locator('.lp-code-status')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

/** Serves /digital-twin written with a recording of test data, its assets from the real server. */
async function withRecording(page: Page, turns: number): Promise<void> {
  const version = await page.evaluate(async (base) => {
    const html = await (await fetch(base + '/about')).text();
    return html.match(/landing\.css\?v=([^"]+)"/)?.[1] ?? 'test';
  }, BASE);
  await page.route(BASE + PATH, route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: sitePageHtml('digital-twin', { version: decodeURIComponent(version), landingHtml: null, keyIdleMinutes: 30, hostedDemo: false, twinTurns: 2, twinRecording: twinRecordingFixture(turns) }),
  }));
}

test('one run, two arms says where each arm runs, and this build draws the recorded run', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(PATH);
    await ready(page);
    const section = page.locator('main section').filter({ has: page.getByRole('heading', { level: 2, name: 'One run, two arms', exact: true }) });
    await expect(section).toContainText("Over HTTP, the same request with no intervention runs the control arm. From TypeScript it is twin.simulate(). In the demo's tab, start the arm with the change, then press Run the subject with no change on its Result: both arms show in one chart for each figure.");
    const figure = section.getByRole('figure', { name: 'The worked example, turn by turn, with the change and as the control' });
    await expect(figure).toBeVisible();
    await expect(figure).toContainText('With the change');
    await expect(figure).toContainText('Control');
    const recording = readTwinRecording();
    expect(recording, 'assets/digital-twin-recording.json passes its schema').not.toBeNull();
    await expect(figure).toContainText(recording!.arms.treated.turns[0].decision);
    await expect(figure).not.toContainText('The recorded run is not in this build.');
    expect(failures(await measureText(page, section)).map(saidOf)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const look of LOOKS) {
  test(`with a recording, With the change stands over Control, a turn over the same turn, at 1,440 px in the ${look} look`, async ({ browser }) => {
    for (const turns of [1, 2, 6]) {
      const { page, errors, close } = await open(browser, look, { viewport: { width: 1440, height: 900 } });
      try {
        await page.goto('/about');
        await withRecording(page, turns);
        await page.goto(PATH);
        await ready(page);
        const figure = page.getByRole('figure', { name: 'The worked example, turn by turn, with the change and as the control' });
        const wide = figure.locator('.sp-arms-wide');
        await expect(wide).toBeVisible();
        await expect(figure.locator('.sp-arms-narrow')).toBeHidden();
        const rows = wide.locator('.sp-arm-row');
        await expect(rows).toHaveCount(2);
        await expect(rows.nth(0).locator('.sp-arm-name')).toHaveText('With the change');
        await expect(rows.nth(1).locator('.sp-arm-name')).toHaveText('Control');
        const treated = await rows.nth(0).locator('.sp-turn').evaluateAll(cells => cells.map(c => c.getBoundingClientRect()).map(b => ({ left: Math.round(b.left), top: b.top, width: b.width })));
        const control = await rows.nth(1).locator('.sp-turn').evaluateAll(cells => cells.map(c => c.getBoundingClientRect()).map(b => ({ left: Math.round(b.left), top: b.top, width: b.width })));
        expect(treated).toHaveLength(turns);
        expect(control).toHaveLength(turns);
        for (let i = 0; i < turns; i += 1) {
          expect(control[i].left, `turn ${i + 1} of Control stands under turn ${i + 1} of With the change`).toBe(treated[i].left);
          expect(control[i].top).toBeGreaterThan(treated[i].top);
        }
        expect(new Set(treated.map(c => Math.round(c.top))).size, `the ${turns} turns stand in one row`).toBe(1);
        const panel = (await wide.boundingBox())!;
        const last = treated[turns - 1];
        expect(Math.abs(panel.x + panel.width - (last.left + last.width)), `the ${turns} turns fill the figure's width`).toBeLessThanOrEqual(2);
        if (turns === 2) {
          const columns = await rows.nth(0).locator('.sp-turn').first().locator('.sp-measure')
            .evaluateAll(cells => new Set(cells.map(c => Math.round(c.getBoundingClientRect().left))).size);
          expect(columns, 'at 2 turns a turn sets its measures in columns').toBeGreaterThanOrEqual(2);
        }
        expect(await wide.getByRole('group', { name: 'Turn 1' }).count()).toBe(2);
        expect(failures(await measureText(page, figure)).map(saidOf), `figure words under their floors at ${turns} turns`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
        if (turns === 2) {
          mkdirSync(OUT, { recursive: true });
          await figure.screenshot({ path: `${OUT}/figure-test-data-1440-${look}.png` });
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  });
}

test('on a phone the arm switch is a radio group the arrow keys move, and each value carries the other arm\'s', async ({ browser }) => {
  for (const turns of [1, 6]) {
    for (const look of LOOKS) {
      const { page, errors, close } = await open(browser, look, { viewport: { width: 390, height: 844 } });
      try {
        await page.goto('/about');
        await withRecording(page, turns);
        await page.goto(PATH);
        await ready(page);
        const figure = page.getByRole('figure', { name: 'The worked example, turn by turn, with the change and as the control' });
        await expect(figure.locator('.sp-arms-wide')).toBeHidden();
        const group = figure.getByRole('group', { name: 'Arm' });
        const withChange = group.getByRole('radio', { name: 'With the change' });
        const controlArm = group.getByRole('radio', { name: 'Control' });
        await expect(withChange).toBeChecked();
        const treatedList = figure.locator('.sp-arm-list[data-arm="treated"]');
        const controlList = figure.locator('.sp-arm-list[data-arm="control"]');
        await expect(treatedList).toBeVisible();
        await expect(controlList).toBeHidden();
        await expect(treatedList.locator('.sp-turn')).toHaveCount(turns);
        // Press Control: the list shows the control arm, each value with the other arm's under it.
        await figure.locator('.sp-arm-key').filter({ hasText: 'Control' }).click();
        await expect(controlArm).toBeChecked();
        await expect(controlList).toBeVisible();
        await expect(treatedList).toBeHidden();
        await expect(controlList.locator('.sp-turn').first().locator('.sp-other').first()).toHaveText(/^With the change /);
        // The arrow keys move the choice inside the group.
        await controlArm.focus();
        await page.keyboard.press('ArrowLeft');
        await expect(withChange).toBeChecked();
        await expect(withChange).toBeFocused();
        await expect(treatedList).toBeVisible();
        for (const key of await group.locator('.sp-arm-key').all()) {
          const box = (await key.boundingBox())!;
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.width).toBeGreaterThanOrEqual(120);
        }
        expect(failures(await measureText(page, figure)).map(saidOf), `figure words under their floors at ${turns} turns, ${look}`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
        if (turns === 6) {
          mkdirSync(OUT, { recursive: true });
          await figure.screenshot({ path: `${OUT}/figure-test-data-390-${look}.png` });
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  }
});

test('what a twin run tells you: what it is for, this server\'s keys, and the five ways on', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  try {
    await page.goto(PATH);
    await ready(page);
    const section = page.locator('main section').filter({ has: page.getByRole('heading', { level: 2, name: 'What a twin run tells you', exact: true }) });
    await expect(section).toContainText('Use it before research, to find the objections and edge cases worth testing with real people.');
    await expect(section).toContainText('Runs on this server use its own API keys.');
    const links = section.locator('.sp-next a');
    expect(await links.evaluateAll(as => as.map(a => [a.textContent, a.getAttribute('href')]))).toEqual([
      ["the demo's Digital twin tab", '/sim?tab=quickstart&make=twin&twin=product-first-week'],
      ['the FAQ', '/faq'],
      ['the HTTP API docs', 'https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md#post-apiquickstartsimulate-intervention'],
      ['GitHub', 'https://github.com/framerslab/paracosm'],
      ['npm', 'https://www.npmjs.com/package/paracosm'],
    ]);
    await section.getByRole('link', { name: 'the FAQ', exact: true }).click();
    await expect(page).toHaveURL(BASE + '/faq');
    await page.goBack();
    await section.getByRole('link', { name: "the demo's Digital twin tab", exact: true }).click();
    await expect(page).toHaveURL(BASE + '/sim?tab=quickstart&make=twin');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('the last block\'s paragraphs are 18 px at 1.55 and at most 72 characters a line at 1,440 px', async ({ browser }) => {
  for (const look of LOOKS) {
    const { page, errors, close } = await open(browser, look, { viewport: { width: 1440, height: 900 } });
    try {
      await page.goto(PATH);
      await ready(page);
      const section = page.locator('main section').filter({ has: page.getByRole('heading', { level: 2, name: 'What a twin run tells you', exact: true }) });
      for (const paragraph of await section.locator('p').all()) {
        const type = await typeOf(paragraph);
        expect(type.size).toBe('18px');
        expect(parseFloat(type.line) / 18).toBeCloseTo(1.55, 2);
        const longest = Math.max(...(await linesOf(paragraph)).map(line => line.length));
        expect(longest, 'at most 72 characters a line').toBeLessThanOrEqual(72);
      }
      expect(failures(await measureText(page, section)).map(saidOf)).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

// Feature 7: the ways in and back.

test('More holds Digital twin API with its line above the FAQ, and the menu closes by Escape and by a press outside', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto('/');
    await ready(page);
    const more = page.locator('.sh-bar .sh-more');
    await more.click();
    const menu = page.locator('#sh-menu');
    await expect(menu).toBeVisible();
    const paracosm = menu.getByRole('group', { name: 'Paracosm', exact: true });
    await expect(paracosm.locator('.sh-item-name')).toHaveText(['How it works', 'Features', 'Digital twin API', 'FAQ', 'Contact']);
    const row = menu.locator('a.sh-item[href="/digital-twin"]');
    await expect(row).toContainText('Digital twin API');
    await expect(row).toContainText('One subject, one change, and a control run.');
    expect((await row.boundingBox())!.height, 'the row is 48 px tall or more').toBeGreaterThanOrEqual(48);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();
    await more.click();
    await expect(menu).toBeVisible();
    await page.locator('#lp-title').click({ position: { x: 4, y: 4 } });
    await expect(menu).toBeHidden();
    await more.click();
    await row.click();
    await expect(page).toHaveURL(BASE + PATH);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`on /digital-twin More carries the page's mark and its row is the current page at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        await page.goto(PATH);
        await ready(page);
        const more = page.locator('.sh-bar .sh-more');
        await expect(more).toHaveAttribute('aria-current', 'page');
        await more.click();
        await expect(page.locator('#sh-menu a.sh-item[href="/digital-twin"]')).toHaveAttribute('aria-current', 'page');
        await page.keyboard.press('Escape');
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('the header stays one row on /digital-twin at 360, 430 and 480 px', async ({ browser }) => {
  for (const look of LOOKS) {
    for (const width of [360, 430, 480]) {
      const { page, errors, close } = await open(browser, look, { viewport: { width, height: 900 } });
      try {
        await page.goto(PATH);
        await ready(page);
        expect(await headerInOneRow(page), `the header is one row at ${width} px, ${look}`).toBe(true);
        expect(await page.locator('.sh-bar .sh-keys > .sh-key').evaluateAll(keys => keys.filter(k => k.getClientRects().length > 0).length), 'more than one control in the row').toBeGreaterThan(1);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    }
  }
});

test('the foot of /about links Digital twin API after Docs', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto('/about');
    await ready(page);
    const names = await page.getByRole('contentinfo').getByRole('navigation', { name: 'Footer', exact: true }).getByRole('link').allTextContents();
    expect(names.slice(0, 3).map(n => n.trim())).toEqual(['Demo', 'Docs', 'Digital twin API']);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Digital twin API', exact: true })).toHaveAttribute('href', '/digital-twin');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('the words "digital twin API" in the home page\'s lead open /digital-twin', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  try {
    await page.goto('/');
    await ready(page);
    const link = page.locator('.lp-lead').getByRole('link', { name: 'digital twin API', exact: true });
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL(BASE + PATH);
    await expect(page.locator('h1')).toHaveText(H1);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('the FAQ\'s digital twin answer links the page, and the llms files list it with its line', async ({ browser, request }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    // The question's address opens its answer (site-pages.spec.ts).
    await page.goto('/faq#q-twin');
    await ready(page);
    const answer = page.locator('.sp-qa').filter({ has: page.locator('h3#q-twin') });
    await expect(answer.getByRole('link', { name: 'digital twin API page', exact: true })).toHaveAttribute('href', '/digital-twin');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
  const line = 'Digital twin API: one subject, one intervention and a control arm with the same seed, with the request and response of POST /api/quickstart/simulate-intervention: https://paracosm.agentos.sh/digital-twin';
  for (const file of ['/llms.txt', '/llms-full.txt']) {
    const res = await request.get(BASE + file);
    expect(res.status(), `${file} answers 200`).toBe(200);
    expect(await res.text(), `${file} lists the page with its line`).toContain(line);
  }
});

test('a fragment that is no valid escape leaves every Copy key shown and working', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(PATH + '#%E0');
    await ready(page);
    for (const name of ['Copy the install command', 'Copy the request', 'Copy the response', 'Copy the TypeScript example']) {
      await expect(page.getByRole('button', { name, exact: true }), `${name} is shown`).toBeVisible();
    }
    const copy = page.getByRole('button', { name: 'Copy the request', exact: true });
    await copy.click();
    await expect(copy).toHaveText('Copied');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});
