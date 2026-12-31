import { readFileSync } from 'node:fs';
import { expect, test, type FileChooser, type Locator, type Page } from '@playwright/test';
import { lookOf, openTab, SERVERS } from '../support/frame.js';
import { FIGURES, measureText } from '../support/readability.js';
import { openRun, runPanel } from '../support/library.js';

const capture = process.env.STUDIO_AUTHOR_CAPTURE;
const studio = '/sim?tab=studio';
const area = (page: Page) => page.getByRole('region', { name: 'Open a file', exact: true });
const confirmLoad = /^(Load|Load anyway|Replace current simulation)$/;
const heading = 'Make a scenario';
const lead = 'A scenario is the file a run plays. Start from one below, or drop a file.';
/** The file area's own line: what is being read, or why a file was refused. */
const fileStatus = (page: Page) => area(page).getByRole('status').first();
const startList = (page: Page) => page.getByRole('listbox', { name: 'Start from', exact: true });
/** `text` with every character a regular expression reads as its own made plain. */
const plain = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const startRow = (page: Page, name: string) => startList(page).getByRole('option', { name: new RegExp('^' + plain(name)) });
const BUILTIN_NAMES = ['Mars Genesis', 'Lunar Outpost', 'Deep Ocean Station', 'Atlas Lab', 'Q-Scope Corp', 'Dual Superintelligence Council', 'T2D + GLP-1 Care', 'First Week With a Tool'];

function jsonFile(name: string, buffer: Buffer) {
  return { name, mimeType: 'application/json', buffer };
}

function padTo14MB(file: ReturnType<typeof jsonFile>) {
  const buffer = Buffer.alloc(14 * 1024 * 1024, 32);
  file.buffer.copy(buffer);
  return jsonFile(file.name, buffer);
}

function bundle(count: number) {
  const fixture = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-bundle.json', import.meta.url), 'utf8'));
  const artifacts = Array.from({ length: count }, (_, index) => {
    const run = fixture[index % fixture.length];
    return { ...run, metadata: { ...run.metadata, runId: `run_studio_${index}` } };
  });
  return jsonFile(`bundle-${count}.json`, Buffer.from(JSON.stringify({ bundleId: 'mars-fixture', artifacts })));
}

async function choose(page: Page, file: Parameters<FileChooser['setFiles']>[0], label = 'Choose a file') {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    area(page).getByRole('button', { name: label, exact: true }).click(),
  ]);
  await chooser.setFiles(file);
}

const preview = (page: Page) => page.getByRole('dialog', { name: 'Load simulation' });
const watchHeading = (page: Page) => page.getByRole('main', { name: 'Watch', exact: true })
  .getByRole('heading', { name: 'Watch', level: 1, exact: true });

const savedRun = readFileSync(new URL('../../tests/fixtures/mars-pair-chat-2026-11-11.json', import.meta.url));

// The scenario creator: a scenario file opened from the file area.
const templateText = readFileSync(new URL('../../src/engine/schema/template.json', import.meta.url), 'utf8');
const creator = (page: Page) => page.getByRole('region', { name: 'Scenario in the creator', exact: true });
const jsonField = (page: Page) => page.getByRole('textbox', { name: 'Scenario as JSON', exact: true });
const problems = (page: Page) => page.getByRole('region', { name: 'Problems of this scenario', exact: true });
const problemRows = (page: Page) => page.getByRole('listbox', { name: 'Problems', exact: true }).getByRole('option');
const checkedAgainst = "Checked against Paracosm's scenario schema.";
const viewTab = (page: Page, name: 'Form' | 'Both' | 'JSON' | 'Preview') => page.getByRole('tablist', { name: 'View', exact: true }).getByRole('tab', { name: new RegExp('^' + name) });
/** Brings the JSON forward where the width's view at rest is the form alone. */
async function showJson(page: Page) {
  await expect(creator(page)).toBeVisible();
  if (!(await jsonField(page).isVisible())) await viewTab(page, 'JSON').click();
  await expect(jsonField(page)).toBeVisible();
}
/** The server whose compile calls no model and whose runner is scripted: a scenario is saved, prepared and run on it end to end. */
const STUDIO_RUN_SERVER = 'http://127.0.0.1:3495';
/**
 * Deletes the visitor's own drafts and preparations of `ids` from the page's server. The server keeps 20
 * saved scenarios for one address, and every test here is that address: a test lets go of what it saved.
 */
async function forget(page: Page, ...ids: string[]) {
  await page.evaluate(async (list) => {
    for (const id of list) await fetch(`/scenarios/mine?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => undefined);
  }, ids);
}
const keys = (page: Page) => page.getByRole('group', { name: 'Save and run', exact: true });
/** The request Edit this scenario makes for a scenario's file; the start list asks for the shipped one. */
const editSource = (id: string) => (url: URL) => url.pathname === '/scenario/source' && url.searchParams.get('id') === id && !url.searchParams.has('shipped');
const formPane = (page: Page) => page.getByTestId('form-pane');
const section = (page: Page, name: string) => formPane(page).getByRole('button', { name: new RegExp('^' + plain(name)) });
const field = (page: Page, label: string) => formPane(page).getByRole('textbox', { name: label, exact: true });
const jsonLines = async (page: Page) => (await jsonField(page).inputValue()).split('\n');
/** Puts the JSON's caret at a 0-based offset, as an arrow key would leave it. */
async function caretTo(page: Page, offset: number) {
  await jsonField(page).evaluate((el: HTMLTextAreaElement, at) => {
    el.setSelectionRange(at, at);
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
  }, offset);
}
/** The 1-based line of `text` that holds `needle`. */
const lineHolding = (text: string, needle: string) => text.slice(0, text.indexOf(needle)).split('\n').length;
/** The template with Turns set to 101: the first of the two problems every picture shows. */
const turnsTooMany = templateText.replace(/"defaultTurns": \d+/, '"defaultTurns": 101');
/** And with the second department's id removed: the second. */
function twoProblems() {
  const scenario = JSON.parse(turnsTooMany);
  const second = scenario.departments[1];
  delete second.id;
  const text = JSON.stringify(scenario, null, 2);
  return { text, label: second.label as string };
}

test('a delayed run link cannot change the destination of a Studio preview', async ({ page, baseURL }) => {
  const linkedRunUrl = new URL('/linked-run.json', baseURL).href;
  let releaseLink!: () => void;
  const linkReady = new Promise<void>(resolve => { releaseLink = resolve; });
  await page.route(linkedRunUrl, async route => {
    await linkReady;
    await route.fulfill({ contentType: 'application/json', body: savedRun });
  });
  const request = page.waitForRequest(linkedRunUrl);
  await page.goto(`/sim?tab=reports&load=${encodeURIComponent(linkedRunUrl)}`);
  await request;
  await openTab(page, 'studio');
  await choose(page, jsonFile('studio-run.json', savedRun));
  await expect(preview(page).getByText('studio-run.json')).toBeVisible();
  const response = page.waitForResponse(linkedRunUrl);
  releaseLink();
  expect((await response).ok()).toBe(true);
  await expect(page).not.toHaveURL(/[?&]load=/);
  await expect(preview(page).getByText('studio-run.json')).toBeVisible();
  await preview(page).getByRole('button', { name: confirmLoad }).click();
  await expect(watchHeading(page)).toBeFocused();
});

test('opens a 14 MB saved run on Watch', async ({ page }) => {
  await page.goto(studio);
  await choose(page, padTo14MB(jsonFile('large-saved-run.json', savedRun)));
  await expect(preview(page).getByText('large-saved-run.json')).toBeVisible();
  await preview(page).getByRole('button', { name: confirmLoad }).click();
  await expect(watchHeading(page)).toBeFocused();
});

test('a file drop works with a legacy drag type list', async ({ page }) => {
  await page.goto(studio);
  const accepted = await area(page).evaluate((element, text) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([text], 'bundle-12.json', { type: 'application/json' }));
    Object.defineProperty(dataTransfer, 'types', {
      value: { 0: 'Files', length: 1, contains: (type: string) => type === 'Files' },
    });
    const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer });
    element.dispatchEvent(over);
    if (over.defaultPrevented) element.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    return over.defaultPrevented;
  }, bundle(12).buffer.toString());
  expect(accepted).toBe(true);
  await expect(page.getByRole('region', { name: 'Loaded file' })).toContainText('bundle of 12');
});

const waitingNote = (page: Page) => area(page).getByText('A run opens once the run on screen ends.', { exact: true });

/** The preview's figures line as drawn: one row a line, each the figures and shown dots on it, in order. */
async function figureRows(line: Locator): Promise<string[]> {
  return line.evaluate(element => {
    const rows: { y: number; parts: string[] }[] = [];
    for (const part of Array.from(element.querySelectorAll<HTMLElement>('button, [aria-hidden="true"]'))) {
      if (getComputedStyle(part).visibility === 'hidden') continue;
      const box = part.getBoundingClientRect();
      const y = box.top + box.height / 2;
      const kind = part.tagName === 'BUTTON' ? 'figure' : 'dot';
      const row = rows.find(entry => Math.abs(entry.y - y) < 8);
      if (row) row.parts.push(kind);
      else rows.push({ y, parts: [kind] });
    }
    return rows.sort((a, b) => a.y - b.y).map(row => row.parts.join(' '));
  });
}

async function routeMarsRuns(page: Page, currentRun: () => { key: string; finished: boolean }) {
  const { events } = JSON.parse(savedRun.toString());
  const turns = events.filter((event: { type: string; data: { turn: number } }) =>
    event.type === 'turn_start' && event.data.turn === 1);
  const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  await page.route('**/events', route => {
    const { key, finished } = currentRun();
    return route.fulfill({
      contentType: 'text/event-stream',
      body: [
        frame('connected', {}),
        frame('active_scenario', { id: 'mars-genesis', runKey: key }),
        frame('status', { phase: 'parallel', actors: turns.map((turn: { leader: string }) => ({ name: turn.leader })) }),
        ...turns.map((turn: unknown) => frame('sim', turn)),
        ...(finished ? [frame('sim', { type: 'sim_aborted', leader: '', data: { reason: 'user_aborted', completedTurns: 1 } })] : []),
        frame('replay_done', {}),
      ].join(''),
    });
  });
}

test('a queued Studio run returns after a second run interrupts confirmation', async ({ page }) => {
  let run = { key: 'first-mars-run', finished: false };
  await routeMarsRuns(page, () => run);
  await page.goto(studio);
  const waiting = waitingNote(page);
  const dialog = preview(page);
  const file = dialog.getByText('waiting-run.json', { exact: true });
  await expect(waiting).toBeVisible();
  await choose(page, jsonFile('waiting-run.json', savedRun));
  await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeEnabled();
  await expect(dialog).toBeHidden();

  run = { ...run, finished: true };
  await expect(file).toBeVisible();

  run = { key: 'second-mars-run', finished: false };
  await expect(waiting).toBeVisible();
  await dialog.getByRole('button', { name: confirmLoad }).click();
  await expect(dialog).toBeHidden();
  await expect(waiting).toBeVisible();

  run = { ...run, finished: true };
  await expect(waiting).toBeHidden();
  await expect(file).toBeVisible();
  await dialog.getByRole('button', { name: confirmLoad }).click();
  await expect(watchHeading(page)).toBeFocused();
});

for (const newerBundle of [false, true]) {
  test(newerBundle ? 'a newer bundle replaces the waiting run' : 'the waiting run opens after playback ends', async ({ page }) => {
    let finished = false;
    await routeMarsRuns(page, () => ({ key: 'mars-run', finished }));
    await page.goto(studio);
    const waiting = waitingNote(page);
    await expect(waiting).toBeVisible();
    await choose(page, jsonFile('waiting-run.json', savedRun));
    await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeEnabled();
    await expect(preview(page)).toBeHidden();

    if (newerBundle) {
      await choose(page, bundle(12));
      await page.getByRole('button', { name: 'Open another file', exact: true }).click();
    }
    finished = true;
    await expect(waiting).toBeHidden();
    if (newerBundle) {
      await expect(preview(page)).toBeHidden();
    } else {
      await expect(preview(page).getByText('waiting-run.json')).toBeVisible();
    }
  });
}

/** Names one attempt of a test: each is another visitor, and an id one of them deleted stays theirs a while. */
const attemptOf = (info: { repeatEachIndex: number; retry: number }) => `${info.repeatEachIndex}-${info.retry}`;
/** A compile request of the page: POST /compile. */
const isCompile = (request: { url(): string; method(): string }) => new URL(request.url()).pathname === '/compile' && request.method() === 'POST';
const preparedLine = (page: Page) => page.getByText('Prepared. Run opens it on the Run tab.');
const runKey = (page: Page) => keys(page).getByRole('button', { name: 'Run', exact: true });
const ground = (page: Page) => page.getByRole('region', { name: 'Ground it', exact: true });
const briefField = (page: Page) => ground(page).getByRole('textbox', { name: 'Brief', exact: true });
/** Opens Ground it from the creator's More. */
async function openGround(page: Page) {
  await keys(page).getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Ground it/ }).click();
  await expect(briefField(page)).toBeFocused();
}
/** Opens the template in the creator of the server that prepares with no model, under a title and the id made from it. */
async function openTitled(page: Page, title: string, id: string) {
  await page.goto(STUDIO_RUN_SERVER + studio);
  await startRow(page, 'Template').click();
  await field(page, 'Title').fill(title);
  await expect(field(page, 'Id')).toHaveValue(id);
  await expect(problems(page).getByRole('status')).toHaveText('No problems');
}
/** Presses Run and waits for the Run tab with the scenario open; gives the compile request Run made. */
async function runPrepares(page: Page, id: string): Promise<Record<string, any>> {
  const asked = page.waitForRequest(isCompile);
  await runKey(page).click();
  const body = (await asked).postDataJSON();
  await expect(page).toHaveURL(new RegExp(`/sim\\?tab=quickstart(&pick=${id})?$`), { timeout: 30_000 });
  return body;
}

test('a preparation another tab made of the same file with another brief is never taken for this tab\'s own', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  const id = `two-tabs-${attemptOf(testInfo)}`;
  await openTitled(page, `Two Tabs ${attemptOf(testInfo)}`, id);
  await openGround(page);
  await briefField(page).fill('The harbour floods every spring.');
  expect((await runPrepares(page, id)).seedText).toBe('The harbour floods every spring.');
  await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  await expect(preparedLine(page)).toBeVisible();

  // A second tab prepares the same file under the same id, with another brief.
  const other = await context.newPage();
  await other.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  await expect(preparedLine(other)).toBeVisible();
  await openGround(other);
  await briefField(other).fill('The harbour floods every autumn.');
  expect((await runPrepares(other, id)).seedText).toBe('The harbour floods every autumn.');

  // The first tab still holds its own brief: Run asks the server which preparation it holds, and prepares with this brief again.
  const again = await runPrepares(page, id);
  expect(again.seedText).toBe('The harbour floods every spring.');
  expect(again.scenario.id).toBe(id);

  // Back on a tab, its line follows the server too: what another tab prepared since is not what this one holds.
  await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  await expect(preparedLine(page)).toBeVisible();
  await other.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  await expect(preparedLine(other)).toBeVisible();
  await openGround(other);
  await briefField(other).fill('The harbour floods every winter.');
  await runPrepares(other, id);
  await expect(preparedLine(page)).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(preparedLine(page)).toHaveCount(0);
  await expect(page.getByTestId('link-line')).toContainText('The link opens the version Run last prepared');
  await other.close();
  await forget(page, id);
});

test('a tab that learns of another tab\'s preparation while its own Run is checking still prepares its own brief', async ({ page, context }, testInfo) => {
  test.setTimeout(120_000);
  const id = `learns-late-${attemptOf(testInfo)}`;
  await openTitled(page, `Learns Late ${attemptOf(testInfo)}`, id);
  await openGround(page);
  await briefField(page).fill('The harbour floods every spring.');
  await runPrepares(page, id);
  await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  await expect(preparedLine(page)).toBeVisible();
  const other = await context.newPage();
  await other.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  await expect(preparedLine(other)).toBeVisible();
  await openGround(other);
  await briefField(other).fill('The harbour floods every autumn.');
  await runPrepares(other, id);

  // Run's own list is held back; the list the tab asks for as it comes back into view is not.
  let letRun = () => {};
  const held = new Promise<void>((resolve) => { letRun = resolve; });
  let lists = 0;
  await page.route('**/scenarios/mine', async (route) => {
    lists += 1;
    if (lists === 1) await held;
    await route.continue();
  });
  const asked = page.waitForRequest(isCompile);
  await runKey(page).click();
  await expect.poll(() => lists).toBe(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(preparedLine(page)).toHaveCount(0);
  letRun();
  expect((await asked).postDataJSON().seedText).toBe('The harbour floods every spring.');
  await expect(page).toHaveURL(new RegExp(`/sim\\?tab=quickstart(&pick=${id})?$`), { timeout: 30_000 });
  await other.close();
  await forget(page, id);
});

test('a list that answers after the Id field has moved on leaves the link of the id in hand alone', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const first = `late-list-one-${attemptOf(testInfo)}`;
  const second = `late-list-two-${attemptOf(testInfo)}`;
  await openTitled(page, `Late List One ${attemptOf(testInfo)}`, first);
  await runPrepares(page, first);
  await openTitled(page, `Late List Two ${attemptOf(testInfo)}`, second);
  await runPrepares(page, second);
  let read = 0;
  page.on('response', (response) => { if (new URL(response.url()).pathname === '/scenarios/mine') read += 1; });
  await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${second}`);
  await expect(preparedLine(page)).toBeVisible();
  const noLink = page.getByText('A link works once Run has prepared this scenario.');
  // The two lists the page asks for as it opens, the draft's and the preparation's, are read before the test holds one back.
  await expect.poll(() => read).toBeGreaterThanOrEqual(2);

  let letAnswer = () => {};
  const held = new Promise<void>((resolve) => { letAnswer = resolve; });
  let lists = 0;
  await page.route('**/scenarios/mine', async (route) => {
    lists += 1;
    const late = lists === 1;
    const answer = await route.fetch();
    if (late) await held;
    await route.fulfill({ response: answer });
    if (late) lists = 100;
  });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => lists).toBe(1);
  // The Id field takes the first scenario's id, whose preparation the server holds too.
  await field(page, 'Id').fill(first);
  await expect.poll(() => lists).toBe(2);
  await expect(noLink).toHaveCount(0);
  letAnswer();
  await expect.poll(() => lists).toBe(100);
  // Two frames: the late answer has been read by now.
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 300)));
  await expect(noLink).toHaveCount(0);
  await forget(page, first, second);
});

