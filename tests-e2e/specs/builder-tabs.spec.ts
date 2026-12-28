/**
 * The Run tab's row of two tabs, Simulation and Digital twin, on the hosted
 * demo's server.
 *
 * - The row stands at the top of Run, under the frame. Simulation, the
 *   default, holds the scenario on screen and its Start; Digital twin holds
 *   the twin's card and the same Start under it, which starts the twin.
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
 * - A twin's dollar, token and call figures show only for a run launched on
 *   the visitor's own key, once the server has named that run's key: a twin
 *   on the host's keys shows none on its card, on Watch or at Result, and a
 *   key saved or forgotten while a twin runs changes nothing of that run's.
 *   Those cases run on the stub twin engine as the hosted demo runs it
 *   (tests-e2e/support/digital-twin-server.ts on port 3482).
 * - A real choice of the other tab sends one event with the tab's fixed
 *   name, and an enabled press of Start one with its tab and its payer, each
 *   once: a look switch, a reload, a tab the address restores, a second
 *   press and a locked tab send nothing, and nothing is sent once the
 *   visitor refuses the count. A visit to Run counts its Start band's view
 *   once, whichever tab shows first.
 * - Start on the Digital twin tab: the twin's turns and time on its key, the
 *   day's free runs both tabs count, and each state it can be in (no names
 *   yet, reading the count, starting, running, offline, no free run left on
 *   either tab, a full server, a refused start), with no lone key, no pair's
 *   question and no word of an API key. A press starts one twin, never a pair.
 * - The release sweep: every row of keys in the two tabs is one row from
 *   320 px, no key stands alone on its row, the twin's example keys scroll
 *   sideways with Previous and Next keys where they do not fit, and the page
 *   never scrolls sideways; every word, placeholder, inactive key, key edge
 *   and focus ring meets the feature list's figures at six widths in both
 *   looks, in Inter or JetBrains Mono at 400 or 600; the live tokens hold the
 *   feature list's colours; Run lays out four ways; and at 200 per cent text
 *   with WCAG's text spacing the twin's tab loses no word or key.
 * - Pictures, before and after, of the four views this change touches at
 *   four layouts in both looks (tests-e2e/support/builder-pictures.ts), and
 *   the case that holds them to the published copies, which runs only with
 *   BUILDER_PICTURE_COMPARE_ONLY=1.
 */
