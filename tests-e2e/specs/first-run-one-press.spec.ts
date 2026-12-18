/**
 * A first run takes one press (issue #323, its change to the spec of
 * 12 Dec 2026), from the landing page's run keys to Watch.
 *
 * The page talks to the real server over HTTP and SSE, in hosted_demo mode
 * with one run a day for each internet address
 * (tests-e2e/support/first-run-server.ts), whose pair runner writes each
 * leader's turn 1 and holds the run open, whose compile of a typed what-if
 * takes 1.5 seconds, and which keeps two example runs: one of Lunar Outpost
 * and one of Mars Genesis. Each test, and each retry of it, sends internet
 * addresses of its own in x-real-ip, so no two share a day's count. No free
 * run left is the server's count answered as none left (GET /rate-limit),
 * as the Run tab's first screen spec answers it.
 *
 * Done when:
 * 1. On the landing page, with a free run left, at 390 and 1,440 px in both
 *    looks, Run this scenario on Lunar Outpost shows turn 1 of Lunar Outpost
 *    on Watch within 5 seconds of the press, and the Run tab's setup screen
 *    never draws on the way. The hero's Run a what-if and a shared
 *    /sim/scenario/<id>?start=1 address start the same way. On the visitor's
 *    own key an address alone asks on Watch first, and a run key pressed in
 *    the tab starts the run at once.
 * 2. The same press with no free run left plays Lunar Outpost's saved run on
 *    Watch from turn 1, with one line that says it is a saved run and when
 *    free runs return, and a key to add an API key. A scenario with no saved
 *    run plays the Mars Genesis one and says so.
 * 3. A typed what-if of 200 characters or more and Run this what-if: Watch
 *    shows the compile as the run's first stage, then turn 1, with no Compile
 *    pressed; under 200 characters the key stays on the landing page and says
 *    how many more characters it needs.
 * 4. The Run tab at 390 px: Start is on screen without scrolling the page,
 *    and scrolling the Run panel to its end shows the whole first screen; with
 *    no free run left a filled key that plays a saved run stands there.
 * 5. Library at 390 px: the example run is a link, and pressing it, or its row
 *    and Enter, opens the run.
 * 6. A typed what-if and Run this what-if with no free run left, at 390 and
 *    1,440 px in both looks: Watch plays the Mars Genesis saved run, and its
 *    line says the visitor's what-if did not run, names the saved run and says
 *    when free runs return; on a phone the one-row line leads with it. Back
 *    on the home page, by the back key or a new visit, the box still holds
 *    the what-if; another browser's box is empty.
 * 7. On the visitor's own key the same press compiles the what-if at once.
 * 8. On a server whose ceiling of one free run a day across every address is
 *    spent by another address (PORT 3508, RATE_LIMIT_GLOBAL=1): a press of
 *    Start the server refuses says the demo's free runs are used up and when
 *    they return, beside a saved run and the API key field; a run key's press
 *    plays the saved run and says the same, and says it on Watch when no
 *    saved run can be read; and a run on the visitor's own key starts.
 *
 * Each case saves pictures into test-pictures/first-run-one-press/, which
 * CI uploads.
 */
import { test, expect, type Locator, type Page, type Route, type TestInfo } from '@playwright/test';
import { FIRST_SCREEN } from '../support/first-screen-measure.js';
import { runPanel } from '../support/library.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The first run server lives on a local port of its own.');

const SERVER = 'http://127.0.0.1:3500';
const PICTURES = 'test-pictures/first-run-one-press';

test.use({ baseURL: SERVER, deviceScaleFactor: 1 });

type Look = 'light' | 'dark';
const LOOKS: readonly Look[] = ['light', 'dark'];
const WIDTHS = [390, 1440] as const;
const sizeAt = (width: number) => ({ width, height: width < 900 ? 844 : 900 });

/** Done when 1: turn 1 on Watch within this long of the press. */
const FIRST_TURN_MS = 5_000;
/** A typed what-if of 200 characters or more. */
const WHAT_IF = 'What if a port city closes its harbour for a week while a storm surge threatens the breakwater, '
  + 'the ferries stop running, the hospital works on generators, and two harbour masters disagree on whether to '
  + 'evacuate the low districts first?';
/** A what-if under 200 characters. */
const SHORT_WHAT_IF = 'What if a port city closes its harbour for a week?';
const MIN_WHAT_IF = 200;

let defined = 0;
/**
 * A test of this spec. Its context sends an internet address of its own,
 * and `fresh()` moves it to another, unused one: each address has one free
 * run a day. Nine addresses a test, three for each try of it. The run a test
 * started is stopped after it.
 */
