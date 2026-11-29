/**
 * The Run tab's row of two tabs, Simulation and Digital twin, on the hosted
 * demo's server.
 *
 * - The row stands at the top of Run, under the frame. Simulation, the
 *   default, holds the scenario on screen and its Start; Digital twin holds
 *   the twin's card with its own Run digital twin key.
 * - The address keeps the choice: `make=twin` opens Digital twin, a reload
 *   opens it again, and an unknown value opens Simulation with the rest of
 *   the address (a landing prompt) kept.
 * - The tabs follow the tabs pattern: the arrow keys, Home and End choose
 *   and focus a tab, and only the chosen tab is in the tab order.
 * - Each tab keeps its draft (the brief, the twin's fields) in this browser
 *   tab while the other is shown, through a look switch, Back and a reload;
 *   with session storage refused, for as long as the page is open. A tab
 *   that holds a draft the other view hides shows a dot and says so.
 * - The twin's code loads when its tab first opens; a file that did not
 *   load says so on that tab with Try again, and Simulation works.
 * - From Start's press until the run opens or fails, both tabs are
 *   unavailable.
 * - The row is one row from 320 px and grows only in height at 200 per cent
 *   text; from 1,100 px it sticks under the frame and names the run at its
 *   right, in the scenario line's own type.
 */
