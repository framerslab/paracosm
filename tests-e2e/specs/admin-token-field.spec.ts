/**
 * The admin token is entered in Settings.
 *
 * On a server with admin writes on (ADMIN_WRITE=true and an ADMIN_TOKEN) the
 * dashboard sends the token this browser keeps under the localStorage key
 * paracosm:adminToken on four kinds of call: Save to Disk, Delete server data
 * in Settings and the run actions menu, and Rename and Delete in a scenario's
 * details. The last rows of Stored data in Settings take the token and delete
 * the server's data, shown only where admin writes are on, and a refused call
 * says where the token goes.
 *
 * The pages talk to a real server of their own with admin writes on
 * (tests-e2e/support/admin-write-server.ts). Its scenarios folder is a
 * temporary one holding one compiled scenario, the scenario saved is a real
 * one (scenarios/submarine.json), no model is called and nothing starts a
 * run. The last test reads the default server, which runs with admin writes
 * off.
 */
import { test, expect, type Browser, type Locator, type Page, type Request } from '@playwright/test';
import { openTab } from '../support/frame.js';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keptRows } from '../support/library.js';
import {
  clearRunButton, clearRunOnScreen, deleteServerButton, deleteServerData, openTokenButton, openTokenField, runStatus, storedGroup, storedLine, storedRow, tokenField,
} from '../support/settings.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The admin-write server runs locally, on a port of its own.');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_BASE = 'http://127.0.0.1:3461';
/** The token tests-e2e/support/admin-write-server.ts starts with; it guards temporary folders only. */
const TOKEN = 'e2e-admin-token';
const TOKEN_KEY = 'paracosm:adminToken';
/**
 * The scenario saved to disk: Deep Ocean Station's file under an id and a
 * title of its own, so Studio opens it as itself rather than as a copy of
 * the built-in.
 */
const SCENARIO_ID = 'e2e-disk-station';
const SCENARIO_NAME = 'E2E Disk Station';
const shipped = JSON.parse(readFileSync(path.resolve(__dirname, '../../scenarios/submarine.json'), 'utf-8')) as { labels: Record<string, unknown> };
const submarine = JSON.stringify({ ...shipped, id: SCENARIO_ID, labels: { ...shipped.labels, name: SCENARIO_NAME } }, null, 2);

/** A scenario file, as far as these tests read one. */
type ScenarioFile = { id: string; labels: Record<string, unknown> & { name: string } } & Record<string, unknown>;

/** The same file under an id and a title of a test's own: a draft, which holds less than a run needs. */
const draftStation = (id: string, name: string): ScenarioFile => ({ ...shipped, id, labels: { ...shipped.labels, name } });

/** And with everything a run needs, so a disk save of it enters the catalog every visitor picks from. */
function runnableStation(id: string, name: string): ScenarioFile {
  const draft = draftStation(id, name);
  return {
    ...draft,
    effects: [{ id: 'station-effects', type: 'category_outcome', label: 'Station effects', categoryDefaults: draft.effects }],
    ui: { ...(draft.ui as Record<string, unknown>), eventRenderers: {} },
    hooks: {},
  };
}

const WHERE = 'Enter it in Settings, under Admin Token, and press Save.';
const REFUSED = `Disk write refused: the admin token is missing or wrong. ${WHERE}`;
const SAVED = new RegExp(`Saved "${SCENARIO_ID}" (draft JSON )?to disk at scenarios/${SCENARIO_ID}\\.json`);
/** A token the server refuses: a server wipe sent with it removes nothing. */
const WRONG = 'not-the-token';
/** The refusal in a scenario's details, for Rename and for Delete. */
const REFUSED_IN_DRAWER = `Admin token refused and cleared. ${WHERE}`;
/** A token a request header cannot carry: the euro sign is U+20AC. */
const UNSENDABLE_TOKEN = 'tok\u20ACen';
const UNSENDABLE = 'This token holds a character a request header cannot carry, so it is not kept. '
  + 'A token may hold only printable ASCII and Latin-1 characters: U+0020 to U+007E and U+00A0 to U+00FF.';
/** What a scenario's details say when the server refused an older token and a newer one is saved. */
const refusedWithNewerToken = (call: string, button: string) =>
  `The server refused the admin token this ${call} was sent with. A newer token is saved in this browser; press ${button} to try again with it.`;
/** What the token's row says with none, with one saved, and with one the browser could not store. */
const NO_TOKEN = 'None saved. For the person who runs this server.';
const TOKEN_SAVED = 'Saved in this browser. It is not shown back.';
const TOKEN_HELD = 'Kept until this page reloads: the browser could not store it.';
/** And once the server refused the one saved. */
const TOKEN_REFUSED = 'The server refused this token, so it was removed. Enter it again.';
/** Delete server data refused for an older token while a newer one is saved. */
const WIPE_REFUSED_WITH_NEWER_TOKEN = 'Server data not deleted: the server refused the admin token this request was sent with. '
  + 'A newer token is saved in this browser; choose Delete server data again to try with it.';
/** Delete server data, when the server's answer did not arrive or could not be read. */
const WIPE_NOT_KNOWN = /Whether the server's data was deleted is not known/;
/**
 * Delete server data, when the server answers with an error of its own: it
 * deletes store by store and restores nothing, so some data may be gone.
 */
const wipeStoppedOnError = (error: string) =>
  `The server reported an error while deleting (${error}). It may have deleted some of its data before the error.`;
/** The compiled scenario tests-e2e/support/admin-write-server.ts plants. */
const COMPILED_ID = 'e2e-compiled-scenario';
const COMPILED_NAME = 'E2E Compiled Scenario';

const scenariosLine = (page: Page) => page.getByTestId('settings-scenarios-line');
const creatorHead = (page: Page) => page.getByRole('region', { name: 'Scenario in the creator', exact: true });
const tokenRow = (page: Page) => storedRow(page, 'admin-token');
const saveToken = (page: Page) => tokenRow(page).getByRole('button', { name: 'Save admin token', exact: true });
const removeToken = (page: Page) => tokenRow(page).getByRole('button', { name: 'Remove admin token', exact: true });
const tokenStatus = (page: Page) => storedLine(page, 'admin-token');
const storedToken = (page: Page) => page.evaluate(key => window.localStorage.getItem(key), TOKEN_KEY);

/** Opens Settings on `base` and waits for its rows, the admin token's among them where the server takes one. */
async function openSettings(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/sim?tab=settings`);
  await expect(clearRunButton(page)).toBeVisible();
}

/** Opens a scenario in Studio's creator from its file, on `base`: the one these tests save to disk, or `file`. */
async function openInStudio(page: Page, base: string, file: ScenarioFile = JSON.parse(submarine)): Promise<void> {
  await page.goto(`${base}/sim?tab=studio`);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose a file', exact: true }).click(),
  ]);
  await chooser.setFiles({ name: `${file.id}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file, null, 2)) });
  await expect(creatorHead(page).getByRole('heading', { name: file.labels.name, level: 2, exact: true })).toBeVisible();
}

