/** The shared header on the real site pages and dashboard, in both looks. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SERVERS } from '../support/frame.js';
import { pressStart } from '../support/start-run.js';
import { FOOT_LINE, FOOT_LINKS, FOOT_SOCIALS, openFoot } from '../support/site-foot.js';

const SITE = SERVERS.dashboard;
const WIDTHS = [320, 360, 390, 430, 480, 768, 1024, 1440] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

/**
 * The row's keys before More, in order, by their words and by the name each
 * key's `data-fold-key` carries. Where the row cannot hold every key, the
 * keys from the last one back move into More's menu, so the row always shows
 * a run of them from Run.
 */
const ROW_KEYS = ['Run', 'Watch', 'Studio', 'Visualization', 'Library', 'Docs', 'About', 'Blog'] as const;
const KEY_IDS: Record<string, string> = {
  Run: 'quickstart', Watch: 'sim', Studio: 'studio', Visualization: 'viz', Library: 'library', Docs: 'docs', About: 'about', Blog: 'blog',
};

/**
 * More's groups, in order, each with the names of its rows: Reports, Chat
 * and the FAQ stand in More at every width, one press away.
 */
const GROUPS = [
  { name: 'Dashboard', items: ['Reports', 'Chat', 'Settings'] },
  { name: 'Paracosm', items: ['How it works', 'Features', 'Digital twin API', 'FAQ', 'Contact'] },
  {
    name: 'AgentOS',
    items: [
      'AgentOS',
      'AgentOS Docs Home',
      'AgentOS Paracosm Guide',
      'Digital Twin API Guide',
      'TypeScript SDK Reference',
    ],
  },
  { name: 'Code', items: ['GitHub', 'npm'] },
] as const;
const GROUP_ITEMS: string[] = GROUPS.flatMap(group => [...group.items]);

/**
 * The site's pages. `own` is the row's key for the page, which carries the
 * page's mark where the row shows it and marks More where More's menu holds
 * it; `more` marks More at every width; null marks nothing.
 */
const PAGES = [
  { name: 'the landing page', path: '/', bar: '.sh-bar', own: null },
  { name: 'the dashboard', path: '/sim', bar: '#root .sh-bar', own: 'quickstart' },
  { name: 'the API docs', path: '/docs', bar: '.sh-bar', own: 'docs' },
  { name: 'About', path: '/about', bar: '.sh-bar', own: 'about' },
  { name: 'FAQ', path: '/faq', bar: '.sh-bar', own: 'more' },
  { name: 'Contact', path: '/contact', bar: '.sh-bar', own: 'more' },
  { name: 'Privacy', path: '/privacy', bar: '.sh-bar', own: null },
  { name: 'Terms', path: '/terms', bar: '.sh-bar', own: null },
  { name: 'the digital twin API page', path: '/digital-twin', bar: '.sh-bar', own: 'more' },
  { name: 'an API docs article', path: '/docs/index.html', bar: '.sh-bar', own: 'docs' },
] as const;
type Site = typeof PAGES[number];

const GITHUB = 'https://github.com/framerslab/paracosm';
const NPM = 'https://www.npmjs.com/package/paracosm';

/**
 * Every link master's three headers carried at e88f52ba: the landing page's
 * bar (the mark, Demo, Docs, GitHub), the dashboard's (the mark, Run, Watch,
 * Reports, and under More six sections, Docs, GitHub and npm) and the docs'
 * (the mark, AGENTOS, Home, Simulation, API Docs, GitHub, npm, and in its
 * phone menu AgentOS and Discord). The one header holds them in its row or
 * under More, with the AgentOS blog; AgentOS and Discord stand in the docs' foot.
 */
const IN_THE_HEADER = [
  '/', '/sim', '/sim?tab=sim', '/sim?tab=reports', '/sim?tab=studio', '/sim?tab=viz', '/sim?tab=chat',
  '/sim?tab=library', '/sim?tab=settings', '/about', '/faq', '/contact', '/docs',
  'https://agentos.sh/blog', 'https://agentos.sh',
  'https://docs.agentos.sh',
  'https://docs.agentos.sh/features/paracosm',
  'https://docs.agentos.sh/features/paracosm-digital-twin',
  'https://docs.agentos.sh/paracosm/paracosm',
  GITHUB, NPM,
];
const IN_THE_DOCS_FOOT = ['https://agentos.sh', 'https://wilds.ai/discord'];

/** A link as the header names its target: a dashboard tab by its tab, a docs page as /docs. */
function normal(href: string, base: string): string {
  const url = new URL(href, base);
  if (url.origin !== new URL(base).origin) return url.href.replace(/\/$/, '');
  if (url.pathname === '/sim') {
    const tab = url.searchParams.get('tab');
    return tab && tab !== 'quickstart' ? '/sim?tab=' + tab : '/sim';
  }
  if (url.pathname.startsWith('/docs')) return '/docs';
  return url.pathname;
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

async function open(browser: Browser, look: Look, site: Site, width: number, options: { reducedMotion?: 'reduce' | 'no-preference' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: look, reducedMotion: options.reducedMotion ?? 'reduce' });
  await context.addInitScript((chosen) => {
    try { localStorage.setItem('paracosm-theme', chosen); } catch { /* a page without storage keeps the default */ }
  }, look);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(`${site.path}: ${error.message}`));
  await page.goto(SITE + site.path);
  await ready(page, site);
  return { page, errors, context };
}

async function ready(page: Page, site: Site): Promise<void> {
  await expect(page.locator(site.bar + '[data-measured]')).toHaveCount(1, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(page);
}

type Box = { x: number; y: number; width: number; height: number };
type Row = {
  keys: { id: string; label: string; box: Box; current: string | null }[];
  mark: Box | null;
  wordmark: Box | null;
  look: Box | null;
  controlsInOrder: string[];
  controls: Box[];
  bar: Box;
  rowOverflow: number;
  rightmost: number;
  current: string[];
  menuKey: { name: string; icon: boolean };
};

async function rowOf(page: Page, site: Site): Promise<Row> {
  return page.locator(site.bar).evaluate((bar) => {
    const box = (el: Element | null) => {
      if (!el || el.getClientRects().length === 0) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const name = (el: Element) => el.classList.contains('sh-more') ? 'more' : el.getAttribute('data-fold-key') ?? el.className;
    const row = bar.querySelector('.sh-row') as HTMLElement;
    const more = bar.querySelector('.sh-more') as HTMLElement;
    const keys = Array.from(bar.querySelectorAll('.sh-keys > .sh-key')).filter(key => key.getClientRects().length > 0).map(key => ({
      id: name(key),
      label: (key.querySelector('.sh-label')?.textContent ?? '').trim(),
      box: box(key)!,
      current: key.getAttribute('aria-current'),
    }));
    const controls = Array.from(row.querySelectorAll('a, button')).map(box).filter((b): b is NonNullable<typeof b> => b !== null);
    let rightmost = -Infinity;
    for (const el of Array.from(bar.querySelectorAll('.sh-row *'))) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && b.height > 0) rightmost = Math.max(rightmost, b.right);
    }
    const icon = more.querySelector('.sh-menu-glyph');
    return {
      keys,
      mark: box(bar.querySelector('.sh-mark')),
      wordmark: box(bar.querySelector('.sh-wordmark')),
      look: box(bar.querySelector('.sh-look')),
      controlsInOrder: Array.from(row.querySelectorAll('a, button')).filter(el => box(el)).map(el =>
        el.getAttribute('aria-label') || (el.classList.contains('sh-more') && icon && box(icon) ? icon.getAttribute('aria-label')! : el.textContent!.trim())),
      controls,
      bar: box(bar)!,
      rowOverflow: row.scrollWidth - row.clientWidth,
      rightmost: rightmost - window.innerWidth,
      // A key the stylesheet or the fold hides keeps its mark in the markup, out of sight and out of the page's outline.
      current: Array.from(row.querySelectorAll('[aria-current]')).filter(el => el.getClientRects().length > 0).map(name),
      menuKey: { name: icon && box(icon) ? icon.getAttribute('aria-label')! : (more.querySelector('.sh-label')?.textContent ?? '').trim(), icon: !!box(icon) },
    };
  });
}

/**
 * The row's words before More, which must be a run of ROW_KEYS from Run, in
 * order: Run and Watch at every width beside the mark, and Studio from 390 px.
 */
function expectRowKeys(what: string, labels: string[], width: number): void {
  expect(labels, `${what}: the row's keys run from Run in order`).toEqual(ROW_KEYS.slice(0, labels.length));
  if (width >= 390) expect(labels.length, `${what}: Run, Watch and Studio stand in the row`).toBeGreaterThanOrEqual(3);
  else expect(labels.length, `${what}: Run and Watch stand in the row`).toBeGreaterThanOrEqual(2);
  if (width >= 1440) expect(labels, `${what}: every key stands in the row at ${width} px`).toEqual([...ROW_KEYS]);
}

/** What the row marks as the page, given the row's keys: the page's own key, or More where its menu holds the page. */
function expectedCurrent(site: Site, ids: string[]): string[] {
  if (site.own === null) return [];
  if (site.own === 'more') return ['more'];
  return ids.includes(site.own) ? [site.own] : ['more'];
}

/**
 * The names More's menu lists, given what the row shows: the link home and
 * the keys the row does not show, in the row's order, the look switch where
 * the row has folded it, then the groups' rows.
 */
function expectedMenu(labels: string[], homeShown: boolean, look: { shown: boolean; to: Look }): string[] {
  return [
    ...(homeShown ? [] : ['Paracosm home']), ...ROW_KEYS.slice(labels.length),
    ...(look.shown ? [] : [`Switch to the ${look.to} look`]), ...GROUP_ITEMS,
  ];
}

