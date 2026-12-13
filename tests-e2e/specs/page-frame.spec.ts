/**
 * One page frame on every page (issue #582).
 *
 * The header's row sets the frame: its home key starts at the left edge
 * and its last key ends at the right edge, 120 and 1,320 px at 1,440 px and
 * the 16 px gutter at 390 px (--page-max and --page-gutter in
 * assets/site-header.css). Every page's first screen draws its content
 * between those two edges and reaches both:
 *
 * 1. At 1,440 px, light and dark, on the home page, Run, Watch, Studio,
 *    Visualization, Library, Reports, Chat, Settings, Docs and Blog, the
 *    left-most and right-most things the first screen draws below the
 *    header are within 1 px of the header's edges, and nothing is drawn
 *    outside them.
 * 2. At 390 px, light and dark, the same on every page: one gutter.
 * 3. Watch keeps those edges while a saved run plays and at its verdict.
 * 4. The Library with one run, its example on a first visit, draws it as
 *    the designed table at 390 and 1,440 px: a rule above the row and
 *    below it, the sentence's lines evenly spaced, and the row opens the
 *    run when pressed.
 * 5. What Visualization opens from its framed rows stays in the frame:
 *    the search's results under the field and the full legend under its
 *    key at 1,440 px, and the turn's outcomes at the gutter on a phone.
 * 6. A panel a page shows in place of its first screen, or under a framed
 *    row, is measured inside itself, so the framed row cannot stand in for
 *    its edges: Reports and Watch with no run, Watch with a replay that
 *    is not found (one empty state, layout/EmptyTab.tsx), and Studio's
 *    Author panel under its tab row, at 1,440 px in both looks and 390 px.
 *
 * What a page draws is measured by tests-e2e/support/page-frame.ts. Each
 * page's picture at each width and look, and every measure, are saved in
 * test-pictures/page-frame/, which CI uploads.
 *
 * Servers: the dashboard (3456), one finished six-turn pair run stored as a
 * session (3468), Chat's first visit (3490) and the Library's first visit
 * with one example run (3493), all started by playwright.config.ts.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { frameOf, frameWords, type FrameEdges, type FrameScope } from '../support/page-frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The pages read stored runs on local servers of their own.');
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'chromium-desktop', 'The spec sets each width it checks itself.');
});

const DASHBOARD = 'http://127.0.0.1:3456';
const RUN = 'http://127.0.0.1:3468';
const CHAT = 'http://127.0.0.1:3490';
const EXAMPLES = 'http://127.0.0.1:3493';
const PICTURES = 'test-pictures/page-frame';
const LOOKS = ['light', 'dark'] as const;
type Look = typeof LOOKS[number];
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
type Size = typeof WIDE | typeof PHONE;
/** How far an edge may be from the header's, in pixels. */
const SLACK = 1;

/** Every measure the spec takes, written to test-pictures/page-frame/measures.json as it goes. */
const measures: Record<string, FrameEdges> = {};
function keep(label: string, edges: FrameEdges): void {
  measures[label] = edges;
  mkdirSync(PICTURES, { recursive: true });
  writeFileSync(`${PICTURES}/measures-${test.info().title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`, JSON.stringify(measures, null, 2));
}

/** The one finished run the run server stores. */
async function runId(browser: Browser): Promise<string> {
  const context = await browser.newContext();
  try {
    const res = await context.request.get(`${RUN}/sessions`);
    expect(res.ok()).toBe(true);
    const { sessions } = await res.json() as { sessions: Array<{ id: string }> };
    expect(sessions).toHaveLength(1);
    return sessions[0].id;
  } finally {
    await context.close();
  }
}

const replayOf = (id: string, tab: string) => `${RUN}/sim?replay=${encodeURIComponent(id)}&tab=${tab}`;
/**
 * Watch on the saved run at its verdict: a saved run's address that names no
 * turn opens on turn 1 and plays, so the frame at the verdict is measured
 * from an address that names it.
 */
