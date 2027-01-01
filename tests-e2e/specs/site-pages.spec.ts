/**
 * The About, FAQ, Contact, Privacy and Terms pages, served by the real server
 * at /about, /faq, /contact, /privacy and /terms, and the one foot of every
 * page.
 *
 * What it proves, at 390 by 844 and 1,440 by 900 px in both looks:
 * - About, FAQ and Contact open from More, which names the current page;
 * - the menu lays its rows out to its width and never scrolls sideways;
 * - the header stays one row on each page;
 * - the Contact page shows team@frame.dev as a mailto link, the GitHub issues
 *   and the repository, and no form;
 * - the FAQ page shows each question as a heading with its answer under it;
 * - /privacy and /terms answer 200 as pages of their own in the frame /about
 *   uses: the one header and foot, one h1, the same type, width and heading
 *   styles, an "Updated" line with its date, a canonical link, a description,
 *   Open Graph tags, no noindex and an entry with a date in the served
 *   sitemap; Privacy carries the disclosures and Terms its clauses;
 * - the landing page holds no Privacy or Terms section, its foot's legal
 *   links open the pages, and a link to its old #privacy or #terms fragment
 *   opens the page;
 * - body text and headings are 18 px at 12:1 or more and every other word
 *   15 px at 7:1 or more, measured from computed styles, in the page and its
 *   foot;
 * - the foot is the same on /, /about, /faq, /contact, /privacy, /terms,
 *   /docs, /sim, a missing page and the email unsubscribe page: the same
 *   links in the same order (Demo, Docs, Digital twin API, GitHub, npm,
 *   Blog, About, FAQ, Contact, Privacy, Terms, and Analytics choices where
 *   the consent bar runs), then Frame.dev's social keys, on one row at every
 *   width, which scrolls sideways with Earlier and Later at its ends where
 *   it is wider than the foot; then one line naming Paracosm, Apache-2.0,
 *   Frame.dev and AgentOS with Hide foot at its right; it stands 120 px tall
 *   or less at 320 and 390 px and 88 px or less at 768 and 1,440 px, and
 *   every link and key is a 44 px target;
 * - Hide foot folds the foot to one 44 px line holding Show links on every
 *   page, the fold holds after a reload and on every other page, and Show
 *   links opens it again; the dashboard's foot starts folded; with scripts
 *   off, or with storage refused on a new load, the foot stands open;
 * - the sitemap the server serves lists the five pages;
 * - no page error.
 *
 * The design round of issue #449 (docs/design/small-pages-2026-12-14/DECISIONS.md),
 * at 390 and 1,440 px:
 * - Contact gives team@frame.dev once, with a Copy key that puts it on the
 *   clipboard, then one row a way to reach the team, each with its words, its
 *   links and a 44 px key;
 * - the FAQ sets its search and its five groups in a column beside the
 *   questions; each question is a heading that opens its answer in place, the
 *   first of each group open, and its address opens it; the cost answer opens
 *   its group with the saved run's own figures and the forging answer opens
 *   its group with a tool the saved run forged and its judge's verdict; the
 *   search keeps the questions that match and says how many; with scripts off
 *   every answer is open;
 * - the docs home keeps its heading and explanation beside the README's
 *   Quickstart example and the install line, each with a Copy key; its search
 *   field opens the reference's search with the words in it; its seven modules
 *   stand as rows of 44 px or more, in two columns at 1,440 px, beside the
 *   reference's version, with the guides under them; inner pages keep their
 *   side tree;
 * - the conversation twin guide opens from the docs home at the site's text
 *   sizes, with one h1, and its wide tables and code scroll in their own boxes;
 * - About draws the saved run: the shared start, neutral, with every person
 *   alive, under the plain words "Same start", and each leader's timeline at
 *   its last turn with every person alive, the leader's name and how many are
 *   alive; every sentence of the live page stays under its heading;
 * - each of these pages and the API docs stand whole before their scripts run,
 *   the keys a script works in their places, and nothing moves once they have;
 * - the missing page and the unsubscribe page move a glider across a field,
 *   which stands still on a shorter field under reduced motion, and the
 *   missing page offers Watch a run beside Go to the home page.
 *
 * It writes a picture of each page at each width and look, at 2x, into
 * test-pictures/site-pages/ for the pull request.
 */
