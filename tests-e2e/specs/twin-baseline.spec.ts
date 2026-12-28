/**
 * A digital twin beside the run of the same subject with no change.
 *
 * The Result of a visitor's own saved twin has a key that runs its subject
 * once more with the change left out. The line under the key says what that
 * run costs and who pays before it is pressed. The new run is a twin like any
 * other on Watch, and its figures come into the first run's charts turn by
 * turn: no line, point or value of it before that turn arrived. Whichever of
 * the two is on screen, the other stands beside it, after a reload, on Back
 * and Forward and from Library, as long as the server holds both. Somebody
 * who opens one of them by its link gets that one alone.
 *
 * One press is one request and one count, two tabs of one visitor included. A
 * run that did not start leaves the first run's Result as it was, with why by
 * the key.
 *
 * The server is the real one with its engine stubbed
 * (tests-e2e/support/digital-twin-server.ts): on 3457 as a server of one's
 * own, on 3509 as the hosted demo with three free runs a day.
 */
import { randomUUID } from 'node:crypto';
import { test, expect, type Browser, type BrowserContext, type Locator, type Page, type Route } from '@playwright/test';
import { openTab } from '../support/frame.js';
import {
  TWIN_BASELINE_FAILS, TWIN_BASELINE_HELD, TWIN_ENGINE_ERROR, TWIN_ENGINE_SLOW, twinArtifact, twinDecision, twinEvents,
} from '../support/digital-twin-run.js';
import { failures, measureText, settle } from '../support/readability.js';
import { pressTwinStart, twinStartBand } from '../support/start-run.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stub engine runs on local servers of its own.');
test.use({ baseURL: 'http://127.0.0.1:3457', viewport: { width: 1440, height: 900 } });
test.describe.configure({ mode: 'default' });

/** The hosted demo's server, where a run with no key takes one of the address's three free runs of the day. */
const HOSTED = 'http://127.0.0.1:3509';
const TWIN_ROUTE = '**/api/quickstart/simulate-intervention';
const LEADER = 'Cautious Methodical Evaluator';
const SUBJECT = 'Maria Chen';
const CHANGE = '12-week semaglutide + lifestyle protocol';
const NO_CHANGE_KEY = 'Run the subject with no change';
const OPEN_WITHOUT = 'Open the run with no change';
const OPEN_WITH = 'Open the run with the change';

const twinView = (page: Page) => page.getByTestId('twin-run');
const inPhase = (page: Page, phase: string) => page.locator(`[data-testid="twin-run"][data-twin-phase="${phase}"]`);
const runHead = (page: Page) => page.locator('#tabpanel-sim section[aria-label="Run"]');
const result = (page: Page) => page.getByRole('heading', { name: 'Result', exact: true });
const resultKeys = (page: Page) => page.getByRole('group', { name: 'Result actions' });
const resultKey = (page: Page, name: string) => resultKeys(page).getByRole('button', { name, exact: true });
const costLine = (page: Page) => page.locator('#twin-no-change-line');
const refusal = (page: Page) => page.locator('#twin-no-change-refusal');
const runLine = (page: Page) => page.getByRole('slider', { name: 'Run line' });
const mark = (page: Page, position: number | 'end') => page.locator(`[data-run-mark="${position}"]`);
const pairKey = (page: Page) => page.getByTestId('twin-pair-key');
const figure = (page: Page, id: string) => page.getByTestId('twin-figures').locator(`[data-twin-figure="${id}"]`);
const line = (within: Locator, side: 'with' | 'without') => within.locator(`[data-twin-line="${side}"]`);
const pairRows = (page: Page) => page.locator('[data-pair-row]');
const stopKey = (page: Page) => page.getByRole('button', { name: 'Stop the run', exact: true });
const libraryRow = (page: Page, id: string) => page.locator(`#tabpanel-library tr[data-run-key="saved:${id}"]`);

