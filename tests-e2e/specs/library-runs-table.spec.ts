/**
 * Library (/sim?tab=library), the design round of 2026-12-06
 * (docs/design/library-redesign-2026-12-06/FEATURES.md) and its picture
 * round of 2026-12-14 (DECISIONS-2.md there): the list of runs as the
 * default view, each run three lines led by its title, with the first run
 * open beside it from desktop width; the table as a second view, one line a
 * run in seven columns; and a first visit that lists the server's example
 * runs as rows of the same list, the first of them open beside them.
 *
 * Three servers of tests-e2e/support/library-runs-server.ts: a visitor with
 * sixteen runs (3492), a first visit with one pinned example run (3493),
 * and a first visit on a server that stores no example (3494).
 */
import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIGURES, failures, measureText } from '../support/readability.js';
import { exportRun, keptRows, runKey } from '../support/library.js';
import { libraryDeleteDir } from '../support/library-delete-dir.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on local servers of their own.');

const RUNS = 'http://127.0.0.1:3492';
const EXAMPLES = 'http://127.0.0.1:3493';
const EMPTY = 'http://127.0.0.1:3494';
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

type Look = 'light' | 'dark';

/** The look each page was first opened in. */
const pageLooks = new WeakMap<Page, Look>();
/** The pages a page's context opened for its other look. */
const otherLookPages = new WeakMap<Page, Map<Look, Page>>();

/**
 * The page to open a look on. A page's init scripts run in no set order,
 * so a page holds the one look it was first opened in; the other look gets
 * a page of its own in the same context, made once.
 */
async function pageFor(page: Page, look: Look): Promise<Page> {
  const had = pageLooks.get(page);
  if (had === undefined || had === look) return page;
  const others = otherLookPages.get(page) ?? new Map<Look, Page>();
  otherLookPages.set(page, others);
  const made = others.get(look) ?? await page.context().newPage();
  others.set(look, made);
  return made;
}

async function open(page: Page, server: string, size: { width: number; height: number }, look: Look, query = ''): Promise<void> {
  const had = pageLooks.get(page);
  if (had !== undefined && had !== look) throw new Error(`This page holds the ${had} look; open the ${look} look on pageFor(page, '${look}').`);
  if (had === undefined) {
    await page.addInitScript((t) => { window.localStorage.setItem('paracosm-theme', t); }, look);
    pageLooks.set(page, look);
  }
  // A browser in London, whose days the fixture's dates are written in.
  await page.setViewportSize(size);
  await page.goto(`${server}/sim?tab=library${query}`);
  // The look asked for is the one drawn, before anything is measured.
  if (look === 'light') await expect(page.locator('html')).toHaveClass(/(^|\s)light(\s|$)/);
  else await expect(page.locator('html')).not.toHaveClass(/(^|\s)light(\s|$)/);
}

const panel = (page: Page) => page.locator('#tabpanel-library');
const runsTable = (page: Page) => panel(page).getByRole('region', { name: 'Runs table' });
const exampleTable = (page: Page) => panel(page).getByRole('region', { name: 'Example runs' });
const rows = (page: Page) => panel(page).locator('tbody tr[data-run-card]');

/** A row's cells' words, in their order. */
async function cells(page: Page, index: number): Promise<string[]> {
  return rows(page).nth(index).locator('td').evaluateAll(tds => tds.map(td => (td as HTMLElement).innerText.replace(/\s+/g, ' ').trim()));
}

/** One part of a run's row, by its name, in the list and in the table alike: title, scenario, leaders, turns, date, runtime, cost, outcome. */
const part = (row: Locator, name: string) => row.locator(`[data-cell="${name}"]`);
/** One of the three lines of a run's row in the list. */
const line = (row: Locator, n: 1 | 2 | 3) => row.locator(`[data-line="${n}"]`);

test.use({ timezoneId: 'Europe/London', locale: 'en-GB' });

test.describe('the runs table, a visitor with runs', () => {
  test('feature 1, QA 1: the list is the default view, each run three lines, with the newest run open beside it', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await expect(runsTable(page)).toBeVisible();
    await expect(page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    expect(new URL(page.url()).searchParams.get('view')).toBeNull();
    await expect(runsTable(page).locator('caption')).toHaveText('Your runs, 16');
    // A run with no saved title leads with its scenario; its leaders, then its turns, cost and outcome follow.
    const first = rows(page).first();
    await expect(line(first, 1)).toHaveText(/^Mars Genesis\s*8 Dec$/, { useInnerText: true });
    await expect(line(first, 2)).toHaveText('Aria Chen, Dietrich Voss', { useInnerText: true });
    await expect(line(first, 3)).toHaveText('6 turns · $0.34 · Verdict: Dietrich Voss', { useInnerText: true });
    await expect(first).toHaveAccessibleName('Mars Genesis, Aria Chen and Dietrich Voss, 6 turns, 8 December 2026, $0.34, Verdict: Dietrich Voss');
    // The newest run stands open beside the list, named by no key in the address until one is pressed.
    await expect(first).toHaveAttribute('aria-current', 'true');
    await expect(runPanel(page).getByRole('heading', { level: 3 })).toHaveText('Mars Genesis, Aria Chen and Dietrich Voss');
    expect(new URL(page.url()).searchParams.get('runId')).toBeNull();
    const list = (await runsTable(page).boundingBox())!;
    const opened = (await runPanel(page).boundingBox())!;
    expect(list.x + list.width).toBeLessThanOrEqual(opened.x + 1);
    // The panel starts level with the heading: the list's title row, figures and controls stand in its column.
    const heading = (await panel(page).getByRole('heading', { name: 'Library', level: 2 }).boundingBox())!;
    expect(Math.abs(opened.y - heading.y)).toBeLessThanOrEqual(24);
    await page.screenshot({ path: 'test-pictures/library-runs-table/runs-1440-light.png' });
  });

  test('the table view: one line a run in seven columns and a box to choose it, the address keeping the view', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('table');
    await expect(panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
    // Nothing opens by itself in the table: it takes the tab's width.
    await expect(runPanel(page)).toHaveCount(0);
    // Each header by its name: the sorted column's arrow is drawn beside its word, hidden from a screen reader.
    const headers = runsTable(page).getByRole('columnheader');
    await expect(headers).toHaveCount(8);
    for (const [index, name] of ['Choose', 'Scenario', 'Leaders', 'Turns', 'Date', 'Run time', 'Cost', 'Outcome'].entries()) {
      await expect(headers.nth(index)).toHaveAccessibleName(name);
    }
    expect(await cells(page, 0)).toEqual(['', 'Mars Genesis', 'Aria Chen, Dietrich Voss', '6', '8 Dec 2026 09:14', '6 min 30 s', '$0.34', 'Verdict: Dietrich Voss']);
    await expect(rows(page).first().getByRole('checkbox')).toHaveAccessibleName('Choose Mars Genesis, 8 December 2026, 09:14, to compare');
    // One line a run.
    const heights = await rows(page).evaluateAll(trs => trs.map(tr => Math.round(tr.getBoundingClientRect().height)));
    for (const height of heights) expect(height).toBeLessThanOrEqual(64);
    await page.reload();
    await expect(panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: 'test-pictures/library-runs-table/table-1440-light.png' });
  });

  test('an old link to the gallery opens the list, and leaves the view out of the address', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark', '&view=gallery');
    await expect(panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
    await expect(panel(page).getByRole('group', { name: 'View' }).getByRole('button')).toHaveText(['List', 'Table']);
    await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBeNull();
    await expect(rows(page)).toHaveCount(16);
  });

  test('feature 1, QA 2: at 390 px each run is three lines with no column header', async ({ page }) => {
    await open(page, RUNS, PHONE, 'dark');
    const first = rows(page).first();
    await expect(first).toBeVisible();
    // No column header shows: the header row is there for a screen reader alone.
    const headerHeight = await runsTable(page).locator('thead').evaluate(el => el.getBoundingClientRect().height);
    expect(headerHeight).toBeLessThanOrEqual(1);
    const box = (await first.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(88);
    // Line 1: the scenario (no saved title) and the day; line 2: the leaders; line 3: turns, cost and outcome.
    const tops = await Promise.all(['scenario', 'date', 'leaders', 'turns', 'cost', 'outcome'].map(name =>
      part(first, name).evaluate(el => Math.round(el.getBoundingClientRect().top))));
    const [scenario, date, leaders, turns, cost, outcome] = tops as [number, number, number, number, number, number];
    // One line within 4 px: the day and the scenario share the first line at their own sizes.
    expect(Math.abs(date - scenario)).toBeLessThanOrEqual(4);
    expect(leaders).toBeGreaterThan(scenario + 2);
    expect(turns).toBeGreaterThan(leaders + 2);
    expect(Math.abs(cost - turns)).toBeLessThanOrEqual(2);
    expect(Math.abs(outcome - turns)).toBeLessThanOrEqual(2);
    await expect(part(first, 'scenario')).toHaveText('Mars Genesis', { useInnerText: true });
    await expect(part(first, 'date')).toHaveText('8 Dec', { useInnerText: true });
    await expect(part(first, 'turns')).toHaveText('6 turns', { useInnerText: true });
    // Nothing opens by itself on a phone.
    await expect(runPanel(page)).toHaveCount(0);
    await page.screenshot({ path: 'test-pictures/library-runs-table/runs-390-dark.png' });
  });

  test('feature 1, QA 3: a run of two leaders is one row', async ({ page, request }) => {
    await open(page, RUNS, WIDE, 'light');
    await expect(rows(page)).toHaveCount(16);
    const records = await (await request.get(`${RUNS}/api/v1/runs?limit=500`)).json() as { total: number };
    expect(records.total).toBeGreaterThan(16);
  });

  test('feature 1, QA 4: a run of 300 leaders reads "300 leaders" and its first ranking on one line', async ({ page }) => {
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', async route => {
      const answer = await (await route.fetch()).json() as { runs: Array<Record<string, unknown>> };
      answer.runs[0] = {
        ...answer.runs[0], runKey: 'cohort-300', leaderCount: 300, runIds: ['cohort-300-1'],
        leaders: [{ runId: 'cohort-300-1', name: 'Dietrich Voss' }, { runId: 'cohort-300-2', name: 'Leader 2' }],
        outcome: { kind: 'ranked', name: 'Dietrich Voss' },
      };
      await route.fulfill({ json: answer });
    });
    for (const size of [WIDE, PHONE]) {
      await open(page, RUNS, size, 'dark');
      const first = rows(page).first();
      await expect(part(first, 'leaders')).toHaveText('300 leaders');
      await expect(part(first, 'outcome')).toContainText('Ranked first: Dietrich Voss');
      const words = part(first, 'outcome');
      const lines = await words.evaluate(el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
      expect(lines).toBe(1);
    }
  });

  test('feature 1, QA 5: runs that fail to load say so, with Retry', async ({ page }) => {
    let failing = true;
    await page.route(url => url.pathname === '/api/v1/runs', async route => {
      if (failing) await route.fulfill({ status: 500, body: '{}' });
      else await route.fallback();
    });
    await open(page, RUNS, WIDE, 'light');
    const problem = panel(page).locator('[data-load-problem]').filter({ hasText: 'Your runs did not load.' });
    await expect(problem).toBeVisible();
    failing = false;
    await problem.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(rows(page)).toHaveCount(16);
  });

  for (const look of ['light', 'dark'] as const) {
    for (const size of [WIDE, PHONE]) {
      test(`feature 1, QA 6: every text of the table is 15 px or more at its contrast, ${size.width} px, ${look}`, async ({ page }) => {
        await open(page, RUNS, size, look);
        await expect(rows(page).first()).toBeVisible();
        const measured = await measureText(page, runsTable(page));
        expect(measured.length).toBeGreaterThan(20);
        // A character with no letter or digit (the sorted column's arrow, in the accent) is a glyph: it reads at the glyphs' figure.
        const glyph = (text: string) => !/[\p{L}\p{N}]/u.test(text);
        const words = measured.filter(t => !glyph(t.text));
        expect(failures(words), JSON.stringify(failures(words).slice(0, 5))).toEqual([]);
        expect(measured.filter(t => glyph(t.text) && t.ratio < FIGURES.glyphRatio)).toEqual([]);
      });
    }
  }

  test('feature 1, QA 7: no sideways scroll from 320 to 768 px, and three lines with nothing cut', async ({ page }) => {
    for (const width of [320, 360, 390, 430, 480, 768]) {
      await open(page, RUNS, { width, height: 900 }, 'light');
      await expect(rows(page).first()).toBeVisible();
      const overflow = await panel(page).evaluate(el => {
        const table = el.querySelector('table')!;
        return Math.max(table.scrollWidth - table.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
      });
      expect(overflow, `${width} px`).toBeLessThanOrEqual(0);
      if (width < 600) {
        // The third line (turns, cost, outcome) is never cut.
        const cut = await line(rows(page).first(), 3).evaluate(el => el.scrollWidth > el.clientWidth + 1);
        expect(cut, `${width} px`).toBe(false);
      }
    }
  });

  test('feature 1, QA 8: without group the route answers leader records; with group=run one row a run', async ({ request }) => {
    const leaders = await (await request.get(`${RUNS}/api/v1/runs?limit=500`)).json() as { runs: Array<{ runId: string; bundleId?: string }>; total: number };
    const pair = leaders.runs.filter(run => run.bundleId === 'fixture-run-1');
    expect(pair.map(run => run.runId).sort()).toEqual(['fixture-run-1-leader-1', 'fixture-run-1-leader-2']);
    const grouped = await (await request.get(`${RUNS}/api/v1/runs?group=run&limit=500`)).json() as { runs: Array<{ runKey: string; runIds: string[] }>; total: number };
    expect(grouped.total).toBe(16);
    expect(grouped.runs.find(run => run.runKey === 'fixture-run-1')?.runIds).toEqual(['fixture-run-1-leader-1', 'fixture-run-1-leader-2']);
  });

  test('feature 1, QA 9: a run stopped at turn 3 draws a line of 3 points, with the word for what it draws; a failed run draws none', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark');
    const stopped = rows(page).filter({ hasText: 'Stopped at turn 3' });
    // The line says what it measures: its word under it, its name in full.
    await expect(stopped.getByRole('img')).toHaveAccessibleName(/^Population of Aria Chen’s colony by turn, 3 points, from 0\.42 to 0\.37$/);
    await expect(part(stopped, 'result')).toContainText('Population');
    const won = rows(page).first();
    await expect(won.getByRole('img')).toHaveAccessibleName(/^Population of Dietrich Voss’s colony by turn, 6 points, from 0\.42 to 0\.55$/);
    const failed = rows(page).filter({ hasText: 'Failed at turn 1' });
    await expect(failed).toHaveCount(1);
    await expect(failed.getByRole('img')).toHaveCount(0);
  });
});

test.describe('example runs on a first visit', () => {
  test('feature 2, QA 1 and 2: the sentence, the example row, and the first example open with its two colonies', async ({ page }) => {
    for (const look of ['light', 'dark'] as const) {
      const p = await pageFor(page, look);
      await open(p, EXAMPLES, WIDE, look);
      await expect(panel(p).getByRole('heading', { name: 'Library', level: 2 })).toBeVisible();
      await expect(panel(p).getByText('Runs you start on the Run tab are kept here. Open one of these to see what a finished run looks like.')).toBeVisible();
      const row = exampleTable(p).locator('tbody tr').first();
      // The row leads with the run's own title, then says it is an example, its scenario and its leaders.
      await expect(part(row, 'title')).toHaveText('B Engineers Mars into Prosperity');
      await expect(part(row, 'date')).toHaveText(/^\d{1,2} [A-Z][a-z]{2}$/);
      await expect(line(row, 2)).toHaveText('Example run · Mars Genesis · Aria Chen, Dietrich Voss', { useInnerText: true });
      await expect(line(row, 3)).toHaveText('6 turns · $0.35 · Verdict: Dietrich Voss', { useInnerText: true });
      await expect(row).toHaveAttribute('aria-current', 'true');
      // What a run costs and takes, beside the key that starts one, on one row.
      const cost = panel(p).getByText(/^A run like this example takes about .+ and costs about \$0\.35 in model calls\.$/);
      await expect(cost).toBeVisible();
      const start = panel(p).getByRole('link', { name: 'Start a run', exact: true });
      await expect(start).toHaveAttribute('href', /[?&]tab=quickstart/);
      const [costBox, startBox] = [(await cost.boundingBox())!, (await start.boundingBox())!];
      expect(startBox.y).toBeLessThan(costBox.y + costBox.height);
      expect(costBox.y).toBeLessThan(startBox.y + startBox.height);
      expect(startBox.height).toBeGreaterThanOrEqual(44);
      // No figure, search, filter or view switch on a first visit, and nothing at zero.
      await expect(panel(p).getByRole('group', { name: 'View' })).toHaveCount(0);
      await expect(panel(p).getByRole('textbox', { name: 'Search runs' })).toHaveCount(0);
      await expect(panel(p).getByTestId('library-stats')).toHaveCount(0);
      for (const zero of ['$0.00', 'n/a']) await expect(panel(p).getByText(zero, { exact: true })).toHaveCount(0);

      const run = panel(p).getByRole('region', { name: 'B Engineers Mars into Prosperity' });
      await expect(run).toBeVisible();
      await expect(run.getByRole('link', { name: 'Watch', exact: true })).toBeVisible();
      await expect(run.getByRole('link', { name: 'Reports', exact: true })).toBeVisible();
      await expect(run.getByTestId('watch-grid-panel')).toHaveCount(2);
      // Each colony is the run view's field, headed by its leader and how many of its people are alive, with the run view's key under them.
      await expect(run.locator('[data-colony-head]')).toHaveText([/^Aria Chen · \d+ of \d+ alive$/, /^Dietrich Voss · \d+ of \d+ alive$/], { useInnerText: true });
      // Mars counts its time in years from 2035: the turn, its year and how far in that is, in the scenario's words.
      await expect(run.locator('[data-colony-facts]').first()).toHaveText(/^The Visionary · Turn\s6 · Year\s2075, 40\syears\sin · \d+\sdepartments?$/, { useInnerText: true });
      await expect(run.getByTestId('tile-key')).toContainText('Game of Life tiles grow from moods, strongest when new');
      await expect(run.getByRole('img', { name: /^Aria Chen.s colony at turn 6: / })).toBeVisible();
      // The verdict stands under the fields and over the keys.
      const fields = (await run.getByTestId('watch-grid').boundingBox())!;
      const verdict = (await run.getByTestId('library-run-outcome').boundingBox())!;
      const watch = (await run.getByRole('link', { name: 'Watch', exact: true }).boundingBox())!;
      await expect(run.getByTestId('library-run-outcome')).toHaveText('Verdict: Dietrich Voss');
      expect(verdict.y).toBeGreaterThanOrEqual(fields.y + fields.height - 1);
      expect(watch.y).toBeGreaterThanOrEqual(verdict.y + verdict.height - 1);
      // The table starts within the first 30 per cent of the tab's height.
      const tab = (await panel(p).boundingBox())!;
      const first = (await row.boundingBox())!;
      expect(first.y - tab.y).toBeLessThanOrEqual(tab.height * 0.3);
      await p.screenshot({ path: `test-pictures/library-runs-table/first-visit-1440-${look}.png` });
    }
  });

  test('feature 2, QA 3: at 390 px nothing is open; pressing the row opens the run full width, and Runs goes back', async ({ page }) => {
    await open(page, EXAMPLES, PHONE, 'light');
    await expect(exampleTable(page)).toBeVisible();
    await expect(panel(page).getByTestId('library-run-panel')).toHaveCount(0);
    await page.screenshot({ path: 'test-pictures/library-runs-table/first-visit-390-light.png' });
    await rows(page).first().click();
    const run = panel(page).getByTestId('library-run-panel');
    await expect(run).toBeVisible();
    await expect(exampleTable(page)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('runId')).toMatch(/^example:/);
    await run.getByRole('button', { name: 'Runs' }).click();
    await expect(exampleTable(page)).toBeVisible();
    await expect(rows(page).first()).toBeFocused();
  });

  test('feature 2, QA 4: Watch plays the example on the Watch tab with no key asked for', async ({ page }) => {
    await open(page, EXAMPLES, WIDE, 'light');
    const run = panel(page).getByTestId('library-run-panel');
    await run.getByRole('link', { name: 'Watch', exact: true }).click();
    await expect(page).toHaveURL(/[?&]tab=sim/);
    expect(new URL(page.url()).searchParams.get('replay')).toBeTruthy();
    await expect(page.locator('#tabpanel-sim [data-testid="watch-grid-panel"]').first()).toBeVisible({ timeout: 20_000 });
  });

  test('feature 2, QA 5: the Run tab link opens the Run tab', async ({ page }) => {
    await open(page, EXAMPLES, PHONE, 'dark');
    await panel(page).getByRole('link', { name: 'Run tab', exact: true }).click();
    await expect(page).toHaveURL(/[?&]tab=quickstart/);
  });

  test('feature 2, QA 7: an example has no Replay, Export or Delete, and Close leaves the list alone', async ({ page }) => {
    await open(page, EXAMPLES, WIDE, 'light');
    const run = panel(page).getByTestId('library-run-panel');
    await expect(run).toBeVisible();
    for (const name of ['Replay', 'Export', 'Delete']) await expect(run.getByRole('button', { name, exact: true })).toHaveCount(0);
    await run.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(run).toHaveCount(0);
    await expect(rows(page).first()).toBeFocused();
    // Escape closes it too.
    await rows(page).first().press('Enter');
    await expect(run).toBeVisible();
    await run.getByRole('heading', { level: 3 }).press('Escape');
    await expect(run).toHaveCount(0);
  });

  test('feature 9: on a first visit a link to a run not on the server opens its panel, which says so, in place of the example', async ({ page }) => {
    await open(page, EXAMPLES, WIDE, 'light', '&runId=no-such-run');
    await expect(runPanel(page).getByText('This run is not on this server.')).toBeVisible();
    await expect(exampleTable(page).locator('tbody tr')).toHaveCount(1);
    // Escape closes it, as it closes any run's panel.
    await runPanel(page).getByRole('button', { name: 'Back to the list' }).focus();
    await page.keyboard.press('Escape');
    await expect(runPanel(page).getByText('This run is not on this server.')).toHaveCount(0);
  });

  test('a server whose run history is private still shows its example runs', async ({ page }) => {
    await page.route(url => url.pathname === '/api/v1/runs' || url.pathname === '/api/v1/runs/aggregate', route => route.fulfill({
      status: 403, json: { error: 'run_history_routes_disabled' },
    }));
    await open(page, EXAMPLES, WIDE, 'light');
    await expect(exampleTable(page).locator('tbody tr')).toHaveCount(1);
    await expect(panel(page).getByText('Your runs did not load.')).toHaveCount(0);
  });

  test('feature 2, QA 8: a server that stores no example says so, with the link, and nothing open', async ({ page }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, EMPTY, size, 'dark');
      await expect(panel(page).getByText('No example run is stored on this server.')).toBeVisible();
      await expect(panel(page).getByText('Runs you start on the Run tab are kept here.', { exact: true })).toBeVisible();
      await expect(panel(page).getByRole('link', { name: 'Run tab' })).toBeVisible();
      await expect(panel(page).getByRole('columnheader')).toHaveCount(0);
      await expect(panel(page).getByTestId('library-run-panel')).toHaveCount(0);
      await page.screenshot({ path: `test-pictures/library-runs-table/no-example-${size.width}-dark.png` });
    }
  });
});