const watchAtVerdict = (id: string) => `${replayOf(id, 'sim')}&watchTurn=end`;
/** The footer's run status once a saved run has played every turn in. */
const runComplete = (page: Page) => page.getByRole('status', { name: /^Simulation status: Complete\./ });

interface PageCase {
  name: string;
  address: (id: string) => string;
  /** Resolves once the page has drawn what it shows first. */
  ready: (page: Page) => Promise<void>;
}

const heading = (page: Page, panel: string) => expect(page.locator(panel).getByRole('heading').first()).toBeVisible({ timeout: 30_000 });

const PAGES: PageCase[] = [
  { name: 'home', address: () => `${DASHBOARD}/`, ready: page => expect(page.locator('#lp-title')).toBeVisible() },
  { name: 'run', address: () => `${DASHBOARD}/sim?tab=quickstart`, ready: page => expect(page.locator('#tabpanel-quickstart').getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 }) },
  { name: 'watch', address: id => watchAtVerdict(id), ready: page => expect(runComplete(page)).toBeVisible({ timeout: 30_000 }) },
  { name: 'studio', address: () => `${DASHBOARD}/sim?tab=studio`, ready: page => heading(page, '#tabpanel-studio') },
  {
    name: 'visualization', address: id => replayOf(id, 'viz'), ready: async page => {
      await expect(runComplete(page)).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('#tabpanel-viz canvas').first()).toBeVisible({ timeout: 30_000 });
    },
  },
  { name: 'library', address: () => `${EXAMPLES}/sim?tab=library`, ready: page => expect(page.locator('#tabpanel-library tbody tr[data-run-card]').first()).toBeVisible({ timeout: 30_000 }) },
  {
    name: 'reports', address: id => replayOf(id, 'reports'), ready: async page => {
      await expect(runComplete(page)).toBeVisible({ timeout: 30_000 });
      await heading(page, '#tabpanel-reports');
    },
  },
  { name: 'chat', address: () => `${CHAT}/sim?tab=chat`, ready: page => heading(page, '#tabpanel-chat') },
  { name: 'settings', address: () => `${DASHBOARD}/sim?tab=settings`, ready: page => heading(page, '#tabpanel-settings') },
  { name: 'docs', address: () => `${DASHBOARD}/docs/modules.html`, ready: page => expect(page.locator('.pdh-home-title')).toBeVisible() },
  { name: 'blog', address: () => `${DASHBOARD}/blog`, ready: page => expect(page.locator('#sp-title')).toBeVisible() },
];

/** A page at one width and look, the look stored as the header's switch stores it. */
async function openPage(browser: Browser, size: Size, look: Look, address: string): Promise<Page> {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: 'Europe/London', reducedMotion: 'reduce' });
  await context.addInitScript(theme => { window.localStorage.setItem('paracosm-theme', theme); }, look);
  const page = await context.newPage();
  await page.goto(address);
  return page;
}