test('the header and footer link to Paracosm, Frame.dev and AgentOS on every page', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const look of LOOKS) {
    for (const site of PAGES) {
      const { page, context } = await open(browser, look, site, 1440);
      try {
        for (const width of [320, 390, 768, 1440]) {
          await test.step(`${site.name}, ${width} px, ${look}`, async () => {
            await page.setViewportSize({ width, height: 844 });
            await settle(page);
            await settle(page);
            const bar = page.locator(site.bar);
            const row = await rowOf(page, site);
            const labels = row.keys.filter(key => key.id !== 'more').map(key => key.label);
            expectRowKeys(`${site.name} at ${width} px`, labels, width);
            const menuKey = width < 600 ? 'Menu' : 'More';
            expect(row.controlsInOrder).toEqual([
              'Paracosm, home', ...labels, menuKey,
              'Paracosm on GitHub', `Switch to the ${look === 'dark' ? 'light' : 'dark'} look`,
            ]);
            await bar.getByRole('button', { name: menuKey, exact: true }).click();
            const menu = bar.getByRole('menu', { name: 'Sections' });
            const agentos = menu.getByRole('group', { name: 'AgentOS', exact: true });
            const expectedAgentosLinks = [
              ['AgentOS', 'https://agentos.sh'],
              ['AgentOS Docs Home', 'https://docs.agentos.sh/'],
              ['AgentOS Paracosm Guide', 'https://docs.agentos.sh/features/paracosm'],
              ['Digital Twin API Guide', 'https://docs.agentos.sh/features/paracosm-digital-twin'],
              ['TypeScript SDK Reference', 'https://docs.agentos.sh/paracosm/paracosm'],
            ] as const;
            await expect(agentos.getByRole('menuitem')).toHaveCount(expectedAgentosLinks.length);
            for (const [idx, [itemName, itemHref]] of expectedAgentosLinks.entries()) {
              const rowItem = agentos.getByRole('menuitem').nth(idx);
              await expect(rowItem.locator('.sh-item-name')).toHaveText(itemName);
              await expect(rowItem).toHaveAttribute('href', itemHref);
              await expect(rowItem.locator('.sh-item-line')).not.toBeEmpty();
            }
            // The mark stands in the row at every width, so the menu never repeats the link home.
            await expect(bar.getByRole('menuitem', { name: 'Paracosm home' })).toHaveCount(0);
            await page.keyboard.press('Escape');

            // The one short foot: the same links on every page, then one line naming Paracosm, Frame.dev and AgentOS.
            const foot = page.getByRole('contentinfo');
            await expect(foot).toHaveCount(1);
            // The dashboard's foot starts folded; Show links opens it, and it stays open.
            if (site.path === '/sim') await openFoot(page);
            const footNav = foot.getByRole('navigation', { name: 'Footer', exact: true });
            await expect(footNav.getByRole('link')).toHaveText(FOOT_LINKS.map(link => link.label));
            for (const { label, href } of FOOT_LINKS) {
              await expect(footNav.getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href);
            }
            const line = foot.locator('.ft-copy');
            await expect(line).toHaveText(FOOT_LINE);
            await expect(line.getByRole('link', { name: 'Frame.dev', exact: true })).toHaveAttribute('href', 'https://frame.dev');
            const builtOn = line.getByRole('link', { name: 'AgentOS', exact: true });
            await expect(builtOn).toHaveAttribute('href', 'https://agentos.sh');
            expect(await builtOn.evaluate(link => parseFloat(getComputedStyle(link).fontSize))).toBeGreaterThanOrEqual(15);
            // The foot holds no group headings and no email address.
            await expect(foot.getByRole('heading')).toHaveCount(0);
            expect(await foot.locator('a[href^="mailto:"]').count()).toBe(0);
            const socials = foot.getByRole('list', { name: 'Frame.dev on social media' });
            await expect(socials.getByRole('link')).toHaveCount(FOOT_SOCIALS.length);
            for (const { name, href } of FOOT_SOCIALS) {
              await expect(socials.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
            }
          });
        }
      } finally {
        await context.close();
      }
    }
  }
});

