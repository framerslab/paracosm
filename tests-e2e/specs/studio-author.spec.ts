import { readFileSync } from 'node:fs';
import { expect, test, type FileChooser, type Page } from '@playwright/test';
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
const BUILTIN_NAMES = ['Mars Genesis', 'Lunar Outpost', 'Deep Ocean Station', 'Atlas Lab', 'Q-Scope Corp', 'Dual Superintelligence Council', 'T2D + GLP-1 Care'];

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
      await page.getByRole('button', { name: 'Drop another', exact: true }).click();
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

        // Blank, Template and the seven built-ins by name, in the list's order.
        const options = startList(page).getByRole('option');
        await expect(options).toHaveCount(9);
        await expect(options.locator('span:first-child')).toHaveText(['Blank', 'Template', ...BUILTIN_NAMES]);
        await expect(startRow(page, 'Blank')).toContainText('The parts every scenario needs, empty.');
        await expect(startRow(page, 'Template')).toContainText('A small scenario that runs as it is: 2 departments, 2 measures, 6 turns.');
        await expect(startList(page).getByText('Built-in scenarios', { exact: true })).toBeVisible();
        await expect(startList(page).getByText('Each opens as your copy.', { exact: true })).toBeVisible();
        // Each built-in's summary and figures come from its own file.
        await expect(startRow(page, 'Mars Genesis')).toContainText('Two leaders decide how a Mars colony uses its people and supplies.');
        await expect(startRow(page, 'Mars Genesis')).toContainText('100 people · 5 departments · 6 turns');
        await expect(startRow(page, 'T2D + GLP-1 Care')).toContainText('1 person · 5 departments · 6 turns');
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
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        expect(JSON.parse(await jsonField(page).inputValue())).toEqual(JSON.parse(templateText));
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();

        // Blank: the problems list names each part a scenario needs, the title first, in the file's order.
        await startRow(page, 'Blank').click();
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
        await expect(problems(page).getByRole('status')).toHaveText('No problems');
        const copy = JSON.parse(await jsonField(page).inputValue());
        const mars = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));
        expect(copy.id).toBe('mars-genesis-copy');
        expect({ ...copy, id: mars.id, labels: { ...copy.labels, name: mars.labels.name } }).toEqual(mars);
        expect(copy.knowledgeRef).toBe('mars-knowledge.json');
        await creator(page).getByRole('button', { name: 'All scenarios' }).click();

        // The file itself, chosen, opens as that copy too.
        await choose(page, jsonFile('mars.json', readFileSync(new URL('../../scenarios/mars.json', import.meta.url))));
        await expect(creator(page).getByRole('heading', { name: 'Mars Genesis copy', level: 2, exact: true })).toBeVisible();
        expect(JSON.parse(await jsonField(page).inputValue()).id).toBe('mars-genesis-copy');
      });

      test('a built-in whose file does not load says so, and Try again loads it', async ({ page }) => {
        let failing = true;
        await page.route(url => url.pathname === '/scenario/source', route => (failing ? route.fulfill({ status: 500, json: { error: 'down' } }) : route.continue()));
        await page.goto(studio);
        await expect(startRow(page, 'Mars Genesis')).toContainText('Its figures did not load.');
        const status = area(page).getByRole('status').filter({ hasText: 'The scenario list did not load.' });
        await expect(status).toBeVisible();
        // Blank and Template stand in the page and open all the same.
        await expect(startRow(page, 'Template')).toContainText('A small scenario that runs as it is');
        await startRow(page, 'Lunar Outpost').click();
        await expect(startRow(page, 'Lunar Outpost')).toContainText('Lunar Outpost did not open. Try again.');
        failing = false;
        await status.getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(startRow(page, 'Mars Genesis')).toContainText('100 people · 5 departments · 6 turns');
        await expect(status).toHaveCount(0);
      });

      test('the JSON pane numbers its lines, says where the caret is, formats and copies', async ({ page, context }) => {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.goto(studio);
        await startRow(page, 'Template').click();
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
        await jsonField(page).evaluate((el: HTMLTextAreaElement) => { el.setSelectionRange(0, 0); el.dispatchEvent(new Event('select', { bubbles: true })); });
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
          [jsonFile('notes-object.json', Buffer.from(JSON.stringify({ title: 'Notes', lines: ['one', 'two'] }))), 'This JSON is not a run, a bundle of runs or a scenario.'],
          [bundle(64), 'A bundle holds 50 runs at most; this one holds 64.'],
          [padTo14MB(bundle(12)), 'This file is 14 MB; the most is 10 MB.'],
        ] as const;
        for (const [index, [file, reason]] of cases.entries()) {
          await choose(page, file, index === 0 ? 'Choose a file' : 'Choose another file');
          await expect(fileStatus(page)).toHaveText(`⚠ ${reason}`);
          await expect(area(page).getByRole('button', { name: 'Choose another file', exact: true })).toBeEnabled();
        }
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

      test('captures Studio Author @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
        // The start's rows carry their figures once their files answer.
        if (capture === 'after') await expect(startRow(page, 'T2D + GLP-1 Care')).toContainText('1 person · 5 departments · 6 turns');
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-${width}-${look}.png` });
      });

      test('captures a scenario file with two problems @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await choose(page, jsonFile('two-problems.json', Buffer.from(twoProblems().text)));
        // Before this change the file area refused a scenario file; after it the creator lists its problems.
        if (capture === 'before') await expect(area(page).getByRole('status').first()).toHaveText(/^⚠ /);
        else await expect(problems(page).getByRole('status')).toHaveText('2 problems');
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