import { test, expect, type APIRequestContext, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { failures, measureText, saidOf } from '../support/readability.js';
import { FOOT_KEY, FOOT_LINKS, FOOT_SOCIALS, expectFoldedFoot, expectFootHoldsLargeText, expectShortFoot, foldFoot, foldKey, footNav, footOf, openFoot } from '../support/site-foot.js';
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

/** The legal pages: each a page of its own, reached from the foot of every page. */
const LEGAL_PAGES = [
  {
    name: 'privacy',
    path: '/privacy',
    h1: 'Privacy',
    clauses: ['Analytics and your choices', 'Cookies this site sets', 'Runs and replays', 'Usage limits', 'Your API keys', 'Children', 'Email', 'Your own install and questions'],
    says: ['Count visits: Plausible Analytics', 'Measure use: Google Analytics 4', 'Measure use: PostHog', 'Record sessions: Microsoft Clarity', 'paracosm_visitor', 'We keep your saved replay until ten newer runs are saved for your browser.'],
  },
  {
    name: 'terms',
    path: '/terms',
    h1: 'Terms',
    clauses: ['What this site is', 'The code and its license', 'The hosted demo and its limits', 'Your own API keys', 'Who can use it', 'Using it fairly', 'What a model writes', 'What you enter', 'Changes to the service', 'No warranty', 'Liability', 'Stopping', 'Law', 'Changes to these terms', 'Contact'],
    says: ['Framers Lab, Inc.', '1301 N Broadway STE 78768, Los Angeles, CA 90012', 'Apache License 2.0', 'each IP address has a daily run limit', "If you add your own API key, you confirm it is yours and that your provider's terms let you use it here.", "Under 18? You need a parent's or guardian's permission to use this. Not for children under 13.", 'the laws of the State of Delaware'],
  },
] as const;

/** Every page whose foot the suite reads on the plain server, with what its foot carries besides the links. */
const FOOT_PAGES = [
  { path: '/', credit: false },
  { path: '/about', credit: false },
  { path: '/faq', credit: false },
  { path: '/contact', credit: false },
  { path: '/privacy', credit: false },
  { path: '/terms', credit: false },
  // The API docs' foot also carries TypeDoc's credit.
  { path: '/docs', credit: true },
  { path: '/sim', credit: false },
  { path: '/no-such-small-page', credit: false },
  // The email unsubscribe page, here with a token that names no one.
  { path: '/unsubscribe?t=aaaa', credit: false },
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

/** The row's keys before More, in order: every one at 1,440 px, fewer on a phone. */
const ROW_KEYS = ['Run', 'Watch', 'Studio', 'Visualization', 'Library', 'Docs', 'About', 'Blog'] as const;

/**
 * The keys the row shows at a width, then More: every key at 1,440 px; Run,
 * Watch and Studio at 390 px; Run and Watch at 320 px, where the mark keeps
 * its place at the row's left end and Studio moves into More.
 */
function rowAt(width: number): string[] {
  return [...(width >= 1440 ? ROW_KEYS : ROW_KEYS.slice(0, width >= 390 ? 3 : 2)), 'More'];
}

/** Opens a page whose foot the suite reads, and waits for its header and its foot. */
async function openForFoot(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await ready(page);
  await footOf(page).waitFor();
}

/** The computed type of a part: what the frame's type scale sets. */
function typeOf(part: Locator): Promise<{ family: string; size: string; weight: string; line: string; colour: string }> {
  return part.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { family: cs.fontFamily, size: cs.fontSize, weight: cs.fontWeight, line: cs.lineHeight, colour: cs.color };
  });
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
          expect(names.slice(-15)).toEqual([
            'Reports',
            'Chat',
            'Settings',
            'How it works',
            'Features',
            'Digital twin API',
            'FAQ',
            'Contact',
            'AgentOS',
            'AgentOS Docs Home',
            'AgentOS Paracosm Guide',
            'Digital Twin API Guide',
            'TypeScript SDK Reference',
            'GitHub',
            'npm',
          ]);
          expect(names.filter(name => ['FAQ', 'About', 'Contact'].includes(name)))
            .toEqual(viewport.width >= 1440 ? ['FAQ', 'Contact'] : ['About', 'FAQ', 'Contact']);
          expect(await menu.evaluate(el => el.scrollWidth - el.clientWidth), 'the menu does not scroll sideways').toBeLessThanOrEqual(0);
          // About opens from its key where the row shows it, FAQ and Contact from More's menu.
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

          // The floors, in the page and its foot. The foot's words are links and labels, held at 15 px.
          for (const part of [page.locator('main'), page.locator('footer')]) {
            const measured = await measureText(page, part);
            expect(measured.length, 'the part has words to measure').toBeGreaterThan(0);
            if (await part.evaluate(el => el.tagName === 'MAIN')) {
              expect(measured.some(m => m.role === 'body'), 'the page marks its body text').toBe(true);
              expect(measured.some(m => m.role === 'heading'), 'the page marks its headings').toBe(true);
            }
            expect(failures(measured).map(saidOf), `words under their floors on ${target.path} at ${viewport.width} px, ${look}`).toEqual([]);
          }

          // The pull request's picture: the whole page where it is short, the first screen of the FAQ.
          if (target.name === 'about') await page.locator('main .sp-split[data-drawn]').waitFor();
          mkdirSync(OUT, { recursive: true });
          // The walk's last press leaves focus on More; the picture shows the page at rest.
          await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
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
    test(`Privacy and Terms are pages of their own in the shared frame at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      test.setTimeout(120_000);
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        // What /about sets, which both pages match: its header row, its h1, its section heading, its body text and its column.
        await page.goto('/about');
        await ready(page);
        const about = {
          row: await rowNames(page),
          header: (await page.locator('.sh-bar').boundingBox())!.height,
          h1: await typeOf(page.locator('main h1')),
          h2: await typeOf(page.locator('main h2.lp-h2').first()),
          body: await typeOf(page.locator('main .sp-text p').first()),
          column: await page.locator('main .lp-sec-col').first().evaluate((el) => {
            const box = el.getBoundingClientRect();
            return { left: Math.round(box.left), width: Math.round(box.width) };
          }),
          foot: await footOf(page).evaluate(el => el.innerHTML),
        };

        for (const target of LEGAL_PAGES) {
          const response = await page.goto(target.path);
          expect(response?.status(), `${target.path} answers 200`).toBe(200);
          await expect(page).toHaveURL(BASE + target.path);
          await ready(page);
          expect(await page.evaluate(() => document.documentElement.classList.contains('light')), `the ${look} look holds`).toBe(look === 'light');

          // One h1, the page's own, and the day its text last changed.
          await expect(page.locator('h1')).toHaveCount(1);
          await expect(page.locator('h1')).toHaveText(target.h1);
          const date = page.locator('main time[datetime]');
          await expect(date, `${target.path} carries one date`).toHaveCount(1);
          await expect(date).toBeVisible();
          await expect(date).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
          const updated = new Date((await date.getAttribute('datetime')) + 'T00:00:00Z');
          await expect(date).toHaveText(new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(updated));
          await expect(date.locator('..')).toHaveText(/^Updated .+\.$/);

          // Its clauses, each under a section heading a link can name, and what it must say.
          expect((await page.locator('main h2').allTextContents()).map(words => words.trim())).toEqual([...target.clauses]);
          for (const id of await page.locator('main h2').evaluateAll(headings => headings.map(heading => heading.id))) {
            expect(id, `every section heading of ${target.path} has an id`).toMatch(/^[a-z]+$/);
          }
          for (const words of target.says) await expect(page.locator('main'), `${target.path} says "${words}"`).toContainText(words);
          await expect(page.locator('main details'), `${target.path} folds nothing away`).toHaveCount(0);

          // The shared frame: the one header, the same type, width and heading styles as /about, and the one foot.
          await expect(page.locator('.sh-bar')).toHaveCount(1);
          expect(await rowNames(page)).toEqual(about.row);
          expect((await page.locator('.sh-bar').boundingBox())!.height, `${target.path}'s header is as tall as /about's`).toBe(about.header);
          expect(await typeOf(page.locator('main h1')), `${target.path}'s h1 is set as /about's`).toEqual(about.h1);
          expect(await typeOf(page.locator('main h2.lp-h2').first()), `${target.path}'s section headings are set as /about's`).toEqual(about.h2);
          expect(await typeOf(page.locator('main .sp-text p').first()), `${target.path}'s body text is set as /about's`).toEqual(about.body);
          for (const column of await page.locator('main .lp-sec-col').evaluateAll(columns => columns.map((el) => {
            const box = el.getBoundingClientRect();
            return { left: Math.round(box.left), width: Math.round(box.width) };
          }))) {
            expect(column, `${target.path}'s column is /about's`).toEqual(about.column);
          }
          expect(await footOf(page).evaluate(el => el.innerHTML), `${target.path}'s foot is /about's, mark for mark`).toBe(about.foot);
          await expectShortFoot(page, viewport.width, `${target.path} in the ${look} look`);

          // The header is one row, and nothing scrolls sideways.
          const rows = await page.locator('.sh-row').evaluate((row) => {
            const shown = [...row.querySelectorAll<HTMLElement>(':scope > *, .sh-keys > *')].filter(el => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0);
            const boxes = shown.map(el => el.getBoundingClientRect());
            return boxes.every(a => boxes.every(b => Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top)));
          });
          expect(rows, 'the header is one row').toBe(true);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${target.path} does not scroll sideways`).toBeLessThanOrEqual(1);

          // The floors, in the page and its foot.
          const words = await measureText(page, page.locator('main'));
          expect(words.some(m => m.role === 'body'), 'the page marks its body text').toBe(true);
          expect(words.some(m => m.role === 'heading'), 'the page marks its headings').toBe(true);
          expect(failures(words).map(saidOf), `words under their floors on ${target.path} at ${viewport.width} px, ${look}`).toEqual([]);
          expect(failures(await measureText(page, page.locator('footer'))).map(saidOf), `the foot's words under their floors on ${target.path}`).toEqual([]);

          // The pull request's picture: the whole Terms page, and the first screen of the longer Privacy page.
          mkdirSync(OUT, { recursive: true });
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.screenshot({ path: `${OUT}/${target.name}-${viewport.width}-${look}.png`, fullPage: target.name === 'terms' });
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('/privacy and /terms answer 200 with a canonical link, a description, Open Graph tags, no noindex and a dated sitemap entry', async ({ request }) => {
  const sitemap = await (await request.get(BASE + '/sitemap.xml')).text();
  for (const { path, h1 } of LEGAL_PAGES) {
    const res = await request.get(BASE + path, { maxRedirects: 0 });
    expect(res.status(), `${path} answers 200 at its own address`).toBe(200);
    expect(res.headers()['content-type']).toMatch(/^text\/html/);
    const html = await res.text();
    const address = `https://paracosm.agentos.sh${path}`;
    expect(html).toContain(`<link rel="canonical" href="${address}">`);
    expect(html).toContain(`<meta property="og:url" content="${address}">`);
    expect(html, `${path} has an Open Graph title`).toMatch(/<meta property="og:title" content="[^"]+">/);
    expect(html, `${path} has an Open Graph description`).toMatch(/<meta property="og:description" content="[^"]+">/);
    expect(html, `${path} has an Open Graph image`).toMatch(/<meta property="og:image" content="https:\/\/paracosm\.agentos\.sh\/[^"]+\.png">/);
    const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? '';
    expect(description.length, `${path}'s description is ${description.length} characters`).toBeGreaterThanOrEqual(70);
    expect(description.length).toBeLessThanOrEqual(170);
    expect(html, `${path} may be indexed`).toContain('<meta name="robots" content="index, follow');
    expect(html, `${path} carries no noindex`).not.toMatch(/noindex/i);
    expect(res.headers()['x-robots-tag'] ?? '', `${path} sends no noindex header`).not.toMatch(/noindex/i);
    expect(html.match(/<h1\b/g) ?? [], `${path} has one h1`).toHaveLength(1);
    expect(html).toContain(`>${h1}</h1>`);
    expect(html, `${path} is under the one header`).toContain(`<header class="sh-bar" role="banner" data-page="${path.slice(1)}"`);
    expect(html.match(/<footer class="ft" role="contentinfo">/g) ?? [], `${path} is over the one foot`).toHaveLength(1);
    // Its sitemap entry carries the day the page's text last changed, the date the page prints.
    const entry = sitemap.match(new RegExp(`<url>\\s*<loc>${address}</loc>[\\s\\S]*?</url>`))?.[0] ?? '';
    expect(entry, `the sitemap lists ${address}`).not.toBe('');
    const lastmod = entry.match(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/)?.[1];
    expect(lastmod, `${path}'s sitemap entry has a date`).toBeTruthy();
    expect(html, `${path} prints the sitemap's date`).toContain(`<time datetime="${lastmod}">`);
    // A trailing slash answers a permanent redirect to the page.
    const slashed = await request.get(BASE + path + '/', { maxRedirects: 0 });
    expect(slashed.status()).toBe(301);
    expect(slashed.headers().location).toBe(path);
  }
});

for (const viewport of VIEWPORTS) {
  test(`the landing page holds no Privacy or Terms section, and its legal links and old fragments open the pages at ${viewport.width} px`, async ({ browser }) => {
    const { page, errors, close } = await open(browser, 'dark', { viewport });
    try {
      await page.goto('/');
      await ready(page);
      await expect(page.locator('#privacy, #terms'), 'the landing page has no element with the id privacy or terms').toHaveCount(0);
      await expect(page.locator('main').getByRole('heading', { name: /^(Privacy|Terms)\b/ }), 'the landing page has no Privacy or Terms heading').toHaveCount(0);
      await expect(page.locator('a[href="#privacy"], a[href="#terms"], a[href="/#privacy"], a[href="/#terms"]'), 'no link names the old fragments').toHaveCount(0);

      // Every legal link of the foot points to a page.
      const nav = footNav(page);
      await expect(nav.getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', '/privacy');
      await expect(nav.getByRole('link', { name: 'Terms', exact: true })).toHaveAttribute('href', '/terms');
      await nav.getByRole('link', { name: 'Privacy', exact: true }).click();
      await expect(page).toHaveURL(BASE + '/privacy');
      await expect(page.locator('h1')).toHaveText('Privacy');
      await footNav(page).getByRole('link', { name: 'Terms', exact: true }).click();
      await expect(page).toHaveURL(BASE + '/terms');
      await expect(page.locator('h1')).toHaveText('Terms');

      // A link to either old fragment of the landing page opens its page, and Back does not return to the fragment.
      for (const [fragment, path, h1] of [['#privacy', '/privacy', 'Privacy'], ['#terms', '/terms', 'Terms']] as const) {
        await page.goto('/about');
        // The landing page leaves for the page as soon as its head runs, so the visit is read from its commit.
        await page.goto('/' + fragment, { waitUntil: 'commit' });
        await expect(page, `/${fragment} opens ${path}`).toHaveURL(BASE + path);
        await expect(page.locator('h1')).toHaveText(h1);
        await page.goBack();
        await expect(page, `Back from ${path} returns to the page before the old link`).toHaveURL(BASE + '/about');
      }
      // The same from the landing page itself, by a change of its fragment.
      await page.goto('/');
      await ready(page);
      await page.evaluate(() => { window.location.hash = '#terms'; }).catch(() => undefined);
      await expect(page).toHaveURL(BASE + '/terms');
      await expect(page.locator('h1')).toHaveText('Terms');
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the foot is the same short foot on every page at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      test.setTimeout(180_000);
      // The dashboard and the API docs run scripts of their own, so this walk reads each page's foot and leaves page errors to their suites.
      const { page, close } = await open(browser, look, { viewport });
      try {
        const lists: Record<string, string[]> = {};
        for (const { path, credit } of FOOT_PAGES) {
          await openForFoot(page, path);
          // The dashboard's foot starts folded, so a tab's content keeps the screen; Show links opens it.
          if (path === '/sim') {
            await expectFoldedFoot(page, viewport.width, `${path} in the ${look} look`);
            await openFoot(page);
          }
          await expectShortFoot(page, viewport.width, `${path} in the ${look} look`, { credit });
          // The list as the page writes it: each link's words and address, in order.
          lists[path] = await footNav(page).getByRole('link').evaluateAll(links => links.map(link => `${(link.textContent ?? '').trim()} ${link.getAttribute('href')}`));
        }
        for (const { path } of FOOT_PAGES) {
          expect(lists[path], `${path}'s foot links are the landing page's, in the same order`).toEqual(lists['/']);
        }
      } finally {
        await close();
      }
    });
  }
}

for (const viewport of VIEWPORTS) {
  test(`where the consent bar runs the foot ends with Analytics choices on every page at ${viewport.width} px`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { page, close } = await open(browser, 'dark', { viewport, baseURL: SERVERS.consent });
    try {
      for (const { path, credit } of FOOT_PAGES.filter(target => !target.path.startsWith('/unsubscribe'))) {
        await openForFoot(page, path);
        // Folded, the dashboard's foot still offers Analytics choices, beside Show links.
        if (path === '/sim') {
          await expectFoldedFoot(page, viewport.width, `${path} on the hosted demo`, { choices: true });
          await openFoot(page);
        }
        await expectShortFoot(page, viewport.width, `${path} on the hosted demo`, { credit, choices: true });
      }
      // The key opens the choices again, from a page of its own as from any other.
      await openForFoot(page, '/privacy');
      const bar = page.getByRole('region', { name: 'Analytics choices' });
      await bar.getByRole('button', { name: 'Reject all', exact: true }).click();
      await expect(bar).toBeHidden();
      await footNav(page).getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await expect(bar).toBeVisible();
      // The bar's link to how each tool works opens that part of the Privacy page.
      await page.goto('/terms');
      await ready(page);
      await footNav(page).getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar.getByRole('link', { name: 'How each tool works', exact: true }).click();
      await expect(page).toHaveURL(SERVERS.consent + '/privacy#analytics');
      await expect(page.getByRole('heading', { level: 2, name: 'Analytics and your choices', exact: true })).toBeInViewport();
      // The email unsubscribe page runs no analytics, so its foot offers no choices.
      await openForFoot(page, '/unsubscribe?t=aaaa');
      await expectShortFoot(page, viewport.width, 'the email unsubscribe page on the hosted demo');
    } finally {
      await close();
    }
  });
}

for (const viewport of VIEWPORTS) {
  test(`an unanswered consent bar leaves room for the foot and the page's end to scroll clear of it at ${viewport.width} px`, async ({ browser }) => {
    const { page, close } = await open(browser, 'dark', { viewport, baseURL: SERVERS.consent });
    const bar = page.getByRole('region', { name: 'Analytics choices' });
    /** Scrolls what holds the foot to its end: the dashboard's own scroller, the window on every other page. */
    const toTheEnd = () => footOf(page).evaluate((foot) => {
      let view = foot.parentElement;
      while (view && view !== document.body && !/auto|scroll/.test(getComputedStyle(view).overflowY)) view = view.parentElement;
      const scroller = view && view !== document.body ? view : document.scrollingElement!;
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' });
    });
    const gap = async () => (await bar.boundingBox())!.y - await footOf(page).evaluate(el => el.getBoundingClientRect().bottom);
    try {
      for (const path of ['/about', '/', '/docs', '/sim']) {
        await openForFoot(page, path);
        await expect(bar, `the bar waits for an answer on ${path}`).toBeVisible();
        await expect.poll(async () => { await toTheEnd(); return gap(); }, { message: `the foot scrolls clear of the bar on ${path}` }).toBeGreaterThanOrEqual(-1);
        // The foot's key is pressed where it stands, by the pointer.
        const key = foldKey(page);
        const name = path === '/sim' ? 'Show links' : 'Hide foot';
        await expect(key).toHaveAccessibleName(name);
        await key.click({ timeout: 5000 });
        await expect(key).not.toHaveAccessibleName(name);
        await page.evaluate(stored => localStorage.removeItem(stored), FOOT_KEY);
      }
      // Answered, the bar leaves and the foot ends the page again.
      await bar.getByRole('button', { name: 'Reject all', exact: true }).click();
      await expect(bar).toBeHidden();
      await expect(footOf(page)).toHaveCSS('margin-bottom', '0px');
    } finally {
      await close();
    }
  });
}

test('the foot keeps its one row at 320 and 360 px, and with text at twice its size the row stays one row and every link stays whole', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 320, height: 844 } });
  try {
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/', '/contact', '/privacy', '/terms']) {
        await openForFoot(page, path);
        await expectShortFoot(page, width, `${path} in the dark look`);
      }
    }
    for (const [path, width] of [['/contact', 390], ['/privacy', 320]] as const) {
      await page.setViewportSize({ width, height: 844 });
      await openForFoot(page, path);
      await scaleText(page, 2);
      await expectFootHoldsLargeText(page, `${path} at ${width} px`);
    }
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

