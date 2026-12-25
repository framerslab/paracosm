/**
 * Run sets its own figures and remembers the run it starts.
 *
 * What it holds the Run tab to:
 * - Change, at the figures' end, opens five fields in the scenario's own words:
 *   turns, the time a turn covers, the start, the people and the seed. A figure
 *   holds as it is typed: the figures line, Start and the tab row's line say it,
 *   Start posts it, and it is there after a reload, for that scenario alone.
 * - A figure out of range says its range and keeps the last good one. Put back
 *   gives the scenario's own.
 * - A free run stops turns and people at the demo's figures, says so, and takes
 *   less.
 * - The figures' old address in Settings and GET /setup open them on Run, with
 *   the focus on Turns.
 * - Run again starts the run Start started, with its seed raised by one.
 * - The reader of a built-in scenario links to its file on GitHub.
 * - The reader's Details key opens the details of any scenario: a built-in's
 *   show its file and its launch recipe in TypeScript and curl, a scenario of
 *   Yours shows when it was compiled, its brief and its curl recipe, Copy puts
 *   the recipe on the clipboard, and the run the curl recipe posts is the run
 *   Start posts. The reader's keys stay on one row on a phone.
 * - At 320 to 1,440 px in both looks each word and edge meets the first
 *   screen's reading figures, each target is 44 px tall, nothing scrolls
 *   sideways, and the automated WCAG 2.2 A and AA check finds nothing.
 *
 * Runs on the hosted demo's server (port 3470) with a made-up key. Each POST
 * /setup is held here and answered by the test, so no run starts and no free
 * run is spent. The details' recent runs are answered here too: that server
 * keeps no run history.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axeFindings, FIRST_SCREEN, measureReadability } from '../support/first-screen-measure.js';
import { scaleText } from '../support/frame.js';
import { againItem } from '../support/run-again.js';
import { answerConsent } from '../support/settings.js';
import { pressStart, startKey } from '../support/start-run.js';

const HOSTED = 'http://127.0.0.1:3470';
type Body = Record<string, unknown>;
type Figure = 'turns' | 'timePerTurn' | 'startTime' | 'population' | 'seed';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the fixture servers.');
test.use({ baseURL: HOSTED, locale: 'en-US' });

const figures = (page: Page): Locator => page.getByTestId('scenario-figures');
const change = (page: Page): Locator => page.getByRole('button', { name: 'Change the run’s figures', exact: true });
const done = (page: Page): Locator => page.getByRole('button', { name: 'Done with the run’s figures', exact: true });
const form = (page: Page): Locator => page.getByTestId('run-figures');
const field = (page: Page, name: Figure): Locator => form(page).locator(`[data-figure-field="${name}"]`);
const changedLine = (page: Page): Locator => page.getByTestId('run-figures-changed');

async function openRun(page: Page, { key = true }: { key?: boolean } = {}): Promise<void> {
  if (key) await page.addInitScript(() => sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"fixture-openai"}'));
  await page.goto('/sim');
  await answerConsent(page);
  await expect(figures(page)).toBeVisible();
}

/** Answers every POST /setup with `answer` and keeps its body. */
async function holdRuns(page: Page, answer: { status: number; json: object } = { status: 503, json: { error: 'The test holds this request.' } }): Promise<Body[]> {
  const bodies: Body[] = [];
  await page.route('**/setup', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    bodies.push(route.request().postDataJSON() as Body);
    await route.fulfill(answer);
  });
  return bodies;
}