test('a file edited while Run checks the server is neither saved nor prepared in two versions', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const id = `edited-meanwhile-${attemptOf(testInfo)}`;
  await openTitled(page, `Edited Meanwhile ${attemptOf(testInfo)}`, id);
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && ['/scenario/store', '/compile'].includes(new URL(request.url()).pathname)) asked.push(new URL(request.url()).pathname);
  });
  // The server's word on the id is held back while the file changes.
  let letAnswer = () => {};
  const held = new Promise<void>((resolve) => { letAnswer = resolve; });
  const lookup = (url: URL) => url.pathname === '/scenario/source' && url.searchParams.get('id') === id && url.searchParams.get('shipped') === '1';
  await page.route(lookup, async (route) => {
    await held;
    await route.continue();
  });
  const checking = page.waitForRequest(request => lookup(new URL(request.url())));
  await runKey(page).click();
  await checking;
  await field(page, 'One-line summary').fill('Written while Run was checking.');
  await expect(problems(page).getByRole('status')).toHaveText('No problems');
  letAnswer();
  await expect(page.getByText('The scenario changed while Run checked it, so nothing was saved or prepared. Press Run again.')).toBeVisible();
  expect(asked).toEqual([]);

  // Pressed again, Run saves and prepares the one version now on screen.
  const stored = page.waitForRequest(request => new URL(request.url()).pathname === '/scenario/store' && request.method() === 'POST');
  const compiled = await runPrepares(page, id);
  const saved = (await stored).postDataJSON();
  expect(saved.scenario.labels.summary).toBe('Written while Run was checking.');
  expect(compiled.scenario).toEqual(saved.scenario);
  expect(asked).toEqual(['/scenario/store', '/compile']);
  await forget(page, id);
});

test('the preparation that used the day\'s last search on the visitor\'s own key is still the one prepared', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const id = `last-search-${attemptOf(testInfo)}`;
  // The hosted demo's limits, as it says them: one search left until this preparation runs, then none until tomorrow.
  let remaining = 1;
  await page.addInitScript(() => sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-test"}'));
  await page.route('**/admin-config', async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ json: { ...await answer.json(), compile: { maxSearches: 5 } } });
  });
  /** True once Studio has been told that no search is left. */
  let studioToldNone = false;
  await page.route('**/rate-limit', async (route) => {
    const resetAt = Date.now() + 3_600_000;
    const inStudio = route.request().frame().url().includes('tab=studio');
    await route.fulfill({ json: { allowed: true, remaining: 3, limit: 3, resetAt, compile: { remaining, limit: 5, resetAt } } });
    if (remaining === 0 && inStudio) studioToldNone = true;
  });
  page.on('request', (request) => { if (isCompile(request)) remaining = 0; });
  await openTitled(page, `Last Search ${attemptOf(testInfo)}`, id);
  await openGround(page);
  await briefField(page).fill('The harbour floods every spring.');
  await ground(page).getByRole('checkbox', { name: 'Search the web' }).check();
  expect(await runPrepares(page, id)).toMatchObject({ webSearch: true, seedText: 'The harbour floods every spring.' });

  studioToldNone = false;
  await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  await expect.poll(() => studioToldNone).toBe(true);
  await expect(preparedLine(page)).toBeVisible();
  const compiles: string[] = [];
  page.on('request', (request) => { if (isCompile(request)) compiles.push(request.url()); });
  await runKey(page).click();
  await expect(page).toHaveURL(new RegExp(`/sim\\?tab=quickstart(&pick=${id})?$`), { timeout: 30_000 });
  expect(compiles, 'the unchanged version is opened, not prepared again').toEqual([]);
  await forget(page, id);
});

test('a version prepared with its search left out is prepared again at a press just past the count\'s reset', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const id = `search-resets-${attemptOf(testInfo)}`;
  const resetAt = Date.now() + 3_600_000;
  await page.addInitScript(() => sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-test"}'));
  await page.route('**/admin-config', async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ json: { ...await answer.json(), compile: { maxSearches: 5 } } });
  });
  await page.route('**/rate-limit', route => route.fulfill({
    json: { allowed: true, remaining: 3, limit: 3, resetAt, compile: { remaining: 0, limit: 5, resetAt } },
  }));
  // The hosted demo's word for a preparation whose search it left out: the day's count was used.
  await page.route('**/compile', async (route) => {
    const answer = await route.fetch();
    const text = (await answer.text()).replace(/(event: complete\ndata: \{)/, '$1"searchSkipped":true,');
    await route.fulfill({ response: answer, body: text });
  });
  await openTitled(page, `Search Resets ${attemptOf(testInfo)}`, id);
  await openGround(page);
  await briefField(page).fill('The harbour floods every spring.');
  await ground(page).getByRole('checkbox', { name: 'Search the web' }).check();
  await runPrepares(page, id);
  await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
  // No search is to be had, so the version made without one is the one prepared.
  await expect(preparedLine(page)).toBeVisible();
  // The clock passes the reset between two draws of the page.
  await page.evaluate((ahead) => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + ahead;
  }, 3_700_000);
  expect(await runPrepares(page, id)).toMatchObject({ webSearch: true });
  await forget(page, id);
});