import { test, expect, type BrowserContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import { FIRST_SCREEN, rowsOnOneRow } from '../support/first-screen-measure.js';
import { scaleText } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The hosted demo server lives on a local port of its own.');

const SERVER = 'http://127.0.0.1:3470';
test.use({ baseURL: SERVER });

type Look = 'light' | 'dark';
const LOOKS: readonly Look[] = ['light', 'dark'];
const sizeAt = (width: number) => ({ width, height: width < 900 ? 844 : 900 });

/** A brief long enough to be a draft the paste form takes. */
const BRIEF = 'A research station on the floor of the Pacific runs low on power after a storm cuts its surface line. '
  + 'Two directors disagree on whether to ration the reactor or send divers to repair the cable before the next storm arrives.';
const TWIN_NAME = 'Ada Example';
const TWIN_LEAD = 'Test one change on one person or organisation and read how they respond, turn by turn.';

let defined = 0;
/**
 * A test of this spec: its context sends an internet address of its own
 * (three per test, so each retry has its own), so the day's free run of
 * one test is not another's.
 */
function tabsTest(title: string, body: (fixtures: { page: Page; context: BrowserContext }, info: TestInfo) => Promise<void>): void {
  const index = defined++;
  test(title, async ({ page, context }, info) => {
    const offset = index * 3 + info.retry;
    await context.setExtraHTTPHeaders({ 'x-real-ip': `203.0.113.${1 + offset % 254}` });
    await body({ page, context }, info);
  });
}

const tablist = (page: Page) => page.getByRole('tablist', { name: 'Run sections', exact: true });
const simulationTab = (page: Page) => tablist(page).getByRole('tab', { name: /^Simulation\b/ });
const twinTab = (page: Page) => tablist(page).getByRole('tab', { name: /^Digital twin\b/ });
const twinPanel = (page: Page) => page.locator('#run-panel-twin');
const simulationPanel = (page: Page) => page.locator('#run-panel-simulation');
const brief = (page: Page) => page.locator('#quickstart-seed-field');
const twinCard = (page: Page) => page.getByRole('heading', { name: 'Run a digital twin' }).locator('xpath=../..');
const twinName = (page: Page) => twinCard(page).getByRole('group', { name: 'Subject' }).getByLabel('Name', { exact: true });
const section = (page: Page) => new URL(page.url()).searchParams.get('make');

async function useLook(page: Page, look: Look): Promise<void> {
  await page.addInitScript((l) => { window.localStorage.setItem('paracosm-theme', l); }, look);
}

/** Opens an address of the dashboard at one size in one look, once the page shows that look and the row. */
async function open(page: Page, path: string, width: number, look: Look): Promise<void> {
  await page.setViewportSize(sizeAt(width));
  await useLook(page, look);
  await page.goto(path);
  await page.waitForFunction((l) => document.documentElement.classList.contains('light') === (l === 'light'), look);
  await expect(tablist(page)).toBeVisible();
}

/** The scroll container of the Run tab: the nearest ancestor of the row that scrolls. */
async function runScroll(page: Page, set?: number): Promise<number> {
  return page.getByTestId('run-section-row').evaluate((row, top) => {
    let node: HTMLElement | null = row.parentElement;
    while (node && !/(auto|scroll)/.test(getComputedStyle(node).overflowY)) node = node.parentElement;
    const scroller = node ?? (document.scrollingElement as HTMLElement);
    if (top !== undefined) scroller.scrollTop = top;
    return scroller.scrollTop;
  }, set);
}

/** The computed face, size and weight of an element, as one string. */
const typeOf = (part: Locator) => part.evaluate((element) => {
  const style = getComputedStyle(element);
  return `${style.fontFamily} | ${style.fontSize} | ${style.fontWeight}`;
});

tabsTest('the landing, keyboard and reload all reach the same Run sections', async ({ page }) => {
  await test.step('/sim opens Simulation, one row, 390 px, light', async () => {
    await open(page, '/sim', 390, 'light');
    await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'false');
    await expect(simulationTab(page)).toHaveAttribute('tabindex', '0');
    await expect(twinTab(page)).toHaveAttribute('tabindex', '-1');
    await expect(simulationTab(page)).toHaveAttribute('aria-controls', 'run-panel-simulation');
    await expect(page.locator(FIRST_SCREEN)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Mars Genesis' })).toBeVisible();
    await expect(twinPanel(page)).toBeHidden();
    const [a, b] = [await simulationTab(page).boundingBox(), await twinTab(page).boundingBox()];
    expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1);
    expect(a!.height).toBeGreaterThanOrEqual(48);
    // The row stands under the frame's header, above the first screen.
    const header = await page.locator('#root').getByRole('banner').boundingBox();
    expect(a!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
    const heading = await page.getByRole('heading', { level: 1, name: 'Mars Genesis' }).boundingBox();
    expect(a!.y + a!.height).toBeLessThanOrEqual(heading!.y);
  });

  await test.step('Digital twin opens the twin, keeps focus on its tab and names it in the address, 390 px, dark', async () => {
    await open(page, '/sim', 390, 'dark');
    await twinTab(page).click();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinTab(page)).toBeFocused();
    expect(section(page)).toBe('twin');
    expect(new URL(page.url()).searchParams.get('tab')).toBe('quickstart');
    await expect(twinPanel(page).getByRole('heading', { level: 1, name: 'Digital twin', exact: true })).toBeVisible();
    await expect(twinPanel(page).getByText(TWIN_LEAD, { exact: true })).toBeVisible();
    // Until the Digital twin tab is rebuilt, the twin's card runs a twin with its own key.
    await expect(twinCard(page).getByRole('button', { name: 'Run digital twin' })).toBeVisible();
    await expect(twinPanel(page).getByRole('heading', { level: 2, name: 'Run a digital twin' })).toBeVisible();
    await expect(page.locator(FIRST_SCREEN)).toBeHidden();
  });

  await test.step('a reload opens Digital twin again, 1,440 px, light', async () => {
    await page.setViewportSize(sizeAt(1440));
    await useLook(page, 'light');
    await page.reload();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinPanel(page).getByRole('heading', { level: 1, name: 'Digital twin', exact: true })).toBeVisible();
  });

  await test.step('the arrow keys, Home and End choose and focus a tab, 1,440 px, light', async () => {
    await simulationTab(page).click();
    await expect(simulationTab(page)).toBeFocused();
    expect(section(page)).toBeNull();
    await page.keyboard.press('ArrowRight');
    await expect(twinTab(page)).toBeFocused();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    expect(section(page)).toBe('twin');
    await page.keyboard.press('Home');
    await expect(simulationTab(page)).toBeFocused();
    await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
    expect(section(page)).toBeNull();
    await page.keyboard.press('End');
    await expect(twinTab(page)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(simulationTab(page)).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(twinTab(page)).toBeFocused();
    expect(section(page)).toBe('twin');
  });

  await test.step('the skip link lands where Tab reaches the chosen tab first', async () => {
    await page.goto('/sim?tab=quickstart&make=twin');
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to main content', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(twinTab(page)).toBeFocused();
  });

  await test.step('a landing prompt opens Simulation with its brief; an unknown make opens Simulation and keeps the prompt', async () => {
    await page.goto('/sim?prompt=' + encodeURIComponent(BRIEF));
    await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(brief(page)).toHaveValue(BRIEF);
    await twinTab(page).click();
    expect(new URL(page.url()).searchParams.get('prompt')).toBe(BRIEF);
    await simulationTab(page).click();
    await expect(brief(page)).toHaveValue(BRIEF);

    await page.goto('/sim?tab=quickstart&make=bogus&prompt=' + encodeURIComponent(BRIEF));
    await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(FIRST_SCREEN)).toBeVisible();
    await expect.poll(() => section(page)).toBeNull();
    expect(new URL(page.url()).searchParams.get('prompt')).toBe(BRIEF);
    expect(new URL(page.url()).searchParams.get('tab')).toBe('quickstart');
    await expect(brief(page)).toHaveValue(BRIEF);
  });

  await test.step('leaving Run drops the section, and Run opens the section the page last showed', async () => {
    await twinTab(page).click();
    await page.getByRole('navigation', { name: 'Sections', exact: true }).getByRole('link', { name: 'Watch', exact: true }).click();
    await expect(page).toHaveURL(/[?&]tab=sim\b/);
    expect(section(page)).toBeNull();
    await page.getByRole('navigation', { name: 'Sections', exact: true }).getByRole('link', { name: 'Run', exact: true }).click();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    expect(section(page)).toBe('twin');
  });
});