import { randomUUID } from 'node:crypto';
import { test, expect, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import { FIRST_SCREEN, axeFindings, measureReadability, rowsOnOneRow } from '../support/first-screen-measure.js';
import { openTab, scaleText } from '../support/frame.js';
import { pressStart, pressTwinStart, twinAnswerHandled, twinStartBand, twinStartKey } from '../support/start-run.js';
import { clearRunOnScreen, storedNote } from '../support/settings.js';
import { firstScreen, measureTargets, measureText, spacingFaults, targetFailures } from '../support/readability.js';
import {
  BUILDER_CAPTURE, BUILDER_LAYOUTS, BUILDER_LOOKS, BUILDER_SIDES,
  builderToTop, captureBuilder, compareBuilderPictures, driveBuilderState, openBuilder,
} from '../support/builder-pictures.js';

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
    // Start stands under the twin's card, as it stands under the scenario on Simulation, and one Start alone is on the screen.
    await expect(twinStartKey(page)).toBeVisible();
    await expect(page.getByTestId('start-key').filter({ visible: true })).toHaveCount(1);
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
    await expect(page.getByRole('link', { name: 'Skip to the page', exact: true })).toBeFocused();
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
    await page.getByRole('button', { name: 'Switch to the light look', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Switch to the dark look', exact: true })).toBeVisible();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinName(page)).toHaveValue(TWIN_NAME);
    expect(Math.abs(await runScroll(page) - before)).toBeLessThanOrEqual(2);
    await page.getByRole('button', { name: 'Switch to the dark look', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Switch to the light look', exact: true })).toBeVisible();
  });

  await test.step('a reload keeps both drafts', async () => {
    await page.reload();
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinName(page)).toHaveValue(TWIN_NAME);
    await simulationTab(page).click();
    await expect(brief(page)).toHaveValue(BRIEF);
  });

  await test.step('a reload into Simulation still marks the draft the Digital twin tab keeps', async () => {
    // Simulation is chosen, so the address names no section and the reload opens Simulation: the twin's fields are not on the page.
    expect(section(page)).toBeNull();
    await page.reload();
    await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(brief(page)).toHaveValue(BRIEF);
    await expect(twinTab(page)).toHaveAccessibleName('Digital twin, draft kept');
    await expect(twinTab(page).locator('[data-draft-dot]')).toBeVisible();
    await twinTab(page).click();
    await expect(twinName(page)).toHaveValue(TWIN_NAME);
    await expect(twinTab(page)).toHaveAccessibleName('Digital twin');
    await simulationTab(page).click();
    await expect(twinTab(page)).toHaveAccessibleName('Digital twin, draft kept');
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

tabsTest('an edit of a landing prompt\'s brief is kept through a reload, and another landing prompt starts a new brief', async ({ page }) => {
  const edited = BRIEF + ' The divers have six hours of air.';
  const other = 'A port city of 400,000 has two days before a river crest reaches its levees, and its two engineers disagree on which district to flood.';
  await open(page, '/sim?prompt=' + encodeURIComponent(BRIEF), 1440, 'light');
  await expect(brief(page)).toHaveValue(BRIEF);
  await brief(page).fill(edited);

  await test.step('a reload of the landing link keeps the edit, and the address keeps its prompt', async () => {
    await page.reload();
    await expect(tablist(page)).toBeVisible();
    expect(new URL(page.url()).searchParams.get('prompt')).toBe(BRIEF);
    await expect(brief(page)).toHaveValue(edited);
  });

  await test.step('another prompt from the landing starts a new brief, which a reload keeps', async () => {
    await page.goto('/sim?prompt=' + encodeURIComponent(other));
    await expect(brief(page)).toHaveValue(other);
    await page.reload();
    await expect(brief(page)).toHaveValue(other);
  });

  await test.step('the first prompt again starts from its own words', async () => {
    await page.goto('/sim?prompt=' + encodeURIComponent(BRIEF));
    await expect(brief(page)).toHaveValue(BRIEF);
  });
});

tabsTest('a brief fetched from a link keeps its link through a reload, and its compile names that link', async ({ page }) => {
  const link = 'https://example.org/reports/pacific-station-storm';
  const next = BRIEF + ' The divers have six hours of air.';
  const form = page.getByTestId('write-your-own');
  await open(page, '/sim', 1440, 'light');
  // The server's read of the page: the article's words and the address it read them from.
  await page.route('**/api/quickstart/fetch-seed', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ text: BRIEF, sourceUrl: link }),
  }));
  // Each compile the form asks for, refused here once its request is read: nothing is compiled.
  const posted: Array<{ seedText?: string; sourceUrl?: string }> = [];
  await page.route('**/api/quickstart/compile-from-seed', async (route) => {
    posted.push(route.request().postDataJSON() as { seedText?: string; sourceUrl?: string });
    await route.abort();
  });
  /** Reads the article from its link into the brief, as the URL tab's Fetch does. */
  const fetchLink = async () => {
    await form.getByRole('tab', { name: 'Link', exact: true }).click();
    await form.getByPlaceholder('https://example.com/article').fill(link);
    await form.getByRole('button', { name: 'Fetch', exact: true }).click();
    await expect(brief(page)).toHaveValue(BRIEF);
  };
  /** Presses Compile, and answers the request the form posted. */
  const compiled = async () => {
    const count = posted.length;
    await form.getByRole('button', { name: 'Compile', exact: true }).click();
    await expect.poll(() => posted.length).toBe(count + 1);
    await expect(page.locator(FIRST_SCREEN)).toBeVisible();
    return posted[count];
  };
  await fetchLink();

  await test.step('after a reload the brief and its link go to the compile together', async () => {
    await page.reload();
    await expect(brief(page)).toHaveValue(BRIEF);
    expect(await compiled()).toMatchObject({ seedText: BRIEF, sourceUrl: link });
  });

  await test.step('a brief typed over the whole fetched one carries no link, through a reload', async () => {
    await brief(page).selectText();
    await page.keyboard.type(next);
    await expect(brief(page)).toHaveValue(next);
    await page.reload();
    await expect(brief(page)).toHaveValue(next);
    const sent = await compiled();
    expect(sent.seedText).toBe(next);
    expect(sent).not.toHaveProperty('sourceUrl');
  });

  await test.step('a template that replaces the brief replaces its link too, through a reload', async () => {
    await fetchLink();
    await page.reload();
    await expect(brief(page)).toHaveValue(BRIEF);
    await form.getByRole('button', { name: 'Hurricane evacuation' }).click();
    await expect(brief(page)).toHaveValue(/^A coastal metro of 800,000/);
    await page.reload();
    await expect(brief(page)).toHaveValue(/^A coastal metro of 800,000/);
    const sent = await compiled();
    expect(sent.seedText).toMatch(/^A coastal metro of 800,000/);
    expect(sent).not.toHaveProperty('sourceUrl');
  });

  await test.step('a new brief from a landing prompt carries no link', async () => {
    await fetchLink();
    await page.goto('/sim?prompt=' + encodeURIComponent(next));
    await expect(brief(page)).toHaveValue(next);
    const sent = await compiled();
    expect(sent.seedText).toBe(next);
    expect(sent).not.toHaveProperty('sourceUrl');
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
  await page.getByRole('button', { name: 'Switch to the dark look', exact: true }).click();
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
  await expect(twinStartKey(page)).toBeVisible();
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

tabsTest('a compile leaves the Digital twin tab and the current world available', async ({ page }) => {
  await open(page, '/sim', 1440, 'light');
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/quickstart/compile-from-seed', async route => { await held; await route.abort(); });
  try {
    await brief(page).fill(BRIEF);
    await page.getByRole('button', { name: 'Compile', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Stop waiting' })).toBeVisible();
    await twinTab(page).click();
    expect(section(page)).toBe('twin');
    await simulationTab(page).click();
    await expect(brief(page)).toHaveValue(BRIEF);
    await expect(brief(page)).toHaveAttribute('readonly', '');
  } finally {
    release();
  }
  await expect(brief(page)).not.toHaveAttribute('readonly', '');
});


tabsTest('Run settings opens the run’s figures on Run and keeps the focus in them', async ({ page }) => {
  await open(page, '/sim', 1440, 'light');
  // A slow phone's processor: the tab loads, renders and settles over seconds, as it does on a busy device.
  const cpu = await page.context().newCDPSession(page);
  await cpu.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // The answers Run asks for as it opens, which may redraw its fields.
  const answers = Promise.all(['/admin-config', '/scenarios'].map((path) =>
    page.waitForResponse((response) => new URL(response.url()).pathname === path)));
  await page.goto('/sim?tab=settings&focus=run-settings');
  const fields = page.getByTestId('run-figures');
  await expect(fields).toContainText('Turns');
  // Focus is on the first figure.
  const focusAt = () => page.evaluate(() => {
    const active = document.activeElement;
    if (active?.closest('[data-testid="run-figures"]')) return 'in the figures';
    return `on ${active ? active.tagName.toLowerCase() + (active.id ? '#' + active.id : '') : 'nothing'}`;
  });
  await expect.poll(focusAt).toBe('in the figures');
  await expect(fields).toBeInViewport();
  // It stays there once the tab has settled, until the visitor moves it: both answers in and the panel unchanged for half a second.
  await answers;
  await page.locator('#tabpanel-quickstart').evaluate((panel) => new Promise<void>((resolve) => {
    let quiet = window.setTimeout(done, 500);
    const watch = new MutationObserver(() => {
      window.clearTimeout(quiet);
      quiet = window.setTimeout(done, 500);
    });
    const cap = window.setTimeout(done, 15_000);
    watch.observe(panel, { subtree: true, childList: true, attributes: true, characterData: true });
    function done() {
      watch.disconnect();
      window.clearTimeout(quiet);
      window.clearTimeout(cap);
      resolve();
    }
  }));
  expect(await focusAt()).toBe('in the figures');
  await cpu.send('Emulation.setCPUThrottlingRate', { rate: 1 });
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
      const sectionHeading = await typeOf(page.getByRole('heading', { level: 2, name: 'Make or choose a scenario' }));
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

/* A twin's usage: who paid is the launch's own, held with the run key the server names. */

/** The stub twin engine's server as the hosted demo runs it. */
const TWIN_HOSTED = 'http://127.0.0.1:3482';
const TWIN_ROUTE = '**/api/quickstart/simulate-intervention';
/** A provider key as Settings saves it in this browser tab; no request with it reaches a model here. */
const SAVED_KEY = '{"openai":"sk-fixture"}';

const twinRunning = (page: Page) => page.locator('[data-testid="twin-run"][data-twin-phase="running"]');
const twinResult = (page: Page) => page.getByRole('heading', { name: 'Result', exact: true });
/** The line of a twin's own counts: its turns, tools and sources, and its spend where that shows. */
const twinCounts = (page: Page) => page.getByTestId('twin-counts');
/** What a finished twin's run was given names the run by the id its record holds. */
async function expectTwinRecord(page: Page): Promise<void> {
  const given = page.getByTestId('twin-run').getByRole('button', { name: 'What this run was given', exact: true });
  await given.click();
  await expect(page.getByTestId('twin-run').getByText('twin-stub-run', { exact: true })).toBeVisible();
}
const runStatus = (page: Page) => page.getByRole('region', { name: 'Run status' });
const headerStatus = (page: Page) => page.locator('#root .sh-bar .sh-status');
const pairRunning = (page: Page) => page.getByRole('status', { name: /^Simulation status: Running\./ });

/** Holds until released. */
function gate(): { held: Promise<void>; release: () => void } {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  return { held, release };
}

/**
 * Ends a case whose held twin request may still be out: the page stops
 * routing it, so its answer arriving after the context closes is no error.
 */
async function endHeldRoutes(page: Page): Promise<void> {
  await page.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => undefined);
}

/**
 * A visitor of the hosted twin server with an internet address of their
 * own, so the day's free run of one is not another's, on the Run tab's
 * Digital twin tab; with `ownKey`, a provider key saved in the browser tab.
 */
async function openTwin(browser: Browser, options: { width: number; look: Look; ownKey?: boolean }): Promise<{ context: BrowserContext; page: Page }> {
  const bytes = Buffer.from(randomUUID().replaceAll('-', ''), 'hex');
  const context = await browser.newContext({
    baseURL: TWIN_HOSTED,
    viewport: sizeAt(options.width),
    extraHTTPHeaders: { 'x-real-ip': `198.18.${bytes[0]}.${bytes[1]}` },
  });
  await context.addInitScript((look) => { window.localStorage.setItem('paracosm-theme', look); }, options.look);
  if (options.ownKey) {
    await context.addInitScript((saved) => {
      // Once for the browser tab: a key the visitor forgets later stays forgotten through a page load.
      if (window.sessionStorage.getItem('paracosm:key-seeded')) return;
      window.sessionStorage.setItem('paracosm:key-seeded', '1');
      window.sessionStorage.setItem('paracosm:keyOverrides', saved);
    }, SAVED_KEY);
  }
  const page = await context.newPage();
  await page.goto('/sim?tab=quickstart&make=twin');
  await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
  return { context, page };
}

/** Fills the card from the patient's example and presses Start. */
async function runTwin(page: Page): Promise<void> {
  await twinCard(page).getByRole('button', { name: 'Patient · treatment' }).click();
  await pressTwinStart(page);
}

/** Saves a provider key in this browser tab, or forgets it, as Settings does, and tells the page's readers. */
async function setSavedKey(page: Page, saved: string | null): Promise<void> {
  await page.evaluate((value) => {
    if (value === null) window.sessionStorage.removeItem('paracosm:keyOverrides');
    else window.sessionStorage.setItem('paracosm:keyOverrides', value);
    window.dispatchEvent(new Event('paracosm:key-overrides-changed'));
  }, saved);
}

/**
 * Every dollar, token or call figure the page shows, and every title that
 * holds one: the words of each visible element that holds no other element.
 */
async function usageFigures(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const figure = /\$\s?\d|\bUSD\b|\d\s?k? tokens\b|\b\d[\d,]* (?:LLM )?calls\b|\bLLM calls\b|^cost$/i;
    const shown = (element: Element): boolean => {
      if (element.getClientRects().length === 0) return false;
      const check = (element as Element & { checkVisibility?: (options?: object) => boolean }).checkVisibility;
      return check ? check.call(element, { visibilityProperty: true }) : true;
    };
    const found: string[] = [];
    for (const element of Array.from(document.body.querySelectorAll('*'))) {
      if (element.closest('script, style, noscript') || !shown(element)) continue;
      const title = element.getAttribute('title') ?? '';
      if (/\$\s?\d|\btokens\b|\bcalls\b/i.test(title)) found.push(`title: ${title}`);
      if (element.childElementCount > 0) continue;
      const words = (element.textContent ?? '').trim();
      if (words && figure.test(words)) found.push(words);
    }
    return found;
  });
}

test('a free or unknown twin has no usage figures on the card, Watch or Result', async ({ browser }) => {
  test.setTimeout(180_000);

  for (const [width, look] of [[390, 'light'], [1440, 'dark']] as const) {
    await test.step(`a twin on the host's keys shows none, and a key saved while it runs is not its payer, ${width} px, ${look}`, async () => {
      const { context, page } = await openTwin(browser, { width, look });
      try {
        const answer = gate();
        let posted: Record<string, unknown> | null = null;
        await page.route(TWIN_ROUTE, async (route) => {
          posted = route.request().postDataJSON() as Record<string, unknown>;
          const response = await route.fetch();
          await answer.held;
          await route.fulfill({ response }).catch(() => undefined);
        });
        expect(await usageFigures(page)).toEqual([]);
        await runTwin(page);
        await expect(twinRunning(page)).toBeVisible();
        // The request brought no key: the run is on the host's keys.
        await expect.poll(() => posted !== null).toBe(true);
        expect(Object.keys(posted ?? {}).filter((field) => /key$/i.test(field) && field !== 'runKey')).toEqual([]);
        // Every frame of the run has arrived, each with the run's spend so far.
        await expect(twinCounts(page)).toContainText('turn 2/2');
        await expect(twinCounts(page)).toContainText('1 tool');
        expect(await usageFigures(page)).toEqual([]);

        await setSavedKey(page, SAVED_KEY);
        await expect(headerStatus(page)).toHaveCount(0);
        expect(await usageFigures(page)).toEqual([]);

        answer.release();
        await expect(twinResult(page)).toBeVisible();
        await expectTwinRecord(page);
        expect(await usageFigures(page)).toEqual([]);

        // The card the run came from, back on the Run tab's Digital twin tab.
        await openTab(page, 'quickstart');
        await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
        await expect(twinStartKey(page)).toBeVisible();
        expect(await usageFigures(page)).toEqual([]);
        // The key it holds now pays for the next one; without it, the twin that ran took the address's one free run of the day.
        await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
        await setSavedKey(page, null);
        await expect(twinStartBand(page)).toHaveAttribute('data-state', 'limit');
        expect(await usageFigures(page)).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  await test.step('a twin on the visitor\'s key shows its usage only once the server has named its run key, and keeps it when the key is forgotten', async () => {
    const { context, page } = await openTwin(browser, { width: 1440, look: 'light', ownKey: true });
    try {
      const reach = gate();
      const answer = gate();
      let posted: { runKey?: string; apiKey?: string } = {};
      let named: unknown;
      await page.route(TWIN_ROUTE, async (route) => {
        posted = route.request().postDataJSON() as typeof posted;
        // The server has not seen the run yet.
        await reach.held;
        const response = await route.fetch();
        named = (await response.json() as { runKey?: unknown }).runKey;
        await answer.held;
        await route.fulfill({ response }).catch(() => undefined);
      });
      await runTwin(page);
      await expect(twinRunning(page)).toBeVisible();
      await expect.poll(() => posted.apiKey).toBe('sk-fixture');
      // The page posted its key, and no frame has named the run: nothing says yet that this run is the visitor's.
      expect(await usageFigures(page)).toEqual([]);

      reach.release();
      await expect(twinCounts(page)).toContainText('18 calls');
      await expect(twinCounts(page)).toContainText('0.018 USD');
      await expect(runStatus(page)).toContainText(/\d+k tokens/);

      // The run was launched on the key: forgetting the key takes none of its figures away.
      await setSavedKey(page, null);
      await expect(headerStatus(page)).toHaveCount(0);
      await expect(twinCounts(page)).toContainText('18 calls');
      await expect(twinCounts(page)).toContainText('0.018 USD');

      answer.release();
      await expect(twinResult(page)).toBeVisible();
      await expect(twinCounts(page)).toContainText('18 calls');
      await expect(twinCounts(page)).toContainText('0.018 USD');
      await expect(runStatus(page)).toContainText(/\d+k tokens/);
      expect(named).toBe(posted.runKey);
    } finally {
      await context.close();
    }
  });

  for (const answerKey of ['another run key', 'no run key'] as const) {
    await test.step(`an answer with ${answerKey} shows no usage at Result, on the visitor's key`, async () => {
      const { context, page } = await openTwin(browser, { width: 1440, look: 'dark', ownKey: true });
      try {
        await page.route(TWIN_ROUTE, async (route) => {
          const response = await route.fetch();
          const { runKey: _named, ...rest } = await response.json() as Record<string, unknown>;
          await route.fulfill({ response, json: answerKey === 'no run key' ? rest : { ...rest, runKey: 'another-run-key-0001' } });
        });
        await runTwin(page);
        await expect(twinResult(page)).toBeVisible();
        await expectTwinRecord(page);
        expect(await usageFigures(page)).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }
});

test('a pair started after a twin is a run of its own, and the twin\'s late answer leaves it as it is', async ({ browser }) => {
  test.setTimeout(120_000);
  const pairHead = (page: Page) => page.getByRole('region', { name: 'Run', exact: true });
  /** Presses Start and answers the run key the server gave the pair; the page leaves for the run, so the answer is read on its way. */
  const startPair = async (page: Page): Promise<string> => {
    let runKey = '';
    await page.route('**/setup', async (route) => {
      const response = await route.fetch();
      runKey = (await response.json() as { runKey?: string }).runKey ?? '';
      await route.fulfill({ response });
    });
    await pressStart(page);
    await expect(page).toHaveURL(/[?&]tab=sim\b/);
    await expect(pairRunning(page)).toBeVisible();
    expect(runKey).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    return runKey;
  };

  await test.step('the twin the server accepted, then a pair', async () => {
    const { context, page } = await openTwin(browser, { width: 1440, look: 'light', ownKey: true });
    try {
      // The run key the server's answer names for the twin.
      let twinKey = '';
      await page.route(TWIN_ROUTE, async (route) => {
        const response = await route.fetch();
        twinKey = (await response.json() as { runKey?: string }).runKey ?? '';
        await route.fulfill({ response });
      });
      await runTwin(page);
      await expect(twinResult(page)).toBeVisible();
      await expect(twinCounts(page)).toContainText('18 calls');
      expect(twinKey).toMatch(/^[A-Za-z0-9_-]{8,64}$/);

      const pairKey = await startPair(page);
      expect(twinKey).not.toBe(pairKey);
      // The pair is on Watch with its own payer; nothing of the twin's result or figures is left.
      await expect(pairHead(page)).toContainText('on your own API key');
      await expect(twinResult(page)).toHaveCount(0);
      await expect(twinCounts(page)).toHaveCount(0);
      await expect(page.getByText(/18 calls|0\.018/)).toHaveCount(0);
    } finally {
      await context.request.post('/clear').catch(() => undefined);
      await context.close();
    }
  });

  await test.step('a twin whose answer comes after the pair opened', async () => {
    const { context, page } = await openTwin(browser, { width: 1440, look: 'dark', ownKey: true });
    try {
      const answer = gate();
      let twinKey = '';
      await page.route(TWIN_ROUTE, async (route) => {
        twinKey = (route.request().postDataJSON() as { runKey: string }).runKey;
        const response = await route.fetch();
        await answer.held;
        // The page that left for the pair has dropped the request.
        await route.fulfill({ response }).catch(() => undefined);
      });
      await runTwin(page);
      await expect(twinCounts(page)).toContainText('18 calls');

      const pairKey = await startPair(page);
      expect(twinKey).not.toBe(pairKey);
      await expect(twinRunning(page)).toHaveCount(0);

      answer.release();
      await expect(pairHead(page)).toContainText('on your own API key');
      await expect(twinResult(page)).toHaveCount(0);
      await expect(twinRunning(page)).toHaveCount(0);
      await expect(twinCounts(page)).toHaveCount(0);
      await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen$/);
      await expect(pairRunning(page)).toBeVisible();
    } finally {
      await context.request.post('/clear').catch(() => undefined);
      await context.close();
    }
  });
});

test('a twin\'s launch locks both Run tabs until the server opens its run', async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await openTwin(browser, { width: 1440, look: 'light' });
  try {
    const reach = gate();
    const answer = gate();
    await page.route(TWIN_ROUTE, async (route) => {
      // The server has not seen the run yet: it opens the run once the request reaches it.
      await reach.held;
      const response = await route.fetch();
      await answer.held;
      await route.fulfill({ response }).catch(() => undefined);
    });
    await runTwin(page);
    await expect(twinRunning(page)).toBeVisible();

    // Back on Run before the server has opened the twin's run: neither tab can start another run,
    // which the twin's run would replace as it opens.
    await openTab(page, 'quickstart');
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(simulationTab(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(twinTab(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(simulationTab(page)).toHaveAccessibleName('Simulation, unavailable while the run starts');
    await simulationTab(page).click({ force: true });
    expect(section(page)).toBe('twin');

    // The server opens the run and its stream names it: the tabs are free while the run goes on.
    reach.release();
    await expect(simulationTab(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(simulationTab(page)).toHaveAccessibleName('Simulation');
    await simulationTab(page).click();
    expect(section(page)).toBeNull();
    answer.release();
  } finally {
    await endHeldRoutes(page);
    await context.request.post('/clear').catch(() => undefined);
    await context.close();
  }
});

test('a twin still opening keeps both Run tabs locked after the run on screen is cleared, and a twin launched from a saved replay frees them once its run opens', async ({ browser }) => {
  test.setTimeout(180_000);

  await test.step('Clear in Settings leaves the twin\'s views, and its request is still out', async () => {
    const { context, page } = await openTwin(browser, { width: 1440, look: 'dark' });
    try {
      const reach = gate();
      const answer = gate();
      await page.route(TWIN_ROUTE, async (route) => {
        await reach.held;
        const response = await route.fetch();
        await answer.held;
        await route.fulfill({ response }).catch(() => undefined);
      });
      await runTwin(page);
      await expect(twinRunning(page)).toBeVisible();
      await openTab(page, 'settings');
      await clearRunOnScreen(page);
      await expect(storedNote(page, 'run-on-screen')).toHaveText('Cleared.');
      // The twin's run may still open on the server and replace a run started now.
      await openTab(page, 'quickstart');
      await expect(simulationTab(page)).toHaveAttribute('aria-disabled', 'true');
      await expect(twinTab(page)).toHaveAttribute('aria-disabled', 'true');
      reach.release();
      answer.release();
      // Its request has settled: the row is free.
      await expect(simulationTab(page)).not.toHaveAttribute('aria-disabled', 'true');
    } finally {
      await endHeldRoutes(page);
      await context.request.post('/clear').catch(() => undefined);
      await context.close();
    }
  });

  await test.step('a twin launched from a saved replay takes the live feed, where its run opens', async () => {
    const { context, page } = await openTwin(browser, { width: 1440, look: 'light' });
    try {
      await page.goto('/sim?tab=quickstart&make=twin&replay=saved-run-not-held-0001');
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      const reach = gate();
      const answer = gate();
      await page.route(TWIN_ROUTE, async (route) => {
        await reach.held;
        const response = await route.fetch();
        await answer.held;
        await route.fulfill({ response }).catch(() => undefined);
      });
      await runTwin(page);
      await expect(twinRunning(page)).toBeVisible();
      // A launch leaves saved playback for the visitor's own live feed.
      expect(new URL(page.url()).searchParams.get('replay')).toBeNull();
      await openTab(page, 'quickstart');
      await expect(simulationTab(page)).toHaveAttribute('aria-disabled', 'true');
      reach.release();
      // The live feed names the twin's run as it opens, while its answer is still out: the row is free.
      await expect(simulationTab(page)).not.toHaveAttribute('aria-disabled', 'true');
      answer.release();
    } finally {
      await endHeldRoutes(page);
      await context.request.post('/clear').catch(() => undefined);
      await context.close();
    }
  });

  await test.step('a twin launched from a saved replay that the server refuses puts the replay back', async () => {
    const { context, page } = await openTwin(browser, { width: 1440, look: 'dark' });
    try {
      const replay = 'saved-run-not-held-0002';
      await page.goto(`/sim?tab=quickstart&make=twin&replay=${replay}`);
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      // The server refuses the run before it opens one.
      await page.route(TWIN_ROUTE, (route) => route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'No run left today on the free demo.' }),
      }));
      await runTwin(page);
      // Watch says why, and offers no Try again: the same press would be refused as before.
      await expect(page.locator('#twin-failure')).toContainText('The run did not start: No run left today on the free demo.');
      await expect(page.getByRole('region', { name: 'Why the run ended' }).getByRole('button')).toHaveText(['Back to the Digital twin', 'Clear']);
      await page.getByRole('button', { name: 'Back to the Digital twin', exact: true }).click();
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      await expect.poll(() => new URL(page.url()).searchParams.get('replay')).toBe(replay);
      expect(new URL(page.url()).searchParams.get('make')).toBe('twin');
      await expect(simulationTab(page)).not.toHaveAttribute('aria-disabled', 'true');
    } finally {
      await context.close();
    }
  });
});

test('a twin\'s answer or failure while a Start is out leaves the page on Simulation, where the refused Start says so', async ({ browser }) => {
  test.setTimeout(150_000);

  for (const outcome of ['answer', 'failure'] as const) {
    await test.step(`the twin's ${outcome} comes while Start's request is out, then the server refuses the Start`, async () => {
      const { context, page } = await openTwin(browser, { width: 1440, look: 'light', ownKey: true });
      try {
        const twinOut = gate();
        await page.route(TWIN_ROUTE, async (route) => {
          const response = await route.fetch();
          await twinOut.held;
          if (outcome === 'answer') await route.fulfill({ response }).catch(() => undefined);
          else await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'The twin stopped.' }) }).catch(() => undefined);
        });
        await runTwin(page);
        // The server has opened the twin's run: the row is free while its answer is out.
        await expect(twinCounts(page)).toContainText('18 calls');
        await openTab(page, 'quickstart');
        await expect(simulationTab(page)).not.toHaveAttribute('aria-disabled', 'true');

        const setupOut = gate();
        let setups = 0;
        await page.route('**/setup', async (route) => {
          setups += 1;
          await setupOut.held;
          await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Busy.' }) });
        });
        await pressStart(page);
        await expect.poll(() => setups).toBe(1);

        // The twin's request settles while Start's is out: its card, behind the Simulation tab, can run again.
        twinOut.release();
        await twinAnswerHandled(page);

        // The server refuses the Start: the page is where Start answers, and says why.
        setupOut.release();
        await expect(page.getByTestId('start-failure')).toBeVisible();
        expect(new URL(page.url()).searchParams.get('tab')).toBe('quickstart');
        expect(section(page)).toBeNull();
        await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');

        // The twin's views are kept: its result on Watch, or its failure on its own tab.
        if (outcome === 'answer') {
          await openTab(page, 'sim');
          await expect(twinResult(page)).toBeVisible();
        } else {
          await twinTab(page).click();
          await expect(twinPanel(page).getByText('The twin stopped.', { exact: true })).toBeVisible();
        }
      } finally {
        await endHeldRoutes(page);
        await context.request.post('/clear').catch(() => undefined);
        await context.close();
      }
    });
  }
});

/* The row's and Start's events: fixed fields, once a real choice, under the visitor's consent. */

/** Where the hosted server forwards the events it counts: the specs' own sink. */
const COUNT_SINK = 'http://127.0.0.1:3465/received';
/** The notice's first sentence before a run on the host's keys: the day's count of free runs. */
const NOTICE_FREE = /^You have \d+\s+of\s+\d+ free runs left today\./;
type CountedEvent = { n: string; u: string; p: Record<string, string> };

/**
 * A visitor of the hosted demo with an internet address and a browser name
 * of their own, and every event the page posts to the count route. `settled`
 * waits until every request the page made before it has been seen.
 */
async function openCounted(browser: Browser, path: string) {
  const id = randomUUID();
  const bytes = Buffer.from(id.replaceAll('-', ''), 'hex');
  const agent = `paracosm-builder-tabs/${id}`;
  const context = await browser.newContext({
    baseURL: SERVER,
    userAgent: agent,
    viewport: sizeAt(1440),
    extraHTTPHeaders: { 'x-real-ip': `198.19.${bytes[0]}.${bytes[1]}` },
  });
  const page = await context.newPage();
  const posted: CountedEvent[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || new URL(request.url()).pathname !== '/api/event') return;
    posted.push(request.postDataJSON() as CountedEvent);
  });
  /** The page's events whose name starts with `prefix`, in the order it posted them. */
  const eventsNamed = (prefix: string): Array<Record<string, string>> => posted.filter((event) => event.n.startsWith(prefix)).map((event) => ({ n: event.n, ...event.p }));
  const settled = async (): Promise<void> => {
    const marker = `/health?settled=${randomUUID()}`;
    const seen = page.waitForRequest((request) => request.url().endsWith(marker));
    await page.evaluate((address) => fetch(address).then(() => undefined, () => undefined), marker);
    await seen;
  };
  /** What the sink received from this visitor for names starting with `prefix`, as the server forwarded it. */
  const received = async (prefix: string): Promise<Array<{ name: string; props: Record<string, string> }>> => {
    const rows = await (await context.request.get(COUNT_SINK)).json() as Array<{ userAgent: string; body: { name: string; props: Record<string, string> } }>;
    return rows.filter((row) => row.userAgent === agent && row.body.name.startsWith(prefix)).map((row) => ({ name: row.body.name, props: row.body.props }));
  };
  await page.goto(path);
  await expect(tablist(page)).toBeVisible();
  // The consent manager has started: from here a counted action is sent or refused by the visitor's choice.
  await page.waitForFunction(() => (window as Window & { paracosmConsent?: { ready?: boolean } }).paracosmConsent?.ready === true);
  return { context, page, posted, eventsNamed, settled, received };
}

const consentBar = (page: Page) => page.getByRole('region', { name: 'Analytics choices' });

test('one accepted press reports only an allowed tab or payer bucket', async ({ browser }) => {
  test.setTimeout(120_000);

  await test.step('a real choice of a tab and an enabled press of Start each send one event', async () => {
    // The address opens Digital twin: a tab the address restores is not a choice.
    const { context, page, posted, eventsNamed, settled, received } = await openCounted(browser, '/sim?tab=quickstart&make=twin');
    try {
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      // A look switch, a reload, and Run opened again on the tab it last showed send nothing.
      await page.getByRole('button', { name: /^Switch to the (dark|light) look$/ }).click();
      await page.reload();
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      await page.waitForFunction(() => (window as Window & { paracosmConsent?: { ready?: boolean } }).paracosmConsent?.ready === true);
      await openTab(page, 'sim');
      await openTab(page, 'quickstart');
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      // A press of the tab already chosen sends nothing.
      await twinTab(page).click();
      await settled();
      expect(eventsNamed('mk_')).toEqual([]);

      // A press of the other tab is one choice.
      await simulationTab(page).click();
      await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
      // A key chooses the other tab, and a press of that tab straight after is no second choice.
      await page.keyboard.press('ArrowRight');
      await expect(twinTab(page)).toBeFocused();
      await twinTab(page).click();
      await page.keyboard.press('Home');
      await expect(simulationTab(page)).toHaveAttribute('aria-selected', 'true');
      await settled();
      const tabs = [{ n: 'mk_tab', to: 'simulation' }, { n: 'mk_tab', to: 'twin' }, { n: 'mk_tab', to: 'simulation' }];
      expect(eventsNamed('mk_')).toEqual(tabs);

      // Start: who pays is on the screen before the press, and the event names that payer.
      const start = page.getByTestId('start-key');
      await expect(start).toBeEnabled();
      await expect(page.getByTestId('notice-count')).toHaveText(NOTICE_FREE);
      const setup = gate();
      let setups = 0;
      await page.route('**/setup', async (route) => {
        setups += 1;
        await setup.held;
        // The server refuses the run after the press was taken.
        await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Busy.' }) });
      });
      // The key takes the press, and a pointer press straight after is no second launch.
      await start.focus();
      await page.keyboard.press('Enter');
      await start.click({ force: true });
      await expect(twinTab(page)).toHaveAttribute('aria-disabled', 'true');
      // A locked tab takes no choice.
      await twinTab(page).click({ force: true });
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => setups).toBe(1);
      setup.release();
      await expect(page.getByTestId('start-failure')).toBeVisible();
      await settled();
      expect(setups).toBe(1);
      const all = [...tabs, { n: 'mk_start', tab: 'simulation', key: 'host' }];
      expect(eventsNamed('mk_')).toEqual(all);
      // Each event is its name, the dashboard's page and its fixed fields, and nothing else.
      for (const event of posted.filter((sent) => sent.n.startsWith('mk_'))) {
        expect(Object.keys(event).sort()).toEqual(['n', 'p', 'u']);
        expect(event.u).toBe('/sim');
      }
      // The server forwarded the same four, with the same fields.
      const forwarded = (rows: Array<{ name: string; props: Record<string, string> }>) => rows
        .map((row) => JSON.stringify({ name: row.name, props: Object.entries(row.props).sort() }))
        .sort();
      await expect.poll(async () => forwarded(await received('mk_'))).toEqual(forwarded(all.map(({ n, ...props }) => ({ name: n, props }))));

      // The visitor turns the count off: a choice after that sends nothing.
      await consentBar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      await expect(consentBar(page)).toBeHidden();
      await twinTab(page).click();
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      await simulationTab(page).click();
      await settled();
      expect(eventsNamed('mk_')).toEqual(all);
    } finally {
      await context.close();
    }
  });

  await test.step('a visitor who refused the count sends none of them', async () => {
    const { context, page, eventsNamed, settled, received } = await openCounted(browser, '/sim');
    try {
      await consentBar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      await expect(consentBar(page)).toBeHidden();
      await twinTab(page).click();
      await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
      await simulationTab(page).click();
      const start = page.getByTestId('start-key');
      await expect(start).toBeEnabled();
      await page.route('**/setup', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Busy.' }) }));
      await start.click();
      await expect(page.getByTestId('start-failure')).toBeVisible();
      await settled();
      expect(eventsNamed('mk_')).toEqual([]);
      expect(await received('mk_')).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

test('a visit to Run counts its Start band\'s view once, whichever tab shows first, and not again when a failed compile brings the screen back', async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page, eventsNamed, settled } = await openCounted(browser, '/sim?tab=quickstart&make=twin');
  const oneView = [{ n: 'qs_view', state: 'ready', entry: 'direct' }];
  try {
    // The Digital twin tab's band shows, waiting for the twin's names: that is the visit's view.
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'held');
    await expect.poll(async () => {
      await settled();
      return eventsNamed('qs_');
    }).toEqual(oneView);

    // Simulation's band is the same view of Run, and so is each return along the row.
    await expect(simulationPanel(page).getByTestId('start-band')).toHaveAttribute('data-state', 'ready');
    await simulationTab(page).click();
    await expect(page.locator(FIRST_SCREEN)).toBeVisible();
    await twinTab(page).click();
    await expect(twinStartBand(page)).toBeVisible();
    await simulationTab(page).click();
    await settled();
    expect(eventsNamed('qs_')).toEqual(oneView);

    // A brief whose compile fails shows the progress, then the same screen again: no second view of this entry to Run.
    let refused = 0;
    await page.route('**/api/quickstart/compile-from-seed', async (route) => {
      refused += 1;
      await route.abort();
    });
    await brief(page).fill(BRIEF);
    await page.getByTestId('write-your-own').getByRole('button', { name: 'Compile', exact: true }).click();
    await expect.poll(() => refused).toBe(1);
    await expect(simulationTab(page)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator(FIRST_SCREEN)).toBeVisible();
    await expect(brief(page)).toHaveValue(BRIEF);
    // The screen that came back knows its state again: a view it counted would have been sent by now.
    await expect(page.getByTestId('start-band')).toHaveAttribute('data-state', /^(ready|held)$/);
    await settled();
    expect(eventsNamed('qs_')).toEqual([{ n: 'qs_view', state: 'ready', entry: 'direct' }]);
  } finally {
    await context.close();
  }
});

/* The release sweep of the changed views: rows, keys, words, tokens and layouts. */

const ROW = '[data-testid="run-section-row"]';
const TWIN_PANEL = '#run-panel-twin';

/** Opens the Digital twin tab at one size in one look, with its card loaded and its form cleared. */
async function openTwinTab(page: Page, width: number, look: Look): Promise<void> {
  await open(page, '/sim?tab=quickstart&make=twin', width, look);
  await expect(twinStartKey(page)).toBeVisible();
  // The tab keeps its draft through a reload: clear it, so the empty form and its placeholders show.
  await twinCard(page).getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(twinName(page)).toHaveValue('');
}

/**
 * Each key (a button or a tab) inside the roots with no other control
 * beside it: no other drawn control shares its line, so it stands alone on a
 * row of its own.
 */
async function loneKeys(page: Page, roots: string[]): Promise<string[]> {
  return page.evaluate((selectors) => {
    const out: string[] = [];
    const drawn = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1 || el.closest('[hidden]')) return false;
      const style = getComputedStyle(el);
      return style.visibility !== 'hidden' && style.display !== 'none';
    };
    for (const selector of selectors) {
      const root = document.querySelector(selector);
      if (!root) continue;
      const controls = Array.from(root.querySelectorAll('button, [role="tab"], a[href], input:not([type="hidden"]), select, textarea')).filter(drawn);
      for (const key of controls.filter((c) => c.matches('button, [role="tab"]'))) {
        const k = key.getBoundingClientRect();
        const beside = controls.some((c) => {
          if (c === key || c.contains(key) || key.contains(c)) return false;
          const r = c.getBoundingClientRect();
          return k.top < r.bottom - 2 && r.top < k.bottom - 2;
        });
        if (!beside) out.push(`${selector}: "${(key.getAttribute('aria-label') ?? key.textContent ?? '').trim().slice(0, 40)}" stands alone on its row`);
      }
    }
    return out;
  }, roots);
}

/** True when the page scrolls sideways. */
const pageScrollsSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

/**
 * Every word in the root set in a face, a weight or a leading the feature
 * list does not name: Inter or JetBrains Mono, 400 or 600, body text at
 * 1.55 and other words at 1.4 (headings and Start's own label keep theirs).
 * A part whose words hold no letter or digit is a glyph and is left out.
 */
async function typeFaults(page: Page, root: string): Promise<string[]> {
  return page.locator(root).evaluate((surface) => {
    const out: string[] = [];
    for (const el of [surface, ...Array.from(surface.querySelectorAll('*'))]) {
      if (el instanceof SVGElement) continue;
      let text = '';
      el.childNodes.forEach((n) => { if (n.nodeType === Node.TEXT_NODE) text += n.textContent ?? ''; });
      if (el instanceof HTMLSelectElement) text = el.selectedOptions[0]?.textContent ?? '';
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) text = el.value;
      text = text.replace(/\s+/g, ' ').trim();
      if (!/[\p{L}\p{N}]/u.test(text)) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1 || el.closest('[hidden], .sr-only')) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden') continue;
      const face = style.fontFamily.split(',')[0]!.replace(/["']/g, '').trim();
      const said = `"${text.slice(0, 32)}"`;
      if (face !== 'Inter' && face !== 'JetBrains Mono') out.push(`${said} in ${face}`);
      if (style.fontWeight !== '400' && style.fontWeight !== '600') out.push(`${said} at weight ${style.fontWeight}`);
      const role = el.closest('[data-text]')?.getAttribute('data-text') ?? 'other';
      if (role === 'heading' || el.closest('[data-read-exception="primary-key-label"]')) continue;
      const leading = style.lineHeight === 'normal' ? NaN : parseFloat(style.lineHeight) / parseFloat(style.fontSize);
      const want = role === 'body' ? 1.55 : 1.4;
      if (!(Math.abs(leading - want) <= 0.02)) out.push(`${said} at leading ${Number.isNaN(leading) ? 'normal' : leading.toFixed(2)}, not ${want}`);
    }
    return out;
  });
}

/** Each empty field's placeholder in the root under the figure for other words: 7 to 1 and 15 px against the field's ground. */
async function placeholderFaults(page: Page, root: string): Promise<string[]> {
  return page.locator(root).evaluate((surface) => {
    const parse = (c: string): number[] => {
      const n = (c.match(/[\d.]+/g) ?? []).map(Number);
      return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1];
    };
    const lum = (c: number[]): number => {
      const f = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!);
    };
    const out: string[] = [];
    for (const field of Array.from(surface.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input[placeholder], textarea[placeholder]'))) {
      if (field.value || field.getBoundingClientRect().width <= 1) continue;
      const ground = parse(getComputedStyle(field).backgroundColor);
      if (ground[3] !== 1) { out.push(`"${field.placeholder}": its field has no ground of its own`); continue; }
      const ps = getComputedStyle(field, '::placeholder');
      const ink = parse(ps.color);
      const alpha = ink[3]! * Number(ps.opacity || '1');
      const drawn = [0, 1, 2].map((i) => ink[i]! * alpha + ground[i]! * (1 - alpha));
      const [a, b] = [lum(drawn), lum(ground)];
      const ratio = Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100;
      const px = parseFloat(ps.fontSize);
      if (ratio < 7 || px < 15) out.push(`"${field.placeholder}": ${ratio}:1 at ${px} px`);
    }
    return out;
  });
}

/** Words on an inactive key or field under the text floors: 7 to 1 and 15 px, save the filled key's label. */
async function inactiveFaults(page: Page, root: string): Promise<string[]> {
  return (await measureText(page, page.locator(root)))
    .filter((t) => t.inactive && !t.selector.includes('[data-read-exception="primary-key-label"]') && (t.ratio < 7 || t.px < 15))
    .map((t) => `${t.ratio}:1 at ${t.px} px: ${t.selector}`);
}

/** The focus ring a part draws: 2 px of the accent, 2 px from its edge, outside it or, in the tab row, inside it. */
async function ringOf(part: Locator): Promise<{ style: string; width: string; colour: string; gap: number }> {
  return part.evaluate((el) => {
    const style = getComputedStyle(el);
    const probe = document.createElement('span');
    probe.style.color = 'var(--amber)';
    document.body.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const width = parseFloat(style.outlineWidth);
    const offset = parseFloat(style.outlineOffset);
    return {
      style: style.outlineStyle,
      width: style.outlineWidth,
      colour: style.outlineColor === accent ? 'accent' : style.outlineColor,
      gap: offset >= 0 ? offset : -offset - width,
    };
  });
}

tabsTest('every row of the two tabs is one row from 320 px, with no key alone and the twin\'s examples scrolling with arrow keys', async ({ page }) => {
  test.setTimeout(240_000);
  for (const look of LOOKS) {
    for (const width of [320, 360, 390, 430, 480, 768]) {
      await test.step(`${width} px, ${look}`, async () => {
        await open(page, '/sim', width, look);
        expect.soft(await rowsOnOneRow(page), 'Simulation').toEqual([]);
        expect.soft(await loneKeys(page, [ROW]), 'Simulation').toEqual([]);
        expect.soft(await pageScrollsSideways(page), 'Simulation').toBe(false);

        await twinTab(page).click();
        await expect(twinStartKey(page)).toBeVisible();
        await twinCard(page).getByRole('button', { name: 'Clear', exact: true }).click();
        expect.soft(await rowsOnOneRow(page), 'empty twin').toEqual([]);
        expect.soft(await loneKeys(page, [ROW, TWIN_PANEL]), 'empty twin').toEqual([]);
        expect.soft(await pageScrollsSideways(page), 'empty twin').toBe(false);

        await twinCard(page).getByRole('button', { name: 'Patient · treatment' }).click();
        await expect(twinName(page)).not.toHaveValue('');
        expect.soft(await rowsOnOneRow(page), 'example loaded').toEqual([]);
        expect.soft(await loneKeys(page, [ROW, TWIN_PANEL]), 'example loaded').toEqual([]);
        expect.soft(await pageScrollsSideways(page), 'example loaded').toBe(false);

        // Simulation chosen while the twin holds a draft: the dot beside its name.
        await simulationTab(page).click();
        await expect(twinTab(page)).toHaveAccessibleName(/draft kept/);
        expect.soft(await rowsOnOneRow(page), 'draft kept').toEqual([]);
        expect.soft(await loneKeys(page, [ROW]), 'draft kept').toEqual([]);
      });
    }
  }

  for (const width of [320, 390]) {
    await test.step(`${width} px: the examples scroll by their Previous and Next keys, by pointer and by keyboard`, async () => {
      await openTwinTab(page, width, 'light');
      const previous = twinCard(page).getByRole('button', { name: 'Show previous examples', exact: true });
      const next = twinCard(page).getByRole('button', { name: 'Show next examples', exact: true });
      const keys = twinCard(page).getByRole('button', { name: 'Patient · treatment' }).locator('xpath=..');
      const at = () => keys.evaluate((el) => el.scrollLeft);
      // Clear, the row's last key, was pressed as the tab opened: the row goes back to its first.
      await keys.evaluate((el) => { el.scrollTo({ left: 0, behavior: 'instant' }); });
      await expect(previous).toBeDisabled();
      await expect(next).toBeEnabled();
      // The arrow keys stand on the examples' row.
      const [p, n, k] = [await previous.boundingBox(), await next.boundingBox(), await keys.boundingBox()];
      for (const arrow of [p!, n!]) expect(Math.abs((arrow.y + arrow.height / 2) - (k!.y + k!.height / 2))).toBeLessThanOrEqual(2);
      await next.click();
      await expect.poll(at).toBeGreaterThan(0);
      await expect(previous).toBeEnabled();
      // By keyboard to the end: Next turns inactive there and hands its focus to Previous.
      for (let press = 0; press < 10 && await next.isEnabled(); press += 1) {
        await next.focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(400);
      }
      await expect(next).toBeDisabled();
      const end = await at();
      await previous.focus();
      await page.keyboard.press('Enter');
      await expect.poll(at).toBeLessThan(end);
      expect(await pageScrollsSideways(page)).toBe(false);
    });
  }
});

tabsTest('every word, key and edge of the changed views meets its figure from 320 to 1,440 px in both looks', async ({ page }) => {
  test.setTimeout(300_000);
  for (const look of LOOKS) {
    for (const width of [320, 390, 600, 768, 1100, 1440]) {
      await test.step(`${width} px, ${look}`, async () => {
        await open(page, '/sim', width, look);
        expect.soft(await measureReadability(page, ROW), 'row, Simulation').toEqual([]);
        expect.soft(await measureReadability(page), 'first screen').toEqual([]);
        expect.soft(await typeFaults(page, ROW), 'row, Simulation').toEqual([]);
        expect.soft(targetFailures(await measureTargets(page, page.locator(ROW)), width), 'row targets').toEqual([]);

        await twinTab(page).click();
        await expect(twinStartKey(page)).toBeVisible();
        await twinCard(page).getByRole('button', { name: 'Clear', exact: true }).click();
        // The empty form: its placeholders, and Start inactive with what it waits for.
        await expect(twinStartKey(page)).toHaveAttribute('aria-disabled', 'true');
        await expect(twinStartKey(page)).toHaveAccessibleDescription('Name the subject and the change to start.');
        for (const root of [ROW, TWIN_PANEL]) {
          expect.soft(await measureReadability(page, root), `${root}, empty twin`).toEqual([]);
          expect.soft(await typeFaults(page, root), `${root}, empty twin`).toEqual([]);
          expect.soft(await inactiveFaults(page, root), `${root}, empty twin`).toEqual([]);
          expect.soft(targetFailures(await measureTargets(page, page.locator(root)), width), `${root} targets`).toEqual([]);
        }
        expect.soft(await placeholderFaults(page, TWIN_PANEL), 'placeholders').toEqual([]);

        await twinCard(page).getByRole('button', { name: 'Patient · treatment' }).click();
        await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
        expect.soft(await measureReadability(page, TWIN_PANEL), 'example loaded').toEqual([]);
        expect.soft(await typeFaults(page, TWIN_PANEL), 'example loaded').toEqual([]);
        if (width === 390 || width === 1440) {
          expect.soft(await axeFindings(page, ROW), 'row').toEqual([]);
          expect.soft(await axeFindings(page, TWIN_PANEL), 'twin').toEqual([]);
        }
      });
    }
  }

  for (const width of [390, 1440]) {
    await test.step(`${width} px: the focus ring of a tab, an example key and a field`, async () => {
      await open(page, '/sim', width, 'light');
      await simulationTab(page).focus();
      await page.keyboard.press('ArrowRight');
      await expect(twinTab(page)).toBeFocused();
      expect(await ringOf(twinTab(page))).toEqual({ style: 'solid', width: '2px', colour: 'accent', gap: 2 });
      await expect(twinStartKey(page)).toBeVisible();
      const example = twinCard(page).getByRole('button', { name: 'Patient · treatment' });
      await example.focus();
      expect(await ringOf(example)).toEqual({ style: 'solid', width: '2px', colour: 'accent', gap: 2 });
      await twinName(page).focus();
      expect(await ringOf(twinName(page))).toEqual({ style: 'solid', width: '2px', colour: 'accent', gap: 2 });
    });
  }

  for (const look of LOOKS) {
    await test.step(`the Digital twin tab that did not load, ${look}`, async () => {
      await open(page, '/sim', 390, look);
      const card = '**/assets/InterventionDemoCard-*.js';
      await page.route(card, (route) => route.abort());
      await twinTab(page).click();
      await expect(twinPanel(page).getByRole('status').filter({ hasText: 'This tab did not load.' })).toBeVisible();
      expect.soft(await measureReadability(page, TWIN_PANEL), 'did not load').toEqual([]);
      expect.soft(await rowsOnOneRow(page), 'did not load').toEqual([]);
      expect.soft(await axeFindings(page, TWIN_PANEL), 'did not load').toEqual([]);
      await page.unroute(card);
    });
  }
});

tabsTest('at 200 per cent text and WCAG text spacing the Digital twin tab loses no word or key at 320 px', async ({ page }) => {
  for (const look of LOOKS) {
    await test.step(look, async () => {
      await openTwinTab(page, 320, look);
      // The consent bar holds Start's bar above it until the visitor answers.
      const reject = consentBar(page).getByRole('button', { name: 'Reject all', exact: true });
      if (await reject.isVisible()) await reject.click();
      await expect(consentBar(page)).toBeHidden();
      await twinCard(page).getByRole('button', { name: 'Patient · treatment' }).click();
      const width = (await tablist(page).boundingBox())!.width;
      await scaleText(page, 2);
      await page.addStyleTag({ content: [
        `${ROW}, ${ROW} *, ${TWIN_PANEL}, ${TWIN_PANEL} * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }`,
        `${TWIN_PANEL} p { margin-bottom: 2em !important; }`,
      ].join('\n') });
      expect((await tablist(page).boundingBox())!.width).toBeLessThanOrEqual(width + 1);
      expect(await spacingFaults(page.locator(ROW))).toEqual({ cut: [], overlaps: [] });
      // At the column's end Start's bar rests in its place; held, it stands over the card's words by design.
      await runScroll(page, 1_000_000);
      await expect(twinPanel(page).getByTestId('start-bar')).toHaveAttribute('data-stuck', 'false');
      expect(await spacingFaults(page.locator(TWIN_PANEL))).toEqual({ cut: [], overlaps: [] });
      for (const key of [
        twinStartKey(page),
        twinPanel(page).getByRole('button', { name: 'Set turns', exact: true }),
        ...['Clear', 'Patient · treatment'].map((name) => twinCard(page).getByRole('button', { name, exact: true })),
      ]) {
        await key.scrollIntoViewIfNeeded();
        await expect(key).toBeInViewport();
      }
    });
  }
});

tabsTest('the live tokens hold the feature list\'s colours, and the tab row draws with them', async ({ page }) => {
  const tokens = { ink: '--text-1', quiet: '--forge-quiet', accent: '--amber', rust: '--rust', label: '--text-contrast', edge: '--edge-control' };
  const hex = {
    light: { ink: '#1a1208', quiet: '#4a3e2c', accent: '#6b4700', rust: '#8e2c0c', label: '#faf6ee', edge: '#6a5c44' },
    dark: { ink: '#f5f0e4', quiet: '#d8ccb0', accent: '#e8b44a', rust: '#e06530', label: '#0a0806', edge: '#a89878' },
  } as const;
  const rgb = (h: string) => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
  for (const look of LOOKS) {
    await open(page, '/sim', 390, look);
    const read = await page.evaluate((names) => Object.fromEntries(Object.entries(names).map(([role, token]) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${token})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return [role, colour];
    })), tokens);
    expect(read, look).toEqual(Object.fromEntries(Object.entries(hex[look]).map(([role, h]) => [role, rgb(h)])));
    const drawn = {
      chosen: await simulationTab(page).evaluate((el) => getComputedStyle(el).color),
      other: await twinTab(page).evaluate((el) => getComputedStyle(el).color),
      underline: await page.getByTestId('run-section-underline').evaluate((el) => getComputedStyle(el).backgroundColor),
      rule: await page.getByTestId('run-section-row').evaluate((el) => getComputedStyle(el).borderBottomColor),
    };
    expect(drawn, look).toEqual({ chosen: read.ink, other: read.quiet, underline: read.accent, rule: read.edge });
  }
});

tabsTest('Run lays out four ways at 390, 600, 1,100 and 1,440 px, and the twin view\'s first screen is counted at 390 by 844', async ({ page }, info) => {
  const shapes: string[] = [];
  for (const width of [390, 600, 1100, 1440]) {
    await open(page, '/sim', width, 'light');
    const row = (await page.getByTestId('run-section-row').boundingBox())!;
    const [a, b] = [(await simulationTab(page).boundingBox())!, (await twinTab(page).boundingBox())!];
    const line = page.getByTestId('run-section-line');
    const shown = await line.evaluate((el) => (getComputedStyle(el).display === 'none' ? 'no line'
      : Array.from(el.children).filter((part) => getComputedStyle(part).display !== 'none').map((part) => part.className).join('')));
    const halves = Math.abs(a.width - b.width) <= 1 && Math.abs(a.width + b.width - row.width) <= 2;
    shapes.push(`${halves ? 'halves' : 'own width'} · ${shown === 'no line' ? shown : /whole/i.test(shown) ? 'whole line' : 'short line'}`);
  }
  expect(shapes).toEqual(['halves · no line', 'own width · no line', 'own width · short line', 'own width · whole line']);

  // The intermediate twin entrance, counted as shipped: the row's two tabs, one stop of the tab order
  // (the chosen tab; the arrow keys reach the other), and the panel's counts recorded for QA.
  await openTwinTab(page, 390, 'light');
  await expect(tablist(page).getByRole('tab')).toHaveCount(2);
  const row = await firstScreen(page, page.getByTestId('run-section-row'));
  expect(row.controls).toBe(1);
  const panel = await firstScreen(page, page.locator(TWIN_PANEL));
  await info.attach('twin-390-light-first-screen', { contentType: 'application/json', body: JSON.stringify({ row, panel }, null, 2) });
});

tabsTest('the twin form\'s Subject and Intervention groups carry sentence-case labels at 15 px or more, at 390 and 1,440 px in both looks', async ({ page }) => {
  for (const width of [390, 1440]) {
    for (const look of LOOKS) {
      await openTwinTab(page, width, look);
      const name = `${width} px, ${look}`;
      for (const group of ['Subject', 'Intervention']) {
        const fieldset = twinCard(page).getByRole('group', { name: group, exact: true });
        await expect(fieldset, `${name}: the ${group} group`).toBeVisible();
        const legend = fieldset.locator('legend');
        const shown = await legend.evaluate((el) => {
          const style = getComputedStyle(el);
          return { text: (el as HTMLElement).innerText.trim(), transform: style.textTransform, size: parseFloat(style.fontSize) };
        });
        // innerText applies text-transform, so the label reads as a person sees it.
        expect(shown.text, `${name}: the ${group} label reads in sentence case`).toBe(group);
        expect(shown.transform, `${name}: the ${group} label is not set in capitals`).toBe('none');
        expect(shown.size, `${name}: the ${group} label is 15 px or more`).toBeGreaterThanOrEqual(15);
      }
    }
  }
});

/* Start on the Digital twin tab: one key, one run, and every state it can be in. */

const twinWaits = (page: Page) => twinStartBand(page).getByTestId('twin-waits-for');
const twinFailure = (page: Page) => twinStartBand(page).getByTestId('start-failure');
const twinTurns = (page: Page) => twinCard(page).getByRole('group', { name: 'Run', exact: true }).getByRole('spinbutton', { name: 'Turns', exact: true });
/** A reset of the day's free runs that no test outlives, and is later than the server's own next one. */
const laterReset = () => Date.now() + 3 * 24 * 60 * 60 * 1000;
/** Answers the visitor's consent bar, which stands over Start's until then. */
async function refuseCount(page: Page): Promise<void> {
  await consentBar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
  await expect(consentBar(page)).toBeHidden();
}
/** What holds in every state of the twin's Start: one key shown, beside another control, with no pair's question and no word of a key. */
async function expectTwinBand(page: Page, state: string): Promise<void> {
  const band = twinStartBand(page);
  await expect(band).toHaveAttribute('data-state', state);
  await expect(page.getByTestId('start-band').filter({ visible: true })).toHaveCount(1);
  await expect(twinPanel(page).getByText('Who do you think will win?')).toHaveCount(0);
  expect(await loneKeys(page, [TWIN_PANEL]), state).toEqual([]);
  expect((await band.innerText()).match(/\bAPI key\b/i), `${state}: nothing suggests a key`).toBeNull();
  expect(await rowsOnOneRow(page), state).toEqual([]);
  expect(await pageScrollsSideways(page), state).toBe(false);
}

test('Start on the Digital twin tab names the twin and its length, and one press starts one twin and no pair', async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await openTwin(browser, { width: 390, look: 'light' });
  try {
    await refuseCount(page);
    let twins = 0;
    let setups = 0;
    await page.route('**/setup', (route) => { setups += 1; return route.abort(); });
    const reach = gate();
    const answer = gate();
    let posted: Record<string, unknown> = {};
    await page.route(TWIN_ROUTE, async (route) => {
      twins += 1;
      posted = route.request().postDataJSON() as Record<string, unknown>;
      await reach.held;
      const response = await route.fetch();
      await answer.held;
      await route.fulfill({ response }).catch(() => undefined);
    });

    // Nothing named: Start is inactive, and says what it waits for. The day's free runs are counted as on Simulation.
    await expectTwinBand(page, 'held');
    await expect(twinWaits(page)).toHaveText('Name the subject and the change to start.');
    await twinStartKey(page).click({ force: true });
    await expect(twinPanel(page).getByTestId('notice-count')).toHaveText(/^You have 1\s+of\s+1 free runs left today\./);

    // Both named by hand, with the change described: that is a run, and the ids nobody wrote come from the names.
    await twinName(page).fill('Ada Example');
    const change = twinCard(page).getByRole('group', { name: 'Intervention', exact: true });
    await change.getByRole('textbox', { name: 'Name', exact: true }).fill('Shorter shifts');
    await expect(twinWaits(page)).toHaveText('Describe the change to start.');
    await change.getByRole('textbox', { name: 'Description', exact: true }).fill('Six-hour shifts in place of twelve.');
    // Facts that are not JSON would be left out of the run without a word: Start waits, and says which field holds them.
    const profile = twinCard(page).getByRole('textbox', { name: 'Profile (JSON)', exact: true });
    await profile.fill('{"age": 31,}');
    await expect(twinWaits(page)).toHaveText('Profile is not readable JSON. Correct it, or empty the field, to start.');
    await expect(profile).toHaveAttribute('aria-invalid', 'true');
    await profile.fill('');
    const signals = twinCard(page).getByRole('textbox', { name: 'Signals (JSON)', exact: true });
    await signals.fill('{"label": "sleep"}');
    await expect(twinWaits(page)).toHaveText('Signals is not a readable JSON list. Correct it, or empty the field, to start.');
    await signals.fill('');
    // The stub engine plays the server's own twin world; any other would call a model.
    await twinCard(page).getByRole('group', { name: 'Run', exact: true }).getByRole('combobox', { name: 'World', exact: true }).selectOption('t2d-glp1-protocol');
    await expectTwinBand(page, 'ready');
    await expect(twinStartKey(page)).toHaveAccessibleName('Start the digital twin of Ada Example: 2 turns, about 1 minute');

    // Set turns goes to the card's Turns field, clear of the bar, and Start says the new length.
    await twinPanel(page).getByRole('button', { name: 'Set turns', exact: true }).click();
    await expect(twinTurns(page)).toBeFocused();
    await expect.poll(async () => {
      const [field, bar] = [(await twinTurns(page).boundingBox())!, (await twinPanel(page).getByTestId('start-bar').boundingBox())!];
      return Math.round(field.y + field.height - bar.y);
    }, { message: 'the field stands above the bar' }).toBeLessThanOrEqual(1);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('3');
    await expect(twinStartKey(page)).toHaveAccessibleName('Start the digital twin of Ada Example: 3 turns, about 1 and a half minutes');
    await expect(twinPanel(page).locator('[data-run-mark]')).toHaveCount(3);
    await expect(twinPanel(page).getByTestId('run-end')).toHaveText('Result');

    // Two presses in one breath start one twin, and nothing of Simulation's.
    await twinStartKey(page).evaluate((key: HTMLElement) => { key.click(); key.click(); });
    await expect(twinRunning(page)).toBeVisible();
    await expect.poll(() => twins).toBe(1);
    expect(posted.subject).toMatchObject({ id: 'ada-example', name: 'Ada Example' });
    expect(posted.intervention).toMatchObject({ id: 'shorter-shifts', name: 'Shorter shifts', description: 'Six-hour shifts in place of twelve.' });
    expect(posted.options).toEqual({ maxTurns: 3, seed: 11, costPreset: 'economy' });

    // Back on Run while it opens, then while it runs.
    await openTab(page, 'quickstart');
    await expectTwinBand(page, 'starting');
    await expect(twinStartKey(page)).toHaveAccessibleName('Starting…');
    reach.release();
    await expectTwinBand(page, 'running');
    await expect(twinStartKey(page)).toHaveAccessibleName('Running…');
    await expect(twinStartBand(page).getByTestId('twin-on-watch')).toHaveText('Your digital twin is running. Its turns show on Watch.');
    answer.release();
    await expect(twinResult(page)).toBeVisible();
    expect([twins, setups]).toEqual([1, 0]);

    // The twin took the day's one free run from both tabs. What the visitor wrote is where they left it.
    await openTab(page, 'quickstart');
    await expectTwinBand(page, 'limit');
    await expect(twinName(page)).toHaveValue('Ada Example');
    await expect(twinTurns(page)).toHaveValue('3');
    await expect(twinPanel(page).getByTestId('at-limit-reset')).toHaveText(/^Your internet address has no free runs left today\. They reset at /);
    await expect(twinPanel(page).getByTestId('at-limit-after')).toHaveText('Until then you can replay a saved run for free.');
    await expect(twinPanel(page).getByRole('link', { name: 'Watch your last run again', exact: true })).toBeVisible();
    await expect(twinPanel(page).getByRole('link', { name: 'See the saved runs in Library', exact: true })).toBeVisible();
    await simulationTab(page).click();
    await expect(simulationPanel(page).getByTestId('start-band')).toHaveAttribute('data-state', 'limit');
    await expect(simulationPanel(page).getByTestId('add-key-link'), 'Simulation keeps its own way on').toBeVisible();
  } finally {
    await endHeldRoutes(page);
    await context.request.post('/clear').catch(() => undefined);
    await context.close();
  }
});

for (const width of [390, 1440] as const) {
  for (const look of LOOKS) {
    test(`every state of the twin's Start at ${width} px in ${look} @twin-picture`, async ({ browser }) => {
      test.setTimeout(180_000);
      const { context, page } = await openTwin(browser, { width, look });
      /** Checks what holds in every state, and keeps its picture where the pictures workflow asks for one. */
      const seen = async (state: string, name = state, bandOf: 'twin' | 'simulation' = 'twin') => {
        if (bandOf === 'twin') await expectTwinBand(page, state);
        else await expect(simulationPanel(page).getByTestId('start-band')).toHaveAttribute('data-state', state);
        if (bandOf === 'twin') expect.soft(await measureReadability(page, TWIN_PANEL), name).toEqual([]);
        if (!process.env.TWIN_RESULT_PICTURES) return;
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: `test-pictures/twin-result/start-${name}-${width}-${look}.png`, animations: 'disabled', caret: 'hide' });
      };
      try {
        await refuseCount(page);
        await seen('held', 'no-names');
        await twinCard(page).getByRole('button', { name: 'Patient · treatment' }).click();
        await seen('ready');

        // Every run slot is taken: the visitor is back on the tab, the reason over Start and focus on the key.
        await page.route(TWIN_ROUTE, (route) => route.fulfill({
          status: 503, json: { error: 'The server is running 3 runs, its most.', runsInFlight: 3, maxRuns: 3 },
        }));
        await pressTwinStart(page);
        await expect(twinFailure(page)).toHaveText('Every run slot on the server is in use. Press Start again in a minute.');
        await expect(twinFailure(page)).toHaveAttribute('role', 'alert');
        await expect(twinStartKey(page)).toBeFocused();
        await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
        await seen('ready', 'server-full');

        // Any other refusal says the server's own words.
        await page.unroute(TWIN_ROUTE);
        await page.route(TWIN_ROUTE, (route) => route.fulfill({ status: 404, json: { error: "Scenario 'my-clinic' not found." } }));
        await pressTwinStart(page);
        await expect(twinFailure(page)).toHaveText("Scenario 'my-clinic' not found.");
        await seen('ready', 'refused');

        // The press reads the day's count again. Another tab took the last run: nothing is posted, and the visitor stays with what they wrote.
        await page.unroute(TWIN_ROUTE);
        let posted = 0;
        await page.route(TWIN_ROUTE, (route) => { posted += 1; return route.abort(); });
        const count = gate();
        await page.route('**/rate-limit', async (route) => {
          await count.held;
          const resetAt = laterReset();
          await route.fulfill({ json: { allowed: false, remaining: 0, limit: 1, resetAt, resetAtISO: new Date(resetAt).toISOString() } });
        });
        await pressTwinStart(page);
        await expect(twinStartKey(page)).toHaveAccessibleName('Checking your free runs…');
        await expect(simulationTab(page), 'no run of the other tab starts meanwhile').toHaveAttribute('aria-disabled', 'true');
        await seen('checking');
        count.release();
        await expect(twinPanel(page).getByTestId('at-limit-reset')).toBeVisible();
        await seen('limit');
        expect(posted).toBe(0);
        await expect(twinName(page)).toHaveValue('Maria Chen');
        await simulationTab(page).click();
        await seen('limit', 'limit-simulation', 'simulation');
        await twinTab(page).click();

        // No connection stands over everything else, and goes with it.
        await context.setOffline(true);
        await expect(twinPanel(page).getByTestId('start-offline')).toHaveText('Start works when you are back online.');
        await seen('offline');
        await context.setOffline(false);
        await expect(twinStartBand(page)).toHaveAttribute('data-state', 'limit');

        // The twin whose request is out, seen from Run: opening, then running.
        await page.unroute('**/rate-limit');
        await page.unroute(TWIN_ROUTE);
        const reach = gate();
        const answer = gate();
        await page.route(TWIN_ROUTE, async (route) => {
          await reach.held;
          const response = await route.fetch();
          await answer.held;
          await route.fulfill({ response }).catch(() => undefined);
        });
        await page.reload();
        await pressTwinStart(page);
        await expect(twinRunning(page)).toBeVisible();
        await openTab(page, 'quickstart');
        await seen('starting');
        reach.release();
        await seen('running');
        answer.release();
        await twinAnswerHandled(page);
      } finally {
        await endHeldRoutes(page);
        await context.request.post('/clear').catch(() => undefined);
        await context.close();
      }
    });
  }
}

