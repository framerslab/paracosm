/**
 * Watching an example run keeps the first visit (issue #510, its change to
 * the spec of 12 Dec 2026).
 *
 * The page talks to the real server over HTTP and SSE, in hosted_demo mode
 * with one run a day for each internet address
 * (tests-e2e/support/first-run-server.ts with FIRST_RUN_FINISHES=1, on port
 * 3506): it keeps two example runs every visitor may open (GET
 * /sessions/examples), one of Lunar Outpost and one of Mars Genesis, and a
 * run a visitor starts ends after its turn 1. Each test, and each retry of
 * it, sends internet addresses of its own in x-real-ip, so no two share a
 * day's count. No free run left is the server's count answered as none left
 * (GET /rate-limit), as the first run spec answers it.
 *
 * A run on screen that has ended reaches the dashboard's run history
 * (localStorage `paracosm-local-history-v2`) through one effect in App.tsx,
 * which first notes the run it handled in session storage
 * (`paracosm:lastCachedRunFingerprint`); the specs wait for that note, so
 * they read the Library only once the run on screen has ended.
 *
 * A run key that starts the visitor's own run opens a page that sends the
 * run (POST /setup) and, once the server has opened it, loads the run's own
 * address, /sim?tab=sim (QuickstartView.tsx, `handOffLaunch`). Both pages
 * show that address, and this server's run ends at once, so it can end on
 * either. The specs read the run only once that second page has loaded: a
 * read still under way when the page loads is lost with it.
 *
 * On the hosted demo the example watched in place of a run is the landing
 * page's saved run, which no visitor's own list (GET /sessions) holds; this
 * server keeps its examples as pinned sessions, which every visitor's list
 * holds. Done when 1 and 3 answer the visitor's list without the examples, as
 * the hosted demo does; Done when 2 reads the pinned examples as they are.
 *
 * Done when:
 * 1. Fresh browser, home page, no free run left: Run this scenario on Lunar
 *    Outpost plays its saved run; once it has ended, the Library at 390 and
 *    1440 px in both looks lists the example runs (Mars Genesis among them),
 *    has no "Kept in this browser only" group, and the browser's run history
 *    holds no copy of the example.
 * 2. A browser that holds a copy of an example run from before the fix shows
 *    the first visit's example runs and no kept row, and the copy leaves its
 *    storage.
 * 3. A run the visitor started is still listed as kept in this browser after
 *    it finishes, and stays the one kept row after the visitor also watched
 *    an example run.
 *
 * Each case saves pictures into test-pictures/example-replay-copy/, which CI
 * uploads.
 */
import { test, expect, type Locator, type Page, type Route, type TestInfo } from '@playwright/test';
import { openTab } from '../support/frame.js';
import { keptRows } from '../support/library.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The fixture server lives on a local port of its own.');
test.skip(!process.env.REPLAY_COPY_FIXTURE, 'The fixture server starts only with REPLAY_COPY_FIXTURE set (playwright.config.ts).');

const SERVER = 'http://127.0.0.1:3506';
const PICTURES = 'test-pictures/example-replay-copy';
const HISTORY_KEY = 'paracosm-local-history-v2';
const HANDLED_KEY = 'paracosm:lastCachedRunFingerprint';

test.use({ baseURL: SERVER, deviceScaleFactor: 1 });

type Look = 'light' | 'dark';
const LOOKS: readonly Look[] = ['light', 'dark'];
const WIDTHS = [390, 1440] as const;
const sizeAt = (width: number) => ({ width, height: width < 900 ? 844 : 900 });

/** How long a run, or a saved run's replay, may take to end on Watch. */
const RUN_ENDS_MS = 90_000;

/** What the specs read of one run the browser keeps. */
interface KeptCopy { replayId?: string; runKey?: string }

let defined = 0;
/**
 * A test of this spec. Its context sends an internet address of its own,
 * and `fresh()` moves it to another, unused one: each address has one free
 * run a day. The runs a test started are stopped after it.
 */