function firstRunTest(
  title: string,
  body: (fixtures: { page: Page; fresh: () => Promise<void> }, info: TestInfo) => Promise<void>,
): void {
  const index = defined++;
  test(title, async ({ page, context }, info) => {
    let step = 0;
    const fresh = async () => {
      const n = index * 9 + info.retry * 3 + step;
      step = Math.min(step + 1, 2);
      await context.setExtraHTTPHeaders({ 'x-real-ip': `${n < 254 ? '203.0.113' : '198.18.0'}.${1 + n % 254}` });
    };
    await fresh();
    try {
      await body({ page, fresh }, info);
    } finally {
      await page.request.post(`${SERVER}/clear`).catch(() => undefined);
    }
  });
}

/** Sets the look before any page draws. */
async function useLook(page: Page, look: Look): Promise<void> {
  await page.addInitScript((l) => {
    try { window.localStorage.setItem('paracosm-theme', l); } catch { /* storage is optional */ }
  }, look);
}

/**
 * Notes, on every page this tab loads, whether the Run tab's setup screen
 * was ever drawn: the first address it drew on, kept in the tab's session
 * storage, which the landing page and the dashboard share.
 */
async function watchForSetup(page: Page): Promise<void> {
  await page.addInitScript((selector) => {
    const check = () => {
      const screen = document.querySelector(selector);
      if (screen && screen.getClientRects().length > 0) {
        try {
          if (!window.sessionStorage.getItem('first-run:setup-drawn')) window.sessionStorage.setItem('first-run:setup-drawn', window.location.href);
        } catch { /* storage is optional */ }
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }, FIRST_SCREEN);
}

/** The address the Run tab's setup screen first drew on, or null when it never drew. */
const setupDrawn = (page: Page): Promise<string | null> =>
  page.evaluate(() => window.sessionStorage.getItem('first-run:setup-drawn'));

/** Presses Reject all when the consent bar shows, so it covers no key. */
async function rejectConsent(page: Page): Promise<void> {
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  await reject.waitFor({ state: 'visible', timeout: 2_000 }).then(() => reject.click(), () => undefined);
}

/** Opens the landing page at one size in one look. */
async function openHome(page: Page, width: number, look: Look): Promise<void> {
  await page.setViewportSize(sizeAt(width));
  await useLook(page, look);
  await watchForSetup(page);
  await page.goto('/');
  await rejectConsent(page);
}

/** The landing page's Run this scenario key of one scenario. */
const runKey = (page: Page, id: string): Locator => page.locator(`li.lp-scn[data-scenario="${id}"] a.lp-scn-run`);

/** Watch's run line: its value names the turn on screen. */
const runLine = (page: Page): Locator => page.locator('#tabpanel-sim').getByRole('slider', { name: 'Run line' });

/** Watch's heading with the run's scenario. */
const runName = (page: Page, name: string): Locator =>
  page.locator('#tabpanel-sim').getByRole('heading', { name, exact: true });

/** Answers the day's count as none left, with its reset 6 hours on. */
async function noFreeRunLeft(page: Page): Promise<number> {
  const resetAt = Date.now() + 6 * 60 * 60 * 1000;
  await page.route('**/rate-limit', (route: Route) => route.fulfill({ json: { allowed: false, remaining: 0, limit: 1, resetAt } }));
  return resetAt;
}

/** The server's example runs: their ids by scenario. */
async function examplesByScenario(page: Page): Promise<Map<string, string>> {
  const answer = await (await page.request.get(`${SERVER}/sessions/examples`)).json() as { examples: Array<{ id: string; scenarioId?: string }> };
  return new Map(answer.examples.map(example => [example.scenarioId ?? '', example.id]));
}

const picture = (page: Page, name: string) =>
  page.screenshot({ path: `${PICTURES}/${name}.png`, animations: 'disabled' });

/**
 * Finds the line over a saved run played in place of a run on screen. From
 * 600 px its full sentence shows. On a phone, while the run plays, the line
 * is one row that leads with `why`, uncut, then names the run; the sentence
 * opens from it.
 */
async function savedRunLineShown(page: Page, width: number, why: string, scenario: string): Promise<void> {
  const sentence = page.getByTestId('saved-run-instead');
  if (width < 600) {
    const row = page.getByRole('region', { name: 'Run', exact: true }).getByRole('button', { name: `${why}: a saved run of ${scenario}`, exact: true });
    await expect(row).toBeVisible();
    const over = await row.evaluate((key, words) => {
      const range = document.createRange();
      range.setStart(key.firstChild!, 0);
      range.setEnd(key.firstChild!, words.length);
      return range.getBoundingClientRect().right - key.getBoundingClientRect().right;
    }, why);
    expect(over, `the row shows “${why}” whole`).toBeLessThanOrEqual(0);
    await expect(sentence).toBeHidden();
    await row.click();
  }
  await expect(sentence).toBeVisible();
}

/** Presses a key and answers how long turn 1 then took to show on Watch, in milliseconds. */
async function pressUntilTurnOne(page: Page, key: Locator): Promise<number> {
  await key.scrollIntoViewIfNeeded();
  const pressed = Date.now();
  await key.click();
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen/, { timeout: FIRST_TURN_MS + 5_000 });
  return Date.now() - pressed;
}

// Done when 1.
for (const width of WIDTHS) {
  for (const look of LOOKS) {
    firstRunTest(`Done when 1: Run this scenario on Lunar Outpost opens Watch on its turn 1 with no screen between, at ${width} px in the ${look} look`, async ({ page }) => {
      test.setTimeout(90_000);
      await openHome(page, width, look);
      const key = runKey(page, 'lunar-outpost');
      await expect(key).toHaveAttribute('href', '/sim/scenario/lunar-outpost?start=1');
      const took = await pressUntilTurnOne(page, key);
      expect(took, 'turn 1 shows on Watch within 5 seconds of the press').toBeLessThanOrEqual(FIRST_TURN_MS);
      await expect(runName(page, 'Lunar Outpost')).toBeVisible();
      const watch = page.locator('#tabpanel-sim');
      await expect(runLine(page).locator('[data-run-mark="1"]')).toHaveAttribute('title', /Lunar Arrival/);
      await expect(watch.getByText('Lunar Arrival', { exact: true }).filter({ visible: true }).first()).toBeVisible();
      for (const side of [1, 2]) {
        await expect(watch.locator(`[data-watch-side="${side}"]`).getByText('Deciding…', { exact: true })).toHaveCount(1);
      }
      await expect(watch.getByText('Deciding…', { exact: true }).filter({ visible: true }).first()).toBeVisible();
      await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('tab') === 'sim' && !url.searchParams.has('start'));
      expect(await setupDrawn(page), 'the Run tab’s setup screen never draws between the press and the run').toBeNull();
      await picture(page, `watch-turn-1-lunar-outpost-${width}-${look}`);
    });
  }
}