/** Answers the consent bar where the server shows one, and lets fonts and layout settle. */
async function settle(page: Page, look: Look): Promise<void> {
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  if (look === 'light') await expect(page.locator('html')).toHaveClass(/(^|\s)light(\s|$)/);
  else await expect(page.locator('html')).not.toHaveClass(/(^|\s)light(\s|$)/);
  await expect(page.locator('.sh-bar .sh-home')).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/** The content's edges against the header's: within the slack, and nothing outside. */
function expectFramed(label: string, edges: FrameEdges): void {
  const words = frameWords(label, edges);
  expect.soft(Math.abs(edges.content.left - edges.header.left), words).toBeLessThanOrEqual(SLACK);
  expect.soft(Math.abs(edges.content.right - edges.header.right), words).toBeLessThanOrEqual(SLACK);
  expect.soft(edges.outside, words).toEqual([]);
}

for (const size of [WIDE, PHONE]) {
  test(`every page's content starts and ends at the header's edges at ${size.width} px, light and dark`, async ({ browser }) => {
    test.setTimeout(600_000);
    const id = await runId(browser);
    for (const look of LOOKS) {
      for (const pageCase of PAGES) {
        await test.step(`${pageCase.name}, ${look}`, async () => {
          const page = await openPage(browser, size, look, pageCase.address(id));
          const label = `${pageCase.name} at ${size.width} px, ${look}`;
          try {
            // A page that does not draw what it shows first is said, and the pages after it are still measured.
            await pageCase.ready(page).catch((error: unknown) => {
              expect.soft(String(error).split('\n')[0], `${label} drew what it shows first`).toBe('');
            });
            await settle(page, look);
            await page.screenshot({ path: `${PICTURES}/${pageCase.name}-${size.width}-${look}.png` });
            const edges = await frameOf(page);
            keep(label, edges);
            expectFramed(label, edges);
          } finally {
            await page.context().close();
          }
        });
      }
    }
  });
}

/** A panel measured inside its own element. */
interface PanelCase extends PageCase {
  /** The panel's element: what `frameOf` measures. */
  scope: string;
}

const emptyHeading = (page: Page, panel: string, name: string) =>
  expect(page.locator(panel).getByRole('heading', { name, exact: true })).toBeVisible({ timeout: 30_000 });

/** The dashboard server keeps no run, so Watch and Reports open on their empty state. */
const PANELS: PanelCase[] = [
  {
    name: 'reports-no-run', scope: '#tabpanel-reports', address: () => `${DASHBOARD}/sim?tab=reports`,
    ready: page => emptyHeading(page, '#tabpanel-reports', 'No report yet.'),
  },
  {
    name: 'watch-no-run', scope: '#tabpanel-sim', address: () => `${DASHBOARD}/sim?tab=sim`,
    ready: page => emptyHeading(page, '#tabpanel-sim', 'No run yet.'),
  },
  {
    name: 'watch-replay-not-found', scope: '#tabpanel-sim',
    address: () => `${DASHBOARD}/sim?tab=sim&replay=00000000-0000-0000-0000-000000000000`,
    ready: page => emptyHeading(page, '#tabpanel-sim', 'This saved run could not be found.'),
  },
  {
    name: 'studio-author', scope: '#studio-panel-author', address: () => `${DASHBOARD}/sim?tab=studio`,
    ready: page => emptyHeading(page, '#studio-panel-author', 'Make a scenario'),
  },
];

for (const size of [WIDE, PHONE]) {
  test(`the empty states and Studio's Author panel start and end at the header's edges at ${size.width} px, light and dark`, async ({ browser }) => {
    test.setTimeout(300_000);
    for (const look of LOOKS) {
      for (const panel of PANELS) {
        await test.step(`${panel.name}, ${look}`, async () => {
          const page = await openPage(browser, size, look, panel.address(''));
          const label = `${panel.name} at ${size.width} px, ${look}`;
          try {
            // A panel that does not draw is said, and the panels after it are still measured.
            const drawn = await panel.ready(page).then(() => true, (error: unknown) => {
              expect.soft(String(error).split('\n')[0], `${label} drew its panel`).toBe('');
              return false;
            });
            // With no element to measure inside, the failure above is this panel's measure.
            if (!drawn && await page.locator(panel.scope).count() === 0) return;
            await settle(page, look);
            await page.screenshot({ path: `${PICTURES}/${panel.name}-${size.width}-${look}.png` });
            const edges = await frameOf(page, { scope: panel.scope });
            keep(label, edges);
            expectFramed(label, edges);
          } finally {
            await page.context().close();
          }
        });
      }
    }
  });
}

/** Watch's panels: what the Watch tab draws, its play bar left out (a phone docks it at the foot). */
const WATCH_PANELS: FrameScope = { scope: '#tabpanel-sim', exclude: '[data-run-bar]' };

for (const size of [WIDE, PHONE]) {
  test(`Watch keeps the header's edges at the verdict and while the run plays, ${size.width} px, light and dark`, async ({ browser }) => {
    test.setTimeout(240_000);
    const id = await runId(browser);
    for (const look of LOOKS) {
      await test.step(look, async () => {
        const page = await openPage(browser, size, look, watchAtVerdict(id));
        try {
          await expect(runComplete(page)).toBeVisible({ timeout: 30_000 });
          await settle(page, look);
          // The address names the verdict, so the run opens there.
          const line = page.getByRole('slider', { name: 'Run line' });
          await expect(line).toHaveAttribute('aria-valuetext', /Verdict/);
          await page.screenshot({ path: `${PICTURES}/watch-verdict-${size.width}-${look}.png` });
          const atVerdict = await frameOf(page);
          const panelsAtVerdict = await frameOf(page, WATCH_PANELS);
          keep(`watch at the verdict, ${size.width} px, ${look}`, atVerdict);
          keep(`watch's panels at the verdict, ${size.width} px, ${look}`, panelsAtVerdict);

          await page.locator('[data-watch-play-keys]').getByRole('button', { name: /^(Play from turn 1|Watch it again)$/ }).click();
          await expect(line).toHaveAttribute('aria-valuetext', /^Turn \d+ of /, { timeout: 10_000 });
          // Hold the run on the turn it plays while it is measured: whichever turn
          // the replay's clock has reached when Pause lands, its own panels.
          await page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Pause', exact: true }).click();
          await expect(page.locator('[data-watch-play-keys]').getByRole('button', { name: /^Play/ })).toBeVisible();
          const held = /^Turn (\d+) of /.exec((await line.getAttribute('aria-valuetext')) ?? '')?.[1];
          expect(held, 'the run line names the turn the run is held on').toBeTruthy();
          await expect(page.locator(`#tabpanel-sim section[aria-label^="Turn ${held}"]`)).toBeVisible();
          await settle(page, look);
          expect(await line.getAttribute('aria-valuetext'), 'the run stays on that turn while it is measured').toMatch(new RegExp(`^Turn ${held} of `));
          await page.screenshot({ path: `${PICTURES}/watch-playing-${size.width}-${look}.png` });
          const playing = await frameOf(page);
          const panelsPlaying = await frameOf(page, WATCH_PANELS);
          keep(`watch while playing, ${size.width} px, ${look}`, playing);
          keep(`watch's panels while playing, ${size.width} px, ${look}`, panelsPlaying);

          expectFramed(`Watch at the verdict, ${size.width} px, ${look}`, atVerdict);
          expectFramed(`Watch while playing, ${size.width} px, ${look}`, playing);
          expectFramed(`Watch's panels at the verdict, ${size.width} px, ${look}`, panelsAtVerdict);
          expectFramed(`Watch's panels while playing, ${size.width} px, ${look}`, panelsPlaying);
          const moved = `Watch's panels move from ${JSON.stringify(panelsAtVerdict.content)} at the verdict to ${JSON.stringify(panelsPlaying.content)} while playing`;
          expect.soft(Math.abs(panelsPlaying.content.left - panelsAtVerdict.content.left), moved).toBeLessThanOrEqual(SLACK);
          expect.soft(Math.abs(panelsPlaying.content.right - panelsAtVerdict.content.right), moved).toBeLessThanOrEqual(SLACK);
        } finally {
          await page.context().close();
        }
      });
    }
  });
}

/** The search field Visualization shows above its grid. */
const vizSearch = (page: Page) => page.locator('#tabpanel-viz').getByRole('textbox', { name: /by name, department, role, or mood$/ }).first();

for (const size of [WIDE, PHONE]) {
  test(`Visualization's search results, full legend and turn outcomes stand in the frame at ${size.width} px`, async ({ browser }) => {
    test.setTimeout(180_000);
    const id = await runId(browser);
    const page = await openPage(browser, size, 'dark', replayOf(id, 'viz'));
    try {
      await expect(runComplete(page)).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('#tabpanel-viz canvas').first()).toBeVisible({ timeout: 30_000 });
      await settle(page, 'dark');
      const { header } = await frameOf(page);
      const inFrame = (label: string, box: { x: number; width: number }) => {
        expect.soft(box.x, `${label} starts in the frame, ${header.left} to ${header.right} px`).toBeGreaterThanOrEqual(header.left - SLACK);
        expect.soft(box.x + box.width, `${label} ends in the frame, ${header.left} to ${header.right} px`).toBeLessThanOrEqual(header.right + SLACK);
      };
      if (size === WIDE) {
        // The search's results open under its field, in the frame.
        const search = vizSearch(page);
        await search.fill('a');
        const results = page.locator('#tabpanel-viz').getByRole('listbox');
        await expect(results).toBeVisible();
        const field = (await search.boundingBox())!;
        const list = (await results.boundingBox())!;
        inFrame('the search results', list);
        expect.soft(list.x, 'the results start before the field ends').toBeLessThan(field.x + field.width);
        expect.soft(list.x + list.width, 'the results reach under the field').toBeGreaterThan(field.x + 1);
        await page.screenshot({ path: `${PICTURES}/visualization-search-${size.width}-dark.png` });
        await search.fill('');
        await expect(results).toHaveCount(0);

        // The full legend opens under its key, its right edge on the key's.
        const key = page.getByRole('button', { name: 'Show full legend', exact: true });
        await key.click();
        const legend = page.getByRole('dialog', { name: 'What you’re looking at' });
        await expect(legend).toBeVisible();
        const opener = (await key.boundingBox())!;
        const popover = (await legend.boundingBox())!;
        inFrame('the full legend', popover);
        expect.soft(Math.abs(popover.x + popover.width - (opener.x + opener.width)), 'the full legend ends under its key').toBeLessThanOrEqual(SLACK);
        await page.screenshot({ path: `${PICTURES}/visualization-legend-${size.width}-dark.png` });
      } else {
        // On a phone the turn's outcomes stand below the pair's grid, in a band
        // across the window, their lines at the gutter: the frame's inset once.
        const outcomes = page.getByRole('status', { name: 'Turn outcomes', exact: true });
        await expect(outcomes).toBeVisible();
        await outcomes.scrollIntoViewIfNeeded();
        await settle(page, 'dark');
        const lines = await frameOf(page, { scope: '#tabpanel-viz section[aria-label="Turn outcomes"]' });
        keep(`visualization's turn outcomes, ${size.width} px, dark`, lines);
        const words = frameWords(`Visualization's turn outcomes at ${size.width} px`, lines);
        expect.soft(Math.abs(lines.content.left - header.left), words).toBeLessThanOrEqual(SLACK);
        expect.soft(lines.outside, words).toEqual([]);
        await page.screenshot({ path: `${PICTURES}/visualization-outcomes-${size.width}-dark.png` });
      }
    } finally {
      await page.context().close();
    }
  });
}

