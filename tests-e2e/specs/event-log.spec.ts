/**
 * The Event Log (issue #441): a run's events as a table in the page's own
 * column, with one row of controls.
 *
 * The page talks to the real server over HTTP
 * (tests-e2e/support/run-view-server.ts), whose stored run is the hosted
 * demo's example: 221 events of 15 kinds, two leaders, six turns. A live
 * run's events come from a feed the test writes, a run of 33,150 events from
 * a file it drops on the page.
 *
 * - At 1440 and 390 px in both looks the log says "221 events", its table
 *   stands on the header's edges with its first row in the panel's first 30
 *   per cent, no word is under 15 px and what happened is 18 px, every row
 *   and control is 44 px tall, and axe finds nothing.
 * - From 320 to 1440 px the controls are one row and nothing scrolls
 *   sideways: every column from 768 px, no kind column from 600, two lines a
 *   row below that and at 200 per cent text. On a phone on its side the panel
 *   scrolls whole, so its rows have the height the controls held, and Go to
 *   latest holds to its foot once the panel is 150 px tall.
 * - A row opens in place on its data, with Copy, by press and by key; the
 *   words a model wrote carry their mark. The rows are one stop of the Tab
 *   key, with the arrow keys, Page Up, Page Down, Home and End between them.
 * - The kinds are tick boxes with counts behind one key, which Escape, a
 *   press outside and its Close key shut; the filters hold over a reload; and
 *   every address the log had opens on the rows it opened on.
 * - With no run, no match, a run still being read, a run that did not load,
 *   a saved run that is not there and a page offline the log says so.
 * - A log scrolled to its end follows new events; elsewhere Go to latest goes
 *   there. A screen reader hears each new event, and past ten a second a count.
 * - A run of 33,150 events shows its first rows within a second and renders
 *   under 200, wherever it is scrolled.
 *
 * Pictures, and what the large run measured, go to test-pictures/event-log/,
 * which CI uploads.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axeFindings, measureReadability, rowsOnOneRow } from '../support/first-screen-measure.js';
import { openTab, scaleText } from '../support/frame.js';
import { openHeldFeed } from '../support/held-feed.js';
import { frameOf, frameWords } from '../support/page-frame.js';
import { frame } from '../support/run-frames.js';
import { RUN_LABELS } from '../support/run-view.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on a local server of their own.');
test.skip(process.env.RUN_VIEW_FIXTURE !== '1', "Set RUN_VIEW_FIXTURE=1 to start the stored runs' server (playwright.config.ts).");

const SERVER = 'http://127.0.0.1:3507';
const LIVE = 'http://127.0.0.1:3456';
const PICTURES = 'test-pictures/event-log';
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

interface LogEvent { type: string; leader: string; data: Record<string, unknown> }
/** The example run's events as the page holds them: its `sim` frames, and its `status` frames with no leader. */
const EXAMPLE: LogEvent[] = gunzipSync(readFileSync(new URL('../fixtures/example-run.jsonl.gz', import.meta.url)))
  .toString('utf8').trim().split('\n')
  .map(line => JSON.parse(line) as [string, Record<string, unknown>])
  .flatMap(([event, data]) => (event === 'sim' ? [data as unknown as LogEvent] : event === 'status' ? [{ type: 'status', leader: '', data }] : []));
/** The example run's kinds, each with how many events it has. */
const KINDS = [...EXAMPLE.reduce((counts, { type }) => counts.set(type, (counts.get(type) ?? 0) + 1), new Map<string, number>())]
  .sort(([a], [b]) => (a < b ? -1 : 1));
/** Aria Chen's decision of turn 1, event 24: a model's own words. */
const DECISION = 24;
const DECIDED = 'Land at Valles Marineris rim and force the colony onto the high-upside frontier position.';
/** A row's name: its cells with a pause between two, as a screen reader reads them. */
const named = (...cells: Array<string | number>): string => cells.join(' , ');