test('the Title takes eighty characters and stops, an emoji counted as one, and what stood there stays', async ({ page }) => {
  await page.goto(studio);
  await startRow(page, 'Template').click();
  const title = field(page, 'Title');
  const rocket = '\u{1F680}';
  const titleInJson = async () => JSON.parse(await jsonField(page).inputValue()).labels.name as string;
  await title.fill('');
  await title.focus();
  for (let i = 0; i < 4; i += 1) await page.keyboard.insertText(rocket.repeat(20));
  await expect(title).toHaveValue(rocket.repeat(80));
  await expect(formPane(page).getByText('80 characters at most.', { exact: true })).toBeVisible();
  await page.keyboard.insertText(rocket);
  await page.keyboard.type('x');
  await expect(title).toHaveValue(rocket.repeat(80));
  await expect(problems(page).getByRole('status')).toHaveText('No problems');
  expect(await titleInJson()).toBe(rocket.repeat(80));

  // A paste longer than the room left is cut where it was put, and the caret stays there.
  await title.fill('startend');
  await title.evaluate((el: HTMLInputElement) => el.setSelectionRange(5, 5));
  await page.keyboard.insertText('m'.repeat(100));
  await expect(title).toHaveValue(`start${'m'.repeat(72)}end`);
  expect(await title.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(77);
  await page.keyboard.type('z');
  await expect(title).toHaveValue(`start${'m'.repeat(72)}end`);
  expect(await title.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(77);
  // At the limit it can still be shortened and typed into again.
  await page.keyboard.press('Backspace');
  await page.keyboard.type('z');
  await expect(title).toHaveValue(`start${'m'.repeat(71)}zend`);
});

for (const width of [390, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test.describe(`Studio Author at ${width} px in the ${look} look`, () => {
      test.use({ viewport: { width, height: 900 }, colorScheme: look, reducedMotion: 'reduce' });

      test('shows the start: the heading with Choose a file in its row, the Start from list and the files line', async ({ page }) => {
        await page.goto(studio);
        const main = page.getByRole('main', { name: 'Studio', exact: true });
        const box = area(page);
        const title = box.getByRole('heading', { name: heading, level: 2, exact: true });
        const line = box.getByText(lead, { exact: true });
        const key = box.getByRole('button', { name: 'Choose a file', exact: true });
        await expect(title).toBeVisible();
        await expect(line).toBeVisible();
        await expect(main.getByRole('tab', { name: 'Author' })).toHaveAttribute('aria-selected', 'true');
        await expect(main.getByRole('tab', { name: 'Branches' })).toBeVisible();
        await expect(main.getByRole('region', { name: 'How to author a RunArtifact JSON' })).toHaveCount(0);
        await expect(main.getByRole('link', { name: /Open Settings|Read the cookbook|Browse example scenarios/i })).toHaveCount(0);
        await expect(box.locator('input[type="file"]')).toHaveAttribute('accept', '.json');

        // Blank, Template and the eight built-ins by name, in the list's order.
        const options = startList(page).getByRole('option');
        await expect(options).toHaveCount(10);
        await expect(options.locator('span:first-child')).toHaveText(['Blank', 'Template', ...BUILTIN_NAMES]);
        await expect(startRow(page, 'Blank')).toContainText('The parts every scenario needs, empty.');
        await expect(startRow(page, 'Template')).toContainText('A small scenario that runs as it is: 2 departments, 2 measures, 6 turns.');
        await expect(startList(page).getByText('Built-in scenarios', { exact: true })).toBeVisible();
        await expect(startList(page).getByText('Each opens as your copy.', { exact: true })).toBeVisible();
        // Each built-in's summary and figures come from its own file.
        await expect(startRow(page, 'Mars Genesis')).toContainText('Two leaders decide how a Mars colony uses its people and supplies.');
        await expect(startRow(page, 'Mars Genesis')).toContainText('100 people · 5 departments · 6 turns');
        await expect(startRow(page, 'T2D + GLP-1 Care')).toContainText('1 person · 5 departments · 6 turns');
        await expect(startRow(page, 'First Week With a Tool')).toContainText('Two fictional product leads follow one new user through a first week with a tool.');
        await expect(startRow(page, 'First Week With a Tool')).toContainText('1 person · 5 departments · 4 turns');
        await expect(startRow(page, 'Mars Genesis')).toHaveAccessibleName('Mars Genesis. Two leaders decide how a Mars colony uses its people and supplies. 100 people, 5 departments, 6 turns');
        const files = page.getByRole('complementary', { name: 'Files this tab opens', exact: true });
        await expect(files).toContainText('Scenario · opens here to edit');
        await expect(files).toContainText('Saved run · opens on Watch');
        await expect(files).toContainText('Bundle of runs · up to 50 runs, 10 MB · opens in Studio');
        await expect(files).toContainText('A file is read in this page.');

        expect((await lookOf(page)).scheme).toBe(look);
        const light = look === 'light';
        await expect(line).toHaveCSS('color', light ? 'rgb(26, 18, 8)' : 'rgb(245, 240, 228)');
        await expect(line).toHaveCSS('font-size', '18px');
        const [body] = await measureText(page, line, { unroundedContrast: true });
        expect(body?.ratio).toBeGreaterThanOrEqual(12);
        const second = startRow(page, 'Blank').locator('span').nth(1);
        await expect(second).toHaveCSS('font-size', '15px');
        const [quiet] = await measureText(page, second, { unroundedContrast: true });
        expect(quiet?.ratio).toBeGreaterThanOrEqual(7);
        // The heading and Choose a file share one row; every row is one target 64 px tall or taller.
        const [titleBox, target] = [(await title.boundingBox())!, (await key.boundingBox())!];
        expect(target.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
        expect(target.width).toBeGreaterThanOrEqual(132);
        expect(target.y).toBeLessThan(titleBox.y + titleBox.height);
        expect(target.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width - 1);
        for (const name of ['Blank', 'Mars Genesis', 'T2D + GLP-1 Care']) {
          expect((await startRow(page, name).boundingBox())!.height, name).toBeGreaterThanOrEqual(64);
        }
        const header = (await page.locator('#root .sh-bar[data-measured]').boundingBox())!;
        const content = (await page.locator('#tabpanel-studio').boundingBox())!;
        expect(content.x).toBeGreaterThanOrEqual(header.x - 1);
        expect(content.x + content.width).toBeLessThanOrEqual(header.x + header.width + 1);
        const overflowing = await page.locator('html, body, #root, main, #tabpanel-studio')
          .evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth).map(el => el.tagName));
        expect(overflowing).toEqual([]);

        // While a file is held over the tab it carries a dashed edge in the accent and one sentence.
        await expect(box).toHaveCSS('border-top-style', 'dashed');
        const before = await box.boundingBox();
        const transfer = await page.evaluateHandle(() => {
          const data = new DataTransfer();
          data.items.add(new File(['{}'], 'drag.json', { type: 'application/json' }));
          return data;
        });
        await box.dispatchEvent('dragover', { dataTransfer: transfer });
        await expect(box.getByText('Drop to open.', { exact: true })).toBeVisible();
        await expect(box).toHaveCSS('border-top-color', light ? 'rgb(107, 71, 0)' : 'rgb(232, 180, 74)');
        expect(await box.boundingBox()).toEqual(before);
        await transfer.dispose();
      });

      test('a starting row opens in the creator: Template with no problem, Blank with each part to fill, a built-in as a copy', async ({ page }) => {
        await page.goto(studio);
        // Template, by the keyboard: the list is one tab stop, the arrows move and Enter opens.
        await startList(page).focus();
        await startList(page).press('ArrowDown');
        await startList(page).press('Enter');
        await expect(creator(page).getByRole('heading', { name: 'My scenario', level: 2, exact: true })).toBeVisible();
        await showJson(page);
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        expect(JSON.parse(await jsonField(page).inputValue())).toEqual(JSON.parse(templateText));
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();

        // Blank: the problems list names each part a scenario needs, the title first, in the file's order.
        await startRow(page, 'Blank').click();
        await showJson(page);
        await expect(problems(page).getByRole('status')).toHaveText('6 problems');
        await expect(problemRows(page).locator('span:first-child')).toHaveText([
          'Title (line 4): a scenario needs one',
          'Turns (line 7): a scenario needs one',
          'People at the start (line 8): a scenario needs one',
          'Starts at (line 9): a scenario needs one',
          'Departments (line 11): 2 departments at least',
          'Measures (line 13): 2 measures at least',
        ]);
        expect((await jsonField(page).inputValue()).split('\n')).toHaveLength(24);
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();

        // Mars Genesis opens as the visitor's copy: the file key for key, under an id and a title of its own.
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await showJson(page);
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        const copy = JSON.parse(await jsonField(page).inputValue());
        const mars = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));
        expect(copy.id).toBe('mars-genesis-copy');
        expect({ ...copy, id: mars.id, labels: { ...copy.labels, name: mars.labels.name } }).toEqual(mars);
        expect(copy.knowledgeRef).toBe('mars-knowledge.json');
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();

        // The file itself, chosen, opens as a copy too. This browser keeps the first copy, so the second takes the next free id.
        await choose(page, jsonFile('mars.json', readFileSync(new URL('../../scenarios/mars.json', import.meta.url))));
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await showJson(page);
        expect(JSON.parse(await jsonField(page).inputValue()).id).toBe('mars-genesis-copy-2');
      });

      test('a built-in whose file does not load says so in its row, and the next press opens it', async ({ page }) => {
        let failing = true;
        await page.route(url => url.pathname === '/scenario/source', route => (failing ? route.fulfill({ status: 500, json: { error: 'down' } }) : route.continue()));
        await page.goto(studio);
        // The rows' words are the page's own: they stand whole whatever the server answers.
        await expect(startRow(page, 'Mars Genesis')).toContainText('100 people · 5 departments · 6 turns');
        await expect(startRow(page, 'Template')).toContainText('A small scenario that runs as it is');
        const lunar = startRow(page, 'Lunar Outpost');
        const { height } = (await lunar.boundingBox())!;
        await lunar.click();
        await expect(lunar).toContainText('Lunar Outpost did not open. Try again.');
        expect((await lunar.boundingBox())!.height, 'the row keeps its height').toBe(height);
        await expect(area(page).getByRole('status').filter({ hasText: 'Lunar Outpost did not open. Try again.' })).toHaveCount(1);
        failing = false;
        await lunar.click();
        await expect(creator(page).getByRole('heading', { name: 'Lunar Outpost copy', level: 2, exact: true })).toBeVisible();
      });

      test('the JSON pane numbers its lines, says where the caret is, formats and copies', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.goto(studio);
        await startRow(page, 'Template').click();
        await showJson(page);
        const pane = page.getByTestId('json-pane');
        const shown = JSON.stringify(JSON.parse(templateText), null, 2);
        await expect(jsonField(page)).toHaveValue(shown);
        const lineCount = shown.split('\n').length;
        await expect(pane.locator('[data-line]')).toHaveCount(lineCount);
        await expect(pane.locator(`[data-line="${lineCount}"]`)).toContainText(String(lineCount));
        // Keys in the quiet tone, values in the ink: no hue.
        const light = look === 'light';
        const idLine = pane.locator('[data-line="2"]');
        await expect(idLine.locator('span', { hasText: '"id"' }).last()).toHaveCSS('color', light ? 'rgb(74, 62, 44)' : 'rgb(216, 204, 176)');
        await expect(idLine.locator('span', { hasText: '"my-scenario"' }).last()).toHaveCSS('color', light ? 'rgb(26, 18, 8)' : 'rgb(245, 240, 228)');
        // The foot row: the caret's place, the size against the most, Format and Copy.
        const foot = pane.getByTestId('json-foot');
        await jsonField(page).focus();
        await caretTo(page, 0);
        await expect(foot).toContainText('Line 1, column 1');
        await expect(pane.getByText('Press Escape, then Tab, to leave the JSON.', { exact: true })).toBeVisible();
        if (width >= 600) {
          await expect(foot).toContainText(/\d+(\.\d)? KB of 256 KB/);
          const [place, format, copy] = [foot.getByText(/^Line 1, column 1$/), foot.getByRole('button', { name: 'Format', exact: true }), foot.getByRole('button', { name: 'Copy', exact: true })];
          const boxes = [(await place.boundingBox())!, (await format.boundingBox())!, (await copy.boundingBox())!];
          expect(Math.abs((boxes[0].y + boxes[0].height / 2) - (boxes[1].y + boxes[1].height / 2))).toBeLessThan(12);
          expect(boxes[1].height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
          expect(boxes[1].width).toBeGreaterThanOrEqual(72);
          expect(boxes[2].width).toBeGreaterThanOrEqual(72);

          // Tab indents two spaces; Escape, then Tab, moves on to Format.
          await jsonField(page).press('Tab');
          await expect(jsonField(page)).toHaveValue('  ' + shown);
          await jsonField(page).press('Escape');
          await jsonField(page).press('Tab');
          await expect(format).toBeFocused();

          // Format re-indents the text to two spaces a level.
          await format.click();
          await expect(jsonField(page)).toHaveValue(shown);
          await jsonField(page).fill(JSON.stringify(JSON.parse(templateText)));
          await format.click();
          await expect(jsonField(page)).toHaveValue(shown);

          // Copy puts the whole text on the clipboard and says so.
          await copy.click();
          await expect(foot.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
          expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);

          // Text that does not parse: its place stands first in the foot row and Format is inactive with its reason.
          await jsonField(page).fill(shown.replace(/\}\s*$/, ''));
          await expect(foot).toContainText(/Syntax problem at line \d+, column \d+/);
          await expect(format).toHaveAttribute('aria-disabled', 'true');
          await expect(foot).toContainText('Fix the syntax problem to format.');
        } else {
          // On a phone the foot row holds the caret's place and More.
          const more = foot.getByRole('button', { name: 'More', exact: true });
          expect((await more.boundingBox())!.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
          await more.click();
          const menu = page.getByRole('menu', { name: 'More for the JSON', exact: true });
          await expect(menu).toContainText(/\d+(\.\d)? KB of 256 KB/);
          await expect(menu.getByRole('menuitem', { name: 'Format', exact: true })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(menu).toBeHidden();
          await more.click();
          await menu.getByRole('menuitem', { name: 'Copy', exact: true }).click();
          expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
        }

        // A problem's line carries the glyph in the gutter and a wavy line under its value.
        await jsonField(page).fill(turnsTooMany);
        const turnsLine = lineHolding(turnsTooMany, '"defaultTurns": 101');
        const faulty = pane.locator(`[data-line="${turnsLine}"]`);
        await expect(faulty).toHaveAttribute('data-fault', 'true');
        await expect(faulty).toContainText('⚠');
        const value = faulty.locator('[data-fault]', { hasText: '101' });
        await expect(value).toHaveText('101');
        await expect(value).toHaveCSS('text-decoration-style', 'wavy');
        const overflowing = await page.locator('html, body, #root, main, #tabpanel-studio')
          .evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth).map(el => el.tagName));
        expect(overflowing).toEqual([]);
      });

      test('opens a run saved from Watch and focuses its heading', async ({ page }, testInfo) => {
        await page.goto(SERVERS.replay + studio);
        await openTab(page, 'library');
        await openRun(page, /Mars Genesis, Aria Chen/);
        await runPanel(page).getByRole('link', { name: 'Watch', exact: true }).click();
        const watch = page.getByRole('main', { name: 'Watch', exact: true });
        await expect(watch).toBeVisible();
        await expect(page.getByRole('region', { name: 'Run status', exact: true })
          .getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();
        await page.getByRole('button', { name: 'Open run actions menu', exact: true }).click();
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('menuitem', { name: 'Save', exact: true }).click(),
        ]);
        const runFile = testInfo.outputPath(download.suggestedFilename());
        await download.saveAs(runFile);

        await openTab(page, 'studio');
        await choose(page, runFile);
        await expect(fileStatus(page)).toHaveText('Opening the run on Watch…');
        const preview = page.getByRole('dialog', { name: 'Load simulation' });
        await preview.getByRole('button', { name: confirmLoad }).click();
        await expect(preview).toBeHidden();
        await expect(watch.getByRole('heading', { name: 'Watch', level: 1, exact: true })).toBeFocused();
        await expect(page.getByRole('region', { name: 'Run status', exact: true })
          .getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();
      });

      test('opens a bundle of 12 runs in Studio and focuses its loaded bar', async ({ page }) => {
        await page.goto(studio);
        await choose(page, bundle(12));
        const loaded = page.getByRole('region', { name: 'Loaded file', exact: true });
        await expect(loaded).toBeFocused();
        await expect(loaded.getByRole('status')).toHaveText('Opening the bundle of 12 runs in Studio…');
        await expect(loaded).toContainText('bundle-12.json · bundle of 12');
        await expect(page.getByRole('button', { name: 'Promote bundle (12)' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Compare bundle' })).toBeVisible();
        const author = page.getByRole('tab', { name: 'Author', exact: true });
        const branches = page.getByRole('tab', { name: 'Branches', exact: true });
        await author.press('ArrowRight');
        await expect(branches).toBeFocused();
        await branches.press('ArrowLeft');
        await expect(author).toBeFocused();
      });

      test('names each refusal and lets the visitor pick again', async ({ page }) => {
        await page.goto(studio);
        const cases = [
          [jsonFile('notes.json', Buffer.from('These are notes.')), 'notes.json is not JSON: line 1, column 1.'],
          [jsonFile('notes-object.json', Buffer.from(JSON.stringify({ title: 'Notes', lines: ['one', 'two'] }))), 'notes-object.json is not a scenario, a saved run or a bundle: it holds no id, no events and no runs. It holds title and lines.'],
          [jsonFile('labels-only.json', Buffer.from(JSON.stringify({ labels: { name: 'Only labels' } }))), 'labels-only.json is not a scenario, a saved run or a bundle: it holds no id, no events and no runs. It holds labels.'],
          [jsonFile('empty-bundle.json', Buffer.from(JSON.stringify({ bundleId: 'empty', artifacts: [] }))), 'empty-bundle.json is a bundle Studio cannot open. Bundle is empty.'],
          [bundle(64), 'A bundle holds 50 runs at most; this one holds 64.'],
          [padTo14MB(bundle(12)), 'This file is 14 MB; the most is 10 MB.'],
        ] as const;
        for (const [index, [file, reason]] of cases.entries()) {
          await choose(page, file, index === 0 ? 'Choose a file' : 'Choose another file');
          await expect(fileStatus(page)).toHaveText(`⚠ ${reason}`);
          await expect(area(page).getByRole('button', { name: 'Choose another file', exact: true })).toBeEnabled();
        }
        // A saved run that Watch's reader refuses shows the reason alone, with no kind line.
        await choose(page, jsonFile('newer-run.json', Buffer.from(JSON.stringify({ schemaVersion: 999, events: [{ type: 'turn_start', data: {} }] }))), 'Choose another file');
        await expect(fileStatus(page)).toContainText('This file was saved under schema v999');
        await expect(page.getByTestId('kind-line')).toHaveCount(0);
        await choose(page, bundle(12), 'Choose another file');
        await expect(page.getByRole('button', { name: 'Promote bundle (12)' })).toBeVisible();
      });

      test('a scenario whose kinds of event carry a type opens in the creator, and its edits wait while Branches is shown', async ({ page }) => {
        await page.goto(studio);
        const typed = JSON.parse(templateText) as { events: Array<Record<string, unknown>> };
        typed.events = typed.events.map(event => ({ ...event, type: 'crisis' }));
        const text = JSON.stringify(typed, null, 2);
        await choose(page, jsonFile('typed-events.json', Buffer.from(text)));
        await expect(creator(page)).toBeFocused();
        await showJson(page);
        await expect(jsonField(page)).toHaveValue(text);
        const edited = text.replace('"defaultTurns": 6', '"defaultTurns": 7');
        expect(edited).not.toBe(text);
        await jsonField(page).fill(edited);
        await page.getByRole('tab', { name: 'Branches', exact: true }).click();
        await expect(creator(page)).toBeHidden();
        await page.getByRole('tab', { name: 'Author', exact: true }).click();
        await expect(jsonField(page)).toHaveValue(edited);
      });

      test('a scenario file opens in the creator and is checked as it is typed', async ({ page }) => {
        await page.goto(studio);
        await choose(page, jsonFile('my-scenario.json', Buffer.from(templateText)));
        await expect(creator(page)).toBeFocused();
        await expect(creator(page).getByRole('heading', { name: 'My scenario', level: 2, exact: true })).toBeVisible();
        await showJson(page);
        await expect(jsonField(page)).toHaveValue(templateText);
        const status = problems(page).getByRole('status');
        await expect(status).toHaveText('No problems');
        await expect(problems(page).getByText(checkedAgainst, { exact: true })).toBeVisible();
        await expect(problemRows(page)).toHaveCount(0);
        await expect(jsonField(page)).toHaveAttribute('aria-invalid', 'false');

        // Turns set to 101: within a second one row names the field, its line and its rule over the line quoted.
        await jsonField(page).fill(turnsTooMany);
        const turnsLine = lineHolding(turnsTooMany, '"defaultTurns": 101');
        await expect(status).toHaveText('1 problem', { timeout: 1_000 });
        await expect(problemRows(page)).toHaveCount(1);
        await expect(problemRows(page).first()).toHaveAccessibleName(`Turns, line ${turnsLine}, at most 100`);
        await expect(problemRows(page).first()).toContainText(`Turns (line ${turnsLine}): at most 100`);
        await expect(problemRows(page).first().locator('code')).toHaveText('"defaultTurns": 101,');
        await expect(jsonField(page)).toHaveAttribute('aria-invalid', 'true');
        await expect(creator(page).getByRole('link', { name: '1 problem' })).toBeVisible();

        // The second department's id removed: a second row, in the file's order.
        const two = twoProblems();
        await jsonField(page).fill(two.text);
        await expect(status).toHaveText('2 problems', { timeout: 1_000 });
        const departmentLine = lineHolding(two.text, `"label": ${JSON.stringify(two.label)}`);
        await expect(problemRows(page).nth(1)).toContainText(`Departments (line ${departmentLine}): the second department has no id`);
        await expect(problemRows(page).nth(1).locator('code')).toHaveText(`"label": ${JSON.stringify(two.label)},`);

        // A press on the second row puts the caret on its line.
        await problemRows(page).nth(1).click();
        await expect(jsonField(page)).toBeFocused();
        const lineStart = two.text.split('\n').slice(0, departmentLine - 1).join('\n').length + 1;
        expect(await jsonField(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(lineStart);
        await expect(problemRows(page).nth(1)).toHaveAttribute('data-in-hand', 'true');

        // The list is one tab stop: the arrow keys move and Enter goes to the line.
        const list = page.getByRole('listbox', { name: 'Problems', exact: true });
        await list.focus();
        await list.press('Home');
        await list.press('Enter');
        await expect(jsonField(page)).toBeFocused();
        const turnsStart = two.text.split('\n').slice(0, lineHolding(two.text, '"defaultTurns": 101') - 1).join('\n').length + 1;
        expect(await jsonField(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(turnsStart);

        // Text that does not parse is one row with its line and column.
        await jsonField(page).fill(two.text.replace(/\}\s*$/, ''));
        await expect(status).toHaveText('1 problem', { timeout: 1_000 });
        await expect(problemRows(page).first()).toContainText(/^Line \d+, column \d+: a comma or a closing brace belongs here/);

        // Every problem fixed: the list says so again.
        await jsonField(page).fill(templateText);
        await expect(status).toHaveText('No problems', { timeout: 1_000 });
        await expect(problemRows(page)).toHaveCount(0);

        // All scenarios leaves the creator for the start.
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();
        await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
      });

      test('the creator reads at the screen\'s sizes and holds its width', async ({ page }) => {
        await page.goto(studio);
        const two = twoProblems();
        await choose(page, jsonFile('two-problems.json', Buffer.from(two.text)));
        await showJson(page);
        await expect(problems(page).getByRole('status')).toHaveText('2 problems');
        const light = look === 'light';
        const row = problemRows(page).first();
        const sentence = row.locator('span').first();
        await expect(sentence).toHaveCSS('font-size', '18px');
        await expect(sentence).toHaveCSS('color', light ? 'rgb(26, 18, 8)' : 'rgb(245, 240, 228)');
        const [body] = await measureText(page, sentence, { unroundedContrast: true });
        expect(body?.ratio).toBeGreaterThanOrEqual(12);
        const quote = row.locator('code');
        await expect(quote).toHaveCSS('font-size', '15px');
        await expect(quote).toHaveCSS('font-family', /JetBrains Mono/);
        const [quoted] = await measureText(page, quote, { unroundedContrast: true });
        expect(quoted?.ratio).toBeGreaterThanOrEqual(12);
        const quiet = problems(page).getByText(checkedAgainst, { exact: true });
        await expect(quiet).toHaveCSS('font-size', '15px');
        const [quietText] = await measureText(page, quiet, { unroundedContrast: true });
        expect(quietText?.ratio).toBeGreaterThanOrEqual(7);
        await expect(jsonField(page)).toHaveCSS('font-size', '15px');
        await expect(jsonField(page)).toHaveCSS('font-family', /JetBrains Mono/);
        // The text field and the drawn copy of its lines wrap alike: the field's text is as tall as the drawn lines.
        const heights = await page.getByTestId('json-pane').evaluate((pane) => {
          const field = pane.querySelector('textarea')!;
          const drawn = pane.querySelector('[data-drawn]')!;
          return { field: field.scrollHeight, drawn: (drawn as HTMLElement).offsetHeight };
        });
        expect(Math.abs(heights.field - heights.drawn)).toBeLessThanOrEqual(2);
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(64);
        const back = creator(page).getByRole('button', { name: 'All scenarios' });
        expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
        // The head is one row: the key and the title share it.
        const title = creator(page).getByRole('heading', { level: 2 });
        const [backBox, titleBox] = [(await back.boundingBox())!, (await title.boundingBox())!];
        expect(titleBox.x).toBeGreaterThanOrEqual(backBox.x + backBox.width);
        expect(titleBox.y).toBeLessThan(backBox.y + backBox.height);
        // On a phone the list stands first while a problem stands, under a heading that opens and shuts it.
        const [listBox, fieldBox] = [(await problems(page).boundingBox())!, (await page.getByTestId('json-pane').boundingBox())!];
        if (width < 600) {
          expect(listBox.y).toBeLessThan(fieldBox.y);
          const hide = problems(page).getByRole('button', { name: 'Hide the problems', exact: true });
          expect((await hide.boundingBox())!.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
          await hide.click();
          await expect(problemRows(page)).toHaveCount(0);
          await expect(problems(page).getByRole('status')).toHaveText('2 problems');
          await problems(page).getByRole('button', { name: 'Show the problems', exact: true }).click();
          await expect(problemRows(page)).toHaveCount(2);
        } else {
          expect(listBox.y).toBeGreaterThan(fieldBox.y);
        }
        const overflowing = await page.locator('html, body, #root, main, #tabpanel-studio')
          .evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth).map(el => el.tagName));
        expect(overflowing).toEqual([]);
      });

      test('the form holds the scenario in a run\'s order, and a field rewrites its own line of the JSON', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        // Six sections, in the order a run meets them.
        await expect(formPane(page).locator('section[data-section]')).toHaveCount(6);
        expect(await formPane(page).locator('section[data-section]').evaluateAll(parts => parts.map(part => part.getAttribute('data-section'))))
          .toEqual(['Basics', 'Setting', 'People', 'Leaders', 'Measures', 'Events and turns']);
        // Below 600 px the first section is open and the rest are shut.
        if (width < 600) {
          await expect(section(page, 'Basics')).toHaveAttribute('aria-expanded', 'true');
          await expect(section(page, 'Measures')).toHaveAttribute('aria-expanded', 'false');
          for (const name of ['People', 'Leaders', 'Measures', 'Events and turns']) await section(page, name).click();
        }
        await expect(section(page, 'Measures')).toContainText('Measures · 8');
        await expect(section(page, 'Leaders')).toContainText('Leaders · 2');
        await expect(formPane(page).getByRole('heading', { name: 'Departments · 5', level: 4, exact: true })).toBeVisible();
        await expect(field(page, 'Title')).toHaveValue('Mars Genesis copy');
        await expect(field(page, 'Id')).toHaveValue('mars-genesis-copy');
        await expect(field(page, 'People at the start')).toHaveValue('100');
        await expect(field(page, 'Turns')).toHaveValue('6');
        await expect(field(page, 'Seed')).toHaveValue('950');
        await expect(field(page, 'Title')).toHaveCSS('font-size', '18px');
        expect((await field(page, 'Title').boundingBox())!.height).toBeGreaterThanOrEqual(48);
        expect((await section(page, 'Basics').boundingBox())!.height).toBeGreaterThanOrEqual(48);

        // The id follows the title until it is changed by hand; only those two lines of the file change.
        const mars = JSON.stringify({ ...JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8')) }, null, 2).split('\n');
        await field(page, 'Title').fill('Harbour Evacuation');
        await expect(field(page, 'Id')).toHaveValue('harbour-evacuation');
        await showJson(page);
        const afterTitle = await jsonLines(page);
        expect(afterTitle).toHaveLength(mars.length);
        const changed = afterTitle.flatMap((line, index) => (line === mars[index] ? [] : [line.trim()]));
        expect(changed).toEqual(['"id": "harbour-evacuation",', '"name": "Harbour Evacuation",']);
        if (width < 1100) await viewTab(page, 'Form').click();
        await field(page, 'Id').fill('harbour-two');
        await field(page, 'Title').fill('Harbour Evacuation, second');
        await expect(field(page, 'Id')).toHaveValue('harbour-two');

        // A value out of its range says so under its field, in its section's heading and in the list.
        await field(page, 'Turns').fill('101');
        await expect(field(page, 'Turns')).toHaveAttribute('aria-invalid', 'true');
        await expect(formPane(page).getByText('At most 100.')).toBeVisible();
        await expect(section(page, 'Events and turns')).toContainText('1 problem');
        await expect(creator(page).getByRole('link', { name: '1 problem' })).toBeVisible();
        await field(page, 'Turns').fill('6');
        await expect(field(page, 'Turns')).toHaveAttribute('aria-invalid', 'false');

        // A number may be typed from its point, and an optional number emptied leaves the file with no problem.
        if (width < 600) await section(page, 'Setting').click();
        await field(page, 'Each turn covers').fill('.5');
        await field(page, 'Seed').fill('');
        await field(page, 'Title').focus();
        await expect(field(page, 'Each turn covers')).toHaveValue('0.5');
        await expect(field(page, 'Seed')).toHaveValue('');
        await showJson(page);
        const numbers = JSON.parse(await jsonField(page).inputValue());
        expect(numbers.setup.defaultTimePerTurn).toBe(0.5);
        expect(Object.hasOwn(numbers.setup, 'defaultSeed')).toBe(false);
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        if (width < 1100) await viewTab(page, 'Form').click();

        // One history for both panes: the system's undo in the JSON takes back a change made in the form.
        if (width >= 1100) {
          await page.waitForTimeout(700);
          await field(page, 'People at the start').fill('120');
          await expect(jsonField(page)).toHaveValue(/"defaultPopulation": 120,/);
          await page.waitForTimeout(700);
          await jsonField(page).focus();
          await jsonField(page).press('ControlOrMeta+z');
          await expect(field(page, 'People at the start')).toHaveValue('100');
          await expect(jsonField(page)).toHaveValue(/"defaultPopulation": 100,/);
          await expect(field(page, 'Turns')).toHaveValue('6');
          await jsonField(page).press('ControlOrMeta+Shift+z');
          await expect(field(page, 'People at the start')).toHaveValue('120');
          await jsonField(page).press('ControlOrMeta+z');
          await expect(field(page, 'People at the start')).toHaveValue('100');
        }

        // Better when writes the direction on the measure's score entry; People need it to live on its world entry.
        const morale = formPane(page).getByRole('listitem').filter({ has: page.getByRole('radiogroup', { name: 'Better when, Morale', exact: true }) });
        await expect(morale.getByRole('radio', { name: 'Higher', exact: true })).toBeChecked();
        await morale.getByRole('radio', { name: 'Lower', exact: true }).check({ force: true });
        await morale.getByRole('button', { name: 'More for Morale', exact: true }).click();
        await page.getByRole('menu', { name: 'More for Morale', exact: true }).getByRole('checkbox', { name: 'People need it to live' }).check();
        await page.keyboard.press('Escape');
        await showJson(page);
        const written = JSON.parse(await jsonField(page).inputValue());
        expect(written.metrics.find((entry: { source?: string }) => entry.source === 'metrics.morale').better).toBe('lower');
        expect(written.world.metrics.morale.sustains).toBe(true);
        if (width < 1100) await viewTab(page, 'Form').click();
        await morale.getByRole('radio', { name: 'Higher', exact: true }).check({ force: true });

        // Add a department stops at eight and says why.
        const add = formPane(page).getByRole('button', { name: 'Add a department', exact: true });
        for (let n = 0; n < 3; n += 1) await add.click();
        await expect(formPane(page).getByRole('heading', { name: 'Departments · 8', level: 4, exact: true })).toBeVisible();
        await expect(add).toHaveAttribute('aria-disabled', 'true');
        await expect(formPane(page).getByText('8 departments at most', { exact: true })).toBeVisible();
        await showJson(page);
        const withDepartments = JSON.parse(await jsonField(page).inputValue());
        expect(withDepartments.departments).toHaveLength(8);
        expect(withDepartments.metrics.find((entry: { source?: string }) => entry.source === 'metrics.morale').better).toBe('higher');

        // While the JSON does not parse the form says so and no field takes typing.
        const whole = await jsonField(page).inputValue();
        await jsonField(page).fill(whole.replace(/\}\s*$/, ''));
        if (width < 1100) await viewTab(page, 'Form').click();
        await expect(formPane(page).getByText(/The JSON has a syntax problem at line \d+\. The form shows the last version that parsed\./)).toBeVisible();
        await expect(field(page, 'Title')).toHaveAttribute('readonly', '');
        await showJson(page);
        await jsonField(page).fill(whole);
        if (width < 1100) await viewTab(page, 'Form').click();
        await expect(field(page, 'Title')).not.toHaveAttribute('readonly', '');

        // The parts the form does not hold are named at its foot, each a way into the JSON.
        await formPane(page).getByRole('button', { name: 'Key people (5)', exact: true }).click();
        await expect(jsonField(page)).toBeFocused();
        const personnelLine = whole.split('\n').findIndex(line => /^\s*"personnel": \[/.test(line));
        const start = whole.split('\n').slice(0, personnelLine).join('\n').length + 1;
        expect(await jsonField(page).evaluate((el: HTMLTextAreaElement) => el.selectionStart)).toBe(start);
        const overflowing = await page.locator('html, body, #root, main, #tabpanel-studio')
          .evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth).map(el => el.tagName));
        expect(overflowing).toEqual([]);
      });

      test('the view switch holds the width\'s views, keeps its choice in the address, and ties the form to the JSON', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Template').click();
        const tabs = page.getByRole('tablist', { name: 'View', exact: true }).getByRole('tab');
        if (width >= 1100) {
          await expect(tabs).toHaveText(['Form', 'Both', 'JSON']);
          await expect(viewTab(page, 'Both')).toHaveAttribute('aria-selected', 'true');
          await expect(formPane(page)).toBeVisible();
          await expect(jsonField(page)).toBeVisible();

          // The field in hand bands its line of the JSON, and the JSON's caret marks its field.
          const text = await jsonField(page).inputValue();
          const turnsLine = lineHolding(text, '"defaultTurns"');
          await field(page, 'Turns').focus();
          await expect(page.getByTestId('json-pane').locator(`[data-line="${turnsLine}"]`)).toHaveAttribute('data-tied', 'true');
          await jsonField(page).focus();
          const offset = text.indexOf('"defaultTurns"') + 3;
          await caretTo(page, offset);
          await expect(formPane(page).getByText(`Line ${turnsLine} is Turns, under Events and turns.`)).toBeVisible();
          await expect(formPane(page).locator('[data-marked]')).toContainText('Turns');
          const effects = text.indexOf('"effects"') + 3;
          await caretTo(page, effects);
          await expect(formPane(page).getByText(new RegExp('^Line \\d+ is under Effects, which the form does not hold\\.$'))).toBeVisible();

          // The pane's edge moves the split between 35 and 65 per cent.
          const edge = page.getByRole('separator', { name: 'The split between the form and the JSON', exact: true });
          await expect(edge).toHaveAttribute('aria-valuenow', '50');
          await edge.focus();
          for (let n = 0; n < 5; n += 1) await edge.press('ArrowLeft');
          await expect(edge).toHaveAttribute('aria-valuenow', '35');
          await edge.dblclick();
          await expect(edge).toHaveAttribute('aria-valuenow', '50');

          // JSON alone: the address names it, and the back key returns to Both.
          await viewTab(page, 'JSON').click();
          await expect(formPane(page)).toBeHidden();
          await expect(page).toHaveURL(/[?&]view=json/);
          await page.goBack();
          await expect(viewTab(page, 'Both')).toHaveAttribute('aria-selected', 'true');
          await expect(page).not.toHaveURL(/[?&]view=/);
          // Left and Right move between the views.
          await viewTab(page, 'Both').press('ArrowLeft');
          await expect(viewTab(page, 'Form')).toHaveAttribute('aria-selected', 'true');
          await expect(page).toHaveURL(/[?&]view=form/);
        } else {
          // Below 600 px the preview is the third view.
          await expect(tabs).toHaveText(['Form', 'JSON', 'Preview']);
          await expect(viewTab(page, 'Form')).toHaveAttribute('aria-selected', 'true');
          await expect(formPane(page)).toBeVisible();
          await expect(jsonField(page)).toBeHidden();
          for (const tab of await tabs.all()) expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
          // A problem in a part the form does not hold is counted on the JSON's view.
          await viewTab(page, 'JSON').click();
          await expect(page).toHaveURL(/[?&]view=json/);
          const scenario = JSON.parse(await jsonField(page).inputValue());
          scenario.effects = 7;
          scenario.theme = 7;
          await jsonField(page).fill(JSON.stringify(scenario, null, 2));
          await expect(viewTab(page, 'JSON')).toHaveText('JSON · 2');
          await expect(viewTab(page, 'JSON')).toHaveAccessibleName('JSON, 2 problems');
          await viewTab(page, 'Form').click();
          await expect(viewTab(page, 'JSON')).toHaveText('JSON · 2');
          await expect(problems(page).getByRole('status')).toHaveText('2 problems');
        }
        // Leaving the creator leaves no view in the address.
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();
        await expect(page).not.toHaveURL(/[?&]view=/);
      });

      // Issue #453's done-when: a scenario made in the creator from a template saves, opens on the
      // Run tab chosen with its brief filled, and starts a run; an invalid edit shows its field and
      // line, and Save stays off until it is fixed.
      test('a scenario made from the Template saves, runs from the creator, and comes back by the back key', async ({ page }) => {
        test.setTimeout(120_000);
        await page.goto(STUDIO_RUN_SERVER + studio);
        await startRow(page, 'Template').click();
        await expect(creator(page).getByRole('heading', { name: 'My scenario', level: 2, exact: true })).toBeVisible();
        const save = keys(page).getByRole('button', { name: 'Save', exact: true });
        const run = keys(page).getByRole('button', { name: 'Run', exact: true });
        await expect(save).toBeVisible();
        await expect(creator(page)).toContainText('Draft · kept in this browser');
        // One row of keys at every width: Save, Run and More share it, Run the one filled key.
        const [saveBox, runBox] = [(await save.boundingBox())!, (await run.boundingBox())!];
        expect(Math.abs(saveBox.y - runBox.y)).toBeLessThan(2);
        expect(saveBox.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
        await expect(run).toHaveCSS('background-color', look === 'light' ? 'rgb(142, 44, 12)' : 'rgb(224, 101, 48)');

        // A title and id of this test's own, so no other visitor of the server holds the id.
        const title = `Harbour Evacuation ${width} ${look}`;
        const id = `harbour-evacuation-${width}-${look}`;
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Title').fill(title);
        await expect(field(page, 'Id')).toHaveValue(id);
        await expect(page).toHaveURL(new RegExp(`[?&]scenario=${id}(&|$)`));

        // An invalid edit shows its field and line, and Save and Run stay off until it is fixed.
        if (width < 600) await section(page, 'Events and turns').click();
        await field(page, 'Turns').fill('101');
        await expect(problems(page).getByRole('status')).toHaveText('1 problem');
        await expect(problemRows(page).first()).toContainText(/^Turns \(line \d+\): at most 100/);
        await expect(save).toHaveAttribute('aria-disabled', 'true');
        await expect(run).toHaveAttribute('aria-disabled', 'true');
        await expect(creator(page).locator('..')).toContainText('Fix 1 problem to run.');
        // A press while it is off saves nothing (forced: the key is off to Playwright too).
        await save.click({ force: true });
        await expect(creator(page)).not.toContainText('Saved');
        await field(page, 'Turns').fill('6');
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        await expect(save).toHaveAttribute('aria-disabled', 'false');

        // Save stores it as the visitor's own, and it stands in Your scenarios.
        const stored = page.waitForResponse(response => new URL(response.url()).pathname === '/scenario/store' && response.request().method() === 'POST');
        await save.click();
        expect((await stored).status()).toBe(200);
        await expect(creator(page)).toContainText('Saved just now');
        const mine = await (await page.request.get(STUDIO_RUN_SERVER + '/scenarios/mine')).json();
        expect(mine.scenarios.map((row: { id: string }) => row.id)).toContain(id);

        // Run prepares it, makes it the visitor's chosen scenario and opens the Run tab with it chosen and its brief filled.
        await expect(page.getByText('Run prepares this scenario first.')).toBeVisible();
        const prepared = page.waitForResponse(response => new URL(response.url()).pathname === '/compile' && response.request().method() === 'POST');
        await run.click();
        expect((await prepared).status()).toBe(200);
        // The Run tab reads pick= and then takes it out of the address.
        await expect(page).toHaveURL(new RegExp(`/sim\\?tab=quickstart(&pick=${id})?$`), { timeout: 30_000 });
        await expect(page.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible();
        const brief = JSON.parse(templateText).labels.tagline as string;
        await expect(page.getByText(brief.slice(0, 60), { exact: false }).first()).toBeVisible();
        // It is listed to its maker, and Start starts a run of it.
        const listed = await (await page.request.get(STUDIO_RUN_SERVER + '/scenarios')).json();
        expect(listed.scenarios.map((row: { id: string }) => row.id)).toContain(id);
        expect(listed.active).toBe(id);
        const started = page.waitForResponse(response => new URL(response.url()).pathname === '/setup' && response.request().method() === 'POST');
        await page.getByRole('button', { name: /^Start/ }).first().click();
        expect((await started).status()).toBe(200);
        await expect(page.getByRole('main', { name: 'Watch', exact: true })).toBeVisible({ timeout: 30_000 });

        // Watch's run menu carries Edit this scenario: the scenario the run plays opens in the creator as itself, since it is
        // the visitor's own, and with no line of a copy or of an earlier version, since the run plays the version in hand.
        await page.getByRole('button', { name: 'Open run actions menu' }).click();
        await page.getByRole('menuitem', { name: 'Edit this scenario', exact: true }).click();
        await expect(creator(page).getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(page).not.toHaveURL(/[?&]edit=/);
        await showJson(page);
        expect(JSON.parse(await jsonField(page).inputValue()).id).toBe(id);
        await expect(page.getByTestId('kind-line')).toHaveCount(0);
      });

      test('the reader of a scenario on Run carries Edit this scenario, which opens it in the creator as the visitor\'s copy', async ({ page }) => {
        await page.goto('/sim?tab=quickstart');
        await page.getByTestId('scenario-read-all').click();
        const edit = page.getByTestId('scenario-reader').getByRole('link', { name: 'Edit this scenario', exact: true });
        await expect(edit).toHaveAttribute('href', '/sim?tab=studio&edit=mars-genesis&from=run');
        // It opens in the page in hand, so what Run holds is still there on Back.
        await page.evaluate(() => { (window as Window & { stayed?: boolean }).stayed = true; });
        await edit.click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        // Run names no run, so the line says whose the scenario is and nothing of a version played.
        await expect(page.getByTestId('kind-line')).toContainText('Mars Genesis is built in. This is your copy, under the id mars-genesis-copy.');
        await expect(page.getByTestId('kind-line')).not.toContainText('This run');
        await expect(page).not.toHaveURL(/[?&]edit=/);
        await page.goBack();
        await expect(page).toHaveURL(/[?&]tab=quickstart(&|$)/);
        // Run is as it was left: its reader still open on the scenario.
        await expect(page.getByTestId('scenario-reader')).toBeVisible();
        // Pressed again, the copy kept here is offered; Back and Forward meet the offer as it stood.
        await edit.click();
        const offer = page.getByTestId('kind-line');
        await expect(offer).toContainText(/^You have a copy of Mars Genesis from /);
        await page.goBack();
        await expect(page.getByTestId('scenario-reader')).toBeVisible();
        await page.goForward();
        await expect(offer).toContainText(/^You have a copy of Mars Genesis from /);
        await expect(offer.getByRole('button', { name: 'Open it', exact: true })).toBeVisible();
        expect(await page.evaluate(() => (window as Window & { stayed?: boolean }).stayed)).toBe(true);
      });

      test('the preview draws the scenario in hand as Run shows it, follows each valid change and goes to the part pressed', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        const shown = page.getByRole('region', { name: 'On Run this shows as', exact: true });
        const openPreview = async () => {
          if (width < 600) await viewTab(page, 'Preview').click();
          await expect(shown).toBeVisible();
        };
        const editJson = async (change: (scenario: Record<string, any>) => void) => {
          if (width < 600) await viewTab(page, 'JSON').click();
          const scenario = JSON.parse(await jsonField(page).inputValue());
          change(scenario);
          await jsonField(page).fill(JSON.stringify(scenario, null, 2));
          await openPreview();
        };
        await openPreview();
        await expect(shown.getByRole('button', { name: 'Mars Genesis copy', exact: true })).toBeVisible();
        await expect(shown.getByTestId('preview-figures')).toHaveText('100 people · 5 departments · 6 turns · up to 2 events a turn');
        await expect(shown.getByRole('listbox', { name: 'Key people', exact: true }).getByRole('option')).toHaveCount(5);
        await expect(shown.getByTestId('colony-figures')).toHaveText('5 key people');
        await expect(shown.getByRole('img', { name: '6 turns, then a verdict', exact: true })).toBeVisible();
        await expect(shown.getByTestId('run-end')).toHaveText('Verdict');
        if (width >= 1440) {
          // A column of its own at the right of the two panes.
          const [box, panes] = [(await shown.boundingBox())!, (await page.locator('#creator-panes').boundingBox())!];
          expect(box.x).toBeGreaterThanOrEqual(panes.x + panes.width);
          expect(Math.round(box.width)).toBe(300);
        }

        // Each valid change shows within a second.
        await editJson(scenario => { scenario.setup.defaultPopulation = 480; });
        await expect(shown.getByTestId('preview-figures')).toHaveText('480 people · 5 departments · 6 turns · up to 2 events a turn', { timeout: 1500 });
        // A problem: the last version with no problems stays, and the preview says so.
        await editJson(scenario => { scenario.setup.defaultTurns = 101; });
        await expect(shown.getByTestId('preview-stale')).toHaveText('From the last version with no problems.');
        await expect(shown.getByRole('img', { name: '6 turns, then a verdict', exact: true })).toBeVisible();
        await editJson(scenario => { scenario.setup.defaultTurns = 40; });
        await expect(shown.getByRole('img', { name: '40 turns, then a verdict', exact: true })).toBeVisible();
        await expect(shown.getByTestId('run-ruler')).toBeVisible();
        await expect(shown.getByTestId('preview-stale')).toHaveText('');
        await editJson(scenario => {
          const preset = scenario.presets.find((entry: { id: string }) => entry.id === 'default') ?? scenario.presets[0];
          preset.personnel.pop();
        });
        await expect(shown.getByRole('listbox', { name: 'Key people', exact: true }).getByRole('option')).toHaveCount(4);
        await expect(shown.getByTestId('colony-figures')).toHaveText('4 key people');

        // A figure goes to its field in the form.
        await shown.getByTestId('preview-figures').getByRole('button', { name: /^40\sturns$/ }).click();
        await expect(field(page, 'Turns')).toBeFocused();
        await expect(field(page, 'Turns')).toHaveValue('40');
        // A key person goes to their place in the JSON, by the arrow keys and Enter.
        await openPreview();
        const people = shown.getByRole('listbox', { name: 'Key people', exact: true });
        await people.focus();
        await people.press('ArrowDown');
        await expect(people.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
        await people.press('Enter');
        await expect(jsonField(page)).toBeFocused();

        // The departments figure goes to the list of departments: its head takes the scroll, and Add a department the focus.
        await openPreview();
        await shown.getByTestId('preview-figures').getByRole('button', { name: /^5\sdepartments$/ }).click();
        await expect(formPane(page).getByRole('button', { name: 'Add a department', exact: true })).toBeFocused();

        // While a problem stands the people drawn are an earlier version's: a person is found where the file holds them now.
        await editJson((scenario) => {
          const preset = scenario.presets.find((entry: { id: string }) => entry.id === 'default') ?? scenario.presets[0];
          preset.personnel.shift();
          scenario.setup.defaultTurns = 101;
        });
        await expect(shown.getByTestId('preview-stale')).toHaveText('From the last version with no problems.');
        await expect(people.getByRole('option')).toHaveCount(4);
        const second = people.getByRole('option').nth(1);
        const secondName = (await second.locator('span').first().textContent())!;
        await second.click();
        await expect(jsonField(page)).toBeFocused();
        // The caret stands on the line that opens that person, who is now the first of three.
        const fromCaret = await jsonField(page).evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.value.indexOf('}', el.selectionStart) + 1));
        expect(fromCaret.trimStart().startsWith('{')).toBe(true);
        expect(fromCaret).toContain(`"name": ${JSON.stringify(secondName)}`);
      });

      test('the preview\'s figures line starts and ends every line with a figure, and a dot shows only between two on one line', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        const shown = page.getByRole('region', { name: 'On Run this shows as', exact: true });
        if (width < 600) await viewTab(page, 'Preview').click();
        const line = shown.getByTestId('preview-figures');
        await expect(line).toHaveText('100 people · 5 departments · 6 turns · up to 2 events a turn');
        // Each line: a figure, then any number of (dot, figure); never a dot first or last, never two figures with no dot.
        const drawnRight = (rows: string[]) => rows.every(row => /^figure( dot figure)*$/.test(row))
          && rows.join(' ').split(' ').filter(part => part === 'figure').length === 4;
        await expect.poll(async () => drawnRight(await figureRows(line))).toBe(true);
        // Narrower and narrower, so the line wraps after each figure in turn.
        let most = 0;
        for (const px of [320, 280, 240, 200, 160]) {
          // The look's reduced motion gives every change a transition, however short: the width is read once it has taken.
          await line.evaluate((element, max) => { element.style.maxWidth = `${max}px`; }, px);
          await expect.poll(() => line.evaluate(element => element.getBoundingClientRect().width)).toBeLessThanOrEqual(px + 0.5);
          await expect.poll(async () => {
            const rows = await figureRows(line);
            most = Math.max(most, rows.length);
            return drawnRight(rows) ? 'right' : rows.join(' | ');
          }).toBe('right');
        }
        expect(most).toBeGreaterThanOrEqual(3);
        // The words a reader takes from the line keep every dot.
        await expect(line).toHaveText('100 people · 5 departments · 6 turns · up to 2 events a turn');
      });

      test('the preview of Blank and of a scenario that names no key people', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Blank').click();
        if (width < 600) await viewTab(page, 'Preview').click();
        const shown = page.getByRole('region', { name: 'On Run this shows as', exact: true });
        await expect(shown.getByRole('button', { name: 'Untitled scenario', exact: true })).toBeVisible();
        await expect(shown.getByTestId('preview-figures')).toHaveText('0 people · 0 departments · 0 turns');
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();
        await startRow(page, 'Atlas Lab').click();
        if (width < 600) await viewTab(page, 'Preview').click();
        await expect(shown.getByTestId('colony-empty')).toHaveText('This scenario names no key people. Its colony is drawn when the run starts.');
      });

      test('Download saves the JSON pane\'s text as a file named by its id, problems or not', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await showJson(page);
        const text = await jsonField(page).inputValue();
        const pressDownload = async () => {
          const downloaded = page.waitForEvent('download');
          if (width < 600) {
            await keys(page).getByRole('button', { name: 'More', exact: true }).click();
            await page.getByRole('menuitem', { name: /^Download/ }).click();
          } else {
            await keys(page).getByRole('button', { name: 'Download', exact: true }).click();
          }
          return downloaded;
        };
        const file = await pressDownload();
        expect(file.suggestedFilename()).toBe('mars-genesis-copy.json');
        expect(readFileSync(await file.path(), 'utf8')).toBe(`${text}\n`);
        await expect(creator(page)).toContainText('Downloaded mars-genesis-copy.json');
        // With a problem in it, it downloads all the same.
        await jsonField(page).fill(text.replace(/"defaultTurns": \d+/, '"defaultTurns": 101'));
        await expect(problems(page).getByRole('status')).toHaveText('1 problem');
        const second = await pressDownload();
        expect(readFileSync(await second.path(), 'utf8')).toContain('"defaultTurns": 101');
      });

      test('Copy link waits for Run to prepare the scenario, copies the address, and a browser that keeps no cookie is told which scenario it opens', async ({ page, context, browser }, testInfo) => {
        test.setTimeout(120_000);
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.goto(STUDIO_RUN_SERVER + studio);
        await startRow(page, 'Template').click();
        // An id of each attempt's own: a retry is another visitor, and the id an earlier attempt prepared is that visitor's.
        const title = `Linked Scenario ${width} ${look} ${testInfo.retry}`;
        const id = `linked-scenario-${width}-${look}-${testInfo.retry}`;
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Title').fill(title);
        await expect(field(page, 'Id')).toHaveValue(id);
        // Before any Run the key is off, and the line under the row says what makes the link work.
        await expect(page.getByTestId('link-line')).toHaveText('A link works once Run has prepared this scenario.');
        if (width >= 600) await expect(keys(page).getByRole('button', { name: 'Copy link', exact: true })).toHaveAttribute('aria-disabled', 'true');

        // Run prepares it and opens the Run tab; the back key brings the creator back with the link working.
        await keys(page).getByRole('button', { name: 'Run', exact: true }).click();
        await expect(page).toHaveURL(/[?&]tab=quickstart/, { timeout: 30_000 });
        await page.goBack();
        await expect(creator(page).getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible();
        // The line that says a link waits for Run is gone; a prepared scenario's row carries no line at all.
        await expect(page.getByText('A link works once Run has prepared this scenario.', { exact: true })).toHaveCount(0);
        if (width >= 600) await expect(keys(page).getByRole('button', { name: 'Copy link', exact: true })).toHaveAttribute('aria-disabled', 'false');
        if (width < 600) {
          await keys(page).getByRole('button', { name: 'More', exact: true }).click();
          await page.getByRole('menuitem', { name: /^Copy link/ }).click();
        } else {
          const copy = keys(page).getByRole('button', { name: 'Copy link', exact: true });
          await copy.click();
          await expect(keys(page).getByRole('button', { name: 'Link copied', exact: true })).toBeVisible();
        }
        const address = `${STUDIO_RUN_SERVER}/sim/scenario/${id}`;
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        expect(copied).toBe(address);
        await expect(creator(page)).toContainText(address.replace(/^http:\/\//, ''));

        // A version saved after the preparation: the line says the link opens the older one, and a change in hand leaves the line standing.
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'One-line summary').fill('Saved after Run prepared it.');
        await keys(page).getByRole('button', { name: 'Save', exact: true }).click();
        await expect(creator(page)).toContainText('Saved just now');
        const older = page.getByTestId('link-line');
        await expect(older).toHaveText(/^The link opens the version Run last prepared(, from \d{1,2}:\d{2} [AP]M)?\. Press Run to bring it up to date\.$/);
        await field(page, 'One-line summary').fill('Changed again, and not saved.');
        await expect(creator(page)).toContainText('Unsaved changes · kept in this browser');
        await expect(older).toHaveText(/^The link opens the version Run last prepared/);

        // The copied address in another browser that keeps cookies: the link's answer gives it its pick, and Run opens the scenario.
        const fresh = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: look });
        try {
          const reader = await fresh.newPage();
          await reader.goto(copied);
          await expect(reader.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible({ timeout: 30_000 });
          await expect(reader).not.toHaveURL(/[?&]pick=/);
          await expect(reader.getByTestId('linked-scenario-note')).toHaveCount(0);
        } finally {
          await fresh.close();
        }

        // The same address in a browser that keeps no cookie. The link's answer sets the pick as a cookie and names it
        // in the address it sends the browser to; that browser arrives there with no cookie, and loads the server's
        // default: the Run tab says so, and the address loses pick=.
        const bare = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: look });
        try {
          const answer = await bare.request.get(copied, { maxRedirects: 0 });
          expect(answer.status()).toBe(302);
          const to = answer.headers().location;
          expect(to).toBe(`/sim?tab=quickstart&pick=${id}`);
          const cookies = answer.headersArray().filter(header => header.name.toLowerCase() === 'set-cookie').map(header => header.value).join('\n');
          expect(cookies).toMatch(new RegExp(`paracosm_scenario=${id};`));
          await bare.clearCookies();
          const other = await bare.newPage();
          await other.goto(STUDIO_RUN_SERVER + to);
          await expect(other.getByTestId('linked-scenario-note')).toHaveText(new RegExp(`^This link opens ${plain(title)} in a browser that keeps cookies\\. This browser keeps none, so Run shows .+\\.$`));
          await expect(other).not.toHaveURL(/[?&]pick=/);

          // An address that names a scenario the server holds none of says nothing of a link: Run shows its default alone.
          const gone = `no-such-scenario-${width}-${look}`;
          const asked = other.waitForResponse(response => new URL(response.url()).pathname === '/scenario' && new URL(response.url()).searchParams.get('id') === gone);
          await other.goto(`${STUDIO_RUN_SERVER}/sim?tab=quickstart&pick=${gone}`);
          expect((await asked).status()).toBe(404);
          await expect(other).not.toHaveURL(/[?&]pick=/);
          await expect(other.getByTestId('linked-scenario-note')).toHaveCount(0);
        } finally {
          await bare.close();
        }
        await forget(page, id);
      });

      test('the leaders stand side by side with their traits, a Gap column and the widest gap marked; a trait steps by 0.05', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        if (width < 600) await section(page, 'Leaders').click();
        await expect(section(page, 'Leaders')).toContainText('Leaders · 2');
        const trait = (name: string, leader: string) => formPane(page).getByRole('textbox', { name: `${name}, ${leader}`, exact: true });
        if (width >= 600) {
          await expect(formPane(page).getByRole('columnheader', { name: 'Aria Chen', exact: true })).toBeVisible();
          await expect(formPane(page).getByRole('columnheader', { name: 'Dietrich Voss', exact: true })).toBeVisible();
          await expect(trait('Openness', 'Aria Chen')).toHaveValue('0.95');
          await expect(trait('Openness', 'Dietrich Voss')).toHaveValue('0.25');
          const openness = formPane(page).getByRole('row', { name: /^Openness/ });
          await expect(openness).toContainText('0.70 · widest');
          // A change of one figure moves the widest gap, and changes that line of the JSON alone.
          await trait('Openness', 'Aria Chen').fill('0.5');
          await expect(openness).toContainText('0.25');
          await expect(openness).not.toContainText('widest');
          await expect(formPane(page).getByRole('row', { name: /^Conscien/ })).toContainText('0.62 · widest');
          await showJson(page);
          expect(await jsonField(page).inputValue()).toContain('"conscientiousness": 0.97');
          // Down and Up step by 0.05 and stop at 1.
          if (width < 1100) await viewTab(page, 'Form').click();
          await trait('Conscientiousness', 'Dietrich Voss').focus();
          await page.keyboard.press('ArrowDown');
          await expect(trait('Conscientiousness', 'Dietrich Voss')).toHaveValue('0.92');
          for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowUp');
          await expect(trait('Conscientiousness', 'Dietrich Voss')).toHaveValue('1');
          // ".5" is a figure, and an emptied field takes the trait out of the file.
          await trait('Extraversion', 'Aria Chen').fill('.5');
          await trait('Extraversion', 'Aria Chen').press('Tab');
          await expect(trait('Extraversion', 'Aria Chen')).toHaveValue('0.5');
          await trait('Extraversion', 'Dietrich Voss').fill('');
          await trait('Extraversion', 'Dietrich Voss').press('Tab');
          await expect(trait('Extraversion', 'Dietrich Voss')).toHaveValue('');
          // Each leader's orders open under the table.
          await formPane(page).getByRole('button', { name: "Aria Chen's orders", exact: true }).click();
          await expect(formPane(page).getByRole('textbox', { name: "Aria Chen's orders", exact: true })).toBeVisible();
          await expect(formPane(page).getByText('What this leader is told before the first turn.')).toBeVisible();
        } else {
          // Below 600 px one leader is in view behind a switch of two names, the other's figure and the gap under each trait.
          const leaderSwitch = formPane(page).getByRole('tablist', { name: 'Leader in view', exact: true });
          await expect(leaderSwitch.getByRole('tab')).toHaveText(['Aria Chen', 'Dietrich Voss']);
          await expect(trait('Openness', 'Aria Chen')).toHaveValue('0.95');
          await expect(formPane(page).getByText('Dietrich Voss 0.25 · gap 0.70 · widest', { exact: true })).toBeVisible();
          await leaderSwitch.getByRole('tab', { name: 'Dietrich Voss' }).click();
          await expect(trait('Openness', 'Dietrich Voss')).toHaveValue('0.25');
          await expect(formPane(page).getByText('Aria Chen 0.95 · gap 0.70 · widest', { exact: true })).toBeVisible();
        }
      });

      test('from three leaders the section is a list with a find field, and each trait names its highest and lowest leader', async ({ page }) => {
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        if (width < 600) await section(page, 'Leaders').click();
        await expect(section(page, 'Leaders')).toContainText('Leaders · 2');
        // Two leaders stand side by side with no find field; a third makes the section a list.
        const find = formPane(page).getByRole('searchbox', { name: 'Find a leader', exact: true });
        await expect(find).toHaveCount(0);
        await formPane(page).getByRole('button', { name: 'Add a leader', exact: true }).click();
        await expect(section(page, 'Leaders')).toContainText('Leaders · 3');
        const list = formPane(page).getByRole('listbox', { name: 'Leaders', exact: true });
        await expect(list.getByRole('option')).toHaveCount(3);
        await expect(find).toBeVisible();
        // Each trait names its highest and lowest leader in words.
        const spread = formPane(page).getByRole('table', { name: "Each trait's highest and lowest leader", exact: true });
        await expect(spread.getByRole('row', { name: /^Openness/ })).toContainText('highest Aria Chen 0.95');
        // The open leader stays open when the menu moves her.
        await list.getByRole('option', { name: /^Aria Chen/ }).click();
        const aria = formPane(page).getByRole('group', { name: 'Aria Chen', exact: true });
        await aria.getByRole('button', { name: 'More for Aria Chen', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Move down/ }).click();
        await expect(list.getByRole('option').nth(1)).toContainText('Aria Chen');
        await expect(aria.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Aria Chen');
        // The find field keeps the leaders whose name holds its words, and closes an open leader they leave out.
        await find.fill('Voss');
        await expect(aria).toHaveCount(0);
        await expect(list.getByRole('option')).toHaveCount(1);
        await expect(list.getByRole('option')).toContainText('Dietrich Voss');
        // A row opens its leader under the list, with the name in a field.
        await list.getByRole('option').first().click();
        await expect(formPane(page).getByRole('group', { name: 'Dietrich Voss', exact: true }).getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Dietrich Voss');
      });

      test('in a narrow pane the pair stands one at a time, and a link to a leader\'s field brings that leader into view', async ({ page }) => {
        test.skip(width < 1100, 'The split between the panes is in Both, from 1,100 px.');
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        const trait = (name: string, leader: string) => formPane(page).getByRole('textbox', { name: `${name}, ${leader}`, exact: true });
        await expect(formPane(page).getByRole('columnheader', { name: 'Gap', exact: true })).toBeVisible();
        // The split at 35 per cent: one leader at a time behind the switch, each figure in a field of its full width.
        const edge = page.getByRole('separator', { name: 'The split between the form and the JSON', exact: true });
        await edge.focus();
        for (let n = 0; n < 3; n += 1) await edge.press('ArrowLeft');
        await expect(edge).toHaveAttribute('aria-valuenow', '35');
        const leaderSwitch = formPane(page).getByRole('tablist', { name: 'Leader in view', exact: true });
        await expect(leaderSwitch.getByRole('tab')).toHaveText(['Aria Chen', 'Dietrich Voss']);
        await expect(formPane(page).getByRole('columnheader', { name: 'Gap', exact: true })).toHaveCount(0);
        expect((await trait('Openness', 'Aria Chen').boundingBox())!.width).toBeGreaterThanOrEqual(64);
        // The JSON's caret on Dietrich Voss's name: the link brings him into view and his Name takes the focus.
        const text = await jsonField(page).inputValue();
        const caretLink = (label: string) => formPane(page).locator('p', { hasText: new RegExp(`is ${label}, under Leaders\\.$`) }).getByRole('button', { name: label, exact: true });
        await jsonField(page).focus();
        await caretTo(page, text.indexOf('"name": "Dietrich Voss"') + 3);
        await caretLink('Name').click();
        await expect(leaderSwitch.getByRole('tab', { name: 'Dietrich Voss' })).toHaveAttribute('aria-selected', 'true');
        await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value)).toBe('Dietrich Voss');
        // On Aria Chen's orders: her row opens and the field takes the focus.
        await jsonField(page).focus();
        await caretTo(page, text.indexOf('"instructions"', text.indexOf('"name": "Aria Chen"')) + 3);
        await caretLink('Orders').click();
        await expect(formPane(page).getByRole('textbox', { name: "Aria Chen's orders", exact: true })).toBeFocused();
      });

      test('a file read on the tab says what it is: a scenario opens in the creator, a bundle in Studio', async ({ page }) => {
        await page.goto(studio);
        await choose(page, jsonFile('lunar.json', readFileSync(new URL('../../scenarios/lunar.json', import.meta.url))));
        await expect(page.getByTestId('kind-line')).toContainText('lunar.json is a scenario. It opens here to edit.');
        await expect(creator(page).getByRole('heading', { name: 'Lunar Outpost copy', level: 2, exact: true })).toBeVisible();
        await page.getByTestId('kind-line').getByRole('button', { name: 'Dismiss', exact: true }).click();
        await expect(page.getByTestId('kind-line')).toHaveCount(0);
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();
        await choose(page, bundle(12));
        await expect(page.getByTestId('kind-line')).toContainText('is a bundle of 12 runs. Opening it in Studio…');
        await expect(page.getByRole('button', { name: 'Open another file', exact: true })).toBeVisible();
      });

      test('Edit this scenario opens a built-in as the visitor\'s copy and says so; a second press offers the copy this browser keeps', async ({ page }) => {
        await page.goto('/sim?tab=studio&edit=mars-genesis&from=watch&played=none');
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await expect(page.getByTestId('kind-line')).toContainText(
          "Mars Genesis is built in. This is your copy, under the id mars-genesis-copy. This run's file does not say which version of Mars Genesis it played. This is the version the server holds now.",
        );
        await expect(page).not.toHaveURL(/[?&]edit=/);
        await page.goto('/sim?tab=studio&edit=mars-genesis&from=run');
        await expect(page.getByTestId('kind-line')).toContainText(/^You have a copy of Mars Genesis from /);
        await page.getByTestId('kind-line').getByRole('button', { name: 'Open it', exact: true }).click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await expect(page.getByTestId('kind-line')).toHaveCount(0);
        // From a run, the copy kept here opens with the sentence on its version: nothing in it has changed, so it is the server's.
        await page.goto('/sim?tab=studio&edit=mars-genesis&from=watch&played=none');
        await page.getByTestId('kind-line').getByRole('button', { name: 'Open it', exact: true }).click();
        await expect(page.getByTestId('kind-line')).toContainText(
          "This run's file does not say which version of Mars Genesis it played. This is the version the server holds now.",
        );
        await showJson(page);
        expect(JSON.parse(await jsonField(page).inputValue()).id).toBe('mars-genesis-copy');
        // The server gives no file for it: the copy kept here is offered all the same, and the line says why.
        const noFile = editSource('mars-genesis');
        await page.route(noFile, route => route.fulfill({ status: 404, json: { error: 'Unknown scenario: mars-genesis' } }));
        await page.goto('/sim?tab=studio&edit=mars-genesis&from=watch&played=none');
        await expect(page.getByTestId('kind-line')).toContainText(/^This server holds Mars Genesis no more\. You have a copy of Mars Genesis from /);
        await expect(page.getByText(/this browser never kept/)).toHaveCount(0);
        await page.getByTestId('kind-line').getByRole('button', { name: 'Open it', exact: true }).click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await expect(page.getByTestId('kind-line')).toContainText(
          "This run's file does not say which version of Mars Genesis it played. This is the version this browser keeps.",
        );
        await page.unroute(noFile);
        // A scenario this browser alone keeps opens from its copy, and the line says whose version it is.
        await page.goto('/sim?tab=studio&edit=mars-genesis-copy&from=watch&played=none');
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await expect(page.getByTestId('kind-line')).toContainText(
          "This run's file does not say which version of Mars Genesis copy it played. This is the version this browser keeps.",
        );
        // A scenario the server holds no more, that this browser never kept. Its sentence goes once another scenario has opened.
        await page.goto('/sim?tab=studio&edit=harbour-evacuation-gone&from=reports&played=none');
        const gone = page.getByText('This run played harbour-evacuation-gone, which this server holds no more and this browser never kept. Drop its file, or start from a built-in.', { exact: true });
        await expect(gone).toBeVisible();
        await startRow(page, 'Lunar Outpost').click();
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();
        await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
        await expect(gone).toHaveCount(0);
      });

      test('Edit this scenario while the server is still loading the scenario says so and offers Try again, which opens it', async ({ page }) => {
        let loading = true;
        let cut = false;
        await page.route(editSource('mars-genesis'), route => (cut
          ? route.abort('connectionreset')
          : loading ? route.fulfill({ status: 503, headers: { 'Retry-After': '5' }, json: { error: 'loading' } }) : route.continue()));
        await page.goto('/sim?tab=studio&edit=mars-genesis&from=run');
        const line = page.getByTestId('kind-line');
        await expect(line).toContainText('The server is still loading mars-genesis after a restart. Try again in a few seconds.');
        await expect(page.getByText(/holds no more/)).toHaveCount(0);
        // No answer at all keeps the key too.
        cut = true;
        await line.getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(line).toContainText('mars-genesis did not open. Try again in a few seconds.');
        loading = false;
        cut = false;
        await line.getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await expect(line).toContainText('Mars Genesis is built in. This is your copy, under the id mars-genesis-copy.');
      });

      test('a scenario chosen while Edit this scenario waits stands, and the offer of the earlier request goes', async ({ page }) => {
        // A bundle opened while the scenario is still being read: the late answer opens nothing over it.
        let release = () => {};
        const held = new Promise<void>((resolve) => { release = resolve; });
        await page.route(editSource('mars-genesis'), async (route) => {
          await held;
          await route.continue();
        });
        await page.goto('/sim?tab=studio&edit=mars-genesis&from=run');
        await expect(page.getByTestId('kind-line')).toContainText('Opening mars-genesis…');
        await choose(page, bundle(12));
        await expect(page.getByRole('button', { name: 'Open another file', exact: true })).toBeVisible();
        const late = page.waitForResponse(response => editSource('mars-genesis')(new URL(response.url())));
        release();
        await (await late).finished();
        await expect(page.getByTestId('kind-line')).toContainText('is a bundle of 12 runs.');
        await expect(creator(page)).toHaveCount(0);

        // A request that did not open offers Try again; a scenario opened from the start takes that key away.
        await page.route(editSource('lunar-outpost'), route => route.fulfill({ status: 500, json: { error: 'down' } }));
        await page.goto('/sim?tab=studio&edit=lunar-outpost&from=run');
        await expect(page.getByTestId('kind-line').getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
        await startRow(page, 'Template').click();
        await expect(creator(page).getByRole('heading', { name: 'My scenario', level: 2, exact: true })).toBeVisible();
        await expect(page.getByTestId('kind-line')).toHaveCount(0);

        // A scenario of the visitor's own whose id reads as a copy's is no copy of it: none is offered, and the new copy takes a free id.
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Id').fill('atlas-lab-copy');
        await expect(page).toHaveURL(/[?&]scenario=atlas-lab-copy(&|$)/);
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        await page.goto('/sim?tab=studio&edit=atlas-lab&from=run');
        await expect(page.getByTestId('kind-line')).toContainText('This is your copy, under the id atlas-lab-copy-2.');
      });

      test('a scenario the visitor prepared, which this browser never kept, opens as itself: prepared, and not yet saved', async ({ page, browser }, testInfo) => {
        await page.goto(STUDIO_RUN_SERVER + studio);
        await expect(startRow(page, 'Template')).toBeVisible();
        const title = `Elsewhere ${width} ${look} ${testInfo.retry}`;
        const id = `elsewhere-${width}-${look}-${testInfo.retry}`;
        const template = JSON.parse(templateText);
        const compiled = await page.request.post(STUDIO_RUN_SERVER + '/compile', {
          data: { scenario: { ...template, id, labels: { ...template.labels, name: title } }, studio: true, webSearch: false },
        });
        expect(compiled.status()).toBe(200);
        expect(await compiled.text()).toContain('event: complete');

        // While the visitor's own list does not answer, whose it is cannot be told: no copy is made of it.
        let listDown = true;
        await page.route('**/scenarios/mine', route => (listDown ? route.fulfill({ status: 500, json: { error: 'down' } }) : route.continue()));
        await page.goto(`${STUDIO_RUN_SERVER}/sim?tab=studio&edit=${id}&from=watch`);
        const line = page.getByTestId('kind-line');
        await expect(line).toContainText(`${id} did not open. Try again in a few seconds.`);
        listDown = false;
        await line.getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(creator(page).getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`[?&]scenario=${id}(&|$)`));
        await expect(page.getByText('Prepared. Run opens it on the Run tab.')).toBeVisible();
        // Nothing of it is saved as a draft, so Save still saves it.
        await expect(creator(page)).toContainText('Draft · kept in this browser');
        await keys(page).getByRole('button', { name: 'Save', exact: true }).click();
        await expect(creator(page)).toContainText('Saved just now');

        // Another visitor who follows its address gets a copy of their own, never the maker's scenario as theirs.
        const other = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: look, reducedMotion: 'reduce' });
        try {
          const theirs = await other.newPage();
          await theirs.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
          await expect(theirs).toHaveURL(new RegExp(`[?&]scenario=${id}-copy(&|$)`));
          await expect(creator(theirs)).toContainText('Draft · kept in this browser');
          await expect(theirs.getByText('Prepared. Run opens it on the Run tab.')).toHaveCount(0);
        } finally {
          await other.close();
        }
        await forget(page, id);
      });

      test('the scenario file reference opens from the start, the JSON pane\'s foot row and each section, and opens the creator at a section', async ({ page }) => {
        await page.goto(studio);
        const named = 'Scenario file reference, opens in a new tab';
        await expect(page.getByRole('link', { name: named, exact: true })).toHaveAttribute('href', /docs\/SCENARIO_FILE\.md$/);
        await startRow(page, 'Template').click();
        await showJson(page);
        const foot = page.getByTestId('json-foot');
        if (width < 600) await foot.getByRole('button', { name: 'More', exact: true }).click();
        const link = foot.getByRole(width < 600 ? 'menuitem' : 'link', { name: named, exact: true });
        await expect(link).toHaveAttribute('href', /docs\/SCENARIO_FILE\.md$/);
        await expect(link).toHaveAttribute('target', '_blank');
        // However narrow the pane, the foot's words and keys stand clear of each other. On a phone they are inside More.
        if (width >= 600) expect(await foot.evaluate((row) => {
          const boxes = Array.from(row.children).map((part) => {
            const range = document.createRange();
            range.selectNodeContents(part);
            return range.getBoundingClientRect();
          }).filter(box => box.width > 1);
          return boxes.every((a, i) => boxes.slice(i + 1).every(b => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1));
        })).toBe(true);
        if (width < 600) await page.keyboard.press('Escape');
        // Each section's help glyph opens the reference at that section.
        if (width < 1100) await viewTab(page, 'Form').click();
        await expect(formPane(page).getByRole('link', { name: 'About Measures in the reference, opens in a new tab', exact: true }))
          .toHaveAttribute('href', /docs\/SCENARIO_FILE\.md#measures$/);
        // The reference's Edit this part in Studio opens the scenario last open here, with that section in view.
        await page.goto(`${studio}&section=measures`);
        await expect(creator(page).getByRole('heading', { name: 'My scenario', level: 2, exact: true })).toBeVisible();
        await expect(section(page, 'Measures')).toHaveAttribute('aria-expanded', 'true');
        await expect(page).not.toHaveURL(/[?&]section=/);
        // A part the form leaves to the JSON opens there, on its line.
        await page.goto(`${studio}&section=policies`);
        await expect(creator(page).getByRole('heading', { name: 'My scenario', level: 2, exact: true })).toBeVisible();
        await expect(jsonField(page)).toBeFocused();
        expect(await jsonField(page).evaluate((field: HTMLTextAreaElement) => field.value.slice(field.value.lastIndexOf('\n', field.selectionStart - 1) + 1).split('\n')[0])).toContain('"policies"');
        await expect(page).not.toHaveURL(/[?&]section=/);
        // Offline a section's glyph is no link.
        if (width < 1100) await viewTab(page, 'Form').click();
        await page.context().setOffline(true);
        await expect(formPane(page).getByRole('img', { name: 'About Measures in the reference. Opens when you are back online.', exact: true })).toBeVisible();
        await expect(formPane(page).getByRole('link', { name: /^About / })).toHaveCount(0);
        await page.context().setOffline(false);
        // On the start too, the reference is words alone and says when it comes back.
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();
        // The built-ins' files come once the start is up, and those go on opening offline.
        await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => name.includes('/scenario/source?')).length)).toBeGreaterThanOrEqual(8);
        await page.context().setOffline(true);
        await expect(page.getByText('Opens when you are back online.')).toBeVisible();
        await expect(page.getByRole('link', { name: named, exact: true })).toHaveCount(0);
        await page.context().setOffline(false);
        await expect(page.getByRole('link', { name: named, exact: true })).toBeVisible();
      });

      test('Settings says where scenario files are edited, and Ground it holds what a preparation reads besides the file', async ({ page }) => {
        await page.goto('/sim?tab=settings');
        const line = page.getByTestId('settings-scenarios-line');
        await expect(line).toHaveText('The scenario, its leaders, the turns and the seed are set on Run. Scenario files are edited in Studio.');
        await expect(page.getByRole('textbox', { name: 'Scenario JSON editor' })).toHaveCount(0);
        await line.getByRole('link', { name: 'Studio', exact: true }).click();
        await expect(page.getByRole('tab', { name: 'Author', exact: true })).toHaveAttribute('aria-selected', 'true');
        await startRow(page, 'Template').click();
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Ground it/ }).click();
        // It opens under the keys with its first field in hand, inside the screen's width.
        const ground = page.getByRole('region', { name: 'Ground it', exact: true });
        const brief = ground.getByRole('textbox', { name: 'Brief', exact: true });
        await expect(brief).toBeFocused();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        // A search alone reads nothing, and the panel says so until a brief or a link stands beside it.
        const said = ground.getByTestId('ground-line');
        await ground.getByRole('checkbox', { name: 'Search the web' }).check();
        await expect(said).toHaveText('A search starts from the brief or the link. Add one.');
        await brief.fill('A harbour town floods every spring.');
        await expect(said).toHaveText('');
        await ground.getByRole('textbox', { name: 'Link', exact: true }).fill('https://example.org/harbour');
        await expect(said).toHaveText("The link's page is read. If it cannot be, the brief is read instead.");
        // Closing it gives the focus back to More, and it opens again as it was left.
        await ground.getByRole('button', { name: 'Close Ground it', exact: true }).click();
        await expect(ground).toHaveCount(0);
        await expect(keys(page).getByRole('button', { name: 'More', exact: true })).toBeFocused();
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Ground it/ }).click();
        await expect(brief).toHaveValue('A harbour town floods every spring.');
      });

      test('Searches stops at the hosted demo\'s most, and a version prepared without a brief is prepared again with one', async ({ page }, testInfo) => {
        test.setTimeout(120_000);
        // The server under test is not the hosted demo: its answer is given the hosted demo's most searches, when the test lets it.
        let letConfig = () => {};
        let config = Promise.resolve();
        await page.route('**/admin-config', async (route) => {
          const answer = await route.fetch();
          await config;
          await route.fulfill({ json: { ...await answer.json(), compile: { maxSearches: 5 } } });
        });
        await page.goto(STUDIO_RUN_SERVER + studio);
        await startRow(page, 'Template').click();
        // An id of each attempt's own: a retry is another visitor.
        const title = `Ground ${width} ${look} ${testInfo.retry}`;
        const id = `ground-${width}-${look}-${testInfo.retry}`;
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Title').fill(title);
        await expect(field(page, 'Id')).toHaveValue(id);
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        const opened = new RegExp(`/sim\\?tab=quickstart(&pick=${id})?$`);
        const run = keys(page).getByRole('button', { name: 'Run', exact: true });
        await run.click();
        await expect(page).toHaveURL(opened, { timeout: 30_000 });

        // The same version again: prepared, until a brief is given. The server's most searches are not known yet.
        config = new Promise<void>((resolve) => { letConfig = resolve; });
        await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
        await expect(page.getByText('Prepared. Run opens it on the Run tab.')).toBeVisible();
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Ground it/ }).click();
        const ground = page.getByRole('region', { name: 'Ground it', exact: true });
        await ground.getByRole('checkbox', { name: 'Search the web' }).check();
        const searches = ground.getByRole('textbox', { name: 'Searches', exact: true });
        await expect(searches).toHaveValue('5');
        await searches.fill('12');
        await expect(searches).toHaveValue('12');
        letConfig();
        await expect(searches).toHaveValue('5');
        await searches.fill('6');
        await expect(searches).toHaveValue('5');
        await expect(ground.getByText('5 searches at most on the hosted demo.', { exact: true })).toBeVisible();
        await expect(ground.getByRole('button', { name: 'More searches', exact: true })).toHaveAttribute('aria-disabled', 'true');
        await ground.getByRole('button', { name: 'Fewer searches', exact: true }).click();
        await expect(searches).toHaveValue('4');
        await expect(page.getByText('Prepared. Run opens it on the Run tab.')).toBeVisible();
        await ground.getByRole('textbox', { name: 'Brief', exact: true }).fill('A harbour town floods every spring.');
        await expect(page.getByText('Prepared. Run opens it on the Run tab.')).toHaveCount(0);
        // The link still opens the preparation made before, and says so.
        await expect(page.getByTestId('link-line')).toContainText('The link opens the version Run last prepared');

        // Run prepares it again, with the brief and the search as they stand. A brief changed meanwhile keeps the creator open.
        let letAnswer = () => {};
        const answered = new Promise<void>((resolve) => { letAnswer = resolve; });
        await page.route('**/compile', async (route) => {
          const answer = await route.fetch();
          await answered;
          await route.fulfill({ response: answer });
        });
        const asked = page.waitForRequest(request => new URL(request.url()).pathname === '/compile' && request.method() === 'POST');
        await run.click();
        expect((await asked).postDataJSON()).toMatchObject({
          studio: true, seedText: 'A harbour town floods every spring.', webSearch: true, maxSearches: 4,
        });
        const brief = ground.getByRole('textbox', { name: 'Brief', exact: true });
        await brief.fill('A harbour town floods every autumn.');
        letAnswer();
        await expect(page.getByText('Ground it changed while Run prepared the scenario, so the Run tab did not open.')).toBeVisible({ timeout: 30_000 });
        await page.unroute('**/compile');
        await run.click();
        await expect(page).toHaveURL(opened, { timeout: 30_000 });

        // The draft reopens with its grounding, prepared with it; without it, it is to be prepared again.
        await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
        await expect(page.getByText('Prepared. Run opens it on the Run tab.')).toBeVisible();
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Ground it/ }).click();
        await expect(brief).toHaveValue('A harbour town floods every autumn.');
        await expect(searches).toHaveValue('4');
        await brief.fill('');
        await expect(page.getByText('Prepared. Run opens it on the Run tab.')).toHaveCount(0);
        await forget(page, id);
      });

      test('a saved scenario opens again from its address and from Your scenarios, and Delete asks first', async ({ page }) => {
        await page.goto(STUDIO_RUN_SERVER + studio);
        // With nothing saved, one outlined row stands where a saved scenario will.
        const yours = page.getByRole('region', { name: /^Your scenarios/ });
        await expect(yours.getByText('Nothing saved in this browser. A scenario you save shows here.', { exact: true })).toBeVisible();
        await startRow(page, 'Template').click();
        const title = `Kept Scenario ${width} ${look}`;
        const id = `kept-scenario-${width}-${look}`;
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Title').fill(title);
        await expect(field(page, 'Id')).toHaveValue(id);
        await keys(page).getByRole('button', { name: 'Save', exact: true }).click();
        await expect(creator(page)).toContainText('Saved just now');
        await field(page, 'One-line summary').fill('A summary changed after the save.');
        await expect(creator(page)).toContainText('Unsaved changes · kept in this browser');

        // A reload of the address opens the same scenario with the change the browser kept.
        await expect(page).toHaveURL(new RegExp(`[?&]scenario=${id}(&|$)`));
        await page.waitForTimeout(500);
        await page.reload();
        await expect(creator(page).getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible();
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await expect(field(page, 'One-line summary')).toHaveValue('A summary changed after the save.');
        await expect(creator(page)).toContainText('Unsaved changes · kept in this browser');

        // Discard changes asks first, and goes back to the saved version.
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menu', { name: 'More for this scenario', exact: true }).getByRole('menuitem', { name: /^Discard changes/ }).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('Discard the changes since your last save?');
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(field(page, 'One-line summary')).toHaveValue('A summary changed after the save.');
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Discard changes/ }).click();
        await dialog.getByRole('button', { name: 'Discard', exact: true }).click();
        await expect(field(page, 'One-line summary')).not.toHaveValue('A summary changed after the save.');
        await expect(creator(page)).toContainText(/Saved (just now|\d+ minutes? ago)/);

        // All scenarios asks nothing; the scenario stands in Your scenarios and opens from there.
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();
        await expect(page).not.toHaveURL(/[?&]scenario=/);
        const row = yours.getByRole('option', { name: new RegExp('^' + plain(title)) });
        await expect(row).toContainText(/Draft · edited/);
        await row.click();
        await expect(creator(page).getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible();

        // Delete asks first, then removes it from the server and from this browser.
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Delete/ }).click();
        await expect(dialog).toContainText(`Delete ${title} from this server and this browser?`);
        await dialog.getByRole('button', { name: 'Keep it', exact: true }).click();
        await expect(creator(page)).toBeVisible();
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Delete/ }).click();
        await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
        await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
        await expect(yours.getByRole('option', { name: new RegExp('^' + plain(title)) })).toHaveCount(0);
        const mine = await (await page.request.get(STUDIO_RUN_SERVER + '/scenarios/mine')).json();
        expect(mine.scenarios.map((entry: { id: string }) => entry.id)).not.toContain(id);

        // An address that names a scenario nothing holds opens the start with its sentence.
        await page.goto(STUDIO_RUN_SERVER + studio + '&scenario=nothing-here');
        await expect(page.getByText('No scenario with the id nothing-here is in this browser or on this server. Start from one below, or drop its file.', { exact: true })).toBeVisible();
      });

      test('an id another of the visitor\'s scenarios has, or the server holds, is never saved over unasked', async ({ page }, testInfo) => {
        test.setTimeout(90_000);
        await page.goto(STUDIO_RUN_SERVER + studio);
        // Ids of each attempt's own: a retry is another visitor.
        const first = { title: `First Harbour ${width} ${look} ${testInfo.retry}`, id: `first-harbour-${width}-${look}-${testInfo.retry}` };
        const second = { title: `Second Harbour ${width} ${look} ${testInfo.retry}`, id: `second-harbour-${width}-${look}-${testInfo.retry}` };
        const save = keys(page).getByRole('button', { name: 'Save', exact: true });
        /** The title this browser keeps under an id, and the name the server holds under it. */
        const keptTitle = (id: string) => page.evaluate(key => (JSON.parse(localStorage.getItem('paracosm:studioScenarios') ?? '{}')[key] ?? {}).title as string | undefined, id);
        const mine = async () => (await (await page.request.get(STUDIO_RUN_SERVER + '/scenarios/mine')).json()).scenarios as Array<{ id: string; name: string }>;

        await startRow(page, 'Template').click();
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Title').fill(first.title);
        await expect(field(page, 'Id')).toHaveValue(first.id);
        await save.click();
        await expect(creator(page)).toContainText('Saved just now');
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();

        // A second scenario whose Id field takes the first one's id writes over neither copy of the first.
        await startRow(page, 'Template').click();
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Title').fill(second.title);
        await expect(field(page, 'Id')).toHaveValue(second.id);
        await expect.poll(() => keptTitle(second.id)).toBe(second.title);
        await field(page, 'Id').fill(first.id);
        await field(page, 'One-line summary').fill('The second scenario, under the first one\'s id.');
        // The check follows a change by 300 ms, and the browser's copy follows the check.
        await page.waitForTimeout(800);
        expect(await keptTitle(first.id)).toBe(first.title);
        expect(await keptTitle(second.id)).toBe(second.title);
        await save.click();
        await expect(page.getByText('You have a scenario with this id.', { exact: false })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Save over it', exact: true })).toBeVisible();
        expect((await mine()).find(row => row.id === first.id)?.name).toBe(first.title);
        expect(await keptTitle(first.id)).toBe(first.title);
        // Change the id puts the Id field in hand.
        await page.getByRole('button', { name: 'Change the id', exact: true }).click();
        await expect(field(page, 'Id')).toBeFocused();

        // An id the server holds for every visitor is refused, and the id it offers is set in the text as it stands at the press.
        await field(page, 'Id').fill('mars-genesis');
        await save.click();
        await expect(page.getByText('mars-genesis is the id of a scenario this server already holds.', { exact: false })).toBeVisible();
        await field(page, 'One-line summary').fill('Changed after the refusal.');
        await page.getByRole('button', { name: 'Use mars-genesis-copy', exact: true }).click();
        await expect(field(page, 'Id')).toHaveValue('mars-genesis-copy');
        await expect(field(page, 'One-line summary')).toHaveValue('Changed after the refusal.');
        await expect(creator(page)).toContainText('Saved just now');
        expect((await mine()).map(row => row.id)).toContain('mars-genesis-copy');

        // Save over it is the visitor's own word: the first scenario's id then holds the second, here and on the server.
        await field(page, 'Id').fill(first.id);
        await save.click();
        await page.getByRole('button', { name: 'Save over it', exact: true }).click();
        await expect(creator(page)).toContainText('Saved just now');
        expect((await mine()).find(row => row.id === first.id)?.name).toBe(second.title);
        await expect.poll(() => keptTitle(first.id)).toBe(second.title);
        await forget(page, first.id, 'mars-genesis-copy');
      });

      test('a scenario the server let go says so when it opens, and Run prepares it again', async ({ page }, testInfo) => {
        test.setTimeout(120_000);
        await page.goto(STUDIO_RUN_SERVER + studio);
        await startRow(page, 'Template').click();
        // An id of each attempt's own: a retry is another visitor.
        const title = `Let Go ${width} ${look} ${testInfo.retry}`;
        const id = `let-go-${width}-${look}-${testInfo.retry}`;
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        await field(page, 'Title').fill(title);
        await expect(field(page, 'Id')).toHaveValue(id);
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        // The Run tab reads pick= and then takes it out of the address; its heading names the scenario it opened.
        const opened = new RegExp(`/sim\\?tab=quickstart(&pick=${id})?$`);
        const runHeading = page.getByRole('heading', { name: title, level: 1, exact: true });
        await keys(page).getByRole('button', { name: 'Run', exact: true }).click();
        await expect(page).toHaveURL(opened, { timeout: 30_000 });
        await expect(runHeading).toBeVisible();

        // The server lets go of the draft and of the preparation, as it does at a restart; the browser keeps its copy.
        expect(await page.evaluate(key => fetch(`/scenarios/mine?id=${key}`, { method: 'DELETE' }).then(res => res.status), id)).toBe(200);
        await page.goto(`${STUDIO_RUN_SERVER}${studio}&scenario=${id}`);
        await expect(creator(page).getByRole('heading', { name: title, level: 2, exact: true })).toBeVisible();
        await expect(creator(page)).toContainText('Kept in this browser. This server let it go; Save puts it back.');
        await expect(page.getByText('Run prepares this scenario first.')).toBeVisible();
        const prepared = page.waitForResponse(response => new URL(response.url()).pathname === '/compile' && response.request().method() === 'POST');
        await keys(page).getByRole('button', { name: 'Run', exact: true }).click();
        expect((await prepared).status()).toBe(200);
        await expect(page).toHaveURL(opened, { timeout: 30_000 });
        await expect(runHeading).toBeVisible();
        await forget(page, id);
      });

      test('captures Studio Author @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
        // The start's rows carry their figures once their files answer.
        if (capture === 'after') await expect(startRow(page, 'T2D + GLP-1 Care')).toContainText('1 person · 5 departments · 6 turns');
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-${width}-${look}.png` });
      });

      test('captures the form of a built-in copy @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-form-${width}-${look}.png` });
      });

      test('captures the leaders of a built-in copy @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await startRow(page, 'Mars Genesis').click();
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        if (width < 1100) await viewTab(page, 'Form').click().catch(() => undefined);
        // Below 600 px the section is shut until its heading is pressed.
        const leaders = section(page, 'Leaders');
        if ((await leaders.getAttribute('aria-expanded')) !== 'true') await leaders.click();
        await leaders.evaluate(el => el.scrollIntoView({ block: 'start' }));
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-leaders-${width}-${look}.png` });
      });

      test('captures a scenario opened by Edit this scenario @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto('/sim?tab=studio&edit=mars-genesis&from=run');
        // Before, the address opens the tab's start; after, the scenario as the visitor's copy with its arrival line.
        if (capture === 'after') await expect(page.getByTestId('kind-line')).toContainText('Mars Genesis is built in.');
        else await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-edit-${width}-${look}.png` });
      });

      test('captures where Settings held the scenario editor @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto('/sim?tab=settings');
        // Before, the editor stands in Settings; after, one line that says where scenario files are edited.
        if (capture === 'after') {
          const line = page.getByTestId('settings-scenarios-line');
          await expect(line).toBeVisible();
          await line.evaluate(el => el.scrollIntoView({ block: 'center' }));
        } else {
          await expect(page.locator('#root .sh-bar[data-measured]')).toBeVisible();
          await page.getByRole('textbox', { name: 'Scenario JSON editor' }).first().scrollIntoViewIfNeeded({ timeout: 10_000 }).catch(() => undefined);
        }
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-settings-${width}-${look}.png` });
      });

      test('captures the creator\'s More @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await startRow(page, 'Template').click();
        await expect(creator(page).getByRole('heading', { name: 'My scenario', level: 2, exact: true })).toBeVisible();
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await expect(page.getByRole('menu', { name: 'More for this scenario', exact: true })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-more-${width}-${look}.png` });
      });

      test('captures Ground it @studio-author-picture', async ({ page }) => {
        // New with this step: there is nothing of it to draw before.
        test.skip(capture !== 'after', 'Capture workflow only');
        await page.goto(studio);
        await startRow(page, 'Template').click();
        await keys(page).getByRole('button', { name: 'More', exact: true }).click();
        await page.getByRole('menuitem', { name: /^Ground it/ }).click();
        const ground = page.getByRole('region', { name: 'Ground it', exact: true });
        await ground.getByRole('textbox', { name: 'Brief', exact: true }).fill('A harbour town floods every spring. The council has one season to choose between a wall and moving the lower streets.');
        await ground.getByRole('checkbox', { name: 'Search the web' }).check();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-ground-${width}-${look}.png` });
      });

      test('captures a scenario file with two problems @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await choose(page, jsonFile('two-problems.json', Buffer.from(twoProblems().text)));
        await expect(problems(page).getByRole('status')).toHaveText('2 problems');
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-scenario-${width}-${look}.png` });
      });
    });
  }
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Studio Author fits 320 px in the ${colorScheme} look`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 320, height: 780 }, colorScheme });
    try {
      await page.goto(SERVERS.dashboard + studio);
      await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
      const overflowing = await page.locator('html, body, #root, main, #tabpanel-studio')
        .evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth).map(el => el.tagName));
      expect(overflowing).toEqual([]);
    } finally {
      await page.close();
    }
  });
}