/** The rules drawn at the top and the foot of a row: an edge of the row or of the table around it, across the row's width. */
async function rowRules(page: Page, rowSelector: string): Promise<{ above: boolean; below: boolean }> {
  return page.locator(rowSelector).first().evaluate((row) => {
    const box = row.getBoundingClientRect();
    const drawn = (style: CSSStyleDeclaration, side: 'Top' | 'Bottom') => parseFloat(style[`border${side}Width`]) > 0
      && style[`border${side}Style`] !== 'none' && !/rgba\(.*,\s*0\)$|transparent/.test(style[`border${side}Color`]);
    let above = false;
    let below = false;
    for (let el: Element | null = row; el && !el.matches('[role="region"], [data-testid="library-table-placeholder"]'); el = el.parentElement) {
      const edge = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (edge.width < box.width - 1) continue;
      if (drawn(style, 'Top') && Math.abs(edge.top - box.top) <= 1.5) above = true;
      if (drawn(style, 'Bottom') && Math.abs(edge.bottom - box.bottom) <= 1.5) below = true;
      if (el.tagName === 'TABLE') break;
    }
    // The six-column table draws its rules on the cells: the header's foot edge above the rows, each cell's foot edge below.
    const cell = row.querySelector('td');
    if (cell && getComputedStyle(row).display === 'table-row' && drawn(getComputedStyle(cell), 'Bottom')
      && Math.abs(cell.getBoundingClientRect().bottom - box.bottom) <= 1.5) below = true;
    const head = row.closest('table')?.querySelector('thead');
    if (head && getComputedStyle(head).position !== 'absolute') {
      const th = head.querySelector('th');
      if (th && drawn(getComputedStyle(th), 'Bottom') && Math.abs(th.getBoundingClientRect().bottom - box.top) <= 1.5) above = true;
    }
    return { above, below };
  });
}