function copyTest(
  title: string,
  body: (fixtures: { page: Page; fresh: () => Promise<void> }, info: TestInfo) => Promise<void>,
): void {
  const index = defined++;
  test(title, async ({ page, context }, info) => {
    let step = 0;
    const fresh = async () => {
      const n = index * 9 + info.retry * 3 + step;
      step = Math.min(step + 1, 2);
      await context.setExtraHTTPHeaders({ 'x-real-ip': `${n < 254 ? '192.0.2' : '198.51.100'}.${1 + n % 254}` });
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

/** Presses Reject all when the consent bar shows, so it covers no key. */
async function rejectConsent(page: Page): Promise<void> {
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  await reject.waitFor({ state: 'visible', timeout: 2_000 }).then(() => reject.click(), () => undefined);
}

/** Opens the landing page at one size in one look. */
async function openHome(page: Page, width: number, look: Look): Promise<void> {
  await page.setViewportSize(sizeAt(width));
  await useLook(page, look);
  await page.goto('/');
  await rejectConsent(page);
}

/** The landing page's Run this scenario key of one scenario. */
const runKey = (page: Page, id: string): Locator => page.locator(`li.lp-scn[data-scenario="${id}"] a.lp-scn-run`);

/** Answers the day's count as none left, with its reset 6 hours on. */
async function noFreeRunLeft(page: Page): Promise<void> {
  const resetAt = Date.now() + 6 * 60 * 60 * 1000;
  await page.route('**/rate-limit', (route: Route) => route.fulfill({ json: { allowed: false, remaining: 0, limit: 1, resetAt } }));
}

/** The server's example runs: their ids by scenario. */
async function examplesByScenario(page: Page): Promise<Map<string, string>> {
  const answer = await (await page.request.get(`${SERVER}/sessions/examples`)).json() as { examples: Array<{ id: string; scenarioId?: string }> };
  return new Map(answer.examples.map(example => [example.scenarioId ?? '', example.id]));
}

/**
 * Answers the visitor's own list (GET /sessions) without the example runs, as
 * the hosted demo answers it for the example a visitor watches in place of a
 * run: the landing page's saved run (GET /sessions/examples lists it), which
 * no visitor's list holds. This server keeps its examples as pinned sessions,
 * which every visitor's list holds; Done when 2 reads them as they are.
 */
async function examplesInNoOwnList(page: Page, exampleIds: Iterable<string>): Promise<void> {
  const ids = new Set(exampleIds);
  await page.route(url => url.pathname === '/sessions', async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const body = await response.json() as { sessions?: Array<{ id: string }> };
    const sessions = Array.isArray(body.sessions) ? body.sessions.filter(meta => !ids.has(meta.id)) : body.sessions;
    await route.fulfill({ response, json: { ...body, sessions } });
  });
}

/** The run the history effect handled last, or null before any run on screen ended. */
const handledRun = (page: Page): Promise<string | null> =>
  page.evaluate((key) => window.sessionStorage.getItem(key), HANDLED_KEY);

/**
 * Presses a run key that starts the visitor's own run, and waits until the
 * server has opened the run and the page has loaded the run's own address,
 * so no read of the run spans that load. The first page's own load comes
 * before the run is sent, so only the load after the server's answer counts.
 */
async function startOwnRun(page: Page, key: Locator): Promise<void> {
  let opened = false;
  const setup = page.waitForResponse(
    response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/setup',
    { timeout: RUN_ENDS_MS },
  ).then((response) => { opened = true; return response; });
  const handedOff = page.waitForEvent('domcontentloaded', { predicate: () => opened, timeout: RUN_ENDS_MS });
  await key.click();
  const [answer] = await Promise.all([setup, handedOff]);
  expect(answer.ok(), 'the server opens the visitor’s run').toBe(true);
}

/** Waits until a run on screen other than `before` has ended and reached the history effect. */
async function runEnded(page: Page, before: string | null = null): Promise<void> {
  await expect.poll(() => handledRun(page), { timeout: RUN_ENDS_MS, message: 'the run on screen ends' })
    .not.toBe(before);
}

/** The runs the browser's run history keeps: none when it holds none, and a failed test when what it holds is no list. */
const keptCopies = (page: Page): Promise<KeptCopy[]> => page.evaluate((key) => {
  const raw = window.localStorage.getItem(key);
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`the run history holds no list: ${raw.slice(0, 80)}`);
  return parsed.map((entry: { replayId?: string; runKey?: string }) => ({ replayId: entry.replayId, runKey: entry.runKey }));
}, HISTORY_KEY);

/** The ids of the kept copies that are copies of one of `exampleIds`. */
async function exampleCopies(page: Page, exampleIds: Iterable<string>): Promise<string[]> {
  const ids = new Set(exampleIds);
  return (await keptCopies(page)).flatMap(copy => copy.replayId && ids.has(copy.replayId) ? [copy.replayId] : []);
}

/** The first visit's table of the server's example runs. */
const exampleTable = (page: Page): Locator =>
  page.locator('#tabpanel-library').getByRole('region', { name: 'Example runs', exact: true });

/** The Library's group of runs kept in this browser only. */
const keptGroup = (page: Page): Locator =>
  page.locator('#tabpanel-library').getByRole('region', { name: 'Kept in this browser only', exact: true });

/** The Library once it has drawn its list: the example runs, the kept group or the visitor's runs. */
async function libraryDrawn(page: Page): Promise<void> {
  const panel = page.locator('#tabpanel-library');
  await expect(panel.getByRole('heading', { name: 'Library', level: 2 })).toBeVisible();
  await expect(panel.locator('tbody tr[data-run-card]').first()).toBeVisible({ timeout: 15_000 });
}

const picture = (page: Page, name: string) =>
  page.screenshot({ path: `${PICTURES}/${name}.png`, animations: 'disabled' });

/** The first visit's example runs: both of the server's, Mars Genesis among them, and no kept row. */
async function firstVisitShown(page: Page): Promise<void> {
  const table = exampleTable(page);
  await expect(table).toBeVisible();
  await expect(table.locator('caption')).toHaveText('Example runs, 2');
  await expect(table.getByRole('row', { name: /Mars Genesis/ })).toHaveCount(1);
  await expect(table.getByRole('row', { name: /Lunar Outpost/ })).toHaveCount(1);
  await expect(keptGroup(page)).toHaveCount(0);
  await expect(page.locator('#tabpanel-library').getByText(/^Kept in this browser only/)).toHaveCount(0);
}

// Done when 1.
for (const width of WIDTHS) {
  for (const look of LOOKS) {
    copyTest(`Done when 1: with no free run left, the saved run played in place of a run leaves the Library a first visit, at ${width} px in the ${look} look`, async ({ page }) => {
      test.setTimeout(180_000);
      await noFreeRunLeft(page);
      const examples = await examplesByScenario(page);
      expect(examples.size, 'the server keeps two example runs').toBe(2);
      await examplesInNoOwnList(page, examples.values());
      await openHome(page, width, look);
      await runKey(page, 'lunar-outpost').click();
      await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'sim' && url.searchParams.get('replay') === examples.get('lunar-outpost'));
      // On a phone the sentence is folded into the one-row line while the run plays, so its words are read, not its place.
      await expect(page.getByTestId('saved-run-instead')).toContainText('No free run is left today');
      await runEnded(page);

      await openTab(page, 'library');
      await libraryDrawn(page);
      await picture(page, `library-after-saved-run-${width}-${look}`);
      await firstVisitShown(page);
      expect(await exampleCopies(page, examples.values()), 'the browser keeps no copy of the example run').toEqual([]);

      // Read again from storage: still a first visit.
      await page.reload();
      await libraryDrawn(page);
      await firstVisitShown(page);
      expect(await exampleCopies(page, examples.values())).toEqual([]);
    });
  }
}

// Done when 2.
copyTest('Done when 2: a copy of an example run kept from before is no kept row, and leaves the browser’s storage', async ({ page }) => {
  test.setTimeout(120_000);
  const examples = await examplesByScenario(page);
  const mars = examples.get('mars-genesis');
  expect(mars, 'the server keeps an example run of Mars Genesis').toBeTruthy();
  await page.setViewportSize(sizeAt(1440));
  await useLook(page, 'light');
  // The copy a finished replay of the example left in this browser before the fix.
  await page.goto('/');
  await page.evaluate(({ key, replayId }) => {
    const createdAt = Date.now() - 60_000;
    window.localStorage.setItem(key, JSON.stringify([{
      id: createdAt,
      createdAt: new Date(createdAt).toISOString(),
      events: [],
      results: [],
      verdict: null,
      runKey: 'example-mars-genesis',
      replayId,
      scenarioShortName: 'mars',
      summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 6, eventCount: 0 },
    }]));
  }, { key: HISTORY_KEY, replayId: mars! });
  expect(await exampleCopies(page, examples.values())).toEqual([mars]);

  await page.goto('/sim?tab=library');
  await libraryDrawn(page);
  await picture(page, 'library-with-old-copy-1440-light');
  await firstVisitShown(page);
  await expect.poll(() => exampleCopies(page, examples.values()), { message: 'the old copy leaves the browser’s storage' }).toEqual([]);

  await page.reload();
  await libraryDrawn(page);
  await firstVisitShown(page);
});

