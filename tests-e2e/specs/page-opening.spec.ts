/**
 * Every page opens whole. A visitor who moves between the dashboard's tabs, or
 * from another page of the site into one, sees the header stand still, never an
 * empty body, and nothing that moves once it is drawn:
 *
 * - the server writes the header and the opening tab's own frame into the page
 *   (src/server/dashboard-page.ts), so both stand before any script has run;
 * - the tabs' code is asked for ahead of the press (src/dashboard/src/tabCode.tsx),
 *   and a tab whose code is late shows the words it knows at once
 *   (src/dashboard/src/components/shared/Loading.tsx);
 * - the page's first drawing holds the answers the server wrote into it.
 *
 * The page is read once a frame, from the first frame of each document, by a
 * script that runs before the page's own. The server is the hosted demo's
 * (tests-e2e/support/consent-server.ts), whose pages carry the analytics
 * control under the dashboard and, on this spec's own port, the answers the
 * page reads first. Pictures of each tab before its script has run,
 * and once it has drawn, are saved under test-pictures/page-opening/, which CI
 * uploads.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ENTRY_SCRIPT, openTab } from '../support/frame.js';
import type { DashboardTab } from '../../src/dashboard/src/tab-routing.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The hosted demo\'s pages stand on a local server of their own.');

const SITE = 'http://127.0.0.1:3510';
const PICTURES = 'test-pictures/page-opening';
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }] as const;

interface TabCase {
  tab: Exclude<DashboardTab, 'about'>;
  path: string;
  /** The header's key that carries the page's mark: the tab's own, or More's where the row has no key for it. */
  marked: string | null;
  /** Words the tab shows in its first frame, before any script. */
  words: string;
}

const TABS: readonly TabCase[] = [
  { tab: 'quickstart', path: '/sim', marked: 'quickstart', words: 'Make or choose a scenario' },
  { tab: 'sim', path: '/sim?tab=sim', marked: 'sim', words: 'No run yet' },
  { tab: 'studio', path: '/sim?tab=studio', marked: 'studio', words: 'Make a scenario' },
  { tab: 'viz', path: '/sim?tab=viz', marked: 'viz', words: 'Run a simulation to see' },
  { tab: 'library', path: '/sim?tab=library', marked: 'library', words: 'Library' },
  { tab: 'reports', path: '/sim?tab=reports', marked: null, words: 'No report yet' },
  { tab: 'chat', path: '/sim?tab=chat', marked: null, words: 'Talk with the people of this run' },
  { tab: 'settings', path: '/sim?tab=settings', marked: null, words: 'API keys' },
];

/** What one frame of the page showed. */
interface Seen {
  at: number;
  /** The header's keys on screen. */
  keys: number;
  /** The words and the blocks in the page's body, the header and the foot left out. */
  words: number;
  blocks: number;
  /** The blocks that can be seen: one comes in after a moment. */
  grey: number;
}
interface Record { seen: Seen[]; shifts: Array<{ value: number; what: string[] }> }