test('a figure set on Run is said, posted and kept, for its own scenario', async ({ page }) => {
  const runs = await holdRuns(page);
  await openRun(page);
  await change(page).click();
  await expect(done(page)).toBeFocused();
  await expect(done(page)).toHaveAttribute('aria-expanded', 'true');
  for (const [name, label, value] of [
    ['turns', 'Turns', '6'], ['timePerTurn', 'Years a turn', '8'], ['startTime', 'Start year', '2035'],
    ['population', 'Colonists', '100'], ['seed', 'Seed', '950'],
  ] as const) {
    await expect(form(page).getByRole('textbox', { name: label, exact: true })).toHaveValue(value);
    await expect(field(page, name)).toHaveValue(value);
  }
  await expect(changedLine(page)).toHaveCount(0);

  await field(page, 'turns').fill('4');
  await field(page, 'timePerTurn').fill('2');
  await field(page, 'population').fill('240');
  await expect(figures(page)).toContainText('240 people');
  await expect(figures(page)).toContainText('4 turns');
  await expect(page.getByTestId('scenario-sentences')).toContainText('play for 4 turns');
  await expect(startKey(page)).toContainText('4 turns, on your own API key');
  await expect(changedLine(page)).toContainText('Changed from the scenario’s own: turns, years a turn, colonists.');
  await pressStart(page);
  await expect.poll(() => runs.length).toBe(1);
  expect(runs[0]).toMatchObject({ turns: 4, timePerTurn: 2, startTime: 2035, population: 240, seed: 950, quickstart: { scenarioId: 'mars-genesis' } });

  // They are there after a reload, with the fields shut, and another scenario has its own.
  await page.reload();
  await expect(figures(page)).toContainText('240 people');
  await expect(form(page)).toHaveCount(0);
  expect((await page.request.post(`${HOSTED}/scenario/switch`, { data: { id: 'lunar-outpost' } })).ok()).toBe(true);
  await page.reload();
  await expect(figures(page)).toContainText('50 people');
  await expect(figures(page)).toContainText('8 turns');
  expect((await page.request.post(`${HOSTED}/scenario/switch`, { data: { id: 'mars-genesis' } })).ok()).toBe(true);
  await page.reload();
  await change(page).click();
  await expect(field(page, 'turns')).toHaveValue('4');

  // An emptied time a turn is the scenario's own, and Put back gives the rest.
  await field(page, 'timePerTurn').fill('');
  await field(page, 'timePerTurn').blur();
  await expect(field(page, 'timePerTurn')).toHaveValue('8');
  await changedLine(page).getByRole('button', { name: 'Put back', exact: true }).press('Enter');
  await expect(changedLine(page)).toHaveCount(0);
  await expect(field(page, 'turns')).toBeFocused();
  await expect(figures(page)).toContainText('100 people');
  await expect(figures(page)).toContainText('6 turns');
  await done(page).click();
  await expect(form(page)).toHaveCount(0);
  await expect(change(page)).toBeFocused();
});

test('a figure out of range says its range and keeps the last good one', async ({ page }) => {
  const runs = await holdRuns(page);
  await openRun(page);
  await change(page).click();
  const refused = page.getByTestId('run-figures-refused');
  // Mars Genesis names five key people, and each is in every run.
  for (const [name, text, words, kept] of [
    ['turns', '101', 'Turns: choose 1 to 100.', '10'],
    ['turns', '0', 'Turns: choose 1 to 100.', '10'],
    ['timePerTurn', '51', 'Years a turn: choose 1 to 50.', '5'],
    ['population', '4', 'Colonists: choose 5 to 2,000.', '100'],
    ['seed', 'x', 'Seed: choose 0 to 4,294,967,295.', '950'],
  ] as const) {
    await field(page, name).fill(text);
    await expect(refused).toHaveText(words);
    await expect(field(page, name)).toHaveAttribute('aria-invalid', 'true');
    await expect(field(page, name)).toHaveAccessibleDescription(words);
    await field(page, name).blur();
    await expect(refused).toHaveCount(0);
    if ((name === 'turns' && text === '101') || name === 'timePerTurn') {
      await expect(field(page, name)).toHaveValue(name === 'turns' ? '6' : '8');
      await field(page, name).fill(kept);
      await field(page, name).blur();
    }
    await expect(field(page, name)).toHaveValue(kept);
  }
  await pressStart(page);
  await expect.poll(() => runs.length).toBe(1);
  expect(runs[0]).toMatchObject({ turns: 10, timePerTurn: 5, population: 100, seed: 950 });
});

test('a refused figure gives back the one before it, not the digits typed on the way', async ({ page }) => {
  await openRun(page, { key: false });
  await change(page).click();
  await field(page, 'turns').fill('4');
  await field(page, 'turns').blur();
  await field(page, 'turns').press('ControlOrMeta+a');
  await field(page, 'turns').pressSequentially('12');
  await expect(page.getByTestId('run-figures-refused')).toHaveText('Turns: choose 1 to 6.');
  await expect(startKey(page)).toContainText('4 turns, about');
  await field(page, 'turns').blur();
  await expect(field(page, 'turns')).toHaveValue('4');
});