test('a twin the server refuses at the day\'s limit brings the visitor back to their fields with the refusal\'s reset time, on both tabs', async ({ browser }) => {
  const { context, page } = await openTwin(browser, { width: 1440, look: 'dark' });
  try {
    await page.route(TWIN_ROUTE, (route) => route.fulfill({
      status: 429,
      json: { error: 'The demo\'s free runs for today are used up. To start a run now, add your own API key in Settings.', scope: 'demo', limit: 40, remaining: 0, resetAt: laterReset() },
    }));
    await runTwin(page);
    await expect(twinTab(page)).toHaveAttribute('aria-selected', 'true');
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'limit');
    await expect(twinPanel(page).getByTestId('at-limit-reset')).toHaveText(/^The demo’s free runs for today are used up\. They return at /);
    await expect(page.getByText(/add your own API key/).filter({ visible: true }), 'neither the band nor the notice over the page suggests a key').toHaveCount(0);
    await expect(twinName(page)).toHaveValue('Maria Chen');
    await simulationTab(page).click();
    await expect(simulationPanel(page).getByTestId('start-band')).toHaveAttribute('data-state', 'limit');
  } finally {
    await context.close();
  }
});

/* Pictures: the same four views on the base build and on the head build. */

for (const [layoutIndex, layout] of BUILDER_LAYOUTS.entries()) {
  for (const [lookIndex, look] of BUILDER_LOOKS.entries()) {
    test(`captures the builder views at ${layout.width}px in ${look}`, async ({ browser }, info) => {
      test.skip(!BUILDER_CAPTURE, 'The pictures need the base and head builds the job makes on this branch.');
      test.setTimeout(240_000);
      for (const [sideIndex, side] of BUILDER_SIDES.entries()) {
        const visitor = ((layoutIndex * 2 + lookIndex) * 2 + sideIndex) * 3 + info.retry;
        const { context, page } = await openBuilder(browser, side, layout, look, visitor);
        try {
          for (const state of ['simulation', 'twin-restored'] as const) {
            await driveBuilderState(page, side, state);
            await captureBuilder(page, side, `${state}-${layout.width}-${look}.png`, layout);
          }
          const release = await driveBuilderState(page, side, 'twin-running');
          await captureBuilder(page, side, `twin-running-${layout.width}-${look}.png`, layout);
          release();
          await expect(twinResult(page)).toBeVisible();
          await builderToTop(page);
          await captureBuilder(page, side, `twin-result-${layout.width}-${look}.png`, layout);
        } finally {
          await context.close();
        }
      }
    });
  }
}

test('compares the published builder pictures', async ({ page }) => {
  test.skip(process.env.BUILDER_PICTURE_COMPARE_ONLY !== '1', 'The comparison runs as the job\'s last step, after the pictures upload.');
  test.setTimeout(180_000);
  expect(await compareBuilderPictures(page)).toEqual([]);
});
