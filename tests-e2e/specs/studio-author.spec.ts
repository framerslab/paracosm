import { readFileSync } from 'node:fs';
import { expect, test, type FileChooser, type Page } from '@playwright/test';
import { lookOf, openTab, SERVERS } from '../support/frame.js';
import { FIGURES, measureText } from '../support/readability.js';

const capture = process.env.STUDIO_AUTHOR_CAPTURE;
const studio = '/sim?tab=studio';
const area = (page: Page) => page.getByRole('region', { name: 'Open a file', exact: true });
const confirmLoad = /^(Load|Load anyway|Replace current simulation)$/;
const instruction = 'Drop a saved run, a bundle of runs or a scenario file. Bundles can be up to 10 MB.';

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
const jsonField = (page: Page) => page.getByRole('textbox', { name: 'Scenario JSON', exact: true });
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

      test('shows one readable file area in the frame', async ({ page }) => {
        await page.goto(studio);
        const main = page.getByRole('main', { name: 'Studio', exact: true });
        const box = area(page);
        const line = box.getByText(instruction, { exact: true });
        const key = box.getByRole('button', { name: 'Choose a file', exact: true });
        await expect(line).toBeVisible();
        await expect(main.getByRole('tab', { name: 'Author' })).toHaveAttribute('aria-selected', 'true');
        await expect(main.getByRole('tab', { name: 'Branches' })).toBeVisible();
        await expect(main.getByRole('region', { name: 'How to author a RunArtifact JSON' })).toHaveCount(0);
        await expect(main.getByRole('link', { name: /Open Settings|Read the cookbook|Browse example scenarios/i })).toHaveCount(0);
        await expect(main.getByRole('button', { name: /Open a run file|Drop a paracosm RunArtifact JSON/ })).toHaveCount(0);
        await expect(box.locator('input[type="file"]')).toHaveAttribute('accept', '.json');

        expect((await lookOf(page)).scheme).toBe(look);
        const light = look === 'light';
        await expect(line).toHaveCSS('color', light ? 'rgb(26, 18, 8)' : 'rgb(245, 240, 228)');
        const [body] = await measureText(page, line, { unroundedContrast: true });
        expect(body?.ratio).toBeGreaterThanOrEqual(12);
        await expect(box).toHaveCSS('background-color', light ? 'rgb(243, 234, 218)' : 'rgb(20, 17, 14)');
        await expect(box).toHaveCSS('border-top-style', 'dashed');
        await expect(box).toHaveCSS('border-top-color', light ? 'rgb(106, 92, 68)' : 'rgb(168, 152, 120)');
        const target = (await key.boundingBox())!;
        expect(target.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
        expect(target.width).toBeGreaterThanOrEqual(160);
        const header = (await page.locator('#root .sh-bar[data-measured]').boundingBox())!;
        const content = (await page.locator('#tabpanel-studio').boundingBox())!;
        expect(content.x).toBeGreaterThanOrEqual(header.x - 1);
        expect(content.x + content.width).toBeLessThanOrEqual(header.x + header.width + 1);

        const before = await box.boundingBox();
        const transfer = await page.evaluateHandle(() => {
          const data = new DataTransfer();
          data.items.add(new File(['{}'], 'drag.json', { type: 'application/json' }));
          return data;
        });
        await box.dispatchEvent('dragover', { dataTransfer: transfer });
        await expect(box.getByText('Drop to open', { exact: true })).toBeVisible();
        await expect(box).toHaveCSS('border-top-color', light ? 'rgb(107, 71, 0)' : 'rgb(232, 180, 74)');
        expect(await box.boundingBox()).toEqual(before);
        await transfer.dispose();
      });

      test('opens a run saved from Watch and focuses its heading', async ({ page }, testInfo) => {
        await page.goto(SERVERS.replay + studio);
        await openTab(page, 'library');
        await page.getByRole('region', { name: 'Saved runs' })
          .getByRole('link', { name: /(?=.*Aria Chen)(?=.*Dietrich Voss)(?=.*Mars Genesis)/i }).click();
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
        await expect(area(page).getByRole('status')).toHaveText('Opening the run on Watch…');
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
          [jsonFile('notes.json', Buffer.from('These are notes.')), 'This file is not JSON.'],
          [jsonFile('notes-object.json', Buffer.from(JSON.stringify({ title: 'Notes', lines: ['one', 'two'] }))), 'This JSON is not a run, a bundle of runs or a scenario.'],
          [bundle(64), 'A bundle holds 50 runs at most; this one holds 64.'],
          [padTo14MB(bundle(12)), 'This file is 14 MB; the most is 10 MB.'],
        ] as const;
        for (const [index, [file, reason]] of cases.entries()) {
          await choose(page, file, index === 0 ? 'Choose a file' : 'Choose another file');
          await expect(area(page).getByRole('status')).toHaveText(`⚠ ${reason}`);
          await expect(area(page).getByRole('button', { name: 'Choose another file', exact: true })).toBeEnabled();
        }
        await choose(page, bundle(12), 'Choose another file');
        await expect(page.getByRole('button', { name: 'Promote bundle (12)' })).toBeVisible();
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

        // Open another file leaves the creator for the file area.
        await creator(page).getByRole('button', { name: 'Open another file' }).click();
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
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(64);
        const back = creator(page).getByRole('button', { name: 'Open another file' });
        expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
        // The head is one row: the key and the title share it.
        const title = creator(page).getByRole('heading', { level: 2 });
        const [backBox, titleBox] = [(await back.boundingBox())!, (await title.boundingBox())!];
        expect(titleBox.x).toBeGreaterThanOrEqual(backBox.x + backBox.width);
        expect(titleBox.y).toBeLessThan(backBox.y + backBox.height);
        // On a phone the list stands first while a problem stands, under a heading that opens and shuts it.
        const [listBox, fieldBox] = [(await problems(page).boundingBox())!, (await jsonField(page).boundingBox())!];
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
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-${width}-${look}.png` });
      });

      test('captures a scenario file with two problems @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await choose(page, jsonFile('two-problems.json', Buffer.from(twoProblems().text)));
        // Before this change the file area refused a scenario file; after it the creator lists its problems.
        if (capture === 'before') await expect(area(page).getByRole('status')).toHaveText(/^⚠ /);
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