firstRunTest('Done when 1: the hero’s Run a what-if and a shared scenario address start the run at once', async ({ page, fresh }) => {
  test.setTimeout(120_000);
  await openHome(page, 1440, 'light');
  const hero = page.locator('a.lp-key[data-lp-demo="hero"]');
  await expect(hero).toHaveAttribute('href', '/sim?start=1');
  await expect(page.locator('a.lp-key[data-lp-demo="closing"]')).toHaveAttribute('href', '/sim?start=1');
  expect(await pressUntilTurnOne(page, hero), 'the hero key’s run shows turn 1 within 5 seconds').toBeLessThanOrEqual(FIRST_TURN_MS);
  await expect(runName(page, 'Mars Genesis')).toBeVisible();
  expect(await setupDrawn(page)).toBeNull();
  await page.request.post(`${SERVER}/clear`);

  // A shared address, typed or followed from elsewhere, from another internet address with its own free run.
  await fresh();
  await page.goto('/');
  await page.evaluate(() => window.sessionStorage.removeItem('first-run:setup-drawn'));
  const started = Date.now();
  await page.goto('/sim/scenario/deep-ocean-station?start=1');
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen/, { timeout: FIRST_TURN_MS + 5_000 });
  expect(Date.now() - started, 'the shared address shows turn 1 within 5 seconds').toBeLessThanOrEqual(FIRST_TURN_MS);
  await expect(runName(page, 'Deep Ocean Station')).toBeVisible();
  expect(await setupDrawn(page)).toBeNull();
});