test.use({ baseURL: SERVER, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC' });
test.beforeAll(() => { mkdirSync(PICTURES, { recursive: true }); });

const panel = (page: Page): Locator => page.locator('[data-event-log]');
const log = (page: Page): Locator => page.getByRole('log', { name: 'Event log', exact: true });
const count = (page: Page): Locator => page.locator('[data-log-count]');
const rows = (page: Page): Locator => log(page).locator('[data-log-row]');
const row = (page: Page, place: number): Locator => log(page).locator(`[data-log-row="${place}"]`);
const find = (page: Page): Locator => panel(page).getByRole('searchbox', { name: /^Find in events/ });
const kindsKey = (page: Page): Locator => panel(page).getByRole('button', { name: /^(?:All (?:\d+ )?kinds|\d+ kinds?)$/ });
const kindsList = (page: Page): Locator => page.getByRole('dialog', { name: 'Kinds', exact: true });
const kindBox = (list: Locator, kind: string): Locator => list.getByRole('checkbox', { name: new RegExp(`^${kind}\\b`) });
const filtersKey = (page: Page): Locator => panel(page).getByRole('button', { name: /^Filters(?:, \d)?$/ });
const filtersSheet = (page: Page): Locator => page.getByRole('dialog', { name: 'Filters', exact: true });
const turn = (within: Locator, end: 'From' | 'To'): Locator => within.getByRole('group', { name: 'Turns' }).getByRole('spinbutton', { name: end, exact: true });
const latest = (page: Page): Locator => log(page).getByRole('button', { name: 'Go to latest', exact: true });
const spoken = (page: Page): Locator => log(page).locator('[data-log-spoken]');

/** The places in the run of the rows rendered, in their order. */
const placesOf = (page: Page): Promise<number[]> => rows(page).evaluateAll(all => all.map(el => Number((el as HTMLElement).dataset.logRow)));

async function useLook(page: Page, look: Look): Promise<void> {
  await page.addInitScript(theme => { window.localStorage.setItem('paracosm-theme', theme); }, look);
}

async function exampleId(page: Page): Promise<string> {
  const answer = await page.request.get(`${SERVER}/sessions`);
  expect(answer.ok()).toBe(true);
  const { sessions } = await answer.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const stored = sessions.find(session => session.scenarioName === RUN_LABELS.example);
  expect(stored, `the server stores "${RUN_LABELS.example}"`).toBeDefined();
  return stored!.id;
}

/** The address of the example run's log, with what `more` adds to it. */
const logAddress = (id: string, more = ''): string => `/sim?replay=${encodeURIComponent(id)}&tab=settings&sub=log${more}`;

async function openLog(page: Page, { size = WIDE, look = 'dark', more = '' }: { size?: { width: number; height: number }; look?: Look; more?: string } = {}): Promise<string> {
  await page.setViewportSize(size);
  await useLook(page, look);
  const id = await exampleId(page);
  await page.goto(logAddress(id, more));
  await expect(count(page)).toHaveText(/221 events$/, { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  return id;
}

/** What holds more than its width, of the page, the log, its rows and an open row's data: nothing should. */
const sideways = (page: Page): Promise<string[]> => page.evaluate(() => {
  const list = document.querySelector('[data-log-row]')?.closest('[data-windowed]') ?? null;
  return ([['the page', document.scrollingElement], ['the log', document.querySelector('[data-event-log]')], ['the rows', list?.parentElement ?? null],
    ...[...document.querySelectorAll('[data-event-log] pre')].map(el => ['the data', el] as const)] as Array<[string, Element | null]>)
    .filter(([, el]) => el !== null && el.scrollWidth > el.clientWidth)
    .map(([what, el]) => `${what}: ${el!.scrollWidth} in ${el!.clientWidth} px`);
});

/** Scrolls the example run's list to an event, as a reader does: rows out of view are not rendered. */
async function reach(page: Page, place: number): Promise<Locator> {
  await rows(page).first().evaluate((first, share) => {
    let box = first.parentElement!;
    while (getComputedStyle(box).overflowY !== 'auto') box = box.parentElement!;
    box.scrollTop = box.scrollHeight * share - box.clientHeight / 2;
  }, place / EXAMPLE.length);
  await expect(row(page, place)).toBeInViewport({ ratio: 0.9 });
  return row(page, place);
}

test.describe('the example run', () => {
  for (const look of LOOKS) {
    for (const size of [WIDE, PHONE]) {
      // What the log looks like, before anything about it is held to: the picture stands whatever the checks find.
      test(`${size.width} px, ${look}: pictured as it opens`, async ({ page }) => {
        await page.setViewportSize(size);
        await useLook(page, look);
        await page.goto(logAddress(await exampleId(page)));
        await expect(log(page)).toContainText('promotion', { timeout: 30_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `${PICTURES}/${size.width}-${look}-as-it-opens.png` });
      });

      test(`${size.width} px, ${look}: stands in the page's column at reading size, its first row in the first 30 per cent`, async ({ page }) => {
        await openLog(page, { size, look });
        await expect(count(page)).toHaveText('221 events');
        await expect(count(page)).toBeVisible();

        const edges = await frameOf(page, { scope: '[data-event-log]' });
        const label = frameWords('the event log', edges);
        expect(Math.abs(edges.content.left - edges.header.left), label).toBeLessThanOrEqual(1);
        expect(Math.abs(edges.content.right - edges.header.right), label).toBeLessThanOrEqual(1);
        expect(edges.outside, label).toEqual([]);

        const tab = (await page.locator('#tabpanel-settings').boundingBox())!;
        const first = (await row(page, 0).boundingBox())!;
        expect((first.y - tab.y) / tab.height, 'where the first row starts in the panel').toBeLessThanOrEqual(0.3);

        await (await reach(page, DECISION)).click();
        await expect(row(page, DECISION)).toHaveAttribute('aria-expanded', 'true');
        await page.mouse.move(0, 0);
        await page.screenshot({ path: `${PICTURES}/${size.width}-${look}-open-event.png` });

        // What happened is body text, 18 px and 12 to 1; no other word is under 15 px and 7 to 1; no edge under 4.5 to 1.
        expect(await measureReadability(page, '[data-event-log]')).toEqual([]);
        expect(await count(page).evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize)), 'the count').toBeGreaterThanOrEqual(15);
        expect(await axeFindings(page, '[data-event-log]')).toEqual([]);
        expect(await sideways(page)).toEqual([]);

        const heights = await panel(page).locator('button, input, select').evaluateAll(all => all
          .filter(el => (el as HTMLElement).offsetParent !== null)
          .map(el => ({ what: el.getAttribute('aria-label') ?? el.textContent ?? '', height: (el.tagName === 'SELECT' ? el.parentElement! : el).getBoundingClientRect().height }))
          .filter(({ height }) => height < 44));
        expect(heights, 'controls and rows under 44 px').toEqual([]);
      });
    }
  }

  test('from 320 to 1440 px the controls are one row, and the columns follow the width', async ({ page }) => {
    test.setTimeout(120_000);
    await openLog(page);
    /** Where a row draws its kind, null where it draws none, and what happened; and what of its cells is cut or past its edges. */
    const cells = async () => (await reach(page, DECISION)).evaluate(el => {
      const words = [...el.querySelectorAll('span')];
      const cell = (text: string) => words.find(one => one.textContent === text)!;
      const what = el.querySelector('[data-text]')!.getBoundingClientRect();
      const kind = cell('decision_made').getBoundingClientRect();
      const row = el.getBoundingClientRect();
      return {
        kind: kind.width > 2 ? { top: kind.top, left: kind.left } : null,
        what: { bottom: what.bottom, right: what.right },
        cut: ['Aria Chen', 'decision_made'].filter(text => cell(text).scrollWidth > cell(text).clientWidth),
        // What happened, and each cell beside or under it; what a cell cuts inside itself is not past the row.
        past: [...el.querySelectorAll('[data-text], [data-text] ~ span > span')].filter(one => one.getBoundingClientRect().right > row.right).map(one => one.textContent),
      };
    });
    for (const width of [320, 360, 390, 599, 600, 767, 768, 1024, 1100, 1440]) {
      await test.step(`${width} px`, async () => {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        expect(await rowsOnOneRow(page), 'the controls').toEqual([]);
        expect(await sideways(page), 'sideways').toEqual([]);
        await expect(find(page)).toBeVisible();
        await expect(count(page)).toBeVisible();
        const { kind, what, cut, past } = await cells();
        expect(cut, 'the leader and the kind are whole').toEqual([]);
        expect(past, 'nothing stands past the row').toEqual([]);
        if (width < 600) expect(kind!.top, 'the kind under what happened').toBeGreaterThanOrEqual(what.bottom - 1);
        else if (width < 768) expect(kind, 'no kind column').toBeNull();
        else expect(kind!.left, 'the kind right of what happened').toBeGreaterThanOrEqual(what.right);
        if (width < 600) await expect(filtersKey(page)).toBeVisible();
        if (width === 1440 || width === 1100) await expect(kindsKey(page)).toBeVisible();
      });
    }
  });

  test('with every filter set the controls are still one row, at each width', async ({ page }) => {
    test.setTimeout(120_000);
    await openLog(page, { more: '&logQuery=score&logTypes=forge_attempt,specialist_done,decision_made&logLeader=Aria%20Chen&logTurnMin=1&logTurnMax=4#log=mars_landing_site_score&logExact=1' });
    for (const width of [320, 390, 600, 768, 1007, 1008, 1100, 1440]) {
      await test.step(`${width} px`, async () => {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        expect(await rowsOnOneRow(page), 'the controls').toEqual([]);
        expect(await sideways(page), 'sideways').toEqual([]);
        const edges = await frameOf(page, { scope: '[data-event-log]' });
        expect(edges.outside, frameWords(`${width} px`, edges)).toEqual([]);
        for (const name of ['Clear tool filter', 'Reset filters']) await expect(panel(page).getByRole('button', { name, exact: true })).toBeVisible();
        const room = (await find(page).boundingBox())!.width;
        expect(room, 'the width of Find').toBeGreaterThanOrEqual(120);
      });
    }
    await page.setViewportSize(WIDE);
    await page.screenshot({ path: `${PICTURES}/1440-dark-every-filter-set.png` });
    await page.setViewportSize(PHONE);
    await page.screenshot({ path: `${PICTURES}/390-dark-every-filter-set.png` });
  });

  test('at 200 per cent text a row is two lines and nothing scrolls sideways; at 320 px an open event wraps', async ({ page }) => {
    await openLog(page);
    await scaleText(page, 2);
    await expect(filtersKey(page), 'the row folds behind Filters').toBeVisible();
    const [what, second] = await row(page, 0).evaluate(el => ['[data-text]', ':scope > :last-child'].map(cell => {
      const { top, bottom, width } = el.querySelector(cell)!.getBoundingClientRect();
      return { top, bottom, width };
    }));
    expect(second.width).toBeGreaterThan(2);
    expect(second.top, 'the kind stands under what happened').toBeGreaterThanOrEqual(what.bottom - 1);
    expect(await rowsOnOneRow(page)).toEqual([]);
    expect(await sideways(page)).toEqual([]);

    await page.setViewportSize({ width: 320, height: 844 });
    await page.reload();
    await expect(count(page)).toHaveText('221 events', { timeout: 30_000 });
    await (await reach(page, DECISION)).click();
    await expect(log(page).getByRole('group', { name: `The data of event ${DECISION}` })).toBeVisible();
    expect(await sideways(page)).toEqual([]);
  });

  test('on a phone on its side the panel scrolls whole, the keyboard reaches its end, and Go to latest holds to its foot where a row fits over it', async ({ page }) => {
    /** A row stands whole in the panel, and over Go to latest while that key shows. */
    const inView = (place: number) => expect(async () => {
      const box = (await row(page, place).boundingBox({ timeout: 2_000 }))!;
      const within = (await panel(page).boundingBox({ timeout: 2_000 }))!;
      const key = (await latest(page).count()) > 0 ? await latest(page).boundingBox({ timeout: 2_000 }) : null;
      expect(box.y, `row ${place} under the panel's top`).toBeGreaterThanOrEqual(within.y - 1);
      expect(box.y + box.height, `row ${place} over the panel's foot`).toBeLessThanOrEqual((key?.y ?? within.y + within.height) + 1);
    }).toPass({ timeout: 5_000 });
    const focused = (): Promise<number> => page.evaluate(() => Number((document.activeElement as HTMLElement).dataset.logRow));

    // 390 px tall, with a saved run's line and its verdict over the tabs: the
    // panel is too short for a key over its rows, so it shows none.
    await openLog(page, { size: { width: 844, height: 390 } });
    await page.screenshot({ path: `${PICTURES}/844x390-dark-as-it-opens.png` });
    expect((await panel(page).boundingBox())!.height, 'the panel is too short for Go to latest').toBeLessThan(150);
    await row(page, 0).focus();
    await page.keyboard.press('PageDown');
    const paged = await focused();
    expect(paged).toBeGreaterThan(0);
    await inView(paged);
    await expect(find(page), 'the controls scroll away with the rows').not.toBeInViewport();
    await expect(latest(page), 'no key over a panel this short').toHaveCount(0);
    expect(await rows(page).count(), 'rows in the page').toBeLessThan(60);
    await page.keyboard.press('End');
    await expect(row(page, 220)).toBeFocused();
    await inView(220);
    await page.keyboard.press('Home');
    await expect(row(page, 0)).toBeFocused();
    await inView(0);
    expect(await sideways(page)).toEqual([]);

    // The same short window with more room: the key holds to the panel's
    // foot, and a row the keyboard reaches stops over it.
    await page.setViewportSize({ width: 844, height: 500 });
    await expect(latest(page)).toBeInViewport({ ratio: 0.9 });
    await page.screenshot({ path: `${PICTURES}/844x500-dark-go-to-latest.png` });
    await page.keyboard.press('PageDown');
    const further = await focused();
    expect(further).toBeGreaterThan(1);
    await inView(further);
    await latest(page).click();
    await expect(row(page, 220)).toBeFocused();
    await expect(latest(page)).toHaveCount(0);
    await inView(220);
    await page.keyboard.press('Home');
    await expect(row(page, 0)).toBeFocused();
    await expect(latest(page)).toBeInViewport({ ratio: 0.9 });
    await inView(0);
    expect(await sideways(page)).toEqual([]);
  });

  test('an event opens in place on its data, copies it and carries its mark, and shuts again', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SERVER });
    await openLog(page);
    await expect(row(page, 5)).toHaveAccessibleName(named(5, 'Landfall', 'Turn 1', 'Aria Chen', 'turn_start'));
    await expect(row(page, 0), 'an event with no turn and no leader').toHaveAccessibleName(named(0, 'The run is starting: 6 turns.', 'status'));
    const event = await reach(page, DECISION);
    await expect(event).toHaveAttribute('aria-expanded', 'false');
    await expect(event).toHaveAccessibleName(named(DECISION, DECIDED, 'Turn 1', 'Aria Chen', 'decision_made'));
    await expect(event.locator('[data-ai-generated="true"]')).toHaveText(DECIDED);
    // The outcome is Paracosm's sentence, and carries no mark.
    await expect(row(page, DECISION + 1)).toHaveAccessibleName(named(DECISION + 1, 'Risky choice, it worked.', 'Turn 1', 'Aria Chen', 'outcome'));
    await expect(row(page, DECISION + 1).locator('[data-ai-generated]')).toHaveCount(0);

    await event.click();
    await expect(event).toHaveAttribute('aria-expanded', 'true');
    const data = log(page).getByRole('group', { name: `The data of event ${DECISION}`, exact: true });
    await expect(data).toBeInViewport({ ratio: 0.9 });
    const text = JSON.stringify(EXAMPLE[DECISION].data, null, 2);
    expect(await data.textContent()).toBe(text);
    expect(await data.evaluate(el => el.closest('[data-ai-generated="true"]') !== null)).toBe(true);

    await log(page).getByRole('button', { name: `Copy event ${DECISION}`, exact: true }).click();
    await expect(log(page).getByText('Copied', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);

    // A second row opens beside it, and each shuts on its own.
    await row(page, DECISION + 1).click();
    await expect(log(page).locator('[aria-expanded="true"]')).toHaveCount(2);
    await event.click();
    await expect(data).toHaveCount(0);
    await expect(log(page).locator('[aria-expanded="true"]')).toHaveCount(1);
  });

  test('a refused clipboard says so and leaves the text to copy by hand', async ({ page }) => {
    await page.addInitScript(() => {
      const writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    });
    await openLog(page);
    await row(page, 3).click();
    await log(page).getByRole('button', { name: 'Copy event 3', exact: true }).click();
    await expect(log(page).getByText('Could not copy. Select the text and copy it.', { exact: true })).toBeVisible();
    await expect(log(page).getByText('Copied', { exact: true })).toHaveCount(0);
  });

  test('with the keyboard: the controls in their order, then the rows as one stop with the arrow keys between them', async ({ page }) => {
    await openLog(page);
    await find(page).focus();
    for (const next of [
      kindsKey(page),
      panel(page).getByRole('combobox', { name: 'Leader', exact: true }),
      turn(panel(page), 'From'),
      turn(panel(page), 'To'),
      row(page, 0),
    ]) {
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
    }
    await page.keyboard.press('Tab');
    await expect(latest(page), 'the rows are one stop').toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(row(page, 0)).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(row(page, 2)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(row(page, 1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(row(page, 1)).toHaveAttribute('aria-expanded', 'true');
    // An open row's data and its Copy key follow the row.
    await page.keyboard.press('Tab');
    await expect(log(page).getByRole('group', { name: 'The data of event 1', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(log(page).getByRole('button', { name: 'Copy event 1', exact: true })).toBeFocused();
    await row(page, 1).focus();
    await page.keyboard.press('Space');
    await expect(row(page, 1)).toHaveAttribute('aria-expanded', 'false');

    await page.keyboard.press('PageDown');
    const paged = await page.evaluate(() => Number((document.activeElement as HTMLElement).dataset.logRow));
    expect(paged).toBeGreaterThan(5);
    expect(paged).toBeLessThan(25);
    await expect(row(page, paged)).toBeInViewport({ ratio: 0.9 });
    // The last row is not rendered yet: End renders it and gives it focus.
    await expect(row(page, 220)).toHaveCount(0);
    await page.keyboard.press('End');
    await expect(row(page, 220)).toBeFocused();
    await expect(row(page, 220)).toBeInViewport({ ratio: 0.9 });
    await page.keyboard.press('Home');
    await expect(row(page, 0)).toBeFocused();
    await expect(row(page, 0)).toBeInViewport({ ratio: 0.9 });
  });

  test('the kinds are tick boxes with their counts, and Escape, a press outside and Close shut them', async ({ page }) => {
    const id = await openLog(page);
    const key = kindsKey(page);
    const list = kindsList(page);
    await expect(key).toHaveText('All 15 kinds');
    await key.click();
    await expect(list.getByRole('checkbox')).toHaveCount(15);
    expect(await list.locator('label').evaluateAll(all => all.map(el => (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim())))
      .toEqual(KINDS.map(([kind, events]) => `${kind} ${events}`));
    await expect(list.getByRole('checkbox', { checked: true })).toHaveCount(0);
    await page.screenshot({ path: `${PICTURES}/1440-dark-kinds.png` });

    // Each tick applies at once and the list stays open for the next.
    await kindBox(list, 'decision_made').check();
    await expect(count(page)).toHaveText('12 of 221 events');
    await kindBox(list, 'outcome').check();
    await expect(key).toHaveText('2 kinds');
    await expect(count(page)).toHaveText('24 of 221 events');
    // The rows keep the numbers they have in the run.
    expect((await placesOf(page)).slice(0, 6)).toEqual([24, 25, 34, 35, 66, 67]);
    expect(new URL(page.url()).searchParams.get('logTypes')).toBe('decision_made,outcome');
    expect(new URL(page.url()).searchParams.get('replay')).toBe(id);
    expect(await measureReadability(page, '[data-event-log]')).toEqual([]);
    expect(await axeFindings(page, '[data-event-log]')).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(key).toBeFocused();
    await key.click();
    await list.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(list).toHaveCount(0);
    await expect(key).toBeFocused();
    await key.click();
    await count(page).click();
    await expect(list).toHaveCount(0);

    // Unticking the last kind shows every kind again.
    await key.click();
    await kindBox(list, 'decision_made').uncheck();
    await kindBox(list, 'outcome').uncheck();
    await expect(key).toHaveText('All 15 kinds');
    await expect(count(page)).toHaveText('221 events');
    expect(new URL(page.url()).searchParams.has('logTypes')).toBe(false);
  });

  test('Find, the leader and the turns narrow the rows, and each clears by itself or with Reset filters', async ({ page }) => {
    await openLog(page);
    const reset = panel(page).getByRole('button', { name: 'Reset filters', exact: true });
    await expect(reset, 'nothing to reset').toHaveCount(0);

    // Words a row says, that no field the search read before holds.
    await find(page).fill('valles marineris rim');
    await expect(count(page)).toHaveText('1 of 221 events');
    expect(await placesOf(page)).toEqual([DECISION]);
    await expect(reset).toBeVisible();
    await panel(page).getByRole('button', { name: 'Clear the search', exact: true }).click();
    await expect(find(page)).toBeFocused();
    await expect(count(page)).toHaveText('221 events');

    const leader = panel(page).getByRole('combobox', { name: 'Leader', exact: true });
    expect(await leader.locator('option').allTextContents()).toEqual(['All leaders', 'Aria Chen', 'Dietrich Voss']);
    await leader.selectOption('Dietrich Voss');
    await expect(count(page)).toHaveText('110 of 221 events');
    await turn(panel(page), 'From').fill('2');
    await turn(panel(page), 'To').fill('3');
    await expect.poll(() => new URL(page.url()).search).toContain('logTurnMin=2&logTurnMax=3');
    await expect(rows(page).first()).toHaveAccessibleName(/ , Turn 2 , Dietrich Voss , /);
    await panel(page).getByRole('button', { name: 'Clear turn range', exact: true }).click();
    await expect(turn(panel(page), 'To')).toHaveValue('6');
    await expect(count(page)).toHaveText('110 of 221 events');

    // The larger turn typed first, and "12" typed over a smaller one: neither end moves the other.
    await turn(panel(page), 'From').fill('5');
    await turn(panel(page), 'To').fill('1');
    await expect(turn(panel(page), 'From')).toHaveValue('5');
    await expect.poll(() => new URL(page.url()).search).toContain('logTurnMin=1&logTurnMax=5');
    await turn(panel(page), 'To').fill('12');
    await expect.poll(() => new URL(page.url()).search).toContain('logTurnMin=5&logTurnMax=12');

    await reset.click();
    await expect(find(page)).toBeFocused();
    await expect(reset).toHaveCount(0);
    await expect(leader).toHaveValue('');
    await expect(count(page)).toHaveText('221 events');
    expect([...new URL(page.url()).searchParams.keys()].filter(name => name.startsWith('log'))).toEqual([]);
  });

  test('on a phone two kinds and turns 2 to 4 hold over a reload, rows and address alike', async ({ page }) => {
    await openLog(page, { size: PHONE, look: 'light' });
    await filtersKey(page).click();
    const sheet = filtersSheet(page);
    await expect(sheet.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
    await page.screenshot({ path: `${PICTURES}/390-light-filters.png` });
    expect(await measureReadability(page, '[data-event-log]')).toEqual([]);
    expect(await axeFindings(page, '[data-event-log]')).toEqual([]);
    await kindBox(sheet, 'decision_made').check();
    await kindBox(sheet, 'outcome').check();
    await turn(sheet, 'From').fill('2');
    await turn(sheet, 'To').fill('4');
    await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(filtersKey(page)).toBeFocused();
    await expect(filtersKey(page)).toHaveText('Filters, 2');

    const kept = [66, 67, 69, 70, 102, 103, 105, 106, 137, 138, 147, 148];
    await expect(count(page)).toHaveText('12 of 221 events');
    expect(await placesOf(page)).toEqual(kept);
    const address = page.url();
    await page.reload();
    await expect(count(page)).toHaveText('12 of 221 events', { timeout: 30_000 });
    expect(await placesOf(page)).toEqual(kept);
    expect(page.url()).toBe(address);
    await expect(filtersKey(page)).toHaveText('Filters, 2');
    await page.screenshot({ path: `${PICTURES}/390-light-filtered.png` });

    await panel(page).getByRole('button', { name: 'Reset filters', exact: true }).click();
    await expect(filtersKey(page)).toBeFocused();
    await expect(count(page)).toHaveText('221 events');
  });

  // Each address with the events it opened on before the log was redrawn, by their place in the run.
  const ADDRESSES: Array<[string, number[]]> = [
    ['&logTypes=decision_made&logLeader=Aria%20Chen&logTurnMin=2&logTurnMax=4', [66, 102, 137]],
    ['&logTypes=decision_made&logTurnMin=4&logTurnMax=2', [66, 69, 102, 105, 137, 147]],
    ['&logQuery=perchlorate_response', [54, 55]],
    ['#log=perchlorate_response', [54, 55, 61, 62, 94]],
    ['#log=mars_landing_site_score&logExact=1', [16, 17, 18, 20, 21, 22, 56]],
    ['&logLeader=Aria%20Chen#log=mars_landing_site_score&logExact=1', [16, 17, 20, 22, 56]],
  ];
  test('every address the log had opens on the rows it opened on', async ({ page }) => {
    test.setTimeout(120_000);
    const id = await openLog(page);
    for (const [more, places] of ADDRESSES) {
      await test.step(more, async () => {
        // A hash alone is no navigation: each address is opened from another page.
        await page.goto('about:blank');
        await page.goto(logAddress(id, more));
        await expect(count(page)).toHaveText(`${places.length} of 221 events`, { timeout: 30_000 });
        expect(await placesOf(page)).toEqual(places);
      });
    }
    // The addresses from before the log was a tab of Settings.
    for (const address of [`/sim?replay=${encodeURIComponent(id)}&tab=log`, `/sim?replay=${encodeURIComponent(id)}#log`]) {
      await page.goto('about:blank');
      await page.goto(address);
      await expect(count(page), address).toHaveText('221 events', { timeout: 30_000 });
    }
  });

  test('a tool named in the hash stands in the row, and its key shows every event again', async ({ page }) => {
    await openLog(page);
    await page.evaluate(() => { window.location.hash = 'log=mars_landing_site_score&logExact=1'; });
    await expect(count(page)).toHaveText('7 of 221 events');
    await expect(panel(page).getByText('mars_landing_site_score', { exact: true })).toBeVisible();
    await panel(page).getByRole('button', { name: 'Clear tool filter', exact: true }).click();
    await expect(count(page)).toHaveText('221 events');
    await expect(find(page)).toBeFocused();
    expect(new URL(page.url()).hash).toBe('');
  });
});

test.describe('what the log says with no rows to show', () => {
  test('nothing matched: it says so, a screen reader hears the count, and Reset filters brings the rows back', async ({ page }) => {
    await openLog(page);
    await find(page).fill('no such words');
    await expect(log(page).getByText('No event matches.', { exact: true })).toBeVisible();
    await expect(count(page)).toHaveText('0 of 221 events');
    await expect(spoken(page)).toHaveText('0 of 221 events');
    await page.screenshot({ path: `${PICTURES}/1440-dark-no-match.png` });
    // The key goes with the message: focus stands on the log, and its rows are next.
    await log(page).getByRole('button', { name: 'Reset filters', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(count(page)).toHaveText('221 events');
    await expect(row(page, 0)).toBeVisible();
    await expect(log(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(row(page, 0)).toBeFocused();
  });

  test('no run: it says how one gets there, with a link to Run', async ({ page }) => {
    await useLook(page, 'dark');
    await page.goto(`${LIVE}/sim?tab=settings&sub=log`);
    await expect(panel(page).getByText('No events yet. Start a run and each one lists here as it happens.', { exact: true })).toBeVisible();
    await expect(find(page), 'nothing to find in').toHaveCount(0);
    expect(await measureReadability(page, '[data-event-log]')).toEqual([]);
    await page.screenshot({ path: `${PICTURES}/1440-dark-no-run.png` });
    await panel(page).getByRole('link', { name: 'Go to Run', exact: true }).click();
    await expect(page.getByRole('main', { name: 'Run' })).toBeVisible();
    await expect(page).toHaveURL(/tab=quickstart/);
  });

  test('a saved run that is not on the server: it says so, and Go to Run leaves it behind', async ({ page }) => {
    await page.goto('/sim?replay=no-such-run&tab=settings&sub=log');
    await expect(panel(page).getByText('This saved run could not be found. Check the replay link, or start a new run.', { exact: true })).toBeVisible();
    await panel(page).getByRole('link', { name: 'Go to Run', exact: true }).click();
    await expect(page).toHaveURL(/tab=quickstart/);
    expect(new URL(page.url()).searchParams.has('replay')).toBe(false);
  });

  test('a run still being read: its rows as outlines until its first event', async ({ page }) => {
    const id = await exampleId(page);
    let release: () => void = () => undefined;
    const held = new Promise<void>(done => { release = done; });
    await page.route(`**/sessions/${id}`, async route => {
      await held;
      await route.continue();
    });
    await page.goto(logAddress(id));
    const outlines = panel(page).locator('[data-loading-phase="placeholder"]');
    await expect(outlines).toBeVisible({ timeout: 15_000 });
    await expect(panel(page).getByText('No events yet.')).toHaveCount(0);
    await page.screenshot({ path: `${PICTURES}/1280-loading.png` });
    release();
    await expect(count(page)).toHaveText('221 events', { timeout: 30_000 });
    await expect(outlines).toHaveCount(0);
  });

  test('a run whose feed failed: it says so, and Try again reads it', async ({ page }) => {
    const id = await exampleId(page);
    let broken = true;
    await page.route(`**/sessions/${id}`, route => (broken ? route.fulfill({ status: 500, json: { error: 'held by the test' } }) : route.continue()));
    await page.goto(logAddress(id));
    await expect(panel(page).getByText('The run did not load.', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: `${PICTURES}/1280-did-not-load.png` });
    broken = false;
    await panel(page).getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(count(page)).toHaveText('221 events', { timeout: 30_000 });
  });

  test('offline: the events read so far stay and can be searched', async ({ page, context }) => {
    await openLog(page, { size: PHONE });
    const words = panel(page).getByText('You are offline. New events show when you are back online.', { exact: true });
    await expect(words).toHaveCount(0);
    await context.setOffline(true);
    await expect(words).toBeVisible();
    await find(page).fill('it worked');
    await expect(count(page)).toHaveText('10 of 221 events');
    await expect(rows(page).first()).toBeVisible();
    await page.screenshot({ path: `${PICTURES}/390-dark-offline.png` });
    await context.setOffline(false);
    await expect(words).toHaveCount(0);
  });
});

test.describe('a run in flight', () => {
  const opening = [
    frame('connected', {}),
    frame('active_scenario', { id: 'mars-genesis', name: 'Mars Genesis', runKey: 'a-run-in-the-event-log', forkedFrom: null }),
    frame('status', { phase: 'starting', maxTurns: 60, customEvents: [] }),
  ];
  /** One decision of a turn of its own, so no two are taken for one event. */
  const decided = (of: number): string => frame('sim', { type: 'decision_made', leader: 'Aria Chen', data: { turn: of, decision: `Decision ${of}.`, rationale: '', reasoning: '', selectedPolicies: [], eventIndex: 0 } });
  const through = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => decided(from + i));
  /** How far the list's end is below its view, in px. */
  const toEnd = (page: Page): Promise<number> => log(page).evaluate(el => {
    const box = [...el.querySelectorAll('*')].find(one => getComputedStyle(one).overflowY === 'auto' && one.querySelector('[data-log-row]'))!;
    return Math.round(box.scrollHeight - box.scrollTop - box.clientHeight);
  });

  test('opens at its top, follows new events once at its end, and Go to latest goes there', async ({ page }) => {
    const feed = await openHeldFeed(page, [...opening, ...through(1, 30), frame('replay_done', {})]);
    try {
      await page.setViewportSize(WIDE);
      await page.goto(`${LIVE}/sim?tab=settings&sub=log`);
      await expect(count(page)).toHaveText('31 events', { timeout: 30_000 });
      await expect(row(page, 0)).toBeInViewport({ ratio: 0.9 });
      await expect(latest(page)).toBeVisible();

      // Not at its end: a new event changes the count and moves nothing.
      feed.send(decided(31));
      await expect(count(page)).toHaveText('32 events');
      await expect(row(page, 0)).toBeInViewport({ ratio: 0.9 });

      await latest(page).click();
      await expect(row(page, 31)).toBeInViewport({ ratio: 0.9 });
      await expect(row(page, 31), 'the key goes, and focus stands on the row it went to').toBeFocused();
      await expect(latest(page)).toHaveCount(0);

      feed.send(...through(32, 40));
      await expect(count(page)).toHaveText('41 events');
      await expect(row(page, 40), 'the log follows').toBeInViewport({ ratio: 0.9 });
      await expect.poll(() => toEnd(page)).toBeLessThan(5);

      // A reader who scrolls up stays there.
      await row(page, 40).hover();
      await page.mouse.wheel(0, -600);
      await expect(latest(page)).toBeVisible();
      const away = await toEnd(page);
      feed.send(...through(41, 43));
      await expect(count(page)).toHaveText('44 events');
      expect(await toEnd(page)).toBeGreaterThan(away);
    } finally {
      feed.close();
    }
  });

  test('a screen reader hears each new event, and past ten a second how many came', async ({ page }) => {
    const feed = await openHeldFeed(page, [...opening, ...through(1, 3), frame('replay_done', {})]);
    try {
      await page.goto(`${LIVE}/sim?tab=settings&sub=log`);
      await expect(count(page)).toHaveText('4 events', { timeout: 30_000 });
      // The rows are no live region: they come and go as the list scrolls.
      await expect(log(page)).toHaveAttribute('aria-live', 'off');
      await expect(spoken(page)).toHaveAttribute('role', 'status');
      await expect(spoken(page), 'what the log held as it opened is no news').toHaveText('');
      feed.send(...through(4, 5));
      await expect(spoken(page)).toHaveText('Turn 4, Aria Chen: Decision 4. Turn 5, Aria Chen: Decision 5.');
      feed.send(...through(6, 25));
      await expect(spoken(page)).toHaveText('20 new events');
      // Events a filter leaves out are not the list's, and are not said.
      await find(page).fill('Decision 27');
      await expect(spoken(page)).toHaveText('0 of 26 events');
      feed.send(...through(26, 27));
      await expect(spoken(page)).toHaveText('Turn 27, Aria Chen: Decision 27.');
    } finally {
      feed.close();
    }
  });
});

test.describe('a run of 33,150 events', () => {
  /** The example run's events 150 times over, each copy two leaders of its own, with the words a row says and no more. */
  const large: LogEvent[] = Array.from({ length: 150 }, (_, copy) => EXAMPLE.map(({ type, leader, data }) => ({
    type,
    leader: leader && `${leader} ${copy + 1}`,
    data: Object.fromEntries(['turn', 'time', 'title', 'summary', 'department', 'name', 'approved', 'decision', 'outcome', 'role', 'phase', 'maxTurns', 'eventIndex', 'timestamp']
      .filter(key => key in data).map(key => [key, data[key]])),
  }))).flat();

  test('shows its first rows within a second, renders under 200, and keeps rows in view as it scrolls', async ({ page }) => {
    test.setTimeout(240_000);
    expect(large).toHaveLength(33_150);
    await page.setViewportSize(WIDE);
    await useLook(page, 'dark');
    await page.goto('/sim?tab=studio');
    const preview = page.getByRole('dialog', { name: 'Load simulation' });
    // The page takes a drop once its drop listeners are set, so the drop is made again until the preview opens.
    await expect(async () => {
      await page.evaluate(text => {
        const transfer = new DataTransfer();
        transfer.items.add(new File([text], 'large-run.json', { type: 'application/json' }));
        for (const type of ['dragenter', 'dragover', 'drop']) {
          window.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
        }
      }, JSON.stringify({ schemaVersion: 3, events: large }));
      await expect(preview).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout: 90_000 });
    await preview.getByRole('button', { name: /^(Load|Load anyway|Replace current simulation)$/ }).click();
    await expect(preview).toHaveCount(0, { timeout: 60_000 });
    await openTab(page, 'settings');
    const tab = page.getByRole('tab', { name: 'Event log', exact: true });
    await expect(tab).toBeVisible({ timeout: 60_000 });

    // From the press to the first rows on screen, timed in the page.
    const opened = await tab.evaluate(async key => {
      const from = performance.now();
      (key as HTMLElement).click();
      for (;;) {
        await new Promise(done => requestAnimationFrame(done));
        const first = document.querySelector('[data-log-row="0"]');
        if (first && first.getBoundingClientRect().height > 0) return performance.now() - from;
        if (performance.now() - from > 60_000) return Infinity;
      }
    });
    expect(opened, 'ms from the press to the first rows').toBeLessThan(1_000);
    await expect(count(page)).toHaveText('33,150 events');
    expect(await rows(page).count(), 'rows in the page').toBeLessThan(200);
    await page.screenshot({ path: `${PICTURES}/1440-dark-33150-events.png` });

    // Scrolled as a wheel does, and by jumps: the middle of the list is a row two frames on, and few are rendered.
    const seen = await log(page).evaluate(async el => {
      const box = [...el.querySelectorAll('*')].find(one => getComputedStyle(one).overflowY === 'auto' && one.querySelector('[data-log-row]'))!;
      const { left, top, width, height } = box.getBoundingClientRect();
      const frame = () => new Promise(done => requestAnimationFrame(done));
      let blank = 0;
      let most = 0;
      const stops = [...Array.from({ length: 60 }, (_, i) => (i + 1) * 120), ...Array.from({ length: 20 }, (_, i) => Math.round((box.scrollHeight * (i + 1)) / 20))];
      const from = performance.now();
      for (const stop of stops) {
        box.scrollTop = stop;
        await frame();
        await frame();
        if (!document.elementFromPoint(left + width / 2, top + height / 2)?.closest('[data-log-row]')) blank += 1;
        most = Math.max(most, el.querySelectorAll('[data-log-row]').length);
      }
      return { blank, most, each: (performance.now() - from) / stops.length };
    });
    writeFileSync(`${PICTURES}/33150-events.json`, JSON.stringify({ firstRowsMs: Math.round(opened), mostRowsRendered: seen.most, blankStops: seen.blank, msAStop: Math.round(seen.each) }, null, 2));
    expect(seen.blank, 'stops with no row in the middle').toBe(0);
    expect(seen.most, 'the most rows rendered').toBeLessThan(200);
    expect(seen.each, 'ms a stop took to draw, on average').toBeLessThan(150);
    await expect(row(page, 33_149)).toBeInViewport({ ratio: 0.9 });

    // A search over the whole run, and the end by key.
    await find(page).fill('Dietrich Voss 150');
    await expect(count(page)).toHaveText('110 of 33,150 events');
    await expect(rows(page).first()).toHaveAccessibleName(/Dietrich Voss 150/);
    await panel(page).getByRole('button', { name: 'Clear the search', exact: true }).click();
    await expect(count(page)).toHaveText('33,150 events');
    await rows(page).first().focus();
    await page.keyboard.press('End');
    await expect(row(page, 33_149)).toBeFocused();
  });
});
