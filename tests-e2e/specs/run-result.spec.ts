/**
 * What a run came to (issue #729): the end of a pair's run on Watch, and the
 * report that opens on the same result, says who led turn by turn, shows one
 * turn at a time and plays the run through the page.
 *
 * The runs are the hosted demo's example (Mars Genesis, Aria Chen against
 * Dietrich Voss, six turns) and runs made from it, as their replays stream
 * them (tests-e2e/support/run-view-server.ts). A tie, a run with no verdict
 * and one that stopped are the example with its last frames rewritten on
 * their way to the page.
 *
 * Pictures go to test-pictures/run-result/.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test, expect, type Browser, type Locator, type Page } from '@playwright/test';
import { FIGURES, measureText, saidOf, type TextMeasure } from '../support/readability.js';
import { RUN_LABELS } from '../support/run-view.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on a local server of their own.');
test.skip(process.env.RUN_VIEW_FIXTURE !== '1', "Set RUN_VIEW_FIXTURE=1 to start the stored runs' server (playwright.config.ts).");

const SERVER = 'http://127.0.0.1:3507';
const PICTURES = 'test-pictures/run-result';
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];
interface Size { width: number; height: number }
const WIDE: Size = { width: 1440, height: 900 };
const PHONE: Size = { width: 390, height: 844 };
const SIZES: Size[] = [WIDE, { width: 1100, height: 800 }, { width: 768, height: 1024 }, PHONE, { width: 320, height: 640 }];

const HEADLINE = 'Dietrich Voss wins with more than twice the food';
const WHY = 'Both began with the same 30 colonists. At turn 2 a risky plan failed and cost Aria Chen’s colony 7 months of food. Dietrich Voss took no risks and led from there.';
/** Each turn's finding, as the report's rule makes it from the run. */
const FINDINGS = [
  'one crisis, two plans', 'both plans fail', 'Dietrich Voss has more than twice the food', 'both lose colonists',
  'Aria Chen gains and still falls back', 'the run ends',
];

type Frame = [event: string, data: Record<string, unknown>];
const recorded = gunzipSync(readFileSync(new URL('../fixtures/example-run.jsonl.gz', import.meta.url)))
  .toString('utf8').trim().split('\n').map(line => JSON.parse(line) as Frame);
const verdict = recorded.find(([event]) => event === 'verdict')![1] as { reasoning: string; summary: string; verdictModel?: string; scores: Record<'a' | 'b', Record<string, number>> };

test.use({ baseURL: SERVER });
test.beforeAll(() => { mkdirSync(PICTURES, { recursive: true }); });

interface Opened {
  run?: keyof typeof RUN_LABELS;
  size?: Size;
  look?: Look;
  motion?: 'reduce' | 'no-preference';
  /** The rest of the address: the tab, and the turn it opens on. */
  at?: string;
  /** Rewrites the run's replay on its way to the page. */
  frames?: (body: string) => string;
}

async function open(browser: Browser, { run = 'example', size = WIDE, look = 'dark', motion = 'reduce', at = '', frames }: Opened = {}) {
  const touch = size.width < 600;
  const context = await browser.newContext({ baseURL: SERVER, viewport: size, reducedMotion: motion, hasTouch: touch, isMobile: touch });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(String(error)));
  const { sessions } = await (await context.request.get('/sessions')).json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const stored = sessions.find(session => session.scenarioName === RUN_LABELS[run]);
  expect(stored, `the server stores ${RUN_LABELS[run]}`).toBeDefined();
  if (frames) {
    await page.route(url => url.pathname === `/sessions/${stored!.id}/replay` || url.pathname === `/sessions/${encodeURIComponent(stored!.id)}/replay`, async route => {
      const answer = await route.fetch();
      await route.fulfill({ response: answer, body: frames(await answer.text()) });
    });
  }
  await page.goto(`/sim?replay=${encodeURIComponent(stored!.id)}${at}`);
  return { context, page, errors };
}

const picture = (page: Page, name: string) => page.screenshot({ path: `${PICTURES}/${name}.png`, animations: 'disabled' });
const nothingSideways = async (page: Page, where: string) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBeLessThanOrEqual(0);
const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  expect(box, 'the part is drawn').not.toBeNull();
  return box!;
};

const result = (page: Page) => page.getByTestId('run-result');
const report = (page: Page) => page.getByRole('region', { name: 'Turn-by-turn report', exact: true });
const stage = (page: Page) => page.getByTestId('turn-stage');
const reasonsKey = (page: Page) => result(page).getByRole('button', { name: /^The judge’s reasons/ });
const line = (page: Page) => page.getByRole('slider', { name: 'Run line' });
const heading = (page: Page, name = HEADLINE) => result(page).getByRole('heading', { name, exact: true });
const foodChart = (scope: Locator) => scope.locator('[data-figure="foodMonthsReserve"]').first();
const REPORT = '&tab=reports';
const END = '&tab=sim&watchTurn=end';