firstRunTest('Done when 1: on the visitor’s own key an address alone asks on Watch first, and a run key pressed in this tab starts at once', async ({ page, fresh }) => {
  test.setTimeout(120_000);
  await page.setViewportSize(sizeAt(1440));
  await useLook(page, 'light');
  await page.addInitScript(() => { window.sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-first-run-own-key"}'); });
  await watchForSetup(page);
  const setups: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/setup') setups.push(request.url());
  });

  // A link followed from elsewhere: Watch asks before the run spends the visitor's key, and posts no run.
  await page.goto('/sim/scenario/lunar-outpost?start=1');
  const ask = page.getByTestId('one-press-status');
  await expect(ask).toHaveAttribute('data-stage', 'confirm');
  await expect(ask.getByRole('heading', { name: 'Start Lunar Outpost?', exact: true })).toBeVisible();
  await expect(ask).toContainText('It runs on your own API key, and your provider bills you.');
  await expect(ask.getByRole('link', { name: 'Go to Run', exact: true })).toBeVisible();
  expect(setups, 'the address alone posts no run').toHaveLength(0);
  await picture(page, 'own-key-asks-first-1440-light');
  await ask.getByRole('button', { name: 'Start the run', exact: true }).click();
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen/, { timeout: FIRST_TURN_MS + 10_000 });
  expect(setups, 'the yes posts one run').toHaveLength(1);
  await page.request.post(`${SERVER}/clear`);

  // A run key pressed on the home page in this tab is the visitor's own ask: the run starts with no question.
  await fresh();
  await page.goto('/');
  await rejectConsent(page);
  await pressUntilTurnOne(page, runKey(page, 'deep-ocean-station'));
  await expect(runName(page, 'Deep Ocean Station')).toBeVisible();
  expect(setups).toHaveLength(2);
  expect(await setupDrawn(page), 'the Run tab’s setup screen never draws').toBeNull();
});

// Done when 2.
for (const width of WIDTHS) {
  for (const look of LOOKS) {
    firstRunTest(`Done when 2: with no free run left, Run this scenario plays Lunar Outpost’s saved run from turn 1 and says so, at ${width} px in the ${look} look`, async ({ page }) => {
      test.setTimeout(90_000);
      await noFreeRunLeft(page);
      const examples = await examplesByScenario(page);
      await openHome(page, width, look);
      await runKey(page, 'lunar-outpost').click();
      await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'sim' && url.searchParams.get('replay') === examples.get('lunar-outpost'));
      const line = page.getByTestId('saved-run-instead');
      await expect(line).toContainText('No free run is left today, so this is a saved run of Lunar Outpost.');
      await expect(line).toContainText(/Free runs return at \d/);
      // It plays from turn 1: turn 1 shows, then the next turn comes by itself.
      await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 1 of 6 on screen');
      await picture(page, `saved-run-instead-${width}-${look}`);
      await savedRunLineShown(page, width, 'No free run left', 'Lunar Outpost');
      await expect(page.locator('#tabpanel-sim').getByRole('link', { name: 'Add your API key in Settings', exact: true })).toBeVisible();
      await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 2 of 6 on screen', { timeout: 8_000 });
      expect(await setupDrawn(page), 'the Run tab’s setup screen never draws').toBeNull();
    });
  }
}

firstRunTest('Done when 2: a scenario with no saved run plays the Mars Genesis one and says so', async ({ page }) => {
  test.setTimeout(90_000);
  await noFreeRunLeft(page);
  const examples = await examplesByScenario(page);
  expect(examples.has('deep-ocean-station'), 'the server keeps no saved run of Deep Ocean Station').toBe(false);
  await openHome(page, 1440, 'dark');
  await runKey(page, 'deep-ocean-station').click();
  await expect(page).toHaveURL(url => url.searchParams.get('replay') === examples.get('mars-genesis'));
  await expect(page.getByTestId('saved-run-instead'))
    .toContainText('No free run is left today, and Deep Ocean Station has no saved run, so this is a saved run of Mars Genesis.');
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 1 of 6 on screen');
  await picture(page, 'saved-run-instead-fallback-1440-dark');
});