test('a free run stops at the demo’s turns and people, and takes less', async ({ page }) => {
  const runs = await holdRuns(page);
  await openRun(page, { key: false });
  await change(page).click();
  await expect(field(page, 'turns')).toHaveValue('6');
  await expect(field(page, 'population')).toHaveValue('30');
  await expect(field(page, 'turns')).toHaveAccessibleDescription(/^Up to 6 on a free\srun$/);
  await expect(field(page, 'population')).toHaveAccessibleDescription(/^Up to 30 on a free\srun$/);
  await field(page, 'turns').fill('7');
  await expect(page.getByTestId('run-figures-refused')).toHaveText('Turns: choose 1 to 6.');
  await field(page, 'turns').fill('3');
  await field(page, 'population').fill('20');
  await expect(page.getByTestId('scenario-demo-cap')).toHaveText('The demo runs 20 colonists and 3 of 5 departments for 3 turns.');
  await expect(startKey(page)).toContainText('3 turns, about');
  await pressStart(page);
  await expect.poll(() => runs.length).toBe(1);
  expect(runs[0]).toMatchObject({ turns: 3, population: 20 });
});

for (const [from, path] of [['their old address in Settings', '/sim?tab=settings&focus=run-settings'], ['GET /setup', '/setup']] as const) {
  test(`${from} opens the figures on Run, with the focus on Turns`, async ({ page }) => {
    // The consent bar is left alone: a press on it would take the focus.
    await page.goto(path);
    await expect(page).toHaveURL(/[?&]tab=quickstart(&|$)/);
    await expect(field(page, 'turns')).toBeFocused();
    await expect(field(page, 'turns')).toBeInViewport();
  });
}

test('Run again starts the run Start started, with its seed raised by one', async ({ page }) => {
  // A finished run, so the run actions menu offers Run again.
  await page.route(/\/events(\?|$)/, route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\n',
  }));
  const runs = await holdRuns(page, { status: 200, json: { redirect: '/sim' } });
  await openRun(page);
  await change(page).click();
  await field(page, 'turns').fill('4');
  await field(page, 'seed').fill('41');
  await pressStart(page);
  await expect.poll(() => runs.length).toBe(1);
  await page.waitForURL(url => url.searchParams.get('tab') === 'sim');

  // What the browser keeps of it holds no key.
  const kept = await page.evaluate(() => localStorage.getItem('paracosm:lastLaunchConfig'));
  expect(kept).toContain('"seed":41');
  expect(kept).not.toContain('fixture-openai');

  await page.goto('/sim?tab=sim');
  await (await againItem(page)).click();
  await expect.poll(() => runs.length).toBe(2);
  expect(runs[1]).toMatchObject({ scenarioId: 'mars-genesis', turns: 4, seed: 42, population: 100, startTime: 2035, apiKey: 'fixture-openai' });
  expect(runs[1].actors).toEqual(runs[0].actors);
});

test('Run again with no run kept says to start one on Run', async ({ page }) => {
  await page.route(/\/events(\?|$)/, route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\n',
  }));
  const runs = await holdRuns(page);
  await openRun(page);
  await page.goto('/sim?tab=sim');
  await (await againItem(page)).click();
  await expect(page.getByRole('alert').filter({ hasText: 'This browser keeps no earlier run of Mars Genesis. Press Start on Run first.' })).toBeVisible();
  expect(runs).toEqual([]);
});