/** A visitor of the hosted demo with an internet address of their own; with `ownKey`, a provider key saved in the browser tab. */
async function hostedVisitor(browser: Browser, options: { ownKey?: boolean } = {}): Promise<{ context: BrowserContext; page: Page }> {
  const bytes = Buffer.from(randomUUID().replaceAll('-', ''), 'hex');
  const context = await browser.newContext({
    baseURL: HOSTED, viewport: { width: 1440, height: 900 }, extraHTTPHeaders: { 'x-real-ip': `198.19.${bytes[0]}.${bytes[1]}` },
  });
  if (options.ownKey) await context.addInitScript(() => window.sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-fixture"}'));
  const page = await context.newPage();
  // The hosted demo asks about its visit counts first: answered, its bar stands over nothing on the page.
  await page.goto('/sim?tab=quickstart&make=twin');
  const consent = page.getByRole('region', { name: 'Analytics choices' });
  await consent.getByRole('button', { name: 'Reject all', exact: true }).click();
  await expect(consent).toBeHidden();
  return { context, page };
}

/** What each twin request of this page was sent, in order. */
function sentRuns(page: Page): Array<Record<string, unknown>> {
  const sent: Array<Record<string, unknown>> = [];
  page.on('request', request => {
    if (request.method() === 'POST' && request.url().endsWith('/simulate-intervention')) sent.push(request.postDataJSON() as Record<string, unknown>);
  });
  return sent;
}

/**
 * Runs the patient's example for `turns` turns, with its change, and waits
 * until it is saved. With `subjectId` the subject is one the stub engine
 * plays its own way once it has no change.
 */
async function firstRun(page: Page, { turns = 2, subjectId }: { turns?: number; subjectId?: string } = {}): Promise<string> {
  const rename = async (route: Route) => {
    const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
    await route.continue({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: subjectId } }) });
  };
  if (subjectId) await page.route(TWIN_ROUTE, rename);
  await page.goto('/sim?tab=quickstart&make=twin');
  await page.getByRole('button', { name: 'Patient · treatment' }).click();
  await page.locator('#run-panel-twin').getByRole('spinbutton', { name: 'Turns', exact: true }).fill(String(turns));
  await pressTwinStart(page);
  await expect(result(page)).toBeVisible({ timeout: 15_000 });
  if (subjectId) await page.unroute(TWIN_ROUTE, rename);
  const noted = () => page.evaluate(() => window.sessionStorage.getItem('paracosm:keptTwin'));
  await expect.poll(noted, { message: 'the tab notes the saved run' }).not.toBeNull();
  return (await noted())!;
}

/** The visitor's saved runs, as the page lists them. */
async function savedRows(page: Page): Promise<Array<{ id: string; baselineOf?: string; baseline?: string }>> {
  return (await (await page.request.get('/sessions')).json() as { sessions: Array<{ id: string; baselineOf?: string; baseline?: string }> }).sessions;
}