/**
 * A saved replay's frames with both leaders over the same people, one of whom
 * died under Dietrich Voss, as a run of the engine has them: the fields' key
 * then names who is alive or dead in one colony only.
 */
function overTheSamePeople(frames: string): string {
  return frames.replace(/^data: (.*)$/gm, (line, json: string) => {
    if (!json.includes('systems_snapshot')) return line;
    const event = JSON.parse(json) as { type?: string; leader?: string; data?: { agents?: Array<{ agentId: string; alive: boolean }> } };
    if (event.type !== 'systems_snapshot' || !event.data?.agents) return line;
    event.data.agents = event.data.agents.map((agent, index) => ({
      ...agent, agentId: `crew-${index + 1}`, alive: event.leader === 'Dietrich Voss' && index === 3 ? false : agent.alive,
    }));
    return `data: ${JSON.stringify(event)}`;
  });
}

test.describe('a first visit opens whole', () => {
  /** A read held until `release`. */
  function gate(): { opened: Promise<void>; release: () => void } {
    let release: () => void = () => undefined;
    const opened = new Promise<void>(resolve => { release = resolve; });
    return { opened, release };
  }
  const box = async (locator: Locator) => (await locator.boundingBox())!;

  type Shown = { list: boolean; examples: boolean };
  /** Notes from the page's start whether the list's controls, or the first visit's sentence, were ever on it, however shortly. */
  async function noteWhatShows(page: Page): Promise<void> {
    await page.addInitScript(() => {
      const note = { list: false, examples: false };
      (window as unknown as { __shown: typeof note }).__shown = note;
      new MutationObserver(() => {
        const tab = document.querySelector('#tabpanel-library');
        if (tab?.querySelector('[role="searchbox"], [role="group"][aria-label="View"]')) note.list = true;
        if (tab?.textContent?.includes('Runs you start on the')) note.examples = true;
      }).observe(document, { subtree: true, childList: true });
    });
  }
  const shown = (page: Page): Promise<Shown> => page.evaluate(() => (window as unknown as { __shown: Shown }).__shown);

  for (const size of [WIDE, PHONE]) {
    test(`nothing of either page before the examples are in, and no word or key moves as the colonies land, ${size.width} px`, async ({ page }) => {
      const examples = gate();
      const replay = gate();
      await page.route(url => url.pathname === '/sessions/examples', async route => {
        await examples.opened;
        await route.fallback();
      });
      await page.route(url => /^\/sessions\/[^/]+\/replay$/.test(url.pathname), async route => {
        await replay.opened;
        const answer = await route.fetch();
        await route.fulfill({ status: answer.status(), contentType: 'text/event-stream', body: overTheSamePeople(await answer.text()) });
      });
      await noteWhatShows(page);
      const listed = page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/runs');
      await open(page, EXAMPLES, size, 'dark');
      await listed;

      // The runs are in and hold none of this visitor's: the page that shows is the examples', which are not in.
      const waiting = panel(page).getByTestId('library-placeholder');
      await expect(waiting).toBeVisible();
      await page.waitForTimeout(600);
      await expect(waiting).toBeVisible();
      await expect(panel(page).getByRole('searchbox')).toHaveCount(0);
      await expect(panel(page).getByText(/^Runs you start on the/)).toHaveCount(0);
      await expect(panel(page).getByTestId('library-run-panel')).toHaveCount(0);
      const block = (name: string) => waiting.locator(`[data-placeholder-box="${name}"]`);
      const names = size === WIDE ? ['run-row-1', 'run-title', 'run-outcome', 'run-keys'] : ['run-row-1'];
      const blocks = new Map<string, { x: number; y: number }>();
      for (const name of names) blocks.set(name, await box(block(name)));
      if (size === PHONE) await expect(block('run-panel')).toBeHidden();
      await page.screenshot({ path: `test-pictures/library-runs-table/first-visit-waiting-${size.width}-dark.png` });

      examples.release();
      const run = panel(page).getByTestId('library-run-panel');
      const row = rows(page).first();
      await expect(row).toBeVisible();
      await expect(waiting).toHaveCount(0);
      const lands = async (name: string, content: Locator) => {
        const [from, to] = [blocks.get(name)!, await box(content)];
        expect.soft(Math.abs(to.x - from.x), `${name}: x of its block`).toBeLessThanOrEqual(8);
        expect.soft(Math.abs(to.y - from.y), `${name}: y of its block`).toBeLessThanOrEqual(8);
      };
      await lands('run-row-1', row);
      if (size === PHONE) await row.click();
      await expect(run).toBeVisible();
      const verdict = run.getByTestId('library-run-outcome');
      const watch = run.getByRole('link', { name: 'Watch', exact: true });
      if (size === WIDE) {
        await lands('run-title', run.getByRole('heading', { level: 3 }));
        await lands('run-outcome', verdict);
        await lands('run-keys', watch);
      }

      // The run's words and keys stand over and under its colonies' boxes, in their places from the panel's first frame.
      await expect(run.getByTestId('library-run-panel-placeholder')).toBeVisible();
      const field = run.locator('[data-placeholder-box="colony-1"]');
      const before = { verdict: await box(verdict), watch: await box(watch), colony: await box(field) };
      expect(before.verdict.y).toBeGreaterThanOrEqual(before.colony.y + before.colony.height);
      await page.screenshot({ path: `test-pictures/library-runs-table/first-visit-colonies-waiting-${size.width}-dark.png` });
      replay.release();
      const colony = run.locator('[data-testid="watch-grid-panel"][data-place="1"]');
      await expect(colony).toBeVisible();
      await expect(run.getByTestId('library-run-panel-placeholder')).toHaveCount(0);
      await expect(run.getByTestId('tile-key')).toContainText('Dead only here');
      const after = { verdict: await box(verdict), watch: await box(watch), colony: await box(colony) };
      for (const part of ['verdict', 'watch', 'colony'] as const) {
        expect.soft(Math.abs(after[part].y - before[part].y), `${part}: y as the colonies land`).toBeLessThanOrEqual(2);
      }
      expect.soft(Math.abs(after.colony.height - before.colony.height), 'the colony takes the height kept for it').toBeLessThanOrEqual(2);
      expect((await shown(page)).list, 'no search field and no view switch showed on a first visit').toBe(false);
    });
  }

  test('a visitor with runs sees no example on the way to their list, and the figures land with the rows', async ({ page }) => {
    await noteWhatShows(page);
    const list = gate();
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', async route => {
      await list.opened;
      await route.fallback();
    });
    await open(page, RUNS, WIDE, 'light');
    await expect(panel(page).getByTestId('library-placeholder')).toBeVisible();
    await page.waitForTimeout(600);
    await expect(panel(page).getByRole('searchbox')).toHaveCount(0);
    list.release();
    await expect(rows(page).first()).toBeVisible();
    // The figures were in before the list, so no block stands for them.
    await expect(figures(page)).toBeVisible();
    await expect(panel(page).getByRole('searchbox')).toBeVisible();
    expect((await shown(page)).examples, 'the first visit\'s sentence never showed').toBe(false);
  });
});

const figures = (page: Page) => panel(page).getByRole('group', { name: 'Totals for the runs listed' });

test.describe('the figures row, a visitor with runs', () => {
  test('feature 7, QA 1 and 6: four figures on one line at 22 px or less, and the costs of the rows add up to the figure', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    const row = figures(page);
    await expect(row.locator('p')).toHaveText(['16 runs', '$13.54 spent', '$0.85 a run', '1 h 45 min run time'], { useInnerText: true });
    const cellsOf = await row.locator('p').evaluateAll(ps => ps.map(p => {
      const box = p.getBoundingClientRect();
      const sizes = Array.from(p.querySelectorAll('span')).filter(span => span.getClientRects().length > 0).map(span => parseFloat(getComputedStyle(span).fontSize));
      return { top: Math.round(box.top), height: box.height, largest: Math.max(...sizes), smallest: Math.min(...sizes) };
    }));
    expect(new Set(cellsOf.map(cell => cell.top)).size, 'one line').toBe(1);
    for (const cell of cellsOf) {
      expect(cell.largest).toBeLessThanOrEqual(22);
      expect(cell.smallest).toBeGreaterThanOrEqual(15);
    }
    // The table's Cost cells, added by hand once the rows have loaded.
    await expect.poll(async () => {
      const costs = await rows(page).locator('[data-cell="cost"]').allInnerTexts();
      return costs.reduce((total, words) => total + Number(words.replace(/[^0-9.]/g, '')), 0).toFixed(2);
    }).toBe('13.54');
  });

  test('feature 7, QA 2: at 390 px four cells in one row, 48 px tall', async ({ page }) => {
    await open(page, RUNS, PHONE, 'dark');
    const cellsOf = figures(page).locator('p');
    await expect(cellsOf).toHaveCount(4);
    await expect(cellsOf.nth(3)).toHaveText('1 h 45 run time', { useInnerText: true });
    const boxes = await cellsOf.evaluateAll(ps => ps.map(p => p.getBoundingClientRect()).map(b => ({ top: Math.round(b.top), height: Math.round(b.height) })));
    expect(new Set(boxes.map(box => box.top)).size).toBe(1);
    for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(48);
    // A long list does not squeeze the header: the row ends inside it, and
    // what follows starts below the row.
    const edges = await figures(page).evaluate(row => {
      const header = row.closest('header')!;
      const next = header.nextElementSibling;
      return {
        row: row.getBoundingClientRect().bottom,
        header: header.getBoundingClientRect().bottom,
        next: next ? next.getBoundingClientRect().top : Number.POSITIVE_INFINITY,
      };
    });
    expect(edges.header, 'the header holds the figures').toBeGreaterThanOrEqual(edges.row - 1);
    expect(edges.next, 'nothing starts over the figures').toBeGreaterThanOrEqual(edges.row - 1);
  });

  test('feature 7, QA 5: figures of four digits and more are shortened and no cell wraps at 320 px', async ({ page }) => {
    await page.route(url => url.pathname === '/api/v1/runs/aggregate', route => route.fulfill({
      json: { totalRuns: 1248, totalCostUSD: 1098.24, totalDurationMs: 1248 * 400_000, replaysAttempted: 0, replaysMatched: 0 },
    }));
    await open(page, RUNS, { width: 320, height: 800 }, 'dark');
    const cellsOf = figures(page).locator('p');
    // Shortened in the visitor's own locale: en-GB, this test's, writes "1.2k"; en-US writes "1.2K".
    await expect(cellsOf.nth(0)).toHaveText(/^1\.2k\s+runs$/i, { useInnerText: true });
    await expect(cellsOf.nth(1)).toHaveText(/^\$1\.1k\s+spent$/i, { useInnerText: true });
    const wrapped = await cellsOf.evaluateAll(ps => ps.map(p => {
      const figure = p.querySelector('span')!;
      return Math.round(figure.getBoundingClientRect().height / parseFloat(getComputedStyle(figure).lineHeight));
    }));
    expect(wrapped).toEqual([1, 1, 1, 1]);
  });

  test('feature 7: a new filter whose totals stall shows Retry in place of the earlier figures', async ({ page }) => {
    // Each totals read the page asks for, and whether it answered, so a failure says what the row waited on.
    const asked: string[] = [];
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.pathname === '/api/v1/runs/aggregate') asked.push(`${url.search} asked`);
    });
    page.on('requestfinished', request => {
      const url = new URL(request.url());
      if (url.pathname === '/api/v1/runs/aggregate') asked.push(`${url.search} answered`);
    });
    await open(page, RUNS, WIDE, 'light');
    await expect(figures(page).locator('p').first()).toHaveText('16 runs', { useInnerText: true });
    // The filtered totals never answer.
    await page.route(url => url.pathname === '/api/v1/runs/aggregate' && url.searchParams.has('q'), () => new Promise<void>(() => undefined));
    await panel(page).getByLabel(/^Search runs/).fill('Aria');
    try {
      await expect(panel(page).getByText('The totals are taking longer than usual.')).toBeVisible({ timeout: 25_000 });
    } catch (error) {
      const header = await panel(page).locator('header').first().innerText().catch(() => '(no header)');
      throw new Error(`${(error as Error).message}\nTotals reads: ${asked.join('; ')}\nHeader: ${header}\nAddress: ${page.url()}`);
    }
    await expect(figures(page)).toHaveCount(0);
    await expect(panel(page).getByRole('button', { name: 'Retry' }).first()).toBeVisible();
  });

  test('feature 7: a filter that holds no run leaves no empty row in the header', async ({ page }) => {
    await page.route(url => url.pathname === '/api/v1/runs/aggregate' && url.searchParams.has('q'), route => route.fulfill({
      json: { totalRuns: 0, totalCostUSD: 0, totalDurationMs: 0, replaysAttempted: 0, replaysMatched: 0 },
    }));
    for (const size of [PHONE, WIDE]) {
      await open(page, RUNS, size, 'dark');
      await expect(figures(page)).toBeVisible();
      await panel(page).getByLabel(/^Search runs/).fill('no such run');
      await expect(figures(page)).toHaveCount(0);
      const empty = await panel(page).locator('header').first().evaluate(header => Array.from(header.children)
        .filter(child => getComputedStyle(child).display !== 'none' && child.getBoundingClientRect().height === 0).length);
      expect(empty, 'no laid-out empty child in the header').toBe(0);
    }
  });

  test('feature 7, QA 3: a first visit draws no figure and no zero', async ({ page }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, EXAMPLES, size, 'light');
      await expect(rows(page).first()).toBeVisible();
      await expect(figures(page)).toHaveCount(0);
      for (const zero of ['0 runs', '$0.00', 'n/a']) await expect(panel(page).getByText(zero, { exact: true })).toHaveCount(0);
    }
  });
});

const SHARED = 'http://127.0.0.1:3462';
const runPanel = (page: Page) => page.getByTestId('library-run-panel');

/** One run kept in this browser, as the history ring stores it, launched under `runKey` (none: a run only the browser holds). */
async function keepInBrowser(page: Page, runKey?: string): Promise<void> {
  await page.addInitScript(key => {
    window.localStorage.setItem('paracosm-local-history-v2', JSON.stringify([{
      id: 1765185240000, createdAt: '2026-12-08T09:20:00.000Z', scenarioShortName: 'mars', results: [], verdict: null,
      events: [{ type: 'turn_start', leader: 'Aria Chen', data: { turn: 1, time: 2035, title: 'Landfall' } }],
      summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 1, eventCount: 1 },
      ...(key ? { runKey: key } : {}),
    }]));
  }, runKey ?? null);
}

test.describe('one table, and a run open in a panel beside it', () => {
  test('feature 12, QA 1 and 4: one row a run, no list apart, and the foot says where runs are kept', async ({ page }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, RUNS, size, 'light');
      await expect(rows(page)).toHaveCount(16);
      await expect(panel(page).getByRole('heading', { name: 'Saved runs' })).toHaveCount(0);
      await expect(panel(page).getByRole('region', { name: 'Kept in this browser only' })).toHaveCount(0);
      const foot = panel(page).getByRole('note');
      await expect(foot).toContainText('Runs are kept for this browser. If you clear its data or use another browser, they are not listed here. Export a run to keep it as a file.');
      await expect(foot.getByRole('link', { name: 'Where runs are kept' })).toHaveAttribute('href', /docs\/FAQ\.md#where-are-my-runs-kept$/);
    }
  });

  test('feature 12, QA 2: a run whose replay the server holds is kept on this server, for this browser', async ({ page }) => {
    await open(page, SHARED, WIDE, 'dark');
    await rows(page).filter({ hasText: 'Aria Chen' }).first().click();
    await expect(runPanel(page).getByText('Kept on this server, for this browser.', { exact: true })).toBeVisible();
    await expect(runPanel(page).getByRole('link', { name: 'Watch', exact: true })).toHaveAttribute('href', /[?&]replay=/);
  });

  test('feature 12, QA 3 and 7: a run the browser keeps and the server holds is one row; with no replay, Watch puts the browser\'s copy on screen', async ({ page }) => {
    await keepInBrowser(page, 'launch-fixture-run-1');
    await open(page, RUNS, WIDE, 'light');
    await expect(rows(page)).toHaveCount(16);
    await expect(panel(page).getByRole('region', { name: 'Kept in this browser only' })).toHaveCount(0);
    await rows(page).first().click();
    await expect(runPanel(page).getByText('Kept in this browser only. Export it to keep a file.', { exact: true })).toBeVisible();
    await runPanel(page).getByRole('button', { name: 'Watch', exact: true }).click();
    await expect(page).toHaveURL(/[?&]tab=sim/);
  });

  test('feature 12: a run only this browser keeps stands in its own group above the list', async ({ page }) => {
    await keepInBrowser(page);
    await open(page, RUNS, WIDE, 'dark');
    // The group's line (its table's caption reads the same for a screen reader).
    await expect(panel(page).getByText('Kept in this browser only, 1', { exact: true }).first()).toBeVisible();
    const kept = panel(page).getByRole('region', { name: 'Kept in this browser only', exact: true }).locator('tbody tr');
    await expect(kept).toHaveCount(1);
    const keptBox = (await kept.first().boundingBox())!;
    const firstRun = (await runsTable(page).locator('tbody tr').first().boundingBox())!;
    expect(keptBox.y).toBeLessThan(firstRun.y);
    await expect(runsTable(page).locator('caption')).toHaveText('Your runs, 16');
    await kept.first().click();
    await expect(runPanel(page).getByText('Kept in this browser only. Export it to keep a file.', { exact: true })).toBeVisible();
    await expect(runPanel(page).getByRole('button', { name: 'Export', exact: true })).toBeVisible();
  });

  test('feature 9, QA 1 to 3: a run opens beside the list, another replaces it, and Escape or Close return to its row', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    const first = rows(page).first();
    await first.click();
    await expect(runPanel(page)).toBeVisible();
    await expect(runPanel(page)).toHaveAttribute('role', 'region');
    await expect(first).toHaveAttribute('aria-current', 'true');
    expect(new URL(page.url()).searchParams.get('runId')).toBe('fixture-run-1');
    // The list stays in use: the table is beside the panel.
    const list = (await runsTable(page).boundingBox())!;
    const panelBox = (await runPanel(page).boundingBox())!;
    expect(list.x + list.width).toBeLessThanOrEqual(panelBox.x + 1);
    await expect(runPanel(page).getByRole('heading', { level: 3 })).toHaveText('Mars Genesis, Aria Chen and Dietrich Voss');

    await rows(page).nth(1).click();
    await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true');
    expect(new URL(page.url()).searchParams.get('runId')).toBe('fixture-run-2');

    await runPanel(page).getByRole('heading', { level: 3 }).press('Escape');
    await expect(runPanel(page)).toHaveCount(0);
    await expect(rows(page).nth(1)).toBeFocused();
    await rows(page).nth(1).press('Enter');
    await runPanel(page).getByRole('button', { name: 'Close', exact: true }).click();
    await expect(runPanel(page)).toHaveCount(0);
    await expect(rows(page).nth(1)).toBeFocused();
  });

  test('feature 9, QA 4: at 390 px a run takes the width, and Runs returns to the list', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light');
    await rows(page).nth(2).click();
    await expect(runPanel(page)).toBeVisible();
    await expect(runsTable(page)).toHaveCount(0);
    await runPanel(page).getByRole('button', { name: 'Runs' }).click();
    await expect(rows(page).nth(2)).toBeFocused();
  });

  test('feature 9, QA 6: Export, then Run file (.json), downloads the run\'s file', async ({ page }) => {
    await open(page, SHARED, WIDE, 'light');
    await rows(page).filter({ hasText: 'Aria Chen' }).first().click();
    const exportKey = runPanel(page).getByRole('button', { name: 'Export', exact: true });
    await expect(exportKey).toBeEnabled();
    await exportKey.click();
    // The menu opens in sight, over the panel, never inside the row of keys that scrolls sideways.
    const menu = page.getByRole('menu', { name: 'Export' });
    for (const name of ['Run file (.json)', 'Report (.html)', 'Report (.pdf)']) {
      await expect(menu.getByRole('menuitem', { name })).toBeInViewport({ ratio: 1 });
    }
    // It hangs by its key, under it or over it, whatever box the tab draws in.
    const key = (await exportKey.boundingBox())!;
    const box = (await menu.boundingBox())!;
    const gap = box.y >= key.y ? box.y - (key.y + key.height) : key.y - (box.y + box.height);
    expect(gap, 'the menu stands by its key').toBeGreaterThanOrEqual(0);
    expect(gap, 'the menu stands by its key').toBeLessThanOrEqual(8);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      menu.getByRole('menuitem', { name: 'Run file (.json)' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.json$/);
  });

  test('feature 9: a card pinned on the open run\'s field closes by Escape before the run does, and holds no key to another run\'s Chat', async ({ page }) => {
    await open(page, EXAMPLES, WIDE, 'dark');
    const run = runPanel(page);
    const field = run.locator('[data-testid^="living-colony-field-"]').first();
    await expect(field).toBeVisible();
    const person = field.locator('[data-person]').first();
    await expect(person).toBeAttached();
    const box = (await field.boundingBox())!;
    await page.mouse.click(box.x + Number(await person.getAttribute('data-ring-x')), box.y + Number(await person.getAttribute('data-ring-y')));
    const card = run.locator('[data-run-card-pinned]').getByRole('dialog');
    await expect(card).toBeVisible();
    // Chat and the forge view read the run on Watch, which need not be this one.
    await expect(card.getByText(/^Talk with /)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await expect(run).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(run).toHaveCount(0);
  });

  test('feature 9, QA 8: a run the server does not know says so, with Back to the list', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light', '&runId=run_unknown');
    await expect(runPanel(page).getByText('This run is not on this server.')).toBeVisible();
    await runPanel(page).getByRole('button', { name: 'Back to the list' }).click();
    await expect(runPanel(page)).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get('runId')).toBeNull();
  });

  test('feature 9, QA 9: Tab leaves the panel for the list; nothing behind it is inert', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    await expect(runPanel(page)).toBeVisible();
    await expect(page.locator('[inert]')).toHaveCount(0);
    await expect(runPanel(page)).not.toHaveAttribute('aria-modal', 'true');
  });

  test('feature 9, QA 10: a run whose replay was let go says so, Watch waits, and Reports reads in the panel', async ({ page }) => {
    await serveFile(page, 'fixture-run-1-leader-1');
    await open(page, RUNS, WIDE, 'dark');
    await rows(page).first().click();
    await expect(runPanel(page).getByText('The server keeps the last 10 replays for a browser, and this run’s replay was let go. Its record and report are here.')).toBeVisible();
    await expect(runPanel(page).getByRole('button', { name: 'Watch', exact: true })).toBeDisabled();
    await expect(runPanel(page).getByRole('button', { name: 'Reports, shown in this panel' })).toBeVisible();
  });

  test('feature 9: the run open by itself, its record held and its file not, shows its record and no load error; a read that fails says so', async ({ page }) => {
    // The spec's sixteen runs keep their records and no files, as a server that let a run's file go answers 410.
    await open(page, RUNS, WIDE, 'light');
    const run = runPanel(page);
    await expect(run.getByTestId('library-run-file-not-kept')).toHaveText('This leader\u2019s file and report are not kept on this server.');
    // The record's leaders stand as tabs, the shown one's name said there and not again under them.
    await expect(run.getByRole('tab', { name: 'Aria Chen' })).toHaveAttribute('aria-selected', 'true');
    await expect(run.getByTestId('library-run-leader').getByText('Aria Chen')).toHaveCount(0);
    await expect(run.getByText('The server keeps the last 10 replays for a browser, and this run\u2019s replay was let go.', { exact: true })).toBeVisible();
    await expect(run.getByText(/did not load/)).toHaveCount(0);
    await expect(run.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    // A read that fails is the one that says the file did not load, with Retry.
    await page.route(url => url.pathname === '/api/v1/runs/fixture-run-2-leader-1', route => route.fulfill({ status: 500, body: '{}' }));
    await rows(page).nth(1).click();
    await expect(run.getByText('This run\u2019s file did not load.')).toBeVisible();
    await expect(run.getByRole('button', { name: 'Retry' })).toBeVisible();
    // A first visit's example opens whole, with no load error either.
    await open(page, EXAMPLES, WIDE, 'light');
    await expect(runPanel(page).getByTestId('watch-grid-panel').first()).toBeVisible();
    await expect(runPanel(page).getByText(/did not load/)).toHaveCount(0);
  });
});