// Done when 3.
for (const [width, look] of [[390, 'dark'], [1440, 'light']] as const) {
  firstRunTest(`Done when 3: a typed what-if shows its compile on Watch, then turn 1, with no Compile pressed, at ${width} px in the ${look} look`, async ({ page }) => {
    test.setTimeout(120_000);
    expect(WHAT_IF.length).toBeGreaterThanOrEqual(MIN_WHAT_IF);
    await openHome(page, width, look);
    const field = page.getByLabel('Your what-if', { exact: true });
    const key = page.getByRole('button', { name: 'Run this what-if', exact: true });
    const note = page.locator('form.lp-own .lp-own-note');

    // Under 200 characters the key stays on the landing page and says how many more it needs.
    await field.scrollIntoViewIfNeeded();
    await field.fill(SHORT_WHAT_IF);
    await key.click();
    await expect(note).toHaveText(`Write ${MIN_WHAT_IF - SHORT_WHAT_IF.length} more characters to run this what-if.`);
    await expect(page).toHaveURL(url => url.pathname === '/');
    await expect(field).toBeFocused();

    const compiles: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/quickstart/compile-from-seed') compiles.push(request.url());
    });
    await field.fill(WHAT_IF);
    await key.click();
    const stage = page.locator('#tabpanel-sim').getByRole('status').filter({ hasText: 'Building the scenario from your what-if' });
    await expect(stage).toBeVisible();
    // While it is built, Watch holds the visitor's own words and the time passed, which the status does not say each second.
    const waiting = page.getByTestId('one-press-status');
    await expect(waiting.getByRole('region', { name: 'Your what-if', exact: true })).toContainText(WHAT_IF.trim());
    await expect(waiting.getByTestId('one-press-clock')).toHaveText(/^\d+ s so far\.$/);
    await expect(stage).not.toContainText('so far');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(1);
    await picture(page, `whatif-compile-stage-${width}-${look}`);
    await expect(runLine(page)).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen/, { timeout: 30_000 });
    await expect(runName(page, 'Harbour Evacuation')).toBeVisible();
    expect(compiles, 'one compile, sent by the page itself').toHaveLength(1);
    expect(await setupDrawn(page), 'the Run tab’s setup screen never draws').toBeNull();
    await picture(page, `whatif-turn-1-${width}-${look}`);
  });
}

firstRunTest('the build stage counts from the press that led to it, not from an earlier launch left in the tab', async ({ page }) => {
  test.setTimeout(60_000);
  // An earlier launch in this tab, left before its first turn five minutes ago.
  await page.addInitScript(() => { window.sessionStorage.setItem('paracosm:run-key-pressed-at', String(Date.now() - 5 * 60_000)); });
  await page.goto(`/sim?tab=quickstart&start=1&prompt=${encodeURIComponent(WHAT_IF)}`);
  const clock = page.getByTestId('one-press-status').getByTestId('one-press-clock');
  await expect(clock).toHaveText(/^\d+ s so far\.$/);
  const seconds = Number((await clock.innerText()).match(/^(\d+)/)![1]);
  expect(seconds, 'the clock starts with this page, not five minutes back').toBeLessThan(30);
});

// Done when 6 and 7.
/** Where the home page keeps a sent what-if in this browser (assets/landing-sections.js). */
const KEEP_KEY = 'paracosm:whatif-sent';
/** The home page's what-if box. */
const whatIfBox = (page: Page): Locator => page.getByLabel('Your what-if', { exact: true });

for (const width of WIDTHS) {
  for (const look of LOOKS) {
    firstRunTest(`Done when 6: with no free run left, Run this what-if says on Watch that the what-if did not run, and the home page keeps it, at ${width} px in the ${look} look`, async ({ page }) => {
      test.setTimeout(90_000);
      expect(WHAT_IF.length).toBeGreaterThanOrEqual(MIN_WHAT_IF);
      await noFreeRunLeft(page);
      const examples = await examplesByScenario(page);
      await openHome(page, width, look);
      const compiles: string[] = [];
      page.on('request', request => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/quickstart/compile-from-seed') compiles.push(request.url());
      });
      const field = whatIfBox(page);
      await field.scrollIntoViewIfNeeded();
      await field.fill(WHAT_IF);
      await page.getByRole('button', { name: 'Run this what-if', exact: true }).click();

      // Watch plays the Mars Genesis saved run from turn 1, and its line says the what-if did not run.
      await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'sim' && url.searchParams.get('replay') === examples.get('mars-genesis'));
      const line = page.getByTestId('saved-run-instead');
      await expect(line).toContainText('saved run of Mars Genesis');
      await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 1 of 6 on screen');
      await picture(page, `saved-run-instead-whatif-${width}-${look}`);
      await savedRunLineShown(page, width, 'Your what-if did not run', 'Mars Genesis');
      if (width < 600) await picture(page, `saved-run-instead-whatif-open-${width}-${look}`);
      await expect(line).toContainText('No free run is left today, so your what-if did not run. This is a saved run of Mars Genesis.');
      await expect(line).toContainText(/Free runs return at \d/);
      expect(compiles, 'the what-if is not compiled').toHaveLength(0);
      expect(await setupDrawn(page), 'the Run tab’s setup screen never draws').toBeNull();

      // Back on the home page, by the back key and by a new visit, the box still holds the what-if.
      await page.goBack();
      await expect(page).toHaveURL(url => url.pathname === '/');
      await expect(whatIfBox(page)).toHaveValue(WHAT_IF);
      await page.goto('/');
      await expect(whatIfBox(page)).toHaveValue(WHAT_IF);
      await whatIfBox(page).scrollIntoViewIfNeeded();
      await picture(page, `home-keeps-whatif-${width}-${look}`);

      // Another browser holds nothing of it.
      const browser = page.context().browser();
      if (!browser) throw new Error('the test runs in a browser');
      const other = await browser.newContext({ baseURL: SERVER });
      try {
        const otherPage = await other.newPage();
        await otherPage.goto('/');
        await expect(whatIfBox(otherPage)).toHaveValue('');
      } finally {
        await other.close();
      }
    });
  }
}