tabsTest('both Run tabs keep their drafts through a switch, a look switch, Back and reload', async ({ page }) => {
  await open(page, '/sim', 1440, 'dark');
  await brief(page).fill(BRIEF);
  await twinTab(page).click();
  // The brief is hidden with Simulation: its tab says it keeps a draft.
  await expect(simulationTab(page)).toHaveAccessibleName('Simulation, draft kept');
  await expect(simulationTab(page).locator('[data-draft-dot]')).toBeVisible();
  await expect(twinTab(page)).toHaveAccessibleName('Digital twin');
  await twinName(page).fill(TWIN_NAME);
  await simulationTab(page).click();
  await expect(brief(page)).toHaveValue(BRIEF);
  await expect(twinTab(page)).toHaveAccessibleName('Digital twin, draft kept');
  await expect(simulationTab(page)).toHaveAccessibleName('Simulation');
  await twinTab(page).click();
  await expect(twinName(page)).toHaveValue(TWIN_NAME);

  await test.step('the look switch keeps the tab, the drafts and the scroll', async () => {
    await page.setViewportSize({ width: 1440, height: 600 });
    const before = await runScroll(page, 200);
    await page.getByRole('button', { name: 'Switch to light look', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Switch to dark look', exact: true })).toBeVisible();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinName(page)).toHaveValue(TWIN_NAME);
    expect(Math.abs(await runScroll(page) - before)).toBeLessThanOrEqual(2);
    await page.getByRole('button', { name: 'Switch to dark look', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Switch to light look', exact: true })).toBeVisible();
  });

  await test.step('a reload keeps both drafts', async () => {
    await page.reload();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinName(page)).toHaveValue(TWIN_NAME);
    await simulationTab(page).click();
    await expect(brief(page)).toHaveValue(BRIEF);
  });

  await test.step('Back to the page keeps both drafts', async () => {
    await page.goto('/sim?tab=settings');
    await page.goBack();
    await expect(tablist(page)).toBeVisible();
    await expect(brief(page)).toHaveValue(BRIEF);
    await twinTab(page).click();
    await expect(twinName(page)).toHaveValue(TWIN_NAME);
  });
});

tabsTest('with session storage refused, the drafts stay for as long as the page is open', async ({ page }) => {
  // Every write of a draft to this tab's session storage fails, as a full or refused storage fails it.
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(this: Storage, key: string, value: string) {
      if (this === window.sessionStorage && key.startsWith('paracosm:builder-draft:')) {
        throw new DOMException('The storage is full.', 'QuotaExceededError');
      }
      return write.call(this, key, value);
    };
  });
  await open(page, '/sim', 390, 'light');
  await brief(page).fill(BRIEF);
  await twinTab(page).click();
  await twinName(page).fill(TWIN_NAME);
  await page.getByRole('button', { name: 'Switch to dark look', exact: true }).click();
  await expect(twinName(page)).toHaveValue(TWIN_NAME);
  await simulationTab(page).click();
  await expect(brief(page)).toHaveValue(BRIEF);
  await expect(twinTab(page)).toHaveAccessibleName('Digital twin, draft kept');
  await twinTab(page).click();
  await expect(twinName(page)).toHaveValue(TWIN_NAME);
  // Nothing of the drafts reached the storage that refused them.
  expect(await page.evaluate(() => Object.keys(window.sessionStorage).filter((key) => key.startsWith('paracosm:builder-draft:')))).toEqual([]);
});

tabsTest('a Digital twin tab whose code did not load says so, Simulation works and Try again loads it', async ({ page }) => {
  await open(page, '/sim', 1440, 'dark');
  await expect(page.getByTestId('start-key')).toBeVisible();
  const card = '**/assets/InterventionDemoCard-*.js';
  await page.route(card, (route) => route.abort());
  await twinTab(page).click();
  const problem = twinPanel(page).getByRole('status').filter({ hasText: 'This tab did not load.' });
  await expect(problem).toBeVisible();
  await expect(problem.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(twinPanel(page).getByRole('heading', { level: 1, name: 'Digital twin', exact: true })).toBeVisible();
  await simulationTab(page).click();
  await expect(page.locator(FIRST_SCREEN)).toBeVisible();
  await expect(page.getByTestId('start-key')).toBeVisible();

  await page.unroute(card);
  await twinTab(page).click();
  await twinPanel(page).getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(twinCard(page).getByRole('button', { name: 'Run digital twin' })).toBeVisible();
});

tabsTest('a pending Start locks both tabs until the run fails', async ({ page }) => {
  await open(page, '/sim', 1440, 'light');
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/setup', async (route) => {
    await held;
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Busy.' }) });
  });
  const start = page.getByTestId('start-key');
  await expect(start).toBeEnabled();
  await start.click();
  await expect(simulationTab(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(twinTab(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(twinTab(page)).toHaveAccessibleName('Digital twin, unavailable while the run starts');
  await twinTab(page).click({ force: true });
  expect(section(page)).toBeNull();
  await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
  release();
  await expect(page.getByTestId('start-failure')).toBeVisible();
  await expect(twinTab(page)).not.toHaveAttribute('aria-disabled', 'true');
  await twinTab(page).click();
  expect(section(page)).toBe('twin');
});

tabsTest('Run settings opens Settings on the real Simulation fields', async ({ page }) => {
  await open(page, '/sim', 1440, 'light');
  await page.goto('/sim?tab=settings&focus=run-settings');
  const fields = page.locator('#run-settings');
  await expect(fields).toContainText('Turns');
  // Focus is on the first Simulation setting the visitor can change, or on the settings themselves where the demo locks them.
  await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('#run-settings')))).toBe(true);
  await expect(fields).toBeInViewport();
});

tabsTest('the row is one row from 320 px, grows only in height at 200 per cent text, and names the run from 1,100 px', async ({ page }) => {
  for (const look of LOOKS) {
    for (const width of [320, 360, 390, 430, 480, 768]) {
      await test.step(`${width} px, ${look}`, async () => {
        await open(page, '/sim', width, look);
        expect(await rowsOnOneRow(page)).toEqual([]);
        const [a, b] = [await simulationTab(page).boundingBox(), await twinTab(page).boundingBox()];
        expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1);
        expect(Math.min(a!.width, b!.width)).toBeGreaterThanOrEqual(width < 600 ? 144 : 44);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
        await expect(page.getByTestId('run-section-line')).toBeHidden();
      });
    }
  }

  await test.step('200 per cent text at 320 px: the names wrap inside their tabs, the row grows in height only', async () => {
    await open(page, '/sim', 320, 'light');
    const before = (await tablist(page).boundingBox())!;
    await scaleText(page, 2);
    const after = (await tablist(page).boundingBox())!;
    expect(after.width).toBeLessThanOrEqual(before.width + 1);
    expect(after.height).toBeGreaterThan(before.height);
    const [a, b] = [await simulationTab(page).boundingBox(), await twinTab(page).boundingBox()];
    expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1);
    for (const tab of [simulationTab(page), twinTab(page)]) {
      expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
  });

  await test.step('600 px: the tabs at the column\'s left, each its name and 24 px a side', async () => {
    await open(page, '/sim', 600, 'dark');
    const row = (await tablist(page).boundingBox())!;
    const first = (await simulationTab(page).boundingBox())!;
    expect(Math.abs(first.x - row.x)).toBeLessThanOrEqual(1);
    const padding = await simulationTab(page).evaluate((el) => getComputedStyle(el).paddingInlineStart);
    expect(padding).toBe('24px');
  });

  for (const look of LOOKS) {
    await test.step(`1,100 px, ${look}: the run line at the right, the row stuck under the header as the panel scrolls`, async () => {
      await open(page, '/sim', 1100, look);
      const line = page.getByTestId('run-section-line');
      await expect(line).toBeVisible();
      await expect(line).toHaveText('Mars Genesis · 2 leaders', { useInnerText: true });
      const top = (await page.getByTestId('run-section-row').boundingBox())!.y;
      await page.setViewportSize({ width: 1100, height: 600 });
      await runScroll(page, 600);
      expect(await runScroll(page)).toBeGreaterThan(300);
      const stuck = (await page.getByTestId('run-section-row').boundingBox())!;
      expect(stuck.y).toBeLessThanOrEqual(top);
      // Flush under the frame's header: nothing of the panel shows above the row.
      const header = (await page.locator('#root').getByRole('banner').boundingBox())!;
      expect(Math.abs(stuck.y - (header.y + header.height))).toBeLessThanOrEqual(1);
      await expect(simulationTab(page)).toBeInViewport();
    });
    await test.step(`1,440 px, ${look}: the run line whole, the tabs at their own width`, async () => {
      await open(page, '/sim', 1440, look);
      const line = page.getByTestId('run-section-line');
      await expect(line).toHaveText('Mars Genesis · 2 leaders · 6 turns · about 3½ min', { useInnerText: true });
      const row = (await page.getByTestId('run-section-row').boundingBox())!;
      const tabs = (await tablist(page).boundingBox())!;
      expect(tabs.width).toBeLessThan(row.width / 2);
    });
  }
});