/** Answers a leader's file read with the fixture's run (the spec's sixteen runs keep records and no files), and counts the reads. */
async function serveFile(page: Page, runId: string, actorName = 'Aria Chen'): Promise<() => number> {
  const artifact = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  let reads = 0;
  await page.route(url => url.pathname === `/api/v1/runs/${runId}`, route => {
    reads += 1;
    return route.fulfill({ json: { record: { runId, actorName, createdAt: '2026-12-08T09:14:00.000Z', scenarioId: 'mars-genesis' }, artifact } });
  });
  return () => reads;
}

test.describe('a run of 12 leaders: its chosen leader, its records and its report', () => {
  /** Serves each of the 12 leaders' records and files, each file named for its leader. */
  async function serveLeaders(page: Page): Promise<void> {
    const artifact = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8')) as { metadata: Record<string, unknown> };
    await page.route(url => /^\/api\/v1\/runs\/fixture-run-3-leader-\d+$/.test(url.pathname), route => {
      const runId = new URL(route.request().url()).pathname.split('/').pop()!;
      const n = Number(runId.split('-').pop());
      return route.fulfill({ json: {
        record: { runId, actorName: n === 1 ? 'Sarah Lindgren' : `Leader ${n}`, createdAt: '2026-12-06T16:02:00.000Z', scenarioId: 'lunar-outpost' },
        artifact: { ...artifact, metadata: { ...artifact.metadata, runId } },
      } });
    });
  }

  test('feature 10: the report, its file and the first chosen leader stay one leader when the list reads the run\'s leaders in another order', async ({ page }) => {
    await serveLeaders(page);
    // A search's answer lists the run's leader records the other way round, as a list read again may.
    let reordered = 0;
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', async route => {
      const answer = await (await route.fetch()).json() as { runs: Array<{ runKey: string; runIds: string[] }> };
      if (new URL(route.request().url()).searchParams.get('q') === 'Sarah') {
        for (const run of answer.runs) if (run.runKey === 'fixture-run-3') { run.runIds = [...run.runIds].reverse(); reordered += 1; }
      }
      await route.fulfill({ json: answer });
    });
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-3');
    const run = runPanel(page);
    const ranked = run.getByRole('region', { name: 'Leaders, ranked by population at the last turn' });
    const first = ranked.getByRole('button', { name: /^1 Sarah Lindgren/ });
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(run.getByTestId('library-run-leader-line')).toHaveText('Sarah Lindgren');
    await panel(page).getByRole('searchbox', { name: /^Search runs/ }).fill('Sarah');
    await expect.poll(() => param(page, 'q')).toBe('Sarah');
    await expect.poll(() => reordered, 'the search\'s answer holds the run, its leaders the other way round').toBeGreaterThan(0);
    await expect(rows(page).first()).toBeVisible();
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(run.getByTestId('library-run-leader-line')).toHaveText('Sarah Lindgren');
    const file = JSON.parse(readFileSync(await (await exportRun(page, 'json')).path(), 'utf8')) as { metadata: { runId: string } };
    expect(file.metadata.runId, 'Export saves the first chosen leader\'s file').toBe('fixture-run-3-leader-1');
  });

  test('feature 10: leaders whose records did not load say so with Retry, are read again as the connection returns, and never call a replay\'s colonies missing', async ({ page, context, request }) => {
    let failing = true;
    await page.route(url => url.pathname === '/api/v1/bundles/fixture-run-3', route => failing ? route.fulfill({ status: 500, body: '{}' }) : route.continue());
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-3');
    const run = runPanel(page);
    const ranked = run.getByRole('region', { name: 'Leaders, ranked by population at the last turn' });
    await expect(run.getByText('The leaders did not load.')).toBeVisible();
    await expect(run.getByText(/colon(y|ies).* not in this run.s replay/)).toHaveCount(0);
    failing = false;
    await run.getByRole('button', { name: 'Retry' }).click();
    await expect(ranked.getByRole('button', { name: /^1 Sarah Lindgren/ })).toBeVisible();
    await expect(run.getByText('The leaders did not load.')).toHaveCount(0);

    // A read that failed is read again as the connection returns, with no key pressed.
    failing = true;
    await page.reload();
    await expect(run.getByText('The leaders did not load.')).toBeVisible();
    failing = false;
    await context.setOffline(true);
    await context.setOffline(false);
    await expect(ranked.getByRole('button', { name: /^1 Sarah Lindgren/ })).toBeVisible();

    // With a replay to draw, a failed read of the records leaves the replay's own colonies, never "not in this run's replay".
    const { examples } = await (await request.get(`${RUNS}/sessions/examples`)).json() as { examples: Array<{ id: string }> };
    const frames = await (await request.get(`${RUNS}/sessions/${encodeURIComponent(examples[0]!.id)}/replay`)).text();
    await page.route(url => url.pathname === '/sessions/twelve-replay/replay', route => route.fulfill({ contentType: 'text/event-stream', body: frames }));
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', async route => {
      const answer = await (await route.fetch()).json() as { runs: Array<Record<string, unknown>> };
      for (const one of answer.runs) if (one.runKey === 'fixture-run-3') one.sessionId = 'twelve-replay';
      await route.fulfill({ json: answer });
    });
    failing = true;
    await page.reload();
    await expect(run.getByTestId('watch-grid-panel')).toHaveCount(2);
    await expect(run.getByText(/colon(y|ies).* not in this run.s replay/)).toHaveCount(0);
  });

  test('feature 9: on a phone, Reports from More leaves the leader\'s record in sight and gives it focus, with the leaders compared over it', async ({ page }) => {
    await serveLeaders(page);
    await open(page, RUNS, PHONE, 'light', '&runId=fixture-run-3');
    const run = runPanel(page);
    await (await runKey(page, 'Compare')).click();
    await expect(run.getByRole('region', { name: 'The run\'s leaders compared' })).toBeVisible();
    await run.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menu', { name: 'More' }).getByRole('menuitem', { name: 'Reports, shown in this panel' }).click();
    const record = run.getByTestId('library-run-record');
    await expect(record).toBeFocused();
    await expect(record).toBeInViewport();
    await page.waitForTimeout(300);
    await expect(record).toBeFocused();
    await expect(record).toBeInViewport();
  });
});

test.describe('what a key of the open run answers', () => {
  test('feature 9: on a phone, where the keys stand at the foot, the link\'s note, the replay\'s progress and its result come into sight as More closes', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: EXAMPLES });
    await open(page, EXAMPLES, PHONE, 'light');
    await rows(page).first().click();
    await expect(runPanel(page).getByTestId('watch-grid-panel').first()).toBeVisible();
    const more = runPanel(page).getByRole('button', { name: 'More', exact: true });
    // The keys' foot is the screen's foot, so an answer drawn under them starts out of sight.
    await more.evaluate(key => key.scrollIntoView({ block: 'end' }));
    await (await runKey(page, 'Copy link')).click();
    await expect(page.getByRole('menu', { name: 'More' })).toHaveCount(0);
    const note = runPanel(page).getByRole('status', { name: 'Share link' });
    await expect(note.getByText('Link copied.', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(note).toBeInViewport({ ratio: 0.99 });
    await page.screenshot({ path: 'test-pictures/library-runs-table/link-copied-390-light.png' });

    // A replay of a run of the visitor's own: it says it is running, then what came of it.
    let answer = () => {};
    const held = new Promise<void>(resolve => { answer = resolve; });
    await page.route(url => url.pathname === '/api/v1/runs/fixture-run-1-leader-1/replay', async route => {
      await held;
      await route.fulfill({ status: 500, body: '{}' });
    });
    await serveFile(page, 'fixture-run-1-leader-1');
    await open(page, RUNS, PHONE, 'light', '&runId=fixture-run-1');
    await expect(runPanel(page).getByTestId('library-run-leader')).toBeVisible();
    await runPanel(page).getByRole('button', { name: 'More', exact: true }).evaluate(key => key.scrollIntoView({ block: 'end' }));
    await (await runKey(page, 'Replay')).click();
    await expect(runPanel(page).getByText('Replaying…', { exact: true })).toBeInViewport({ ratio: 1 });
    answer();
    await expect(runPanel(page).getByText('Replaying…', { exact: true })).toHaveCount(0);
    await expect(runPanel(page).getByRole('status').filter({ hasText: 'The replay did not run. Try again.' })).toBeInViewport({ ratio: 1 });
  });
});

test.describe('the record of a run whose replay was let go', () => {
  test('feature 9: each turn counts from 1 with its year, its measures stand as labels and values in the scenario\'s words, and the leader is named once', async ({ page }) => {
    const artifact = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8')) as {
      trajectory: { timeUnit: object; timepoints: object[] }; decisions: object[];
    };
    // Two turns of Mars Genesis as a run writes them, timed in years.
    artifact.trajectory.timeUnit = { singular: 'year', plural: 'years' };
    artifact.trajectory.timepoints = [2043, 2051].map(time => ({
      time, label: `Year ${time}`, worldSnapshot: { metrics: { population: 1248, morale: 0.8, powerKw: 412.5, waterLitersPerDay: 900, births: 2 } },
    }));
    artifact.decisions = [{ time: 2043, choice: 'Mine ice' }];
    const record = { runId: 'fixture-run-1-leader-1', actorName: 'Aria Chen', actorArchetype: 'The Visionary', createdAt: '2026-12-08T09:14:00.000Z', scenarioId: 'mars-genesis' };
    await page.route(url => url.pathname === '/api/v1/runs/fixture-run-1-leader-1', route => route.fulfill({ json: { record, artifact } }));
    for (const size of [WIDE, PHONE]) {
      await open(page, RUNS, size, 'light', '&runId=fixture-run-1');
      const run = runPanel(page);
      await expect(run.locator('dt').filter({ hasText: 'Water' }).first()).toHaveText('Water');
      await page.screenshot({ path: `test-pictures/library-runs-table/record-${size.width}-light.png` });
      const report = run.getByRole('region', { name: 'Report', exact: true });
      const turn = report.locator('article');
      await expect(turn).toHaveCount(2);
      await expect(turn.nth(0).locator('header')).toHaveText('Turn 1 · Year 2043', { useInnerText: true });
      await expect(turn.nth(1).locator('header')).toHaveText('Turn 2 · Year 2051', { useInnerText: true });
      // Labels and units are the scenario's, for measures its header does not show too; births is the engine's own count.
      await expect(turn.nth(0).locator('dl > div')).toHaveText(
        ['Population 1,248', 'Morale 80%', 'Power 412.5 kW', 'Water 900 L/day', 'Births 2'], { useInnerText: true });
      await expect(report).not.toContainText(/[{}"]/);
      const smallest = await report.evaluate(region => {
        const walk = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
        let least = Infinity;
        while (walk.nextNode()) if (walk.currentNode.textContent?.trim()) least = Math.min(least, parseFloat(getComputedStyle(walk.currentNode.parentElement!).fontSize));
        return least;
      });
      expect(smallest, `${size.width} px: the report's smallest words`).toBeGreaterThanOrEqual(15);
      expect(await report.evaluate(region => region.scrollWidth - region.clientWidth), `${size.width} px`).toBeLessThanOrEqual(0);
      // The tabs name the leader; the line under them says the archetype alone.
      await expect(run.getByRole('tab', { name: 'Aria Chen' })).toBeVisible();
      await expect(run.getByTestId('library-run-leader-line')).toHaveText('The Visionary');
      await expect(run.getByTestId('library-run-leader').getByText('Aria Chen')).toHaveCount(0);
    }
  });
});

test.describe('the table\'s headers while it scrolls', () => {
  /** Scrolls the table half way and reads where its headers stand: at the tab's own top edge, with nothing of a row over them. */
  async function headersAtTheTop(page: Page, label: string): Promise<void> {
    const seen = await panel(page).locator('[data-view="table"]').evaluate(tab => {
      tab.scrollTop = Math.round((tab.scrollHeight - tab.clientHeight) / 2);
      const edge = tab.getBoundingClientRect().top;
      const head = tab.querySelector('thead th:nth-child(2)')!.getBoundingClientRect();
      return { scrolled: tab.scrollTop, strip: head.top - edge, head: Boolean(document.elementFromPoint(head.left + 16, edge + 4)?.closest('thead')) };
    });
    expect(seen.scrolled, `${label}: the table scrolled`).toBeGreaterThan(40);
    expect(Math.abs(seen.strip), `${label}: room over the headers, where a row would show`).toBeLessThanOrEqual(1);
    expect(seen.head, `${label}: the headers are what stands at the tab's top edge`).toBe(true);
  }

  test('no row shows above them, at 1440 and 768 px, and under the saved-run and verdict lines shown, minimized and closed', async ({ page, request }) => {
    for (const width of [1440, 768]) {
      await open(page, RUNS, { width, height: 800 }, 'light', '&view=table');
      await expect(rows(page)).toHaveCount(16);
      await headersAtTheTop(page, `${width} px, no line over it`);
    }
    const { examples } = await (await request.get(`${MANY}/sessions/examples`)).json() as { examples: Array<{ id: string }> };
    await open(page, MANY, WIDE, 'light', `&view=table&page=7&replay=${encodeURIComponent(examples[0]!.id)}`);
    await expect(rows(page)).toHaveCount(24);
    const verdict = page.getByRole('status', { name: 'Simulation verdict' });
    await expect(page.getByRole('region', { name: 'Run', exact: true })).toBeVisible();
    await expect(verdict).toBeVisible();
    await headersAtTheTop(page, 'both lines shown');
    const line = page.getByRole('region', { name: 'Run', exact: true });
    await page.getByRole('button', { name: 'Minimize replay banner' }).click();
    await expect(line).toHaveCount(0);
    await headersAtTheTop(page, 'the saved-run line minimized');
    await page.getByRole('button', { name: 'Open run actions menu', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Show the replay line', exact: true }).click();
    await page.getByRole('button', { name: 'Close replay banner' }).click();
    await expect(line).toHaveCount(0);
    await headersAtTheTop(page, 'the saved-run line closed');
    await verdict.getByRole('button', { name: 'Dismiss verdict banner' }).click();
    await expect(verdict).toHaveCount(0);
    await headersAtTheTop(page, 'both lines closed');
  });
});

test.describe('what the open run says of a file or a colony that is not there', () => {
  test('feature 9: a file the server could not read says it did not load, and Retry reads it; a file removed says it is not kept, with no Retry', async ({ page }) => {
    const record = { runId: 'fixture-run-2-leader-1', actorName: 'Aria Chen', createdAt: '2026-12-07T21:40:00.000Z', scenarioId: 'mars-genesis' };
    const artifact = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8')) as Record<string, unknown>;
    let answer: { status: number; json: Record<string, unknown> } = { status: 410, json: { error: 'artifact_unreadable', record } };
    await page.route(url => url.pathname === '/api/v1/runs/fixture-run-2-leader-1', route => route.fulfill(answer));
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-2');
    const run = runPanel(page);
    await expect(run.getByText('This run\u2019s file did not load.')).toBeVisible();
    await expect(run.getByTestId('library-run-file-not-kept')).toHaveCount(0);
    answer = { status: 200, json: { record, artifact } };
    await run.getByRole('button', { name: 'Retry' }).click();
    await expect(run.getByTestId('library-run-leader')).toBeVisible();
    await expect(run.getByText(/did not load/)).toHaveCount(0);
    // The file read whole: its leader's record and report, and no word that it is not kept.
    await expect(run.getByTestId('library-run-file-not-kept')).toHaveCount(0);
    await expect(run.getByRole('region', { name: 'Report', exact: true })).toBeVisible();
    // The same error where nothing is at the path: the record stays, and no Retry is offered for what is gone.
    answer = { status: 410, json: { error: 'artifact_unreadable', missing: true, record } };
    await page.reload();
    await expect(run.getByTestId('library-run-file-not-kept')).toHaveText('This leader\u2019s file and report are not kept on this server.');
    await expect(run.getByText(/did not load/)).toHaveCount(0);
    await expect(run.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  });

  test('a chosen leader the replay does not hold keeps their place empty, and the other keeps theirs', async ({ page, request }) => {
    // The run of 12 leaders with a replay of two: the example's, its leaders renamed.
    const { examples } = await (await request.get(`${RUNS}/sessions/examples`)).json() as { examples: Array<{ id: string }> };
    const frames = await (await request.get(`${RUNS}/sessions/${encodeURIComponent(examples[0]!.id)}/replay`)).text();
    let leaders = ['Someone Else', 'Leader 2'];
    await page.route(url => url.pathname === '/sessions/partial-replay/replay', route => route.fulfill({
      contentType: 'text/event-stream', body: frames.replaceAll('Aria Chen', leaders[0]!).replaceAll('Dietrich Voss', leaders[1]!),
    }));
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', async route => {
      const listed = await (await route.fetch()).json() as { runs: Array<Record<string, unknown>> };
      for (const run of listed.runs) if (run.runKey === 'fixture-run-3') run.sessionId = 'partial-replay';
      await route.fulfill({ json: listed });
    });
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-3');
    const run = runPanel(page);
    // Sarah Lindgren is First and Leader 2 is Second: Leader 2's colony stands second, in the second's colours.
    const field = run.getByTestId('watch-grid-panel');
    await expect(field).toHaveCount(1);
    await expect(field).toHaveAttribute('data-place', '2');
    await expect(field).toContainText('Leader 2');
    const empty = run.locator('[data-colony-absent]');
    await expect(empty).toHaveAttribute('data-place', '1');
    await expect(empty).toContainText('Sarah Lindgren');
    await expect(empty).toContainText('This leader\u2019s colony is not in this run\u2019s replay.');
    expect((await empty.boundingBox())!.x, 'the empty place is the first one').toBeLessThan((await field.boundingBox())!.x);
    // The first in the replay and the second not: the places the other way round.
    leaders = ['Sarah Lindgren', 'Someone Else'];
    await page.reload();
    // While the replay plays in, the place it leaves empty can still be drawn: what follows reads the page once it is in.
    await expect(field).toHaveCount(1);
    await expect(field).toHaveAttribute('data-place', '1');
    await expect(empty).toHaveAttribute('data-place', '2');
    await expect(empty).toContainText('Leader 2');
    expect((await empty.boundingBox())!.x, 'the empty place is the second one').toBeGreaterThan((await field.boundingBox())!.x);
    // Both in the replay: two fields, as before.
    leaders = ['Sarah Lindgren', 'Leader 2'];
    await page.reload();
    await expect(field).toHaveCount(2);
    await expect(empty).toHaveCount(0);
  });
});

/** A run kept in this browser, as the history ring stores it, with the fields a test names. */
async function keepEntry(page: Page, entry: Record<string, unknown>): Promise<void> {
  await page.addInitScript(fields => {
    window.localStorage.setItem('paracosm-local-history-v2', JSON.stringify([{
      id: 1765185240000, createdAt: '2026-12-08T09:20:00.000Z', scenarioShortName: 'mars', results: [], verdict: null,
      events: [{ type: 'turn_start', leader: 'Aria Chen', data: { turn: 1, time: 2035, title: 'Landfall' } }],
      summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 1, eventCount: 1 },
      ...fields,
    }]));
  }, entry);
}

test.describe('a run open while the list changes, and the rows the browser keeps', () => {
  test('feature 12: a kept run whose server answer did not come says so with Retry, and Retry joins it to its row', async ({ page }) => {
    let failing = true;
    await page.route(url => url.pathname === '/api/v1/runs/held',
      route => failing ? route.fulfill({ status: 500, json: { error: 'unavailable' } }) : route.fallback());
    await keepEntry(page, { runKey: 'launch-fixture-run-1' });
    await open(page, RUNS, WIDE, 'light');
    const note = panel(page).locator('[data-load-problem]').filter({ hasText: 'Kept in this browser. The server’s list did not load.' });
    await expect(note).toBeVisible();
    await expect(keptRows(page)).toHaveCount(1);
    failing = false;
    await note.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(keptRows(page)).toHaveCount(0);
    await expect(note).toHaveCount(0);
  });

  test('feature 9: an open run stays open while a search takes its row off the list', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    const title = runPanel(page).getByRole('heading', { level: 3 });
    await expect(title).toHaveText('Mars Genesis, Aria Chen and Dietrich Voss');
    await panel(page).getByLabel(/^Search runs/).fill('lunar');
    await expect(runsTable(page).locator('tbody tr')).toHaveCount(2);
    await expect(title).toHaveText('Mars Genesis, Aria Chen and Dietrich Voss');
    await expect(runPanel(page).getByText('This run is not on this server.')).toHaveCount(0);
  });

  test('feature 9: a link to a run the list does not hold opens it whole, also by one of its leader records', async ({ page }) => {
    for (const runId of ['fixture-run-1', 'fixture-run-1-leader-2']) {
      await open(page, RUNS, WIDE, 'dark', `&q=lunar&runId=${runId}`);
      await expect(runsTable(page).locator('tbody tr')).toHaveCount(2);
      await expect(runPanel(page).getByRole('heading', { level: 3 })).toHaveText('Mars Genesis, Aria Chen and Dietrich Voss');
      const leaders = runPanel(page).getByRole('tablist', { name: 'Leaders' });
      await expect(leaders.getByRole('tab')).toHaveText(['Aria Chen', 'Dietrich Voss']);
      // A leader's record opens on that leader.
      await expect(leaders.getByRole('tab', { selected: true })).toHaveText(runId.endsWith('-2') ? 'Dietrich Voss' : 'Aria Chen');
    }
  });

  test('feature 9: a link whose run could not be read says so with Retry, and Retry opens it', async ({ page }) => {
    let failing = true;
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.has('runKey'),
      route => failing ? route.fulfill({ status: 500, json: { error: 'unavailable' } }) : route.fallback());
    await open(page, RUNS, WIDE, 'light', '&q=lunar&runId=fixture-run-1');
    const problem = panel(page).locator('[data-load-problem]').filter({ hasText: 'This run did not load.' });
    await expect(problem).toBeVisible();
    await expect(runPanel(page)).toHaveCount(0);
    failing = false;
    await problem.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(runPanel(page).getByRole('heading', { level: 3 })).toHaveText('Mars Genesis, Aria Chen and Dietrich Voss');
  });

  test('feature 9: a run off the list whose replay was linked since opens with its Watch', async ({ page }) => {
    // The list answers the run without its replay; the lookup a filter
    // brings about, once the row is off the list, answers it linked.
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.has('runKey'), async route => {
      const answer = await route.fetch();
      const body = await answer.json() as { runs: Array<Record<string, unknown>> };
      await route.fulfill({ status: answer.status(), json: { ...body, runs: body.runs.map(run => ({ ...run, sessionId: 'linked-since' })) } });
    });
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    await expect(runPanel(page).getByRole('button', { name: 'Watch', exact: true })).toBeDisabled();
    await panel(page).getByLabel(/^Search runs/).fill('lunar');
    await expect(runPanel(page).getByRole('link', { name: 'Watch', exact: true })).toHaveAttribute('href', /replay=linked-since/);
  });

  test('Escape with no run open leaves focus where it is', async ({ page }) => {
    // The table view, where no run opens by itself.
    await open(page, RUNS, WIDE, 'light', '&view=table');
    await expect(rows(page).first()).toBeVisible();
    const table = panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' });
    await table.focus();
    await page.keyboard.press('Escape');
    await expect(table).toBeFocused();
  });

  test('feature 12: a search that matches a kept run\'s third leader lists it, with no line that nothing matches', async ({ page }) => {
    await keepEntry(page, { summary: { actorNames: ['Aria Chen', 'Dietrich Voss', 'Wen Li'], turnCount: 1, eventCount: 1 } });
    await open(page, RUNS, WIDE, 'light', '&q=Wen%20Li');
    await expect(keptRows(page)).toHaveCount(1);
    await expect(runsTable(page)).toHaveCount(0);
    await expect(panel(page).getByText(/^No runs? (match|was made)/)).toHaveCount(0);
  });

  test('feature 12: a copy of a replay the visitor\'s list does not hold is a run kept in this browser', async ({ page }) => {
    await keepEntry(page, { replayId: 'a-replay-someone-shared' });
    await open(page, RUNS, WIDE, 'dark');
    await expect(keptRows(page)).toHaveCount(1);
  });

  test('feature 2: a link to an example opens it while this browser keeps a run of its own', async ({ page, request }) => {
    const answer = await request.get(`${EXAMPLES}/sessions/examples`);
    // A release can bring another example: no cache in front of the server holds the list for longer than five minutes.
    expect(answer.headers()['cache-control']).toBe('public, max-age=0, s-maxage=300');
    const { examples } = await answer.json() as { examples: Array<{ id: string }> };
    expect(examples).toHaveLength(1);
    await keepEntry(page, {});
    await open(page, EXAMPLES, WIDE, 'light', `&runId=example:${examples[0]!.id}`);
    await expect(keptRows(page)).toHaveCount(1);
    await expect(runPanel(page)).toHaveAttribute('data-kind', 'example');
    await expect(runPanel(page).getByRole('heading', { level: 3 })).toHaveText('B Engineers Mars into Prosperity');
  });

  test('feature 9: near 1,100 px a run is beside the list exactly when the list is drawn', async ({ page }) => {
    for (const width of [1100, 1120, 1160, 1200]) {
      await open(page, RUNS, { width, height: 900 }, 'light');
      await rows(page).first().click();
      await expect(runPanel(page)).toBeVisible();
      const listDrawn = await runsTable(page).count() === 1;
      const back = runPanel(page).getByRole('button', { name: 'Runs' });
      await expect(back).toHaveCount(listDrawn ? 0 : 1);
      if (listDrawn) {
        const list = (await runsTable(page).boundingBox())!;
        const panelBox = (await runPanel(page).boundingBox())!;
        expect(list.x + list.width, `${width} px`).toBeLessThanOrEqual(panelBox.x + 1);
      }
    }
  });
});