/** Reads the page once a frame from the document's start, and every layout shift. */
function readFrames(): void {
  const page = window as unknown as { __record: Record };
  page.__record = { seen: [], shifts: [] };
  new PerformanceObserver(list => {
    for (const entry of list.getEntries() as Array<PerformanceEntry & { value: number; sources?: Array<{ node?: Node }> }>) {
      page.__record.shifts.push({
        value: entry.value,
        what: (entry.sources ?? []).slice(0, 3).map(({ node }) => (node instanceof Element ? node : node?.parentElement)?.outerHTML.slice(0, 140) ?? '?'),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
  const shown = (element: Element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
  const read = () => {
    const main = document.getElementById('main-content') ?? document.querySelector('main');
    if (main) {
      page.__record.seen.push({
        at: Math.round(performance.now()),
        keys: Array.from(document.querySelectorAll('header .sh-key')).filter(shown).length,
        // innerText holds the words a person can see. The page's outline for a reader without scripts is one pixel wide.
        words: Array.from(main.children).filter(child => child.id !== 'seo-shell' && !child.classList.contains('sr-only'))
          .map(child => (child as HTMLElement).innerText ?? '').join(' ').trim().length,
        ...(blocks => ({ blocks: blocks.length, grey: blocks.filter(block => Number(getComputedStyle(block).opacity) > 0.02).length }))(
          Array.from(main.querySelectorAll('[data-placeholder]')).filter(shown)),
      });
    }
    requestAnimationFrame(read);
  };
  requestAnimationFrame(read);
}

const recordOf = (page: Page) => page.evaluate(() => (window as unknown as { __record: Record }).__record);

/** No frame of the record showed an empty body or a header without its keys. */
function expectWhole(record: Record, what: string): void {
  expect(record.seen.length, `${what}: frames were read`).toBeGreaterThan(3);
  expect(record.seen.filter(frame => frame.keys < 2), `${what}: frames without the header's keys`).toEqual([]);
  expect(record.seen.filter(frame => frame.words === 0 && frame.blocks === 0), `${what}: frames with an empty body`).toEqual([]);
  // No block is seen before its 300 ms are over, whichever of the page and the tab drew the first: a page as fast as most shows no grey.
  let stoodSince: number | null = null;
  const early = record.seen.filter(frame => {
    if (frame.blocks === 0) stoodSince = null;
    else stoodSince ??= frame.at;
    return frame.grey > 0 && stoodSince !== null && frame.at - stoodSince < 250;
  });
  expect(early, `${what}: frames with grey blocks too soon`).toEqual([]);
}

/** What moved after it was drawn, a hair of text rendering left out. */
const moved = (record: Record) => record.shifts.filter(({ value }) => value > 0.0005);

/** A visitor who has answered the analytics bar, which would otherwise stand over the page's foot. */
async function visit(page: Page): Promise<void> {
  await page.goto(`${SITE}/about`);
  await page.getByRole('button', { name: 'Reject all', exact: true }).click();
}

/** Holds the page's own script until the returned function lets it run, which waits for its first drawing. */
async function holdEntry(page: Page): Promise<() => Promise<void>> {
  let run!: () => void;
  const mayRun = new Promise<void>(resolve => { run = resolve; });
  await page.route(ENTRY_SCRIPT, async route => { await mayRun; await route.continue(); });
  return async () => {
    run();
    await expect(page.locator('[data-boot-frame]')).toHaveCount(0);
  };
}

for (const size of SIZES) {
  test.describe(`at ${size.width} px`, () => {
    test.use({ viewport: size });

    test('a tab\'s page stands with its header and its own words before its script runs, and nothing moves as it draws', async ({ page }) => {
      test.setTimeout(150_000);
      mkdirSync(PICTURES, { recursive: true });
      await visit(page);
      await page.addInitScript(readFrames);
      for (const { tab, path, marked, words } of TABS) {
        await test.step(tab, async () => {
          let run!: () => void;
          const mayRun = new Promise<void>(resolve => { run = resolve; });
          await page.route(ENTRY_SCRIPT, async route => { await mayRun; await route.continue(); });
          await page.goto(SITE + path, { waitUntil: 'commit' });

          // Before the script: the header with its mark, the tab's own words, and no analytics control under the header.
          const bar = page.locator('#root .sh-bar');
          await expect(bar).toBeVisible();
          await expect(marked ? bar.locator(`.sh-key[data-tab="${marked}"]`) : bar.locator('.sh-more')).toHaveAttribute('aria-current', 'page');
          await expect(bar.locator('.sh-nav [aria-current="page"]')).toHaveCount(1);
          await expect(page.locator('[data-boot-frame]').getByText(words).first()).toBeVisible();
          await expect(page.getByRole('button', { name: 'Analytics choices' })).toBeHidden();
          const headerBefore = await bar.boundingBox();
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'no sideways scroll').toBeLessThanOrEqual(0);
          // The blocks have come in by now.
          await page.waitForTimeout(700);
          await page.screenshot({ path: `${PICTURES}/${tab}-${size.width}-1-before-script.png` });

          run();
          await expect(page.locator('[data-boot-frame]')).toHaveCount(0);
          await expect(page.locator(`#tabpanel-${tab}`)).toBeVisible();
          await page.waitForLoadState('networkidle').catch(() => { /* The live feed stays open. */ });
          await page.waitForTimeout(400);
          await page.screenshot({ path: `${PICTURES}/${tab}-${size.width}-2-drawn.png` });
          expect(await bar.boundingBox(), 'the header stands where it stood').toEqual(headerBefore);
          const record = await recordOf(page);
          expectWhole(record, tab);
          expect.soft(moved(record), `${tab}: what moved`).toEqual([]);
          await page.unroute(ENTRY_SCRIPT);
        });
      }
    });

    test('a press on a tab shows that tab in the next frames, whichever tab stood before', async ({ page }) => {
      await visit(page);
      await page.addInitScript(readFrames);
      await page.goto(`${SITE}/sim`);
      await expect(page.locator('#tabpanel-quickstart')).toBeVisible();
      // The other tabs' code is in once the page has been idle.
      await page.waitForLoadState('networkidle').catch(() => { /* The live feed stays open. */ });
      for (const { tab } of [...TABS.slice(1), TABS[0], TABS[2]]) {
        await test.step(tab, async () => {
          await page.evaluate(() => { const { __record } = window as unknown as { __record: Record }; __record.seen = []; __record.shifts = []; });
          await openTab(page, tab);
          await expect(page.locator(`#tabpanel-${tab}`)).toBeVisible();
          await page.waitForTimeout(700);
          expectWhole(await recordOf(page), tab);
        });
      }
    });

    test('a tab whose code is late shows its own words at once, and the tab lands in their place', async ({ page }) => {
      await visit(page);
      await page.addInitScript(readFrames);
      let arrive!: () => void;
      const mayArrive = new Promise<void>(resolve => { arrive = resolve; });
      await page.route(/\/assets\/StudioTab-[^/]*\.js$/, async route => { await mayArrive; await route.continue(); });
      await page.goto(`${SITE}/sim`);
      await openTab(page, 'studio');
      const waiting = page.getByTestId('tab-loading');
      await expect(waiting.getByText('Make a scenario')).toBeVisible();
      await expect(waiting.getByText('100 people · 5 departments · 6 turns')).toBeVisible();
      const list = await waiting.locator('[data-placeholder-box="start-list"]').boundingBox();
      arrive();
      const drawn = page.getByRole('listbox', { name: 'Start from' });
      await expect(drawn).toBeVisible();
      expect(await drawn.boundingBox(), 'the list lands in the box that stood for it').toEqual(list);
      const record = await recordOf(page);
      expectWhole(record, 'studio');
      expect(moved(record)).toEqual([]);
    });

    test('from another page of the site the header stays and no empty page shows', async ({ page }) => {
      await visit(page);
      await page.addInitScript(readFrames);
      await page.goto(`${SITE}/about`);
      await page.locator('header .sh-key[data-tab="studio"]').click();
      await page.waitForURL(/tab=studio/);
      await expect(page.getByRole('listbox', { name: 'Start from' })).toBeVisible();
      await page.waitForTimeout(400);
      const record = await recordOf(page);
      expectWhole(record, 'About to Studio');
      expect(moved(record)).toEqual([]);
    });

    for (const [opened, named] of [['empty', ''], ['on a person', '&twin=product-first-week'], ['on a patient', '&twin=t2d-glp1-protocol']] as const) test(`the digital twin's form, ${opened}, stands before the page's script runs, and its card lands on it`, async ({ page }) => {
      await visit(page);
      await page.addInitScript(readFrames);
      const run = await holdEntry(page);
      await page.goto(`${SITE}/sim?tab=quickstart&make=twin${named}`, { waitUntil: 'commit' });
      /** Where each group of the form starts and how high it is, by its name. */
      const groups = (within: string) => page.locator(within).evaluate(root => {
        const found: { [name: string]: [top: number, height: number] } = {};
        for (const group of Array.from(root.querySelectorAll('fieldset'))) {
          const { top, height } = group.getBoundingClientRect();
          found[group.querySelector('legend')?.textContent ?? ''] = [Math.round(top), Math.round(height)];
        }
        return found;
      });
      const frame = page.locator('[data-boot-frame]');
      await expect(frame.getByText('Subject', { exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const before = await groups('[data-boot-frame]');
      const barBefore = await frame.locator('[data-placeholder-box="run-start"]').boundingBox();
      expect(Object.keys(before)).toEqual(['Subject', 'Intervention', 'Run']);
      await page.screenshot({ path: `${PICTURES}/twin-${opened.replaceAll(' ', '-')}-${size.width}-1-before-script.png` });
      await run();
      await expect(page.locator('#run-panel-twin').getByRole('group', { name: 'Subject', exact: true }).getByRole('textbox', { name: 'ID', exact: true })).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${PICTURES}/twin-${opened.replaceAll(' ', '-')}-${size.width}-2-drawn.png` });
      const after = await groups('#run-panel-twin');
      for (const [name, box] of Object.entries(before)) {
        for (const side of [0, 1] as const) expect.soft(Math.abs(after[name]![side] - box[side]), `${name}: ${JSON.stringify(box)} became ${JSON.stringify(after[name])}`).toBeLessThanOrEqual(8);
      }
      const barAfter = await page.locator('#run-panel-twin').getByTestId('start-bar').boundingBox();
      expect.soft(Math.abs(barAfter!.y - barBefore!.y), `Start's bar: ${JSON.stringify(barBefore)} became ${JSON.stringify(barAfter)}`).toBeLessThanOrEqual(8);
      expectWhole(await recordOf(page), 'the digital twin');
    });

    test('a launch\'s words stand where they stood once the page has drawn', async ({ page }) => {
      await visit(page);
      await page.evaluate(() => { localStorage.setItem('paracosm:launchPending', '1'); });
      const run = await holdEntry(page);
      await page.goto(`${SITE}/sim?tab=sim`, { waitUntil: 'commit' });
      const words = page.locator('#main-content').getByText('Launching Simulation...');
      await expect(words).toBeVisible();
      const before = await words.boundingBox();
      await run();
      await expect(words).toBeVisible();
      const after = await words.boundingBox();
      expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0)), `from ${before?.y} to ${after?.y} px`).toBeLessThanOrEqual(1);
    });
  });
}

test('Studio\'s list is whole from its first frame, and a press keeps each row\'s height', async ({ page }) => {
  let answer!: () => void;
  const mayAnswer = new Promise<void>(resolve => { answer = resolve; });
  await page.route(url => url.pathname === '/scenario/source', async route => { await mayAnswer; await route.continue(); });
  await page.goto(`${SITE}/sim?tab=studio`);
  const list = page.getByRole('listbox', { name: 'Start from' });
  const mars = list.locator('[data-start="mars-genesis"]');
  await expect(mars).toContainText('Two leaders decide how a Mars colony uses its people and supplies.');
  await expect(mars).toContainText('100 people · 5 departments · 6 turns');
  const heights = () => list.locator('[data-start]').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().height));
  const before = await heights();
  await mars.click();
  await expect(mars).toContainText('Opening Mars Genesis…');
  expect(await heights()).toEqual(before);
  answer();
  await expect(page.getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
});

test('a launch opens its page on the wait it began with, and not on a run that has no turn yet', async ({ page }) => {
  await visit(page);
  // What Start leaves for the page it opens (QuickstartView.tsx), and what a run key's press adds (onePress.ts).
  await page.evaluate(() => { localStorage.setItem('paracosm:launchPending', '1'); });
  await page.route(ENTRY_SCRIPT, () => new Promise<void>(() => undefined));
  const frame = page.locator('[data-boot-frame]');
  await page.goto(`${SITE}/sim?tab=sim`, { waitUntil: 'commit' });
  await expect(frame.getByText('Launching Simulation...')).toBeVisible();
  for (const other of ['No run yet.', 'Turn 1 shows here as soon as it arrives.']) await expect(frame.getByText(other)).toBeHidden();
  await page.evaluate(() => { sessionStorage.setItem('paracosm:one-press-wait', JSON.stringify({ since: Date.now(), carry: Date.now() })); });
  await page.reload({ waitUntil: 'commit' });
  await expect(frame.getByText('Turn 1 shows here as soon as it arrives.')).toBeVisible();
  for (const other of ['No run yet.', 'Launching Simulation...']) await expect(frame.getByText(other)).toBeHidden();
});

test('a tab that holds a run the server does not find waits for it from its first frame, and is then told there is none', async ({ page }) => {
  await visit(page);
  await page.addInitScript(readFrames);
  const frame = page.locator('[data-boot-frame]');
  for (const [tab, none] of [['sim', 'No run yet.'], ['reports', 'No report yet.'], ['viz', 'Run a simulation to see']] as const) {
    await test.step(tab, async () => {
      // What a launch leaves in its tab (src/dashboard/src/tab-run.ts); the server has let the run go since.
      await page.evaluate(() => { sessionStorage.setItem('paracosm:tabRun', JSON.stringify({ runKey: 'run-1', runToken: 'a'.repeat(43) })); });
      const run = await holdEntry(page);
      await page.goto(`${SITE}/sim?tab=${tab}`, { waitUntil: 'commit' });
      await expect(frame.locator('[data-near="run"] [data-placeholder]:visible').first()).toBeVisible();
      await expect(frame.getByText(none)).toBeHidden();
      await run();
      await expect(page.locator(`#tabpanel-${tab}`).getByText(none)).toBeVisible();
      expectWhole(await recordOf(page), tab);
      await page.unroute(ENTRY_SCRIPT);
    });
  }
});

test('a digital twin the tab showed has its page\'s wait on a reload, which alone opens it again', async ({ page }) => {
  await visit(page);
  await page.evaluate(() => { sessionStorage.setItem('paracosm:keptTwin', 'twin-1'); });
  await page.route(ENTRY_SCRIPT, () => new Promise<void>(() => undefined));
  const frame = page.locator('[data-boot-frame]');
  await page.goto(`${SITE}/sim?tab=sim`, { waitUntil: 'commit' });
  await expect(frame.getByText('No run yet.')).toBeVisible();
  await page.reload({ waitUntil: 'commit' });
  // The line is drawn for a wide window and for a phone, of which one shows.
  await expect(frame.locator('[data-near="twin"] [data-saved-line]').first()).toBeVisible();
  await expect(frame.getByText('No run yet.')).toBeHidden();
});

test('Chat opened on a person stands on a phone with the keys of their conversation before its script runs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  await page.addInitScript(readFrames);
  const run = await holdEntry(page);
  await page.goto(`${SITE}/sim?tab=chat&run=example&colony=1&agent=col-erik-lindqvist`, { waitUntil: 'commit' });
  const frame = page.locator('[data-boot-frame]');
  await expect(frame.getByText('More', { exact: true })).toBeVisible();
  const key = frame.getByText('People', { exact: true });
  await expect(key).toBeVisible();
  const before = await key.boundingBox();
  await run();
  const chat = page.locator('#tabpanel-chat');
  await expect(chat.getByRole('textbox', { name: 'Message to Erik', exact: true })).toBeVisible();
  const after = await chat.getByRole('button', { name: 'People', exact: true }).boundingBox();
  for (const side of ['x', 'y'] as const) expect(Math.abs((after?.[side] ?? 0) - (before?.[side] ?? 0)), side).toBeLessThanOrEqual(1);
  expectWhole(await recordOf(page), 'Chat with a person');
});

test('a start chosen while the address\'s scenario is still being read stands, and a line says what is on its way until then', async ({ page }) => {
  await visit(page);
  const held = () => {
    let go!: () => void;
    const wait = new Promise<void>(resolve => { go = resolve; });
    return { wait, go };
  };
  const named = held();
  const chosen = held();
  await page.route(url => url.pathname === '/scenario/source', async route => {
    // The start list asks for the scenarios the package ships, the address for the one the server holds under its id.
    await (new URL(route.request().url()).searchParams.get('shipped') === '1' ? chosen : named).wait;
    await route.continue();
  });
  await page.goto(`${SITE}/sim?tab=studio&scenario=mars-genesis`);
  const line = page.getByTestId('kind-line');
  const list = page.getByRole('listbox', { name: 'Start from' });
  await expect(list).toBeVisible();
  await expect(line).toContainText('Opening mars-genesis…');
  const outpost = list.locator('[data-start="lunar-outpost"]');
  await outpost.click();
  await expect(line).toHaveCount(0);
  await expect(outpost).toContainText('Opening Lunar Outpost…');
  named.go();
  await page.waitForTimeout(500);
  await expect(outpost, 'what the address named opens over nothing').toBeVisible();
  chosen.go();
  await expect(page.getByRole('heading', { name: 'Lunar Outpost copy', level: 2, exact: true })).toBeVisible();
});