test('the row holds its seven keys in order at 1,440 px, then More, the GitHub mark and the look switch', async ({ browser }) => {
  for (const look of LOOKS) {
    for (const site of PAGES) {
      const { page, errors, context } = await open(browser, look, site, 1440);
      try {
        const row = await rowOf(page, site);
        const name = `${site.name} at 1,440 px, ${look}`;
        expect(row.keys.map(key => key.label), name).toEqual([...ROW_KEYS, 'More']);
        expect(row.keys.map(key => key.id), name).toEqual([...ROW_KEYS.map(label => KEY_IDS[label]), 'more']);
        expect(row.controlsInOrder, name).toEqual([
          'Paracosm, home', ...ROW_KEYS, 'More', 'Paracosm on GitHub', `Switch to the ${look === 'dark' ? 'light' : 'dark'} look`,
        ]);
        // Every key fits, so the menu key reads More and shows no menu icon.
        expect(row.menuKey, name).toEqual({ name: 'More', icon: false });
        await expect(page.locator(site.bar + ' .sh-more'), name).toHaveAccessibleName('More');
        expect(row.current, name).toEqual(expectedCurrent(site, row.keys.map(key => key.id)));
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
  }
});

/** The AgentOS blog, where Paracosm's posts are: the header's Blog key opens it in this tab. */
const AGENTOS_BLOG = 'https://agentos.sh/blog/';

test('Blog opens the AgentOS blog in this tab, from the row at 1,440 px and from More at 390 px, in both looks', async ({ browser }) => {
  test.setTimeout(240_000);
  const pages = PAGES.filter(site => ['/', '/sim', '/about', '/docs'].includes(site.path));
  for (const look of LOOKS) {
    for (const site of pages) {
      for (const width of [1440, 390]) {
        await test.step(`${site.name}, ${width} px, ${look}`, async () => {
          const { page, errors, context } = await open(browser, look, site, width);
          try {
            // The test answers for agentos.sh, so the press is checked without the network.
            await context.route(`${AGENTOS_BLOG}**`, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>AgentOS blog</title><h1>Blog</h1>' }));
            const bar = page.locator(site.bar);
            const rowKey = bar.locator('.sh-keys a.sh-key[data-fold-key="blog"]');
            await expect(rowKey, 'one Blog key in the row').toHaveCount(1);
            await expect(rowKey).toHaveAttribute('href', AGENTOS_BLOG);
            expect(await rowKey.getAttribute('target'), 'the row\'s Blog opens in this tab').toBeNull();
            expect(await rowKey.getAttribute('aria-current'), 'no Paracosm page marks Blog').toBeNull();
            // Reached and opened by the keyboard alone, as before.
            if (width === 1440) {
              await expect(rowKey, 'Blog stands in the row at 1,440 px').toBeVisible();
              // Tab from About, the key before it, reaches Blog.
              await bar.locator('.sh-keys a.sh-key[data-fold-key="about"]').focus();
              await page.keyboard.press('Tab');
              await expect(rowKey, 'Tab from About reaches Blog').toBeFocused();
            } else {
              await expect(rowKey, 'the row folds Blog into More at 390 px').toBeHidden();
              // Enter on More opens its menu on the first row; the arrow keys walk the rows to Blog.
              await bar.locator('.sh-more').focus();
              await page.keyboard.press('Enter');
              const menu = bar.getByRole('menu', { name: 'Sections' });
              await expect(menu).toBeVisible();
              const blog = menu.locator(`a[href="${AGENTOS_BLOG}"]`);
              await expect(blog, 'More holds Blog once').toHaveCount(1);
              await expect(blog.locator('.sh-item-name')).toHaveText('Blog');
              expect(await blog.getAttribute('target'), 'More\'s Blog opens in this tab').toBeNull();
              expect(await blog.getAttribute('aria-current'), 'no Paracosm page marks Blog').toBeNull();
              const rows = await menu.getByRole('menuitem').count();
              for (let step = 0; step < rows && !(await blog.evaluate(link => link === document.activeElement)); step += 1) {
                await page.keyboard.press('ArrowDown');
              }
              await expect(blog, 'the arrow keys reach Blog in More').toBeFocused();
            }
            await Promise.all([page.waitForURL(AGENTOS_BLOG), page.keyboard.press('Enter')]);
            expect(page.url()).toBe(AGENTOS_BLOG);
            expect(context.pages(), 'no new tab').toHaveLength(1);
            await expect(page.getByRole('heading', { name: 'Blog' })).toBeVisible();
            expect(errors, 'no page error').toEqual([]);
          } finally {
            await context.close();
          }
        });
      }
    }
  }
});

function sameBox(what: string, a: Box | null, b: Box | null): void {
  expect(!!a, `${what}: shown on both pages`).toBe(!!b);
  if (!a || !b) return;
  expect(Math.abs(a.x - b.x), `${what}: left offset`).toBeLessThanOrEqual(2);
  expect(Math.abs(a.height - b.height), `${what}: height`).toBeLessThanOrEqual(1);
}

for (const look of LOOKS) {
  test(`one header row on every page at every width, ${look}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const opened = [];
    for (const site of PAGES) opened.push({ site, ...(await open(browser, look, site, 1440)) });
    try {
      for (const width of WIDTHS) {
        await test.step(`${width} px`, async () => {
          const rows: Row[] = [];
          for (const { page, site } of opened) {
            await page.setViewportSize({ width, height: 844 });
            await settle(page);
            await settle(page);
            expect(await page.evaluate(() => document.documentElement.classList.contains('light')), `${site.name}: the ${look} look`).toBe(look === 'light');
            await expect(page.locator(site.bar + ' .sh-status, ' + site.bar + ' .sh-how')).toHaveCount(0);
            rows.push(await rowOf(page, site));
          }
          const [landing] = rows;
          for (const [index, row] of rows.entries()) {
            const name = `${PAGES[index].name} at ${width} px, ${look}`;
            // One row: every control's middle on one line, more than one control, nothing past the edge.
            const middles = row.controls.map(b => b.y + b.height / 2);

            expect(Math.max(...middles) - Math.min(...middles), `${name}: one row`).toBeLessThanOrEqual(1);
            expect(row.rowOverflow, `${name}: the row holds its controls`).toBeLessThanOrEqual(1);
            expect(row.rightmost, `${name}: nothing reaches past the window`).toBeLessThanOrEqual(0);
            expect(row.bar.height, `${name}: the bar is 56 px high`).toBeLessThanOrEqual(57);
            for (const b of row.controls) {
              expect(b.height, `${name}: a 44 px target`).toBeGreaterThanOrEqual(44);
              expect(b.width, `${name}: a 44 px target`).toBeGreaterThanOrEqual(44);
            }
            if (width === 390) {
              for (let index = 1; index < row.controls.length; index++) {
                const previous = row.controls[index - 1];
                expect(row.controls[index].x - previous.x - previous.width, `${name}: space between targets`).toBeGreaterThanOrEqual(4);
              }
            }
            const site = PAGES[index];
            const labels = row.keys.filter(key => key.id !== 'more').map(key => key.label);
            expectRowKeys(name, labels, width);
            // Every page shows the landing page's keys at the same width.
            expect(row.keys.map(key => key.label), name).toEqual(landing.keys.map(key => key.label));
            expect(row.controlsInOrder, name).toEqual(landing.controlsInOrder);
            // The menu key reads More from 600 px and is the menu icon named Menu on a phone.
            expect(row.menuKey, name).toEqual(width < 600 ? { name: 'Menu', icon: true } : { name: 'More', icon: false });
            expect(row.current, name).toEqual(expectedCurrent(site, row.keys.map(key => key.id)));
            sameBox('the mark', landing.mark, row.mark);
            sameBox('the logotype', landing.wordmark, row.wordmark);
            sameBox('the look switch', landing.look, row.look);
          }
        });
      }
      for (const { errors } of opened) expect(errors, 'no page error').toEqual([]);
    } finally {
      for (const { context } of opened) await context.close();
    }
  });
}

/** The pages the narrow-row case walks: the landing page, the dashboard and the FAQ. */
const NARROW_PAGES = PAGES.filter(site => site.path === '/' || site.path === '/sim' || site.path === '/faq');

/**
 * The narrow row, read from the page: the link home and its mark, the first
 * control, whether anything scrolls sideways, every control's line, and the
 * space between each pair of neighbouring keys measured between what a
 * person sees of them (a key's words, or the menu icon of More on a phone).
 */
async function narrowMarkOf(page: Page, site: Site) {
  return page.locator(site.bar).evaluate((bar) => {
    const shown = (el: Element | null): el is Element => !!el && el.getClientRects().length > 0;
    const row = bar.querySelector('.sh-row') as HTMLElement;
    const keysRow = bar.querySelector('.sh-keys') as HTMLElement;
    const home = bar.querySelector('.sh-row > .sh-home') as HTMLElement;
    const mark = home.querySelector('.sh-mark');
    const style = getComputedStyle(row);
    const start = row.getBoundingClientRect().left + parseFloat(style.paddingLeft);
    const controls = Array.from(row.querySelectorAll<HTMLElement>('a, button')).filter(shown);
    const middles = controls.map(el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
    const keys = Array.from(keysRow.querySelectorAll<HTMLElement>(':scope > .sh-key')).filter(shown);
    const seen = keys.map((key) => {
      const icon = key.classList.contains('sh-more') ? key.querySelector('.sh-menu-glyph') : null;
      const part = shown(icon) ? icon : key.querySelector('.sh-label');
      const r = part!.getBoundingClientRect();
      return { name: (key.getAttribute('aria-label') || key.textContent || '').trim() || 'Menu', left: r.left, right: r.right };
    });
    const gaps = seen.slice(1).map((part, index) => ({ between: `${seen[index].name} and ${part.name}`, gap: part.left - seen[index].right }));
    const homeBox = home.getBoundingClientRect();
    const markBox = shown(mark) ? mark.getBoundingClientRect() : null;
    return {
      first: controls[0] === home,
      homeLeft: homeBox.left - start,
      homeSize: { width: homeBox.width, height: homeBox.height },
      mark: markBox ? { width: markBox.width, inside: markBox.left >= homeBox.left - 0.5 && markBox.right <= homeBox.right + 0.5 } : null,
      oneLine: Math.max(...middles) - Math.min(...middles),
      rowScroll: row.scrollWidth - row.clientWidth,
      keysScroll: keysRow.scrollWidth - keysRow.clientWidth,
      scrolling: bar.hasAttribute('data-scroll'),
      pageScroll: document.documentElement.scrollWidth - window.innerWidth,
      small: controls.filter(el => { const r = el.getBoundingClientRect(); return r.width < 44 || r.height < 44; })
        .map(el => el.getAttribute('aria-label') || el.textContent!.trim()),
      gaps,
    };
  });
}

for (const look of LOOKS) {
  test(`the mark is the link home at the bar's left end from 320 px, and the row's keys stand at one gap on a phone, ${look}`, async ({ browser }) => {
    test.setTimeout(180_000);
    for (const site of NARROW_PAGES) {
      const { page, errors, context } = await open(browser, look, site, 390);
      try {
        for (const width of [320, 360, 390]) {
          await test.step(`${site.name} at ${width} px`, async () => {
            await page.setViewportSize({ width, height: 844 });
            await settle(page);
            await settle(page);
            const name = `${site.name} at ${width} px, ${look}`;
            const home = page.locator(site.bar).locator('.sh-row > .sh-home');
            await expect(home, `${name}: the link home stands in the row`).toBeVisible();
            await expect(home, `${name}: the link home`).toHaveAttribute('href', '/');
            await expect(home, `${name}: the link home's name`).toHaveAccessibleName('Paracosm, home');
            await expect(home.locator('svg.sh-mark'), `${name}: the mark`).toBeVisible();
            const row = await narrowMarkOf(page, site);
            expect(row.first, `${name}: the mark is the row's first control`).toBe(true);
            expect(Math.abs(row.homeLeft), `${name}: the mark stands at the bar's left end`).toBeLessThanOrEqual(1);
            expect(row.homeSize.width, `${name}: the link home is a 44 px target`).toBeGreaterThanOrEqual(44);
            expect(row.homeSize.height, `${name}: the link home is a 44 px target`).toBeGreaterThanOrEqual(44);
            expect(row.mark?.inside, `${name}: the mark shows inside the link home`).toBe(true);
            expect(row.mark!.width, `${name}: the mark is drawn at its size`).toBeGreaterThanOrEqual(20);
            expect(row.oneLine, `${name}: one row`).toBeLessThanOrEqual(1);
            expect(row.rowScroll, `${name}: the row does not scroll sideways`).toBeLessThanOrEqual(1);
            expect(row.keysScroll, `${name}: the keys do not scroll sideways`).toBeLessThanOrEqual(1);
            expect(row.scrolling, `${name}: the keys fold into More instead of scrolling`).toBe(false);
            expect(row.pageScroll, `${name}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
            expect(row.small, `${name}: every control is a 44 px target`).toEqual([]);
            expect(row.gaps.length, `${name}: Run, Watch and More stand in the row`).toBeGreaterThanOrEqual(2);
            const sizes = row.gaps.map(entry => entry.gap);
            expect(Math.max(...sizes) - Math.min(...sizes), `${name}: one gap between neighbouring keys, ${JSON.stringify(row.gaps)}`).toBeLessThanOrEqual(1);
            for (const entry of row.gaps) expect(entry.gap, `${name}: space between ${entry.between}`).toBeGreaterThanOrEqual(8);
          });
        }
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
  });
}

/** Compares the shared DOM with the menu open, allowing for page state and page-specific actions. */
async function markupOf(page: Page, site: Site): Promise<string> {
  await expect(page.locator('.sh-bar')).toHaveCount(1);
  const header = page.locator(site.bar);
  await expect(header.locator('.sh-row > nav')).toHaveAccessibleName(
    site.path === '/' || site.path === '/sim' ? 'Sections' : 'Site',
  );
  await header.locator('.sh-more').click();
  const menu = header.getByRole('menu', { name: 'Sections' });
  await expect(menu).toBeVisible();
  return header.evaluate(el => {
    const clone = el.cloneNode(true) as HTMLElement;
    for (const attr of ['data-page', 'data-current', 'data-drawn']) clone.removeAttribute(attr);
    for (const key of clone.querySelectorAll('[aria-current], [data-lp-demo]')) {
      key.removeAttribute('aria-current');
      key.removeAttribute('data-lp-demo');
    }
    clone.querySelector('.sh-row > nav')?.setAttribute('aria-label', 'Sections');
    clone.querySelector('.sh-menu')?.removeAttribute('style');
    // The group test exercises How it works separately as a link and a dialog action.
    clone.querySelector('.sh-menu [data-how]')?.remove();
    for (const link of clone.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const url = new URL(link.getAttribute('href')!, location.href);
      if (url.origin !== location.origin) continue;
      if (url.pathname === '/sim' && url.search === '?tab=quickstart') url.search = '';
      link.setAttribute('href', url.pathname + url.search + url.hash);
    }
    return clone.outerHTML;
  });
}

test('the same header markup on every page type, including folded links', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const width of [390, 1440]) {
    const seen: { name: string; markup: Awaited<ReturnType<typeof markupOf>> }[] = [];
    for (const site of PAGES) {
      const { page, errors, context } = await open(browser, 'dark', site, width);
      try {
        seen.push({ name: site.name, markup: await markupOf(page, site) });
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
    const [landing] = seen;
    for (const { name, markup } of seen) {
      expect(markup, `${name}: header markup at ${width} px`).toBe(landing.markup);
    }
  }
});

/**
 * Every page type, and the dashboard on each of its tabs. `key` names the
 * row's key for the page, which carries the page's mark where the row shows
 * it; `menu` names the row of More's menu that holds the page, so More is
 * marked as the page where the row does not show its key.
 */
type Stop = { name: string; path: string; tab?: string; key?: string; menu?: string };
const EVERY_PAGE: readonly Stop[] = [
  { name: 'Run', path: '/sim', tab: 'quickstart', key: 'quickstart', menu: 'Run' },
  { name: 'Watch', path: '/sim?tab=sim', tab: 'sim', key: 'sim', menu: 'Watch' },
  { name: 'Reports', path: '/sim?tab=reports', tab: 'reports', menu: 'Reports' },
  { name: 'Settings', path: '/sim?tab=settings', tab: 'settings', menu: 'Settings' },
  { name: 'Studio', path: '/sim?tab=studio', tab: 'studio', key: 'studio', menu: 'Studio' },
  { name: 'Visualization', path: '/sim?tab=viz', tab: 'viz', key: 'viz', menu: 'Visualization' },
  { name: 'Chat', path: '/sim?tab=chat', tab: 'chat', menu: 'Chat' },
  { name: 'Library', path: '/sim?tab=library', tab: 'library', key: 'library', menu: 'Library' },
  { name: 'the landing page', path: '/' },
  { name: 'About', path: '/about', key: 'about', menu: 'About' },
  { name: 'FAQ', path: '/faq', menu: 'FAQ' },
  { name: 'Contact', path: '/contact', menu: 'Contact' },
  { name: 'the API docs', path: '/docs', key: 'docs', menu: 'Docs' },
  { name: 'an API docs article', path: '/docs/index.html', key: 'docs', menu: 'Docs' },
];

type Header = {
  controls: { name: string; left: number; width: number }[];
  labels: string[];
  ids: string[];
  current: string[];
};

/** Each control the row shows, in order, by its accessible name, with its left edge and width. */
async function headerOf(page: Page, bar: string): Promise<Header> {
  return page.locator(bar).evaluate((el) => {
    const shown = (node: Element) => node.getClientRects().length > 0;
    const row = el.querySelector('.sh-row')!;
    const name = (node: Element) => node.classList.contains('sh-more') ? 'more' : node.getAttribute('data-fold-key') ?? '?';
    const keys = Array.from(row.querySelectorAll('.sh-keys > .sh-key:not(.sh-more)')).filter(shown);
    return {
      controls: Array.from(row.querySelectorAll('a, button')).filter(shown).map((control) => {
        const box = control.getBoundingClientRect();
        return { name: (control.getAttribute('aria-label') || control.textContent || '').trim(), left: box.left, width: box.width };
      }),
      labels: keys.map(key => (key.querySelector('.sh-label')?.textContent ?? '').trim()),
      ids: keys.map(name),
      current: Array.from(row.querySelectorAll('[aria-current]')).filter(shown).map(name),
    };
  });
}

for (const look of LOOKS) {
  test(`every page and every dashboard tab show the Run page's row at 390 and 1,440 px, and mark the page in the row or in More, ${look}`, async ({ browser }) => {
    test.setTimeout(240_000);
    for (const width of [390, 1440] as const) {
      await test.step(`${width} px`, async () => {
        const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: look, reducedMotion: 'reduce' });
        await context.addInitScript((chosen) => {
          try { localStorage.setItem('paracosm-theme', chosen); } catch { /* a page without storage keeps the default */ }
        }, look);
        try {
          const page = await context.newPage();
          let run: Header | null = null;
          for (const stop of EVERY_PAGE) {
            const name = `${stop.name} at ${width} px, ${look}`;
            const bar = stop.path.startsWith('/sim') ? '#root .sh-bar' : '.sh-bar';
            await page.goto(SITE + stop.path);
            await expect(page.locator(bar + (stop.tab ? `[data-current="${stop.tab}"]` : '') + '[data-measured]'), name).toHaveCount(1, { timeout: 20_000 });
            await page.evaluate(() => document.fonts.ready.then(() => undefined));
            await settle(page);
            const header = await headerOf(page, bar);
            // Run comes first: its row is the one every other page is held to.
            if (!run) run = header;
            const reference: Header = run;
            expectRowKeys(`${name}: the row's keys`, header.labels, width);
            expect(header.labels, `${name}: the row's keys are Run's`).toEqual(reference.labels);
            expect(header.controls.map(control => control.name), `${name}: the row's controls in order`)
              .toEqual(reference.controls.map(control => control.name));
            for (const [index, control] of header.controls.entries()) {
              expect(Math.abs(control.left - reference.controls[index].left), `${name}: ${control.name} starts where it does on Run`).toBeLessThanOrEqual(1);
              expect(Math.abs(control.width - reference.controls[index].width), `${name}: ${control.name} is as wide as on Run`).toBeLessThanOrEqual(1);
            }
            const inRow = !!stop.key && header.ids.includes(stop.key);
            expect(header.current, `${name}: the key marked as the page`).toEqual(inRow ? [stop.key] : stop.menu ? ['more'] : []);
            const more = page.locator(bar + ' .sh-more');
            await expect(more, name).toHaveAccessibleName(width < 600 ? 'Menu' : 'More');
            await more.click();
            const menu = page.locator(bar).getByRole('menu', { name: 'Sections' });
            await expect(menu, name).toBeVisible();
            const marked = menu.locator('[role="menuitem"][aria-current="page"] .sh-item-name');
            if (stop.menu && !inRow) await expect(marked, `${name}: More's menu marks the page`).toHaveText([stop.menu]);
            else await expect(marked, `${name}: More's menu marks nothing`).toHaveCount(0);
            await page.keyboard.press('Escape');
            await expect(menu, name).toBeHidden();
          }
        } finally {
          await context.close();
        }
      });
    }
  });
}

function contrast(ink: string, ground: string): number {
  const luminance = (color: string) => {
    const channels = color.match(/\d+/g)!.slice(0, 3).map(value => {
      const channel = Number(value) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const [lighter, darker] = [luminance(ink), luminance(ground)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test('More holds Dashboard, Paracosm, AgentOS and Code, each a named group of named rows with a line each', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const look of LOOKS) {
    for (const site of [PAGES[0], PAGES[1], PAGES[2]]) {
      const { page, errors, context } = await open(browser, look, site, 1440);
      try {
        const bar = page.locator(site.bar);
        await bar.locator('.sh-more').click();
        const menu = bar.getByRole('menu', { name: 'Sections' });
        await expect(menu).toBeVisible();
        // Every key fits at 1,440 px, so the menu holds the groups alone.
        await expect(menu.getByRole('separator')).toHaveCount(0);
        await expect(menu.getByRole('group')).toHaveCount(GROUPS.length);
        for (const [index, { name, items }] of GROUPS.entries()) {
          const group = menu.getByRole('group').nth(index);
          await expect(group, `${site.name}: group ${index + 1}`).toHaveAccessibleName(name);
          // The group's name shows over its rows, in the menu's own type: no capital-letter tag.
          const title = group.locator('.sh-group-name');
          await expect(title).toHaveText(name);
          await expect(title).toBeVisible();
          const type = await title.evaluate(el => {
            const style = getComputedStyle(el);
            return { transform: style.textTransform, size: parseFloat(style.fontSize), family: style.fontFamily.split(',')[0].replace(/["']/g, '').trim() };
          });
          expect(type, `${site.name}: ${name}'s name`).toEqual({ transform: 'none', size: 15, family: 'Inter' });
          const { ink, panel } = await title.evaluate(el => ({
            ink: getComputedStyle(el).color,
            panel: getComputedStyle(el.closest('.sh-menu')!).backgroundColor,
          }));
          expect(contrast(ink, panel), `${site.name}: ${name}'s heading contrast, ${look}`).toBeGreaterThanOrEqual(12);
          await expect(group.locator('.sh-item-name')).toHaveText([...items]);
          const lines = await group.locator('.sh-item-line').allTextContents();
          expect(lines, `${site.name}: each row of ${name} has its one line`).toHaveLength(items.length);
          for (const line of lines) expect(line.trim(), `${site.name}: a row's line in ${name}`).not.toBe('');
        }
        const code = menu.getByRole('group', { name: 'Code', exact: true });
        await expect(code.getByRole('menuitem', { name: /^GitHub/ })).toHaveAttribute('href', GITHUB);
        await expect(code.getByRole('menuitem', { name: /^GitHub/ })).toHaveAttribute('target', '_blank');
        await expect(code.getByRole('menuitem', { name: /^npm/ })).toHaveAttribute('href', NPM);
        const paracosm = menu.getByRole('group', { name: 'Paracosm', exact: true });
        await expect(paracosm.getByRole('menuitem', { name: /^Contact/ })).toHaveAttribute('href', '/contact');
        await expect(paracosm.getByRole('menuitem', { name: /^FAQ/ })).toHaveAttribute('href', '/faq');
        const dashboard = menu.getByRole('group', { name: 'Dashboard', exact: true });
        await expect(dashboard.getByRole('menuitem', { name: /^Reports/ })).toHaveAttribute('href', /\/sim\?(.+&)?tab=reports(&|$)/);
        await expect(dashboard.getByRole('menuitem', { name: /^Chat/ })).toHaveAttribute('href', /\/sim\?(.+&)?tab=chat(&|$)/);
        await expect(paracosm.getByRole('menuitem', { name: /^Features/ })).toHaveAttribute('href', site.path === '/' ? '#features' : '/#features');
        const how = paracosm.getByRole('menuitem', { name: /^How it works / });
        if (site.path === '/sim') {
          await expect(how).toHaveAttribute('aria-haspopup', 'dialog');
          await how.click();
          await expect(page.getByTestId('how-it-works-card')).toBeVisible();
        } else {
          await expect(how).toHaveAttribute('href', site.path === '/' ? '#how-it-works' : '/#how-it-works');
          await how.click();
          await expect(page).toHaveURL(url => url.pathname === '/' && url.hash === '#how-it-works');
          await expect(page.locator('#how-it-works')).toBeInViewport();
        }
        await expect(menu).toBeHidden();
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
  }
});

test('every link the header carries is reachable from the row or the menu at every width, and More holds one menu on every page', async ({ browser }) => {
  test.setTimeout(360_000);
  for (const site of PAGES) {
    const { page, errors, context } = await open(browser, 'dark', site, 1440);
    try {
      const bar = page.locator(site.bar);
      const more = bar.locator('.sh-more');
      const menu = bar.getByRole('menu', { name: 'Sections' });
      await page.evaluate(() => {
        const activated: string[] = [];
        Object.assign(window, { headerLinksActivated: activated });
        window.addEventListener('click', event => {
          const link = (event.target as Element).closest<HTMLAnchorElement>('.sh-bar a[href]');
          if (!link) return;
          // Let the header handle the click without leaving the page for the destination.
          activated.push(link.href);
          event.preventDefault();
        });
      });
      for (const width of WIDTHS) {
        await test.step(`${site.name} at ${width} px`, async () => {
          await page.setViewportSize({ width, height: 844 });
          await settle(page);
          await settle(page);
          const row = await rowOf(page, site);
          const labels = row.keys.filter(key => key.id !== 'more').map(key => key.label);
          await more.click();
          await expect(menu).toBeVisible();
          // Each key the row does not show stands in the menu, in the row's order, above the groups.
          const homeShown = row.controlsInOrder.includes('Paracosm, home');
          await expect(menu.locator('.sh-item-name')).toHaveText(expectedMenu(labels, homeShown, { shown: !!row.look, to: 'light' }));
          await expect(menu.getByRole('separator')).toHaveCount(labels.length < ROW_KEYS.length || !homeShown || !row.look ? 1 : 0);
          // The menu's groups follow the row's keys it holds, each under its name.
          await expect(menu.getByRole('group')).toHaveCount(GROUPS.length);
          // The menu is one column that never scrolls sideways; on a phone it is as wide as the page column.
          const shape = await menu.evaluate(el => ({ width: el.getBoundingClientRect().width, left: el.getBoundingClientRect().left, sideways: el.scrollWidth - el.clientWidth }));
          expect(shape.sideways, `${site.name}: the menu does not scroll sideways at ${width} px`).toBeLessThanOrEqual(0);
          if (width < 600) {
            expect(shape.width, `${site.name}: the menu is as wide as the column at ${width} px`).toBeCloseTo(width - 32, 0);
            expect(shape.left).toBeCloseTo(16, 0);
          }
          const options = { modifiers: ['Control'] as ['Control'] };
          const menuLinks = await menu.locator('a[href]').all();
          for (const [index, link] of menuLinks.entries()) {
            if (index > 0) await more.click();
            await link.click(options);
            await expect(menu).toBeHidden();
          }
          for (const link of await bar.locator('.sh-row a[href]:visible').all()) await link.click(options);
          const activated = await page.evaluate(() =>
            (window as unknown as { headerLinksActivated: string[] }).headerLinksActivated.splice(0),
          );
          const reachable = activated.map(href => {
            const url = new URL(href);
            return url.hash ? url.pathname + url.hash : normal(href, SITE);
          });
          const expected = [...IN_THE_HEADER, '/#features', ...(site.path === '/sim' ? [] : ['/#how-it-works'])];
          for (const link of expected) expect(reachable, `${site.name} at ${width} px: ${link} from the header`).toContain(link);
        });
      }
      // The GitHub mark stands in the row at every width and opens in a new tab.
      await expect(bar.locator('.sh-github')).toHaveAttribute('target', '_blank');
      await expect(bar.locator('.sh-github')).toBeVisible();
      if (site.path === '/docs') {
        const foot = await page.locator('.paracosm-docs-footer a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')!));
        for (const link of IN_THE_DOCS_FOOT) expect(foot.map(href => normal(href, SITE)), `the docs' foot holds ${link}`).toContain(link);
      }
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('About stays in the row when it fits and keyboard focus follows it to More when it folds', async ({ browser }) => {
  const site = PAGES[0];
  const { page, context } = await open(browser, 'dark', site, 1440);
  try {
    // Keep a classic scrollbar from taking width from the row in this case.
    await page.addStyleTag({ content: 'html { scrollbar-width: none; }' });
    const bar = page.locator(site.bar);
    const about = bar.locator('.sh-row [data-fold-key="about"]');
    const more = bar.locator('.sh-more');
    await page.setViewportSize({ width: 1000, height: 844 });
    await expect(about).toBeVisible();
    await expect.poll(async () => (await rowOf(page, site)).rowOverflow).toBeLessThanOrEqual(1);
    await bar.locator('.sh-row [data-fold-key="docs"]').focus();
    await page.keyboard.press('Tab');
    await expect(about).toBeFocused();
    // The row needs about 956 px for About; Docs stays beside it.
    await page.setViewportSize({ width: 930, height: 844 });
    await expect(about).toBeHidden();
    await expect(more).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: /^About / })).toHaveAttribute('href', '/about');
  } finally {
    await context.close();
  }
});

for (const look of LOOKS) {
  test(`Menu has a visible current-page indicator when it holds FAQ, ${look}`, async ({ browser }) => {
    const { page, context } = await open(browser, look, PAGES[4], 390);
    try {
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      await expect(menu).toHaveAttribute('aria-current', 'page');
      const { shadow, ground } = await menu.evaluate(el => ({
        shadow: getComputedStyle(el).boxShadow,
        ground: getComputedStyle(el.closest('.sh-bar')!).backgroundColor,
      }));
      expect(shadow).toContain('inset');
      const ink = shadow.match(/rgb\([^)]+\)/)?.[0];
      expect(ink).toBeDefined();
      expect(contrast(ink!, ground)).toBeGreaterThanOrEqual(4.5);
      await page.goto(SITE + '/');
      await ready(page, PAGES[0]);
      await expect(menu).not.toHaveAttribute('aria-current', 'page');
      await expect(menu).toHaveCSS('box-shadow', 'none');
    } finally {
      await context.close();
    }
  });
}

test('the look switch changes the look, and the choice holds on the next page', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, colorScheme: 'dark' });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const isLight = () => page.evaluate(() => document.documentElement.classList.contains('light'));
    await page.goto(SITE + '/');
    await ready(page, PAGES[0]);
    expect(await isLight()).toBe(false);
    const look = (site: Site) => page.locator(site.bar).locator('.sh-look');
    await expect(look(PAGES[0])).toHaveAccessibleName('Switch to the light look');
    await look(PAGES[0]).click();
    expect(await isLight()).toBe(true);
    await expect(look(PAGES[0])).toHaveAccessibleName('Switch to the dark look');
    for (const site of [PAGES[1], PAGES[2]]) {
      await page.goto(SITE + site.path);
      await ready(page, site);
      expect(await isLight(), `${site.name} opens in the light look`).toBe(true);
      await expect(look(site)).toHaveAccessibleName('Switch to the dark look');
    }
    expect(await page.evaluate(() => document.documentElement.dataset.theme), 'the docs take the look').toBe('light');
    await look(PAGES[2]).click();
    expect(await isLight()).toBe(false);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
    for (const site of [PAGES[0], PAGES[1]]) {
      await page.goto(SITE + site.path);
      await ready(page, site);
      expect(await isLight(), `${site.name} opens in the dark look`).toBe(false);
    }
    await look(PAGES[1]).click();
    expect(await isLight()).toBe(true);
    await page.goto(SITE + '/docs');
    await ready(page, PAGES[2]);
    expect(await isLight(), 'the dashboard\'s choice holds on the docs').toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

for (const system of LOOKS) {
  test(`with no look saved every page opens in the system's ${system} look from its first paint, and a saved look wins`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: system, reducedMotion: 'reduce' });
    // The look the page holds when its body is first parsed, before anything
    // paints: the early script in the head has run by then.
    await context.addInitScript(() => {
      const seen = new MutationObserver(() => {
        if (!document.body) return;
        (window as unknown as { lookAtBody?: string }).lookAtBody = document.documentElement.classList.contains('light') ? 'light' : 'dark';
        seen.disconnect();
      });
      seen.observe(document, { childList: true, subtree: true });
    });
    try {
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const lookOf = () => page.evaluate(() => ({
        now: document.documentElement.classList.contains('light') ? 'light' : 'dark',
        atBody: (window as unknown as { lookAtBody?: string }).lookAtBody,
        saved: localStorage.getItem('paracosm-theme'),
      }));
      for (const site of PAGES) {
        await page.goto(SITE + site.path);
        await ready(page, site);
        const seen = await lookOf();
        expect(seen.saved, `${site.name}: no look saved`).toBeNull();
        expect(seen.atBody, `${site.name} paints in the system's ${system} look`).toBe(system);
        expect(seen.now, `${site.name} opens in the system's ${system} look`).toBe(system);
      }
      const saved: Look = system === 'light' ? 'dark' : 'light';
      await page.evaluate(chosen => localStorage.setItem('paracosm-theme', chosen), saved);
      for (const site of PAGES) {
        await page.goto(SITE + site.path);
        await ready(page, site);
        const seen = await lookOf();
        expect(seen.atBody, `${site.name} paints in the saved ${saved} look`).toBe(saved);
        expect(seen.now, `${site.name} keeps the saved ${saved} look over the system's`).toBe(saved);
      }
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

for (const width of [320, 390] as const) {
  test(`the docs never scroll sideways at ${width} px, and the foot's links are full targets in readable type`, async ({ browser }) => {
    for (const look of LOOKS) {
      const { page, errors, context } = await open(browser, look, PAGES[2], width);
      try {
        const sides = await page.evaluate(() => ({ document: document.documentElement.scrollWidth, view: document.documentElement.clientWidth }));
        expect(sides.document, `the docs at ${width} px, ${look}: the document is as wide as the viewport`).toBe(sides.view);
        const foot = page.locator('.paracosm-docs-footer');
        await foot.scrollIntoViewIfNeeded();
        const links = foot.locator('a, button:not([hidden])');
        const count = await links.count();
        expect(count, 'the foot carries its links').toBeGreaterThanOrEqual(7);
        for (let index = 0; index < count; index++) {
          const link = links.nth(index);
          const name = `the foot's ${(await link.innerText()).trim() || (await link.getAttribute('aria-label'))} at ${width} px, ${look}`;
          await expect(link, `${name}: shown`).toBeVisible();
          // The row of links scrolls sideways inside the foot: each link is read where the row shows it.
          await link.scrollIntoViewIfNeeded();
          const box = (await link.boundingBox())!;
          expect(box.height, `${name}: 44 px tall at least`).toBeGreaterThanOrEqual(44);
          expect(box.x, `${name}: inside the left edge`).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width, `${name}: inside the right edge`).toBeLessThanOrEqual(width);
        }
        const small = await foot.evaluate((root) => {
          const found: string[] = [];
          for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
            const own = Array.from(el.childNodes).some(node => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '');
            if (!own || el.getClientRects().length === 0) continue;
            const size = parseFloat(getComputedStyle(el).fontSize);
            if (size < 15) found.push(`${(el.textContent ?? '').trim().slice(0, 24)}: ${size} px`);
          }
          return found;
        });
        expect(small, `the foot's words at ${width} px, ${look}: 15 px at least`).toEqual([]);
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    }
  });
}

for (const width of [1440, 390] as const) {
  test(`keyboard order through the header and focus back on MORE at ${width} px`, async ({ browser }) => {
    for (const site of PAGES.slice(0, 3)) {
      const { page, errors, context } = await open(browser, 'light', site, width);
      try {
        const bar = page.locator(site.bar);
        // Every key at 1,440 px; on a phone Run, Watch and Studio, and the menu icon named Menu.
        const keys = width >= 1440 ? [...ROW_KEYS, 'More'] : ['Run', 'Watch', 'Studio', 'Menu'];
        const order = ['Skip to the page', 'Paracosm, home', ...keys, 'Paracosm on GitHub', 'Switch to the dark look'];
        // Start the tab order at the top of the page.
        await page.evaluate(() => {
          const start = document.createElement('span');
          start.tabIndex = -1;
          document.body.prepend(start);
          start.focus();
        });
        for (const name of order) {
          await page.keyboard.press('Tab');
          await expect(page.locator(':focus'), `${site.name}: the tab order reaches ${name}`).toHaveAccessibleName(name);
        }

        const more = bar.locator('.sh-more');
        await more.focus();
        await page.keyboard.press('Enter');
        const menu = bar.getByRole('menu', { name: 'Sections' });
        await expect(menu).toBeVisible();
        await expect(menu.getByRole('menuitem').first()).toBeFocused();
        await page.keyboard.press('End');
        await expect(menu.getByRole('menuitem').last()).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await expect(more).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(menu).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
  });
}

test('a MORE link that opens a new tab leaves focus on MORE', async ({ browser }) => {
  for (const site of PAGES) {
    const { page, errors, context } = await open(browser, 'dark', site, 1440);
    try {
      await context.route(/^https:\/\/(github\.com|www\.npmjs\.com)\//, route => route.fulfill({ status: 200, contentType: 'text/html', body: '' }));
      const bar = page.locator(site.bar);
      const more = bar.locator('.sh-more');
      await more.focus();
      await page.keyboard.press('Enter');
      const menu = bar.getByRole('menu', { name: 'Sections' });
      // GitHub and npm are the menu's links to other sites, in its Code group.
      for (const name of [/^GitHub/, /^npm/]) {
        if (!await menu.isVisible()) await page.keyboard.press('Enter');
        await menu.getByRole('group', { name: 'Code', exact: true }).getByRole('menuitem', { name }).focus();
        const opened = context.waitForEvent('page');
        await page.keyboard.press('Enter');
        await (await opened).close();
        await expect(menu).toBeHidden();
        await expect(more, `${site.name}: focus returns to More`).toBeFocused();
      }
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('a press of GitHub in the row or in More\'s Code group sends one GitHub event from the header', async ({ browser }) => {
  for (const site of [PAGES[0], PAGES[1]]) {
    const { page, errors, context } = await open(browser, 'dark', site, 1440);
    try {
      await context.route('https://github.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '' }));
      await page.evaluate(() => {
        const seen: unknown[] = [];
        (window as unknown as { githubEvents: unknown[] }).githubEvents = seen;
        document.addEventListener('paracosm:github', event => seen.push((event as CustomEvent).detail));
      });
      const events = () => page.evaluate(() => (window as unknown as { githubEvents: unknown[] }).githubEvents);
      const bar = page.locator(site.bar);
      let opened = context.waitForEvent('page');
      await bar.locator('.sh-row').getByRole('link', { name: 'Paracosm on GitHub', exact: true }).click();
      await (await opened).close();
      expect(await events(), `${site.name}: the row's GitHub mark`).toEqual([{ from: 'header' }]);
      await bar.locator('.sh-more').click();
      opened = context.waitForEvent('page');
      await bar.getByRole('menu', { name: 'Sections' }).getByRole('group', { name: 'Code', exact: true })
        .getByRole('menuitem', { name: /^GitHub/ }).click();
      await (await opened).close();
      expect(await events(), `${site.name}: GitHub in More's Code group`).toEqual([{ from: 'header' }, { from: 'header' }]);
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('a modified click on the How it works link closes MORE and returns focus to it', async ({ browser }) => {
  // Review of #384: on the landing page and the docs a Cmd, Ctrl, Shift or Alt
  // click on the folded How it works link closed the menu and left focus on no
  // control, where every other link that opens another tab returns it to MORE.
  for (const site of [PAGES[0], PAGES[2]]) {
    const { page, errors, context } = await open(browser, 'dark', site, 320);
    try {
      const bar = page.locator(site.bar);
      const more = bar.locator('.sh-more');
      await more.click();
      const menu = bar.getByRole('menu', { name: 'Sections' });
      const how = menu.getByRole('menuitem', { name: 'How it works' });
      await expect(how, `${site.name}: How it works is folded into MORE at 320 px`).toBeVisible();
      // The header answers the click on its menu; this page listener then
      // stops the browser from opening a tab, so only the header's answer is read.
      await page.evaluate(() => window.addEventListener('click', event => event.preventDefault(), { once: true }));
      await how.evaluate(link => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true })));
      await expect(menu).toBeHidden();
      await expect(more, `${site.name}: focus returns to MORE`).toBeFocused();
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
  }
});

test('the mark breathes for under 5 seconds after a page other than the home page loads, and never moves under reduced motion', async ({ browser }) => {
  test.setTimeout(120_000);
  const running = (page: Page, site: Site) => page.locator(site.bar + ' .sh-mark').evaluate(mark =>
    mark.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length);
  for (const site of PAGES) {
    const moving = await open(browser, 'dark', site, 1440, { reducedMotion: 'no-preference' });
    try {
      // The home page's mark draws once instead (the next test); every page's mark breathes while pointed at.
      if (site.path !== '/') {
        expect(await running(moving.page, site), `${site.name}: the mark breathes after load`).toBeGreaterThan(0);
        await moving.page.waitForTimeout(5_500);
        expect(await running(moving.page, site), `${site.name}: the mark is at rest within 5 seconds`).toBe(0);
      }
      await moving.page.locator(site.bar + ' .sh-home').hover();
      await expect.poll(() => running(moving.page, site), { message: `${site.name}: the mark breathes while pointed at` }).toBeGreaterThan(0);
    } finally {
      await moving.context.close();
    }
    const still = await open(browser, 'light', site, 1440, { reducedMotion: 'reduce' });
    try {
      expect(await running(still.page, site), `${site.name}: no motion under reduced motion`).toBe(0);
      await still.page.locator(site.bar + ' .sh-home').hover();
      expect(await running(still.page, site), `${site.name}: still while pointed at`).toBe(0);
    } finally {
      await still.context.close();
    }
  }
});

type MarkEvent = { kind: string; name: string; mark: 'header' | 'nameplate' };

/**
 * Opens a page with every animation event of its marks recorded from the
 * first byte: the header's mark, and any other copy of the mark on the page
 * (the landing page once had a nameplate with one; it has none now).
 */
async function openWatchingMarks(browser: Browser, path: string, reducedMotion: 'reduce' | 'no-preference', pauseAtStart = false) {
  const context = await browser.newContext({ viewport: { width: pauseAtStart ? 390 : 1440, height: 844 }, colorScheme: 'dark', reducedMotion });
  await context.addInitScript(pause => {
    const seen: { kind: string; name: string; mark: string }[] = [];
    (window as unknown as { markEvents: typeof seen }).markEvents = seen;
    for (const kind of ['animationstart', 'animationend', 'animationiteration', 'animationcancel']) {
      document.addEventListener(kind, (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const header = target?.closest('.sh-bar .sh-mark');
        const mark = header ? 'header' : target?.closest('.lp-hero-mark') ? 'nameplate' : null;
        if (pause && header && kind === 'animationstart' && !seen.some(event => event.mark === 'header')) {
          for (const animation of header.getAnimations({ subtree: true })) animation.pause();
        }
        if (mark) seen.push({ kind, name: (event as AnimationEvent).animationName, mark });
      }, true);
    }
  }, pauseAtStart);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(SITE + path, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.sh-bar[data-measured]').first()).toHaveCount(1, { timeout: 20_000 });
  const events = () => page.evaluate(() => (window as unknown as { markEvents: MarkEvent[] }).markEvents.slice());
  return { context, page, errors, events };
}

test('a resize to 320 px during the mark\'s draw keeps the mark in the row, and a mark hidden during its draw rests when shown again', async ({ browser }) => {
  const { page, context, events } = await openWatchingMarks(browser, '/', 'no-preference', true);
  try {
    const starts = async () => (await events()).filter(event => event.mark === 'header' && event.kind === 'animationstart').length;
    await expect.poll(starts).toBeGreaterThan(0);
    const mark = page.locator('.sh-bar .sh-mark');
    expect(await mark.evaluate(el => el.getAnimations({ subtree: true }).some(animation => animation.playState === 'paused'))).toBe(true);
    await page.setViewportSize({ width: 320, height: 844 });
    await settle(page);
    await expect(mark, 'the row keeps the mark at 320 px').toBeVisible();
    // Something else on the page hides the mark while it draws.
    await page.locator('.sh-bar .sh-home').evaluate(el => { (el as HTMLElement).style.display = 'none'; });
    await expect(mark).toBeHidden();
    await expect(page.locator('.sh-bar')).toHaveAttribute('data-drawn', '', { timeout: 1_000 });
    const before = await starts();
    await page.locator('.sh-bar .sh-home').evaluate(el => { (el as HTMLElement).style.removeProperty('display'); });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(mark).toBeVisible();
    await settle(page);
    expect(await mark.evaluate(el => el.getAnimations({ subtree: true }))).toEqual([]);
    expect(await starts()).toBe(before);
  } finally {
    await context.close();
  }
});

test('on the home page the header mark draws once as the page loads, within 900 ms, then rests, and is the page\'s one mark; under reduced motion it shows at rest', async ({ browser }) => {
  test.setTimeout(120_000);
  const DRAW = { 'sh-spoke-draw': 6, 'sh-dot-settle': 6, 'sh-cross-in': 6 } as const;
  const count = (events: MarkEvent[], kind: string, mark: MarkEvent['mark'], name: string) =>
    events.filter(event => event.kind === kind && event.mark === mark && event.name === name).length;

  const moving = await openWatchingMarks(browser, '/', 'no-preference');
  try {
    const { page } = moving;
    await expect(page.locator('.lp-hero-mark'), 'the header carries the name: the first screen has no second mark').toHaveCount(0);
    // The draw's own timing, read from the stylesheet: each part runs once and the last one ends by 900 ms.
    const timing = await page.locator('.sh-bar .sh-mark').evaluate((mark) => {
      const ms = (value: string) => value.split(',').map(part => part.trim().endsWith('ms') ? parseFloat(part) : parseFloat(part) * 1000);
      return Array.from(mark.querySelectorAll('.sh-spoke, .sh-dot, .sh-cross')).map((part) => {
        const style = getComputedStyle(part);
        return { name: style.animationName, count: style.animationIterationCount, end: ms(style.animationDelay)[0] + ms(style.animationDuration)[0] };
      });
    });
    // The header marks itself drawn once the draw is over, so read the stylesheet's timing while it draws or from the events below.
    if (timing.every(part => part.name !== 'none')) {
      for (const part of timing) {
        expect(part.count, `${part.name}: runs once`).toBe('1');
        expect(part.end, `${part.name}: ends within 900 ms`).toBeLessThanOrEqual(900);
      }
    }
    await expect(page.locator('.sh-bar[data-drawn]'), 'the header marks the draw over').toHaveCount(1, { timeout: 5_000 });
    await expect.poll(async () => {
      const events = await moving.events();
      return Object.keys(DRAW).every(name => count(events, 'animationend', 'header', name) === DRAW[name as keyof typeof DRAW]);
    }, { message: 'every part of the header mark finishes its draw', timeout: 5_000 }).toBe(true);
    const events = await moving.events();
    for (const [name, parts] of Object.entries(DRAW)) {
      expect(count(events, 'animationstart', 'header', name), `the header mark: ${name} starts on each part`).toBe(parts);
      expect(count(events, 'animationend', 'header', name), `the header mark: ${name} ends on each part`).toBe(parts);
    }
    expect(events.filter(event => event.mark === 'nameplate'), 'no other mark on the page draws').toEqual([]);
    expect(events.filter(event => event.kind === 'animationiteration'), 'no part repeats').toEqual([]);
    expect(events.filter(event => event.kind === 'animationcancel'), 'no part is cut short').toEqual([]);
    // At rest: nothing in the mark moves, and hiding and showing the mark does not draw it again.
    const running = () => page.locator('.sh-bar .sh-mark').evaluate(mark =>
      mark.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length);
    expect(await running(), 'the mark rests after its draw').toBe(0);
    const before = (await moving.events()).length;
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await settle(page);
      await settle(page);
    }
    await page.waitForTimeout(500);
    expect((await moving.events()).slice(before).filter(event => event.kind === 'animationstart'), 'the mark does not draw again').toEqual([]);
    expect(await running(), 'the mark rests after the window changes').toBe(0);
    expect(moving.errors, 'no page error').toEqual([]);
  } finally {
    await moving.context.close();
  }

  const still = await openWatchingMarks(browser, '/', 'reduce');
  try {
    await still.page.waitForTimeout(1_500);
    expect(await still.events(), 'under reduced motion nothing in either mark moves').toEqual([]);
    const parts = await still.page.locator('.sh-bar .sh-mark').evaluate(mark =>
      Array.from(mark.querySelectorAll('.sh-spoke, .sh-dot')).map(part => getComputedStyle(part).opacity !== '0' && part.getBoundingClientRect().width > 0));
    expect(parts.every(Boolean), 'every spoke and dot shows at rest').toBe(true);
    expect(still.errors, 'no page error').toEqual([]);
  } finally {
    await still.context.close();
  }

  // Only the home page draws the mark; another page's mark breathes.
  const about = await openWatchingMarks(browser, '/about', 'no-preference');
  try {
    await about.page.waitForTimeout(1_500);
    const events = await about.events();
    for (const name of Object.keys(DRAW)) {
      expect(count(events, 'animationstart', 'header', name), `the About page's mark does not run ${name}`).toBe(0);
    }
  } finally {
    await about.context.close();
  }
});

test('the docs keep their search on their own first row', async ({ browser }) => {
  // The docs home sets its search under its heading (site-pages.spec.ts); every other page of the reference keeps this row.
  const article = PAGES.find(site => site.path === '/docs/index.html')!;
  const { page, context } = await open(browser, 'dark', article, 1440);
  try {
    await expect(page.locator('.pdh-hamburger')).toHaveCount(0);
    const first = page.locator('.pdh-first');
    await expect(first).toContainText(/API reference v\d+\.\d+\.\d+/);
    await expect(first.getByRole('button', { name: 'Search the docs' })).toBeVisible();
    const [bar, tools] = await Promise.all([page.locator(article.bar).boundingBox(), first.boundingBox()]);
    expect(tools!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
  } finally {
    await context.close();
  }
});

/**
 * Each role of the landing page's timelines and the one face, size and
 * weight it takes (FEATURES.md's Readability section): Inter for the words
 * a person reads, JetBrains Mono for the run's data and labels.
 */
const ROLES: Record<string, { selectors: string[]; face: 'Inter' | 'JetBrains Mono'; size: string; weight: string }> = {
  'the timeline\'s title': { selectors: ['.lp-replay-title'], face: 'Inter', size: '18px', weight: '600' },
  'a leader\'s name': { selectors: ['.lp-name'], face: 'Inter', size: '18px', weight: '600' },
  'an event or crisis': { selectors: ['.lp-event'], face: 'Inter', size: '18px', weight: '600' },
  'a decision': { selectors: ['.lp-decision'], face: 'Inter', size: '18px', weight: '400' },
  'a body line': { selectors: ['.lp-start-line', '.lp-verdict'], face: 'Inter', size: '18px', weight: '400' },
  'an outcome': { selectors: ['.lp-outcome'], face: 'Inter', size: '15px', weight: '600' },
  'a label': { selectors: ['.lp-tag', '.lp-ticks li'], face: 'JetBrains Mono', size: '15px', weight: '400' },
  'a figure': { selectors: ['.lp-replay-figures', '.lp-figures', '.lp-dept', '.lp-named-dept', '.lp-tool'], face: 'JetBrains Mono', size: '15px', weight: '400' },
  'a note': { selectors: ['.lp-replay-note'], face: 'Inter', size: '15px', weight: '400' },
  'a person\'s name': { selectors: ['.lp-named-name'], face: 'Inter', size: '15px', weight: '400' },
};

test('the landing page\'s timelines set each role in one face, size and weight at 390 and 1,440 px', async ({ browser }) => {
  test.setTimeout(120_000);
  const seen: Record<string, Set<string>> = {};
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(SITE + '/');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const replay = page.locator('#lp-replay');
      await expect(replay).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
      const last = Number(await page.locator('.lp-range').getAttribute('max'));
      expect(last).toBeGreaterThan(1);
      for (let frame = 0; frame <= last; frame++) {
        await page.locator('.lp-range').evaluate((range, value) => {
          (range as HTMLInputElement).value = String(value);
          range.dispatchEvent(new Event('input', { bubbles: true }));
          range.dispatchEvent(new Event('change', { bubbles: true }));
        }, frame);
        await settle(page);
        for (const [role, { selectors }] of Object.entries(ROLES)) {
          const values = await page.locator(selectors.join(', ')).evaluateAll(els => els
            .filter(el => !el.closest('[hidden]') && (el.textContent ?? '').trim())
            .map(el => {
              const style = getComputedStyle(el);
              return `${style.fontFamily.split(',')[0].replace(/["']/g, '').trim()} ${style.fontSize} ${style.fontWeight}`;
            }));
          for (const value of values) (seen[role] ??= new Set()).add(value);
        }
      }
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
  }
  for (const [role, { face, size, weight }] of Object.entries(ROLES)) {
    expect([...(seen[role] ?? [])], `${role}: one face, size and weight on the page`).toEqual([`${face} ${size} ${weight}`]);
  }
});

test('the browser\'s bar takes the look the visitor saved when a page opens', async ({ browser }) => {
  // Review of #384: the landing page set the browser's bar colour only when
  // the look switch was pressed, so a saved light look opened under a dark bar.
  for (const look of LOOKS) {
    for (const site of [PAGES[0], PAGES[1]]) {
      const { page, errors, context } = await open(browser, look, site, 390);
      try {
        await expect(page.locator('meta[name="theme-color"]'), `${site.name}, ${look}`).toHaveAttribute('content', look === 'light' ? '#f0e6d2' : '#0a0806');
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
  }
});

/**
 * The row at a phone's width, measured: whether the row or its keys scroll
 * sideways, which controls a clip, the row's padding or the window's edge cuts, which are
 * narrower or shorter than a 44 px target, and whether the look switch
 * stands in the row.
 */
async function narrowRowOf(page: Page, bar: string) {
  return page.locator(bar).evaluate((header) => {
    const row = header.querySelector('.sh-row') as HTMLElement;
    const keys = header.querySelector('.sh-keys') as HTMLElement;
    // The row's controls stand inside its padding, so its two edges match.
    const outer = row.getBoundingClientRect();
    const pad = getComputedStyle(row);
    const rowBox = { left: outer.left + parseFloat(pad.paddingLeft), right: outer.right - parseFloat(pad.paddingRight) };
    const keysBox = keys.getBoundingClientRect();
    const cut: string[] = [];
    const small: string[] = [];
    const shown: string[] = [];
    for (const control of Array.from(row.querySelectorAll<HTMLElement>('a, button'))) {
      if (control.getClientRects().length === 0) continue;
      const b = control.getBoundingClientRect();
      const name = (control.getAttribute('aria-label') || control.textContent || '').trim();
      shown.push(name);
      const view = keys.contains(control) ? keysBox : rowBox;
      if (b.left < view.left - 0.5 || b.right > view.right + 0.5 || b.right > window.innerWidth + 0.5) {
        cut.push(`${name}: ${Math.round(b.left)} to ${Math.round(b.right)} in ${Math.round(view.left)} to ${Math.round(view.right)}`);
      }
      if (b.width < 44 || b.height < 44) small.push(`${name}: ${Math.round(b.width)} by ${Math.round(b.height)}`);
    }
    return {
      rowScroll: row.scrollWidth - row.clientWidth,
      keysScroll: keys.scrollWidth - keys.clientWidth,
      scrolling: header.hasAttribute('data-scroll'),
      cut,
      small,
      shown,
      look: (header.querySelector('.sh-look') as HTMLElement).getClientRects().length > 0,
    };
  });
}

test('an open More menu takes the new tab addresses when the header updates', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(SITE + '/faq');
  const hrefs = await page.evaluate(async () => {
    const url = '/brand/site-header.js';
    const mod = await import(url);
    const host = document.createElement('div');
    host.innerHTML = mod.siteHeaderHtml({ page: 'sim', current: 'sim' });
    document.body.append(host);
    let run = 'A';
    const handle = mod.mountSiteHeader(host.querySelector('.sh-bar'), { tabHref: (tab: string) => `/sim?run=${run}&tab=${tab}` });
    const read = () => [...host.querySelectorAll('.sh-menu a[data-tab]')].map((a) => a.getAttribute('href') ?? '');
    handle.more.click();
    const before = read();
    run = 'B';
    handle.update({});
    const after = read();
    const stillOpen = handle.more.getAttribute('aria-expanded');
    handle.destroy();
    host.remove();
    return { before, after, stillOpen };
  });
  expect(hrefs.before).toContain('/sim?run=A&tab=reports');
  expect(hrefs.stillOpen).toBe('true');
  expect(hrefs.after).toContain('/sim?run=B&tab=reports');
  expect(hrefs.after.length).toBeGreaterThan(0);
  expect(hrefs.after.filter((href) => !href.includes('run=B'))).toEqual([]);
});

test('an open More menu fits above a consent bar that appears later', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const release = new Promise<void>(resolve => {
      window.addEventListener('test:release-consent-digest', () => resolve(), { once: true });
    });
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...args) => {
      await release;
      return digest(...args);
    };
  });

  await page.goto(SERVERS.consent + '/sim');
  await ready(page, PAGES[1]);
  const consent = page.getByRole('region', { name: 'Analytics choices' });
  const menu = page.getByRole('menu', { name: 'Sections', exact: true });
  await expect(consent).toBeHidden();
  await page.locator('#root .sh-more').click();
  await expect(menu).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('test:release-consent-digest')));
  await expect(consent).toBeVisible();
  await expect(menu).toBeVisible();

  // The header places the menu again when the bar says it is ready, on a later frame.
  await expect.poll(async () => {
    const [menuBox, consentBox] = await Promise.all([menu.boundingBox(), consent.boundingBox()]);
    return menuBox!.y + menuBox!.height - consentBox!.y;
  }, { message: 'the menu ends above the consent bar' }).toBeLessThanOrEqual(0);
});

for (const [index, width] of [320, 360].entries()) {
  test(`at ${width} px the row fits with a run open, every key whole and a 44 px target, the look switch in the row`, async ({ browser }) => {
    test.setTimeout(120_000);
    const visitor = { 'x-real-ip': `192.0.2.${160 + index * 3 + test.info().retry}` };
    const dashboard = await browser.newContext({ viewport: { width: 1440, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce', extraHTTPHeaders: visitor });
    try {
      const page = await dashboard.newPage();
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(SERVERS.demo + '/sim');
      await pressStart(page);
      const runActions = page.locator('#root .sh-bar #run-actions-key');
      await expect(runActions, 'a run is open: its actions key stands in the header').toBeVisible({ timeout: 20_000 });
      await page.setViewportSize({ width, height: 844 });
      await settle(page);
      await settle(page);
      const row = await narrowRowOf(page, '#root .sh-bar');
      const name = `the dashboard with a run open at ${width} px`;
      expect(row.scrolling, `${name}: the keys do not scroll`).toBe(false);
      expect(row.rowScroll, `${name}: the row does not scroll sideways`).toBeLessThanOrEqual(1);
      expect(row.keysScroll, `${name}: the keys do not scroll sideways`).toBeLessThanOrEqual(1);
      expect(row.cut, `${name}: every key shows whole`).toEqual([]);
      expect(row.small, `${name}: every key is a 44 px target`).toEqual([]);
      expect(row.look, `${name}: the look switch stays in the row`).toBe(true);
      if (width < 380) {
        await expect(runActions).toBeHidden();
        const consent = page.getByRole('region', { name: 'Analytics choices' });
        await expect(consent).toBeVisible();
        await page.locator('#root .sh-more').click({ timeout: 10_000 });
        const menu = page.getByRole('menu', { name: 'Sections', exact: true });
        const [menuBox, consentBox] = await Promise.all([menu.boundingBox(), consent.boundingBox()]);
        expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(consentBox!.y);
        await menu.getByRole('menuitem', { name: 'Run actions', exact: true }).click({ timeout: 10_000 });
        await expect(page.getByRole('menuitem', { name: 'Run details' })).toBeVisible();
        await page.keyboard.press('Escape');
      } else {
        await expect(runActions).toBeVisible();
      }
      await page.locator('#root .sh-look').click();
      await expect(page.locator('html')).toHaveClass(/\blight\b/);
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await dashboard.request.post(SERVERS.demo + '/clear').catch(() => undefined);
      await dashboard.close();
    }
    // The landing page and the docs follow the same rule at the same width.
    for (const site of [PAGES[0], PAGES[2]]) {
      const { page, errors, context } = await open(browser, 'dark', site, width);
      try {
        const row = await narrowRowOf(page, site.bar);
        const name = `${site.name} at ${width} px`;
        expect(row.scrolling, `${name}: the keys do not scroll`).toBe(false);
        expect(row.rowScroll, `${name}: the row does not scroll sideways`).toBeLessThanOrEqual(1);
        expect(row.keysScroll, `${name}: the keys do not scroll sideways`).toBeLessThanOrEqual(1);
        expect(row.cut, `${name}: every key shows whole`).toEqual([]);
        expect(row.small, `${name}: every key is a 44 px target`).toEqual([]);
        await page.locator(site.bar + ' .sh-look').click();
        await expect(page.locator('html')).toHaveClass(/\blight\b/);
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
  });
}

test('closing How it works returns focus to More after resizing', async ({ browser }) => {
  const { page, errors, context } = await open(browser, 'dark', PAGES[1], 1440);
  try {
    const more = page.locator('#root .sh-more');
    for (const width of [390, 1440]) {
      await more.click();
      await page.getByRole('menuitem', { name: /^How it works / }).click();
      const card = page.getByTestId('how-it-works-card');
      await expect(card).toBeVisible();
      await page.setViewportSize({ width, height: 844 });
      await card.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(card).toHaveCount(0);
      await expect(more).toBeFocused();
    }
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