/** Brings a part of the report to the top of its box, as the words over it do. */
const bring = (page: Page, id: string) => report(page).evaluate((root, section) => {
  root.scrollTop += root.querySelector(`#${section}`)!.getBoundingClientRect().top - root.getBoundingClientRect().top - 8;
}, id).then(() => expect(page.getByRole('navigation', { name: 'Report sections' }).locator(`a[href="#${id}"]`), `the word over the report names the part it shows: ${id}`)
  .toHaveAttribute('aria-current', 'location'));

/** Every size and every contrast on the part, at the site's reading figures; a mark such as a cross is no word. */
function readable(measured: readonly TextMeasure[], where: string) {
  const all = measured.filter(one => /[\p{L}\p{N}]/u.test(one.text));
  expect(all.length, `${where}: words were read`).toBeGreaterThan(10);
  expect(all.filter(one => one.px < FIGURES.otherPx).map(saidOf), `${where}: nothing under ${FIGURES.otherPx} px`).toEqual([]);
  expect(all.filter(one => one.ratio < (one.inactive ? FIGURES.glyphRatio : FIGURES.otherRatio)).map(saidOf), `${where}: 7:1 or better`).toEqual([]);
  expect(measured.filter(one => one.ratio < FIGURES.glyphRatio).map(saidOf), `${where}: the marks`).toEqual([]);
}

for (const look of LOOKS) {
  for (const size of SIZES) {
    test(`a run ends on its result on Watch, ${size.width} px, ${look}`, async ({ browser }) => {
      const { context, page, errors } = await open(browser, { size, look, at: END });
      try {
        await expect(heading(page)).toBeVisible({ timeout: 30_000 });
        await expect(heading(page)).toHaveAttribute('id', 'watch-verdict-outcome');
        await expect(page.getByTestId('result-reason')).toContainText(WHY);
        await expect(result(page).getByTestId('watch-grid-panel')).toHaveCount(2);
        await expect(result(page).locator('[data-person]').first()).toBeAttached();

        // The order on the page: the answer, the reason, the figure it turned on, then the colonies.
        const tops = await Promise.all([heading(page), page.getByTestId('result-reason'), foodChart(result(page)), result(page).getByTestId('watch-grid-panel').first()]
          .map(async part => (await boxOf(part)).y));
        expect(tops, 'the answer comes first').toEqual([...tops].sort((a, b) => a - b));
        // Both ends of the lines are said with their unit, by the leaders' names.
        await expect(foodChart(result(page)).getByRole('img')).toHaveAccessibleName(/^Months of food, turn by turn\. Aria Chen: 21, 17, 20, 23, 33, 43\. Dietrich Voss: 19, 27, 46, 62, 85, 113\. Dietrich Voss goes ahead at turn 2\.$/);
        await expect(foodChart(result(page)).locator('[data-chart-value="1"]:visible')).toHaveText(/^113\s*months$/);
        await expect(foodChart(result(page)).locator('[data-chart-value="0"]:visible')).toHaveText(/^43\s*months$/);

        const scores = result(page).getByTestId('judge-scores');
        for (const axis of ['survival', 'prosperity', 'morale', 'innovation'] as const) {
          for (const side of ['a', 'b'] as const) await expect(scores).toContainText(verdict.scores[side][axis].toFixed(1));
        }
        await nothingSideways(page, `${size.width} px`);
        await picture(page, `watch-${size.width}-${look}`);

        if (size === WIDE) {
          // The first screen of a desktop holds the whole result and the keys that go on from it.
          for (const name of ['Read the report', 'Talk with the people', 'Change one thing and run it again']) {
            await expect(result(page).locator('xpath=..').getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 0.99 });
          }
        } else if (size === PHONE) {
          await expect(heading(page)).toBeInViewport({ ratio: 0.99 });
          await expect(foodChart(result(page)).locator('[data-chart-value="1"]:visible')).toBeInViewport({ ratio: 0.99 });
        }
        // A phone's colonies stand side by side too.
        const [first, second] = await Promise.all([0, 1].map(at => result(page).getByTestId('watch-grid-panel').nth(at).boundingBox()));
        expect(second!.x, 'side by side').toBeGreaterThan(first!.x + first!.width - 1);
        expect(Math.abs(first!.y - second!.y)).toBeLessThanOrEqual(1);
        // No letter stands for a leader in anything the page says.
        expect(await result(page).innerText()).not.toMatch(/\b(?:Leader|Colony) [AB]\b/);
        const body = page.locator('[data-watch-body]');
        await body.evaluate(part => { part.scrollTop = part.clientHeight * 0.86; });
        await picture(page, `watch-${size.width}-${look}-next`);
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    });

    test(`a report opens on the run's result, ${size.width} px, ${look}`, async ({ browser }) => {
      test.setTimeout(90_000);
      const { context, page, errors } = await open(browser, { size, look, at: REPORT });
      try {
        await expect(report(page).getByRole('heading', { level: 1, name: HEADLINE, exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('result-reason')).toContainText(WHY);
        await expect(report(page).locator('[data-person]').first()).toBeAttached();
        await nothingSideways(page, `${size.width} px`);
        await picture(page, `report-${size.width}-${look}`);
        // The turn in full is the one where the lead changed.
        await expect(stage(page)).toHaveAttribute('data-turn', '2');
        await expect(stage(page).getByRole('heading', { level: 2 })).toHaveText(`Turn 2: ${FINDINGS[1]}`);
        for (const [i, id] of ['led', 'turns', 'people', 'report-details'].entries()) {
          await bring(page, id);
          await picture(page, `report-${size.width}-${look}-${i + 2}-${id}`);
        }
        await nothingSideways(page, `${size.width} px, at its end`);
        expect(await report(page).innerText()).not.toMatch(/\b(?:Leader|Colony) [AB]\b/);
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    });
  }

  test(`every word of the result and the report reads at the site's sizes and contrasts, ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    for (const size of [WIDE, PHONE]) {
      const { context, page } = await open(browser, { size, look, at: END });
      try {
        await expect(heading(page)).toBeVisible({ timeout: 30_000 });
        await reasonsKey(page).click();
        readable(await measureText(page, result(page)), `Watch, ${size.width} px`);
        await page.goto(page.url().replace(/tab=sim.*$/, 'tab=reports'));
        await expect(heading(page)).toBeVisible({ timeout: 30_000 });
        for (const tab of ['Reasons', 'Reports', 'People', 'Tools']) {
          await stage(page).getByRole('tab', { name: tab, exact: true }).click();
          readable(await measureText(page, stage(page)), `the report's turn, ${tab}, ${size.width} px`);
        }
        readable(await measureText(page, report(page).locator('#led')), `who led, ${size.width} px`);
        readable(await measureText(page, report(page).locator('#people')), `people, ${size.width} px`);
      } finally {
        await context.close();
      }
    }
  });
}