test('the reader of a built-in scenario links to its file on GitHub', async ({ page }) => {
  await openRun(page);
  await page.getByTestId('scenario-read-all').click();
  const link = page.getByTestId('scenario-reader').getByRole('link', { name: 'The file on GitHub', exact: true });
  await expect(link).toHaveAttribute('href', 'https://github.com/framerslab/paracosm/blob/master/scenarios/mars.json');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

const MARS_FILE = 'https://github.com/framerslab/paracosm/blob/master/scenarios/mars.json';
/** The brief a scenario of Yours was compiled from, in these tests. */
const YOURS_BRIEF = 'A harbour town has six hours before a storm surge. Two harbour masters decide which piers to clear first, whom to move inland and what to tell the fishing fleet.';

/** Answers the recent runs the details ask for: the server here keeps no run history. */
async function answerRecentRuns(page: Page): Promise<void> {
  await page.route(url => url.pathname === '/api/v1/runs', route => route.fulfill({
    json: { runs: [
      { runId: 'run-details-1', createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), actorName: 'Aria Chen', actorArchetype: 'The Visionary', costUSD: 0.42, durationMs: 204_000 },
      { runId: 'run-details-2', createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), actorName: 'Dietrich Voss', actorArchetype: 'The Engineer', costUSD: 0.39, durationMs: 198_000 },
    ] },
  }));
}

/**
 * Lists Mars Genesis as a scenario compiled from a brief three days ago: one of Yours. The server gives the
 * brief to the visitor whose compile made the scenario, so with `brief` null the row is another visitor's compile.
 */
async function listMarsAsYours(page: Page, brief: string | null = YOURS_BRIEF): Promise<void> {
  await page.route('**/scenarios', async route => {
    const response = await route.fetch();
    const body = await response.json() as { scenarios: Array<{ id: string }> };
    await route.fulfill({ response, json: { ...body, scenarios: body.scenarios.map(row => (row.id === 'mars-genesis'
      ? { ...row, description: 'Custom compiled scenario', source: 'compiled', compiledAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), ...(brief === null ? {} : { seedText: brief }) }
      : row)) } });
  });
}

/** Opens the reader of the scenario on Run, where it is shut, and its details from the Details key. */
async function openDetails(page: Page): Promise<Locator> {
  const reader = page.getByTestId('scenario-reader');
  if (!(await reader.isVisible())) await page.getByTestId('scenario-read-all').click();
  await reader.getByRole('button', { name: 'Details', exact: true }).click();
  const details = page.getByRole('dialog', { name: 'Scenario detail: Mars Genesis' });
  await expect(details).toBeVisible();
  return details;
}

/** The recipe on screen, as text. */
const recipeText = async (details: Locator): Promise<string> => (await details.locator('pre code').textContent()) ?? '';

/** Presses Copy for `language`, once the key reads Copy, and reads the clipboard: it holds the recipe on screen. */
async function expectCopied(page: Page, details: Locator, language: 'TypeScript' | 'curl'): Promise<void> {
  const copy = details.getByRole('button', { name: `Copy ${language} recipe`, exact: true });
  await expect(copy).toHaveText('Copy');
  await copy.click();
  await expect(copy).toHaveText('Copied ✓');
  const shown = await recipeText(details);
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
}