/** Back to Studio in the same page, and the scenario open again from Your scenarios. */
async function reopenInStudio(page: Page): Promise<void> {
  await openTab(page, 'studio');
  await page.getByRole('region', { name: /^Your scenarios/ }).getByRole('option', { name: new RegExp(`^${SCENARIO_NAME}`) }).click();
  await expect(creatorHead(page).getByRole('heading', { name: SCENARIO_NAME, level: 2, exact: true })).toBeVisible();
}

/** Save to this server's disk, in the creator's More. */
async function saveToDisk(page: Page): Promise<void> {
  await page.getByRole('group', { name: 'Save and run', exact: true }).getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Save to this server's disk/ }).click();
}

/** Every request the page sends, kept for the checks on where the token went. */
function recordRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on('request', request => { requests.push(request); });
  return requests;
}

const isDiskWrite = (request: Request) => request.method() === 'POST' && new URL(request.url()).pathname === '/scenario/store';
const isServerWipe = (request: Request) => new URL(request.url()).pathname === '/admin/data/wipe';
const isRename = (request: Request) => request.method() === 'POST' && new URL(request.url()).pathname === `/scenarios/${COMPILED_ID}/rename`;
const isScenarioDelete = (request: Request) => request.method() === 'DELETE' && new URL(request.url()).pathname === `/admin/scenarios/${COMPILED_ID}`;

/** Types `token` in its row and saves it. */
async function enterToken(page: Page, token: string): Promise<void> {
  await (await openTokenField(page)).fill(token);
  await saveToken(page).click();
}

/** Saves `token` through its row in Settings. */
async function saveTokenInSettings(page: Page, token: string): Promise<void> {
  await openSettings(page, ADMIN_BASE);
  await enterToken(page, token);
  await expect(tokenStatus(page)).toHaveText(TOKEN_SAVED);
}

/** The name every visitor sees for the compiled scenario, or undefined when it is not listed. */
async function compiledName(page: Page): Promise<string | undefined> {
  const body = await (await page.request.get(`${ADMIN_BASE}/scenarios`)).json() as { scenarios: Array<{ id: string; name: string }> };
  return body.scenarios.find(scenario => scenario.id === COMPILED_ID)?.name;
}

/**
 * Opens the compiled scenario's details from the Run tab: chosen in the
 * scenario dropdown, its prompt's Read the whole scenario opens the reader,
 * whose Details key opens them.
 */
async function openCompiledDetails(page: Page): Promise<Locator> {
  await expect.poll(() => compiledName(page), 'the compiled scenario is in the catalog').toBe(COMPILED_NAME);
  await page.goto(`${ADMIN_BASE}/sim?tab=quickstart`);
  const picker = page.getByTestId('scenario-picker');
  await expect(picker).toHaveAttribute('data-choices', 'many');
  if (!(await page.getByRole('heading', { level: 1, name: COMPILED_NAME, exact: true }).isVisible())) {
    await picker.getByRole('button', { name: /^Scenario: / }).click();
    const reloaded = page.waitForEvent('load');
    await picker.getByRole('listbox', { name: 'Scenarios' }).getByRole('option', { name: COMPILED_NAME, exact: true }).click();
    await reloaded;
  }
  await expect(page.getByRole('heading', { level: 1, name: COMPILED_NAME, exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Read the whole scenario$/ }).click();
  const reader = picker.getByTestId('scenario-reader');
  await expect(reader).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await reader.getByRole('button', { name: 'Details', exact: true }).click();
  const details = page.getByRole('dialog', { name: `Scenario detail: ${COMPILED_NAME}` });
  await expect(details).toBeVisible();
  return details;
}

/** Runs `body` on a page of a new touch-screen context of `viewport`, closed after. */
async function withTouchPage(browser: Browser, viewport: { width: number; height: number }, body: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ viewport, hasTouch: true });
  try {
    await body(await context.newPage());
  } finally {
    await context.close();
  }
}

/**
 * The rows of Stored data with a token saved: each button 44 px tall on one
 * line, in 14 px or more, inside the group, and each row's last button at the
 * group's right edge.
 */
async function expectStoredDataControls(page: Page): Promise<void> {
  const width = page.viewportSize()!.width;
  const group = (await storedGroup(page).boundingBox())!;
  expect(group.x).toBeGreaterThanOrEqual(0);
  expect(group.x + group.width).toBeLessThanOrEqual(width + 1);
  const items = [clearRunButton(page), openTokenButton(page), removeToken(page), deleteServerButton(page)];
  for (const [at, item] of items.entries()) {
    const found = (await item.boundingBox())!;
    const what = `${width}px, button ${at}`;
    expect(found.height, `${what}: a target on one line`).toBeGreaterThanOrEqual(44);
    expect(found.height, `${what}: a target on one line`).toBeLessThanOrEqual(46);
    expect(await item.evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize)), `${what}: text size`).toBeGreaterThanOrEqual(14);
    if (item !== items[1]) expect(Math.abs(found.x + found.width - (group.x + group.width)), `${what}: at the right edge`).toBeLessThanOrEqual(1);
  }
}

/**
 * The scenario files the admin-write server wrote at or after `since`. Its
 * scenarios folder is a temporary one of its own
 * (tests-e2e/support/admin-write-server.ts), and a draft saved to disk is
 * listed by no route, so the file is where the write is read back.
 */
function scenarioFilesWrittenSince(since: number): string[] {
  return readdirSync(tmpdir())
    .filter(name => name.startsWith('paracosm-e2e-admin-write-'))
    .map(name => path.join(tmpdir(), name, 'scenarios', `${SCENARIO_ID}.json`))
    .filter(file => existsSync(file) && statSync(file).mtimeMs >= since);
}

