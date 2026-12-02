/**
 * One header on every page. The landing page at /, the dashboard at /sim and
 * the API docs under /docs carry the same header row, from one source
 * (assets/site-header.js and assets/site-header.css): the same mark and
 * logotype, the same keys in the same order, the same look switch, at the
 * same sizes and places at every width, with what does not fit behind MORE.
 * The key of the page a visitor is on is marked, every link the three
 * headers carried before stays reachable, and the look a visitor picks holds
 * from page to page. Until a visitor picks one, every page follows the
 * system's look from its first paint. No page scrolls sideways: the docs'
 * foot lays its links out on a phone as the landing page's foot does. At 320
 * and 360 px the row fits with a run open, every key whole, the look switch
 * under MORE where it left the row; How it works's card returns focus to the
 * key that holds it.
 *
 * The landing page's timelines set each role (a leader, an event, a
 * decision, an outcome, a label, a figure) in one face, size and weight.
 *
 * It opens the API docs the TypeDoc step builds, so CI runs it after that
 * step.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { SERVERS } from '../support/frame.js';
import { pressStart } from '../support/start-run.js';

const SITE = SERVERS.dashboard;
const WIDTHS = [320, 360, 390, 430, 480, 768, 1440] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

const PAGES = [
  { name: 'the landing page', path: '/', bar: '.sh-bar' },
  { name: 'the dashboard', path: '/sim', bar: '#root .sh-bar' },
  { name: 'the API docs', path: '/docs', bar: '.sh-bar' },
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
  '/sim?tab=library', '/sim?tab=settings', '/docs', GITHUB, NPM,
];
const IN_THE_DOCS_FOOT = ['https://agentos.sh/en', 'https://wilds.ai/discord'];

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
  await expect(page.locator(site.bar + ' .sh-status:not([data-empty])')).toHaveCount(1, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(page);
}

type Box = { x: number; y: number; width: number; height: number };
type Row = {
  keys: { id: string; label: string; box: Box; current: string | null }[];
  mark: Box | null;
  wordmark: Box | null;
  look: Box | null;
  status: Box | null;
  how: Box | null;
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
      status: box(bar.querySelector('.sh-status')),
      how: box(bar.querySelector('.sh-how')),
      controls,
      bar: box(bar)!,
      rowOverflow: row.scrollWidth - row.clientWidth,
      rightmost: rightmost - window.innerWidth,
      current: Array.from(row.querySelectorAll('[aria-current]')).map(el => el.classList.contains('sh-more') ? 'more' : el.getAttribute('data-tab') ?? el.className),
    };
  });
}

function sameBox(what: string, a: Box | null, b: Box | null): void {
  expect(!!a, `${what}: shown on both pages`).toBe(!!b);
  if (!a || !b) return;
  expect(Math.abs(a.x - b.x), `${what}: left offset`).toBeLessThanOrEqual(2);
  expect(Math.abs(a.height - b.height), `${what}: height`).toBeLessThanOrEqual(1);
}

/** The keys each width shows, as the design round decided them (FEATURES.md, feature 1). */
const KEYS_AT: Record<number, string[]> = {
  320: ['quickstart', 'more'],
  390: ['quickstart', 'sim', 'more'],
  1440: ['quickstart', 'sim', 'reports', 'about', 'features', 'faq', 'more'],
};