test('the details of a built-in scenario show its file and its launch recipe, and the curl recipe posts the run Start posts', async ({ page, request }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: HOSTED });
  const runs = await holdRuns(page);
  await answerRecentRuns(page);
  await openRun(page);
  const details = await openDetails(page);

  // Its source is its file. A built-in has no compile date and no brief, and the drawer draws no row for them.
  const source = details.getByTestId('scenario-detail-source');
  await expect(source).toContainText('Built-in');
  const file = source.getByRole('link', { name: 'scenarios/mars.json on GitHub', exact: true });
  await expect(file).toHaveAttribute('href', MARS_FILE);
  await expect(file).toHaveAttribute('target', '_blank');
  await expect(file).toHaveAttribute('rel', 'noopener noreferrer');
  expect((await file.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(details.locator('dt', { hasText: 'Compiled' })).toHaveCount(0);
  await expect(details.getByRole('heading', { name: 'Brief', exact: true })).toHaveCount(0);
  await expect(details.locator('footer')).toHaveCount(0);
  for (const value of await details.locator('dl dd').allTextContents()) expect(value.trim()).not.toBe('');
  await expect(details.getByRole('heading', { name: 'Leader presets', exact: true })).toBeVisible();
  await expect(details.getByText('Dietrich Voss', { exact: true }).first()).toBeVisible();

  // View as code: TypeScript from the package's own export, then curl against this server.
  await details.getByRole('button', { name: 'View as code', exact: true }).click();
  await expect(details.getByRole('tab')).toHaveText(['TypeScript', 'curl']);
  await expect(details.getByRole('tab', { name: 'TypeScript', exact: true })).toHaveAttribute('aria-selected', 'true');
  const typescript = await recipeText(details);
  expect(typescript.split('\n')[0]).toBe("import { WorldModel, marsScenario as scenario } from 'paracosm';");
  expect(typescript).toContain('const wm = WorldModel.fromScenario(scenario);');
  expect(typescript).toContain('"name": "Aria Chen"');
  expect(typescript).toContain('"unit": "Colony Alpha"');
  expect(typescript).toContain('"unit": "Colony Beta"');
  expect(typescript).not.toContain('readFile');
  await expectCopied(page, details, 'TypeScript');

  await details.getByRole('tab', { name: 'curl', exact: true }).click();
  await expect(details.getByRole('tab', { name: 'curl', exact: true })).toHaveAttribute('aria-selected', 'true');
  const curl = (await recipeText(details)).split('\n');
  expect(curl).toHaveLength(4);
  expect(curl[0]).toBe(`PARACOSM_URL='${HOSTED}'`);
  expect(curl[1]).toBe('# Any session runs this scenario: the first request makes cookies.txt.');
  expect(curl[2]).toBe('curl -b cookies.txt -c cookies.txt -H "Content-Type: application/json" -d \'{"id":"mars-genesis"}\' "$PARACOSM_URL/scenario/switch"');
  await expectCopied(page, details, 'curl');
  await expect(details.getByRole('button', { name: 'Download curl recipe', exact: true })).toBeVisible();

  // The first request is one this server takes from a caller with no cookie and no page.
  const picked = await request.post(`${HOSTED}/scenario/switch`, { data: { id: 'mars-genesis' } });
  expect(picked.ok()).toBe(true);
  expect(await picked.json()).toMatchObject({ active: 'mars-genesis' });

  // The run it posts is the run Start posts: the same scenario, the same leaders, each with the unit of its place.
  const posted = /^curl -b cookies\.txt -H "Content-Type: application\/json" -d '(.*)' "\$PARACOSM_URL\/setup"$/.exec(curl[3]);
  expect(posted, curl[3]).not.toBeNull();
  const recipe = JSON.parse(posted![1].split("'\\''").join("'")) as { scenarioId: string; quickstart: unknown; actors: Array<Record<string, unknown>> };
  await page.keyboard.press('Escape');
  await expect(details).toHaveCount(0);
  await expect(page.getByTestId('scenario-reader').getByRole('button', { name: 'Details', exact: true })).toBeFocused();
  await pressStart(page);
  await expect.poll(() => runs.length).toBe(1);
  const started = runs[0] as { quickstart: unknown; actors: Array<Record<string, unknown>> };
  expect(recipe.scenarioId).toBe('mars-genesis');
  expect(recipe.quickstart).toEqual(started.quickstart);
  expect(recipe.actors.map(leader => leader.unit)).toEqual(['Colony Alpha', 'Colony Beta']);
  expect(recipe.actors.map(({ unit: _unit, ...leader }) => leader)).toEqual(started.actors);
});

test('the details of a scenario of Yours show when it was compiled, its brief and its curl recipe', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: HOSTED });
  await listMarsAsYours(page);
  await answerRecentRuns(page);
  await openRun(page);
  await expect(page.getByTestId('scenario-prompt-text')).toHaveText(YOURS_BRIEF);
  const details = await openDetails(page);

  // Where it comes from: a compile three days ago, from this brief. It has no file to link.
  const source = details.getByTestId('scenario-detail-source');
  await expect(source).toContainText('Custom');
  await expect(source.getByRole('link')).toHaveCount(0);
  await expect(details.locator('dt', { hasText: 'Compiled' }).locator('xpath=following-sibling::dd')).toHaveText('3d ago');
  await expect(details.getByRole('heading', { name: 'Brief', exact: true })).toBeVisible();
  await expect(details.locator('pre').first()).toHaveText(YOURS_BRIEF);
  await expect(details.locator('footer')).toHaveCount(0);

  // It runs on the server that holds it: one tab, curl, with the session it needs.
  await details.getByRole('button', { name: 'View as code', exact: true }).click();
  await expect(details.getByRole('tab')).toHaveText(['curl']);
  await expect(details.getByRole('tab', { name: 'curl', exact: true })).toHaveAttribute('aria-selected', 'true');
  const curl = (await recipeText(details)).split('\n');
  expect(curl[0]).toBe(`PARACOSM_URL='${HOSTED}'`);
  expect(curl[1]).toBe('# Use the cookie jar from the session that compiled this scenario.');
  expect(curl[2]).toContain('"$PARACOSM_URL/scenario/switch"');
  expect(curl[3]).toContain('"quickstart":{"scenarioId":"mars-genesis"}');
  expect(curl.join('\n')).not.toContain('WorldModel');
  await expectCopied(page, details, 'curl');

  await details.getByRole('button', { name: 'Close scenario detail', exact: true }).click();
  await expect(details).toHaveCount(0);
  // The reader of a scenario of Yours has Details and Edit this scenario, and no file to link.
  await expect(page.getByTestId('scenario-reader').getByRole('link', { name: 'The file on GitHub', exact: true })).toHaveCount(0);
});