test.describe('Admin token field @admin', () => {
  test('Save to Disk says where to enter the token, works once it is entered, and is refused again once it is cleared', async ({ page }) => {
    // Two seconds of slack for a file system that keeps coarse write times.
    const startedAt = Date.now() - 2000;
    const requests = recordRequests(page);
    await openInStudio(page, ADMIN_BASE);

    // No token entered: the server answers 401 and the page says where the token goes.
    await saveToDisk(page);
    await expect(page.getByText(REFUSED)).toBeVisible();
    expect(requests.filter(isDiskWrite).map(request => request.headers()['x-admin-token'])).toEqual([undefined]);
    // The refusal is what a person acts on, so it reads at 13 px or more like the field it names.
    const refusalPx = await page.getByText(REFUSED).evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize));
    expect(refusalPx, 'the refusal text size').toBeGreaterThanOrEqual(13);

    // The field is a password field with a name, and it does not autofill.
    await openTab(page, 'settings');
    await expect(tokenStatus(page)).toHaveText(NO_TOKEN);
    await expect(tokenField(page)).toHaveCount(0);
    const field = await openTokenField(page);
    await expect(field).toHaveAttribute('type', 'password');
    await expect(field).toHaveAttribute('autocomplete', 'off');
    await expect(field).toHaveAccessibleName('Admin token for this server');

    // Entered and saved: kept under the one key, never shown back.
    await field.fill(TOKEN);
    await saveToken(page).click();
    await expect(tokenStatus(page)).toHaveText(TOKEN_SAVED);
    await expect(tokenField(page)).toHaveCount(0);
    await expect(openTokenButton(page)).toBeFocused();
    expect(await page.evaluate(key => window.localStorage.getItem(key), TOKEN_KEY)).toBe(TOKEN);

    await reopenInStudio(page);
    // The page's lists of scenarios are told to read the catalog again.
    await page.evaluate(() => {
      window.addEventListener('paracosm:scenario-updated', () => {
        const held = window as Window & { catalogReads?: number };
        held.catalogReads = (held.catalogReads ?? 0) + 1;
      });
    });
    await saveToDisk(page);
    await expect(page.getByText(SAVED)).toBeVisible();
    await expect(page.getByText(REFUSED)).toHaveCount(0);
    expect(await page.evaluate(() => (window as Window & { catalogReads?: number }).catalogReads)).toBe(1);
    // The server wrote the scenario into its own scenarios folder, whole. Read
    // again on a miss: another test may be saving the same file at this moment.
    await expect(() => {
      const written = scenarioFilesWrittenSince(startedAt);
      expect(written.length, 'scenario files the server wrote during this test').toBeGreaterThanOrEqual(1);
      expect(JSON.parse(readFileSync(written[0], 'utf-8'))).toEqual(JSON.parse(submarine));
    }).toPass({ timeout: 5000 });

    // The token went out as the header of the disk write and nowhere else.
    const carrying = requests.filter(request => request.headers()['x-admin-token'] !== undefined);
    expect(carrying.length).toBe(1);
    expect(isDiskWrite(carrying[0])).toBe(true);
    expect(carrying[0].headers()['x-admin-token']).toBe(TOKEN);
    expect(requests.filter(request => request.url().includes(TOKEN))).toEqual([]);

    // Removed, after its row asked: gone from the browser, and the next disk write is refused with the same words.
    await openTab(page, 'settings');
    await removeToken(page).click();
    await expect(tokenRow(page).getByRole('button', { name: 'Keep it', exact: true })).toBeFocused();
    await tokenRow(page).getByRole('button', { name: 'Remove token', exact: true }).click();
    await expect(tokenStatus(page)).toHaveText(NO_TOKEN);
    await expect(openTokenButton(page)).toBeFocused();
    expect(await page.evaluate(key => window.localStorage.getItem(key), TOKEN_KEY)).toBeNull();
    await reopenInStudio(page);
    await saveToDisk(page);
    await expect(page.getByText(REFUSED)).toBeVisible();
    expect(requests.filter(isDiskWrite).map(request => request.headers()['x-admin-token'])).toEqual([undefined, TOKEN, undefined]);
  });

  /** The creator's Run, the pick of a scenario, and every save or preparation the page asked for. */
  const runKey = (page: Page) => page.getByRole('group', { name: 'Save and run', exact: true }).getByRole('button', { name: 'Run', exact: true });
  const pathOf = (request: Request) => new URL(request.url()).pathname;
  const isPick = (request: Request) => request.method() === 'POST' && pathOf(request) === '/scenario/switch';
  const isCompile = (request: Request) => request.method() === 'POST' && pathOf(request) === '/compile';
  /** The line a disk save leaves for a file that enters the catalog. */
  const published = (page: Page, id: string) => page.getByText(`Saved "${id}" to disk at scenarios/${id}.json and loaded it into the live scenario catalog.`);
  /** Run's link opened the Run tab on the scenario named. */
  const expectOnRun = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible({ timeout: 30_000 });

  for (const webCrypto of [true, false]) {
    test(`a scenario saved to disk ready to run is run as it stands, after a reload too${webCrypto ? '' : ', on a page with no Web Crypto'}: no save and no preparation under an id the catalog holds`, async ({ page }) => {
      const id = `e2e-published-station${webCrypto ? '' : '-http'}`;
      const name = `E2E Published Station${webCrypto ? '' : ' HTTP'}`;
      // A server opened over plain http by its address is no secure context: its pages have no crypto.subtle.
      if (!webCrypto) await page.addInitScript(() => Object.defineProperty(Crypto.prototype, 'subtle', { get: () => undefined, configurable: true }));
      await saveTokenInSettings(page, TOKEN);
      await openInStudio(page, ADMIN_BASE, runnableStation(id, name));
      expect(await page.evaluate(() => typeof crypto.subtle)).toBe(webCrypto ? 'object' : 'undefined');
      const requests = recordRequests(page);
      await saveToDisk(page);
      await expect(published(page, id)).toBeVisible();
      // The server names it a disk scenario: the one every visitor's pick of the id opens.
      const held = await (await page.request.get(`${ADMIN_BASE}/scenario/source?id=${id}&shipped=1`)).json() as { kind: string; digest: string };
      expect(held.kind).toBe('disk');
      await page.reload();
      await expect(creatorHead(page).getByRole('heading', { name, level: 2, exact: true })).toBeVisible();
      await runKey(page).click();
      await expectOnRun(page, name);
      expect(requests.filter(isDiskWrite), 'the disk save is the one write').toHaveLength(1);
      // The pick names the version Run checked.
      expect(requests.filter(isPick).map(request => request.postDataJSON())).toEqual([{ id, digest: held.digest }]);
      expect(requests.filter(isCompile)).toEqual([]);
    });
  }

  test('Run on a published scenario with a brief in Ground it says it runs without the brief, and opens it as published or puts the Id field in hand', async ({ page }) => {
    const id = 'e2e-briefed-station';
    const name = 'E2E Briefed Station';
    await saveTokenInSettings(page, TOKEN);
    await openInStudio(page, ADMIN_BASE, runnableStation(id, name));
    await page.getByRole('group', { name: 'Save and run', exact: true }).getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Ground it/ }).click();
    await page.getByRole('region', { name: 'Ground it', exact: true }).getByRole('textbox', { name: 'Brief', exact: true }).fill('A storm closes the surface port for a month.');
    const requests = recordRequests(page);
    await saveToDisk(page);
    await expect(published(page, id)).toBeVisible();

    const said = page.getByText(`This server publishes this version as ${id}, so it runs without Ground it. Change the id to prepare it with Ground it.`, { exact: false });
    await runKey(page).click();
    await expect(said).toBeVisible();
    // On a phone the two keys of the line stand in one row, whatever row its words end on.
    const desktop = page.viewportSize()!;
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      const [first, second] = await Promise.all(['Run as published', 'Change the id'].map(key => page.getByRole('button', { name: key, exact: true }).boundingBox()));
      expect(Math.abs(first!.y - second!.y), `${width}px: one row`).toBeLessThanOrEqual(1);
      expect(second!.x + second!.width, `${width}px: inside the screen`).toBeLessThanOrEqual(width);
    }
    await page.setViewportSize(desktop);
    await page.getByRole('button', { name: 'Change the id', exact: true }).click();
    await expect(page.getByTestId('form-pane').getByRole('textbox', { name: 'Id', exact: true })).toBeFocused();
    await expect(said).toHaveCount(0);

    // The browser's copy opens again with its brief, and Run says the same.
    await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem('paracosm:studioScenarios') ?? '{}')[key]?.grounding?.seedText, id))
      .toBe('A storm closes the surface port for a month.');
    await page.reload();
    await expect(creatorHead(page).getByRole('heading', { name, level: 2, exact: true })).toBeVisible();
    await runKey(page).click();
    await expect(said).toBeVisible();
    expect(requests.filter(isPick), 'nothing is picked before the press').toEqual([]);
    await page.getByRole('button', { name: 'Run as published', exact: true }).click();
    await expectOnRun(page, name);
    expect(requests.filter(isDiskWrite), 'the disk save is the one write').toHaveLength(1);
    expect(requests.filter(isCompile)).toEqual([]);
  });

  test('a published scenario replaced while Run\'s line stands is not opened as the version Run checked', async ({ page }, testInfo) => {
    const id = `e2e-replaced-station-${testInfo.repeatEachIndex}-${testInfo.retry}`;
    const name = 'E2E Replaced Station';
    await saveTokenInSettings(page, TOKEN);
    await openInStudio(page, ADMIN_BASE, runnableStation(id, name));
    await page.getByRole('group', { name: 'Save and run', exact: true }).getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Ground it/ }).click();
    await page.getByRole('region', { name: 'Ground it', exact: true }).getByRole('textbox', { name: 'Brief', exact: true }).fill('A storm closes the surface port for a month.');
    await saveToDisk(page);
    await expect(published(page, id)).toBeVisible();
    await runKey(page).click();
    const open = page.getByRole('button', { name: 'Run as published', exact: true });
    await expect(open).toBeVisible();
    // An administrator publishes another version under the id before the press.
    const replaced = await page.request.post(`${ADMIN_BASE}/scenario/store`, {
      data: { scenario: runnableStation(id, 'E2E Replaced Station, second version'), saveToDisk: true }, headers: { 'X-Admin-Token': TOKEN },
    });
    expect(await replaced.json()).toMatchObject({ savedToDisk: true, switchable: true });
    await open.click();
    await expect(page.getByText('This server publishes another version of it now, so the Run tab did not open. Press Run again.')).toBeVisible();
    await expect(creatorHead(page).getByRole('heading', { name, level: 2, exact: true })).toBeVisible();
  });

  test("Run on a draft saved to disk never opens an older runnable save of the visitor's own that has its id", async ({ page }, testInfo) => {
    // An id of each attempt's own: the older save is kept for the visitor of one attempt.
    const id = `e2e-shadowed-station-${testInfo.repeatEachIndex}-${testInfo.retry}`;
    const name = 'E2E Shadowed Draft';
    await saveTokenInSettings(page, TOKEN);
    const older = await page.request.post(`${ADMIN_BASE}/scenario/store`, { data: { scenario: runnableStation(id, 'E2E Older Save') } });
    expect(older.status()).toBe(200);
    await openInStudio(page, ADMIN_BASE, draftStation(id, name));
    await saveToDisk(page);
    await expect(page.getByText(`Saved "${id}" draft JSON to disk at scenarios/${id}.json. Run prepares it to make it runnable.`)).toBeVisible();
    // The file on disk is this very version, in no catalog; the pick of the id would open the older save.
    const held = await (await page.request.get(`${ADMIN_BASE}/scenario/source?id=${id}&shipped=1`)).json() as { kind: string; source: ScenarioFile };
    expect([held.kind, held.source.labels.name]).toEqual(['file', name]);

    const requests = recordRequests(page);
    await runKey(page).click();
    await expect(page.getByText('You have a scenario with this id.', { exact: false })).toBeVisible();
    expect(requests.filter(isPick)).toEqual([]);
    await page.getByRole('button', { name: 'Save over it', exact: true }).click();
    await expect(creatorHead(page)).toContainText('Saved just now');
    // Run then prepares the draft in hand.
    const asked = page.waitForRequest(isCompile);
    await runKey(page).click();
    expect((await asked).postDataJSON()).toMatchObject({ studio: true, scenario: { id, labels: { name } } });
  });

  test('a draft saved to disk over a live scenario says Run prepares it under another id, and offers a free one', async ({ page }, testInfo) => {
    // An id of each attempt's own: the preparation under the id offered is the visitor's of one attempt.
    const id = `e2e-live-station-${testInfo.repeatEachIndex}-${testInfo.retry}`;
    const name = 'E2E Live Station Draft';
    await saveTokenInSettings(page, TOKEN);
    const live = await page.request.post(`${ADMIN_BASE}/scenario/store`, {
      data: { scenario: runnableStation(id, 'E2E Live Station'), saveToDisk: true }, headers: { 'X-Admin-Token': TOKEN },
    });
    expect(await live.json()).toMatchObject({ savedToDisk: true, switchable: true });
    await openInStudio(page, ADMIN_BASE, draftStation(id, name));
    await saveToDisk(page);
    await expect(page.getByText(`Saved "${id}" draft JSON to disk at scenarios/${id}.json. This server already holds a scenario with this id, so Run prepares the draft under another.`)).toBeVisible();
    await expect(page.getByText('Run prepares it to make it runnable.')).toHaveCount(0);
    await page.getByRole('button', { name: `Use ${id}-copy`, exact: true }).click();
    await expect(page.getByTestId('form-pane').getByRole('textbox', { name: 'Id', exact: true })).toHaveValue(`${id}-copy`);
    const asked = page.waitForRequest(isCompile);
    await runKey(page).click();
    expect((await asked).postDataJSON()).toMatchObject({ studio: true, scenario: { id: `${id}-copy`, labels: { name } } });
  });

  test('the field is one row from 320 px up, with 44 px targets and text of 15 px or more', async ({ page }) => {
    const box = async (locator: Locator, what: string) => {
      const found = await locator.boundingBox();
      expect(found, what).not.toBeNull();
      return found!;
    };
    const fontPx = (locator: Locator) => locator.evaluate(element => Number.parseFloat(getComputedStyle(element).fontSize));

    await page.setViewportSize({ width: 320, height: 800 });
    await openSettings(page, ADMIN_BASE);
    await openTokenField(page);
    for (const width of [320, 360, 390, 430, 480, 667, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await tokenField(page).scrollIntoViewIfNeeded();
      const row = await box(tokenRow(page), `${width}px: the token's row`);
      const input = await box(tokenField(page), `${width}px: the token input`);
      const save = await box(saveToken(page), `${width}px: Save`);

      // One row: the two share a top edge and a height, and run left to right without overlap.
      expect(Math.abs(save.y - input.y), `${width}px: one row`).toBeLessThanOrEqual(1);
      expect(Math.abs(save.height - input.height), `${width}px: one height`).toBeLessThanOrEqual(1);
      expect(save.x, `${width}px: Save after the input`).toBeGreaterThanOrEqual(input.x + input.width);
      // Inside the group, which they do not stretch.
      expect(input.x, `${width}px: starts inside the row`).toBeGreaterThanOrEqual(row.x);
      expect(save.x + save.width, `${width}px: ends inside the row`).toBeLessThanOrEqual(row.x + row.width + 0.5);
      const apiKeys = await box(page.getByRole('group', { name: 'API keys', exact: true }), `${width}px: the API keys group`);
      expect(row.width, `${width}px: no wider than the API keys above it`).toBeLessThanOrEqual(apiKeys.width + 0.5);
      // Room to type in.
      expect(input.width, `${width}px: input width`).toBeGreaterThanOrEqual(150);
      for (const control of [input, save]) expect(control.height, `${width}px: 44 px targets`).toBeGreaterThanOrEqual(44);
      for (const text of [tokenRow(page).getByRole('heading'), tokenField(page), saveToken(page), tokenStatus(page)]) {
        expect(await fontPx(text), `${width}px: text size`).toBeGreaterThanOrEqual(15);
      }
    }
  });

  test('the status line reads at 15 px or more and 7:1 or more in both looks', async ({ page }) => {
    const grounds = new Set<string>();
    await openSettings(page, ADMIN_BASE);
    for (const look of ['dark', 'light'] as const) {
      // The look is read from this browser's storage as the page loads, so store it and load again.
      await page.emulateMedia({ colorScheme: look });
      await page.evaluate(stored => window.localStorage.setItem('paracosm-theme', stored), look);
      await openSettings(page, ADMIN_BASE);
      await tokenStatus(page).scrollIntoViewIfNeeded();
      await expect(tokenStatus(page)).toHaveText(NO_TOKEN);

      // The line's colour against the ground it is drawn on: the nearest opaque
      // background behind it, with every translucent one between laid over it.
      const read = await tokenStatus(page).evaluate(element => {
        const parse = (value: string) => {
          const parts = (value.match(/[\d.]+/g) ?? []).map(Number);
          // rgb() and rgba() count channels to 255; color(srgb ...) counts them to 1.
          const scale = value.startsWith('color(') ? 255 : 1;
          return {
            r: (parts[0] ?? 0) * scale,
            g: (parts[1] ?? 0) * scale,
            b: (parts[2] ?? 0) * scale,
            a: parts.length > 3 ? parts[3] : 1,
          };
        };
        type Colour = ReturnType<typeof parse>;
        const over = (top: Colour, under: Colour): Colour => ({
          r: top.r * top.a + under.r * (1 - top.a),
          g: top.g * top.a + under.g * (1 - top.a),
          b: top.b * top.a + under.b * (1 - top.a),
          a: 1,
        });
        const luminance = (colour: Colour) => {
          const channel = (value: number) => {
            const part = value / 255;
            return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * channel(colour.r) + 0.7152 * channel(colour.g) + 0.0722 * channel(colour.b);
        };
        const layers: Colour[] = [];
        let ground: Colour | null = null;
        for (let node: Element | null = element; node; node = node.parentElement) {
          const background = parse(getComputedStyle(node).backgroundColor);
          if (background.a >= 1) { ground = background; break; }
          if (background.a > 0) layers.push(background);
        }
        if (!ground) throw new Error('no opaque ground behind the status line');
        for (const layer of layers.reverse()) ground = over(layer, ground);
        const style = getComputedStyle(element);
        const text = over(parse(style.color), ground);
        const [light, dark] = [luminance(text), luminance(ground)].sort((a, b) => b - a);
        return {
          px: Number.parseFloat(style.fontSize),
          ratio: (light + 0.05) / (dark + 0.05),
          ground: `${Math.round(ground.r)},${Math.round(ground.g)},${Math.round(ground.b)}`,
        };
      });
      grounds.add(read.ground);
      expect(read.px, `${look}: text size`).toBeGreaterThanOrEqual(15);
      expect(read.ratio, `${look}: contrast against its ground`).toBeGreaterThanOrEqual(7);
    }
    // Two grounds: each look was measured, not one look twice.
    expect(grounds.size).toBe(2);
  });

  test('where the browser blocks storage the token is held for the page and Save to Disk works', async ({ page }) => {
    // This browser refuses the one key, as a browser with storage blocked refuses every key.
    await page.addInitScript(key => {
      for (const method of ['getItem', 'setItem', 'removeItem']) {
        const proto = Storage.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
        const original = proto[method];
        proto[method] = function (this: Storage, ...args: unknown[]) {
          if (args[0] === key) throw new DOMException('The operation is insecure.', 'SecurityError');
          return original.apply(this, args);
        };
      }
    }, TOKEN_KEY);
    await openSettings(page, ADMIN_BASE);
    await expect(tokenStatus(page)).toHaveText(NO_TOKEN);

    await enterToken(page, TOKEN);
    await expect(tokenStatus(page)).toHaveText(TOKEN_HELD);

    // The token is held for the page, so the scenario opens in Studio without a reload.
    await openTab(page, 'studio');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a file', exact: true }).click(),
    ]);
    await chooser.setFiles({ name: `${SCENARIO_ID}.json`, mimeType: 'application/json', buffer: Buffer.from(submarine) });
    await expect(creatorHead(page).getByRole('heading', { name: SCENARIO_NAME, level: 2, exact: true })).toBeVisible();
    await saveToDisk(page);
    await expect(page.getByText(SAVED)).toBeVisible();
  });

  test('Clear on the run on screen sends one request to let go of the run and no server wipe, with a token saved or not', async ({ page }) => {
    const dialogs: string[] = [];
    page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
    const requests = recordRequests(page);
    const clears = () => requests.filter(request => request.method() === 'POST' && new URL(request.url()).pathname === '/clear').length;
    await openSettings(page, ADMIN_BASE);

    await clearRunButton(page).click();
    const row = storedRow(page, 'run-on-screen');
    await expect(row.getByRole('group', { name: 'Clear the run on screen? A run that is playing stops. A finished run stays in Library.', exact: true })).toBeVisible();
    expect(clears()).toBe(0);
    await row.getByRole('button', { name: 'Clear it', exact: true }).click();
    await expect(row.getByText('Cleared.', { exact: true })).toBeVisible();
    expect(clears()).toBe(1);

    // A token saved, a wrong one: a server wipe, were one sent, would remove nothing.
    await saveTokenInSettings(page, WRONG);
    await clearRunOnScreen(page);
    await expect(row.getByText('Cleared.', { exact: true })).toBeVisible();
    expect(clears()).toBe(2);

    // No wipe went to the server, the question was the row's own, and the token stays.
    expect(requests.filter(isServerWipe)).toEqual([]);
    expect(dialogs).toEqual([]);
    expect(await storedToken(page)).toBe(WRONG);
    await expect(tokenStatus(page)).toHaveText(TOKEN_SAVED);
  });

  test('a run kept in this browser only is a row of Library, which asks nothing of the server and has no Clear of its own', async ({ page }) => {
    // One run kept in this browser's local history, which the server does not hold.
    const createdAt = Date.now() - 60_000;
    const ring = [{
      id: createdAt,
      createdAt: new Date(createdAt).toISOString(),
      events: [],
      results: [],
      verdict: null,
      scenarioShortName: 'mars',
      summary: { actorNames: [], turnCount: 1, eventCount: 0 },
    }];
    await page.addInitScript(value => { window.localStorage.setItem('paracosm-local-history-v2', value); }, JSON.stringify(ring));
    const requests = recordRequests(page);
    await openSettings(page, ADMIN_BASE);

    await openTab(page, 'library');
    await expect(keptRows(page)).toHaveCount(1);
    // The group's line (its table's caption reads the same for a screen reader).
    await expect(page.getByText('Kept in this browser only, 1', { exact: true }).first()).toBeVisible();
    // The Library clears nothing: the rows of Stored data, in Settings, do.
    await expect(page.locator('#tabpanel-library').getByRole('button', { name: 'Clear this list' })).toHaveCount(0);
    expect(requests.filter(request => request.method() === 'POST' && new URL(request.url()).pathname === '/clear')).toEqual([]);
  });

  test('Delete server data shows only with a token saved, looks as Clear does, asks in its row, and a refused token is dropped', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const dialogs: string[] = [];
    page.on('dialog', dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
    const requests = recordRequests(page);

    // No token saved: the token's row stands with nothing under it.
    await openSettings(page, ADMIN_BASE);
    await expect(tokenRow(page)).toBeVisible();
    await expect(deleteServerButton(page)).toHaveCount(0);

    await saveTokenInSettings(page, WRONG);
    await expect(deleteServerButton(page)).toBeVisible();
    await expect(storedLine(page, 'server-data')).toHaveText('Every visitor’s runs, saved replays and files.');
    const look = (item: Locator) => item.evaluate(element => {
      const style = getComputedStyle(element);
      return [style.color, style.backgroundColor, style.fontFamily, style.fontSize, style.fontWeight, style.padding, style.textAlign, style.borderRadius].join(' | ');
    });
    expect(await look(deleteServerButton(page))).toBe(await look(clearRunButton(page)));

    // The question names what goes, for whom, and what goes on; the focus stands on the answer that keeps, and Escape gives it back.
    const row = storedRow(page, 'server-data');
    const question = row.getByRole('group', {
      name: 'Delete every run, saved replay and run file on this server, for every visitor? A run that is playing goes on. This cannot be undone.', exact: true,
    });
    for (const keep of [() => page.keyboard.press('Escape'), () => row.getByRole('button', { name: 'Keep it all', exact: true }).click()]) {
      await deleteServerButton(page).click();
      await expect(question).toBeVisible();
      await expect(row.getByRole('button', { name: 'Keep it all', exact: true })).toBeFocused();
      await keep();
      await expect(question).toHaveCount(0);
      await expect(deleteServerButton(page)).toBeFocused();
    }
    expect(requests.filter(isServerWipe)).toEqual([]);
    expect(await storedToken(page)).toBe(WRONG);

    // Answered with the wrong token: the server refuses, the token is dropped, its row says so and takes the focus.
    await deleteServerData(page);
    await expect(tokenStatus(page)).toHaveText(TOKEN_REFUSED);
    await expect(deleteServerButton(page)).toHaveCount(0);
    await expect(openTokenButton(page)).toBeFocused();
    expect(requests.filter(isServerWipe).map(request => request.headers()['x-admin-token'])).toEqual([WRONG]);
    expect(await storedToken(page)).toBeNull();
    expect(dialogs).toEqual([]);
  });

  test('a rename refused for its token drops that token, says where to enter it, and keeps the name', async ({ page }) => {
    const requests = recordRequests(page);
    await saveTokenInSettings(page, WRONG);
    const details = await openCompiledDetails(page);

    await details.getByRole('button', { name: `Rename ${COMPILED_NAME}` }).click();
    await details.getByRole('textbox', { name: 'New scenario name' }).fill('A new name');
    await details.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(details.getByRole('alert')).toHaveText(REFUSED_IN_DRAWER);
    // The one rename carried the token the server refused.
    expect(requests.filter(isRename).map(request => request.headers()['x-admin-token'])).toEqual([WRONG]);
    // With no token left the open form's Save cannot send anything, so it is off, and says why.
    const save = details.getByRole('button', { name: 'Save', exact: true });
    await expect(save).toBeDisabled();
    await expect(save).toHaveAccessibleDescription(REFUSED_IN_DRAWER);
    expect(await storedToken(page)).toBeNull();
    expect(await compiledName(page)).toBe(COMPILED_NAME);
  });

  test('a rename refused after a newer token was saved keeps that token in the details, and Save sends it', async ({ page }) => {
    // The first rename is held on its way out, then reaches the server, which refuses its token.
    let letGo!: () => void;
    const heldBack = new Promise<void>(resolve => { letGo = resolve; });
    const sent: Array<string | undefined> = [];
    await page.route(`${ADMIN_BASE}/scenarios/${COMPILED_ID}/rename`, async route => {
      sent.push(route.request().headers()['x-admin-token']);
      if (sent.length === 1) {
        await heldBack;
        await route.continue();
        return;
      }
      // The second is answered here, so the shared scenario keeps its name for the other tests.
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: COMPILED_ID, name: 'A new name' }) });
    });
    await saveTokenInSettings(page, WRONG);
    const details = await openCompiledDetails(page);

    await details.getByRole('button', { name: `Rename ${COMPILED_NAME}` }).click();
    await details.getByRole('textbox', { name: 'New scenario name' }).fill('A new name');
    await details.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => sent.length).toBe(1);

    // A newer token is saved while the rename is out, as another tab of this browser saves one.
    await page.evaluate(([key, token]) => window.localStorage.setItem(key, token), [TOKEN_KEY, TOKEN] as const);
    letGo();
    await expect(details.getByRole('alert')).toHaveText(refusedWithNewerToken('rename', 'Save'));
    expect(await storedToken(page)).toBe(TOKEN);

    await details.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => sent).toEqual([WRONG, TOKEN]);
    // The details take the new name, as their heading and their dialog's name.
    await expect(page.getByRole('dialog', { name: 'Scenario detail: A new name' }).getByRole('heading', { name: 'A new name' })).toBeVisible();
    // So does Run, with no reload: the page's heading and the scenario dropdown's key.
    await page.getByRole('button', { name: 'Close scenario detail' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'A new name', exact: true })).toBeVisible();
    await expect(page.getByTestId('scenario-picker').getByRole('button', { name: /^Scenario: / })).toHaveAccessibleName('Scenario: A new name');
    expect(await compiledName(page)).toBe(COMPILED_NAME);
  });

  test('a delete refused after a newer token was saved keeps that token and the Delete button', async ({ page }) => {
    page.on('dialog', dialog => void dialog.accept());
    let letGo!: () => void;
    const heldBack = new Promise<void>(resolve => { letGo = resolve; });
    let deletes = 0;
    await page.route(`${ADMIN_BASE}/admin/scenarios/${COMPILED_ID}`, async route => {
      if (route.request().method() === 'DELETE' && ++deletes === 1) await heldBack;
      await route.continue();
    });
    await saveTokenInSettings(page, WRONG);
    const details = await openCompiledDetails(page);

    await details.getByRole('button', { name: `Delete scenario ${COMPILED_NAME}` }).click();
    await expect.poll(() => deletes).toBe(1);
    await page.evaluate(([key, token]) => window.localStorage.setItem(key, token), [TOKEN_KEY, TOKEN] as const);
    letGo();

    await expect(details.getByRole('alert')).toHaveText(refusedWithNewerToken('delete', 'Delete'));
    await expect(details.getByRole('button', { name: `Delete scenario ${COMPILED_NAME}` })).toBeVisible();
    expect(await storedToken(page)).toBe(TOKEN);
    expect(await compiledName(page)).toBe(COMPILED_NAME);
  });

  test('a delete refused for its token drops that token, says where to enter it, and keeps the scenario', async ({ page }) => {
    page.on('dialog', dialog => void dialog.accept());
    const requests = recordRequests(page);
    await saveTokenInSettings(page, WRONG);
    const details = await openCompiledDetails(page);

    await details.getByRole('button', { name: `Delete scenario ${COMPILED_NAME}` }).click();

    await expect(details.getByRole('alert')).toHaveText(REFUSED_IN_DRAWER);
    // The one delete carried the token the server refused.
    expect(requests.filter(isScenarioDelete).map(request => request.headers()['x-admin-token'])).toEqual([WRONG]);
    await expect(details.getByRole('button', { name: `Delete scenario ${COMPILED_NAME}` })).toHaveCount(0);
    expect(await storedToken(page)).toBeNull();
    expect(await compiledName(page)).toBe(COMPILED_NAME);
  });

  test('Delete server data whose answer cannot be read says the outcome is not known', async ({ page }) => {
    // A 200 whose body is not JSON: the server may have deleted its data, and nothing here says otherwise.
    await page.route(`${ADMIN_BASE}/admin/data/wipe`, route => route.fulfill({ status: 200, contentType: 'application/json', body: 'not json' }));
    await saveTokenInSettings(page, WRONG);
    await deleteServerData(page);

    await expect(page.getByText(WIPE_NOT_KNOWN).first()).toBeVisible();
    await expect(page.getByText(/Server data not deleted/)).toHaveCount(0);
  });

  test('Delete server data answered with a server error says some data may be deleted, and does not say it was kept', async ({ page }) => {
    // The answer the server gives when one of its stores fails part-way:
    // a 500 naming the error. What it deleted before the failure stays deleted.
    const error = 'Error: session store unavailable';
    await page.route(`${ADMIN_BASE}/admin/data/wipe`, route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error }) }));
    await saveTokenInSettings(page, WRONG);
    await deleteServerData(page);

    await expect(page.getByText(wipeStoppedOnError(error)).first()).toBeVisible();
    await expect(page.getByText(/Server data kept/)).toHaveCount(0);
    await expect(page.getByText(/Server data not deleted/)).toHaveCount(0);
  });

  test('Delete server data refused after a newer token was saved keeps that token and says so', async ({ page }) => {
    // The wipe is held on its way out, then reaches the server, which refuses its token.
    let letGo!: () => void;
    const heldBack = new Promise<void>(resolve => { letGo = resolve; });
    const sent: Array<string | undefined> = [];
    await page.route(`${ADMIN_BASE}/admin/data/wipe`, async route => {
      sent.push(route.request().headers()['x-admin-token']);
      await heldBack;
      await route.continue();
    });
    await saveTokenInSettings(page, WRONG);
    await deleteServerData(page);
    await expect.poll(() => sent).toEqual([WRONG]);

    // A newer token is saved while the wipe is out, as another tab of this browser saves one.
    await page.evaluate(([key, token]) => window.localStorage.setItem(key, token), [TOKEN_KEY, TOKEN] as const);
    letGo();
    await expect(page.getByText(WIPE_REFUSED_WITH_NEWER_TOKEN).first()).toBeVisible();
    await expect(page.getByText(/has been cleared/)).toHaveCount(0);
    expect(await storedToken(page)).toBe(TOKEN);
  });

  test('Stored data has 44 px targets on one line at each row\'s right end at every width, on a touch screen held sideways too', async ({ page, browser }) => {
    await saveTokenInSettings(page, WRONG);
    for (const width of [1440, 1100, 768, 667, 390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(deleteServerButton(page)).toBeVisible();
      await expectStoredDataControls(page);
    }

    // A phone held sideways, 852 by 393: wider than 768 px, with a coarse pointer.
    await withTouchPage(browser, { width: 852, height: 393 }, async touch => {
      await touch.addInitScript(([key, token]) => window.localStorage.setItem(key, token), [TOKEN_KEY, WRONG] as const);
      await openSettings(touch, ADMIN_BASE);
      expect(await touch.evaluate(() => window.matchMedia('(pointer: coarse)').matches), 'the page sees a coarse pointer').toBe(true);
      await expect(deleteServerButton(touch)).toBeVisible();
      await expectStoredDataControls(touch);
    });
  });

  test('Delete server data shows once a failed admin-config request is asked again when Settings reopens', async ({ page }) => {
    // A token is saved before the page loads, and every admin-config request of that load fails.
    await page.addInitScript(([key, token]) => window.localStorage.setItem(key, token), [TOKEN_KEY, WRONG] as const);
    let failing = true;
    let asked = 0;
    await page.route(`${ADMIN_BASE}/admin-config`, route => {
      asked += 1;
      return failing ? route.abort() : route.continue();
    });
    await page.goto(`${ADMIN_BASE}/sim?tab=settings`);
    await expect(clearRunButton(page)).toBeVisible();
    await expect.poll(() => asked, 'the page asks again by itself').toBeGreaterThanOrEqual(3);
    await expect(deleteServerButton(page)).toHaveCount(0);

    // The server answers again when the visitor returns to Settings.
    failing = false;
    const before = asked;
    await openTab(page, 'sim');
    await openTab(page, 'settings');
    await expect.poll(() => asked).toBeGreaterThan(before);
    await expect(deleteServerButton(page)).toBeVisible();
  });

  test('a token holding a character a request header cannot carry is refused at Save, with the characters a token may hold', async ({ page }) => {
    await openSettings(page, ADMIN_BASE);
    await enterToken(page, UNSENDABLE_TOKEN);

    await expect(tokenRow(page).getByRole('alert')).toHaveText(UNSENDABLE);
    await expect(tokenField(page)).toHaveValue(UNSENDABLE_TOKEN);
    await expect(tokenField(page)).toHaveAccessibleDescription(UNSENDABLE);
    await expect(tokenStatus(page)).toHaveText(NO_TOKEN);
    expect(await storedToken(page)).toBeNull();
  });

  test('a stored token holding a character a request header cannot carry is dropped on its first use, with the same words', async ({ page }) => {
    // Stored before Save refused such a token.
    await openSettings(page, ADMIN_BASE);
    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [TOKEN_KEY, UNSENDABLE_TOKEN]);
    const requests = recordRequests(page);
    await openSettings(page, ADMIN_BASE);
    await expect(tokenStatus(page)).toHaveText(TOKEN_SAVED);

    await openInStudio(page, ADMIN_BASE);
    await saveToDisk(page);

    await expect(page.getByText(`${UNSENDABLE} ${WHERE}`)).toBeVisible();
    await openTab(page, 'settings');
    await expect(tokenStatus(page)).toHaveText(NO_TOKEN);
    expect(await storedToken(page)).toBeNull();
    expect(requests.filter(isDiskWrite)).toEqual([]);
  });

  test('text typed in the field and not saved stays out of the page markup', async ({ page }) => {
    const typed = 'typed-and-not-saved';
    await openSettings(page, ADMIN_BASE);
    await (await openTokenField(page)).fill(typed);
    await expect(tokenField(page)).toHaveValue(typed);

    expect(await tokenField(page).getAttribute('value') ?? '', 'the input\'s value attribute').not.toContain(typed);
    expect(await page.evaluate(() => document.documentElement.outerHTML), 'the page markup').not.toContain(typed);

    // Saving takes what was typed, and Replace opens an empty field: the token is in no part of the page.
    await saveToken(page).click();
    await expect(tokenStatus(page)).toHaveText(TOKEN_SAVED);
    expect(await storedToken(page)).toBe(typed);
    await expect(await openTokenField(page)).toHaveValue('');
    expect(await page.evaluate(() => document.documentElement.outerHTML), 'the page markup').not.toContain(typed);
    // Escape in the empty field leaves the token as it was.
    await page.keyboard.press('Escape');
    await expect(openTokenButton(page)).toBeFocused();
    await expect(tokenStatus(page)).toHaveText(TOKEN_SAVED);
  });

  test('a token entered where an older one is stored and the new one cannot be is the one sent', async ({ page }) => {
    // This browser already holds an older token and has no room to store another:
    // writes of the key fail, reads and removals of it work.
    await page.addInitScript(({ key, older }) => {
      const proto = Storage.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
      const setItem = proto.setItem;
      try { setItem.call(window.localStorage, key, older); } catch { /* a document without storage */ }
      proto.setItem = function (this: Storage, ...args: unknown[]) {
        if (args[0] === key) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        return setItem.apply(this, args);
      };
    }, { key: TOKEN_KEY, older: 'an-older-token' });
    const requests = recordRequests(page);
    await openSettings(page, ADMIN_BASE);
    await expect(tokenStatus(page)).toHaveText(TOKEN_SAVED);

    await enterToken(page, TOKEN);
    await expect(tokenStatus(page)).toHaveText(TOKEN_HELD);

    // The disk write carries the token just entered, not the older one. It is
    // held for the page, so the scenario opens in Studio without a reload.
    await openTab(page, 'studio');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Choose a file', exact: true }).click(),
    ]);
    await chooser.setFiles({ name: `${SCENARIO_ID}.json`, mimeType: 'application/json', buffer: Buffer.from(submarine) });
    await expect(creatorHead(page).getByRole('heading', { name: SCENARIO_NAME, level: 2, exact: true })).toBeVisible();
    await saveToDisk(page);
    await expect.poll(() => requests.filter(isDiskWrite).map(request => request.headers()['x-admin-token'])).toEqual([TOKEN]);
    await expect(page.getByText(SAVED)).toBeVisible();
    // The older token is gone from storage, so a reload does not bring it back.
    expect(await page.evaluate(key => window.localStorage.getItem(key), TOKEN_KEY)).toBeNull();
  });

  test('a refusal that arrives after a new token was saved leaves the new token in place', async ({ page }) => {
    // The first disk write is held on its way out, as a slow connection holds it.
    let letGo!: () => void;
    const heldBack = new Promise<void>(resolve => { letGo = resolve; });
    let diskWrites = 0;
    await page.route(`${ADMIN_BASE}/scenario/store`, async route => {
      if (route.request().method() === 'POST' && ++diskWrites === 1) await heldBack;
      await route.continue();
    });
    await openInStudio(page, ADMIN_BASE);

    // Sent with no token, and still on its way.
    await saveToDisk(page);
    await expect.poll(() => diskWrites).toBe(1);

    // A token is saved while that request is out, as Settings in another tab saves it.
    await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [TOKEN_KEY, TOKEN]);

    // The server refuses the first request. The token saved since is not the one it refused.
    letGo();
    await expect(page.getByText(REFUSED)).toBeVisible();
    expect(await page.evaluate(key => window.localStorage.getItem(key), TOKEN_KEY)).toBe(TOKEN);

    await saveToDisk(page);
    await expect(page.getByText(SAVED)).toBeVisible();
  });

  test('a server with admin writes off shows no token row', async ({ page }) => {
    const config = await (await page.request.get('/admin-config')).json() as { adminWrite: boolean };
    test.skip(config.adminWrite, 'This server runs with admin writes on; the check reads one with them off.');
    await page.goto('/sim?tab=settings');
    await expect(runStatus(page)).toHaveText('No key, so runs cannot start');
    await expect(scenariosLine(page)).toHaveText('The scenario, its leaders, the turns and the seed are set on Run. Scenario files are edited in Studio.');
    await expect(clearRunButton(page)).toBeVisible();
    await expect(tokenRow(page)).toHaveCount(0);

    // A token left in this browser does not bring the server action into Settings.
    await page.evaluate(key => window.localStorage.setItem(key, 'a-token-from-elsewhere'), TOKEN_KEY);
    await page.reload();
    await expect(runStatus(page)).toHaveText('No key, so runs cannot start');
    await expect(clearRunButton(page)).toBeVisible();
    await expect(deleteServerButton(page)).toHaveCount(0);
  });
});