tabsTest('one type a role across both Run tabs at 390 and 1,440 px', async ({ page }) => {
  for (const width of [390, 1440]) {
    await test.step(`${width} px`, async () => {
      await open(page, '/sim', width, 'light');
      // The tab names: one face and size, the chosen in 600 and the other in 400.
      const chosen = await typeOf(simulationTab(page));
      const other = await typeOf(twinTab(page));
      expect(chosen.split(' | ').slice(0, 2)).toEqual(other.split(' | ').slice(0, 2));
      expect(chosen.endsWith('| 600')).toBe(true);
      expect(other.endsWith('| 400')).toBe(true);
      expect(chosen).toContain('Inter');
      const scenarioHeading = await typeOf(page.getByRole('heading', { level: 1, name: 'Mars Genesis' }));
      const sectionHeading = await typeOf(page.getByRole('heading', { level: 2, name: 'Write your own scenario' }));
      const figures = await typeOf(page.getByTestId('scenario-figures'));
      if (width >= 1100) expect(await typeOf(page.getByTestId('run-section-line'))).toBe(figures);

      await twinTab(page).click();
      expect(await typeOf(twinTab(page))).toBe(chosen);
      expect(await typeOf(simulationTab(page))).toBe(other);
      // The twin's page heading is the scenario name's role, and its card's heading a section heading.
      expect(await typeOf(twinPanel(page).getByRole('heading', { level: 1, name: 'Digital twin', exact: true }))).toBe(scenarioHeading);
      await expect(twinPanel(page).getByRole('heading', { level: 2, name: 'Run a digital twin' })).toBeVisible();
      expect(await typeOf(twinPanel(page).getByRole('heading', { level: 2, name: 'Run a digital twin' }))).toBe(sectionHeading);
      // No heading level is skipped inside the twin's panel.
      const levels = await twinPanel(page).locator('h1, h2, h3, h4, h5, h6').evaluateAll((nodes) => nodes.map((node) => Number(node.tagName[1])));
      expect(levels[0]).toBe(1);
      for (let i = 1; i < levels.length; i += 1) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    });
  }
});

tabsTest('reduced motion: the chosen tab\'s underline moves with no slide', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/sim', 390, 'light');
  const underline = page.getByTestId('run-section-underline');
  // The page's reduced-motion rule holds every transition to a hundredth of a millisecond.
  expect(await underline.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThan(0.001);
  await twinTab(page).click();
  const tab = (await twinTab(page).boundingBox())!;
  const mark = (await underline.boundingBox())!;
  expect(Math.abs(mark.x - tab.x)).toBeLessThanOrEqual(1);
  expect(Math.round(mark.height)).toBe(3);
});