for (const look of LOOKS) {
  test(`one header row on the three pages at every width, ${look}`, async ({ browser }) => {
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
            rows.push(await rowOf(page, site));
          }
          const [landing, dashboard, docs] = rows;
          for (const [index, row] of rows.entries()) {
            const name = `${PAGES[index].name} at ${width} px, ${look}`;
            // One row: every control's middle on one line, more than one control, nothing past the edge.
            const middles = row.controls.map(b => b.y + b.height / 2);
            expect(row.controls.length, `${name}: controls in the row`).toBeGreaterThan(2);
            expect(Math.max(...middles) - Math.min(...middles), `${name}: one row`).toBeLessThanOrEqual(1);
            expect(row.rowOverflow, `${name}: the row holds its controls`).toBeLessThanOrEqual(1);
            expect(row.rightmost, `${name}: nothing reaches past the window`).toBeLessThanOrEqual(0);
            expect(row.bar.height, `${name}: the bar is 56 px high`).toBeLessThanOrEqual(57);
            for (const b of row.controls) expect(b.height, `${name}: a 44 px target`).toBeGreaterThanOrEqual(44);
            if (KEYS_AT[width]) expect(row.keys.map(key => key.id), `${name}: the keys this width shows`).toEqual(KEYS_AT[width]);
            if (width === 1440) {
              expect(row.status, `${name}: the status stands in the row`).not.toBeNull();
              expect(row.how, `${name}: How it works stands in the row`).not.toBeNull();
              expect(row.wordmark, `${name}: the logotype stands beside the mark`).not.toBeNull();
            }
            if (width <= 390) {
              expect(row.status, `${name}: the status folds into MORE`).toBeNull();
              expect(row.how, `${name}: How it works folds into MORE`).toBeNull();
              expect(row.wordmark, `${name}: the mark stands alone`).toBeNull();
            }
          }
          // The same keys, labels and order on the three pages. MORE reads
          // DOCS on the docs, as it names a section of its own that is open.
          const keysOf = (row: Row) => row.keys.map(key => key.id === 'more' ? 'more' : `${key.id}:${key.label}`);
          expect(keysOf(dashboard), 'the dashboard\'s keys').toEqual(keysOf(landing));
          expect(keysOf(docs), 'the docs\' keys').toEqual(keysOf(landing));
          for (const other of [dashboard, docs]) {
            sameBox('the mark', landing.mark, other.mark);
            sameBox('the logotype', landing.wordmark, other.wordmark);
            sameBox('the look switch', landing.look, other.look);
            for (const [index, key] of landing.keys.entries()) sameBox(`the ${key.id} key`, key.box, other.keys[index]?.box ?? null);
          }
          // The open page's key: none on the landing page, the open tab on
          // the dashboard, MORE reading Docs on the docs.
          expect(landing.current, 'no key is open on the landing page').toEqual([]);
          expect(dashboard.current, 'Run is open on the dashboard').toEqual(['quickstart']);
          expect(docs.current, 'MORE names the docs on the docs').toEqual(['more']);
          expect(docs.keys.find(key => key.id === 'more')?.label).toBe('Docs');
          expect(landing.keys.find(key => key.id === 'more')?.label).toBe('More');
        });
      }
      for (const { errors } of opened) expect(errors, 'no page error').toEqual([]);
    } finally {
      for (const { context } of opened) await context.close();
    }
  });
}

test('every link the three headers carried stays reachable, and MORE holds one menu on every page', async ({ browser }) => {
  test.setTimeout(180_000);
  const menus: Record<string, string[]> = {};
  const narrow: Record<string, string[]> = {};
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

      // At 390 px the status, How it works, Reports and the landing page's
      // sections lead the menu, in one column as wide as the page's column,
      // which scrolls only up and down.
      await page.setViewportSize({ width: 390, height: 844 });
      await settle(page);
      await settle(page);
      await more.click();
      await expect(menu).toBeVisible();
      menus[site.path] = (await menu.locator('.sh-item-name').allTextContents()).map(text => text.trim());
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
        if (width === 320) narrow[site.path] = (await menu.locator('.sh-item-name').allTextContents()).map(text => text.trim());
        expect(await menu.evaluate(el => el.scrollWidth - el.clientWidth), `${site.name}: no sideways scroll at ${width} px`).toBeLessThanOrEqual(0);
        await page.keyboard.press('Escape');
      }
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
  }
  // At 390 px About, Features and FAQ have left the row, so the menu lists
  // them; GitHub stands in the row at every width, so the menu does not.
  const expected = [
    'Use your own key', 'How it works', 'Reports', 'Features', 'Studio', 'Visualization', 'Chat', 'Library', 'Settings', 'About',
    'FAQ', 'Contact', 'Docs', 'npm',
  ];
  for (const site of PAGES) expect(menus[site.path], `${site.name}: the menu at 390 px`).toEqual(expected);
  // At 320 px Watch folds too. The menu takes the folded keys in the order
  // the row folds them (FOLD_STEPS): Reports leaves the row before Watch.
  const atNarrowest = [...expected.slice(0, 3), 'Watch', ...expected.slice(3)];
  for (const site of PAGES) expect(narrow[site.path], `${site.name}: the menu at 320 px`).toEqual(atNarrowest);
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
    for (const site of PAGES) {
      const { page, errors, context } = await open(browser, 'light', site, width);
      try {
        const bar = page.locator(site.bar);
        const order = width === 1440
          ? ['Skip to the page', 'Paracosm, home', 'Run', 'Watch', 'Reports', 'About', 'Features', 'FAQ', site.path === '/docs' ? 'DOCS' : 'More', 'Use your own key', 'How it works', 'Paracosm on GitHub', 'Switch to the dark look']
          : ['Skip to the page', 'Paracosm, home', 'Run', 'Watch', site.path === '/docs' ? 'DOCS' : 'More', 'Paracosm on GitHub', 'Switch to the dark look'];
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

test('an open MORE menu takes the status when it arrives, and keeps focus on its item, at 320 px', async ({ browser }) => {
  // At 320 px the status stands only in MORE's menu. The dashboard learns it
  // from /admin-config and /rate-limit; held, the menu opens without it.
  const context = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    let release: () => void = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(/\/(admin-config|rate-limit)(\?|$)/, async route => {
      await held;
      await route.continue();
    });
    await page.goto(SITE + '/sim');
    const bar = page.locator('#root .sh-bar[data-measured]');
    await expect(bar).toHaveCount(1);
    await expect(bar.locator('.sh-status')).toHaveAttribute('data-empty', '');
    await bar.locator('.sh-more').focus();
    await page.keyboard.press('Enter');
    const menu = bar.getByRole('menu', { name: 'Sections' });
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-status]')).toHaveCount(0);
    await page.keyboard.press('ArrowDown');
    const focused = (await page.locator(':focus').textContent())!.trim();
    release();
    await expect(menu.locator('[data-status]')).toHaveCount(1);
    await expect(menu.getByRole('menuitem').first()).toHaveAccessibleName('Use your own key');
    await expect(menu).toBeVisible();
    await expect(page.locator(':focus')).toHaveText(focused);
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.close();
  }
});