/** The first run, then its run with no change from the key, both saved: the ids of the two. */
async function bothRuns(page: Page, turns = 2): Promise<{ first: string; second: string }> {
  const first = await firstRun(page, { turns });
  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(runHead(page).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
  await expect(resultKey(page, OPEN_WITH)).toBeVisible();
  await expect.poll(async () => (await savedRows(page)).find(row => row.id === first)?.baseline).toBeTruthy();
  return { first, second: (await savedRows(page)).find(row => row.id === first)!.baseline! };
}

const HBA1C_BOTH = 'HbA1c. With the change: 7.7% at turn 1, 7.6% at turn 2, 7.5% at turn 3. Without it: 7.9% at turn 1, 8% at turn 2, 8.1% at turn 3';

test('the key says what the run costs; one press is one run, and the two stand together with their turns side by side', async ({ browser }) => {
  test.setTimeout(90_000);
  const { context, page } = await hostedVisitor(browser);
  try {
    const sent = sentRuns(page);
    const first = await firstRun(page, { turns: 3 });
    await expect(resultKeys(page).getByRole('button')).toHaveText(['Change one thing', NO_CHANGE_KEY, 'Download the record', 'Copy link', 'Clear']);
    await expect(costLine(page)).toHaveText(/^This uses one of today’s free runs\. You have 2\sof\s3 free runs left today\. They reset at /);
    await expect(costLine(page), 'it never asks for a key').not.toContainText(/key/i);
    await expect(resultKey(page, NO_CHANGE_KEY)).toHaveAccessibleDescription(/^This uses one of today’s free runs\./);

    // Pressed twice with the keyboard, it posts one run: the first run's inputs from its record, its change left out.
    await resultKey(page, NO_CHANGE_KEY).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(runHead(page).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
    await expect(result(page)).toBeFocused();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ subject: sent[0].subject, baselineOf: first, options: { maxTurns: 3, seed: 11 } });
    expect(sent[1]).not.toHaveProperty('intervention');
    expect(((await (await page.request.get('/rate-limit')).json()) as { remaining: number }).remaining, 'one press is one count').toBe(1);

    // One chart a figure, both lines on one scale, each named at its end.
    await expect(pairKey(page)).toHaveText('With the change · Without it');
    await expect(page.getByTestId('twin-pair-note')).toHaveText(/^These are two runs of a model: /);
    await expect(page.getByTestId('twin-pair-note')).toHaveCount(1);
    const hba1c = figure(page, 'hba1c');
    await expect(hba1c.getByRole('img')).toHaveAccessibleName(HBA1C_BOTH);
    await expect(hba1c.locator('[data-twin-end="with"]')).toHaveText('With the change7.5%');
    await expect(hba1c.locator('[data-twin-end="without"]')).toHaveText('Without it8.1%');
    const drawn = async (side: 'with' | 'without') => line(hba1c, side).locator('polyline').evaluate(node => ({
      heights: (node.getAttribute('points') ?? '').split(' ').map(point => Number(point.split(',')[1])),
      dashed: getComputedStyle(node).strokeDasharray !== 'none',
      ink: getComputedStyle(node).stroke,
    }));
    const [withChange, without] = [await drawn('with'), await drawn('without')];
    expect([withChange.heights[2], without.heights[2]], 'the least and the most of the two runs are the chart\'s foot and top').toEqual([90, 10]);
    expect(withChange.heights[0], 'both are drawn on one scale').toBeGreaterThan(without.heights[0]);
    expect([withChange.dashed, without.dashed]).toEqual([false, true]);
    expect(withChange.ink).not.toBe(without.ink);
    // The words never say that the change worked, helped or failed.
    await expect(page.getByTestId('twin-figures')).not.toContainText(/\b(work(s|ed)?|help(s|ed)?|fail(s|ed)?|better|worse|because)\b/i);

    // Both runs' turns under the charts, the change at the left, turn against turn.
    await expect(pairRows(page)).toHaveCount(3);
    const row = page.locator('[data-pair-row="2"]');
    const [left, right] = [row.locator('[data-beside-turn="2"]'), row.locator('[data-twin-turn="2"]')];
    await expect(left.getByRole('heading', { name: 'Turn 2, Week 3, with the change', exact: true })).toBeVisible();
    await expect(right.getByRole('heading', { name: 'Turn 2, Week 3, without it', exact: true })).toBeVisible();
    await expect(left).toContainText(twinDecision(2).decision);
    await expect(left).not.toContainText(twinDecision(2, false).decision);
    await expect(right).toContainText(twinDecision(2, false).decision);
    const [a, b, chart] = [(await left.boundingBox())!, (await right.boundingBox())!, (await hba1c.boundingBox())!];
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
    expect(a.y, 'the turns stand under the charts').toBeGreaterThan(chart.y + chart.height);
    expect(chart.width, 'a chart takes the column').toBeGreaterThan(1_100);

    // The run line moves both, by its arrow keys too.
    await runLine(page).focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 2 of 3 on screen');
    await expect(pairRows(page)).toHaveCount(2);
    await expect(hba1c.getByRole('img')).toHaveAccessibleName('HbA1c. With the change: 7.7% at turn 1, 7.6% at turn 2. Without it: 7.9% at turn 1, 8% at turn 2');
    await mark(page, 'end').click();

    // From one run to the other: the same charts, and Back finds the one before.
    await resultKey(page, OPEN_WITH).click();
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${first}(&|$)`));
    await expect(twinView(page).getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true })).toBeVisible();
    await expect(result(page)).toBeFocused();
    await expect(hba1c.getByRole('img')).toHaveAccessibleName(HBA1C_BOTH);
    await expect(resultKey(page, OPEN_WITHOUT)).toBeVisible();
    await expect(resultKey(page, NO_CHANGE_KEY), 'a twin that has one is not run again').toHaveCount(0);
    await page.goBack();
    await expect(twinView(page).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
    await expect(hba1c.getByRole('img')).toHaveAccessibleName(HBA1C_BOTH);
    await page.goForward();
    await expect(resultKey(page, OPEN_WITHOUT)).toBeVisible();
    // A reload brings both back.
    await page.reload();
    await expect(twinView(page).getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true })).toBeVisible();
    await expect(hba1c.getByRole('img')).toHaveAccessibleName(HBA1C_BOTH);
    expect(sent, 'nothing of this started a run').toHaveLength(2);
  } finally {
    await context.close();
  }
});

test('Back from a new twin shows the saved run before it alone, and Forward the new twin', async ({ page }) => {
  test.setTimeout(60_000);
  const CHANGED = '24-week semaglutide';
  const { first, second } = await bothRuns(page);
  const hba1c = figure(page, 'hba1c').getByRole('img');
  const beforeAlone = async () => {
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${second}(&|$)`));
    await expect(twinView(page).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
    await expect(hba1c).toHaveAccessibleName('HbA1c. With the change: 7.7% at turn 1, 7.6% at turn 2. Without it: 7.9% at turn 1, 8% at turn 2');
    await expect(resultKey(page, OPEN_WITH)).toBeVisible();
    await expect(page.locator('#tabpanel-sim').getByText(CHANGED)).toHaveCount(0);
  };
  await resultKey(page, OPEN_WITH).click();
  await expect(page).toHaveURL(new RegExp(`[?&]replay=${first}(&|$)`));
  await resultKey(page, 'Change one thing').click();
  await page.locator('#twin-change-name').fill(CHANGED);
  await pressTwinStart(page);
  // The run's head names a twin the page runs, and the view names one opened from its saved run.
  const newTwin = page.locator('#tabpanel-sim').getByRole('heading', { name: `${SUBJECT} under ${CHANGED}`, exact: true });
  await expect(newTwin).toBeVisible();
  await expect(resultKey(page, NO_CHANGE_KEY)).toBeVisible();

  await page.goBack();
  await beforeAlone();
  await page.goForward();
  await expect(newTwin).toBeVisible();
  await expect(hba1c).toHaveAccessibleName('HbA1c: 7.7% at turn 1, 7.6% at turn 2');

  // Pressed while the new one runs, Back shows the saved run as whole.
  await page.route(TWIN_ROUTE, () => undefined);
  await resultKey(page, 'Change one thing').click();
  await pressTwinStart(page);
  await expect(inPhase(page, 'running')).toBeVisible();
  await page.goBack();
  await beforeAlone();
  await expect(inPhase(page, 'over')).toBeVisible();
});