firstRunTest('Done when 7: on the visitor’s own key, Run this what-if compiles the what-if at once with no free run left', async ({ page }) => {
  test.setTimeout(120_000);
  await noFreeRunLeft(page);
  await page.addInitScript(() => { window.sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-first-run-own-key"}'); });
  const OWN_KEY = 'sk-first-run-own-key';
  await openHome(page, 1440, 'light');
  // The compile and the run each carry the visitor's key, so neither runs on the server's own.
  const compiles: Array<Record<string, unknown>> = [];
  const setups: Array<Record<string, unknown>> = [];
  page.on('request', request => {
    if (request.method() !== 'POST') return;
    const path = new URL(request.url()).pathname;
    if (path === '/api/quickstart/compile-from-seed') compiles.push(request.postDataJSON() as Record<string, unknown>);
    if (path === '/setup') setups.push(request.postDataJSON() as Record<string, unknown>);
  });
  const field = whatIfBox(page);
  await field.scrollIntoViewIfNeeded();
  await field.fill(WHAT_IF);
  await page.getByRole('button', { name: 'Run this what-if', exact: true }).click();
  const stage = page.locator('#tabpanel-sim').getByRole('status').filter({ hasText: 'Building the scenario from your what-if' });
  await expect(stage).toBeVisible();
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen/, { timeout: 30_000 });
  await expect(runName(page, 'Harbour Evacuation')).toBeVisible();
  await expect(page.getByTestId('saved-run-instead')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has('replay'), 'no saved run plays in its place').toBe(false);
  expect(compiles, 'one compile, sent by the page itself').toHaveLength(1);
  expect(compiles[0]?.apiKey, 'the compile runs on the visitor’s key').toBe(OWN_KEY);
  expect(compiles[0]?.seedText, 'the compile reads the visitor’s what-if').toBe(WHAT_IF.trim());
  expect(setups.length, 'the run starts').toBeGreaterThan(0);
  for (const setup of setups) expect(setup.apiKey, 'the run runs on the visitor’s key').toBe(OWN_KEY);
});

firstRunTest('Done when 6: a what-if this browser kept is forgotten when the home page comes back from the browser’s back-forward cache after its day, an edit is left alone, and another tab’s newer what-if stays kept', async ({ page }) => {
  test.setTimeout(60_000);
  const day = 24 * 60 * 60 * 1000;
  const edited = `${WHAT_IF} And the tide turns.`;
  const other = `${WHAT_IF} Told from the other shore.`;
  // The page's clock runs as it would, and can be moved on a day.
  await page.clock.install();
  await openHome(page, 1440, 'light');
  const field = whatIfBox(page);
  /** Keeps `text` as this browser's copy, sent now by the page's clock. */
  const keep = (text: string) => page.evaluate(([key, value]) => window.localStorage.setItem(key, JSON.stringify({ text: value, at: Date.now() })), [KEEP_KEY, text] as const);
  /** The text of this browser's copy, or null. */
  const copy = () => page.evaluate(key => (JSON.parse(window.localStorage.getItem(key) ?? 'null') as { text?: string } | null)?.text ?? null, KEEP_KEY);
  /** Shows the page as the back-forward cache gives it back. */
  const restored = () => page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); });

  // An edit the visitor made stays as it is, and the copy past its day is forgotten.
  await keep(WHAT_IF);
  await page.goto('/');
  await expect(field).toHaveValue(WHAT_IF);
  await field.fill(edited);
  await page.clock.fastForward(day + 1000);
  await restored();
  await expect(field).toHaveValue(edited);
  expect(await copy(), 'the copy past its day is forgotten').toBeNull();

  // The kept what-if, untouched, empties after its day, even when another tab kept a newer one since; that one stays kept.
  await keep(WHAT_IF);
  await page.goto('/');
  await expect(field).toHaveValue(WHAT_IF);
  await page.clock.fastForward(day + 1000);
  await keep(other);
  await restored();
  await expect(field).toHaveValue('');
  expect(await copy(), 'another tab’s newer what-if stays kept').toBe(other);
});