// Done when 3.
for (const [width, look] of [[1440, 'light'], [390, 'dark']] as const) {
  copyTest(`Done when 3: a run the visitor started stays kept in this browser, also after watching an example run, at ${width} px in the ${look} look`, async ({ page }) => {
    test.setTimeout(240_000);
    const examples = await examplesByScenario(page);
    await examplesInNoOwnList(page, examples.values());

    // The visitor's own run, on the day's free run.
    await openHome(page, width, look);
    await startOwnRun(page, runKey(page, 'lunar-outpost'));
    await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'sim' && !url.searchParams.has('replay'));
    await runEnded(page);
    const ownRun = await handledRun(page);

    await openTab(page, 'library');
    await libraryDrawn(page);
    await expect(keptRows(page)).toHaveCount(1);
    await expect(page.getByText('Kept in this browser only, 1', { exact: true }).first()).toBeVisible();
    const own = await keptCopies(page);
    expect(own, 'the browser keeps the visitor’s run').toHaveLength(1);
    expect(own[0].replayId, 'the kept run is no replay').toBeUndefined();

    // No free run left: the same key plays Lunar Outpost's saved run in place of a run.
    await noFreeRunLeft(page);
    await page.goto('/');
    await rejectConsent(page);
    await runKey(page, 'lunar-outpost').click();
    await expect(page).toHaveURL(url => url.searchParams.get('replay') === examples.get('lunar-outpost'));
    await runEnded(page, ownRun);

    await openTab(page, 'library');
    await libraryDrawn(page);
    await picture(page, `library-own-run-and-example-${width}-${look}`);
    await expect(keptRows(page)).toHaveCount(1);
    await expect(page.getByText('Kept in this browser only, 1', { exact: true }).first()).toBeVisible();
    expect(await exampleCopies(page, examples.values()), 'the browser keeps no copy of the example run').toEqual([]);
    const after = await keptCopies(page);
    expect(after, 'the visitor’s run is still the one the browser keeps').toEqual(own);
  });
}
