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
 * It writes a picture of each page at each width and look, at 2x, into
 * test-pictures/site-pages/ for the pull request.
 */
import { test, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { failures, measureText, saidOf } from '../support/readability.js';
import { FOOT_KEY, FOOT_LINKS, FOOT_SOCIALS, expectFoldedFoot, expectFootHoldsLargeText, expectShortFoot, foldKey, footNav, footOf, openFoot } from '../support/site-foot.js';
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
          expect(names.slice(-11)).toEqual(['Reports', 'Chat', 'Settings', 'How it works', 'Features', 'Digital twin API', 'FAQ', 'Contact', 'AgentOS', 'GitHub', 'npm']);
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
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ['/contact', '/privacy']) {
      await openForFoot(page, path);
      await scaleText(page, 2);
      await expectFootHoldsLargeText(page, `${path} at 390 px`);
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

    // At 1,440 px the row fits the foot and shows no arrow key.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(earlier).toHaveCount(0);
    await expect(later).toHaveCount(0);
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