/** The widths the foot's rows and heights are read at. */
const FOOT_WIDTHS = [320, 390, 768, 1440] as const;

for (const look of LOOKS) {
  test(`the foot is one row of links at 320, 390, 768 and 1,440 px in the ${look} look, and Hide foot folds it to one line that holds on every page`, async ({ browser }) => {
    test.setTimeout(240_000);
    const { page, close } = await open(browser, look, { viewport: { width: 1440, height: 900 } });
    try {
      mkdirSync(`${OUT}/foot`, { recursive: true });
      for (const width of FOOT_WIDTHS) {
        const at = `at ${width} px in the ${look} look`;
        await page.setViewportSize({ width, height: 900 });
        await openForFoot(page, '/about');
        await expectShortFoot(page, width, `/about ${at}`);
        const picture = width === 390 || width === 1440;
        if (picture) await footOf(page).screenshot({ path: `${OUT}/foot/open-${width}-${look}.png` });

        // Hide foot folds it to one line, keeps the focus on its key, and keeps the choice.
        await foldKey(page).click();
        await expectFoldedFoot(page, width, `/about ${at}, folded`);
        await expect(foldKey(page)).toBeFocused();
        if (picture) await footOf(page).screenshot({ path: `${OUT}/foot/folded-${width}-${look}.png` });
        expect(await page.evaluate(key => localStorage.getItem(key), FOOT_KEY)).toBe('folded');

        // The fold holds after a reload and on every other page.
        await page.reload();
        await ready(page);
        await expectFoldedFoot(page, width, `/about ${at}, after a reload`);
        if (width === 390) {
          // The head folds the foot before it paints: held back, the page's script finds it one line already.
          const header = '**/brand/site-header.js*';
          let release = () => {};
          const held = new Promise<void>((resolve) => { release = resolve; });
          await page.route(header, async (route) => {
            await held;
            await route.continue();
          });
          await page.goto('/faq', { waitUntil: 'commit' });
          await footOf(page).locator('.ft-fold').waitFor({ state: 'attached' });
          expect(await page.evaluate(() => document.documentElement.dataset.foot), 'the head folds the foot').toBe('folded');
          // Once the page's styles apply, the foot is its one line, while the script is still held back.
          await expect.poll(() => footOf(page).evaluate(el => Math.round(el.getBoundingClientRect().height)), { timeout: 3000 }).toBe(44);
          await expect(page.locator('.sh-bar[data-measured]'), 'the page\'s script has not run').toHaveCount(0);
          release();
          await ready(page);
          await page.unroute(header);
          await expectFoldedFoot(page, width, `/faq ${at}, once its script runs`);
        }
        for (const path of ['/', '/faq', '/docs', '/no-such-small-page']) {
          await openForFoot(page, path);
          await expectFoldedFoot(page, width, `${path} ${at}, after Hide foot on /about`);
        }
        // The email unsubscribe page folds and opens its foot with no request of its own.
        const requests: string[] = [];
        const record = (request: { url(): string }) => requests.push(request.url());
        page.on('request', record);
        await openForFoot(page, '/unsubscribe?t=aaaa');
        await expectFoldedFoot(page, width, `the email unsubscribe page ${at}, after Hide foot on /about`);
        // Show links opens it again, there and on every page.
        await foldKey(page).click();
        await expectShortFoot(page, width, `the email unsubscribe page ${at}, after Show links`);
        page.off('request', record);
        expect(requests, 'the unsubscribe page loads nothing but itself').toEqual([new URL('/unsubscribe?t=aaaa', BASE).href]);
        expect(await page.evaluate(key => localStorage.getItem(key), FOOT_KEY)).toBe('open');
        await openForFoot(page, '/contact');
        await expectShortFoot(page, width, `/contact ${at}, after Show links`);
      }
    } finally {
      await close();
    }
  });
}