// Done when 4.
for (const look of LOOKS) {
  firstRunTest(`Done when 4: the Run tab at 390 px shows Start without scrolling the page, and nothing on it is cut, in the ${look} look`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(sizeAt(390));
    await useLook(page, look);
    await page.goto('/sim?tab=quickstart');
    const root = page.locator(FIRST_SCREEN);
    await expect(root.getByRole('heading', { level: 1, name: 'Mars Genesis' })).toBeVisible();
    const start = root.getByRole('button', { name: /^start\b/i, disabled: false });
    await expect(start).toBeVisible();
    const onScreen = async (part: Locator) => {
      const box = await part.boundingBox();
      if (!box) throw new Error('the part is not laid out');
      return box.y >= 0 && box.y + box.height <= sizeAt(390).height;
    };
    // Nothing scrolled: neither the page nor any panel.
    const scrolled = await root.evaluate((el) => {
      let most = window.scrollY;
      for (let above = el.parentElement; above; above = above.parentElement) most = Math.max(most, above.scrollTop);
      return most;
    });
    expect(scrolled, 'nothing is scrolled').toBe(0);
    expect(await onScreen(start), 'Start stands on screen at 390 px').toBe(true);
    await picture(page, `run-tab-start-390-${look}`);

    // The Run panel scrolls to the end of the first screen: its last part stands whole above the bottom edge.
    await root.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    const end = await root.evaluate((el) => el.getBoundingClientRect().bottom);
    expect(end, 'the first screen ends on screen once its panel is scrolled to the end').toBeLessThanOrEqual(sizeAt(390).height + 1);
    expect(await onScreen(start), 'Start stands whole at the end of the first screen').toBe(true);

    // No free run left, on a server whose saved runs this visitor's list does not hold (the example runs alone hold one):
    // a filled key that plays a saved run stands in Start's place, on screen.
    await noFreeRunLeft(page);
    await page.route('**/sessions', (route: Route) => route.fulfill({ json: { sessions: [] } }));
    const examples = await examplesByScenario(page);
    await page.reload();
    const replay = root.getByTestId('replay-key');
    await expect(replay).toBeVisible();
    await expect(replay).toHaveAttribute('href', new RegExp(`[?&]replay=${examples.get('mars-genesis')}(&|$)`));
    expect(await onScreen(replay), 'the saved run’s key stands on screen at 390 px').toBe(true);
    await picture(page, `run-tab-no-free-run-390-${look}`);
  });
}

// Done when 5.
for (const look of LOOKS) {
  firstRunTest(`Done when 5: at 390 px the Library’s example run is a link that opens it, in the ${look} look`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(sizeAt(390));
    await useLook(page, look);
    await page.goto('/sim?tab=library');
    const library = page.locator('#tabpanel-library');
    const link = library.getByRole('link', { name: 'Mars Genesis', exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', /[?&]runId=example%3A[^&]+/);
    await picture(page, `library-390-${look}`);
    await link.click();
    await expect(runPanel(page)).toBeVisible();
    await expect(page).toHaveURL(url => (url.searchParams.get('runId') ?? '').startsWith('example:'));
    await picture(page, `library-example-open-390-${look}`);

    // The row is reached by keyboard and Enter opens it.
    await page.goto('/sim?tab=library');
    const row = library.locator('tbody tr[data-run-card]').filter({ has: page.getByRole('link', { name: 'Mars Genesis', exact: true }) });
    await expect(row).toHaveAttribute('tabindex', '0');
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(runPanel(page)).toBeVisible();
  });
}

// Done when 8.
/** The server whose one free run a day is every address's together. */
const CEILING_SERVER = 'http://127.0.0.1:3508';
const USED_UP = 'The demo’s free runs for today are used up';

/** Spends the day's one free run from another address, or finds it spent by an earlier test. */
async function spendTheCeiling(page: Page): Promise<void> {
  const leader = (name: string) => ({
    name, archetype: 'Planner', unit: 'Base', instructions: 'Keep the stores full.',
    hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 },
  });
  const other = await page.context().browser()!.newContext({ baseURL: CEILING_SERVER, extraHTTPHeaders: { 'x-real-ip': '192.0.2.200' } });
  try {
    const answer = await other.request.post('/setup', { data: { actors: [leader('Ada'), leader('Bo')], turns: 1, scenarioId: 'mars-genesis' } });
    expect([200, 429]).toContain(answer.status());
    await other.request.post('/clear');
  } finally {
    await other.close();
  }
  const count = await (await page.request.get(`${CEILING_SERVER}/rate-limit`)).json() as { allowed: boolean; remaining: number; scope?: string };
  expect({ allowed: count.allowed, remaining: count.remaining, scope: count.scope }).toEqual({ allowed: false, remaining: 0, scope: 'demo' });
}