test('no line, point or value of the second run shows before its turn arrived', async ({ page }) => {
  const first = await firstRun(page, { turns: 3 });
  await page.goto(`/sim?replay=${first}&tab=sim`);
  await expect(resultKey(page, NO_CHANGE_KEY)).toBeVisible();
  await expect(costLine(page)).toHaveText('This run uses this server’s API keys.');

  // The second run's stream and answer come from the test: its turns arrive as the test lets them.
  const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const events = twinEvents(LEADER, 3, false, false);
  let runKey: string | undefined;
  let body = sse('connected', {}) + sse('replay_done', {});
  const frames = (upTo: number, over = false) => [
    sse('connected', {}),
    sse('active_scenario', { id: 't2d-glp1-protocol', name: 't2d-glp1-protocol', runKey, kind: 'intervention', payer: 'server', forkedFrom: null }),
    sse('status', { phase: 'parallel', maxTurns: 3, actors: [{ name: LEADER, archetype: 'The Methodical Evaluator' }] }),
    ...events.filter(event => (event.data.turn as number) <= upTo).map(event => sse('sim', event)),
    ...(over ? [sse('complete', {})] : []),
    sse('replay_done', {}),
  ].join('');
  await page.route('**/events', route => route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body }));
  let answer = () => {};
  const answered = new Promise<void>(resolve => { answer = resolve; });
  await page.route(TWIN_ROUTE, async route => {
    const posted = route.request().postDataJSON() as { subject: unknown; runKey?: string };
    runKey = posted.runKey;
    body = frames(0);
    await answered;
    await route.fulfill({ json: { artifact: twinArtifact(posted.subject, undefined, 3), durationMs: 1, runKey } }).catch(() => undefined);
  });
  await resultKey(page, NO_CHANGE_KEY).click();

  const hba1c = figure(page, 'hba1c');
  await expect(page.getByTestId('twin-waiting')).toBeVisible();
  await expect(page.locator('#tabpanel-sim [data-run-mark]'), 'the marks of its turns stand at once').toHaveCount(4);
  await expect(line(hba1c, 'with')).toHaveAttribute('data-turns', '1 2 3');
  await expect(twinView(page).locator('[data-twin-line="without"], [data-twin-end="without"], [data-twin-values="without"]')).toHaveCount(0);
  await expect(hba1c.getByRole('img')).toHaveAccessibleName('HbA1c. With the change: 7.7% at turn 1, 7.6% at turn 2, 7.5% at turn 3');
  await expect(pairKey(page)).toHaveCount(0);

  const turns = ['Without it: 7.9% at turn 1', '8% at turn 2', '8.1% at turn 3'];
  for (const turn of [1, 2, 3]) {
    body = frames(turn);
    await expect(line(hba1c, 'without')).toHaveAttribute('data-turns', [1, 2, 3].slice(0, turn).join(' '));
    await expect(line(hba1c, 'with'), 'the first run\'s line stands whole meanwhile').toHaveAttribute('data-turns', '1 2 3');
    await expect(hba1c.getByRole('img')).toHaveAccessibleName(
      `HbA1c. With the change: 7.7% at turn 1, 7.6% at turn 2, 7.5% at turn 3. ${turns.slice(0, turn).join(', ')}`);
    await expect(pairKey(page)).toHaveText('With the change · Without it');
    await expect(pairRows(page), 'the turns stand as far as the second run has come').toHaveCount(turn);
    await expect(page.locator(`[data-twin-turn="${turn}"]`)).toContainText(twinDecision(turn, false).decision);
    await expect(page.locator(`[data-beside-turn="${turn}"]`)).toContainText(twinDecision(turn).decision);
  }
  body = frames(3, true);
  answer();
  await expect(result(page)).toBeFocused();
  await expect(hba1c.getByRole('img')).toHaveAccessibleName(HBA1C_BOTH);
});