test('the row of links scrolls with Earlier and Later at its ends, and the arrow keys and Tab move along it', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  try {
    await openForFoot(page, '/contact');
    const foot = footOf(page);
    const row = foot.locator('.ft-scroll');
    const earlier = foot.getByRole('button', { name: 'Earlier links', exact: true });
    const later = foot.getByRole('button', { name: 'Later links', exact: true });
    const scrolled = () => row.evaluate(el => el.scrollLeft);
    /** Two frames, so the row's scroll has been read before the next press. */
    const settled = () => page.evaluate(() => new Promise<void>((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => resolve())); }));
    await expect(earlier).toBeDisabled();
    await expect(later).toBeEnabled();
    await expect(row, 'the side that hides links fades').not.toHaveCSS('mask-image', 'none');

    // Later moves the row most of its width; at its end it waits and hands its focus to Earlier.
    await later.click();
    await settled();
    expect(await scrolled(), 'Later moves the row').toBeGreaterThan(100);
    await expect(earlier).toBeEnabled();
    await later.focus();
    for (let press = 0; press < 12 && await later.isEnabled(); press += 1) {
      await page.keyboard.press('Enter');
      await settled();
    }
    await expect(later).toBeDisabled();
    await expect(earlier).toBeFocused();
    await expect(foot.getByRole('link', { name: 'Frame.dev on Discord', exact: true })).toBeInViewport({ ratio: 1 });
    // Earlier brings it back to its start, and hands its focus to Later there.
    for (let press = 0; press < 12 && await earlier.isEnabled(); press += 1) {
      await page.keyboard.press('Enter');
      await settled();
    }
    expect(await scrolled(), 'Earlier brings the row back to its start').toBe(0);
    await expect(later).toBeFocused();

    // The left and right arrow keys move along the row, which scrolls to the link they reach.
    const nav = footNav(page);
    await nav.getByRole('link', { name: 'Demo', exact: true }).focus();
    for (const name of ['Docs', 'Digital twin API', 'GitHub', 'npm', 'Blog', 'About', 'FAQ', 'Contact', 'Privacy', 'Terms']) {
      await page.keyboard.press('ArrowRight');
      await expect(nav.getByRole('link', { name, exact: true })).toBeFocused();
      await expect(nav.getByRole('link', { name, exact: true })).toBeInViewport({ ratio: 1 });
      await expect(row, `no fade covers ${name} while it has the focus`).toHaveCSS('mask-image', 'none');
    }
    await page.keyboard.press('ArrowRight');
    await expect(foot.getByRole('link', { name: 'Frame.dev on X', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(nav.getByRole('link', { name: 'Terms', exact: true })).toBeFocused();

    // Tab reaches every link of the row in order, then the closing line's links and Hide foot.
    await row.evaluate((el) => { el.scrollLeft = 0; });
    await settled();
    await nav.getByRole('link', { name: 'Demo', exact: true }).focus();
    const reached = ['Demo'];
    for (let press = 0; press < 30 && reached[reached.length - 1] !== 'Hide foot'; press += 1) {
      await page.keyboard.press('Tab');
      await settled();
      reached.push(await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return (el.getAttribute('aria-label') ?? el.innerText ?? '').trim();
      }));
    }
    expect(reached.filter(name => name !== 'Earlier links' && name !== 'Later links')).toEqual([
      ...FOOT_LINKS.map(link => link.label), ...FOOT_SOCIALS.map(social => social.name), 'Frame.dev', 'AgentOS', 'Hide foot',
    ]);

    // At 1,440 px the row fits the foot and shows no arrow key; a focused one hands its focus to the key beside it.
    await row.evaluate((el) => { el.scrollLeft = 0; });
    await expect(later).toBeEnabled();
    await later.focus();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(earlier).toHaveCount(0);
    await expect(later).toHaveCount(0);
    await expect(foot.getByRole('link', { name: 'Frame.dev on Discord', exact: true })).toBeFocused();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('with scripts off the foot stands open on its one row, with no fold key and no arrow key', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/', '/about', '/no-such-small-page', '/unsubscribe?t=aaaa']) {
        await page.goto(path);
        await expect(page.locator('html'), `no fold on ${path} with scripts off`).not.toHaveAttribute('data-foot', /.*/);
        await expectShortFoot(page, width, `${path} at ${width} px with scripts off`, { scripts: false });
      }
    }
  } finally {
    await context.close();
  }
});

test('where the page\'s script does not load, a foot this browser kept folded stands open with no fold key', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  try {
    await openForFoot(page, '/about');
    await foldFoot(page);
    await page.route('**/brand/site-header.js*', route => route.abort());
    for (const path of ['/about', '/', '/docs']) {
      await page.goto(path);
      await expect(page.locator('html'), `the fold is taken off on ${path}`).not.toHaveAttribute('data-foot', /.*/);
      await expectShortFoot(page, 390, `${path} with the page's script refused`, { scripts: false, credit: path === '/docs' });
    }
    // The choice itself is kept: the next page whose script loads is folded.
    await page.unroute('**/brand/site-header.js*');
    await openForFoot(page, '/about');
    await expectFoldedFoot(page, 390, '/about once its script loads again');
  } finally {
    await close();
  }
});

test('a printed page carries every link of the foot and none of its keys, folded or open', async ({ browser }) => {
  // A portrait sheet inside its margins, narrower than the foot's one row.
  const { page, close } = await open(browser, 'light', { viewport: { width: 700, height: 900 } });
  try {
    await openForFoot(page, '/about');
    for (const state of ['open', 'folded'] as const) {
      await page.emulateMedia({ media: 'screen' });
      await (state === 'open' ? openFoot(page) : foldFoot(page));
      await page.emulateMedia({ media: 'print' });
      const foot = footOf(page);
      await expect(footNav(page).getByRole('link'), `every link prints, ${state}`).toHaveText(FOOT_LINKS.map(link => link.label));
      await expect(foot.getByRole('button'), `no key prints, ${state}`).toHaveCount(0);
      await expect(foot.locator('.ft-copy')).toBeVisible();
      const out = await foot.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll('a')].filter((link) => { const b = link.getBoundingClientRect(); return b.left < box.left || b.right > box.right + 0.5; }).map(link => link.textContent);
      });
      expect(out, `no link prints past the sheet, ${state}`).toEqual([]);
    }
  } finally {
    await close();
  }
});

test('where the browser refuses its storage the foot opens on every load, and Hide foot holds until the page is left', async ({ browser }) => {
  // The dashboard's own reads of its storage report the refusal, so this test reads the foot and leaves page errors to their suites.
  const { page, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  try {
    await page.context().addInitScript(() => {
      Storage.prototype.getItem = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
      Storage.prototype.setItem = () => { throw new DOMException('Storage unavailable', 'SecurityError'); };
    });
    for (const path of ['/about', '/sim']) {
      await openForFoot(page, path);
      // The dashboard's foot too stands open where the browser cannot keep a choice.
      await expectShortFoot(page, 390, `${path} with storage refused`);
      await foldKey(page).click();
      await expectFoldedFoot(page, 390, `${path} with storage refused, folded`);
      await page.reload();
      await ready(page);
      await expectShortFoot(page, 390, `${path} with storage refused, after a reload`);
    }
  } finally {
    await close();
  }
});

test('a page shown again from the back-forward cache takes the fold chosen on another page since', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 390, height: 844 } });
  /** The choice another page kept, then the page shown again as the browser left it. */
  const shownAgain = (kept: string) => page.evaluate(([key, value]) => {
    localStorage.setItem(key, value);
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  }, [FOOT_KEY, kept] as const);
  try {
    await openForFoot(page, '/about');
    await expectShortFoot(page, 390, '/about');
    await shownAgain('folded');
    await expectFoldedFoot(page, 390, '/about shown again after Hide foot on another page');
    await shownAgain('open');
    await expectShortFoot(page, 390, '/about shown again after Show links on another page');
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('under a coarse pointer the foot is the same foot, every link and key a 44 px target', async ({ browser }) => {
  for (const viewport of VIEWPORTS) {
    const { page, errors, close } = await open(browser, 'dark', { viewport, hasTouch: true });
    try {
      for (const path of ['/contact', '/terms']) {
        await openForFoot(page, path);
        expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches), 'the page sees a coarse pointer').toBe(true);
        await expectShortFoot(page, viewport.width, `${path} at ${viewport.width} px under a coarse pointer`);
      }
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  }
});

test('the sitemap the server serves lists the About, FAQ, Contact, Privacy and Terms pages', async ({ request }) => {
  const res = await request.get(BASE + '/sitemap.xml');
  expect(res.status()).toBe(200);
  const xml = await res.text();
  for (const path of ['/about', '/faq', '/contact', '/privacy', '/terms']) {
    expect(xml, `the sitemap lists ${path}`).toContain(`<loc>https://paracosm.agentos.sh${path}</loc>`);
  }
});

