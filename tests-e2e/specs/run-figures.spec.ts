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
 * - At 320 to 1,440 px in both looks each word and edge meets the first
 *   screen's reading figures, each target is 44 px tall, nothing scrolls
 *   sideways, and the automated WCAG 2.2 A and AA check finds nothing.
 *
 * Runs on the hosted demo's server (port 3470) with a made-up key. Each POST
 * /setup is held here and answered by the test, so no run starts and no free
 * run is spent.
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
