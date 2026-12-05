/** The shared header on the real site pages and dashboard, in both looks. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SERVERS } from '../support/frame.js';
import { pressStart } from '../support/start-run.js';
import { FOOT_LINE, FOOT_LINKS, FOOT_SOCIALS } from '../support/site-foot.js';

const SITE = SERVERS.dashboard;
const WIDTHS = [320, 360, 390, 430, 480, 768, 1440] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

/** The site's pages; `inMore` is true where More's menu holds the page open, which marks More as the page. */
const PAGES = [
  { name: 'the landing page', path: '/', bar: '.sh-bar', inMore: false },
  { name: 'the dashboard', path: '/sim', bar: '#root .sh-bar', inMore: false },
  { name: 'the API docs', path: '/docs', bar: '.sh-bar', inMore: true },
  { name: 'About', path: '/about', bar: '.sh-bar', inMore: true },
  { name: 'FAQ', path: '/faq', bar: '.sh-bar', inMore: true },
  { name: 'Contact', path: '/contact', bar: '.sh-bar', inMore: true },
  { name: 'an API docs article', path: '/docs/index.html', bar: '.sh-bar', inMore: true },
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
 * under MORE; AgentOS and Discord stand in the docs' foot.
 */
const IN_THE_HEADER = [
  '/', '/sim', '/sim?tab=sim', '/sim?tab=reports', '/sim?tab=studio', '/sim?tab=viz', '/sim?tab=chat',
  '/sim?tab=library', '/sim?tab=settings', '/about', '/faq', '/contact', '/docs',
  'https://agentos.sh', GITHUB, NPM,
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
};

async function rowOf(page: Page, site: Site): Promise<Row> {
  return page.locator(site.bar).evaluate((bar) => {
    const box = (el: Element | null) => {
      if (!el || el.getClientRects().length === 0) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const row = bar.querySelector('.sh-row') as HTMLElement;
    const keys = Array.from(bar.querySelectorAll('.sh-keys > .sh-key')).filter(key => key.getClientRects().length > 0).map(key => ({
      id: key.classList.contains('sh-more') ? 'more' : key.getAttribute('data-tab') ?? key.getAttribute('data-section') ?? '?',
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
    return {
      keys,
      mark: box(bar.querySelector('.sh-mark')),
      wordmark: box(bar.querySelector('.sh-wordmark')),
      look: box(bar.querySelector('.sh-look')),
      controlsInOrder: Array.from(row.querySelectorAll('a, button')).filter(el => box(el)).map(el =>
        el.getAttribute('aria-label') || el.textContent!.trim()),
      controls,
      bar: box(bar)!,
      rowOverflow: row.scrollWidth - row.clientWidth,
      rightmost: rightmost - window.innerWidth,
      current: Array.from(row.querySelectorAll('[aria-current]')).map(el => el.classList.contains('sh-more') ? 'more' : el.getAttribute('data-tab') ?? el.className),
    };
  });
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
            const bar = page.locator(site.bar);
            const row = await rowOf(page, site);
            expect(row.controlsInOrder).toEqual([
              ...(width > 320 ? ['Paracosm, home'] : []), 'Run', 'Watch', 'Reports', 'More',
              'Paracosm on GitHub', `Switch to the ${look === 'dark' ? 'light' : 'dark'} look`,
            ]);
            await bar.getByRole('button', { name: 'More', exact: true }).click();
            const items = bar.getByRole('menuitem');
            const agent = items.first();
            await expect(agent.locator('.sh-item-name')).toHaveText('AgentOS');
            await expect(agent).toHaveAttribute('href', 'https://agentos.sh');
            await expect(agent.locator('.sh-item-line')).not.toBeEmpty();
            const blog = items.nth(1);
            await expect(blog.locator('.sh-item-name')).toHaveText('Blog');
            await expect(blog).toHaveAttribute('href', 'https://agentos.sh/blog');
            await expect(blog).toHaveJSProperty('target', '');
            await expect(blog.locator('.sh-item-line')).not.toBeEmpty();
            if (width === 320) {
              await expect(bar.getByRole('menuitem', { name: 'Paracosm home' })).toHaveAttribute('href', '/');
            }
            await page.keyboard.press('Escape');

            // The one short foot: the same links on every page, then one line naming Paracosm, Frame.dev and AgentOS.
            const foot = page.getByRole('contentinfo');
            await expect(foot).toHaveCount(1);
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
            // The blog is in More, above; the foot holds no group headings and no email address.
            await expect(foot.getByRole('link', { name: 'Blog', exact: true })).toHaveCount(0);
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

function sameBox(what: string, a: Box | null, b: Box | null): void {
  expect(!!a, `${what}: shown on both pages`).toBe(!!b);
  if (!a || !b) return;
  expect(Math.abs(a.x - b.x), `${what}: left offset`).toBeLessThanOrEqual(2);
  expect(Math.abs(a.height - b.height), `${what}: height`).toBeLessThanOrEqual(1);
}

for (const look of LOOKS) {
  test(`one header row on every page at every width, ${look}`, async ({ browser }) => {
    test.setTimeout(240_000);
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
            expect(row.keys.map(key => key.label), name).toEqual(['Run', 'Watch', 'Reports', 'More']);
            expect(row.controlsInOrder, name).toEqual([
              ...(width >= 390 ? ['Paracosm, home'] : []), 'Run', 'Watch', 'Reports', 'More',
              'Paracosm on GitHub', `Switch to the ${look === 'dark' ? 'light' : 'dark'} look`,
            ]);
            expect(row.current, name).toEqual(site.path === '/sim' ? ['quickstart'] : site.inMore ? ['more'] : []);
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

/**
 * Every page type, and the dashboard on each of its tabs. `row` names the key
 * that stands in the row for the page; `menu` names the item of More's menu
 * that holds it, so More is marked as the page.
 */
type Stop = { name: string; path: string; tab?: string; row?: string; menu?: string };
const EVERY_PAGE: readonly Stop[] = [
  { name: 'Run', path: '/sim', tab: 'quickstart', row: 'quickstart' },
  { name: 'Watch', path: '/sim?tab=sim', tab: 'sim', row: 'sim' },
  { name: 'Reports', path: '/sim?tab=reports', tab: 'reports', row: 'reports' },
  { name: 'Settings', path: '/sim?tab=settings', tab: 'settings', menu: 'Settings' },
  { name: 'Studio', path: '/sim?tab=studio', tab: 'studio', menu: 'Studio' },
  { name: 'Visualization', path: '/sim?tab=viz', tab: 'viz', menu: 'Visualization' },
  { name: 'Chat', path: '/sim?tab=chat', tab: 'chat', menu: 'Chat' },
  { name: 'Library', path: '/sim?tab=library', tab: 'library', menu: 'Library' },
  { name: 'the landing page', path: '/' },
  { name: 'About', path: '/about', menu: 'About' },
  { name: 'FAQ', path: '/faq', menu: 'FAQ' },
  { name: 'Contact', path: '/contact', menu: 'Contact' },
  { name: 'the API docs', path: '/docs', menu: 'Docs' },
  { name: 'an API docs article', path: '/docs/index.html', menu: 'Docs' },
];

type Header = {
  controls: { name: string; left: number; width: number }[];
  labels: string[];
  current: string[];
};

/** Each control the row shows, in order, by its accessible name, with its left edge and width. */
async function headerOf(page: Page, bar: string): Promise<Header> {
  return page.locator(bar).evaluate((el) => {
    const shown = (node: Element) => node.getClientRects().length > 0;
    const row = el.querySelector('.sh-row')!;
    return {
      controls: Array.from(row.querySelectorAll('a, button')).filter(shown).map((control) => {
        const box = control.getBoundingClientRect();
        return { name: (control.getAttribute('aria-label') || control.textContent || '').trim(), left: box.left, width: box.width };
      }),
      labels: Array.from(row.querySelectorAll('.sh-keys > .sh-key')).filter(shown)
        .map(key => (key.querySelector('.sh-label')?.textContent ?? '').trim()),
      current: Array.from(row.querySelectorAll('[aria-current]'))
        .map(key => key.classList.contains('sh-more') ? 'more' : key.getAttribute('data-tab') ?? '?'),
    };
  });
}

for (const look of LOOKS) {
  test(`every page and every dashboard tab show the Run page's row at 390 and 1,440 px, with More reading More, ${look}`, async ({ browser }) => {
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
            expect(header.labels, `${name}: the row's keys`).toEqual(['Run', 'Watch', 'Reports', 'More']);
            expect(header.controls.map(control => control.name), `${name}: the row's controls in order`)
              .toEqual(reference.controls.map(control => control.name));
            for (const [index, control] of header.controls.entries()) {
              expect(Math.abs(control.left - reference.controls[index].left), `${name}: ${control.name} starts where it does on Run`).toBeLessThanOrEqual(1);
              expect(Math.abs(control.width - reference.controls[index].width), `${name}: ${control.name} is as wide as on Run`).toBeLessThanOrEqual(1);
            }
            expect(header.current, `${name}: the key marked as the page`).toEqual(stop.row ? [stop.row] : stop.menu ? ['more'] : []);
            const more = page.locator(bar + ' .sh-more');
            await expect(more, name).toHaveAccessibleName('More');
            await more.click();
            const menu = page.locator(bar).getByRole('menu', { name: 'Sections' });
            await expect(menu, name).toBeVisible();
            const marked = menu.locator('[role="menuitem"][aria-current="page"] .sh-item-name');
            if (stop.menu) await expect(marked, `${name}: More's menu marks the page`).toHaveText([stop.menu]);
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

test('every link the three headers carried stays reachable, and MORE holds one menu on every page', async ({ browser }) => {
  test.setTimeout(180_000);
  const expected = ['AgentOS', 'Blog', 'About', 'Features', 'FAQ', 'How it works', 'Studio', 'Visualization', 'Chat',
    'Library', 'Settings', 'Contact', 'Docs', 'npm'];
  for (const site of PAGES) {
    const { page, errors, context } = await open(browser, 'dark', site, 1440);
    try {
      const bar = page.locator(site.bar);
      const more = bar.locator('.sh-more');
      await more.click();
      const menu = bar.getByRole('menu', { name: 'Sections' });
      await expect(menu).toBeVisible();
      const reachable = new Set<string>();
      for (const href of await bar.locator('.sh-row a[href]').evaluateAll(links => links.filter(link => link.getClientRects().length > 0).map(link => link.getAttribute('href')!))) {
        reachable.add(normal(href, SITE));
      }
      for (const href of await menu.locator('a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')!))) {
        reachable.add(normal(href, SITE));
      }
      for (const link of IN_THE_HEADER) expect([...reachable], `${site.name}: ${link} from the header`).toContain(link);
      // GitHub stands in the row at every width and opens in a new tab; MORE
      // does not list it again.
      await expect(bar.locator('.sh-github')).toHaveAttribute('target', '_blank');
      await expect(menu.getByRole('menuitem', { name: /^GitHub/ })).toHaveCount(0);
      await expect(menu.getByRole('menuitem', { name: /^npm/ })).toHaveAttribute('rel', 'noopener noreferrer');
      if (site.path === '/docs') {
        const foot = await page.locator('.paracosm-docs-footer a[href]').evaluateAll(links => links.map(link => link.getAttribute('href')!));
        for (const link of IN_THE_DOCS_FOOT) expect(foot.map(href => normal(href, SITE)), `the docs' foot holds ${link}`).toContain(link);
      }
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();

      // On a phone the menu is as wide as the page column and scrolls vertically.
      await page.setViewportSize({ width: 390, height: 844 });
      await settle(page);
      await settle(page);
      await more.click();
      await expect(menu).toBeVisible();
      await expect(menu.locator('.sh-item-name')).toHaveText(expected);
      const shape = await menu.evaluate(el => ({ width: el.getBoundingClientRect().width, left: el.getBoundingClientRect().left, sideways: el.scrollWidth - el.clientWidth }));
      expect(shape.width, `${site.name}: the menu is as wide as the column`).toBeCloseTo(390 - 32, 0);
      expect(shape.left).toBeCloseTo(16, 0);
      expect(shape.sideways, `${site.name}: the menu does not scroll sideways`).toBeLessThanOrEqual(0);
      await expect(menu.getByRole('separator')).toHaveCount(1);
      await page.keyboard.press('Escape');
      for (const width of [320, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        await settle(page);
        await settle(page);
        await more.click();
        await expect(menu).toBeVisible();
        await expect(menu.locator('.sh-item-name')).toHaveText(width === 320 ? [...expected, 'Paracosm home'] : expected);
        expect(await menu.evaluate(el => el.scrollWidth - el.clientWidth), `${site.name}: no sideways scroll at ${width} px`).toBeLessThanOrEqual(0);
        await page.keyboard.press('Escape');
      }
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
  }
});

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
          const name = `the foot's ${(await link.textContent())?.trim()} at ${width} px, ${look}`;
          await expect(link, `${name}: shown`).toBeVisible();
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
        const order = ['Skip to the page', 'Paracosm, home', 'Run', 'Watch', 'Reports',
          'More', 'Paracosm on GitHub', 'Switch to the dark look'];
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
      // npm is the menu's link to another site; GitHub stands in the row, not in MORE.
      await menu.getByRole('menuitem', { name: /^npm/ }).focus();
      const opened = context.waitForEvent('page');
      await page.keyboard.press('Enter');
      await (await opened).close();
      await expect(menu).toBeHidden();
      await expect(more, `${site.name}: focus returns to MORE`).toBeFocused();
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

test('the mark breathes for under 5 seconds after a page loads, and never moves under reduced motion', async ({ browser }) => {
  test.setTimeout(120_000);
  const running = (page: Page, site: Site) => page.locator(site.bar + ' .sh-mark').evaluate(mark =>
    mark.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length);
  for (const site of PAGES) {
    const moving = await open(browser, 'dark', site, 1440, { reducedMotion: 'no-preference' });
    try {
      expect(await running(moving.page, site), `${site.name}: the mark breathes after load`).toBeGreaterThan(0);
      await moving.page.waitForTimeout(5_500);
      expect(await running(moving.page, site), `${site.name}: the mark is at rest within 5 seconds`).toBe(0);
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

test('the docs keep their search on their own first row', async ({ browser }) => {
  const { page, context } = await open(browser, 'dark', PAGES[2], 1440);
  try {
    await expect(page.locator('.pdh-hamburger')).toHaveCount(0);
    const first = page.locator('.pdh-first');
    await expect(first).toContainText(/API reference v\d+\.\d+\.\d+/);
    await expect(first.getByRole('button', { name: 'Search the docs' })).toBeVisible();
    const [bar, tools] = await Promise.all([page.locator(PAGES[2].bar).boundingBox(), first.boundingBox()]);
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
  'an outcome': { selectors: ['.lp-outcome'], face: 'JetBrains Mono', size: '15px', weight: '600' },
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

  const [menuBox, consentBox] = await Promise.all([menu.boundingBox(), consent.boundingBox()]);
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(consentBox!.y);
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
      await page.getByRole('menuitem', { name: 'How it works', exact: true }).click();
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