test('a second run stopped at turn 1 ends there: a reload in the middle goes on with it, and one after the stop shows the first run', async ({ page }) => {
  const first = await firstRun(page, { subjectId: TWIN_BASELINE_HELD });
  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(page.locator('[data-twin-turn="1"]')).toBeVisible();
  const hba1c = figure(page, 'hba1c');
  await expect(line(hba1c, 'without')).toHaveAttribute('data-turns', '1');

  await page.reload();
  await expect(inPhase(page, 'running')).toBeVisible();
  await expect(runHead(page).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
  await expect(line(hba1c, 'without')).toHaveAttribute('data-turns', '1');
  await expect(line(hba1c, 'with')).toHaveAttribute('data-turns', '1 2');

  await stopKey(page).click();
  await stopKey(page).click();
  await expect(inPhase(page, 'stopped')).toBeVisible();
  await expect(runHead(page)).toContainText('You stopped the run at turn 1. The run with the change is as it was.');
  await expect(hba1c.getByRole('img')).toHaveAccessibleName('HbA1c. With the change: 7.7% at turn 1, 7.6% at turn 2. Without it: 7.9% at turn 1');

  // It is kept nowhere: a page loaded again shows the first run, which can be run with no change once more.
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`[?&]replay=${first}(&|$)`));
  await expect(resultKey(page, NO_CHANGE_KEY)).toBeEnabled();
  await expect(pairKey(page)).toHaveCount(0);
  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(page.locator('[data-twin-turn="1"]')).toBeVisible();
  await stopKey(page).click();
  await stopKey(page).click();
  await expect(inPhase(page, 'stopped')).toBeVisible();
  await runHead(page).getByRole('link', { name: OPEN_WITH, exact: true }).click();
  await expect(resultKey(page, NO_CHANGE_KEY)).toBeVisible();
  await expect(result(page)).toBeFocused();
});

test('a second run that fails stands on Watch with the first one beside it, and Try again runs it once more', async ({ page }) => {
  const sent = sentRuns(page);
  const first = await firstRun(page, { subjectId: TWIN_BASELINE_FAILS });
  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(page.locator('#twin-failure')).toContainText(`The run stopped at turn 1: ${TWIN_ENGINE_ERROR}.`);
  const keys = page.getByRole('region', { name: 'Why the run ended' }).getByRole('button');
  await expect(keys).toHaveText(['Back to the Digital twin', 'Try again', OPEN_WITH]);
  await expect(line(figure(page, 'hba1c'), 'without')).toHaveAttribute('data-turns', '1');
  await expect(line(figure(page, 'hba1c'), 'with')).toHaveAttribute('data-turns', '1 2');

  await keys.nth(1).click();
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[2]).toMatchObject({ baselineOf: first });
  expect(sent[2]).not.toHaveProperty('intervention');
  await expect(page.locator('#twin-failure')).toBeVisible();
  // Leaving the failure brings the first run back to Watch.
  await openTab(page, 'library');
  await openTab(page, 'sim');
  await expect(resultKey(page, NO_CHANGE_KEY)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`[?&]replay=${first}(&|$)`));
});

