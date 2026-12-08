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
 * - no page error.
 *
 * It writes a picture of the page at each width and look, at 2x, into
 * test-pictures/digital-twin-page/ for the pull request.
 */
import { test, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { failures, measureText, saidOf, spacingFaults } from '../support/readability.js';
import { footOf } from '../support/site-foot.js';
import { scaleText } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The page is read from the local server this suite starts.');

const BASE = 'http://127.0.0.1:3456';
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
        expect(failures(measured).map(saidOf), `words under their floors at ${viewport.width} px, ${look}`).toEqual([]);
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
        const faults = await spacingFaults(page.locator('main .sp-head'));
        expect(faults.cut, 'no word cut at 200 per cent text').toEqual([]);
        expect(faults.overlaps, 'no word over another at 200 per cent text').toEqual([]);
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
  expect(head).toMatch(/<meta property="og:image" content="https:\/\/paracosm\.agentos\.sh\/brand\/social\/[^"]+\.png">/);
  const image = head.match(/<meta property="og:image" content="https:\/\/paracosm\.agentos\.sh(\/[^"]+)">/)![1];
  const card = await request.get(BASE + image);
  expect(card.status(), 'the share card the page names is served').toBe(200);
  expect(card.headers()['content-type']).toMatch(/^image\/png/);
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