test('a key saved in the dashboard shows as the visitor\'s own on the landing page and the docs', async ({ browser }) => {
  // Settings keeps a visitor's provider key in this tab's session storage
  // (paracosm:keyOverrides). The server cannot read it, so the landing page
  // and the docs read it as the dashboard does: a saved key comes first, and
  // a blank or masked value is no key.
  const own = 'sk-ant-visitor-own-key-0123';
  const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const statusOn = async (site: Site) => {
      await page.goto(SITE + site.path);
      await ready(page, site);
      return (await page.locator(site.bar + ' .sh-status .sh-long').textContent())?.trim();
    };
    expect(await statusOn(PAGES[0]), 'the landing page with no key saved').toBe('Use your own key');
    await page.evaluate(() => sessionStorage.setItem('paracosm:keyOverrides', JSON.stringify({ openai: '  ', anthropic: 'sk-...wxyz' })));
    for (const site of PAGES) expect(await statusOn(site), `${site.name} with a blank and a masked key`).toBe('Use your own key');
    await page.evaluate((key) => sessionStorage.setItem('paracosm:keyOverrides', JSON.stringify({ anthropic: key })), own);
    for (const site of PAGES) {
      expect(await statusOn(site), `${site.name} with a saved key`).toBe('Your API key');
      expect(await page.content(), `${site.name} keeps the key out of its markup`).not.toContain(own);
    }
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.close();
  }
});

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