for (const refused of [
  { name: 'refused by a full server', words: 'Every run slot on the server is in use. Press the key again in a minute.', answer: { status: 503, json: { error: 'The server is running 3 runs, its most.', runsInFlight: 3, maxRuns: 3 } } },
  { name: 'that does not reach the server', words: 'The run with no change did not start: the server could not be reached. Check your connection and press the key again.', answer: null },
]) {
  test(`a second run ${refused.name} leaves the first one's Result, with why by its key`, async ({ page }) => {
    const first = await firstRun(page);
    await page.route(TWIN_ROUTE, route => (refused.answer ? route.fulfill(refused.answer) : route.abort('connectionrefused')));
    await resultKey(page, NO_CHANGE_KEY).click();
    await expect(refusal(page)).toContainText(refused.words);
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${first}(&|$)`));
    await expect(twinView(page).getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true })).toBeVisible();
    await expect(result(page)).toBeVisible();
    // Focus is back on the key the press was on, which takes the next one.
    await expect(resultKey(page, NO_CHANGE_KEY)).toBeFocused();
    await expect(resultKey(page, NO_CHANGE_KEY)).toHaveAccessibleDescription(new RegExp(refused.words.slice(0, 30)));
    // The twin's own tab says nothing of it: its Start started nothing.
    await openTab(page, 'quickstart');
    await expect(twinStartBand(page).getByRole('alert')).toHaveCount(0);
    await openTab(page, 'sim');
    await page.unroute(TWIN_ROUTE);
    await resultKey(page, NO_CHANGE_KEY).click();
    await expect(resultKey(page, OPEN_WITH)).toBeVisible();
  });
}

test('a first run deleted while its second one starts is not gone back to', async ({ page }) => {
  const first = await firstRun(page);
  let end = () => {};
  const ended = new Promise<void>(resolve => { end = resolve; });
  await page.route(TWIN_ROUTE, async route => {
    await ended;
    await route.abort('connectionrefused');
  });
  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(runHead(page).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
  await openTab(page, 'library');
  await libraryRow(page, first).click();
  await page.getByTestId('library-run-panel').getByRole('button', { name: 'Delete', exact: true }).click();
  await Promise.all([
    page.waitForResponse(answer => answer.request().method() === 'GET' && new URL(answer.url()).pathname === '/sessions'),
    page.getByRole('alertdialog', { name: 'Delete this run?' }).getByRole('button', { name: 'Delete this run' }).click(),
  ]);
  await expect(libraryRow(page, first)).toHaveCount(0);
  await openTab(page, 'sim');
  end();
  await expect(page.getByText('The run with no change did not start', { exact: true }).first()).toBeVisible();
  await expect(page.locator('#twin-change-name')).toBeVisible();
  await expect(page).not.toHaveURL(/[?&]replay=/);
});

test('with no free run left the key says when they come back, and under another payer that the two would not be alike', async ({ browser }) => {
  const { context, page } = await hostedVisitor(browser);
  try {
    const sent = sentRuns(page);
    const first = await firstRun(page);
    // A key saved since would pay for the second run: it would not be like the first.
    const saveKey = (value: string | null) => page.evaluate(saved => {
      if (saved === null) window.sessionStorage.removeItem('paracosm:keyOverrides');
      else window.sessionStorage.setItem('paracosm:keyOverrides', saved);
    }, value);
    await saveKey('{"openai":"sk-fixture"}');
    await page.goto(`/sim?replay=${first}&tab=sim`);
    await expect(costLine(page)).toHaveText('The first run was a free run, and this one would be on your own API key. The two have to be alike, so it cannot start.');
    await expect(resultKey(page, NO_CHANGE_KEY)).toHaveAttribute('aria-disabled', 'true');
    await saveKey(null);

    // The day's other two runs, spent elsewhere.
    for (let spent = 0; spent < 2; spent += 1) {
      const res = await page.request.post('/api/quickstart/simulate-intervention', { data: { subject: { id: 'somebody', name: 'Somebody' }, options: { maxTurns: 1 } } });
      expect(res.status(), await res.text()).toBe(200);
    }
    await page.goto(`/sim?replay=${first}&tab=sim`);
    await expect(costLine(page)).toHaveText(/^Your internet address has no free runs left today\. They reset at /);
    await expect(costLine(page)).not.toContainText(/key/i);
    await expect(resultKey(page, NO_CHANGE_KEY)).toHaveAttribute('aria-disabled', 'true');
    const before = sent.length;
    // The key takes no press; dispatched, since Playwright waits for a key that is not inactive.
    await resultKey(page, NO_CHANGE_KEY).dispatchEvent('click');
    await page.waitForTimeout(500);
    expect(sent).toHaveLength(before);
    await expect(result(page)).toBeVisible();
  } finally {
    await context.close();
  }
});

test('on the visitor\'s own key the line says who bills it', async ({ browser }) => {
  const { context, page } = await hostedVisitor(browser, { ownKey: true });
  try {
    await firstRun(page);
    const line = 'This run uses your OpenAI API key, and your provider bills you.';
    await expect(costLine(page)).toHaveText(line);
    // While the press reads the saved list, the line says the same: no free run is asked about.
    let list = () => {};
    const listed = new Promise<void>(resolve => { list = resolve; });
    await page.route('**/sessions', async route => {
      await listed;
      await route.continue();
    });
    await resultKey(page, NO_CHANGE_KEY).click();
    await expect(resultKey(page, NO_CHANGE_KEY)).toHaveAttribute('aria-disabled', 'true');
    await expect(costLine(page)).toHaveText(line);
    list();
    await expect(resultKey(page, OPEN_WITH)).toBeVisible();
    expect(((await (await page.request.get('/rate-limit')).json()) as { remaining: number }).remaining, 'it takes no free run').toBe(3);
  } finally {
    await context.close();
  }
});

test('pressed in two tabs it runs once: the second is told it is under way and shows it once it is saved', async ({ page, context }) => {
  const first = await firstRun(page, { turns: 3, subjectId: TWIN_ENGINE_SLOW });
  const other = await context.newPage();
  await other.goto(`/sim?replay=${first}&tab=sim`);
  await expect(resultKey(other, NO_CHANGE_KEY)).toBeVisible();

  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(page.locator('[data-twin-turn="1"]')).toBeVisible();
  await resultKey(other, NO_CHANGE_KEY).click();
  await expect(refusal(other)).toContainText('The run with no change is under way already. It shows here once it is saved.');
  // The press in the second tab stopped nothing in the first.
  await expect(resultKey(page, OPEN_WITH)).toBeVisible({ timeout: 15_000 });
  await expect(pairKey(other)).toBeVisible({ timeout: 15_000 });
  await expect(resultKey(other, OPEN_WITHOUT)).toBeVisible();
  expect((await savedRows(page)).filter(row => row.baselineOf === first)).toHaveLength(1);
});

test('a second tab that missed the run is shown the saved one, and starts none', async ({ page, context }) => {
  const first = await firstRun(page);
  const other = await context.newPage();
  await other.goto(`/sim?replay=${first}&tab=sim`);
  await expect(resultKey(other, NO_CHANGE_KEY)).toBeVisible();
  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(resultKey(page, OPEN_WITH)).toBeVisible();
  await expect.poll(async () => (await savedRows(page)).find(row => row.id === first)?.baseline).toBeTruthy();
  const second = (await savedRows(page)).find(row => row.id === first)!.baseline!;

  const sent = sentRuns(other);
  await resultKey(other, NO_CHANGE_KEY).click();
  await expect(other).toHaveURL(new RegExp(`[?&]replay=${second}(&|$)`));
  await expect(other.getByText('This is the saved run with no change. Nothing new was started.', { exact: true })).toBeVisible();
  await expect(twinView(other).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
  expect(sent).toHaveLength(0);
});

test('Library says the link on both rows, opens either with the other beside it, and each stands alone once the other is deleted', async ({ page }) => {
  test.setTimeout(60_000);
  const { first, second } = await bothRuns(page);
  await page.goto('/sim?tab=library');
  await expect(libraryRow(page, first)).toContainText('Beside its run with no change');
  await expect(libraryRow(page, first)).toHaveAttribute('aria-label', /Beside its run with no change$/);
  await expect(libraryRow(page, second)).toContainText('Beside its run with the change');
  await libraryRow(page, second).click();
  await expect(page.getByTestId('library-twin-beside')).toHaveText('This run is beside the one with the change, which is kept too. Watch shows the two together.');
  await page.getByTestId('library-run-panel').getByRole('link', { name: 'Watch', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]replay=${second}(&|$)`));
  await expect(pairKey(page)).toBeVisible();
  await expect(resultKey(page, OPEN_WITH)).toBeVisible();

  // The second deleted: the first alone, whole, with the key again. Run once more, then the first deleted: the second alone.
  expect((await page.request.delete(`/api/v1/runs/by-key/${second}`)).ok()).toBe(true);
  await page.goto(`/sim?replay=${first}&tab=sim`);
  await expect(resultKey(page, NO_CHANGE_KEY)).toBeVisible();
  await expect(pairKey(page)).toHaveCount(0);
  await expect(figure(page, 'hba1c').getByRole('img')).toHaveAccessibleName('HbA1c: 7.7% at turn 1, 7.6% at turn 2');
  await resultKey(page, NO_CHANGE_KEY).click();
  await expect(resultKey(page, OPEN_WITH)).toBeVisible();
  await expect.poll(async () => (await savedRows(page)).find(row => row.id === first)?.baseline).toBeTruthy();
  const third = (await savedRows(page)).find(row => row.id === first)!.baseline!;
  expect((await page.request.delete(`/api/v1/runs/by-key/${first}`)).ok()).toBe(true);
  await page.goto(`/sim?replay=${third}&tab=sim`);
  await expect(result(page)).toBeVisible();
  await expect(figure(page, 'hba1c').getByRole('img')).toHaveAccessibleName('HbA1c: 7.9% at turn 1, 8% at turn 2');
  await expect(pairKey(page)).toHaveCount(0);
  await expect(resultKeys(page).getByRole('button')).toHaveText(['Change one thing', 'Download the record', 'Copy link', 'Clear']);
});