/** Where each of the sentence's lines of words ends at its foot, top to bottom: its words' boxes, not a link's padding. */
async function lineFeet(page: Page, selector: string): Promise<number[]> {
  return page.locator(selector).first().evaluate((el) => {
    const feet: number[] = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width < 1) continue;
        const foot = Math.round(rect.bottom * 10) / 10;
        if (!feet.some(seen => Math.abs(seen - foot) < 4)) feet.push(foot);
      }
    }
    return feet.sort((a, b) => a - b);
  });
}

const EXAMPLE_ROW = '#tabpanel-library tbody tr[data-run-card]';
const SENTENCE = '#tabpanel-library [data-text="body"]';

for (const size of [PHONE, WIDE]) {
  test(`the Library's one example run is the designed table and opens on press at ${size.width} px, light and dark`, async ({ browser }) => {
    test.setTimeout(180_000);
    for (const look of LOOKS) {
      await test.step(look, async () => {
        const page = await openPage(browser, size, look, `${EXAMPLES}/sim?tab=library`);
        try {
          const panel = page.locator('#tabpanel-library');
          const table = panel.getByRole('region', { name: 'Example runs' });
          await expect(table).toBeVisible({ timeout: 30_000 });
          await settle(page, look);
          await expect(panel.locator('tbody tr[data-run-card]')).toHaveCount(1);
          await page.screenshot({ path: `${PICTURES}/library-one-run-${size.width}-${look}.png` });

          // The sentence's lines stand one line height apart: the Run tab link pushes none apart.
          const feet = await lineFeet(page, SENTENCE);
          expect(feet.length, 'the sentence wraps onto two lines or more').toBeGreaterThan(1);
          const gaps = feet.slice(1).map((foot, index) => Math.round((foot - feet[index]) * 10) / 10);
          expect.soft(Math.max(...gaps) - Math.min(...gaps), `the sentence's line gaps ${gaps.join(', ')} px`).toBeLessThanOrEqual(1);

          // The table's rule above its one row and below it.
          expect.soft(await rowRules(page, EXAMPLE_ROW), 'a rule above the example row and below it').toEqual({ above: true, below: true });

          // On a phone nothing is open until the row is pressed; from desktop width the example
          // stands open beside the list, and Close leaves the list alone in its six columns.
          const run = page.getByTestId('library-run-panel');
          if (size.width >= 1100) {
            await expect(run).toBeVisible();
            await run.getByRole('button', { name: 'Close', exact: true }).click();
            await expect(run).toHaveCount(0);
            await expect(table.getByRole('columnheader', { name: 'Scenario' })).toBeVisible();
            expect.soft(await rowRules(page, EXAMPLE_ROW), 'a rule above the six-column row and below it').toEqual({ above: true, below: true });
            await page.screenshot({ path: `${PICTURES}/library-one-run-closed-${size.width}-${look}.png` });
          } else {
            await expect(run).toHaveCount(0);
          }
          await page.locator(EXAMPLE_ROW).first().click();
          await expect(run).toBeVisible();
          expect(new URL(page.url()).searchParams.get('runId')).toMatch(/^example:/);
          await page.screenshot({ path: `${PICTURES}/library-one-run-open-${size.width}-${look}.png` });
        } finally {
          await page.context().close();
        }
      });
    }
  });
}