const MANY = 'http://127.0.0.1:3498';
const pager = (page: Page) => panel(page).getByRole('navigation', { name: 'Pages' });
const param = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);
/** The browser's day: 8 Dec 2026, midday in London. */
async function onEighthOfDecember(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date('2026-12-08T12:00:00.000Z'));
}

test.describe('sort from the column headers', () => {
  test('feature 3, QA 1 to 3: a header sorts descending, then ascending, and the address keeps it through a reload and the back key', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light', '&view=table');
    const cost = runsTable(page).getByRole('columnheader', { name: 'Cost' });
    await cost.getByRole('button').click();
    await expect(part(rows(page).first(), 'cost')).toHaveText('$6.20');
    expect([param(page, 'sortBy'), param(page, 'sortOrder')]).toEqual(['cost', 'desc']);
    await expect(cost).toHaveAttribute('aria-sort', 'descending');
    await expect(cost.getByRole('button')).toBeFocused();
    await cost.getByRole('button').click();
    await expect(part(rows(page).first(), 'cost')).toHaveText('$0.02');
    expect(param(page, 'sortOrder')).toBe('asc');
    await expect(cost).toHaveAttribute('aria-sort', 'ascending');
    await page.reload();
    await expect(part(rows(page).first(), 'cost')).toHaveText('$0.02');
    await page.goBack();
    await expect.poll(() => param(page, 'sortOrder')).toBe('desc');
    await expect(part(rows(page).first(), 'cost')).toHaveText('$6.20');
  });

  test('the Run time header sorts both ways on the server, and the address keeps it', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark', '&view=table');
    const runTime = runsTable(page).getByRole('columnheader', { name: 'Run time' });
    await runTime.getByRole('button').click();
    await expect(runTime).toHaveAttribute('aria-sort', 'descending');
    expect([param(page, 'sortBy'), param(page, 'sortOrder')]).toEqual(['runtime', 'desc']);
    // The fixture's longest runs take 6 min 36 s, its shortest 6 min 30 s.
    await expect(part(rows(page).first(), 'runtime')).toHaveText('6 min 36 s');
    await runTime.getByRole('button').click();
    await expect(runTime).toHaveAttribute('aria-sort', 'ascending');
    expect(param(page, 'sortOrder')).toBe('asc');
    await expect(part(rows(page).first(), 'runtime')).toHaveText('6 min 30 s');
    await page.reload();
    await expect(part(rows(page).first(), 'runtime')).toHaveText('6 min 30 s');
  });

  test('feature 3: the group of runs kept in this browser sorts from its headers too', async ({ page }) => {
    await keepInBrowser(page);
    await open(page, RUNS, WIDE, 'light', '&view=table');
    const kept = panel(page).getByRole('region', { name: 'Kept in this browser only', exact: true });
    const cost = kept.getByRole('columnheader', { name: 'Cost' });
    await expect(cost).toHaveAttribute('aria-sort', 'none');
    await cost.getByRole('button').click();
    expect([param(page, 'sortBy'), param(page, 'sortOrder')]).toEqual(['cost', 'desc']);
    await expect(cost).toHaveAttribute('aria-sort', 'descending');
    await expect(runsTable(page).getByRole('columnheader', { name: 'Cost' })).toHaveAttribute('aria-sort', 'descending');
  });

  test('feature 1: while the runs load again, the outlined header\'s keys take no focus', async ({ page }) => {
    // The list's first read fails and draws the page; its Retry never answers.
    let reads = 0;
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', route => {
      reads += 1;
      return reads === 1 ? route.fulfill({ status: 500, body: '{}' }) : new Promise<void>(() => undefined);
    });
    await open(page, RUNS, WIDE, 'light', '&view=table');
    await panel(page).locator('[data-load-problem]').filter({ hasText: 'Your runs did not load.' }).getByRole('button', { name: 'Retry', exact: true }).click();
    const placeholder = panel(page).getByTestId('library-table-placeholder');
    await expect(placeholder.locator('thead button')).toHaveCount(7);
    const focused = await placeholder.locator('thead button').evaluateAll(keys => keys.map(key => {
      (key as HTMLElement).focus();
      return document.activeElement === key;
    }));
    expect(focused).toEqual([false, false, false, false, false, false, false]);
  });

  test('feature 3, QA 5: on a phone Sort by is in the Filters sheet', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light');
    await panel(page).getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    const sortBy = sheet.getByRole('group', { name: 'Sort by' });
    await sortBy.getByRole('button', { name: /^Cost/ }).click();
    await sortBy.getByRole('button', { name: /^Cost/ }).click();
    await expect(sortBy.getByRole('button', { name: 'Cost, lowest first' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(panel(page).getByText('Cost, lowest first', { exact: true })).toBeVisible();
    await expect(part(rows(page).first(), 'cost')).toContainText('$0.02');
  });

  test('feature 3, QA 6: a column the list does not sort by reads as the date, and the address says so', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light', '&sortBy=artifactPath');
    await expect(rows(page).first()).toHaveAccessibleName(/8 December 2026/);
    await expect.poll(() => param(page, 'sortBy')).toBe('date');
  });
});

test.describe('the date range', () => {
  test('feature 4, QA 1 and 6: 7 days holds the six runs of 2 to 8 December, the figures follow, and a reload keeps it', async ({ page }) => {
    await onEighthOfDecember(page);
    await open(page, RUNS, WIDE, 'light');
    await panel(page).getByRole('button', { name: /^Date range/ }).click();
    await page.getByRole('dialog', { name: 'Date range' }).getByRole('radio', { name: '7 days' }).click();
    await expect(rows(page)).toHaveCount(6);
    await expect(figures(page).locator('p')).toHaveText(['6 runs', '$4.22 spent', '$0.70 a run', '39 min run time'], { useInnerText: true });
    expect(param(page, 'range')).toBe('7d');
    await page.reload();
    await expect(rows(page)).toHaveCount(6);
    await expect(panel(page).getByRole('button', { name: 'Date range, 7 days' })).toBeVisible();
  });

  test('feature 4, QA 2: a custom range of two days holds their runs, and the address keeps its days', async ({ page }) => {
    await onEighthOfDecember(page);
    await open(page, RUNS, WIDE, 'dark');
    await panel(page).getByRole('button', { name: /^Date range/ }).click();
    const popover = page.getByRole('dialog', { name: 'Date range' });
    await popover.getByRole('radio', { name: 'Custom' }).click();
    await popover.getByLabel('From').fill('2026-11-28');
    await popover.getByLabel('To').fill('2026-11-30');
    await popover.getByRole('button', { name: 'Apply' }).click();
    await expect(rows(page)).toHaveCount(2);
    await expect(panel(page).getByRole('button', { name: 'Date range, 28 Nov to 30 Nov 2026' })).toBeVisible();
    expect([param(page, 'from'), param(page, 'to')]).toEqual(['2026-11-28', '2026-11-30']);
  });

  test('feature 4, QA 3: the popover closes by Escape, a press outside and Close, and focus returns to its key', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    const key = panel(page).getByRole('button', { name: /^Date range/ });
    const popover = page.getByRole('dialog', { name: 'Date range' });
    await key.click();
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await expect(key).toBeFocused();
    await key.click();
    await page.mouse.click(5, 300);
    await expect(popover).toHaveCount(0);
    await expect(key).toBeFocused();
    await key.click();
    await popover.getByRole('button', { name: 'Close' }).click();
    await expect(popover).toHaveCount(0);
    await expect(key).toBeFocused();
  });

  test('feature 4: the arrow keys check a preset without applying it, never move to a run row, and Enter applies it', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await expect(rows(page)).toHaveCount(16);
    const key = panel(page).getByRole('button', { name: /^Date range/ });
    const popover = page.getByRole('dialog', { name: 'Date range' });
    const radio = (name: string) => popover.getByRole('radio', { name, exact: true });
    await key.focus();
    await page.keyboard.press('ArrowDown');
    await expect(popover).toBeVisible();
    await expect(key).toBeFocused();
    // The checked preset (All) is the group's one Tab stop.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(radio('All')).toBeFocused();
    for (const [press, name] of [['ArrowDown', 'Custom'], ['ArrowDown', 'Today'], ['ArrowRight', '7 days'], ['ArrowUp', 'Today'], ['ArrowLeft', 'Custom'], ['Home', 'Today'], ['End', 'Custom'], ['ArrowUp', 'All']] as const) {
      await page.keyboard.press(press);
      await expect(radio(name), press).toBeFocused();
      await expect(radio(name), press).toHaveAttribute('aria-checked', 'true');
      await expect(popover.getByRole('radio', { checked: true }), press).toHaveCount(1);
    }
    // Nothing is applied by the arrows: the list and the address stay.
    await page.keyboard.press('Home');
    await expect(radio('Today')).toHaveAttribute('aria-checked', 'true');
    await expect(popover).toBeVisible();
    expect(param(page, 'range')).toBeNull();
    await expect(rows(page)).toHaveCount(16);
    await page.keyboard.press('Enter');
    await expect(popover).toHaveCount(0);
    await expect.poll(() => param(page, 'range')).toBe('today');
    await key.click();
    await expect(radio('Today')).toHaveAttribute('aria-checked', 'true');
    await radio('Custom').click();
    await expect(popover.getByRole('radio', { checked: true })).toHaveCount(1);
    await expect(radio('Custom')).toHaveAttribute('aria-checked', 'true');
    // The scenario list moves the same way, Up and Down.
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await panel(page).getByRole('button', { name: /^All scenarios/ }).click();
    const list = page.getByRole('listbox', { name: 'Scenario' });
    await list.getByRole('option').first().focus();
    await page.keyboard.press('ArrowDown');
    await expect(list.getByRole('option').nth(1)).toBeFocused();
  });

  test('feature 4: the arrow keys on the range\'s Apply and on a popover\'s Close stay in the popover and reach no run', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await expect(rows(page)).toHaveCount(16);
    const key = panel(page).getByRole('button', { name: /^Date range/ });
    const popover = page.getByRole('dialog', { name: 'Date range' });
    await key.click();
    await popover.getByRole('radio', { name: 'Custom', exact: true }).click();
    await popover.getByLabel('From').fill('2026-12-02');
    await popover.getByLabel('To').fill('2026-12-08');
    for (const target of [popover.getByRole('button', { name: 'Apply', exact: true }), popover.getByRole('button', { name: 'Close', exact: true })]) {
      await target.focus();
      for (const press of ['ArrowDown', 'ArrowUp', 'ArrowDown']) {
        await page.keyboard.press(press);
        await expect(target, press).toBeFocused();
        await expect(popover, press).toBeVisible();
      }
    }
    expect(param(page, 'range')).toBeNull();
    await page.keyboard.press('Escape');
    await expect(key).toBeFocused();
    // The scenario list's Close holds them too.
    await panel(page).getByRole('button', { name: /^All scenarios/ }).click();
    const listClose = page.getByRole('dialog', { name: 'Scenario', exact: true }).getByRole('button', { name: 'Close', exact: true });
    await listClose.focus();
    await page.keyboard.press('ArrowDown');
    await expect(listClose).toBeFocused();
  });

  test('feature 4, QA 4 and 5: a range with no run says so, Show all runs returns them, and the sheet lists eight presets 48 px tall', async ({ page }) => {
    for (const width of [390, 320]) {
      const p = await pageFor(page, width === 390 ? 'light' : 'dark');
      // 10 December: the fixture's newest run is on the 8th, so Today holds none.
      await p.clock.setFixedTime(new Date('2026-12-10T12:00:00.000Z'));
      await open(p, RUNS, { width, height: 800 }, width === 390 ? 'light' : 'dark', '');
      await panel(p).getByRole('button', { name: /^Filters/ }).click();
      const sheet = p.getByRole('dialog', { name: 'Filters' });
      const presets = sheet.getByRole('radiogroup', { name: 'Date range' }).getByRole('radio');
      await expect(presets).toHaveCount(8);
      // Heights to the pixel: a line laid out at 48 px can measure 47.99997.
      for (const height of await presets.evaluateAll(lines => lines.map(line => line.getBoundingClientRect().height))) expect(Math.round(height)).toBeGreaterThanOrEqual(48);
      await presets.filter({ hasText: 'Today' }).click();
      await sheet.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(panel(p).getByText('No run was made in this range.')).toBeVisible();
      await panel(p).getByRole('button', { name: 'Show all runs' }).click();
      await expect(rows(p)).toHaveCount(16);
    }
  });
});

test.describe('search and the scenario filter', () => {
  test('feature 5, QA 1 to 3: a search narrows the list, a search with no match says so, and a scenario narrows it', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    const search = panel(page).getByRole('searchbox', { name: /^Search runs/ });
    await search.fill('lunar');
    await expect(rows(page)).toHaveCount(2);
    for (const name of await rows(page).locator('[data-cell="scenario"]').allInnerTexts()) expect(name).toBe('Lunar Outpost');
    expect(param(page, 'q')).toBe('lunar');
    await search.fill('voss 2025');
    await expect(panel(page).getByText('No run matches “voss 2025”.')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Clear search' }).click();
    await expect(rows(page)).toHaveCount(16);
    const scenario = panel(page).getByRole('button', { name: /^All scenarios/ });
    await scenario.click();
    const mars = page.getByRole('listbox', { name: 'Scenario' }).getByRole('option', { name: /^Mars Genesis, \d+$/ });
    const count = Number(/(\d+)\s*$/.exec(await mars.innerText())![1]);
    expect(count).toBeGreaterThan(0);
    await mars.click();
    await expect(panel(page).getByRole('button', { name: /^Mars Genesis/ })).toBeVisible();
    // Once the list has answered: as many rows of the server's list as the count says, each a Mars Genesis run.
    await expect(runsTable(page).locator('tbody tr[data-run-card] [data-cell="scenario"]')).toHaveText(Array.from({ length: count }, () => 'Mars Genesis'));
  });

  test('feature 5, QA 4 and 6: an old link\'s kind shows with Remove, and Cmd K puts focus in the search', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark', '&mode=turn-loop');
    await expect(panel(page).getByText('Kind: turn-loop')).toBeVisible();
    await page.locator('body').press('Meta+k');
    await expect(panel(page).getByRole('searchbox', { name: /^Search runs/ })).toBeFocused();
    await panel(page).getByRole('button', { name: 'Remove' }).click();
    await expect(panel(page).getByText('Kind: turn-loop')).toHaveCount(0);
    expect(param(page, 'mode')).toBeNull();
  });

  test('feature 5: the scenario list and Sort by close by their Close key too, and focus returns to their key', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    const scenario = panel(page).getByRole('button', { name: /^All scenarios/ });
    await scenario.click();
    const list = page.getByRole('dialog', { name: 'Scenario', exact: true });
    await list.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(list).toHaveCount(0);
    await expect(scenario).toBeFocused();
    // Sort by stands in the list's controls, reading the order it holds.
    await rows(page).first().click();
    await expect(runPanel(page)).toBeVisible();
    const sortKey = panel(page).getByRole('button', { name: /^Sort by/ });
    await expect(sortKey).toHaveText(/^Newest first/);
    await sortKey.click();
    const sortBy = page.getByRole('dialog', { name: 'Sort by', exact: true });
    await sortBy.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sortBy).toHaveCount(0);
    await expect(sortKey).toBeFocused();
  });

  test('feature 5: Example runs whose read waits past the stall time say so, with Retry', async ({ page }) => {
    await page.route(url => url.pathname === '/sessions/examples', () => new Promise<void>(() => undefined));
    await open(page, RUNS, WIDE, 'light', '&scenario=example-runs');
    await expect(panel(page).getByText('The example runs are taking longer than usual.')).toBeVisible({ timeout: 25_000 });
    await expect(panel(page).getByRole('button', { name: 'Retry' }).first()).toBeVisible();
  });

  test('feature 5: Example runs whose Retry waits past the stall time say so again, with Retry', async ({ page }) => {
    // The examples are read once a visit; a read again comes from Retry.
    let reads = 0;
    await page.route(url => url.pathname === '/sessions/examples', route => {
      reads += 1;
      return reads === 1 ? route.fulfill({ status: 500, body: '{}' }) : new Promise<void>(() => undefined);
    });
    await open(page, RUNS, WIDE, 'light', '&scenario=example-runs');
    await expect(panel(page).getByText('The example runs did not load.')).toBeVisible();
    await panel(page).getByRole('button', { name: 'Retry' }).first().click();
    await expect.poll(() => reads).toBeGreaterThanOrEqual(2);
    await expect(panel(page).getByText('The example runs are taking longer than usual.')).toBeVisible({ timeout: 25_000 });
    await expect(panel(page).getByRole('button', { name: 'Retry' }).first()).toBeVisible();
  });

  test('feature 5, QA 5: the control row is one row from 320 to 768 px, every control 44 px tall', async ({ page }) => {
    for (const width of [320, 360, 390, 430, 480, 768]) {
      await open(page, RUNS, { width, height: 800 }, width % 2 ? 'dark' : 'light');
      const controls = panel(page).locator('[class*="row"] > *').filter({ has: page.locator('input, button') });
      await expect(panel(page).getByRole('searchbox', { name: /^Search runs/ })).toBeVisible();
      const boxes = await panel(page).getByRole('searchbox', { name: /^Search runs/ }).evaluate(field => {
        const row = field.closest('[class*="row"]')!;
        return Array.from(row.querySelectorAll('input, button')).filter(el => (el as HTMLElement).offsetParent !== null)
          .map(el => { const b = el.getBoundingClientRect(); return { top: Math.round(b.top), height: Math.round(b.height), font: parseFloat(getComputedStyle(el).fontSize) }; });
      });
      void controls;
      expect(new Set(boxes.map(box => box.top)).size, `${width} px: one row`).toBe(1);
      for (const box of boxes) {
        expect(box.height, `${width} px`).toBeGreaterThanOrEqual(44);
        expect(box.font, `${width} px`).toBeGreaterThanOrEqual(15);
      }
    }
  });
});