test('each page answers with its own title and canonical link', async ({ request }) => {
  const titles = new Set<string>();
  for (const { path } of [...PAGES, ...LEGAL_PAGES]) {
    const res = await request.get(BASE + path);
    expect(res.status(), `${path} answers 200`).toBe(200);
    const html = await res.text();
    expect(html).toContain(`<link rel="canonical" href="https://paracosm.agentos.sh${path}">`);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? '';
    expect(title, `${path} has a title`).not.toBe('');
    expect(titles.has(title), `${path}'s title is its own`).toBe(false);
    titles.add(title);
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
          // More holds neither legal page: the foot of every page links them.
          ['/privacy', 200, null], ['/terms', 200, null],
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

          const foot = footNav(page);
          await expect(foot.getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', '/privacy');
          await expect(foot.getByRole('link', { name: 'Terms', exact: true })).toHaveAttribute('href', '/terms');
          expect(failures(await measureText(page, page.getByRole('contentinfo'))).map(saidOf)).toEqual([]);
          // The email pages carry the site's foot, drawn from the page itself, and offer no analytics choices.
          if (path === badMail || path === mailLink) await expectShortFoot(page, viewport.width, new URL(path, BASE).pathname);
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
      await expect(page.getByRole('navigation', { name: 'Footer', exact: true }).getByRole('link', { name: 'Privacy', exact: true })).toHaveAttribute('href', '/privacy');
      await expect(page.getByRole('navigation', { name: 'Footer', exact: true }).getByRole('link', { name: 'Terms', exact: true })).toHaveAttribute('href', '/terms');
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

// ---------------------------------------------------------------------------
// The design round of issue #449 (docs/design/small-pages-2026-12-14/DECISIONS.md).

const REPO = 'https://github.com/framerslab/paracosm';

/** A person as the saved run's digest holds them: [index in names, department, alive 1 or 0, named 1 or 0, mood]. */
type DigestPerson = [number, number, 0 | 1, 0 | 1, number];

/** What these pages read of the saved run's digest, the run the home page plays (GET /landing-replay.json). */
interface SavedRun {
  scenario: string;
  turns: number;
  startedAt?: string;
  completedAt: string;
  cost: { usd: number; llmCalls: number };
  leaders: Array<{ name: string }>;
  start: { year: number; people: DigestPerson[] };
  frames: Array<{ turn: number; year: number; sides: Array<{ people: DigestPerson[]; tools: Array<{ name: string; department: string; passed: boolean; score: number; inputs: string[]; outputs: string[] }> }> }>;
  verdict: { population: [number, number] };
}

async function savedRunOf(request: APIRequestContext): Promise<SavedRun> {
  const res = await request.get(BASE + '/landing-replay.json');
  expect(res.status(), 'the build holds the saved run the home page plays').toBe(200);
  return await res.json() as SavedRun;
}

/** The README's Quickstart example, which the docs home shows. */
const README_QUICKSTART = (() => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf-8');
  const section = readme.slice(readme.indexOf('\n## Quickstart'));
  return (section.match(/```typescript\n([\s\S]*?)```/)?.[1] ?? '').trimEnd();
})();

/** A context that may read and write the clipboard. */
async function openWithClipboard(browser: Browser, viewport: { width: number; height: number }, path: string) {
  const context = await browser.newContext({ baseURL: BASE, viewport, reducedMotion: 'reduce', colorScheme: 'dark', permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(() => {
    try { localStorage.setItem('paracosm-theme', 'dark'); } catch { /* storage refused: the look follows the system */ }
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(path);
  await ready(page);
  return { page, errors, close: () => context.close() };
}

/** Whether two boxes share some of their height: they stand on one line. */
const onOneLine = (a: { y: number; height: number }, b: { y: number; height: number }) =>
  Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);

for (const viewport of VIEWPORTS) {
  test(`Contact gives the address once with a Copy key, and one row a way to reach the team at ${viewport.width} px`, async ({ browser }) => {
    const { page, errors, close } = await openWithClipboard(browser, viewport, '/contact');
    try {
      const main = page.locator('main');
      // The address shows once, a mail link, with its Copy key beside it.
      expect(((await main.innerText()).match(/team@frame\.dev/g) ?? []).length, 'the address shows once').toBe(1);
      const address = main.getByRole('link', { name: 'team@frame.dev', exact: true });
      await expect(address).toHaveAttribute('href', 'mailto:team@frame.dev');
      const copy = main.getByRole('button', { name: 'Copy the address', exact: true });
      await expect(copy).toBeVisible();
      const [addressBox, copyBox] = await Promise.all([address.boundingBox(), copy.boundingBox()]);
      expect(copyBox!.height, 'Copy is a 44 px key').toBeGreaterThanOrEqual(44);
      if (viewport.width >= 1440) expect(onOneLine(addressBox!, copyBox!), 'Copy stands beside the address').toBe(true);
      await copy.click();
      await expect(main.locator('.sp-copy-status')).toHaveText('Copied');
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('team@frame.dev');

      // One row a way, each with its heading, its words and links, and a key.
      expect((await main.locator('h2').allTextContents()).map(words => words.trim()))
        .toEqual(['Email the team', 'Report a bug', 'Report a security issue', 'Contribute', 'Ask a question']);
      await expect(main.locator('.sp-row')).toHaveCount(5);
      for (const words of ['investment', 'partnerships', 'private deployment', 'custom scenarios', 'government work', "Questions about this site's data go there too.",
        'Search the GitHub issues first, then use the issue forms.', 'A bug in the AgentOS runtime belongs in', 'never in a public issue',
        'has the setup, the rules and how a contribution is licensed.', 'Questions about using Paracosm and general discussion go to Discord.']) {
        await expect(main, `Contact says "${words}"`).toContainText(words);
      }
      for (const [name, href] of [
        ['GitHub issues', `${REPO}/issues`],
        ['issue forms', `${REPO}/issues/new/choose`],
        ["AgentOS's issues", 'https://github.com/framerslab/agentos/issues/new/choose'],
        ['security policy', `${REPO}/blob/master/.github/SECURITY.md`],
        ['github.com/framerslab/paracosm', REPO],
        ['CONTRIBUTING.md', `${REPO}/blob/master/CONTRIBUTING.md`],
        ['Discord', 'https://wilds.ai/discord'],
      ] as const) {
        await expect(main.getByRole('link', { name, exact: true }), `the "${name}" link`).toHaveAttribute('href', href);
      }
      const keys = main.locator('.sp-row a.sp-row-key');
      expect(await keys.evaluateAll(links => links.map(link => link.getAttribute('href')))).toEqual([
        'mailto:team@frame.dev', `${REPO}/issues/new/choose`, `${REPO}/blob/master/.github/SECURITY.md`, `${REPO}/blob/master/CONTRIBUTING.md`, 'https://wilds.ai/discord',
      ]);
      for (const box of await keys.evaluateAll(links => links.map(link => link.getBoundingClientRect().height))) {
        expect(box, 'each row key is a 44 px target').toBeGreaterThanOrEqual(44);
      }
      // From 1,440 px a row reads across: its heading, its words and its key on one line.
      for (const row of await main.locator('.sp-row').all()) {
        const [heading, words, key] = await Promise.all([row.locator('h2').boundingBox(), row.locator('p').first().boundingBox(), row.locator('a.sp-row-key').boundingBox()]);
        if (viewport.width >= 1440) {
          expect(onOneLine(heading!, words!), 'the heading and the words stand on one line').toBe(true);
          expect(onOneLine(words!, key!), 'the words and the key stand on one line').toBe(true);
        } else {
          expect(words!.y, 'on a phone the words stand under the heading').toBeGreaterThanOrEqual(heading!.y + heading!.height - 1);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

/** The FAQ's groups, in order, and the question each opens on. */
const FAQ_GROUPS = ['Cost and access', 'The project', 'What it is', 'How a run works', 'Build with it'] as const;
const FAQ_IDS = [
  'q-cost', 'q-free', 'q-models', 'q-internet',
  'q-who', 'q-license', 'q-keys', 'q-data', 'q-contribute', 'q-team',
  'q-what', 'q-kinds', 'q-mirofish', 'q-verticals', 'q-more',
  'q-forge', 'q-turn', 'q-dice', 'q-replay', 'q-hexaco', 'q-traits',
  'q-scenario', 'q-compile', 'q-layers', 'q-twin', 'q-json',
] as const;

/** The ids of the questions the page shows now. */
function shownQuestions(page: Page): Promise<string[]> {
  return page.locator('main h3.sp-q').evaluateAll(headings => headings.filter(heading => heading.getClientRects().length > 0).map(heading => heading.id));
}

for (const viewport of VIEWPORTS) {
  test(`the FAQ opens each group on an answer that shows the product, opens a question in place and by its address, and searches at ${viewport.width} px`, async ({ browser, request }) => {
    test.setTimeout(120_000);
    const run = await savedRunOf(request);
    const { page, errors, close } = await open(browser, 'dark', { viewport });
    try {
      await page.goto('/faq');
      await ready(page);
      const main = page.locator('main');
      expect((await main.locator('h2').allTextContents()).map(words => words.trim())).toEqual([...FAQ_GROUPS]);
      // The groups stand in the column beside the questions, as links to their headings, on one row on a phone.
      const nav = main.getByRole('navigation', { name: 'Groups', exact: true });
      expect((await nav.getByRole('link').allTextContents()).map(words => words.trim())).toEqual([...FAQ_GROUPS]);
      const tops = await nav.getByRole('link').evaluateAll(links => links.map(link => Math.round(link.getBoundingClientRect().top)));
      if (viewport.width < 1100) {
        expect(new Set(tops).size, 'on a phone the groups are one row').toBe(1);
        // The row scrolls sideways, with Earlier and Later at its ends.
        const [earlier, later] = [nav.getByRole('button', { name: 'Earlier groups', exact: true }), nav.getByRole('button', { name: 'Later groups', exact: true })];
        await expect(earlier).toBeVisible();
        await expect(earlier).toBeDisabled();
        await expect(later).toBeEnabled();
        for (const key of [earlier, later]) expect((await key.boundingBox())!.height, 'each is a 44 px key').toBeGreaterThanOrEqual(44);
        await later.click();
        await expect.poll(() => nav.locator('ul').evaluate(row => row.scrollLeft)).toBeGreaterThan(0);
        await expect(earlier).toBeEnabled();
        await earlier.click();
        await expect.poll(() => nav.locator('ul').evaluate(row => row.scrollLeft)).toBe(0);
      } else {
        const [side, first] = await Promise.all([nav.boundingBox(), main.locator('h2').first().boundingBox()]);
        expect(side!.x + side!.width, 'the groups stand left of the questions').toBeLessThanOrEqual(first!.x);
      }
      await nav.getByRole('link', { name: 'How a run works', exact: true }).click();
      await expect(page).toHaveURL(/#faq-how-a-run-works$/);
      await expect(main.getByRole('heading', { level: 2, name: 'How a run works', exact: true })).toBeInViewport();
      await expect(nav.getByRole('link', { name: 'How a run works', exact: true })).toHaveAttribute('aria-current', 'location');

      // Every question keeps its id; each is a heading whose key opens its answer, the first of each group open.
      expect(await main.locator('h3.sp-q').evaluateAll(headings => headings.map(heading => heading.id))).toEqual([...FAQ_IDS]);
      for (const group of await main.locator('.sp-group').all()) {
        const keys = group.locator('h3.sp-q > button');
        await expect(keys.first()).toHaveAttribute('aria-expanded', 'true');
        await expect(group.locator('.sp-answer').first()).toBeVisible();
        for (const key of (await keys.all()).slice(1)) await expect(key).toHaveAttribute('aria-expanded', 'false');
      }

      // The cost answer shows the saved run's own figures.
      const cost = page.locator('#q-cost-answer');
      await expect(cost).toBeVisible();
      const figures = cost.locator('.sp-facts');
      await expect(figures).toBeVisible();
      for (const words of [run.scenario, ...run.leaders.map(leader => leader.name), `${run.turns} turns`, `$${run.cost.usd.toFixed(2)}`, `${run.cost.llmCalls} model calls`]) {
        await expect(figures, `the run's figures say "${words}"`).toContainText(words);
      }
      if (run.startedAt) {
        const seconds = Math.round((Date.parse(run.completedAt) - Date.parse(run.startedAt)) / 1000);
        await expect(figures).toContainText(`${Math.floor(seconds / 60)} min ${seconds % 60} s`);
      }
      // The forging answer shows a tool the saved run forged, with its judge's verdict.
      const card = page.locator('#q-forge-answer .sp-tool');
      await expect(card).toBeVisible();
      const name = (await card.locator('.sp-tool-name').innerText()).replace(/\s+/g, '');
      // A run may forge a tool of one name more than once; the card shows one of them, with its own verdict and fields.
      const said = (await card.textContent()) ?? '';
      const tool = run.frames.flatMap(frame => frame.sides.flatMap(side => side.tools)).find(each => each.name === name
        && said.includes(`${each.passed ? 'Judge approved' : 'Rejected'} ${each.score.toFixed(2)}`)
        && [...each.inputs, ...each.outputs].every(field => said.includes(field)));
      expect(tool, `${name} is a tool the saved run forged, with the verdict and fields the card shows`).toBeTruthy();
      // The pull request's picture: the forging answer, which opens its group, with its card.
      await page.locator('#faq-how-a-run-works').scrollIntoViewIfNeeded();
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: `${OUT}/faq-forge-${viewport.width}-dark.png` });

      // A press opens a question in place and a second closes it.
      const models = page.locator('#q-models > button');
      await models.click();
      await expect(models).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('#q-models-answer')).toBeVisible();
      await models.press('Enter');
      await expect(models).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('#q-models-answer')).toBeHidden();

      // A question's address opens it.
      await page.goto('/faq#q-hexaco');
      await ready(page);
      await expect(page.locator('#q-hexaco > button')).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('#q-hexaco-answer')).toBeVisible();
      await expect(page.locator('#q-hexaco')).toBeInViewport();

      // The search keeps the questions that match, opens their answers and says how many.
      const search = page.getByRole('searchbox', { name: 'Search questions', exact: true });
      await search.fill('HEXACO');
      await expect.poll(() => shownQuestions(page)).toContain('q-hexaco');
      const shown = await shownQuestions(page);
      expect(shown).not.toContain('q-license');
      expect(shown.length).toBeLessThan(FAQ_IDS.length);
      await expect(page.locator('#sp-faq-count')).toHaveText(`${shown.length} ${shown.length === 1 ? 'question matches' : 'questions match'}`);
      // Earlier and Later stand only while the groups left in the row overflow it, with no scroll or resize to say so.
      const stepsFit = () => nav.evaluate((el) => {
        const row = el.querySelector('ul')!;
        const overflows = row.scrollWidth > row.clientWidth + 1;
        return [...el.querySelectorAll<HTMLButtonElement>('.sp-faq-step')].every(key => key.hidden === !overflows);
      });
      expect(await stepsFit(), 'the row\'s keys follow the search').toBe(true);
      for (const id of shown) await expect(page.locator(`#${id} > button`)).toHaveAttribute('aria-expanded', 'true');
      await search.fill('zzqxv');
      await expect(page.locator('#sp-faq-count')).toHaveText('No question matches. Write to team@frame.dev.');
      await search.fill('');
      await expect.poll(() => shownQuestions(page)).toHaveLength(FAQ_IDS.length);
      await expect(page.locator('#sp-faq-count')).toHaveText('');
      expect(await stepsFit(), 'the row\'s keys come back with its groups').toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

test('the FAQ folds and opens its answers when the page\'s own script does not load', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.route('**/site-pages.js*', route => route.abort());
    await page.goto('/faq');
    const [key, answer] = [page.locator('#q-models > button'), page.locator('#q-models-answer')];
    await expect(key).toHaveAttribute('aria-expanded', 'false');
    await expect(answer).toBeHidden();
    await key.click();
    await expect(key).toHaveAttribute('aria-expanded', 'true');
    await expect(answer).toBeVisible();
    await key.click();
    await expect(answer).toBeHidden();
  } finally {
    await context.close();
  }
});

test('a Copy key whose copy is refused selects the words it stands beside, on Contact and About', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refused')) } });
  });
  try {
    const page = await context.newPage();
    for (const [path, name, words] of [['/contact', 'Copy the address', 'team@frame.dev'], ['/about', 'Copy the install command', 'npm install paracosm']] as const) {
      await page.goto(path);
      await ready(page);
      // The install line's key shows while its field is pointed at.
      if (path === '/about') await page.locator('main .lp-install-field').hover();
      await page.getByRole('button', { name, exact: true }).click();
      const said = page.locator('main [role="status"]').filter({ hasText: 'The browser did not copy it. Select it and copy it.' });
      await expect(said).toBeVisible();
      expect(await said.evaluate(el => getComputedStyle(el).clipPath), `${path} shows what it says`).toBe('none');
      expect(await page.evaluate(() => getSelection()!.toString().trim()), `${path} selects its words`).toBe(words);
    }
  } finally {
    await context.close();
  }
});

test('About\'s install key says Copied, then Copy again', async ({ browser }) => {
  const { page, errors, close } = await openWithClipboard(browser, { width: 1440, height: 900 }, '/about');
  try {
    await page.locator('main .lp-install-field').hover();
    const key = page.getByRole('button', { name: 'Copy the install command', exact: true });
    await key.click();
    await expect(key).toHaveText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install paracosm');
    await expect(key).toHaveText('Copy', { timeout: 4_000 });
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('About asks again for a saved run a browser kept from an earlier version, and paints its tiles again in a new look', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    let asked = 0;
    await page.route('**/landing-replay.json', async (route) => {
      asked += 1;
      if (asked > 1) return route.continue();
      const { moods: _moods, ...earlier } = await (await route.fetch()).json() as Record<string, unknown>;
      return route.fulfill({ json: earlier });
    });
    await page.goto('/about');
    await ready(page);
    const figure = page.locator('main .sp-split');
    await expect(figure).toHaveAttribute('data-drawn', '');
    await expect(figure.locator('.sp-field[data-field="0"] .lp-person').first()).toBeVisible();
    expect(asked, 'the earlier run is asked for once more').toBe(2);

    // The colour of the strongest tile of a field, as painted.
    const painted = () => figure.locator('.sp-field[data-field="0"] canvas').evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let best = 0;
      for (let at = 0; at < data.length; at += 4) if (data[at + 3] > data[best + 3]) best = at;
      return [...data.slice(best, best + 3)].join(',');
    });
    const before = await painted();
    await page.locator('.sh-bar .sh-look').click();
    await expect.poll(painted, { message: 'the tiles take the new look\'s colour' }).not.toBe(before);
    expect(asked, 'a change of look asks for nothing').toBe(2);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('with scripts off every FAQ answer is open and the docs home shows its example', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: BASE, javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto('/faq');
    const answers = page.locator('main .sp-answer');
    await expect(answers).toHaveCount(FAQ_IDS.length);
    expect(await answers.evaluateAll(all => all.filter(answer => answer.getClientRects().length === 0).map(answer => answer.id)), 'no answer is hidden').toEqual([]);
    await page.goto('/docs/modules.html');
    expect((await page.locator('.pdh-code-body code').innerText()).trim()).toBe(README_QUICKSTART.trim());
  } finally {
    await context.close();
  }
});

for (const viewport of VIEWPORTS) {
  test(`the docs home sets its explanation and search beside the README's example, then its modules, and inner pages keep their side tree at ${viewport.width} px`, async ({ browser }) => {
    test.setTimeout(90_000);
    expect(README_QUICKSTART, 'the README holds its Quickstart example').toContain("from 'paracosm'");
    const { page, errors, close } = await openWithClipboard(browser, viewport, '/docs');
    try {
      await expect(page).toHaveURL(BASE + '/docs/modules.html');
      const home = page.locator('.pdh-home');
      const [title, lead] = [home.locator('h1.pdh-home-title'), home.locator('.pdh-home-lead')];
      await expect(title).toBeVisible();
      await expect(lead).toBeVisible();
      await expect(lead).toContainText('twin.intervene()');

      // The example from the README and the install line, each with a Copy key.
      const code = home.locator('.pdh-code');
      await expect(code).toBeVisible();
      expect((await code.locator('.pdh-code-body code').innerText()).trim()).toBe(README_QUICKSTART.trim());
      await expect(code.locator('.pdh-code-install')).toContainText('npm install paracosm');
      const [words, panel] = await Promise.all([title.boundingBox(), code.boundingBox()]);
      if (viewport.width >= 1440) expect(panel!.x, 'the example stands right of the heading').toBeGreaterThanOrEqual(words!.x + words!.width - 1);
      else expect(panel!.y, 'on a phone the example stands under the heading').toBeGreaterThan(words!.y);
      // No line of the example is cut at the panel's edge, and nothing says Copied before a press.
      expect(await code.locator('.pdh-code-body').evaluate(el => el.scrollWidth - el.clientWidth), 'the example fits its panel').toBeLessThanOrEqual(1);
      await expect(code.locator('.pdh-copy-status')).toHaveText('');
      // The pull request's picture: the docs home's first screen, before any press.
      mkdirSync(OUT, { recursive: true });
      await page.screenshot({ path: `${OUT}/docs-${viewport.width}-dark.png` });
      await code.getByRole('button', { name: 'Copy the example', exact: true }).click();
      await expect(code.locator('.pdh-copy-status')).toHaveText('Copied');
      await expect(code.locator('.pdh-copy-status'), 'Copied clears after about 2 s').toHaveText('', { timeout: 4_000 });
      expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe(README_QUICKSTART.trim());
      await code.getByRole('button', { name: 'Copy the install command', exact: true }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install paracosm');

      // The search field opens the reference's search with its words.
      const search = home.getByRole('searchbox', { name: 'Search the API', exact: true });
      await expect(search).toBeVisible();
      await search.fill('WorldModel');
      await home.getByRole('button', { name: 'Search the docs', exact: true }).click();
      await expect(page.locator('#tsd-search')).toHaveAttribute('open', '');
      await expect(page.locator('#tsd-search-input')).toHaveValue('WorldModel');
      await page.keyboard.press('Escape');
      await expect(page.locator('#tsd-search')).not.toHaveAttribute('open', '');

      // The seven modules as rows of 44 px or more, two columns at 1,440 px, beside the reference's version.
      await expect(page.locator('.pdh-version')).toHaveText(/^API reference v\d+\.\d+\.\d+$/);
      await expect(page.locator('.pdh-version')).toBeVisible();
      const modules = page.locator('.col-content .tsd-member-summary-name > a[href^="modules/"]');
      expect((await modules.allTextContents()).map(name => name.trim()))
        .toEqual(['paracosm', 'paracosm/compiler', 'paracosm/conversation-twin', 'paracosm/core', 'paracosm/digital-twin', 'paracosm/schema', 'paracosm/swarm']);
      const boxes = await modules.evaluateAll(links => links.map((link) => {
        const box = link.getBoundingClientRect();
        return { left: Math.round(box.left), height: box.height };
      }));
      for (const box of boxes) expect(box.height, 'each module is a 44 px row').toBeGreaterThanOrEqual(44);
      expect(new Set(boxes.map(box => box.left)).size, 'the modules stand in two columns at 1,440 px and one on a phone').toBe(viewport.width >= 1440 ? 2 : 1);
      // The home gives the page to its own column; an inner page keeps its side tree.
      if (viewport.width >= 1440) {
        await expect(page.locator('.site-menu')).toBeHidden();
        await page.goto('/docs/modules/paracosm.html');
        await ready(page);
        await expect(page.locator('.site-menu')).toBeVisible();
        await expect(page.locator('.site-menu a[href$="modules.html"]').first()).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });
}

/** Holds the scripts whose address matches until `release`, so the page stands as it does before they run. */
async function holdScripts(page: Page, address: RegExp): Promise<() => void> {
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.route(address, async (route) => {
    await held;
    await route.continue();
  });
  return release;
}

/** Where each part stands, to the pixel; null for a part that is not drawn. */
function placesOf(page: Page, selectors: readonly string[]) {
  return page.evaluate(all => all.map((selector) => {
    const part = Array.from(document.querySelectorAll(selector)).find(each => each.getClientRects().length > 0);
    if (!part) return `${selector}: not drawn`;
    const box = part.getBoundingClientRect();
    return `${selector}: ${[box.left, box.top, box.width, box.height].map(Math.round).join(' ')}`;
  }), [...selectors]);
}

/** The header's keys on screen. */
const keysShown = (page: Page) => page.locator('.sh-keys > .sh-key').evaluateAll(keys => keys
  .filter(key => key.getClientRects().length > 0).map(key => key.getAttribute('data-fold-key') ?? 'more'));

for (const viewport of VIEWPORTS) {
  for (const [name, path, script, parts] of [
    ['the docs home', '/docs/modules.html', /\/docs\/assets\/main\.js/, ['.pdh-home-title', '.pdh-home-lead', '.pdh-home-search', '.pdh-code-install', '.pdh-copy', '.pdh-code-body', '.tsd-member-summaries']],
    ['an inner page of the docs', '/docs/modules/paracosm.html', /\/docs\/assets\/main\.js/, ['.pdh-first', '.tsd-member-group', '.site-menu', '.site-menu .current']],
    ['Contact', '/contact', /\/brand\/site-pages\.js/, ['.sp-title', '.sp-mail-address', '.sp-copy', '.sp-rows']],
    ['the FAQ', '/faq', /\/brand\/site-pages\.js/, ['.sp-title', '.sp-faq-find', '.sp-faq-nav ul', '.sp-group']],
    ['the digital twin API page', '/digital-twin', /\/brand\/digital-twin-page\.js/, ['.sp-title', '.lp-install-field', '.lp-copy']],
  ] as const) {
    test(`${name} stands whole before its scripts run, and nothing moves once they have, at ${viewport.width} px`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, 'dark', { viewport, colorScheme: 'light' });
      try {
        const release = await holdScripts(page, script);
        await page.goto(path, { waitUntil: 'commit' });
        // The foot is the last part the page writes, so with it the whole page has arrived.
        await footOf(page).waitFor({ state: 'attached' });
        await expect.poll(() => page.evaluate(() => document.fonts.check('400 18px Inter')
          && [...document.fonts].every(face => face.status !== 'loading')), { message: 'the page\'s own fonts are up' }).toBe(true);
        await expect(page.locator('html'), 'the scripts have not run').toHaveAttribute('data-keys', '');
        await expect(page.locator('.sh-bar')).toBeVisible();
        const first = await placesOf(page, parts);
        const keys = await keysShown(page);
        expect(keys, 'the header is folded as on every page of this width').toEqual(viewport.width >= 1440
          ? ['quickstart', 'sim', 'studio', 'viz', 'library', 'docs', 'about', 'blog', 'more']
          : ['quickstart', 'sim', 'studio', 'more']);
        if (path.startsWith('/docs')) {
          expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'the chosen look\'s own ground').toBe('rgb(10, 8, 6)');
        }
        const drawn = first.filter(place => !place.endsWith('not drawn')).length;
        // On a phone the docs show no side menu; every other part is there from the first frame.
        expect(drawn, first.join('\n')).toBe(viewport.width < 1100 ? parts.filter(part => !part.startsWith('.site-menu')).length : parts.length);

        release();
        await page.waitForLoadState('load');
        await ready(page);
        await expect(page.locator('html'), 'the scripts have run').not.toHaveAttribute('data-keys', /.*/);
        expect(await placesOf(page, parts)).toEqual(first);
        expect(await keysShown(page)).toEqual(keys);
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('a key whose script does not load is not left standing', async ({ browser }) => {
  const { page, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    await page.route(/\/brand\/(?:site-pages|digital-twin-page)\.js/, route => route.abort());
    for (const [path, key] of [['/contact', '.sp-copy'], ['/faq', '.sp-faq-find'], ['/digital-twin', '.lp-copy'], ['/docs/modules.html', '.pdh-home-search']] as const) {
      await page.goto(path);
      await expect(page.locator(key).first(), path).toBeHidden();
    }
  } finally {
    await close();
  }
});

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`the conversation twin guide opens from the docs home and reads at ${viewport.width} px, ${look}`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport, colorScheme: look });
      try {
        await page.goto('/docs/modules.html');
        await page.locator('.col-content .tsd-member-summary-name > a[href^="documents/"]', { hasText: 'Conversation twins' }).click();
        await expect(page).toHaveURL(BASE + '/docs/documents/Conversation_twins.html');
        await ready(page);
        const headings = page.getByRole('heading', { level: 1 });
        await expect(headings).toHaveCount(1);
        await expect(headings).toContainText('Conversation twins');
        // The text at 18 px, and nothing in the guide under 14 px.
        const guide = page.locator('.pdh-guide');
        const sizes = await guide.evaluate(el => ({
          text: parseFloat(getComputedStyle(el.querySelector(':scope > p')!).fontSize),
          smallest: Math.min(...Array.from(el.querySelectorAll('p, li, td, th, code'), part => parseFloat(getComputedStyle(part).fontSize))),
        }));
        expect(sizes.text).toBe(18);
        expect(sizes.smallest).toBeGreaterThanOrEqual(14);
        // The headings start where the text does.
        const starts = await guide.evaluate(el => ['h1', 'h2', 'h3', 'p'].map(tag => {
          const part = el.querySelector(`:scope > ${tag}`)!;
          return Math.round(part.getBoundingClientRect().left + parseFloat(getComputedStyle(part).paddingLeft));
        }));
        expect(new Set(starts).size, `h1, h2, h3 and p start at ${starts.join(', ')}`).toBe(1);
        // The page stands still sideways; the questionnaire's table scrolls in its own box.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
        const wide = guide.locator('.pdh-table', { hasText: 'BUS-11, item 4' });
        expect(await wide.evaluate(el => getComputedStyle(el).overflowX)).toBe('auto');
        if (viewport.width < 600) expect(await wide.evaluate(el => el.scrollWidth > el.clientWidth), 'the table is wider than a phone').toBe(true);
        // A link of the guide's contents goes to its heading.
        await guide.getByRole('link', { name: 'Patience and leaving' }).first().click();
        await expect(guide.getByRole('heading', { name: 'Patience and leaving' })).toBeInViewport();
        await page.evaluate(() => scrollTo(0, 0));
        mkdirSync(OUT, { recursive: true });
        await page.screenshot({ path: `${OUT}/conversation-twin-guide-${viewport.width}-${look}.png` });
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

/** Every sentence of the live About page, which stays under its heading. */
const ABOUT_SENTENCES = [
  'Paracosm simulates any what-if as divergent timelines from one shared start.',
  "Change who leads or an event at a past turn, and an AI event director writes each timeline's crises.",
  'It is open-source TypeScript, on npm.',
  'Model one person, team or market under a proposed change and compare it against a control arm with the digital twin API (paracosm/digital-twin), or compile a scenario draft, a prompt or a document into a runnable multi-agent scenario across organizations, policies, clinical workflows or worlds: departments, metrics, crisis templates and progression hooks in one typed ScenarioPackage.',
  'Paracosm runs each scenario as timelines from the same seed, roster and dice.',
  "The kernel is deterministic; a language model writes the events the scenario does not fix, the department reports and each leader's choices.",
  "Change one thing between timelines, such as who leads, a leader's HEXACO personality or an event at a past turn, and compare where each one ends up.",
  'Snapshot any turn and fork it with a different actor, seed or event.',
  'A dashboard run takes 2 to 300 actors.',
  "The npm package exports two scenarios, Mars Genesis and Lunar Outpost, and the repository's scenarios/ folder holds six more.",
  'Paracosm is built by Frame.dev, the team behind AgentOS, the agent runtime it runs on.',
  'AgentOS carries its agent orchestration, model calls, tool forging and memory.',
  'To reach the team about investment, partnerships or private deployment, write to team@frame.dev.',
  'Paracosm is open source under the Apache-2.0 license.',
  'The source is on GitHub and the package on npm.',
  'A contribution comes in under the same license; CONTRIBUTING.md says how.',
  'Install the package with npm install paracosm. It needs Node.js 22 or newer and an OpenAI or Anthropic API key, or a model on your own computer through Ollama.',
  'Serve the same dashboard on your machine with npx paracosm dashboard, at http://localhost:3456.',
  'More answers are in the FAQ, and every way to reach the team is on the Contact page.',
] as const;

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`About draws the saved run's shared start and both timelines, and keeps every sentence, at ${viewport.width} px in the ${look} look`, async ({ browser, request }) => {
      test.setTimeout(90_000);
      const run = await savedRunOf(request);
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        await page.goto('/about');
        await ready(page);
        const figure = page.locator('main .sp-split');
        await expect(figure).toHaveAttribute('data-drawn', '');
        const start = figure.locator('.sp-field[data-field="start"]');
        const ends = [0, 1].map(side => figure.locator(`.sp-field[data-field="${side}"]`));

        // The shared start: every person, all alive, under plain words, in the neutral tiles of neither leader.
        await expect(start.locator('.lp-person')).toHaveCount(run.start.people.filter(person => person[2] === 1).length);
        const same = figure.getByText('Same start', { exact: true });
        await expect(same).toBeVisible();
        expect(await same.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { ground: cs.backgroundColor, edge: cs.borderTopWidth };
        }), '"Same start" is plain text').toEqual({ ground: 'rgba(0, 0, 0, 0)', edge: '0px' });
        const tileOf = (field: Locator) => field.evaluate(el => getComputedStyle(el).getPropertyValue('--lp-tile').trim());
        const [neutral, a, b] = await Promise.all([tileOf(start), tileOf(ends[0]), tileOf(ends[1])]);
        expect(neutral, 'the shared start is drawn in neither leader\'s colour').not.toBe(a);
        expect(neutral).not.toBe(b);
        expect(a).not.toBe(b);

        // Each timeline at its last turn: every person alive, the leader's name and how many are alive.
        const last = run.frames[run.frames.length - 1];
        for (const side of [0, 1] as const) {
          const alive = last.sides[side].people.filter(person => person[2] === 1).length;
          await expect(ends[side].locator('.lp-person')).toHaveCount(alive);
          await expect(ends[side].locator('.sp-field-name')).toHaveText(`${run.leaders[side].name}, ${alive} alive`);
        }
        // Each field's tiles are painted.
        for (const field of [start, ...ends]) {
          expect(await field.locator('canvas').evaluate((el) => {
            const canvas = el as HTMLCanvasElement;
            const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
            let painted = 0;
            for (let at = 3; at < data.length; at += 4) if (data[at] > 0) painted += 1;
            return painted;
          }), 'the field has tiles').toBeGreaterThan(0);
        }
        await expect(figure.locator('.sp-field-key')).toContainText('tile');

        // At 1,440 px the lead stands at the left of the run; on a phone the shared start stands over the two timelines, side by side.
        const [h1, startBox, aBox, bBox] = await Promise.all([page.locator('main h1').boundingBox(), start.boundingBox(), ends[0].boundingBox(), ends[1].boundingBox()]);
        if (viewport.width >= 1440) expect(startBox!.x, 'the run stands right of the heading').toBeGreaterThan(h1!.x + h1!.width - 1);
        else {
          expect(aBox!.y, 'the timelines stand under the shared start').toBeGreaterThanOrEqual(startBox!.y + startBox!.height - 1);
          expect(Math.abs(aBox!.y - bBox!.y), 'the two timelines stand side by side').toBeLessThanOrEqual(2);
        }

        // Every sentence and heading of the live page.
        const main = page.locator('main');
        expect((await main.locator('h2').allTextContents()).map(words => words.trim())).toEqual(['What it does', 'Who builds it', 'Open source', 'Try it']);
        const said = (await main.innerText()).replace(/\s+/g, ' ');
        for (const sentence of ABOUT_SENTENCES) expect(said, `About says "${sentence}"`).toContain(sentence);
        await expect(main.getByRole('link', { name: 'Run a what-if', exact: true })).toHaveAttribute('href', '/sim');
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
        mkdirSync(OUT, { recursive: true });
        await page.screenshot({ path: `${OUT}/about-run-${viewport.width}-${look}.png` });
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test('the missing page and the unsubscribe page move a glider, which stands still on a shorter field under reduced motion', async ({ browser }) => {
  test.setTimeout(90_000);
  const heights: Record<string, number> = {};
  for (const motion of ['no-preference', 'reduce'] as const) {
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({ baseURL: BASE, viewport, reducedMotion: motion, colorScheme: 'dark' });
      await context.addInitScript(() => {
        try { localStorage.setItem('paracosm-theme', 'dark'); } catch { /* storage refused: the look follows the system */ }
      });
      try {
        const page = await context.newPage();
        for (const path of ['/no-such-small-page', '/unsubscribe?t=aaaa']) {
          await page.goto(path);
          await ready(page);
          const field = page.locator('main .sp-glider');
          await expect(field).toBeVisible();
          heights[`${motion} ${viewport.width} ${path}`] = (await field.boundingBox())!.height;
          const cells = () => field.locator('i').evaluateAll(all => all
            .filter(cell => getComputedStyle(cell).visibility !== 'hidden' && getComputedStyle(cell.parentElement!).visibility !== 'hidden')
            .map((cell) => {
              const box = cell.getBoundingClientRect();
              return `${Math.round(box.left)},${Math.round(box.top)}`;
            }).sort().join(' '));
          const before = await cells();
          expect(before, 'the glider has tiles').not.toBe('');
          if (motion === 'no-preference') {
            await expect.poll(cells, { timeout: 5_000, message: `the glider moves on ${path}` }).not.toBe(before);
            // Pause holds it where it is, and a second press lets it go on.
            const pause = page.getByRole('checkbox', { name: 'Pause the moving tiles', exact: true });
            expect((await page.locator('.sp-glider-key').boundingBox())!.height, 'Pause is a 44 px key').toBeGreaterThanOrEqual(44);
            await pause.check();
            const held = await cells();
            await page.waitForTimeout(1_200);
            expect(await cells(), `Pause holds the glider on ${path}`).toBe(held);
            await pause.uncheck();
            await expect.poll(cells, { timeout: 5_000, message: `the glider goes on, on ${path}` }).not.toBe(held);
          } else {
            await expect(page.getByRole('checkbox', { name: 'Pause the moving tiles', exact: true })).toBeHidden();
            expect(await field.evaluate(el => el.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length), 'nothing runs').toBe(0);
            await page.waitForTimeout(1_200);
            expect(await cells(), `the glider stands still on ${path}`).toBe(before);
          }
          if (path.startsWith('/no-such')) {
            await expect(page.getByRole('link', { name: 'Go to the home page', exact: true })).toHaveAttribute('href', '/');
            await expect(page.getByRole('link', { name: 'Watch a run', exact: true })).toHaveAttribute('href', '/sim?tab=sim');
          }
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
          if (motion === 'no-preference') {
            mkdirSync(OUT, { recursive: true });
            await page.screenshot({ path: `${OUT}/${path.startsWith('/no-such') ? 'missing' : 'unsubscribe'}-${viewport.width}-dark.png`, fullPage: true });
          }
        }
      } finally {
        await context.close();
      }
    }
  }
  for (const viewport of VIEWPORTS) {
    for (const path of ['/no-such-small-page', '/unsubscribe?t=aaaa']) {
      expect(heights[`reduce ${viewport.width} ${path}`], `the still field is shorter on ${path} at ${viewport.width} px`)
        .toBeLessThan(heights[`no-preference ${viewport.width} ${path}`]);
    }
  }
});