test('the curl recipe of a compiled scenario listed with no brief asks for no session of its own', async ({ page }) => {
  // A compile the server keeps for one visitor is listed to that visitor alone, with its brief. This one is
  // listed with none: another visitor compiled it and every visitor sees it, so a new cookie jar runs it.
  await listMarsAsYours(page, null);
  await answerRecentRuns(page);
  await openRun(page);
  const details = await openDetails(page);
  await expect(details.getByRole('heading', { name: 'Brief', exact: true })).toHaveCount(0);
  await details.getByRole('button', { name: 'View as code', exact: true }).click();
  await expect(details.getByRole('tab')).toHaveText(['curl']);
  await expect(details.getByRole('tab', { name: 'curl', exact: true })).toHaveAttribute('aria-selected', 'true');
  const curl = (await recipeText(details)).split('\n');
  expect(curl[0]).toBe(`PARACOSM_URL='${HOSTED}'`);
  expect(curl[1]).toBe('# Any session runs this scenario: the first request makes cookies.txt.');
  expect(curl[2]).toContain('"$PARACOSM_URL/scenario/switch"');
});

for (const look of ['light', 'dark'] as const) {
  test(`the scenario details at 390 and 1,440 px in the ${look} look`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
    await page.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
    await answerRecentRuns(page);
    for (const kind of ['built-in', 'yours'] as const) {
      if (kind === 'yours') await listMarsAsYours(page);
      for (const width of [390, 1440]) {
        await test.step(`${kind} at ${width} px`, async () => {
          await page.setViewportSize({ width, height: width < 1100 ? 844 : 900 });
          await openRun(page);
          await page.getByTestId('scenario-read-all').click();
          const reader = page.getByTestId('scenario-reader');
          // The reader's keys stand on one row at every width, and the page does not scroll sideways.
          const keys = [
            reader.getByRole('button', { name: 'Details', exact: true }),
            reader.getByRole('link', { name: 'Edit this scenario', exact: true }),
            ...(kind === 'built-in' ? [reader.getByRole('link', { name: 'The file on GitHub', exact: true })] : []),
          ];
          const boxes = await Promise.all(keys.map(async key => (await key.boundingBox())!));
          for (const box of boxes) {
            expect.soft(Math.abs(box.y - boxes[0].y), 'the reader’s keys share a row').toBeLessThanOrEqual(2);
            expect.soft(box.height).toBeGreaterThanOrEqual(44);
          }
          expect.soft(await page.locator(FIRST_SCREEN).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          // Where the keys are wider than the page their row scrolls, so the last key comes into the window whole.
          const last = keys[keys.length - 1];
          await last.scrollIntoViewIfNeeded();
          const reached = (await last.boundingBox())!;
          expect.soft(reached.x, 'the last key’s left edge').toBeGreaterThanOrEqual(0);
          expect.soft(reached.x + reached.width, 'the last key’s right edge').toBeLessThanOrEqual(width);

          const details = await openDetails(page);
          // The picture waits for what the details load: the leaders and the recent runs.
          await expect(details.getByRole('heading', { name: 'Leader presets', exact: true })).toBeVisible();
          await expect(details.locator('h3', { hasText: 'Recent runs' }).locator('xpath=following-sibling::ul/li')).toHaveCount(2);
          await page.screenshot({ path: `test-pictures/run-figures/scenario-details-${kind}-${width}-${look}.png`, animations: 'disabled' });
          await details.getByRole('button', { name: 'View as code', exact: true }).click();
          const hide = details.getByRole('button', { name: 'Hide code', exact: true });
          await expect(hide).toBeVisible();
          await expect(details.getByRole('tab')).toHaveText(kind === 'built-in' ? ['TypeScript', 'curl'] : ['curl']);
          const controls = [
            details.getByRole('button', { name: 'Close scenario detail', exact: true }),
            hide,
            ...await details.getByRole('tab').all(),
            details.getByRole('button', { name: /^Download (TypeScript|curl) recipe$/ }),
            details.getByRole('button', { name: /^Copy (TypeScript|curl) recipe$/ }),
            ...(kind === 'built-in' ? [details.getByRole('link', { name: 'scenarios/mars.json on GitHub', exact: true })] : []),
          ];
          for (const control of controls) expect.soft((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          // The recipe stands under the recent runs, in a drawer taller than the window too: its key is not drawn over a run.
          const lastRun = (await details.locator('h3', { hasText: 'Recent runs' }).locator('xpath=following-sibling::ul/li').last().boundingBox())!;
          expect.soft((await hide.boundingBox())!.y, 'Hide code stands under the last recent run').toBeGreaterThanOrEqual(lastRun.y + lastRun.height - 1);
          // Nothing in the details is wider than them: the recipe's lines break inside its box.
          expect.soft(await details.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          await hide.evaluate(el => el.scrollIntoView({ block: 'center' }));
          await page.screenshot({ path: `test-pictures/run-figures/scenario-recipe-${kind}-${width}-${look}.png`, animations: 'disabled' });
          await page.keyboard.press('Escape');
          await expect(details).toHaveCount(0);
        });
      }
    }
  });
}

for (const look of ['light', 'dark'] as const) {
  test(`the open fields at six widths in the ${look} look`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
    await page.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
    await openRun(page);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: width < 1100 ? 844 : 900 });
      await page.getByTestId('scenario-sentences').evaluate(el => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: `test-pictures/run-figures/closed-${width}-${look}.png`, animations: 'disabled' });
    }
    await change(page).click();
    await field(page, 'timePerTurn').fill('4');
    await field(page, 'turns').fill('0');
    for (const width of [320, 390, 600, 768, 1100, 1440]) {
      await test.step(`${width} px`, async () => {
        await page.setViewportSize({ width, height: width < 1100 ? 844 : 900 });
        expect.soft(await measureReadability(page, '[data-testid="scenario-line"]')).toEqual([]);
        for (const control of [done(page), changedLine(page).getByRole('button'), ...await form(page).getByRole('textbox').all()]) {
          expect.soft((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        expect.soft(await page.locator(FIRST_SCREEN).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        // Five fields on one row where they fit, two in a row on a phone.
        const tops = await form(page).getByRole('textbox').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
        expect.soft(new Set(tops).size).toBe(width >= 600 ? 1 : 3);
        // Done shares a row: with the figures where they have room for it, with the line under them on a phone.
        const [button, beside] = [(await done(page).boundingBox())!, (await (width >= 600 ? figures(page) : page.getByTestId('scenario-demo-cap')).boundingBox())!];
        expect.soft(button.y).toBeLessThan(beside.y + beside.height);
        expect.soft(beside.y).toBeLessThan(button.y + button.height);
        expect.soft(button.x).toBeGreaterThanOrEqual(beside.x + beside.width - 1);
        if (width === 390 || width === 1440) {
          await page.getByTestId('scenario-figures').evaluate(el => el.scrollIntoView({ block: 'center' }));
          await page.screenshot({ path: `test-pictures/run-figures/open-${width}-${look}.png`, animations: 'disabled' });
        }
      });
    }
    expect(await axeFindings(page, '[data-testid="scenario-line"]')).toEqual([]);

    // Text at 200 per cent on a phone: nothing is cut or leaves the page.
    await page.setViewportSize({ width: 320, height: 844 });
    await scaleText(page, 2);
    expect(await page.locator(FIRST_SCREEN).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}