for (const [width, look] of [[390, 'light'], [390, 'dark'], [1440, 'light'], [1440, 'dark']] as const) {
  firstRunTest(`Done when 8: past the demo’s ceiling, a refused Start says the free runs are used up, and the visitor’s own key starts a run, at ${width} px in the ${look} look`, async ({ page }) => {
    test.setTimeout(120_000);
    await spendTheCeiling(page);
    await page.setViewportSize(sizeAt(width));
    await useLook(page, look);
    // The page's reads before the press say a run is left, as they do when another visitor takes the last one just then.
    let refused = false;
    await page.route('**/rate-limit', async (route: Route) => {
      if (refused) return route.continue();
      return route.fulfill({ json: { allowed: true, remaining: 1, limit: 1, resetAt: Date.now() + 60 * 60 * 1000 } });
    });
    await page.goto(`${CEILING_SERVER}/sim`);
    await rejectConsent(page);
    const root = page.locator(FIRST_SCREEN);
    const start = root.getByRole('button', { name: /^Start Mars Genesis/ });
    await expect(start).toBeEnabled();
    const answer = page.waitForResponse(res => res.request().method() === 'POST' && new URL(res.url()).pathname === '/setup');
    page.on('request', request => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/setup') refused = true; });
    await start.click();
    const refusal = await answer;
    expect(refusal.status()).toBe(429);
    expect((await refusal.json() as { scope?: string }).scope).toBe('demo');

    const reset = root.getByTestId('at-limit-reset');
    await expect(reset).toHaveText(new RegExp(`^${USED_UP}\\. They return at \\d`));
    await expect(root.getByTestId('at-limit-after')).toContainText('To start a new run now, add your own API key in Settings');
    await expect(root.getByTestId('replay-key')).toBeVisible();
    await expect(root.getByTestId('add-key-link')).toBeVisible();
    await reset.scrollIntoViewIfNeeded();
    await picture(page, `demo-ceiling-run-tab-${width}-${look}`);

    // The visitor's own key is outside both limits.
    await page.evaluate(() => { window.sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-first-run-own-key"}'); });
    await page.reload();
    await expect(start).toBeEnabled();
    await start.click();
    await expect(runLine(page)).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen/, { timeout: 30_000 });
    await page.request.post(`${CEILING_SERVER}/clear`);
  });

  firstRunTest(`Done when 8: past the demo’s ceiling, a run key plays the saved run and says why, at ${width} px in the ${look} look`, async ({ page }) => {
    test.setTimeout(90_000);
    await spendTheCeiling(page);
    await page.setViewportSize(sizeAt(width));
    await useLook(page, look);
    await page.goto(`${CEILING_SERVER}/`);
    await rejectConsent(page);
    await runKey(page, 'lunar-outpost').click();
    const line = page.getByTestId('saved-run-instead');
    await expect(line).toContainText(`${USED_UP}, so this is a saved run of Lunar Outpost.`);
    await expect(line).toContainText(/Free runs return at \d.* You can start a run on your own API key\./);
    await savedRunLineShown(page, width, 'Demo’s free runs used up', 'Lunar Outpost');
    await picture(page, `demo-ceiling-saved-run-${width}-${look}`);

    // With no saved run to play, Watch says it itself, beside the API key field.
    await page.route('**/sessions/examples', (route: Route) => route.abort());
    await page.goto(`${CEILING_SERVER}/sim/scenario/lunar-outpost?start=1`);
    const failed = page.getByTestId('one-press-status');
    await expect(failed).toHaveAttribute('data-stage', 'failed');
    await expect(failed).toContainText(new RegExp(`${USED_UP}\\. They return at \\d.* You can start a run on your own API key\\.`));
    await expect(failed.getByRole('link', { name: 'Add your API key in Settings', exact: true })).toBeVisible();
    await picture(page, `demo-ceiling-watch-${width}-${look}`);
  });
}