test('a modified click on the folded How it works link closes MORE and returns focus to it', async ({ browser }) => {
  // Review of #384: on the landing page and the docs a Cmd, Ctrl, Shift or Alt
  // click on the folded How it works link closed the menu and left focus on no
  // control, where every other link that opens another tab returns it to MORE.
  for (const site of PAGES.filter(entry => entry.path !== '/sim')) {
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

test('the status leads to the demo\'s Settings at the key field, and the docs keep their search on their own first row', async ({ browser }) => {
  for (const site of PAGES) {
    const { page, context } = await open(browser, 'dark', site, 1440);
    try {
      await expect(page.locator(site.bar + ' .sh-status')).toHaveAttribute('href', '/sim?tab=settings#key-openai');
      if (site.path === '/docs') {
        await expect(page.locator('.pdh-hamburger')).toHaveCount(0);
        const first = page.locator('.pdh-first');
        await expect(first).toContainText(/API reference v\d+\.\d+\.\d+/);
        await expect(first.getByRole('button', { name: 'Search the docs' })).toBeVisible();
        const [barBox, firstBox] = await Promise.all([page.locator(site.bar).boundingBox(), first.boundingBox()]);
        expect(firstBox!.y, 'the first row stands under the header').toBeGreaterThanOrEqual(barBox!.y + barBox!.height - 1);
      }
      if (site.path === '/') {
        await page.locator(site.bar + ' .sh-status').click();
        await expect(page).toHaveURL(/\/sim\?tab=settings#key-openai$/);
        await expect(page.locator('#key-openai')).toBeVisible({ timeout: 20_000 });
      }
    } finally {
      await context.close();
    }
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

test('an open MORE menu closes when the window folds a control into it, and opens again holding it', async ({ browser }) => {
  // Review of #384: below 840 px the stylesheet folds How it works into MORE
  // by the window's width alone. A menu open across that width kept the rows
  // it was built with, so How it works stood neither in the row nor in it.
  for (const site of PAGES) {
    const { page, errors, context } = await open(browser, 'dark', site, 1440);
    try {
      const bar = page.locator(site.bar);
      const more = bar.locator('.sh-more');
      const menu = bar.getByRole('menu', { name: 'Sections' });
      const how = menu.getByRole('menuitem', { name: 'How it works', exact: true });
      await expect(bar.locator('.sh-row .sh-how')).toBeVisible();
      await more.focus();
      await page.keyboard.press('Enter');
      await expect(menu.getByRole('menuitem').first()).toBeFocused();
      await expect(how).toHaveCount(0);
      await page.setViewportSize({ width: 800, height: 844 });
      await expect(bar.locator('.sh-row .sh-how')).toBeHidden();
      await expect(menu, `${site.name}: the menu closes as the row folds How it works`).toBeHidden();
      await expect(more, `${site.name}: focus returns to MORE`).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(how, `${site.name}: the menu holds How it works`).toBeVisible();
      await page.keyboard.press('Escape');
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await context.close();
    }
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

test('the status takes a visitor already in Settings to the key field, from the form and from Event Log', async ({ browser }) => {
  // Review of #384: in the dashboard the status named the key field in the
  // address but moved nothing while Settings was open, and Event Log stayed.
  const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const status = page.locator('#root .sh-bar .sh-status');
    const field = page.locator('#key-openai');
    for (const path of ['/sim?tab=settings', '/sim?tab=settings&sub=log']) {
      await page.goto(SITE + path);
      await ready(page, PAGES[1]);
      if (path.endsWith('sub=log')) {
        await expect(page.getByRole('tab', { name: 'Event Log', exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
        await expect(field).toHaveCount(0);
      } else {
        await expect(field).toBeVisible({ timeout: 20_000 });
        await expect(field).not.toBeFocused();
      }
      await status.click();
      await expect(field, `${path}: the key field has focus`).toBeFocused();
    }
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.close();
  }
});

test('a page shown again from the back-forward cache reads the free runs left again', async ({ browser }) => {
  // Review of #384: the landing page kept the count the server wrote when it
  // first loaded, so a visitor who spent the day's free run and came Back
  // was still offered it. Playwright's Chromium keeps no back-forward cache,
  // so the page gets the pageshow event the browser sends on such a return.
  test.setTimeout(120_000);
  // An address of its own on each attempt, since an attempt spends its day's run.
  const visitor = { 'x-real-ip': `192.0.2.${143 + test.info().retry}` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, reducedMotion: 'reduce', extraHTTPHeaders: visitor });
  try {
    const landing = await context.newPage();
    const errors: string[] = [];
    landing.on('pageerror', error => errors.push(error.message));
    await landing.goto(SERVERS.demo + '/');
    const status = landing.locator('.sh-bar .sh-status .sh-long');
    await expect(status).toHaveText('Free demo: 1 run left today', { timeout: 20_000 });
    // The day's free run, spent in the dashboard in another tab.
    const dashboard = await context.newPage();
    await dashboard.goto(SERVERS.demo + '/sim');
    const start = dashboard.getByRole('button', { name: /^Start\b/i });
    await expect(start).toBeEnabled({ timeout: 20_000 });
    await start.click();
    await expect(dashboard).toHaveURL(/[?&]tab=sim/);
    await expect.poll(async () => (await (await context.request.get(SERVERS.demo + '/rate-limit', { headers: visitor })).json()).remaining, { timeout: 20_000 }).toBe(0);
    await expect(status, 'the landing page before it is shown again').toHaveText('Free demo: 1 run left today');
    await landing.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await expect(status, 'the landing page shown again').toHaveText('Free demo: no run left today');
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.request.post(SERVERS.demo + '/clear', { headers: visitor }).catch(() => undefined);
    await context.close();
  }
});

test('the status keeps its ask for the key field while Forget my keys waits for the server', async ({ browser }) => {
  // Review of #391: Forget my keys disables the key fields until the server
  // answers, so a status pressed meanwhile lost its focus for good.
  const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    let release: () => void = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/forget-keys', async route => {
      await held;
      await route.continue();
    });
    await page.goto(SITE + '/sim?tab=settings');
    await ready(page, PAGES[1]);
    const field = page.locator('#key-openai');
    await expect(field).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Forget my keys', exact: true }).click();
    await expect(field).toBeDisabled();
    await page.locator('#root .sh-bar .sh-status').click();
    await expect(field).not.toBeFocused();
    release();
    await expect(field).toBeEnabled();
    await expect(field, 'the key field has focus once the server answers').toBeFocused();
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.close();
  }
});

test('of two reads of the free runs left, the newer answer stands', async ({ browser }) => {
  // Review of #391: each return from the back-forward cache reads the free
  // runs left, and an older answer that arrived last put back a spent run.
  // The two answers come from the test, so no run is spent.
  const visitor = { 'x-real-ip': `192.0.2.${146 + test.info().retry}` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, reducedMotion: 'reduce', extraHTTPHeaders: visitor });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(SERVERS.demo + '/');
    const status = page.locator('.sh-bar .sh-status .sh-long');
    await expect(status).toHaveText('Free demo: 1 run left today', { timeout: 20_000 });
    let releaseOlder: () => void = () => {};
    const older = new Promise<void>(resolve => { releaseOlder = resolve; });
    let reads = 0;
    let olderAnswered = false;
    await page.route('**/rate-limit', async route => {
      reads += 1;
      if (reads === 1) {
        await older;
        await route.fulfill({ json: { remaining: 1, limit: 1 } });
        olderAnswered = true;
        return;
      }
      await route.fulfill({ json: { remaining: 0, limit: 1 } });
    });
    const showAgain = () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await showAgain();
    await expect.poll(() => reads).toBe(1);
    await showAgain();
    await expect(status).toHaveText('Free demo: no run left today');
    releaseOlder();
    await expect.poll(() => olderAnswered).toBe(true);
    // Let the page take the older answer before the count is read again.
    await page.waitForTimeout(500);
    await settle(page);
    await expect(status, 'the newer answer stands').toHaveText('Free demo: no run left today');
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.close();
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

/**
 * Presses the look switch where it stands: in the row, or as its item in
 * MORE's menu, which names the look it switches to. Returns where it stood.
 */
async function switchLookFrom(page: Page, bar: string): Promise<'row' | 'more'> {
  const header = page.locator(bar);
  const before = await page.evaluate(() => document.documentElement.classList.contains('light'));
  const name = before ? 'Switch to the dark look' : 'Switch to the light look';
  const inRow = header.locator('.sh-row .sh-look');
  let where: 'row' | 'more';
  if (await inRow.isVisible()) {
    where = 'row';
    await inRow.click();
  } else {
    where = 'more';
    const more = header.locator('.sh-more');
    await more.click();
    const menu = header.getByRole('menu', { name: 'Sections' });
    const item = menu.getByRole('menuitem', { name, exact: true });
    await expect(item, `${bar}: the look switch stands in MORE where it left the row`).toBeVisible();
    await item.click();
    await expect(menu).toBeHidden();
    await expect(more, `${bar}: focus returns to MORE`).toBeFocused();
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('light')), `${bar}: the look switches`).toBe(!before);
  return where;
}

for (const [index, width] of [320, 360].entries()) {
  test(`at ${width} px the row fits with a run open, every key whole and a 44 px target, the look switch in the row or under MORE`, async ({ browser }) => {
    // Review of #384: at 320 px with a run open on the dashboard the run's
    // actions key took the room the row had left. The controls ran over the
    // row's end padding to the window's edge, which the row's measure did
    // not see; with a little more text the keys scrolled sideways in a strip
    // 28 px wide between the arrows, narrower than any key. Where the row
    // does not fit, the look switch leaves it for MORE, before the keys scroll.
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
      expect(row.shown, `${name}: the run's actions stand in the row`).toContain('Open run actions menu');
      if (width === 320) expect(row.look, `${name}: the look switch leaves the row`).toBe(false);
      await switchLookFrom(page, '#root .sh-bar');
      expect(errors, 'no page error').toEqual([]);
    } finally {
      await dashboard.request.post(SERVERS.demo + '/clear').catch(() => undefined);
      await dashboard.close();
    }
    // The landing page and the docs follow the same rule at the same width.
    for (const site of PAGES.filter(entry => entry.path !== '/sim')) {
      const { page, errors, context } = await open(browser, 'dark', site, width);
      try {
        const row = await narrowRowOf(page, site.bar);
        const name = `${site.name} at ${width} px`;
        expect(row.scrolling, `${name}: the keys do not scroll`).toBe(false);
        expect(row.rowScroll, `${name}: the row does not scroll sideways`).toBeLessThanOrEqual(1);
        expect(row.keysScroll, `${name}: the keys do not scroll sideways`).toBeLessThanOrEqual(1);
        expect(row.cut, `${name}: every key shows whole`).toEqual([]);
        expect(row.small, `${name}: every key is a 44 px target`).toEqual([]);
        await switchLookFrom(page, site.bar);
        expect(errors, 'no page error').toEqual([]);
      } finally {
        await context.close();
      }
    }
  });
}

test('closing How it works returns focus to MORE when the row has folded its key, and to the key when the row shows it', async ({ browser }) => {
  // Review of #384: with the card open, a window narrowed past 840 px folds
  // How it works into MORE; Close then sent focus to the folded-away key,
  // which a person cannot see or reach.
  const { page, errors, context } = await open(browser, 'dark', PAGES[1], 1440);
  try {
    const bar = page.locator('#root .sh-bar');
    const how = bar.locator('.sh-row .sh-how');
    const more = bar.locator('.sh-more');
    const card = page.getByTestId('how-it-works-card');
    const close = card.getByRole('button', { name: 'Close', exact: true });

    await how.click();
    await expect(card).toBeVisible();
    await page.setViewportSize({ width: 700, height: 844 });
    await expect(how, 'the row folds How it works into MORE').toBeHidden();
    await settle(page);
    await close.click();
    await expect(card).toHaveCount(0);
    await expect(more, 'focus returns to MORE, which holds How it works').toBeFocused();

    // Opened from MORE on the narrow row, closed after the row shows the key again.
    await more.click();
    await bar.getByRole('menu', { name: 'Sections' }).getByRole('menuitem', { name: 'How it works', exact: true }).click();
    await expect(card).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 844 });
    await expect(how, 'the row shows How it works again').toBeVisible();
    await settle(page);
    await close.click();
    await expect(card).toHaveCount(0);
    await expect(how, 'focus returns to How it works').toBeFocused();
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.close();
  }
});

test('the look item in an open MORE names the look its press switches to after the system\'s look changes', async ({ browser }) => {
  // Review of #395: MORE's look item took its name when the menu was built.
  // With no look chosen the dashboard follows the system's look, so a change
  // of it while the menu stood open left the item naming the look the page
  // already showed, while its press switched to the other one.
  test.setTimeout(120_000);
  const visitor = { 'x-real-ip': `192.0.2.${180 + test.info().retry}` };
  const context = await browser.newContext({ viewport: { width: 1440, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce', extraHTTPHeaders: visitor });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(SERVERS.demo + '/sim');
    await pressStart(page);
    const bar = page.locator('#root .sh-bar');
    await expect(bar.locator('#run-actions-key'), 'a run is open: its actions key stands in the header').toBeVisible({ timeout: 20_000 });
    await page.setViewportSize({ width: 320, height: 844 });
    await settle(page);
    await settle(page);
    await expect(bar.locator('.sh-row .sh-look'), 'the row has folded the look switch into MORE').toBeHidden();
    const light = () => page.evaluate(() => document.documentElement.classList.contains('light'));
    expect(await light(), 'with no look chosen the page opens in the system\'s dark look').toBe(false);

    const more = bar.locator('.sh-more');
    await more.click();
    const menu = bar.getByRole('menu', { name: 'Sections' });
    const item = menu.locator('[data-look]');
    await expect(item).toHaveAccessibleName('Switch to the light look');
    await item.focus();

    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(light, 'the page follows the system to the light look').toBe(true);
    await settle(page);
    await expect(menu, 'the menu stays open').toBeVisible();
    await expect(item, 'the item names the look its press switches to').toHaveAccessibleName('Switch to the dark look');
    await expect(item, 'focus stays on the item').toBeFocused();

    await item.click();
    await expect(menu).toBeHidden();
    await expect(more, 'focus returns to MORE').toBeFocused();
    await expect.poll(light, 'the press switches to the look the item named').toBe(false);
    expect(errors, 'no page error').toEqual([]);
  } finally {
    await context.request.post(SERVERS.demo + '/clear').catch(() => undefined);
    await context.close();
  }
});