test('somebody else\'s link shows the one run it names, and nothing of the other', async ({ browser }) => {
  const [mine, theirs] = [await hostedVisitor(browser), await hostedVisitor(browser)];
  try {
    const { first, second } = await bothRuns(mine.page);
    const asked: string[] = [];
    theirs.page.on('request', request => { asked.push(request.url()); });
    for (const [id, other, name, line] of [
      [first, second, `${SUBJECT} under ${CHANGE}`, 'HbA1c: 7.7% at turn 1, 7.6% at turn 2'],
      [second, first, `${SUBJECT} with no change`, 'HbA1c: 7.9% at turn 1, 8% at turn 2'],
    ] as const) {
      asked.length = 0;
      await theirs.page.goto(`/sim?replay=${id}&tab=sim`);
      await expect(twinView(theirs.page).getByRole('heading', { name, exact: true })).toBeVisible();
      await expect(figure(theirs.page, 'hba1c').getByRole('img')).toHaveAccessibleName(line);
      await settle(twinView(theirs.page));
      await expect(resultKeys(theirs.page).getByRole('button')).toHaveText(['Change one thing', 'Download the record', 'Copy link', 'Clear']);
      await expect(costLine(theirs.page)).toHaveCount(0);
      await expect(pairKey(theirs.page)).toHaveCount(0);
      expect(await theirs.page.content()).not.toContain(other);
      expect(asked.filter(url => url.includes(other))).toEqual([]);
    }
  } finally {
    await mine.context.close();
    await theirs.context.close();
  }
});