test.describe('the pager', () => {
  test('feature 6, QA 1, 2 and 5: Next, a jump and the back key move the list, the address and the page line together', async ({ page }) => {
    await open(page, MANY, { width: 1280, height: 800 }, 'light');
    await expect(pager(page).getByText('Page 1 of 52', { exact: true })).toBeVisible();
    await pager(page).getByRole('button', { name: 'Next page' }).click();
    await expect(pager(page).getByText('Page 2 of 52', { exact: true })).toBeVisible();
    expect(param(page, 'page')).toBe('2');
    await expect(rows(page).first()).toHaveAttribute('data-run-key', 'many-25');
    await pager(page).getByRole('textbox', { name: 'Page number' }).fill('7');
    await pager(page).getByRole('textbox', { name: 'Page number' }).press('Enter');
    await expect(pager(page).getByText('Page 7 of 52', { exact: true })).toBeVisible();
    await expect(rows(page).first()).toHaveAttribute('data-run-key', 'many-145');
    await expect(rows(page).last()).toHaveAttribute('data-run-key', 'many-168');
    await expect(pager(page).getByRole('button', { name: 'Page 7' })).toHaveAttribute('aria-current', 'page');
    expect(param(page, 'page')).toBe('7');
    await page.reload();
    await expect(pager(page).getByText('Page 7 of 52', { exact: true })).toBeVisible();
    await page.goBack();
    await expect(pager(page).getByText('Page 2 of 52', { exact: true })).toBeVisible();
    expect(param(page, 'page')).toBe('2');
    await expect(rows(page).first()).toHaveAttribute('data-run-key', 'many-25');
  });

  test('feature 6: the back key returns to page 52 from a range of one page, and the page stays', async ({ page }) => {
    await onEighthOfDecember(page);
    await open(page, MANY, WIDE, 'light', '&page=52');
    await expect(pager(page).getByText('Page 52 of 52', { exact: true })).toBeVisible();
    // Today holds the ten runs of 8 December: one page.
    await panel(page).getByRole('button', { name: /^Date range/ }).click();
    await page.getByRole('dialog', { name: 'Date range' }).getByRole('radio', { name: 'Today' }).click();
    await expect(rows(page)).toHaveCount(10);
    await expect(pager(page)).toHaveCount(0);
    await page.goBack();
    await expect(rows(page).last()).toHaveAttribute('data-run-key', 'many-1248');
    await expect(pager(page).getByText('Page 52 of 52', { exact: true })).toBeVisible();
    expect(param(page, 'page')).toBe('52');
    await expect(panel(page).getByText('There is 1 page. Showing page 1.')).toHaveCount(0);
  });

  test('feature 6: while a new range\'s answer has not come, the pager offers no page of the list before', async ({ page }) => {
    await onEighthOfDecember(page);
    await open(page, MANY, WIDE, 'light');
    await expect(pager(page).getByText('Page 1 of 52', { exact: true })).toBeVisible();
    const held: { route?: Route } = {};
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run' && url.searchParams.has('createdFrom'),
      route => { held.route = route; });
    await panel(page).getByRole('button', { name: /^Date range/ }).click();
    await page.getByRole('dialog', { name: 'Date range' }).getByRole('radio', { name: 'Today' }).click();
    await expect.poll(() => held.route !== undefined).toBe(true);
    await expect(pager(page)).toHaveCount(0);
    await held.route!.fallback();
    // Today holds the ten runs of 8 December: one page, so no pager.
    await expect(rows(page)).toHaveCount(10);
    await expect(pager(page)).toHaveCount(0);
  });

  test('feature 6, QA 3 and 4: a page past the last goes to the last, and a word to the first, each said', async ({ page }) => {
    await open(page, MANY, PHONE, 'light');
    await pager(page).getByRole('textbox', { name: 'Page number' }).fill('99');
    await pager(page).getByRole('button', { name: 'Go' }).click();
    await expect(pager(page).getByText('There are 52 pages. Showing page 52.')).toBeVisible();
    await expect(pager(page).getByText('52 of 52', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 800 });
    await pager(page).getByRole('textbox', { name: 'Page number' }).fill('abc');
    await pager(page).getByRole('button', { name: 'Go' }).click();
    await expect(pager(page).getByText('Showing page 1.')).toBeVisible();
    await expect(pager(page).getByText('1 of 52', { exact: true })).toBeVisible();
  });

  test('feature 6, QA 6 and 7: Previous, the numbers and Next are one row at every width, numbers from 600 px; one page draws none', async ({ page }) => {
    // Numbered keys where the list is wider than a phone: none on a phone, all
    // at 1280 px and beside an open run. A list too narrow for the whole row
    // gives the Page field, Go and the page line a line of their own under the keys.
    for (const [width, numbers, openRun] of [[320, 0, false], [390, 0, false], [600, 1, false], [768, 1, false], [1280, 1, false], [1440, 1, true]] as const) {
      const p = await pageFor(page, width === 390 ? 'dark' : 'light');
      // At 1,280 px the table, where no run opens by itself; at 1,440 px the list, with a run pressed open.
      await open(p, MANY, { width, height: 800 }, width === 390 ? 'dark' : 'light', width === 1280 ? '&view=table' : '');
      await expect(pager(p)).toBeVisible();
      if (openRun) {
        await rows(p).first().click();
        await expect(runPanel(p)).toBeVisible();
      }
      const keyTops = await pager(p).locator('button:not([type="submit"])').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
      expect(new Set(keyTops).size, `${width} px: Previous, the numbers and Next on one row`).toBe(1);
      const jumpTops = await pager(p).locator('form').locator('button, input').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
      expect(new Set(jumpTops).size, `${width} px: the Page field and Go on one row`).toBe(1);
      // With the room for it, all of it is one row.
      if (width === 1280 || width <= 390) expect(jumpTops[0], `${width} px: one row`).toBe(keyTops[0]);
      await expect(pager(p).getByRole('button', { name: /^Previous p/ })).toBeVisible();
      await expect(pager(p).getByRole('button', { name: /^Next p/ })).toBeVisible();
      // Page 1 of 52 names the first page, the next and the last: all three from 600 px, none on a phone.
      const numbered = pager(p).getByRole('button', { name: /^Page \d+$/ });
      await expect(numbered, `${width} px`).toHaveCount(numbers === 0 ? 0 : 3);
      if (numbers !== 0) expect(await numbered.evaluateAll(keys => keys.map(key => key.getAttribute('aria-label'))), `${width} px`).toEqual(['Page 1', 'Page 2', 'Page 52']);
      // Every key, the field and the p line stand inside the list's width.
      const outside = await pager(p).evaluate(nav => {
        const box = nav.getBoundingClientRect();
        return [...nav.querySelectorAll<HTMLElement>('button, input, span')]
          .filter(el => el.getBoundingClientRect().width > 1)
          .filter(el => el.getBoundingClientRect().left < box.left - 1 || el.getBoundingClientRect().right > box.right + 1)
          .map(el => el.textContent || el.getAttribute('aria-label'));
      });
      expect(outside, `${width} px${openRun ? ', a run open' : ''}`).toEqual([]);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${width} px`).toBeLessThanOrEqual(0);
    }
    await open(page, RUNS, WIDE, 'light');
    await expect(rows(page)).toHaveCount(16);
    await expect(pager(page)).toHaveCount(0);
  });
});

test.describe('the list\'s state through links, the back key and the example runs', () => {
  test('feature 6: a link to a page past the last opens the last page, says so, and keeps it in the address', async ({ page }) => {
    await open(page, MANY, WIDE, 'light', '&page=60');
    await expect(pager(page).getByText('Page 52 of 52', { exact: true })).toBeVisible();
    await expect(panel(page).getByText('There are 52 pages. Showing page 52.')).toBeVisible();
    expect(param(page, 'page')).toBe('52');
  });

  test('feature 6: an old link\'s offset and limit open the page that holds its first run, the same after a reload', async ({ page }) => {
    await open(page, MANY, WIDE, 'dark', '&limit=50&offset=100');
    // Run 101 is on page 5 of 24 runs a page.
    await expect(pager(page).getByText('Page 5 of 52', { exact: true })).toBeVisible();
    expect(param(page, 'page')).toBe('5');
    expect(param(page, 'limit')).toBeNull();
    const first = await cells(page, 0);
    await page.reload();
    await expect(pager(page).getByText('Page 5 of 52', { exact: true })).toBeVisible();
    expect(await cells(page, 0)).toEqual(first);
  });

  test('feature 9: the back key closes a run opened after a search, with the list the address names', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light');
    await panel(page).getByLabel(/^Search runs/).fill('lunar');
    await expect(rows(page)).toHaveCount(2);
    await rows(page).first().click();
    await expect(runPanel(page)).toBeVisible();
    await page.goBack();
    await expect(runPanel(page)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(16);
  });

  test('feature 6: the back key restores the view with the list the address names', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await panel(page).getByLabel(/^Search runs/).fill('lunar');
    await expect(rows(page)).toHaveCount(2);
    await panel(page).getByRole('button', { name: 'Table', exact: true }).click();
    await expect.poll(() => param(page, 'view')).toBe('table');
    await page.goBack();
    await expect(panel(page).getByRole('button', { name: 'List', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveCount(16);
    expect(param(page, 'view')).toBeNull();
  });

  test('feature 4: on a phone the Filters sheet takes focus and Tab stays in it', async ({ page }) => {
    await open(page, RUNS, PHONE, 'dark');
    await panel(page).getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await expect(sheet.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect(await sheet.evaluate(box => box.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
    expect(await sheet.evaluate(box => box.contains(document.activeElement))).toBe(true);
  });

  test('feature 4: keys pressed in the Filters sheet stay in it: / and Cmd or Ctrl+K leave the search alone, and the arrows and j reach no run', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light');
    await expect(rows(page).first()).toBeVisible();
    await panel(page).getByRole('button', { name: /^Filters/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters' });
    await expect(sheet.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    for (const press of ['/', 'Control+k', 'Meta+k', 'ArrowDown', 'ArrowUp', 'j']) {
      await page.keyboard.press(press);
      await expect(sheet, press).toBeVisible();
      expect(await sheet.evaluate(box => box.contains(document.activeElement)), press).toBe(true);
    }
    await expect(panel(page).getByRole('searchbox', { name: /^Search runs/ })).not.toBeFocused();
  });

  test('feature 5: Example runs lists the examples while the visitor\'s own list fails, with no figures, and a search narrows them', async ({ page }) => {
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', route => route.fulfill({ status: 500, body: '{}' }));
    await open(page, RUNS, WIDE, 'light', '&scenario=example-runs');
    await expect(exampleTable(page).locator('tbody tr')).toHaveCount(1);
    await expect(panel(page).getByText('Your runs did not load.')).toHaveCount(0);
    await expect(panel(page).getByRole('group', { name: 'Totals for the runs listed' })).toHaveCount(0);
    await panel(page).getByLabel(/^Search runs/).fill('lunar');
    await expect(panel(page).getByText('No run matches \u201clunar\u201d.')).toBeVisible();
  });
});

test.describe('issue 510, checks 2 and 3', () => {
  for (const look of ['light', 'dark'] as const) {
    for (const size of [WIDE, PHONE]) {
      test(`check 2: the figures are one line at 22 px or less and the list starts in the first 30 per cent, ${size.width} px, ${look}`, async ({ page }) => {
        await open(page, RUNS, size, look);
        await expect(rows(page).first()).toBeVisible();
        // At 1,440 px the newest run stands open beside the list, as the picture round drew it.
        if (size === WIDE) await expect(runPanel(page)).toBeVisible();
        const tab = (await panel(page).boundingBox())!;
        const first = (await rows(page).first().boundingBox())!;
        expect(first.y - tab.y, 'the first row is within the first 30 per cent of the tab').toBeLessThanOrEqual(tab.height * 0.3);
        const cells = await figures(page).locator('p').evaluateAll(ps => ps.map(p => ({
          top: Math.round(p.getBoundingClientRect().top),
          largest: Math.max(...Array.from(p.querySelectorAll('span')).filter(s => s.getClientRects().length > 0).map(s => parseFloat(getComputedStyle(s).fontSize))),
        })));
        expect(new Set(cells.map(cell => cell.top)).size).toBe(1);
        for (const cell of cells) expect(cell.largest).toBeLessThanOrEqual(22);
        // The figures stand inside the list's column, never under the open run.
        const strip = (await figures(page).boundingBox())!;
        const list = (await runsTable(page).boundingBox())!;
        expect(strip.x + strip.width).toBeLessThanOrEqual(list.x + list.width + 1);
        await open(page, EXAMPLES, size, look);
        await expect(exampleTable(page).locator('tbody tr').first()).toBeVisible();
        await exampleTable(page).locator('tbody tr').first().click();
        await expect(page.getByTestId('library-run-panel')).toBeVisible();
        await expect(page.getByTestId('library-run-panel').getByRole('heading', { level: 3 })).toHaveText('B Engineers Mars into Prosperity');
      });
    }
  }

  test('check 3: a header pressed twice sorts both ways, a preset filters, and the pager moves the list and the address together', async ({ page }) => {
    await onEighthOfDecember(page);
    await open(page, RUNS, WIDE, 'light', '&view=table');
    const turns = runsTable(page).getByRole('columnheader', { name: 'Turns' });
    await turns.getByRole('button').click();
    await expect(turns).toHaveAttribute('aria-sort', 'descending');
    expect(param(page, 'sortBy')).toBe('turns');
    await turns.getByRole('button').click();
    await expect(turns).toHaveAttribute('aria-sort', 'ascending');
    expect(param(page, 'sortOrder')).toBe('asc');
    await panel(page).getByRole('button', { name: /^Date range/ }).click();
    await page.getByRole('dialog', { name: 'Date range' }).getByRole('radio', { name: '30 days' }).click();
    expect(param(page, 'range')).toBe('30d');
    await expect(rows(page)).toHaveCount(16);
    // The list keeps the order and the range: the same rows in the same order.
    const tableKeys = await rows(page).evaluateAll(trs => trs.map(tr => tr.getAttribute('data-run-key')));
    await panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click();
    await expect.poll(() => rows(page).evaluateAll(trs => trs.map(tr => tr.getAttribute('data-run-key')))).toEqual(tableKeys);
    expect([param(page, 'sortBy'), param(page, 'sortOrder'), param(page, 'range')]).toEqual(['turns', 'asc', '30d']);
    await open(page, MANY, WIDE, 'light', '&view=table');
    await pager(page).getByRole('button', { name: 'Page 52' }).click();
    expect(param(page, 'page')).toBe('52');
    await expect(rows(page).last()).toHaveAttribute('data-run-key', 'many-1248');
    await pager(page).getByRole('button', { name: 'Previous page' }).click();
    expect(param(page, 'page')).toBe('51');
    await pager(page).getByRole('textbox', { name: 'Page number' }).fill('3');
    await pager(page).getByRole('button', { name: 'Go' }).click();
    expect(param(page, 'page')).toBe('3');
    await expect(rows(page).first()).toHaveAttribute('data-run-key', 'many-49');
  });
});

const DELETE_A = 'http://127.0.0.1:3496';
const DELETE_B = 'http://127.0.0.1:3497';

test.describe('delete a run', () => {
  // Each server's runs change as these tests delete them, so they run in order.
  test.describe.configure({ mode: 'serial', retries: 0 });

  test('feature 11, QA 1, 2, 7 and 9: the question names the run, opens on Keep it, closes three ways, and on a phone is a sheet', async ({ page }) => {
    await open(page, DELETE_A, WIDE, 'light');
    await rows(page).filter({ hasText: 'Stopped at turn 3' }).click();
    const panelKey = runPanel(page).getByRole('button', { name: 'Delete', exact: true });
    const question = page.getByRole('alertdialog', { name: 'Delete this run?' });
    for (const way of ['Escape', 'outside', 'Close'] as const) {
      await panelKey.click();
      await expect(question).toBeVisible();
      await expect(question).toContainText('Mars Genesis, 5 Dec 2026, Aria Chen and Dietrich Voss. Deleting removes its record, its file and its replay from this server and this browser. You keep any file you exported.');
      await expect(question).toContainText('Deleting removes the run for everyone who uses this server.');
      await expect(question.getByRole('button', { name: 'Keep it' })).toBeFocused();
      // The question's title is in the Library's reading face, as every heading of the tab is.
      await expect(question.getByRole('heading', { name: 'Delete this run?' })).toHaveCSS('font-family', /^"?Inter/);
      if (way === 'Escape') await page.keyboard.press('Escape');
      if (way === 'outside') {
        // The window's corner is the shared header's: the question's backdrop covers it.
        expect(await page.evaluate(() => document.elementFromPoint(5, 5)?.contains(document.querySelector('[role="alertdialog"]')) ?? false)).toBe(true);
        await page.mouse.click(5, 5);
      }
      if (way === 'Close') await question.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(question).toHaveCount(0);
      await expect(panelKey).toBeFocused();
    }
    await expect(rows(page)).toHaveCount(16);
    for (const width of [390, 320]) {
      await open(page, DELETE_A, { width, height: 800 }, 'light');
      await rows(page).filter({ hasText: 'Stopped at turn 3' }).click();
      await (await runKey(page, 'Delete')).click();
      const keys = question.getByRole('button', { name: /^(Keep it|Delete this run)$/ });
      await expect(keys).toHaveText(['Keep it', 'Delete this run']);
      const boxes = await keys.evaluateAll(els => els.map(el => el.getBoundingClientRect()).map(b => ({ top: b.top, height: b.height, width: b.width })));
      expect(boxes[1]!.top).toBeGreaterThan(boxes[0]!.top);
      for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44);
      await question.getByRole('button', { name: 'Keep it' }).click();
    }
  });

  test('feature 11, QA 3 and 4: Delete this run removes the row, says so, the figures follow, and its link finds nothing', async ({ page }) => {
    await open(page, DELETE_A, WIDE, 'light');
    await rows(page).filter({ hasText: 'Stopped at turn 3' }).click();
    const key = new URL(page.url()).searchParams.get('runId')!;
    await runPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Delete this run?' }).getByRole('button', { name: 'Delete this run' }).click();
    await expect(panel(page).getByText('Run deleted.', { exact: true }).first()).toBeVisible();
    await expect(rows(page)).toHaveCount(15);
    await expect(rows(page).filter({ hasText: 'Stopped at turn 3' })).toHaveCount(0);
    await expect(figures(page).locator('p').nth(0)).toHaveText('15 runs', { useInnerText: true });
    await expect(figures(page).locator('p').nth(1)).toHaveText('$13.45 spent', { useInnerText: true });
    await open(page, DELETE_A, WIDE, 'light', `&runId=${encodeURIComponent(key)}`);
    await expect(runPanel(page).getByText('This run is not on this server.')).toBeVisible();
  });

  test('feature 11: Tab and Shift+Tab stay in the question, and no key reaches the list behind it', async ({ page }) => {
    await open(page, DELETE_A, WIDE, 'dark');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    const question = page.getByRole('alertdialog', { name: 'Delete this run?' });
    await expect(question.getByRole('button', { name: 'Keep it' })).toBeFocused();
    for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      expect(await question.evaluate(box => box.contains(document.activeElement)), key).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
  });

  test('feature 11: while the delete is asked the question holds focus, and a delete that fails gives it back to Keep it', async ({ page }) => {
    // The server is never asked: the answer is held, then given as a failure.
    const held: { answer?: (status: number) => Promise<void> } = {};
    await page.route(url => url.pathname.startsWith('/api/v1/runs/by-key/'), route => {
      held.answer = status => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: 'delete_failed' }) });
    });
    await open(page, DELETE_A, WIDE, 'light');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    const question = page.getByRole('alertdialog', { name: 'Delete this run?' });
    await question.getByRole('button', { name: 'Delete this run' }).click();
    await expect(question.getByRole('button', { name: 'Deleting\u2026' })).toBeDisabled();
    await expect(question).toBeFocused();
    for (const press of ['Tab', 'Shift+Tab', 'ArrowDown', '/', 'Escape']) {
      await page.keyboard.press(press);
      await expect(question, press).toBeVisible();
      expect(await question.evaluate(box => box.contains(document.activeElement)), press).toBe(true);
    }
    await expect.poll(() => typeof held.answer).toBe('function');
    await held.answer!(500);
    await expect(question.getByText('The run was not deleted. Try again.')).toBeVisible();
    await expect(question.getByRole('button', { name: 'Keep it' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(runPanel(page).getByRole('button', { name: 'Delete', exact: true })).toBeFocused();
  });

  test('feature 11: at 390 px a delete returns to the list, with focus on the next row', async ({ page }) => {
    await open(page, DELETE_A, PHONE, 'light');
    // The rows are counted once the list has drawn them, not at the page's first paint.
    await expect(rows(page).nth(1)).toBeVisible();
    const before = await rows(page).count();
    await rows(page).nth(1).click();
    await expect(rows(page)).toHaveCount(0);
    await (await runKey(page, 'Delete')).click();
    await page.getByRole('alertdialog', { name: 'Delete this run?' }).getByRole('button', { name: 'Delete this run' }).click();
    await expect(rows(page)).toHaveCount(before - 1);
    await expect(page.locator('#tabpanel-library [data-run-key]:focus')).toHaveCount(1);
  });

  test('feature 11, QA 8: a run of 12 leaders goes whole: its records, their files and its replay', async ({ page, request }) => {
    const dir = libraryDeleteDir(3497);
    const files = () => existsSync(join(dir, 'runs')) ? readdirSync(join(dir, 'runs')).filter(name => name.includes('fixture-run-3-')) : [];
    expect(files()).toHaveLength(12);
    const sessions = await (await request.get(`${DELETE_B}/sessions`)).json() as { sessions: Array<{ id: string; scenarioName?: string }> };
    const replay = sessions.sessions.find(session => session.scenarioName === 'Lunar Outpost')!;
    expect(replay).toBeTruthy();
    await open(page, DELETE_B, WIDE, 'dark');
    await rows(page).filter({ hasText: '12 leaders' }).click();
    await runPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Delete this run?' }).getByRole('button', { name: 'Delete this run' }).click();
    await expect(rows(page)).toHaveCount(15);
    await expect(figures(page).locator('p').nth(1)).toHaveText('$11.06 spent', { useInnerText: true });
    expect(files()).toHaveLength(0);
    expect((await request.get(`${DELETE_B}/api/v1/bundles/fixture-run-3`)).status()).toBe(404);
    expect((await request.get(`${DELETE_B}/sessions/${replay.id}`)).status()).toBe(404);
    await page.reload();
    await expect(rows(page)).toHaveCount(15);
  });

  test('feature 11, QA 10: a pinned example is never deleted', async ({ request }) => {
    const { examples } = await (await request.get(`${DELETE_B}/sessions/examples`)).json() as { examples: Array<{ id: string }> };
    expect(examples).toHaveLength(1);
    const answer = await request.delete(`${DELETE_B}/api/v1/runs/by-key/${encodeURIComponent(examples[0]!.id)}`);
    expect(answer.status()).toBe(404);
    const after = await (await request.get(`${DELETE_B}/sessions/examples`)).json() as { examples: Array<{ id: string }> };
    expect(after.examples.map(example => example.id)).toEqual([examples[0]!.id]);
  });
});

const comparison = (page: Page) => page.getByTestId('library-comparison');
const TWO_EXAMPLES = 'http://127.0.0.1:3499';

test.describe('compare two runs', () => {
  test('feature 10, QA 1, 2 and 7: Compare, then a row, sets two runs side by side; Swap changes sides; Escape ends each step', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    const line = panel(page).getByText('Pick a run to set beside Mars Genesis, 8 Dec.');
    await expect(line).toBeVisible();
    await expect(line).toBeFocused();
    await expect(rows(page).first()).toContainText('First');
    await expect(rows(page).first()).toHaveAttribute('aria-label', /, first run in comparison$/);
    // Escape while choosing ends the choosing, and the first run stays open.
    await page.keyboard.press('Escape');
    await expect(line).toHaveCount(0);
    await expect(runPanel(page)).toBeVisible();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    await rows(page).nth(1).click();
    await expect(comparison(page)).toHaveAccessibleName('Mars Genesis, 8 Dec, beside Mars Genesis, 7 Dec');
    const heads = comparison(page).locator('thead th');
    await expect(heads.nth(1)).toContainText('8 Dec 2026, Verdict: Dietrich Voss');
    await expect(heads.nth(2)).toContainText('7 Dec 2026, Verdict: Aria Chen');
    expect([param(page, 'runId'), param(page, 'with')]).toEqual(['fixture-run-1', 'fixture-run-2']);
    await comparison(page).getByRole('button', { name: 'Swap' }).click();
    await expect(heads.nth(1)).toContainText('7 Dec 2026, Verdict: Aria Chen');
    expect([param(page, 'runId'), param(page, 'with')]).toEqual(['fixture-run-2', 'fixture-run-1']);
    // Escape closes the comparison to the first run's panel, and again closes the panel.
    await comparison(page).getByRole('heading', { level: 3 }).press('Escape');
    await expect(comparison(page)).toHaveCount(0);
    await expect(runPanel(page)).toBeVisible();
    expect(param(page, 'with')).toBeNull();
  });

  test('feature 10: the back key ends the picking of a second run, so a row pressed after it opens that row', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    const line = panel(page).getByText(/^Pick a run to set beside /);
    await expect(line).toBeVisible();
    // A search while picking keeps the picking, and is a step the back key returns from.
    await panel(page).getByRole('searchbox', { name: /^Search runs/ }).fill('mars');
    await expect.poll(() => param(page, 'q')).toBe('mars');
    await expect(line).toBeVisible();
    await page.goBack();
    await expect.poll(() => param(page, 'q')).toBeNull();
    await expect(line).toHaveCount(0);
    await rows(page).nth(1).click();
    await expect(runPanel(page)).toBeVisible();
    await expect(comparison(page)).toHaveCount(0);
    expect(param(page, 'with')).toBeNull();
  });

  test('feature 10: a link whose second run did not load keeps it in the address, says so, and Retry sets both side by side', async ({ page }) => {
    let failing = true;
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('runKey') === 'many-25',
      route => failing ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : route.fallback());
    await open(page, MANY, WIDE, 'light', '&runId=many-1&with=many-25');
    const problem = panel(page).getByText('The second run did not load.');
    await expect(problem).toBeVisible();
    await expect(runPanel(page)).toBeVisible();
    expect(param(page, 'with')).toBe('many-25');
    failing = false;
    await panel(page).getByRole('button', { name: 'Retry', exact: true }).first().click();
    await expect(comparison(page).locator('thead th').nth(2)).toContainText('7 Dec 2026');
    await expect(problem).toHaveCount(0);
    expect(param(page, 'with')).toBe('many-25');
    // On a phone the open run takes the width and the list is not drawn: the line and its Retry stand over the run.
    failing = true;
    await open(page, MANY, PHONE, 'light', '&runId=many-1&with=many-25');
    await expect(problem).toBeVisible();
    await expect(runPanel(page)).toBeVisible();
    expect(param(page, 'with')).toBe('many-25');
    failing = false;
    await panel(page).getByRole('button', { name: 'Retry', exact: true }).first().click();
    await expect(comparison(page)).toBeVisible();
    await expect(problem).toHaveCount(0);
  });

  test('feature 10: a link whose second run this browser keeps waits until that run is known, then sets both side by side', async ({ page }) => {
    // One run kept in this browser only, as the history ring stores it.
    await page.addInitScript(() => {
      window.localStorage.setItem('paracosm-local-history-v2', JSON.stringify([{
        id: 1, createdAt: '2026-12-05T10:00:00.000Z', scenarioShortName: 'mars', results: [], verdict: null,
        events: [{ type: 'turn_start', leader: 'Aria Chen', data: { turn: 1, time: 1, title: 'Turn 1' } }],
        summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 1, eventCount: 1 },
      }]));
    });
    // The saved replays answer after the list, so the runs this browser keeps are known last.
    await page.route(url => url.pathname === '/sessions', async route => {
      await new Promise(resolve => setTimeout(resolve, 2000));
      await route.fallback();
    });
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-1&with=browser:1');
    await expect(comparison(page)).toBeVisible({ timeout: 15_000 });
    expect(param(page, 'with')).toBe('browser:1');
  });

  test('feature 10: a link that names one run twice, by its key and by one of its leader records, opens that run alone', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-1&with=fixture-run-1-leader-2');
    await expect(runPanel(page)).toBeVisible();
    await expect.poll(() => param(page, 'with')).toBeNull();
    await expect(comparison(page)).toHaveCount(0);
  });

  test('feature 10: a leader opened from the leaders compared holds Export until that leader\'s file has come', async ({ page }) => {
    // This fixture keeps no file for the run's leaders: each leader's read is
    // answered with a file of its own, until the reads are held.
    let holding = false;
    await page.route(url => /^\/api\/v1\/runs\/fixture-run-3-leader-\d+$/.test(url.pathname), async route => {
      if (route.request().method() !== 'GET') return route.fallback();
      if (holding) return;
      const runId = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!);
      const body = await (await route.fetch()).json() as Record<string, unknown>;
      await route.fulfill({ status: 200, json: { ...body, artifact: { metadata: { runId, scenario: { id: 'lunar-outpost', name: 'Lunar Outpost' }, mode: 'turn-loop' } }, verdict: null } });
    });
    await open(page, RUNS, WIDE, 'dark');
    await rows(page).filter({ hasText: '12 leaders' }).click();
    const exportKey = runPanel(page).getByRole('button', { name: 'Export', exact: true });
    await expect(exportKey).toBeEnabled();
    // Every leader's file asked from here waits.
    holding = true;
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    const opens = runPanel(page).getByRole('button', { name: /^Open .* details$/ });
    await expect(opens.nth(1)).toBeVisible();
    // Two leaders opened, one of them another than the leader shown.
    await opens.nth(0).click();
    await opens.nth(1).click();
    await expect(exportKey).toBeDisabled();
  });

  test('feature 10, QA 3: on a phone one run at a time, a switch naming both dates, and the other run\'s figure under each', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light');
    await rows(page).first().click();
    await (await runKey(page, 'Compare')).click();
    await rows(page).nth(1).click();
    const tabs = comparison(page).getByRole('tablist', { name: 'Runs compared' }).getByRole('tab');
    await expect(tabs).toHaveText(['8 Dec 2026', '7 Dec 2026']);
    const cost = comparison(page).getByRole('row', { name: /^Cost/ });
    await expect(cost).toContainText('$0.34');
    await expect(cost).toContainText('$0.31');
    await tabs.nth(1).click();
    await expect(comparison(page).locator('thead th').nth(1)).toContainText('7 Dec 2026');
  });

  test('feature 10: the comparison draws each run\'s line at 1440, 768 and 390 px', async ({ page }) => {
    for (const width of [1440, 768, 390]) {
      await open(page, RUNS, { width, height: 900 }, 'light', '&runId=fixture-run-1&with=fixture-run-4');
      const row = comparison(page).getByRole('row', { name: /^Trajectory/ });
      await expect(row.getByRole('img', { name: 'Trajectory, 6 points, from 0.42 to 0.55' }), `${width} px`).toBeVisible();
      if (width === 390) await comparison(page).getByRole('tab').nth(1).click();
      await expect(row.getByRole('img', { name: 'Trajectory, 3 points, from 0.42 to 0.37' }), `${width} px`).toBeVisible();
    }
  });

  test('feature 10: a run of 12 leaders is titled by their count, and its cells stand whole in the panel at 1440, 768, 390 and 320 px', async ({ page }) => {
    for (const width of [1440, 768, 390, 320]) {
      await open(page, RUNS, { width, height: 900 }, 'light', '&runId=fixture-run-3');
      await expect(runPanel(page)).toHaveAccessibleName('Lunar Outpost, 12 leaders');
      await (await runKey(page, 'Compare')).click();
      const cells = runPanel(page).getByRole('region', { name: 'Bundle members grid' }).locator('article');
      await expect(cells).toHaveCount(12);
      const layout = await runPanel(page).evaluate(el => {
        const inner = el.getBoundingClientRect();
        const articles = [...el.querySelectorAll('article')];
        return {
          overflow: el.scrollWidth - el.clientWidth,
          past: articles.filter(cell => cell.getBoundingClientRect().right > inner.right + 1 || cell.getBoundingClientRect().left < inner.left - 1).length,
          keys: articles.flatMap(cell => [...cell.querySelectorAll('button, label')].map(key => Math.round(key.getBoundingClientRect().height))),
        };
      });
      expect(layout.overflow, `${width} px`).toBeLessThanOrEqual(0);
      expect(layout.past, `${width} px`).toBe(0);
      expect(Math.min(...layout.keys), `${width} px`).toBeGreaterThanOrEqual(44);
    }
  });

  for (const look of ['light', 'dark'] as const) {
    test(`feature 10: every word of both comparisons reads at its figure, pinned leaders included, ${look}`, async ({ page }) => {
      const artifact = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8')) as Record<string, unknown>;
      // Leaders 2 and 3 have their files; leader 4's is gone.
      await page.route(url => /\/api\/v1\/runs\/fixture-run-3-leader-[23]$/.test(url.pathname), route => route.fulfill({ json: { artifact } }));
      for (const size of [WIDE, PHONE]) {
        await open(page, RUNS, size, look, '&runId=fixture-run-1&with=fixture-run-4');
        await comparison(page).getByRole('button', { name: 'Show the values' }).click();
        const pair = await measureText(page, comparison(page));
        expect(pair.length).toBeGreaterThan(20);
        expect(failures(pair), JSON.stringify(failures(pair).slice(0, 5))).toEqual([]);
        await open(page, RUNS, size, look, '&runId=fixture-run-3');
        // On a phone Compare stands in the open run's More menu.
        await (await runKey(page, 'Compare')).click();
        for (const name of ['Leader 2', 'Leader 3', 'Leader 4']) await runPanel(page).getByRole('checkbox', { name: `Pin ${name} to compare` }).check();
        const leaders = runPanel(page).getByRole('region', { name: 'The run\'s leaders compared' });
        await expect(leaders.getByRole('region', { name: 'Timeline comparison' })).toBeVisible();
        await expect(leaders.getByText('This leader\u2019s file did not load.')).toBeVisible();
        await expect(leaders.getByText(/HTTP/)).toHaveCount(0);
        await leaders.getByRole('button', { name: 'Show the values' }).click();
        const words = (await measureText(page, leaders)).filter(t => /[\p{L}\p{N}]/u.test(t.text));
        expect(words.length).toBeGreaterThan(40);
        expect(failures(words), JSON.stringify(failures(words).slice(0, 8))).toEqual([]);
        expect(await leaders.evaluate(el => el.scrollWidth - el.clientWidth), `${size.width} px`).toBeLessThanOrEqual(0);
      }
    });
  }

  test('feature 10: a pinned leader whose file did not load leaves each other leader over its own column', async ({ page }) => {
    const artifact = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8')) as { decisions: Array<Record<string, unknown>> };
    // Leader 2's file is gone; leaders 3 and 4 each chose in their own words.
    await page.route(url => /\/api\/v1\/runs\/fixture-run-3-leader-[34]$/.test(url.pathname), route => {
      const leader = route.request().url().slice(-1);
      return route.fulfill({ json: { artifact: { ...artifact, decisions: [{ ...artifact.decisions[0], choice: `The choice of leader ${leader}` }] } } });
    });
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-3');
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    for (const name of ['Leader 2', 'Leader 3', 'Leader 4']) await runPanel(page).getByRole('checkbox', { name: `Pin ${name} to compare` }).check();
    const pinned = runPanel(page).getByRole('region', { name: 'Pinned runs side-by-side' });
    await expect(pinned.getByText('This leader\u2019s file did not load.')).toBeVisible();
    for (const leader of ['3', '4']) {
      const head = (await pinned.getByRole('heading', { name: `Leader ${leader}`, exact: true }).boundingBox())!;
      const choice = (await pinned.getByText(`The choice of leader ${leader}`, { exact: true }).boundingBox())!;
      // The choice stands under its leader's head, a panel's padding apart at most.
      expect(Math.abs(choice.x - head.x), `leader ${leader}`).toBeLessThan(60);
    }
  });

  test('feature 10, QA 3: on a phone the runs take the width the measures\' names leave', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light', '&runId=fixture-run-1&with=fixture-run-4');
    const row = comparison(page).getByRole('row', { name: /^Leaders/ });
    const name = (await row.getByRole('rowheader').boundingBox())!;
    const figure = (await row.locator('td').boundingBox())!;
    expect(name.width).toBeLessThanOrEqual(150);
    expect(figure.width).toBeGreaterThan(200);
  });

  test('feature 10: Show the values opens the two lines\' points as rows, at 1440 and 390 px', async ({ page }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, RUNS, size, 'light', '&runId=fixture-run-1&with=fixture-run-4');
      const point = comparison(page).getByRole('row', { name: /^Point \d/ });
      const key = comparison(page).getByRole('button', { name: 'Show the values' });
      await expect(key).toHaveAttribute('aria-expanded', 'false');
      expect((await key.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(point).toHaveCount(0);
      await key.click();
      // Six points beside three: the shorter line says which points it has no value for.
      await expect(point).toHaveCount(6);
      await expect(point.first().locator('td')).toHaveText(size === WIDE ? ['0.42', '0.42'] : ['0.420.42']);
      await expect(point.nth(2).locator('td')).toHaveText(size === WIDE ? ['0.47', '0.37'] : ['0.470.37']);
      await expect(point.last().locator('td')).toHaveText(size === WIDE ? ['0.55', 'No value'] : ['0.55No value']);
      await comparison(page).getByRole('button', { name: 'Hide the values' }).click();
      await expect(point).toHaveCount(0);
    }
  });

  test('feature 10: a run whose record holds no line says so beside the one that does', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark', '&runId=fixture-run-1&with=fixture-run-12');
    const cells = comparison(page).getByRole('row', { name: /^Trajectory/ }).locator('td');
    await expect(cells.nth(0).getByRole('img')).toBeVisible();
    await expect(cells.nth(1)).toHaveText('Not recorded');
  });

  test('feature 10: the leaders compared show their lines\' values, a row a leader', async ({ page }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, RUNS, size, 'light', '&runId=fixture-run-3');
      await (await runKey(page, 'Compare')).click();
      await runPanel(page).getByRole('button', { name: 'Show the values' }).click();
      const values = runPanel(page).getByRole('region', { name: 'Each leader\'s values' });
      await expect(values.locator('tbody tr')).toHaveCount(12);
      await expect(values.getByRole('row', { name: /^Sarah Lindgren/ })).toHaveText('Sarah Lindgren0.42 · 0.45 · 0.47 · 0.5 · 0.53 · 0.55 · 0.58 · 0.61');
      expect(await values.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    }
  });

  test('feature 10, QA 4: with one run and no example, Compare is inactive and says why', async ({ page }) => {
    await open(page, SHARED, WIDE, 'light');
    await rows(page).first().click();
    await expect(runPanel(page).getByRole('button', { name: 'Compare', exact: true })).toBeDisabled();
    await expect(runPanel(page).getByText('Compare needs a second run.')).toBeVisible();
  });

  test('feature 10, QA 5: a run of 12 leaders compares its leaders in its panel; a fourth pin gives up the oldest and says so', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark');
    await rows(page).filter({ hasText: '12 leaders' }).click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    const pins = runPanel(page).getByRole('checkbox', { name: /^Pin .* to compare$/ });
    for (let i = 0; i < 4; i++) await pins.first().check();
    await expect(runPanel(page).getByText('Showing the 3 most recently pinned.')).toBeVisible();
    await expect(runPanel(page).getByRole('checkbox', { name: /^Unpin / })).toHaveCount(3);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('feature 10, QA 8: a run of the visitor\'s and an example side by side, picked through Example runs', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    await panel(page).getByRole('button', { name: /^All scenarios/ }).click();
    await page.getByRole('listbox', { name: 'Scenario' }).getByRole('option', { name: 'Example runs' }).click();
    await exampleTable(page).locator('tbody tr').first().click();
    await expect(comparison(page)).toBeVisible();
    expect(param(page, 'with')).toMatch(/^example:/);
  });

  test('feature 10: Escape inside the first run\'s panel while a second is picked ends the picking, and the run stays open', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    const line = panel(page).getByText('Pick a run to set beside Mars Genesis, 8 Dec.');
    await expect(line).toBeVisible();
    await runPanel(page).getByRole('button', { name: 'Close', exact: true }).focus();
    await page.keyboard.press('Escape');
    await expect(line).toHaveCount(0);
    await expect(runPanel(page)).toBeVisible();
    expect(param(page, 'runId')).toBe('fixture-run-1');
  });

  test('feature 10: a search that leaves one run in view keeps Compare in use, and clearing it finds the second run', async ({ page }) => {
    // No example on this server: the visitor's own runs alone make the second run.
    await page.route(url => url.pathname === '/sessions/examples', route => route.fulfill({ json: { examples: [] } }));
    await open(page, RUNS, WIDE, 'light');
    await panel(page).getByLabel(/^Search runs/).fill('Priya');
    await expect(rows(page)).toHaveCount(1);
    await rows(page).first().click();
    const compare = runPanel(page).getByRole('button', { name: 'Compare', exact: true });
    await expect(compare).toBeEnabled();
    await expect(runPanel(page).getByText('Compare needs a second run.')).toHaveCount(0);
    await compare.click();
    await panel(page).getByLabel(/^Search runs/).fill('');
    await expect(rows(page)).toHaveCount(16);
    await rows(page).first().click();
    await expect(comparison(page)).toHaveAccessibleName(/, 2 Dec, beside Mars Genesis, 8 Dec$/);
  });

  test('feature 10: a second run picked on another page sets both runs whole, and the link to them opens both', async ({ page }) => {
    await open(page, MANY, WIDE, 'light');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    await pager(page).getByRole('button', { name: 'Next page' }).click();
    await expect(rows(page).first()).toHaveAttribute('data-run-key', 'many-25');
    await rows(page).first().click();
    const heads = comparison(page).locator('thead th');
    await expect(heads.nth(1)).toContainText('8 Dec 2026');
    await expect(heads.nth(2)).toContainText('7 Dec 2026');
    expect([param(page, 'runId'), param(page, 'with')]).toEqual(['many-1', 'many-25']);
    // A page that holds neither run keeps both whole.
    await pager(page).getByRole('button', { name: 'Next page' }).click();
    await expect(rows(page).first()).toHaveAttribute('data-run-key', 'many-49');
    await expect(heads.nth(1)).toContainText('8 Dec 2026');
    await expect(heads.nth(2)).toContainText('7 Dec 2026');
    // The link opens both, though the list's first page holds only one of them.
    await page.goto(`${MANY}/sim?tab=library&runId=many-1&with=many-25`);
    await expect(heads.nth(1)).toContainText('8 Dec 2026');
    await expect(heads.nth(2)).toContainText('7 Dec 2026');
    // A link whose second run is on no source opens the first run's panel, and the address follows.
    await page.goto(`${MANY}/sim?tab=library&runId=many-1&with=no-such-run`);
    await expect(runPanel(page)).toBeVisible();
    await expect(comparison(page)).toHaveCount(0);
    await expect.poll(() => param(page, 'with')).toBeNull();
  });

  test('feature 10: on a phone two runs of one day are told apart by their time, and the arrow keys move between them', async ({ page }) => {
    await open(page, MANY, PHONE, 'light');
    await rows(page).first().click();
    await (await runKey(page, 'Compare')).click();
    await rows(page).nth(1).click();
    const tabs = comparison(page).getByRole('tablist', { name: 'Runs compared' }).getByRole('tab');
    await expect(tabs).toHaveText([/^8 Dec 2026, \d\d:\d\d$/, /^8 Dec 2026, \d\d:\d\d$/]);
    const [a, b] = await tabs.allInnerTexts();
    expect(a).not.toBe(b);
    await expect(comparison(page).getByRole('tabpanel')).toHaveAccessibleName(a!);
    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toBeFocused();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(comparison(page).getByRole('tabpanel')).toHaveAccessibleName(b!);
    await page.keyboard.press('Home');
    await expect(tabs.first()).toBeFocused();
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  });

  test('feature 10: a second run whose file did not load says so in its column, and Retry reads it again', async ({ page }) => {
    let failing = true;
    await page.route(url => /^\/sessions\/[^/]+\/replay$/.test(url.pathname), route => failing ? route.abort() : route.fallback());
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    await panel(page).getByRole('button', { name: /^All scenarios/ }).click();
    await page.getByRole('listbox', { name: 'Scenario' }).getByRole('option', { name: 'Example runs' }).click();
    await exampleTable(page).locator('tbody tr').first().click();
    const colonies = comparison(page).getByRole('row', { name: /^Colonies at the last turn/ });
    await expect(colonies).toContainText('The second run\'s file did not load.');
    failing = false;
    await colonies.getByRole('button', { name: 'Retry' }).click();
    await expect(colonies).not.toContainText('did not load');
    await expect(colonies).toContainText(/\d+ of \d+ alive/);
  });

  test('feature 10: on a first visit with two example runs, Compare sets them side by side at 1440 and at 390 px', async ({ page }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, TWO_EXAMPLES, size, 'light');
      const examples = exampleTable(page).locator('tbody tr');
      await expect(examples).toHaveCount(2);
      if (size === PHONE) await examples.first().click();
      await (await runKey(page, 'Compare')).click();
      await expect(panel(page).getByText(/^Pick a run to set beside /)).toBeFocused();
      await examples.nth(1).click();
      await expect(comparison(page)).toBeVisible();
      expect(param(page, 'runId')).toMatch(/^example:/);
      expect(param(page, 'with')).toMatch(/^example:/);
      expect(param(page, 'with')).not.toBe(param(page, 'runId'));
    }
  });
});

test.describe('the list in place of the gallery', () => {
  test('feature 8: a row of the list pressed counts one run opened, from the list', async ({ page }) => {
    // Counting allowed, as the consent bar's Accept all would: each named event posts to /api/event.
    await page.addInitScript(() => {
      (window as unknown as { paracosmConsent: unknown }).paracosmConsent = { ready: true, allows: () => true };
    });
    const opened: unknown[] = [];
    await page.route(url => url.pathname === '/api/event', async route => {
      const body = route.request().postDataJSON() as { n: string; p: unknown };
      if (body.n === 'library_run_open') opened.push(body.p);
      await route.fulfill({ status: 204, body: '' });
    });
    await open(page, RUNS, WIDE, 'light');
    // The run the list opens by itself is no visitor's press: it counts nothing.
    await expect(runPanel(page)).toBeVisible();
    await rows(page).nth(1).click();
    await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'true');
    await expect.poll(() => opened.slice()).toEqual([{ kind: 'own', from: 'list' }]);
    await page.waitForTimeout(500);
    expect(opened).toEqual([{ kind: 'own', from: 'list' }]);
  });

  test('feature 8, QA 1 to 3: the list holds the table\'s runs in its order, one row a run, and follows its sort', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light', '&view=table');
    await runsTable(page).getByRole('columnheader', { name: 'Cost' }).getByRole('button').click();
    await panel(page).getByRole('group', { name: 'View' }).getByRole('button', { name: 'List' }).click();
    await expect(rows(page)).toHaveCount(16);
    await expect(rows(page).first()).toHaveAttribute('data-run-key', 'fixture-run-7');
    await expect(rows(page).first()).toHaveAccessibleName(/\$6\.20/);
    // Sort by reads the order the list holds.
    await expect(panel(page).getByRole('button', { name: /^Sort by/ })).toHaveText(/^Cost, highest first/);
    expect(param(page, 'view')).toBeNull();
  });

  test('feature 8: a run kept in this browser only is a row of the list, with the server\'s runs or with none', async ({ page }) => {
    await keepInBrowser(page);
    // RUNS lists the visitor's 16 server runs; EXAMPLES lists none of the visitor's, as the hosted demo does for a new visitor.
    for (const [server, size, serverRows] of [[RUNS, WIDE, 16], [EXAMPLES, PHONE, 0]] as const) {
      await open(page, server, size, 'light');
      await expect(panel(page).getByText('Kept in this browser only, 1', { exact: true }).first()).toBeVisible();
      const kept = panel(page).getByRole('region', { name: 'Kept in this browser only', exact: true }).locator('tbody tr[data-run-card]');
      await expect(kept, `${size.width} px`).toHaveCount(1);
      await expect(kept).toHaveAccessibleName(/Aria Chen/);
      await expect(runsTable(page).locator('tbody tr[data-run-card]')).toHaveCount(serverRows);
      await kept.click();
      await expect(runPanel(page).getByText('Kept in this browser only. Export it to keep a file.', { exact: true })).toBeVisible();
    }
  });

  test('feature 8: each row draws its run\'s line at its right with its word at 1440 and 768 px; a phone keeps the three lines alone', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light');
    await expect(rows(page).first()).toBeVisible();
    await expect(part(rows(page).first(), 'result')).toBeHidden();
    for (const width of [1440, 768]) {
      await open(page, RUNS, { width, height: 900 }, 'light');
      const row = rows(page).first();
      const result = part(row, 'result');
      await expect(result.getByRole('img'), `${width} px`).toBeVisible();
      await expect(result, `${width} px`).toContainText('Population');
      const box = await row.evaluate(tr => {
        const svg = tr.querySelector('[data-cell="result"] svg')!.getBoundingClientRect();
        const outcome = tr.querySelector('[data-cell="outcome"]')!.getBoundingClientRect();
        const leaders = tr.querySelector('[data-cell="leaders"]')!.getBoundingClientRect();
        return { svg: { left: svg.left, top: svg.top, bottom: svg.bottom }, outcome: { right: outcome.right }, leaders: { top: leaders.top } };
      });
      // At the right of the second and third lines, never over their words.
      expect(box.svg.left, `${width} px`).toBeGreaterThanOrEqual(box.outcome.right);
      expect(box.svg.bottom, `${width} px`).toBeGreaterThan(box.leaders.top);
    }
  });

  test('feature 8, QA 4: at 390 px the view switch stands in the title row, and a row holds no key', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light');
    await expect(rows(page).first()).toBeVisible();
    await expect(rows(page).first().locator('button')).toHaveCount(0);
    const title = (await panel(page).getByRole('heading', { name: 'Library', level: 2 }).boundingBox())!;
    const view = (await panel(page).getByRole('group', { name: 'View' }).boundingBox())!;
    expect(Math.abs(view.y + view.height / 2 - (title.y + title.height / 2))).toBeLessThan(12);
    await page.screenshot({ path: 'test-pictures/library-runs-table/list-390-light.png' });
  });
});

test.describe('offline', () => {
  const OFFLINE_LIST = 'You are offline. The list shows what loaded before; it refreshes when you are back online.';
  const OFFLINE_RUN = 'You are offline. This run opens when you are back online.';

  test.afterEach(async ({ context }) => { await context.setOffline(false); });

  test('features 1, 3 to 7: the rows and the figures last read stay, every control that asks the server is inactive, and back online the list is read again', async ({ page, context }) => {
    await open(page, MANY, WIDE, 'light', '&page=7&view=table');
    await expect(rows(page)).toHaveCount(24);
    const first = await cells(page, 0);
    await context.setOffline(true);
    await expect(panel(page).getByText(OFFLINE_LIST)).toBeVisible();
    await expect(rows(page)).toHaveCount(24);
    expect(await cells(page, 0)).toEqual(first);
    for (const column of ['Scenario', 'Leaders', 'Turns', 'Date', 'Run time', 'Cost', 'Outcome']) {
      await expect(runsTable(page).getByRole('button', { name: `${column}, inactive while offline`, exact: true })).toBeDisabled();
    }
    await expect(panel(page).getByRole('searchbox', { name: /, inactive while offline$/ })).toBeDisabled();
    await expect(panel(page).getByRole('button', { name: 'Date range, All, inactive while offline' })).toBeDisabled();
    await expect(panel(page).getByRole('button', { name: 'All scenarios, inactive while offline' })).toBeDisabled();
    const pages = panel(page).getByRole('navigation', { name: 'Pages' });
    for (const name of ['Previous page', 'Page 6', 'Page 7', 'Next page', 'Go']) {
      await expect(pages.getByRole('button', { name: `${name}, inactive while offline`, exact: true })).toBeDisabled();
    }
    await expect(pages.getByRole('textbox', { name: 'Page number, inactive while offline' })).toBeDisabled();
    await expect(figures(page).locator('p').first()).toHaveText('1.2K runs', { useInnerText: true, ignoreCase: true });
    await expect(figures(page)).toContainText(/as of \d{1,2} \w{3}, \d{2}:\d{2}/);
    const read = page.waitForRequest(request => new URL(request.url()).pathname === '/api/v1/runs' && request.url().includes('group=run'));
    await context.setOffline(false);
    await read;
    await expect(panel(page).getByText(OFFLINE_LIST)).toHaveCount(0);
    await expect(panel(page).getByRole('button', { name: 'Date range, All', exact: true })).toBeEnabled();
    await expect(figures(page)).not.toContainText('as of');
    expect(param(page, 'page')).toBe('7');
  });

  test('features 9 to 11: a run not read before says it opens when back online, its keys that ask the server are inactive, and back online it opens', async ({ page, context }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, RUNS, size, 'light');
      await expect(rows(page).first()).toBeVisible();
      await context.setOffline(true);
      await expect(panel(page).getByText(OFFLINE_LIST)).toBeVisible();
      // The second run: at 1,440 px the first stands open by itself, read before the connection dropped.
      await rows(page).nth(1).click();
      await expect(runPanel(page).getByText(OFFLINE_RUN)).toBeVisible();
      await expect(runPanel(page).getByText('did not load')).toHaveCount(0);
      // On a phone Export is the More menu's three files.
      for (const name of ['Compare', 'Replay', size === PHONE ? 'Run file (.json)' : 'Export', 'Delete']) {
        const key = await runKey(page, name);
        await expect(key, name).toBeDisabled();
        await expect(key, name).toHaveAccessibleDescription('Compare, Replay, Export and Delete are inactive while offline.');
      }
      await expect(await runKey(page, 'Copy link')).toBeEnabled();
      const read = page.waitForRequest(request => /\/api\/v1\/runs\/fixture-run-/.test(request.url()));
      await context.setOffline(false);
      await read;
      await expect(runPanel(page).getByText(OFFLINE_RUN)).toHaveCount(0);
      await expect(await runKey(page, 'Delete')).toBeEnabled();
    }
  });

  test('feature 9: a run read before shows as read while offline, and Replay and Export are inactive', async ({ page, context }) => {
    const artifact = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8')) as Record<string, unknown>;
    await page.route(url => url.pathname === '/api/v1/runs/fixture-run-1-leader-1', async route => {
      const record = await (await route.fetch()).json() as { record?: unknown };
      await route.fulfill({ json: { record: record.record ?? { runId: 'fixture-run-1-leader-1', actorName: 'Aria Chen', createdAt: '2026-12-08T09:14:00.000Z', scenarioId: 'mars-genesis' }, artifact } });
    }, { times: 1 });
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    const leader = runPanel(page).getByTestId('library-run-leader');
    await expect(leader).toBeVisible();
    await expect(runPanel(page).getByRole('button', { name: 'Export', exact: true })).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(runPanel(page)).toHaveCount(0);
    await context.setOffline(true);
    await rows(page).first().click();
    await expect(leader).toBeVisible();
    await expect(runPanel(page).getByText(OFFLINE_RUN)).toHaveCount(0);
    for (const name of ['Replay', 'Export']) await expect(runPanel(page).getByRole('button', { name, exact: true })).toBeDisabled();
  });

  test('feature 9: a run shown as it was read before is read again back online, and stays shown while it is', async ({ page, context }) => {
    const reads = await serveFile(page, 'fixture-run-1-leader-1');
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    const leader = runPanel(page).getByTestId('library-run-leader');
    await expect(leader).toBeVisible();
    await page.keyboard.press('Escape');
    // The read made offline does not reach the server.
    await page.unrouteAll({ behavior: 'wait' });
    await context.setOffline(true);
    await rows(page).first().click();
    await expect(leader).toBeVisible();
    const again = await serveFile(page, 'fixture-run-1-leader-1');
    expect(reads()).toBe(1);
    const examples = page.waitForRequest(request => new URL(request.url()).pathname === '/sessions/examples');
    await context.setOffline(false);
    await expect.poll(again).toBe(1);
    await examples;
    await expect(leader).toBeVisible();
  });

  test('feature 11: a run deleted is not shown from memory while offline', async ({ page, context }) => {
    await serveFile(page, 'fixture-run-1-leader-1');
    await page.route(url => url.pathname.startsWith('/api/v1/runs/by-key/'), route => route.fulfill({ json: { deleted: { records: 2, files: 0, sessions: 0 } } }));
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    await expect(runPanel(page).getByTestId('library-run-leader')).toBeVisible();
    await runPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Delete this run?' }).getByRole('button', { name: 'Delete this run' }).click();
    await expect(panel(page).getByText('Run deleted.', { exact: true }).first()).toBeVisible();
    await page.unrouteAll({ behavior: 'wait' });
    await context.setOffline(true);
    await rows(page).filter({ hasText: '8 Dec' }).first().click();
    await expect(runPanel(page).getByText(OFFLINE_RUN)).toBeVisible();
    await expect(runPanel(page).getByTestId('library-run-leader')).toHaveCount(0);
  });

  test('feature 5: a search whose answer had not come as the connection dropped claims no match', async ({ page, context }) => {
    await open(page, RUNS, WIDE, 'light', '&q=zzzz');
    await expect(panel(page).getByText('No run matches “zzzz”.')).toBeVisible();
    // The new search's request is under way as the connection drops, and fails with it.
    let drop: () => void = () => undefined;
    const dropped = new Promise<void>(resolve => { drop = resolve; });
    await page.route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('q') === 'Aria', async route => {
      await dropped;
      await route.abort('internetdisconnected');
    }, { times: 1 });
    const asked = page.waitForRequest(request => new URL(request.url()).searchParams.get('q') === 'Aria');
    await panel(page).getByLabel(/^Search runs/).fill('Aria');
    await asked;
    await context.setOffline(true);
    const failed = page.waitForEvent('requestfailed', request => new URL(request.url()).pathname === '/api/v1/runs' && request.url().includes('q=Aria'));
    drop();
    await failed;
    await expect(panel(page).getByText(OFFLINE_LIST)).toBeVisible();
    // The list has settled: no placeholder stands for a read under way.
    await expect(panel(page).getByTestId('library-table-placeholder')).toHaveCount(0);
    await expect(panel(page).getByText(/^No run matches/)).toHaveCount(0);
    await context.setOffline(false);
    await expect(rows(page).first()).toBeVisible();
  });

  test('features 9 to 11: what was open as the connection dropped asks the server nothing: the question, the Export menu and the leaders\' pins', async ({ page, context }) => {
    await serveFile(page, 'fixture-run-1-leader-1');
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    const exportKey = runPanel(page).getByRole('button', { name: 'Export', exact: true });
    await expect(exportKey).toBeEnabled();
    await exportKey.click();
    const menu = page.getByRole('menu', { name: 'Export' });
    await expect(menu).toBeVisible();
    await context.setOffline(true);
    await expect(menu).toHaveCount(0);
    await context.setOffline(false);
    await expect(exportKey).toBeEnabled();
    await expect(menu).toHaveCount(0);
    await runPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    const question = page.getByRole('alertdialog', { name: 'Delete this run?' });
    const confirm = question.getByRole('button', { name: 'Delete this run' });
    await expect(confirm).toBeEnabled();
    await context.setOffline(true);
    await expect(confirm).toBeDisabled();
    await expect(question.getByText('Delete is inactive while offline.')).toBeVisible();
    await context.setOffline(false);
    await expect(confirm).toBeEnabled();
    await question.getByRole('button', { name: 'Keep it' }).click();
    // Leaders pinned offline are read once the connection is back.
    await rows(page).filter({ hasText: '12 leaders' }).click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    const pin = runPanel(page).getByRole('checkbox', { name: 'Pin Leader 2 to compare' });
    await expect(pin).toBeVisible();
    await context.setOffline(true);
    await pin.check();
    const pinned = runPanel(page).getByRole('region', { name: 'Pinned runs side-by-side' });
    await expect(pinned.getByText('Loads when you are back online.')).toBeVisible();
    const reads = await serveFile(page, 'fixture-run-3-leader-2');
    await context.setOffline(false);
    await expect.poll(reads).toBe(1);
    await expect(pinned.getByRole('region', { name: 'Decision rationale comparison' })).toBeVisible();
  });

  test('features 4 and 5: the Filters sheet and a popover open as the connection drops stay closed back online, and take no focus', async ({ page, context }) => {
    await open(page, RUNS, PHONE, 'light');
    await panel(page).getByRole('button', { name: 'Filters', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Filters', exact: true });
    await expect(sheet).toBeVisible();
    await context.setOffline(true);
    await expect(sheet).toHaveCount(0);
    await rows(page).first().click();
    await expect(runPanel(page).getByRole('heading', { level: 3 })).toBeFocused();
    await context.setOffline(false);
    await expect(runPanel(page).getByText(OFFLINE_RUN)).toHaveCount(0);
    await expect(sheet).toHaveCount(0);
    await expect(runPanel(page).getByRole('heading', { level: 3 })).toBeFocused();
    await open(page, RUNS, WIDE, 'light');
    await panel(page).getByRole('button', { name: 'Date range, All', exact: true }).click();
    const popover = page.getByRole('dialog', { name: 'Date range', exact: true });
    await expect(popover).toBeVisible();
    await context.setOffline(true);
    await expect(popover).toHaveCount(0);
    await context.setOffline(false);
    await expect(panel(page).getByRole('button', { name: 'Date range, All', exact: true })).toBeEnabled();
    await expect(popover).toHaveCount(0);
  });

  test('feature 2: a first visit whose examples have not come says they load when back online, and then lists them', async ({ page, context }) => {
    let online = false;
    await page.route(url => url.pathname === '/sessions/examples', route => online ? route.continue() : route.abort('internetdisconnected'));
    await open(page, EXAMPLES, WIDE, 'dark');
    await expect(panel(page).getByText('The example runs did not load.')).toBeVisible();
    await context.setOffline(true);
    await expect(panel(page).getByText('You are offline. Example runs load when you are back online.')).toBeVisible();
    await expect(panel(page).getByText('The example runs did not load.')).toHaveCount(0);
    await expect(panel(page).getByRole('button', { name: 'Retry' })).toHaveCount(0);
    online = true;
    await context.setOffline(false);
    await expect(exampleTable(page).locator('tbody tr')).toHaveCount(1);
    await expect(panel(page).getByText(/You are offline/)).toHaveCount(0);
  });

  test('feature 12: with the server\'s list not read, the runs this browser keeps are listed and open, and one of them can be deleted', async ({ page, context }) => {
    let online = false;
    await page.route(url => url.pathname.startsWith('/api/v1/runs') || url.pathname === '/sessions', route => online ? route.continue() : route.abort('internetdisconnected'));
    await keepInBrowser(page);
    await open(page, RUNS, WIDE, 'light');
    // The Library's module has loaded and its read of the list has failed before the connection drops: without the module the tab says that it loads later, not what its list holds.
    await expect(panel(page).getByText('Your runs did not load.')).toBeVisible();
    await context.setOffline(true);
    await expect(panel(page).getByText('You are offline. Runs kept on the server show when you are back online.')).toBeVisible();
    await expect(panel(page).getByText(/did not load/)).toHaveCount(0);
    await expect(keptRows(page)).toHaveCount(1);
    await keptRows(page).first().click();
    await expect(runPanel(page)).toHaveAttribute('data-kind', 'browser');
    await expect(runPanel(page).getByText(OFFLINE_RUN)).toHaveCount(0);
    await expect(runPanel(page).getByRole('button', { name: 'Export', exact: true })).toBeEnabled();
    await expect(runPanel(page).getByRole('button', { name: 'Delete', exact: true })).toBeEnabled();
    online = true;
    await context.setOffline(false);
    await expect(runsTable(page).locator('tbody tr[data-run-card]')).toHaveCount(16);
  });

  test('features 5 and 8: on a phone the Filters key is inactive, and the list keeps its rows under the sentence', async ({ page, context }) => {
    await open(page, RUNS, PHONE, 'dark');
    await expect(rows(page)).toHaveCount(16);
    await context.setOffline(true);
    await expect(panel(page).getByText(OFFLINE_LIST)).toBeVisible();
    await expect(rows(page)).toHaveCount(16);
    await expect(panel(page).getByRole('button', { name: 'Filters, inactive while offline' })).toBeDisabled();
    const said = await measureText(page, panel(page));
    expect(failures(said.filter(t => t.text.startsWith('You are offline')))).toEqual([]);
  });

  /** A route that holds the first matching request until `release`, then lets the connection drop on it. */
  async function holdThenDrop(page: Page, match: (url: URL) => boolean): Promise<{ asked: Promise<unknown>; release: () => void }> {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const asked = page.waitForRequest(request => match(new URL(request.url())));
    await page.route(match, async route => {
      await gate;
      await route.abort('internetdisconnected');
    }, { times: 1 });
    return { asked, release };
  }

  test('feature 9: a run read online and still open is read again as the connection returns, and stays shown while it is', async ({ page, context }) => {
    const reads = await serveFile(page, 'fixture-run-1-leader-1');
    await open(page, RUNS, WIDE, 'light');
    await rows(page).first().click();
    const leader = runPanel(page).getByTestId('library-run-leader');
    await expect(leader).toBeVisible();
    expect(reads()).toBe(1);
    await context.setOffline(true);
    await expect(runPanel(page).getByText(/inactive while offline\.$/)).toBeVisible();
    // The read back online waits, and the run read before stays on screen meanwhile.
    await page.unrouteAll({ behavior: 'wait' });
    const held = await holdThenDrop(page, url => url.pathname === '/api/v1/runs/fixture-run-1-leader-1');
    await context.setOffline(false);
    await held.asked;
    await expect(leader).toBeVisible();
    await expect(runPanel(page).getByText('Loading the run…')).toHaveCount(0);
    held.release();
  });

  test('feature 9: a saved replay read before stays in memory after the server errs, and shows as read offline', async ({ page, context }) => {
    await open(page, EXAMPLES, WIDE, 'light');
    // At this width the first example opens by itself and reads its replay: its two fields, each headed by its alive count.
    const colonies = runPanel(page).getByTestId('watch-grid').locator('[data-colony-head]').first();
    await expect(colonies).toBeVisible();
    await page.route(url => /^\/sessions\/[^/]+\/replay$/.test(url.pathname), route => route.fulfill({ status: 500, body: 'server error' }));
    await page.keyboard.press('Escape');
    await expect(runPanel(page)).toHaveCount(0);
    await exampleTable(page).locator('tbody tr').first().click();
    await expect(runPanel(page).getByText('This run’s file did not load.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(runPanel(page)).toHaveCount(0);
    await page.unrouteAll({ behavior: 'wait' });
    await context.setOffline(true);
    await exampleTable(page).locator('tbody tr').first().click();
    await expect(colonies).toBeVisible();
    await expect(runPanel(page).getByText(OFFLINE_RUN)).toHaveCount(0);
  });

  test('feature 7: figures read for other filters do not stand over the list offline', async ({ page, context }) => {
    await open(page, RUNS, WIDE, 'light');
    await expect(figures(page).locator('p').first()).toHaveText('16 runs', { useInnerText: true, ignoreCase: true });
    // The search's list answers; its totals are under way as the connection drops.
    const held = await holdThenDrop(page, url => url.pathname === '/api/v1/runs/aggregate' && url.searchParams.get('q') === 'lunar');
    await panel(page).getByLabel(/^Search runs/).fill('lunar');
    await expect(rows(page)).toHaveCount(2);
    await held.asked;
    await context.setOffline(true);
    held.release();
    await expect(panel(page).getByText(OFFLINE_LIST)).toBeVisible();
    await expect(figures(page)).toHaveCount(0);
  });

  test('feature 10: a second run not read as the connection dropped says it opens back online, and then the two are side by side', async ({ page, context }) => {
    const held = await holdThenDrop(page, url => url.pathname === '/api/v1/runs' && url.searchParams.get('runKey') === 'many-25');
    await open(page, MANY, WIDE, 'light', '&runId=many-1&with=many-25');
    await expect(runPanel(page)).toBeVisible();
    await held.asked;
    await context.setOffline(true);
    held.release();
    await expect(panel(page).getByText('You are offline. The second run opens when you are back online.')).toBeVisible();
    await context.setOffline(false);
    await expect(comparison(page)).toBeVisible();
    expect(param(page, 'with')).toBe('many-25');
  });

  test('feature 10: a leader whose read was under way as the connection dropped is read again back online, also when that read fails after', async ({ page, context }) => {
    const held = await holdThenDrop(page, url => url.pathname === '/api/v1/runs/fixture-run-3-leader-2');
    await open(page, RUNS, WIDE, 'light');
    await rows(page).filter({ hasText: '12 leaders' }).click();
    await runPanel(page).getByRole('button', { name: 'Compare', exact: true }).click();
    await runPanel(page).getByRole('checkbox', { name: 'Pin Leader 2 to compare' }).check();
    await held.asked;
    await context.setOffline(true);
    await expect(runPanel(page).getByText(/inactive while offline\.$/)).toBeVisible();
    await context.setOffline(false);
    await expect(runPanel(page).getByText(/inactive while offline\.$/)).toHaveCount(0);
    // The read begun before the drop fails only now, with the connection back.
    const reads = await serveFile(page, 'fixture-run-3-leader-2');
    held.release();
    await expect.poll(reads).toBe(1);
    const pinned = runPanel(page).getByRole('region', { name: 'Pinned runs side-by-side' });
    await expect(pinned.getByRole('region', { name: 'Decision rationale comparison' })).toBeVisible();
  });
});

test.describe('the picture round of 14 December 2026', () => {
  test('the search field\'s magnifier is the Visualization row\'s, 18 px, centred in the field at 1440 and 390 px', async ({ page }) => {
    for (const size of [WIDE, PHONE]) {
      await open(page, RUNS, size, 'light');
      const glyph = panel(page).locator('[data-search-glyph]');
      await expect(glyph).toBeVisible();
      const box = (await glyph.boundingBox())!;
      expect(box.width, `${size.width} px`).toBeGreaterThanOrEqual(18);
      expect(box.height, `${size.width} px`).toBeGreaterThanOrEqual(18);
      const field = (await panel(page).getByRole('searchbox', { name: /^Search runs/ }).boundingBox())!;
      expect(box.x, `${size.width} px`).toBeGreaterThanOrEqual(field.x);
      expect(Math.abs(box.y + box.height / 2 - (field.y + field.height / 2)), `${size.width} px`).toBeLessThanOrEqual(2);
    }
  });

  test('the table view: a run deleted while chosen leaves the other one chosen, and Compare waits for a second', async ({ page }) => {
    // The server says the run is deleted; the list it reads again still holds it, as a run another tab kept would be.
    await page.route(url => url.pathname.startsWith('/api/v1/runs/by-key/'), route => route.request().method() === 'DELETE'
      ? route.fulfill({ status: 200, json: { deleted: true } }) : route.continue());
    await open(page, RUNS, WIDE, 'light', '&view=table');
    const box = (index: number) => rows(page).nth(index).getByRole('checkbox');
    const bar = panel(page).getByTestId('library-chosen');
    await box(0).check();
    await box(1).check();
    await expect(bar).toContainText('2 runs chosen');
    await rows(page).nth(0).locator('[data-cell="leaders"]').click();
    await runPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Delete this run?' }).getByRole('button', { name: 'Delete this run' }).click();
    await expect(runPanel(page)).toHaveCount(0);
    await expect(bar).toContainText('1 run chosen');
    await expect(bar.getByRole('button', { name: 'Compare', exact: true })).toBeDisabled();
    await expect(box(0)).not.toBeChecked();
    await expect(box(1)).toBeChecked();
  });

  test('the table view: a box on each row chooses two runs, the bar says so, a third gives up the oldest, and Compare sets them side by side', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light', '&view=table');
    const box = (index: number) => rows(page).nth(index).getByRole('checkbox');
    const bar = panel(page).getByTestId('library-chosen');
    await expect(bar).toHaveCount(0);
    await box(0).check();
    await expect(bar).toContainText('1 run chosen');
    await expect(bar.getByRole('button', { name: 'Compare', exact: true })).toBeDisabled();
    await box(1).check();
    await expect(bar).toContainText('2 runs chosen');
    // Choosing never opens the run: the box is its own key.
    await expect(runPanel(page)).toHaveCount(0);
    await box(2).check();
    await expect(bar).toContainText('2 runs chosen');
    await expect(box(0)).not.toBeChecked();
    await expect(box(1)).toBeChecked();
    await expect(box(2)).toBeChecked();
    await bar.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(bar).toHaveCount(0);
    for (const index of [0, 1, 2]) await expect(box(index)).not.toBeChecked();
    await box(0).check();
    await box(1).check();
    await bar.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(comparison(page)).toHaveAccessibleName('Mars Genesis, 8 Dec, beside Mars Genesis, 7 Dec');
    expect([param(page, 'runId'), param(page, 'with')]).toEqual(['fixture-run-1', 'fixture-run-2']);
  });

  test('the table view: the figures stand on the title row, one line', async ({ page }) => {
    await open(page, RUNS, WIDE, 'dark', '&view=table');
    await expect(figures(page).locator('p').first()).toHaveText('16 runs', { useInnerText: true });
    const title = (await panel(page).getByRole('heading', { name: 'Library', level: 2 }).boundingBox())!;
    const strip = (await figures(page).boundingBox())!;
    expect(Math.abs(strip.y + strip.height / 2 - (title.y + title.height / 2))).toBeLessThan(14);
  });

  test('on a phone the open run has Watch and More; More holds Reports, Compare, Replay, Export, Copy link and, set apart, Delete', async ({ page }) => {
    await open(page, RUNS, PHONE, 'dark');
    await rows(page).first().click();
    const run = runPanel(page);
    await expect(run.getByRole('button', { name: 'Watch', exact: true })).toBeVisible();
    for (const name of ['Reports, shown in this panel', 'Compare', 'Replay', 'Export', 'Copy link', 'Delete']) {
      await expect(run.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
    const more = run.getByRole('button', { name: 'More', exact: true });
    await expect(more).toHaveAttribute('aria-haspopup', 'menu');
    // Watch and More share one row, each half of it, 44 px tall.
    const [watchBox, moreBox] = [(await run.getByRole('button', { name: 'Watch', exact: true }).boundingBox())!, (await more.boundingBox())!];
    expect(Math.abs(watchBox.y - moreBox.y)).toBeLessThanOrEqual(1);
    expect(moreBox.height).toBeGreaterThanOrEqual(44);
    await more.click();
    const menu = page.getByRole('menu', { name: 'More' });
    await expect(menu.getByRole('menuitem')).toHaveText(['Reports', 'Compare', 'Replay', 'Run file (.json)', 'Report (.html)', 'Report (.pdf)', 'Copy link', 'Delete']);
    // Delete stands apart: a rule stands over it.
    const rule = (await menu.getByRole('separator').last().boundingBox())!;
    const remove = (await menu.getByRole('menuitem', { name: 'Delete' }).boundingBox())!;
    const copy = (await menu.getByRole('menuitem', { name: 'Copy link' }).boundingBox())!;
    expect(rule.y).toBeGreaterThanOrEqual(copy.y + copy.height - 1);
    expect(remove.y).toBeGreaterThanOrEqual(rule.y);
    // Every line of the menu is 44 px tall at least, and the menu fits the window.
    for (const height of await menu.getByRole('menuitem').evaluateAll(items => items.map(item => item.getBoundingClientRect().height))) {
      expect(Math.round(height)).toBeGreaterThanOrEqual(44);
    }
    await expect(menu).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect(run).toBeVisible();
    await page.screenshot({ path: 'test-pictures/library-runs-table/more-390-dark.png' });
  });

  test('from 600 px Delete stands apart at the right of the row of keys', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light');
    const run = runPanel(page);
    await expect(run).toBeVisible();
    const copy = (await run.getByRole('button', { name: 'Copy link', exact: true }).boundingBox())!;
    const remove = (await run.getByRole('button', { name: 'Delete', exact: true }).boundingBox())!;
    expect(Math.abs(remove.y - copy.y)).toBeLessThanOrEqual(1);
    expect(remove.x - (copy.x + copy.width)).toBeGreaterThanOrEqual(24);
  });

  test('a run of 12 leaders opens on its leaders ranked by a figure each, two of them chosen, and a third choice gives up the oldest', async ({ page }) => {
    await open(page, RUNS, WIDE, 'light', '&runId=fixture-run-3');
    const ranked = runPanel(page).getByRole('region', { name: 'Leaders, ranked by population at the last turn' });
    await expect(ranked).toBeVisible();
    const leaders = ranked.getByRole('button', { name: /^\d+ / });
    await expect(leaders.first()).toHaveAccessibleName(/^1 Sarah Lindgren, population 0\.61/);
    await expect(leaders.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(leaders.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(leaders.nth(2)).toHaveAttribute('aria-pressed', 'false');
    await leaders.nth(3).click();
    await expect(leaders.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(leaders.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(leaders.nth(3)).toHaveAttribute('aria-pressed', 'true');
    // The first chosen is amber and the second teal, each told by its mark's word too.
    await expect(leaders.nth(1)).toContainText('First');
    await expect(leaders.nth(3)).toContainText('Second');
  });

  test('a run of 300 leaders draws only the ranked rows in view, and every one is reached by its scroll', async ({ page }) => {
    await page.route(url => url.pathname === '/api/v1/bundles/fixture-run-3', route => route.fulfill({ json: {
      bundleId: 'fixture-run-3', scenarioId: 'lunar-outpost', createdAt: '2026-12-06T16:02:00.000Z', memberCount: 300,
      members: Array.from({ length: 300 }, (_, i) => ({
        runId: `fixture-run-3-leader-${i + 1}`, actorName: i === 0 ? 'Sarah Lindgren' : `Leader ${i + 1}`,
        summaryTrajectory: [0.4, Number((0.4 + (300 - i) / 1000).toFixed(3))], costUSD: 0.01,
      })),
    } }));
    await open(page, RUNS, WIDE, 'dark', '&runId=fixture-run-3');
    const ranked = runPanel(page).getByRole('region', { name: 'Leaders, ranked by population at the last turn' });
    await expect(ranked.getByRole('button', { name: /^1 Sarah Lindgren/ })).toBeVisible();
    const drawn = await ranked.getByRole('button', { name: /^\d+ / }).count();
    expect(drawn).toBeLessThan(60);
    await ranked.locator('[data-leader-scroll]').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(ranked.getByRole('button', { name: /^300 Leader 300,/ })).toBeVisible();
    // A find field from 13 leaders.
    await ranked.getByRole('searchbox', { name: 'Find a leader' }).fill('Leader 150');
    await expect(ranked.getByRole('button', { name: /^150 Leader 150,/ })).toBeVisible();
  });

  test('on a phone the ranked list picks the one leader shown', async ({ page }) => {
    await open(page, RUNS, PHONE, 'light', '&runId=fixture-run-3');
    const ranked = runPanel(page).getByRole('region', { name: 'Leaders, ranked by population at the last turn' });
    const leaders = ranked.getByRole('button', { name: /^\d+ / });
    await expect(leaders.nth(0)).toHaveAttribute('aria-pressed', 'true');
    await expect(leaders.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await leaders.nth(2).click();
    await expect(leaders.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(leaders.nth(0)).toHaveAttribute('aria-pressed', 'false');
    await expect(ranked.getByRole('button', { name: /^\d+ /, pressed: true })).toHaveCount(1);
  });

  test('two runs of one scenario read apart by their titles', async ({ page }) => {
    await open(page, TWO_EXAMPLES, WIDE, 'dark');
    const examples = exampleTable(page).locator('tbody tr');
    await expect(examples).toHaveCount(2);
    expect((await examples.locator('[data-cell="title"]').allInnerTexts()).sort()).toEqual(['B Engineers Mars into Prosperity', 'Mars Genesis, saved again']);
    await expect(examples.locator('[data-cell="scenario"]')).toHaveText(['Mars Genesis', 'Mars Genesis']);
  });
});

test.describe('the table at a tablet\'s width', () => {
  test('feature 2: from 600 px every column stands with its sort key, Run time included; at 768 px the table fits the tab, at 600 px it scrolls inside its own region', async ({ page }) => {
    const COLUMNS = ['Scenario', 'Leaders', 'Turns', 'Date', 'Run time', 'Cost', 'Outcome'];
    for (const width of [600, 768]) {
      await open(page, RUNS, { width, height: 900 }, 'light', '&view=table');
      await expect(rows(page)).toHaveCount(16);
      const region = runsTable(page);
      await expect(region.getByRole('columnheader'), `${width} px: the choose column and seven named ones`).toHaveCount(8);
      for (const name of COLUMNS) {
        const key = region.getByRole('columnheader', { name }).getByRole('button', { name, exact: true });
        // Reached in the region's own scroll where the tab is narrower than the table, and then whole inside it.
        await key.scrollIntoViewIfNeeded();
        // Whole to the pixel: the region's own edges are checked under it, to 1 px.
        await expect(key, `${width} px: ${name}`).toBeInViewport({ ratio: 0.99 });
        const [box, edge] = [(await key.boundingBox())!, (await region.boundingBox())!];
        expect(box.x, `${width} px: ${name} starts inside the region`).toBeGreaterThanOrEqual(edge.x - 1);
        expect(box.x + box.width, `${width} px: ${name} ends inside the region`).toBeLessThanOrEqual(edge.x + edge.width + 1);
      }
      // Run time sorts both ways at a tablet's width as at a desktop's.
      await region.getByRole('button', { name: 'Run time', exact: true }).click();
      await expect(region.getByRole('columnheader', { name: /^Run time/ })).toHaveAttribute('aria-sort', /^(ascending|descending)$/);
      const scroll = await region.evaluate(box => ({ wide: box.scrollWidth - box.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
      expect(scroll.page, `${width} px: the page itself never scrolls sideways`).toBeLessThanOrEqual(0);
      if (width === 768) expect(scroll.wide, '768 px: the table fits the tab').toBeLessThanOrEqual(0);
      else expect(scroll.wide, '600 px: the table scrolls inside its own region').toBeGreaterThan(0);
      const right = (await region.boundingBox())!;
      expect(right.x + right.width, `${width} px`).toBeLessThanOrEqual(width);
    }
  });
});

test.describe('the Date column in another locale', () => {
  test.use({ timezoneId: 'America/Los_Angeles', locale: 'en-US' });

  test('at 1440 px each date holds its day, year and time whole, 07:18 PM included', async ({ page }) => {
    // A run made at 07:18 PM in Los Angeles: the time the column cut to "07:18 PN". Both looks' pages read it.
    await page.context().route(url => url.pathname === '/api/v1/runs' && url.searchParams.get('group') === 'run', async route => {
      const answer = await (await route.fetch()).json() as { runs: Array<Record<string, unknown>> };
      answer.runs[0] = { ...answer.runs[0], createdAt: '2026-12-14T03:18:00.000Z' };
      await route.fulfill({ json: answer });
    });
    for (const look of ['light', 'dark'] as const) {
      const p = await pageFor(page, look);
      await open(p, RUNS, WIDE, look, '&view=table');
      await expect(part(rows(p).first(), 'date')).toHaveText('Dec 13 2026 07:18 PM', { useInnerText: true });
      const clipped = await rows(p).locator('[data-cell="date"]').evaluateAll(tds => tds
        .filter(td => td.scrollWidth > td.clientWidth + 1 || [...td.querySelectorAll('span')].some(span => span.getBoundingClientRect().right > td.getBoundingClientRect().right + 1))
        .map(td => (td as HTMLElement).innerText));
      expect(clipped, look).toEqual([]);
      await p.screenshot({ path: `test-pictures/library-runs-table/table-en-us-1440-${look}.png` });
    }
  });
});

test.describe('pictures for review', () => {
  for (const look of ['light', 'dark'] as const) {
    for (const size of [WIDE, PHONE]) {
      test(`the list, the open run and the first visit, ${size.width} px, ${look}`, async ({ page }) => {
        // The runs drawn open hold their files, as a run the server keeps whole does.
        await serveFile(page, 'fixture-run-1-leader-1');
        await serveFile(page, 'fixture-run-2-leader-1');
        await open(page, RUNS, size, look);
        await expect(rows(page).first()).toBeVisible();
        if (size === WIDE) await expect(runPanel(page).getByTestId('library-run-leader')).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(500);
        await page.screenshot({ path: `test-pictures/library-runs-table/after-runs-${size.width}-${look}.png` });
        // A run of the visitor's pressed open: beside the list at 1,440 px, the tab's width at 390.
        await rows(page).nth(1).click();
        await expect(runPanel(page).getByTestId('library-run-leader')).toBeVisible();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `test-pictures/library-runs-table/after-panel-${size.width}-${look}.png` });
        await open(page, EXAMPLES, size, look);
        await expect(rows(page).first()).toBeVisible();
        if (size === PHONE) await rows(page).first().click();
        await expect(panel(page).getByTestId('watch-grid-panel').first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(800);
        await page.screenshot({ path: `test-pictures/library-runs-table/after-first-visit-${size.width}-${look}.png` });
        if (size === PHONE) {
          await (await runKey(page, 'Reports')).waitFor();
          await page.screenshot({ path: `test-pictures/library-runs-table/after-more-${size.width}-${look}.png` });
        }
      });

      test(`the list of a visitor whose one run is kept in this browser only, ${size.width} px, ${look}`, async ({ page }) => {
        await keepInBrowser(page);
        await open(page, EXAMPLES, size, look);
        await expect(panel(page).getByRole('region', { name: 'Kept in this browser only', exact: true }).locator('tbody tr[data-run-card]')).toHaveCount(1);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(500);
        await page.screenshot({ path: `test-pictures/library-runs-table/kept-${size.width}-${look}.png` });
      });
    }

    test(`the table of 1,248 runs with two chosen, and a run of 12 leaders open, 1440 px, ${look}`, async ({ page }) => {
      await open(page, MANY, WIDE, look, '&view=table&page=7');
      await expect(rows(page)).toHaveCount(24);
      await rows(page).nth(0).getByRole('checkbox').check();
      await rows(page).nth(1).getByRole('checkbox').check();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: `test-pictures/library-runs-table/after-table-1440-${look}.png` });
      // The table's foot: the pager with its numbered keys, its jump and the page line.
      await pager(page).scrollIntoViewIfNeeded();
      await expect(pager(page).getByText('Page 7 of 52', { exact: true })).toBeVisible();
      // Scrolled, the column headers stand at the tab's top edge: no row shows above them.
      const above = await panel(page).evaluate(tab => tab.querySelector('thead th:nth-child(2)')!.getBoundingClientRect().top
        - tab.querySelector('[data-view="table"]')!.getBoundingClientRect().top);
      expect(Math.abs(above), 'the headers at the tab\'s top edge').toBeLessThanOrEqual(1);
      await page.screenshot({ path: `test-pictures/library-runs-table/after-table-foot-1440-${look}.png` });
      const other = await pageFor(page, look);
      await serveFile(other, 'fixture-run-3-leader-1', 'Sarah Lindgren');
      await open(other, RUNS, WIDE, look, '&runId=fixture-run-3');
      await expect(other.getByTestId('library-run-panel').getByRole('region', { name: /^Leaders, ranked by/ })).toBeVisible();
      await other.waitForTimeout(500);
      await other.screenshot({ path: `test-pictures/library-runs-table/after-many-leaders-1440-${look}.png` });
    });

    test(`the Library under the saved-run line: the list with its run open and the table's foot, 1440 and 390 px, ${look}`, async ({ page, request }) => {
      // A saved run on screen: Watch's line stands under the header on every tab, the Library's included.
      const replayOf = async (server: string) => {
        const { examples } = await (await request.get(`${server}/sessions/examples`)).json() as { examples: Array<{ id: string }> };
        return `&replay=${encodeURIComponent(examples[0]!.id)}`;
      };
      const line = page.getByRole('region', { name: 'Run', exact: true });
      const under = async (label: string) => {
        const [head, title] = [(await line.boundingBox())!, (await panel(page).getByRole('heading', { name: 'Library', level: 2 }).boundingBox())!];
        expect(title.y, `${label}: the Library starts under the saved-run line`).toBeGreaterThanOrEqual(head.y + head.height - 1);
      };
      await serveFile(page, 'fixture-run-1-leader-1');
      for (const size of [WIDE, PHONE]) {
        await open(page, RUNS, size, look, await replayOf(RUNS));
        await expect(line).toBeVisible();
        await expect(rows(page).first()).toBeVisible();
        if (size === WIDE) await expect(runPanel(page).getByTestId('library-run-leader')).toBeVisible();
        await under(`the list, ${size.width} px`);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.waitForTimeout(500);
        await page.screenshot({ path: `test-pictures/library-runs-table/saved-run-list-${size.width}-${look}.png` });
        if (size === PHONE) {
          // On a phone a run opens on a press, at the tab's width, under the same line.
          await rows(page).first().click();
          await expect(runPanel(page).getByTestId('library-run-leader')).toBeVisible();
          await page.waitForTimeout(300);
          await page.screenshot({ path: `test-pictures/library-runs-table/saved-run-open-${size.width}-${look}.png` });
        }
        await open(page, MANY, size, look, `&view=table&page=7${await replayOf(MANY)}`);
        await expect(line).toBeVisible();
        await expect(rows(page)).toHaveCount(24);
        await under(`the table, ${size.width} px`);
        await pager(page).scrollIntoViewIfNeeded();
        await expect(pager(page).getByText(size === WIDE ? 'Page 7 of 52' : '7 of 52', { exact: true })).toBeVisible();
        await page.waitForTimeout(300);
        await page.screenshot({ path: `test-pictures/library-runs-table/saved-run-table-foot-${size.width}-${look}.png` });
      }
    });

    test(`the foot of 1,248 runs at 390 px, the pager under the list, ${look}`, async ({ page }) => {
      await open(page, MANY, PHONE, look, '&view=table&page=7');
      await expect(rows(page)).toHaveCount(24);
      await pager(page).scrollIntoViewIfNeeded();
      await expect(pager(page).getByText('7 of 52', { exact: true })).toBeVisible();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: `test-pictures/library-runs-table/after-table-foot-390-${look}.png` });
    });
  }
});