test('the judge’s reasons open in place with its words, its model and a copy of the verdict by the leaders’ names', async ({ browser }) => {
  const { context, page } = await open(browser, { at: END });
  try {
    await expect(heading(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('judge-reasons')).toHaveCount(0);
    await reasonsKey(page).click();
    await expect(reasonsKey(page)).toHaveAttribute('aria-expanded', 'true');
    const reasons = page.getByTestId('judge-reasons');
    // This run was saved before a verdict named its judge.
    expect(verdict.verdictModel).toBeUndefined();
    await expect(reasons.getByText(/^Judged by/)).toHaveCount(0);
    await expect(reasons.locator('[data-ai-generated="true"]').first(), 'the judge’s words carry their author’s mark').toBeVisible();
    await expect(reasons.getByRole('button', { name: 'Copy the verdict', exact: true })).toBeVisible();
    // The judge wrote of "A" and "B": the page says their names.
    expect(verdict.reasoning, 'the recorded words hold the letters').toMatch(/\bB leads 43 vs 37/);
    await expect(reasons).toContainText('Dietrich Voss leads 43 vs 37');
    await expect(reasons).toContainText('Aria Chen leads 99.1% vs 98.5%');
    expect((await reasons.innerText()).match(/\bB(?:['’]s)? |\bA(?:['’]s)? (?:leads|led|has|had|is|was)\b/g) ?? []).toEqual([]);
    await picture(page, 'watch-1440-dark-reasons');
    await reasonsKey(page).click();
    await expect(page.getByTestId('judge-reasons')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the keys at the end lead on: the report, the people beside the run, another run, and the run’s address', async ({ browser }) => {
  const { context, page } = await open(browser, { at: END });
  try {
    await expect(heading(page)).toBeVisible({ timeout: 30_000 });
    const keys = page.locator('#tabpanel-sim');
    await keys.getByRole('button', { name: 'Talk with the people', exact: true }).click();
    await expect(page.locator('#tabpanel-chat')).toHaveAttribute('data-chat-place', 'beside');
    await expect(heading(page), 'the result stays beside the conversation').toBeVisible();
    await nothingSideways(page, 'with the conversation beside it');
    await picture(page, 'watch-1440-dark-talk');
    await page.keyboard.press('Escape');
    await keys.getByRole('button', { name: 'Share', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Share link' }).getByRole('textbox')).toHaveValue(/tab=sim/);
    await keys.getByRole('button', { name: 'Read the report', exact: true }).click();
    await expect(report(page).getByRole('heading', { level: 1, name: HEADLINE, exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('who led, turn by turn: the widest gap first, each row on its own lines, and a number that opens its turn', async ({ browser }) => {
  const { context, page } = await open(browser, { at: REPORT });
  try {
    const matrix = page.getByTestId('lead-matrix');
    await expect(matrix).toBeVisible({ timeout: 30_000 });
    await expect(matrix.getByRole('rowheader')).toHaveText(['Food', 'Modules', 'Power', 'Colonists', 'Science', 'Morale']);
    const food = matrix.locator('tr[data-figure="foodMonthsReserve"]');
    await expect(food.getByRole('cell')).toHaveText([
      /Aria Chen, slim lead/, /Dietrich Voss, wide lead/, /Dietrich Voss, very wide lead/, /Dietrich Voss, very wide lead/,
      /Dietrich Voss, very wide lead/, /Dietrich Voss, very wide lead/, /43\s*months/, /113\s*months/, 'turn 2',
    ]);
    // The turn in full is framed.
    await expect(matrix.getByRole('columnheader', { name: 'Turn 2, 2043' })).toHaveAttribute('data-on', 'true');

    await bring(page, 'led');
    await food.getByRole('button', { name: 'Food' }).click();
    await expect(matrix.locator('[data-figure="foodMonthsReserve"][data-size="row"]')).toBeVisible();
    await picture(page, 'report-1440-dark-led-open');
    await food.getByRole('button', { name: 'Food' }).click();

    await matrix.getByRole('button', { name: 'Turn 5, 2067' }).click();
    await expect(stage(page)).toHaveAttribute('data-turn', '5');
    await expect(stage(page).getByRole('heading', { level: 2 })).toHaveText(`Turn 5: ${FINDINGS[4]}`);
    await expect(page).toHaveURL(/#turn-5$/);
    await expect(line(page)).toHaveAttribute('aria-valuenow', '5');
    // Back returns to the turn before, and forward to this one.
    await matrix.getByRole('button', { name: 'Turn 4, 2059' }).click();
    await expect(stage(page)).toHaveAttribute('data-turn', '4');
    await page.goBack();
    await expect(stage(page)).toHaveAttribute('data-turn', '5');
  } finally {
    await context.close();
  }
});

test('one turn at a time: its two sides, its record in four tabs, and the turns either side of it', async ({ browser }) => {
  const { context, page } = await open(browser, { at: `${REPORT}#turn-3` });
  try {
    // An address that names a turn opens on it.
    await expect(stage(page)).toHaveAttribute('data-turn', '3', { timeout: 30_000 });
    await expect(stage(page).getByRole('heading', { level: 2 })).toBeInViewport({ ratio: 0.99 });
    await expect(stage(page).getByRole('heading', { level: 2 })).toBeFocused();
    await stage(page).getByRole('button', { name: /^Turn 2/ }).click();
    await expect(stage(page)).toHaveAttribute('data-turn', '2');
    await expect(stage(page).getByRole('heading', { level: 2 })).toBeFocused();

    const [aria, dietrich] = [stage(page).getByRole('region', { name: 'Aria Chen', exact: true }), stage(page).getByRole('region', { name: 'Dietrich Voss', exact: true })];
    await expect(aria).toContainText('Risky choice, it failed.');
    await expect(aria).toContainText('Perchlorate in the Water Loop');
    await expect(aria).toContainText('Run the full cycle and re-calibrate on the fly.');
    await expect(aria).toContainText(/Food falls from 21 to 17\s*months/);
    await expect(dietrich).toContainText('Cautious choice, it failed.');
    await expect(dietrich).toContainText(/Food rises from 19 to 27\s*months/);

    const panel = stage(page).getByRole('tabpanel');
    await expect(panel).toContainText('Why: ');
    await stage(page).getByRole('tab', { name: 'Reasons', exact: true }).press('ArrowRight');
    await expect(stage(page).getByRole('tab', { name: 'Reports', exact: true })).toBeFocused();
    await expect(panel).toContainText('Medical');
    await stage(page).getByRole('tab', { name: 'People', exact: true }).click();
    const said = panel.getByRole('link', { name: /^Talk with .+ in Aria Chen's colony$/ }).first();
    await expect(said).toHaveAttribute('href', /tab=chat/);
    await stage(page).getByRole('tab', { name: 'Tools', exact: true }).click();
    await panel.getByRole('button', { name: 'See how it was forged' }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await picture(page, 'report-1440-dark-turn-tools');
  } finally {
    await context.close();
  }
});

test('people who lived under one leader and died under the other, each with a link to talk where they are alive', async ({ browser }) => {
  const { context, page } = await open(browser, { at: REPORT });
  try {
    const people = report(page).locator('#people');
    await expect(people.getByRole('row')).toHaveCount(5, { timeout: 30_000 });
    await expect(people).toContainText('Both began with the same 30 colonists. 4 of them are alive under Dietrich Voss and dead under Aria Chen.');
    const amara = people.getByRole('row').filter({ hasText: 'Amara Osei' });
    await expect(amara.getByRole('cell')).toHaveText([/Died, turn 6/, 'Alive']);
    await expect(amara.getByRole('link', { name: "Talk with Amara Osei in Dietrich Voss's colony" })).toBeAttached();
  } finally {
    await context.close();
  }
});

test('Play runs the lines, the colonies and the words from turn 1 to the end together, and a pause holds them on one turn', async ({ browser }) => {
  test.setTimeout(120_000);
  const { context, page } = await open(browser, { motion: 'no-preference', at: REPORT });
  try {
    await expect(heading(page)).toBeVisible({ timeout: 30_000 });
    const reason = page.getByTestId('result-reason');
    const chart = foodChart(result(page));
    const fields = result(page).locator('[data-testid^="living-colony-grid-"]');
    const height = (await boxOf(result(page))).height;
    await expect(page.getByRole('button', { name: 'Play the run, 36 seconds', exact: true })).toBeVisible();
    // Four times the pace, chosen before it plays.
    await page.getByRole('button', { name: 'Speed, 1x' }).click();
    await page.getByRole('menuitemradio', { name: '4x' }).click();
    await page.getByRole('button', { name: 'Play the run, 9 seconds', exact: true }).click();

    /** What the lines, the words, the table, the turn in full and the colonies say at one moment. */
    const together = async () => page.evaluate(() => {
      const region = document.querySelector('[data-testid="run-result"]')!;
      return {
        words: Number(region.getAttribute('data-at-turn')),
        stage: Number(document.querySelector('[data-testid="turn-stage"]')!.getAttribute('data-turn')),
        framed: Number(document.querySelector('[data-testid="lead-matrix"] th[data-on]')?.textContent),
        report: document.querySelector('[data-report-turn]')!.getAttribute('data-report-turn'),
        value: region.querySelector('[data-chart-value="1"]')!.textContent,
      };
    });
    await expect(reason).toContainText(`Turn 3: ${FINDINGS[2]}.`, { timeout: 15_000 });
    const three = await together();
    expect([three.words, three.stage, three.framed, three.report]).toEqual([3, 3, 3, '3']);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const held = await line(page).getAttribute('aria-valuenow');
    await expect(reason).toContainText(`Turn ${held}: ${FINDINGS[Number(held) - 1]}.`);
    await expect(fields.first()).toBeVisible();
    await picture(page, 'report-1440-dark-playing');
    // A pause holds: longer than a turn takes at this pace, nothing has moved on.
    const before = await together();
    await page.waitForTimeout(2_200);
    expect(await together()).toEqual(before);
    // The block keeps its height, so nothing under the words moved while they changed.
    expect(Math.abs((await boxOf(result(page))).height - height)).toBeLessThanOrEqual(1);

    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(line(page)).toHaveAttribute('aria-valuetext', 'Verdict', { timeout: 20_000 });
    await expect(reason).toContainText(WHY);
    await expect(chart.locator('[data-chart-value="1"]').last()).toHaveText(/^113\s*months$/);
  } finally {
    await context.close();
  }
});

test('the lines draw themselves once as the verdict comes on screen, and under reduced motion everything stands complete', async ({ browser }) => {
  // Under reduced motion the site gives every change a hundredth of a millisecond: that is no motion.
  const running = (page: Page) => page.evaluate(() => document.getAnimations()
    .filter(one => one.playState === 'running' && Number(one.effect?.getComputedTiming().duration) > 20
      && (one.effect as KeyframeEffect).target instanceof Element && ((one.effect as KeyframeEffect).target as Element).closest('[data-testid="run-result"]')).length);
  const moving = await open(browser, { motion: 'no-preference', at: '&tab=sim&watchTurn=6' });
  try {
    await expect(line(moving.page)).toHaveAttribute('aria-valuenow', '6', { timeout: 30_000 });
    await line(moving.page).press('ArrowRight');
    await expect(heading(moving.page)).toBeVisible();
    expect(await running(moving.page), 'the lines and the bars draw').toBeGreaterThan(0);
    await expect.poll(() => running(moving.page), { timeout: 5_000, message: 'and stand' }).toBe(0);
    // Back to a turn and to the verdict again: it stands at once.
    await line(moving.page).press('ArrowLeft');
    await expect(heading(moving.page)).toHaveCount(0);
    await line(moving.page).press('ArrowRight');
    await expect(heading(moving.page)).toBeVisible();
    expect(await running(moving.page)).toBe(0);
  } finally {
    await moving.context.close();
  }
  const still = await open(browser, { at: REPORT });
  try {
    await expect(heading(still.page)).toBeVisible({ timeout: 30_000 });
    expect(await running(still.page)).toBe(0);
    // Its play key still goes turn by turn, each one whole at once.
    await still.page.getByRole('button', { name: /^Play the run/ }).click();
    await expect(still.page.getByTestId('result-reason')).toContainText(`Turn 1: ${FINDINGS[0]}.`);
    await expect(foodChart(result(still.page)).locator('[data-chart-value="0"]').last()).toHaveText(/^21\s*months$/);
    expect(await running(still.page)).toBe(0);
  } finally {
    await still.context.close();
  }
});

/** One frame of a replay, in the stream's own form. */
const rewritten = (body: string, event: string, make: (data: Record<string, unknown>) => Record<string, unknown> | null): string => body
  .split('\n\n').flatMap(block => {
    if (!block.split('\n').includes(`event: ${event}`)) return [block];
    const data = block.split('\n').filter(row => row.startsWith('data:')).map(row => row.slice(5).trim()).join('\n');
    const next = make(JSON.parse(data) as Record<string, unknown>);
    return next === null ? [] : [`event: ${event}\ndata: ${JSON.stringify(next)}`];
  }).join('\n\n');

test('a tie, a run no judge scored and one that ends with one leader each say what they are', async ({ browser }) => {
  test.setTimeout(120_000);
  const tie = await open(browser, { at: END, frames: body => rewritten(body, 'verdict', data => ({ ...data, winner: 'tie', winnerName: undefined })) });
  try {
    await expect(heading(tie.page, 'Aria Chen and Dietrich Voss tie')).toBeVisible({ timeout: 30_000 });
    await expect(tie.page.getByTestId('result-reason')).toContainText('Dietrich Voss finished ahead on colonists, food and modules, Aria Chen on power.');
    await picture(tie.page, 'watch-1440-dark-tie');
  } finally {
    await tie.context.close();
  }
  const none = await open(browser, { at: END, frames: body => rewritten(body, 'verdict', () => null) });
  try {
    await expect(heading(none.page, 'No verdict came back for this run')).toBeVisible({ timeout: 30_000 });
    // Its figures and its colonies still stand, with no scores and no judge's words.
    await expect(none.page.getByTestId('result-reason')).toContainText('Dietrich Voss’s colony ended with more than twice the food reserve.');
    await expect(foodChart(result(none.page))).toBeVisible();
    await expect(none.page.getByTestId('judge-scores')).toHaveCount(0);
    await expect(reasonsKey(none.page)).toHaveCount(0);
    await expect(result(none.page).getByTestId('watch-grid-panel')).toHaveCount(2);
    await picture(none.page, 'watch-1440-dark-no-verdict');
  } finally {
    await none.context.close();
  }
  const alone = await open(browser, { run: 'single', at: REPORT });
  try {
    await expect(report(alone.page).getByRole('heading', { level: 1 })).toHaveText(/^Aria Chen’s colony ends with \d+ colonists/, { timeout: 30_000 });
    await expect(alone.page.getByTestId('lead-matrix')).toHaveCount(0);
    await expect(stage(alone.page)).toBeVisible();
    await expect(alone.page.getByRole('navigation', { name: 'Report sections' }).getByRole('link')).toHaveText(['Result', 'Turns', 'Tools', 'Sources', 'Details']);
    await picture(alone.page, 'report-1440-dark-one-leader');
  } finally {
    await alone.context.close();
  }
});

test('a turn opened from the page is left by Back for the whole run, and reaching the end moves focus to the result', async ({ browser }) => {
  const { context, page } = await open(browser, { at: REPORT });
  try {
    await expect(report(page)).toHaveAttribute('data-report-turn', 'end', { timeout: 30_000 });
    await page.getByTestId('lead-matrix').getByRole('button', { name: /^Turn 3\b/ }).click();
    await expect(page).toHaveURL(/#turn-3$/);
    await expect(report(page)).toHaveAttribute('data-report-turn', '3');
    await page.goBack();
    await expect(report(page)).toHaveAttribute('data-report-turn', 'end');
    // Back to a part of the report opened before the turn is the whole run too, as that address opens it.
    await page.getByRole('navigation', { name: 'Report sections' }).getByRole('link', { name: 'Who led', exact: true }).click();
    await expect(page).toHaveURL(/#led$/);
    await page.getByTestId('lead-matrix').getByRole('button', { name: /^Turn 3\b/ }).click();
    await expect(page).toHaveURL(/#turn-3$/);
    await expect(report(page)).toHaveAttribute('data-report-turn', '3');
    await page.goBack();
    await expect(page).toHaveURL(/#led$/);
    await expect(report(page)).toHaveAttribute('data-report-turn', 'end');
    // Forward from the last turn takes Back and Forward off the bar: focus goes to the result, not to the page's body.
    await line(page).press('ArrowLeft');
    await expect(report(page)).toHaveAttribute('data-report-turn', '6');
    await page.getByRole('button', { name: 'Forward', exact: true }).press('Enter');
    await expect(report(page)).toHaveAttribute('data-report-turn', 'end');
    await expect(report(page).getByRole('heading', { level: 1 })).toBeFocused();
    // Each column of the table is said by its own head at every width.
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const heads = await page.getByTestId('lead-matrix').getByRole('columnheader').count();
      expect(await page.getByTestId('lead-matrix').locator('tbody tr[data-figure]').first().locator('[role="rowheader"], [role="cell"]').count(), `${width} px: a head for each cell`).toBe(heads);
    }
  } finally {
    await context.close();
  }
});

test('Back finds the part of the report a press left, and the address keeps the turn the bar moves to', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { at: REPORT });
  try {
    await expect(report(page)).toHaveAttribute('data-report-turn', 'end', { timeout: 30_000 });
    const words = page.getByRole('navigation', { name: 'Report sections' });
    const word = (name: string) => words.getByRole('link', { name, exact: true });
    const down = () => report(page).evaluate(root => Math.round(root.scrollTop));
    await word('People').click();
    await expect(word('People')).toHaveAttribute('aria-current', 'location');
    const people = await down();
    expect(people).toBeGreaterThan(400);
    await word('Who led').click();
    await expect(word('Who led')).toHaveAttribute('aria-current', 'location');
    await page.goBack();
    await expect(page).toHaveURL(/#people$/);
    await expect.poll(async () => Math.abs(await down() - people)).toBeLessThanOrEqual(2);
    await expect(word('People')).toHaveAttribute('aria-current', 'location');
    await page.goBack();
    await expect(page).toHaveURL(url => url.hash === '');
    await expect.poll(down).toBe(0);

    // The bar takes the turn a press opened further: the address goes with it, and lets it go at the end.
    const matrix = page.getByTestId('lead-matrix');
    await matrix.getByRole('button', { name: /^Turn 3\b/ }).click();
    await expect(page).toHaveURL(/#turn-3$/);
    // A second press on the turn on screen is no entry of its own.
    await matrix.getByRole('button', { name: /^Turn 3\b/ }).click();
    await line(page).press('ArrowRight');
    await expect(page).toHaveURL(/#turn-4$/);
    await expect(stage(page)).toHaveAttribute('data-turn', '4');
    await page.goBack();
    await expect(page).toHaveURL(url => url.hash === '');
    await expect(report(page)).toHaveAttribute('data-report-turn', 'end');
    await matrix.getByRole('button', { name: /^Turn 5\b/ }).click();
    await expect(page).toHaveURL(/#turn-5$/);
    await line(page).press('End');
    await expect(report(page)).toHaveAttribute('data-report-turn', 'end');
    await expect(page).toHaveURL(url => url.hash === '');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('a turn in the address goes with the run it is a turn of', async ({ browser }) => {
  const { context, page, errors } = await open(browser, { at: `${REPORT}#turn-3` });
  try {
    await expect(stage(page)).toHaveAttribute('data-turn', '3', { timeout: 30_000 });
    await page.getByRole('region', { name: 'Run', exact: true }).getByRole('button', { name: 'Leave the replay' }).click();
    // The page reads the live feed from here, and the next run on it opens its report whole.
    await expect(page).toHaveURL(url => !url.searchParams.has('replay') && url.hash === '');
    await expect(stage(page)).toHaveCount(0);
    // Back is the saved run again, on the turn its own address names.
    await page.goBack();
    await expect(page).toHaveURL(/replay=.*#turn-3$/);
    await expect(stage(page)).toHaveAttribute('data-turn', '3', { timeout: 30_000 });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('on a phone the Download panel opens inside the page, and a figure’s name and its two values stand clear of each other', async ({ browser }) => {
  for (const size of [PHONE, { width: 320, height: 844 }, { width: 768, height: 1024 }]) {
    const { context, page } = await open(browser, { size, at: REPORT });
    try {
      await expect(heading(page)).toBeVisible({ timeout: 30_000 });
      const inside = async (panel: Locator, what: string) => {
        await expect(panel).toBeVisible();
        const box = await boxOf(panel);
        expect(box.x, `${what} at ${size.width} px`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${what} at ${size.width} px`).toBeLessThanOrEqual(size.width);
      };
      const download = report(page).getByRole('button', { name: 'Download', exact: true });
      await download.scrollIntoViewIfNeeded();
      await download.click();
      await inside(download.locator('xpath=following-sibling::div'), 'the Download panel');
      await page.keyboard.press('Escape');
      const another = report(page).getByRole('button', { name: 'Read another run', exact: true });
      await another.scrollIntoViewIfNeeded();
      await inside(another, 'the key that opens the saved runs');
      await another.click();
      await inside(another.locator('xpath=following-sibling::div'), 'the saved runs');
      await page.keyboard.press('Escape');
      for (const row of await page.getByTestId('lead-matrix').locator('tbody tr[data-figure]').all()) {
        const parts = await row.evaluate(node => {
          const words = [...node.querySelectorAll('th button > span'), ...[...node.children].filter(cell => cell.getAttribute('role') === 'cell' && /\d|recorded/.test(cell.textContent ?? '') && !cell.querySelector('i'))];
          return words.map(part => { const { left, right, top, bottom } = part.getBoundingClientRect(); return { left, right, top, bottom }; }).filter(part => part.right - part.left > 2);
        });
        for (const [i, a] of parts.entries()) {
          for (const b of parts.slice(i + 1)) {
            expect(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, `${await row.getAttribute('data-figure')} at ${size.width} px: no words over others`).toBe(true);
          }
        }
      }
    } finally {
      await context.close();
    }
  }
});

test('a run of 24 leaders, and one of 300, follow two of them, the first two until others are chosen', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const [run, leaders] of [['leaders24', 24], ['leaders300', 300]] as const) {
    for (const size of [WIDE, PHONE]) {
      const { context, page } = await open(browser, { run, size, at: REPORT });
      try {
        await expect(report(page).getByRole('heading', { level: 1 })).toBeVisible({ timeout: 45_000 });
        await nothingSideways(page, `${leaders} leaders, ${size.width} px`);
        // What a typical leader ended with, then where every one of them stands on each figure, the two followed marked on every line.
        await expect(page.getByTestId('cohort-result').getByTestId('result-reason')).toContainText(/^A typical colony ended with \d+ colonists and \d+% morale\./);
        const spread = page.getByTestId('leader-spread');
        await expect(spread.getByRole('rowheader')).toHaveText(['Colonists', 'Morale', 'Food Reserve', 'Power', 'Modules', 'Science']);
        for (const row of await spread.locator('tbody tr').all()) {
          await expect(row.locator('[data-side="0"]')).toHaveCount(1);
          await expect(row.locator('[data-side="1"]')).toHaveCount(1);
        }
        readable(await measureText(page, page.getByTestId('cohort-result')), `${leaders} leaders, ${size.width} px`);
        const follow = page.getByRole('group', { name: 'The two leaders this report follows' });
        const names = await follow.getByRole('combobox').evaluateAll(selects => (selects as HTMLSelectElement[]).map(select => select.selectedOptions[0].text.replace(/^\d+ /, '')));
        await expect(result(page).getByRole('heading', { level: 2 })).toHaveText(`${names[0]} and ${names[1]}`);
        await expect(stage(page)).toBeVisible();
        await picture(page, `report-${size.width}-dark-${leaders}-leaders`);
        for (const id of ['led', 'turns']) {
          await bring(page, id);
          await picture(page, `report-${size.width}-dark-${leaders}-leaders-${id}`);
        }
        await report(page).evaluate(root => { root.scrollTop = 0; });
        // Another leader for the first: the rest of the report follows.
        const other = await follow.getByRole('combobox', { name: 'First leader' }).locator('option').nth(6).textContent();
        await follow.getByRole('combobox', { name: 'First leader' }).selectOption({ label: other! });
        const name = other!.replace(/^\d+ /, '');
        await expect(result(page).getByRole('heading', { level: 2 })).toHaveText(`${name} and ${names[1]}`);
        await expect(stage(page).getByRole('region', { name, exact: true })).toBeVisible();
      } finally {
        await context.close();
      }
    }
  }
});

test('the words over the report bring each part to its top and leave the page round it where it was', async ({ browser }) => {
  const { context, page } = await open(browser, { at: REPORT });
  try {
    await expect(heading(page)).toBeVisible({ timeout: 30_000 });
    const words = page.getByRole('navigation', { name: 'Report sections' });
    const header = await boxOf(page.locator('#root').getByRole('banner'));
    for (const [name, id] of [['Who led', 'led'], ['People', 'people'], ['Result', 'summary']] as const) {
      await words.getByRole('link', { name, exact: true }).click();
      await expect(words.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'location');
      const [section, box] = [await boxOf(report(page).locator(`#${id}`)), await boxOf(report(page))];
      expect(section.y - box.y, `${name} stands at the report's top`).toBeLessThanOrEqual(12);
      expect((await boxOf(page.locator('#root').getByRole('banner'))).y).toBe(header.y);
      await expect(words, 'the words stay in view').toBeInViewport({ ratio: 0.99 });
    }
  } finally {
    await context.close();
  }
});