for (const width of [390, 768, 1100, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test(`the two together read at ${width} px in ${look}: nothing under 15 px, nothing past the column`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
      await firstRun(page);
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator('html')).toHaveCSS('color-scheme', look);
      const inset = Math.max(width < 600 ? 16 : 24, (width - 1200) / 2);
      const check = async (state: string) => {
        await settle(twinView(page));
        const small = failures(await measureText(page, twinView(page))).filter(({ text }) => /[\p{L}\p{N}]/u.test(text));
        expect(small.map(({ text, px, ratio }) => `${text}: ${px} px, ${ratio}`), `${state}: words under their floors`).toEqual([]);
        const past = await page.getByTestId('twin-page').evaluate((view, [left, right]) => Array.from(view.querySelectorAll('*')).flatMap(node => {
          const at = node.getBoundingClientRect();
          if (at.width <= 1 || at.height <= 1 || node.closest('[data-fade-start]')) return [];
          return at.left < left - 1 || at.right > right + 1 ? [`${node.tagName} ${(node.textContent ?? '').slice(0, 40)}: ${at.left} to ${at.right}`] : [];
        }), [inset, width - inset] as const);
        expect(past, `${state}: past the column`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), `${state}: the page scrolls sideways`).toBe(false);
        expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight), `${state}: the page runs past the window's foot`).toBeLessThanOrEqual(0);
      };
      // The key stands in the row of the others, one row at every width, with what the run costs under it.
      await expect(costLine(page)).toBeVisible();
      const keys = await Promise.all((await resultKeys(page).getByRole('button').all()).map(key => key.boundingBox()));
      for (const box of keys) {
        expect(Math.abs(box!.y - keys[0]!.y), 'the keys share one row').toBeLessThan(2);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      expect((await costLine(page).boundingBox())!.y).toBeGreaterThanOrEqual(keys[0]!.y + keys[0]!.height);
      await check('the key');
      const given = twinView(page).getByText('What this run was given', { exact: true });
      await given.scrollIntoViewIfNeeded();
      const lastFigure = (await page.getByTestId('twin-figures').boundingBox())!;
      expect((await given.boundingBox())!.y, 'the figures end above what the run was given').toBeGreaterThanOrEqual(lastFigure.y + lastFigure.height);

      await resultKey(page, NO_CHANGE_KEY).click();
      await expect(resultKey(page, OPEN_WITH)).toBeVisible();
      await expect(pairKey(page)).toBeVisible();
      const hba1c = figure(page, 'hba1c');
      if (width < 600) {
        // The names would not fit at the ends: the words under the chart say both last values.
        await expect(hba1c.locator('[data-twin-end="with"]')).toBeHidden();
      } else {
        await expect(hba1c.locator('[data-twin-end="with"]')).toBeVisible();
        const [one, two] = [(await hba1c.locator('[data-twin-end="with"]').boundingBox())!, (await hba1c.locator('[data-twin-end="without"]').boundingBox())!];
        expect(one.y, 'the names do not touch').toBeGreaterThanOrEqual(two.y + two.height - 1);
      }
      await expect(hba1c.locator('[data-twin-values="with"]')).toHaveText(/^With the change: 7\.7% at turn 1, 7\.6% at turn 2, down 0\.1\spoints$/);
      await expect(hba1c.locator('[data-twin-values="without"]')).toHaveText(/^Without it: 7\.9% at turn 1, 8% at turn 2, up 0\.1\spoints$/);
      expect((await hba1c.getByRole('img').boundingBox())!.height, 'a chart is no taller for being wide').toBeLessThan(200);
      await expect(pairRows(page)).toHaveCount(width >= 1440 ? 2 : 0);
      await check('the two Results');
      await mark(page, 2).click();
      await expect(page.locator('[data-twin-turn="2"]')).toBeVisible();
      await check('a turn of the two');
    });
  }
}

test.describe('Pictures of the two together', () => {
  test.skip(!process.env.TWIN_RESULT_PICTURES, 'Captured by the Digital Twin pictures workflow.');
  test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce' });

  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    for (const look of ['light', 'dark'] as const) {
      test(`the key, a second run at turn 1 and the two together at ${viewport.width} in ${look} @twin-picture`, async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: look });
        const shoot = async (name: string) => {
          await settle(twinView(page));
          await page.screenshot({ path: `test-pictures/twin-result/${name}-${viewport.width}-${look}.png`, animations: 'disabled' });
          // The whole of what scrolls, in a window tall enough to hold it.
          const tall = await page.getByTestId('twin-page').evaluate(node => node.scrollHeight);
          await page.setViewportSize({ width: viewport.width, height: tall + 480 });
          await settle(twinView(page));
          await page.screenshot({ path: `test-pictures/twin-result/${name}-whole-${viewport.width}-${look}.png`, animations: 'disabled' });
          await page.setViewportSize(viewport);
        };
        const sent = sentRuns(page);
        await firstRun(page, { turns: 3, subjectId: TWIN_BASELINE_HELD });
        await expect(page.locator('html')).toHaveCSS('color-scheme', look);
        await costLine(page).scrollIntoViewIfNeeded();
        await shoot('pair-key');
        await resultKey(page, NO_CHANGE_KEY).click();
        await expect(page.locator('[data-twin-turn="1"]')).toBeVisible();
        await shoot('pair-running');
        // The held run is stopped first: while it runs, the tab starts no other.
        expect((await page.request.post('/clear', { data: { runKey: sent.at(-1)?.runKey, stop: true } })).ok()).toBe(true);
        await expect(inPhase(page, 'running')).toHaveCount(0);
        await bothRuns(page, 3);
        await shoot('pair-result');
        await mark(page, 2).click();
        await expect(page.locator('[data-twin-turn="2"]')).toBeVisible();
        await shoot('pair-turns');
      });
    }
  }
});
