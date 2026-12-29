/**
 * A Digital Twin run's events reach the page that ran it.
 *
 * The route forwarded each engine event under its own type name, which the
 * dashboard's one EventSource has no listener for, so Watch waited for its
 * first event until the response came back, and the result had no turn to
 * play. And the run is in
 * t2d-glp1-protocol while the page is on its own scenario, so the live feed's
 * scenario check would skip those events once they arrived.
 *
 * The first tests talk to the real server, over HTTP and SSE, with its engine
 * stubbed (tests-e2e/support/digital-twin-server.ts). The page's request stays
 * open until the test answers it: the server has finished by then, so what
 * Watch shows of the run came over /events and nowhere else. That server holds
 * one run at a time, so the tests run in order.
 *
 * A run started from the Run tab's Start replaces the Digital Twin views:
 * the page opens the run on the Sim tab. The twin's run and its result once
 * stayed on the SIM tab over a new run, and a twin's answer that came back
 * after the page left it brought the result back. A run the server
 * refuses replaces nothing, and a run loaded from a file or a clear of the
 * page's local data replaces the views as a new run does.
 *
 * Delete server data drops every finished run the server holds and tells the
 * pages showing one. A finished twin's result is such a view, so it empties
 * too: the server holds nothing of that run to show again.
 *
 * A twin that finishes is kept. The server saves its run as it saves a
 * Simulation's, so a reload of the page that ran it opens the result again
 * with its turns, Library lists it and opens it on Watch, and the result's
 * Download the record writes a run file that Studio opens in the same view.
 * Clear on a kept twin's result takes it off the page and leaves it in
 * Library. A kept run of a subject with no change opens the same ways, with
 * "No change" where the change stands.
 *
 * A twin on Watch carries the run head a pair carries, with its Stop. Watch
 * had no Stop for a twin: the only way out was Clear local data, which kept
 * nothing. Stop posts the run's key and token, the server ends the run, and
 * Watch keeps what arrived: the turn it stopped at, the turns before it, and
 * the way back to the card, whose fields are as they were. A stopped twin
 * shows no result.
 *
 * A twin's run shows turn by turn: a run line with a mark a turn, and one
 * block a turn with what happened, what the departments read, what was
 * decided and why, what moved and its lines of the log. Its Result draws each
 * figure of its world as a line named by its values. A failure is written
 * where the run was, with the way back to the card and Try again, and a page
 * loaded again while its twin runs goes on with it.
 *
 * A twin's answer comes once its run is over, so a long run's can be lost on
 * the way: a phone that sleeps, a network that changes, a proxy that gives up
 * waiting. The page took the run for failed and let go of it while the server
 * went on. It follows the run on its stream now, to its result or its end.
 */
import { readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page, type Response, type Route } from '@playwright/test';
import { openTab } from '../support/frame.js';
import {
  TWIN_ENGINE_CUT, TWIN_ENGINE_ERROR, TWIN_ENGINE_FAILS, TWIN_ENGINE_FALLBACK, TWIN_ENGINE_HELD, TWIN_ENGINE_PEOPLED, TWIN_ENGINE_SLOW, TWIN_PEOPLE,
  twinArtifact, twinDecision, twinEvents, twinEventsBeforeHold, twinRows,
} from '../support/digital-twin-run.js';
import { noRunOnPage, pressStart, pressTwinStart, twinAnswerHandled, twinStartBand, twinStartKey } from '../support/start-run.js';
import { failures, measureText, settle } from '../support/readability.js';
import { finishedRun } from '../support/run-again.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stub engine runs on a local server of its own.');
test.use({ baseURL: 'http://127.0.0.1:3457' });
test.describe.configure({ mode: 'default' });

const TWIN_ROUTE = '**/api/quickstart/simulate-intervention';
/** The token tests-e2e/support/digital-twin-server.ts starts with; it guards temporary folders only. */
const ADMIN_TOKEN = 'e2e-twin-admin-token';
const ADMIN_TOKEN_KEY = 'paracosm:adminToken';
const LEADER = 'Cautious Methodical Evaluator';
const ROWS = twinRows(twinEvents(LEADER));
/** The rows of a twin the held engine wrote before it waited. */
const HELD_ROWS = twinRows(twinEventsBeforeHold(LEADER));

/** The twin's view on Watch, by where its run stands: running, stopped, failed, or over with its Result. */
const twinView = (page: Page) => page.getByTestId('twin-run');
const running = (page: Page) => page.locator('[data-testid="twin-run"][data-twin-phase="running"]');
const stopped = (page: Page) => page.locator('[data-testid="twin-run"][data-twin-phase="stopped"]');
const failed = (page: Page) => page.locator('[data-testid="twin-run"][data-twin-phase="failed"]');
/** Watch's run head: the pair's, which a twin carries too. */
const runHead = (page: Page) => page.locator('#tabpanel-sim section[aria-label="Run"]');
const stopKey = (page: Page) => page.getByRole('button', { name: 'Stop the run', exact: true });
/** The line of the run's own counts: its turns, its tools and sources, and its spend where that shows. */
const counts = (page: Page) => page.getByTestId('twin-counts');
/** One turn's block. */
const turnBlock = (page: Page, turn: number) => page.locator(`[data-twin-turn="${turn}"]`);
/** What a turn's one department read, in the fold that holds it. */
const turnRead = (page: Page, turn: number) => turnBlock(page, turn).locator('[data-twin-read]');
/** The log's lines in the blocks on screen, in a closed fold too. */
const logLines = (page: Page) => twinView(page).locator('[data-twin-log]');
const runLine = (page: Page) => page.getByRole('slider', { name: 'Run line' });
const mark = (page: Page, position: number | 'end') => page.locator(`[data-run-mark="${position}"]`);
const result = (page: Page) => page.getByRole('heading', { name: 'Result', exact: true });
const resultKeys = (page: Page) => page.getByRole('group', { name: 'Result actions' });
const dismiss = (page: Page) => resultKeys(page).getByRole('button', { name: 'Clear', exact: true });
const failure = (page: Page) => page.locator('#twin-failure');
const failureKeys = (page: Page) => page.getByRole('region', { name: 'Why the run ended' }).getByRole('button');
const pairRunning = (page: Page) => page.getByRole('status', { name: /^Simulation status: Running\./ });
/** What the Run tab says above Start when the server refuses the run. */
const RUN_DID_NOT_START = 'The run did not start. Press Start again.';

/** The Run tab's Digital twin tab, which holds the twin's card. */
const TWIN_TAB = '/sim?tab=quickstart&make=twin';
/** The first preset's subject and its change, by the names its saved run is listed under. */
const SUBJECT = 'Maria Chen';
const CHANGE = '12-week semaglutide + lifestyle protocol';
/** The key on the result that downloads the twin's run file. */
const downloadKey = (page: Page) => resultKeys(page).getByRole('button', { name: 'Download the record', exact: true });
/** A saved twin's row in Library, by the id the server saved it under. */
const libraryRow = (page: Page, id: string) => page.locator(`#tabpanel-library tr[data-run-key="saved:${id}"]`);
/** Where the browser keeps its own copies of runs (hooks/useLocalHistory.helpers.ts). */
const HISTORY_KEY = 'paracosm-local-history-v2';
const libraryPanel = (page: Page) => page.getByTestId('library-run-panel');

/**
 * The id the server saved the finished twin under. The tab notes it while
 * the result stands on the page (components/digital-twin/keptTwin.ts), once
 * the run's stream has said the save landed.
 */
async function savedTwinId(page: Page): Promise<string> {
  const noted = () => page.evaluate(() => window.sessionStorage.getItem('paracosm:keptTwin'));
  await expect.poll(noted, { message: 'the tab notes the saved run of the twin on the page' }).not.toBeNull();
  return (await noted())!;
}

/** Opens the Digital twin tab, chooses the patient's example and presses Start. */
async function startRun(page: Page): Promise<void> {
  await page.goto(TWIN_TAB);
  await page.getByRole('button', { name: 'Patient · treatment' }).click();
  await pressTwinStart(page);
}

/**
 * Lets the request through to the server and holds its answer from the page
 * until the returned function is called. With `subjectId`, the request runs
 * that subject instead of the preset's.
 */
async function holdAnswer(page: Page, subjectId?: string): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>(resolve => { release = resolve; });
  await page.route(TWIN_ROUTE, async route => {
    const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
    const answer = await route.fetch(subjectId
      ? { postData: JSON.stringify({ ...body, subject: { ...body.subject, id: subjectId } }) }
      : undefined);
    await released;
    // A page that has left for a run it started has dropped the request.
    await route.fulfill({ response: answer }).catch(() => undefined);
  });
  return release;
}

/** A run saved from the page, in the shape the Save action writes: one leader's finished turn. */
function savedRun(): { name: string; mimeType: string; buffer: Buffer } {
  const leader = 'Saved Leader';
  const events = [
    { type: 'status', leader: '', data: { phase: 'parallel', maxTurns: 1, actors: [{ name: leader, archetype: 'The Saver' }] } },
    ...twinEvents(leader, 1),
  ];
  const save = {
    config: null,
    events,
    results: [],
    verdict: null,
    startedAt: '2026-11-03T00:00:00.000Z',
    completedAt: '2026-11-03T00:01:00.000Z',
    schemaVersion: 3,
  };
  return { name: 'mars-saved-run.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(save)) };
}

/**
 * Sends the page's twin to the engine that waits part way through its run
 * until it is stopped, and returns the run key and token the page posted.
 */
async function holdEngine(page: Page): Promise<{ runKey?: string; runToken?: string }> {
  const launch: { runKey?: string; runToken?: string } = {};
  await page.route(TWIN_ROUTE, route => {
    const body = route.request().postDataJSON() as { runKey: string; runToken: string; subject: Record<string, unknown> };
    launch.runKey = body.runKey;
    launch.runToken = body.runToken;
    return route.continue({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: TWIN_ENGINE_HELD } }) });
  });
  return launch;
}

/**
 * Answers every /setup as the server answers a visitor who has used the
 * day's run (the /setup rate limit in src/server/server-app.ts): no run
 * starts.
 */
async function refuseRuns(page: Page): Promise<void> {
  await page.route('**/setup', route => route.fulfill({
    status: 429,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'Rate limit exceeded. Maximum 1 simulations per day. Add your own API keys in Settings to remove this limit.', limit: 1, remaining: 0 }),
  }));
}

/** Starts a pair run from the Run tab's Start; the page opens the run on the Sim tab. */
async function startPairRun(page: Page): Promise<void> {
  await pressStart(page);
  await expect(page).toHaveURL(/[?&]tab=sim\b/);
}

/** Loads a saved run from a file through Studio, taking whatever the page shows. */
async function loadSavedRun(page: Page): Promise<void> {
  await openTab(page, 'studio');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a file', exact: true }).click();
  await (await chooser).setFiles(savedRun());
  await page.getByRole('button', { name: /^(Load|Replace current simulation)$/ }).click();
}

async function expectProgressOfWholeRun(page: Page): Promise<void> {
  await expect(running(page)).toBeVisible();
  await expect(counts(page)).toContainText('turn 2/2');
  // This server's keys pay for a run that brings none: the page shows no call or cost figure of it.
  await expect(counts(page)).not.toContainText(/call|USD/);
  await expect(counts(page)).toContainText('1 tool');
  await expect(counts(page)).toContainText('2 sources');
  await expect(logLines(page)).toHaveCount(ROWS);
  await expect(page.getByText('Waiting for the first turn')).toHaveCount(0);
  await expect(turnRead(page, 2)).toBeVisible();
  await expect(turnRead(page, 2)).toContainText('Turn 2: HbA1c is falling.');
}

/** The Result holds the whole run: its last turn, picked on the run line, shows every turn with every line of the log. */
async function expectWholeRun(page: Page): Promise<void> {
  await expect(result(page)).toBeVisible();
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Result');
  await mark(page, 2).click();
  await expect(turnBlock(page, 2)).toBeVisible();
  await expect(logLines(page)).toHaveCount(ROWS);
  await mark(page, 'end').click();
  await expect(result(page)).toBeVisible();
}

/** Waits for the answer of a twin's request, then for what the page would draw of it. */
async function answerDrawn(page: Page, answer: Promise<Response>): Promise<void> {
  await (await answer).finished();
  await page.evaluate(() => new Promise(done => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
}

/** Opens a fold of the twin's view, where it is closed. */
async function openFold(within: Locator, name: string | RegExp): Promise<void> {
  const key = within.getByRole('button', { name });
  if (await key.getAttribute('aria-expanded') !== 'true') await key.click();
  await expect(key).toHaveAttribute('aria-expanded', 'true');
}

test.describe('Digital Twin events @twin', () => {
  test.beforeEach(async ({ request }) => {
    expect((await request.post('/clear')).ok()).toBe(true);
  });

  test('the page that ran it, on another scenario, counts the events as they arrive and plays them back', async ({ page }) => {
    // A screen reader reads changes to a live region it already holds, not
    // the words of one that arrives with them: the turn's region must be in
    // the page, empty, before the first turn.
    await page.addInitScript(() => {
      const w = window as Window & { addedWithTurn?: boolean };
      w.addedWithTurn = false;
      new MutationObserver(records => {
        for (const record of records) {
          for (const node of Array.from(record.addedNodes)) {
            if (!(node instanceof Element)) continue;
            const regions = [node, ...Array.from(node.querySelectorAll('[aria-live="polite"]'))]
              .filter(el => el.getAttribute('aria-live') === 'polite');
            if (regions.some(el => /^Turn \d+ of \d+$/.test(el.textContent ?? ''))) w.addedWithTurn = true;
          }
        }
      }).observe(document, { childList: true, subtree: true });
    });
    const release = await holdAnswer(page);
    await startRun(page);
    await expectProgressOfWholeRun(page);
    // The run's status bar follows the twin's turns, and reads each one aloud.
    const status = page.getByRole('region', { name: 'Run status' });
    await expect(status.getByRole('progressbar', { name: 'Simulation progress, turn 2 of 2' })).toHaveCount(1);
    await expect(status.locator('[aria-live="polite"]').filter({ hasText: /^Turn 2 of 2$/ })).toHaveCount(1);
    // Its time is in the twin's own world's weeks, as the turn on Watch is, whatever scenario the page holds.
    await expect(status).toContainText('W3');
    expect(await page.evaluate(() => (window as Window & { addedWithTurn?: boolean }).addedWithTurn)).toBe(false);
    // The server paid for the run: its status bar names no spend either.
    await expect(status).not.toContainText(/tokens|calls|\$/);

    release();
    await expectWholeRun(page);
    // Watch it again plays the turns from the first, and Pause holds the turn it reached.
    await page.getByRole('button', { name: 'Watch it again', exact: true }).click();
    await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 1 of 2 on screen');
    await expect(turnBlock(page, 1)).toBeVisible();
    await expect(turnBlock(page, 2), 'a turn that has not come round again is not shown').toHaveCount(0);
    await expect(result(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: /^Speed/ }).click();
    await page.getByRole('menuitemradio', { name: '4x' }).click();
    await page.waitForTimeout(2_000);
    await expect(runLine(page), 'nothing moves while paused').toHaveAttribute('aria-valuetext', 'Turn 1 of 2 on screen');
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(turnBlock(page, 2)).toBeVisible();
    await expect(result(page), 'the turns play to the Result').toBeVisible({ timeout: 15_000 });

    // The run is not this page's scenario's: it goes in no history of it.
    expect(await page.evaluate(() => sessionStorage.getItem('paracosm:lastCachedRunFingerprint'))).toBeNull();

    // Clearing the result returns to the twin's card and leaves the page as it was before the run.
    await dismiss(page).click();
    await expect(result(page)).toHaveCount(0);
    await expect(page).toHaveURL(/[?&]make=twin(&|$)/);
    await expect(twinButton(page)).toBeVisible();
    await openTab(page, 'sim');
    await expect(noRunOnPage(page)).toBeVisible();
    await expect(finishedRun(page)).toHaveCount(0);
  });

  test('a twin on the visitor\'s own key counts its calls and its cost while it runs and at its result', async ({ page }) => {
    // A provider key as Settings saves it in this browser tab; the stub engine calls no model with it.
    await page.addInitScript(() => window.sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-fixture"}'));
    const release = await holdAnswer(page);
    await startRun(page);
    await expect(running(page)).toBeVisible();
    await expect(counts(page)).toContainText('turn 2/2');
    await expect(counts(page)).toContainText('18 calls');
    await expect(counts(page)).toContainText('0.018 USD');
    // The status bar's spend is the twin's: the page's own scenario ran nothing.
    const status = page.getByRole('region', { name: 'Run status' });
    await expect(status).toContainText(/\d+k tokens/);

    release();
    await expect(result(page)).toBeVisible();
    await expect(counts(page)).toContainText('18 calls');
    await expect(counts(page)).toContainText('0.018 USD');
    await expect(status).toContainText(/\d+k tokens/);
  });

  test('the run status bar counts the twin\'s own validation fallbacks on another scenario', async ({ page }) => {
    const release = await holdAnswer(page, TWIN_ENGINE_FALLBACK);
    await startRun(page);
    await expect(running(page)).toBeVisible();
    const status = page.getByRole('region', { name: 'Run status' });
    await expect(status.getByRole('progressbar', { name: 'Simulation progress, turn 2 of 2' })).toHaveCount(1);
    await expect(status.getByLabel('1 validation fallback', { exact: true })).toBeVisible();
    release();
    await expect(result(page)).toBeVisible();
    await expect(status.getByLabel('1 validation fallback', { exact: true })).toBeVisible();
  });

  test('the run menu opens the twin\'s own scenario in Studio, and Back returns to its result', async ({ page }) => {
    await startRun(page);
    await expect(result(page)).toBeVisible();
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    await page.getByRole('menuitem', { name: 'Edit this scenario', exact: true }).click();
    // The page's scenario is another: the copy is of the one the twin played.
    await expect(page.getByTestId('kind-line')).toContainText('This is your copy, under the id t2d-glp1-protocol-copy.');
    await page.goBack();
    await expect(result(page)).toBeVisible();
  });

  test('a finished twin is kept: a reload opens its result again, Library lists it and opens it on Watch, and its file opens from Studio', async ({ page }) => {
    await startRun(page);
    await expectWholeRun(page);
    const id = await savedTwinId(page);

    // The result's keys stand on one row, each a full target, in their order.
    await expect(resultKeys(page).getByRole('button')).toHaveText(['Change one thing', 'Run the subject with no change', 'Download the record', 'Copy link', 'Clear']);
    const boxes = await Promise.all((await resultKeys(page).getByRole('button').all()).map(key => key.boundingBox()));
    for (const [index, box] of boxes.entries()) {
      expect(Math.abs(box!.y - boxes[0]!.y), 'the keys share one row').toBeLessThan(2);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      if (index > 0) expect(box!.x).toBeGreaterThanOrEqual(boxes[index - 1]!.x + boxes[index - 1]!.width);
    }

    // The file: the run's events and its artifact, marked a digital twin's and stamped with the twin's own scenario.
    const [saved] = await Promise.all([page.waitForEvent('download'), downloadKey(page).click()]);
    expect(saved.suggestedFilename()).toMatch(/^digital-twin-maria-chen-\d+events\.json$/);
    // Kept under its own name, as a visitor's downloads folder keeps it: Studio reads the name.
    const filePath = test.info().outputPath(saved.suggestedFilename());
    await saved.saveAs(filePath);
    const file = JSON.parse(readFileSync(filePath, 'utf8')) as {
      kind?: string; schemaVersion?: number; scenario?: { id?: string };
      events: Array<{ type: string }>; results: Array<{ artifact?: { subject?: { name?: string }; intervention?: { name?: string } } }>;
    };
    expect(file.kind).toBe('digital-twin');
    expect(typeof file.schemaVersion).toBe('number');
    expect(file.scenario?.id).toBe('t2d-glp1-protocol');
    expect(file.events.filter(event => event.type === 'turn_done')).toHaveLength(2);
    expect(file.results[0]?.artifact?.subject?.name).toBe(SUBJECT);
    expect(file.results[0]?.artifact?.intervention?.name).toBe(CHANGE);

    // A reload opens the saved twin by its saved run's address, in the twin's own view, with its turns.
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${id}(&|$)`));
    await expectWholeRun(page);
    await expect(page.getByRole('button', { name: 'Watch it again', exact: true })).toBeVisible();
    // The saved run's line stands in the run head's place, so the view says what the twin is of.
    await expect(page.locator('#twin-run-head')).toHaveCount(0);
    await expect(twinView(page).getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true })).toBeVisible();
    await expect(twinView(page).getByText(`World: T2D + GLP-1 Care · Decider: ${LEADER} · 2 turns`, { exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Watching a saved digital twin: Maria Chen, 12-week semaglutide/ })).toBeVisible();
    // Reports, which sets a run's leaders side by side under a verdict, says where the twin is.
    await openTab(page, 'reports');
    await expect(page.getByRole('heading', { name: 'A digital twin has no report.', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Open Watch', exact: true }).click();
    await expect(result(page)).toBeVisible();
    // The two-column run view is not drawn for it, and its address asks for no turn.
    await expect(page.getByTestId('pair-figures')).toHaveCount(0);
    await expect(page).not.toHaveURL(/watchPlay|watchTurn/);
    await expect(downloadKey(page)).toBeVisible();

    // Library lists it as a digital twin, by its subject and its change.
    await openTab(page, 'library');
    const row = libraryRow(page, id);
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute('data-twin', 'true');
    await expect(row).toHaveAttribute('aria-label', new RegExp(`^${SUBJECT}, .*Digital twin, .*2 turns, `));
    await expect(row).toContainText(`${SUBJECT}, ${CHANGE}`);
    await expect(row).toContainText('Digital twin');
    await expect(row, 'no judge compares a twin').not.toContainText('No verdict');
    await row.click();
    const panel = libraryPanel(page);
    await expect(panel).toHaveAttribute('data-twin', 'true');
    await expect(panel.getByRole('heading', { name: `${SUBJECT}, ${CHANGE}`, exact: true })).toBeVisible();
    await expect(panel).toContainText(/Digital twin · \S/);
    await expect(panel.getByRole('button', { name: 'Copy link', exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Delete', exact: true })).toBeVisible();
    // The keys a twin cannot use are absent, and one line says why.
    await expect(panel.getByRole('link', { name: 'Reports' })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Reports' })).toHaveCount(0);
    await expect(panel.getByRole('button', { name: 'Compare' })).toHaveCount(0);
    await expect(panel.getByTestId('library-twin-note')).toHaveText('A digital twin’s result and its turns open on Watch. Reports and Compare are for a Simulation’s runs.');

    // Watch opens it in the twin's own view.
    await panel.getByRole('link', { name: 'Watch', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${id}(&|$)`));
    await expectWholeRun(page);

    // Clear takes the result off the page, returns to the twin's card and leaves the saved run on the server.
    await dismiss(page).click();
    await expect(result(page)).toHaveCount(0);
    await expect(page).toHaveURL(/[?&]tab=quickstart(&|$)/);
    await expect(page).toHaveURL(/[?&]make=twin(&|$)/);
    await expect(page).not.toHaveURL(/[?&]replay=/);
    await expect(twinButton(page)).toBeVisible();
    const listed = await (await page.request.get('/sessions')).json() as { sessions: Array<{ id: string; kind?: string; twin?: { subject: string; intervention: string } }> };
    const kept = listed.sessions.find(session => session.id === id);
    expect(kept?.kind).toBe('digital-twin');
    expect(kept?.twin).toEqual({ subject: SUBJECT, intervention: CHANGE });

    // The file opens again from Studio's Choose a file: the kind line names it, and it lands in the twin's view.
    await openTab(page, 'studio');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a file', exact: true }).click();
    await (await chooser).setFiles(filePath);
    const preview = page.getByRole('dialog', { name: 'Load simulation' });
    await expect(preview).toContainText(`Digital twin: ${SUBJECT}, ${CHANGE}`);
    await expect(page.getByTestId('kind-line')).toContainText('is a digital twin’s saved run. Opening it on Watch…');
    await preview.getByRole('button', { name: /^(Load|Replace current simulation)$/ }).click();
    await expectWholeRun(page);
    await expect(page).not.toHaveURL(/[?&]replay=/);
    // The server is not known to hold a run that a file brought: there is no link to copy.
    await expect(resultKeys(page).getByRole('button')).toHaveText(['Change one thing', 'Download the record', 'Clear']);

    // Clear on a twin opened from a file empties the page and returns to the card.
    await dismiss(page).click();
    await expect(result(page)).toHaveCount(0);
    await expect(page).toHaveURL(/[?&]make=twin(&|$)/);
    await expect(twinButton(page)).toBeVisible();
  });

  test('a saved run with no change opens in the twin\'s own view from Library, by its link, after a reload and from its file', async ({ page, browser, baseURL }) => {
    await startRun(page);
    await expect(result(page)).toBeVisible();
    const first = await savedTwinId(page);
    // The page's own request of this run: the first run's subject, with its change left out and its saved run named.
    const replay = await (await page.request.get(`/sessions/${first}/replay`)).text();
    const data = replay.split('\n\n').find(frame => frame.startsWith('event: result\n'))!.split('\n').find(line => line.startsWith('data: '))!;
    const { subject } = (JSON.parse(data.slice('data: '.length)) as { artifact: { subject: unknown } }).artifact;
    const ran = await page.request.post('/api/quickstart/simulate-intervention', {
      data: { subject, baselineOf: first, options: { maxTurns: 2, seed: 11, costPreset: 'economy' } },
    });
    expect(ran.status(), await ran.text()).toBe(200);

    // Both runs are kept, and each row names the other.
    type Row = { id: string; twin?: unknown; baselineOf?: string; baseline?: string };
    const rows = async () => (await (await page.request.get('/sessions')).json() as { sessions: Row[] }).sessions;
    await expect.poll(async () => (await rows()).find(row => row.id === first)?.baseline).toBeTruthy();
    const id = (await rows()).find(row => row.id === first)!.baseline!;
    expect((await rows()).find(row => row.id === id)).toMatchObject({ baselineOf: first, twin: { subject: SUBJECT, intervention: null } });

    // Library names it by its subject with no change, and its Watch key opens it.
    await page.goto('/sim?tab=library');
    const row = libraryRow(page, id);
    await expect(row).toHaveAttribute('data-twin', 'true');
    await expect(row).toContainText(`${SUBJECT}, no change`);
    await expect(libraryRow(page, first)).toContainText(`${SUBJECT}, ${CHANGE}`);
    await row.click();
    await expect(libraryPanel(page).getByRole('heading', { name: `${SUBJECT}, no change`, exact: true })).toBeVisible();
    await libraryPanel(page).getByRole('link', { name: 'Watch', exact: true }).click();
    const opensHere = async (where: Page) => {
      await expect(where.getByRole('status').filter({ hasText: /^Watching a saved digital twin: Maria Chen, no change on T2D/ })).toBeVisible();
      await expect(result(where)).toBeVisible();
      await expect(twinView(where).getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
      await openFold(twinView(where), 'What this run was given');
      await expect(twinView(where).getByText('No change', { exact: true })).toBeVisible();
      // How long a change lasts is said of a change alone.
      await expect(where.getByTestId('twin-lasts-line')).toHaveCount(0);
    };
    await opensHere(page);
    await page.reload();
    await opensHere(page);
    const link = page.url();
    const other = await browser.newContext({ baseURL });
    try {
      const elsewhere = await other.newPage();
      await elsewhere.goto(link);
      await opensHere(elsewhere);
    } finally {
      await other.close();
    }

    // Its file says so in its name, and opens again from Studio.
    const [saved] = await Promise.all([page.waitForEvent('download'), downloadKey(page).click()]);
    expect(saved.suggestedFilename()).toMatch(/^digital-twin-maria-chen-no-change-\d+events\.json$/);
    const filePath = test.info().outputPath(saved.suggestedFilename());
    await saved.saveAs(filePath);
    await openTab(page, 'studio');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a file', exact: true }).click();
    await (await chooser).setFiles(filePath);
    const preview = page.getByRole('dialog', { name: 'Load simulation' });
    await expect(preview).toContainText(`Digital twin: ${SUBJECT}, no change`);
    await preview.getByRole('button', { name: /^(Load|Replace current simulation)$/ }).click();
    await expect(page.locator('#tabpanel-sim').getByRole('heading', { name: `${SUBJECT} with no change`, exact: true })).toBeVisible();
    await expect(result(page)).toBeVisible();
  });

  test('a page that did not run it stays without it', async ({ page, browser, baseURL }) => {
    const other = await browser.newContext({ baseURL });
    try {
      const otherPage = await other.newPage();
      await otherPage.goto('/sim?tab=sim');
      await expect(noRunOnPage(otherPage)).toBeVisible();

      const release = await holdAnswer(page);
      await startRun(page);
      await expectProgressOfWholeRun(page);
      release();
      await expectWholeRun(page);

      await expect(noRunOnPage(otherPage)).toBeVisible();
      await expect(finishedRun(otherPage)).toHaveCount(0);
      await otherPage.reload();
      await expect(noRunOnPage(otherPage)).toBeVisible();
      await expect(finishedRun(otherPage)).toHaveCount(0);
    } finally {
      await other.close();
    }
  });

  test('a run started with Start replaces the result', async ({ page }) => {
    await startRun(page);
    await expectWholeRun(page);

    await startPairRun(page);
    await expect(pairRunning(page)).toBeVisible();
    await expect(result(page)).toHaveCount(0);
    await expect(running(page)).toHaveCount(0);
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen$/);
  });

  test('a run started during the twin\'s run replaces its progress', async ({ page }) => {
    const release = await holdAnswer(page);
    await startRun(page);
    await expectProgressOfWholeRun(page);

    // The page leaves for the run it started, and with it the twin's request.
    await startPairRun(page);
    await expect(pairRunning(page)).toBeVisible();
    await expect(running(page)).toHaveCount(0);

    release();
    await expect(result(page)).toHaveCount(0);
    await expect(running(page)).toHaveCount(0);
    await expect(pairRunning(page)).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', /^Turn 1 of \d+ on screen$/);
  });

  test('a run the server refuses leaves the twin\'s progress as it was, and the twin\'s answer still lands', async ({ page }) => {
    await refuseRuns(page);
    const release = await holdAnswer(page);
    await startRun(page);
    await expectProgressOfWholeRun(page);

    // The refused press stays on the Run tab and says so above Start.
    await pressStart(page);
    await expect(page.getByTestId('start-failure')).toHaveText(RUN_DID_NOT_START);
    await openTab(page, 'sim');
    await expectProgressOfWholeRun(page);

    release();
    await expectWholeRun(page);
  });

  test('a run the server refuses leaves a finished twin\'s result and its turns', async ({ page }) => {
    await refuseRuns(page);
    await startRun(page);
    await expect(result(page)).toBeVisible();

    await pressStart(page);
    await expect(page.getByTestId('start-failure')).toHaveText(RUN_DID_NOT_START);
    await openTab(page, 'sim');
    await expectWholeRun(page);
  });

  test('a twin\'s failure that comes back after the page left it says nothing on the Quickstart tab', async ({ page }) => {
    const release = await holdAnswer(page, TWIN_ENGINE_FAILS);
    await startRun(page);
    await expect(running(page)).toBeVisible();

    // The page leaves the twin for a run loaded from a file, and stays open.
    await loadSavedRun(page);
    await expect(running(page)).toHaveCount(0);
    await expect(finishedRun(page)).toBeVisible();

    const answered = page.waitForResponse(TWIN_ROUTE);
    release();
    await answerDrawn(page, answered);
    await openTab(page, 'quickstart');
    await expect(page.getByRole('button', { name: 'Patient · treatment' })).toBeVisible();
    await expect(page.getByText(TWIN_ENGINE_ERROR)).toHaveCount(0);
    await expect(page.getByText('Digital twin failed')).toHaveCount(0);
  });

  test('a run loaded from a file replaces the result', async ({ page }) => {
    await startRun(page);
    await expect(result(page)).toBeVisible();

    await loadSavedRun(page);

    await expect(result(page)).toHaveCount(0);
    await expect(finishedRun(page)).toBeVisible();
  });

  for (const { kind, cause, again } of [
    { kind: 'network', cause: 'the model provider did not answer.', again: true },
    { kind: 'quota', cause: 'the model provider ran out of credits.', again: false },
  ]) {
    test(`a twin its provider ended (${kind}) says so where the run was, keeps its turns and leads back to its fields`, async ({ page }) => {
      let release = () => {};
      const released = new Promise<void>(resolve => { release = resolve; });
      await page.route(TWIN_ROUTE, async route => {
        const answer = await route.fetch();
        const json = await answer.json() as { artifact: Record<string, unknown> };
        const providerError = { kind, provider: 'openai', message: 'The provider said no.' };
        await released;
        await route.fulfill({ response: answer, json: { ...json, artifact: { ...json.artifact, aborted: true, providerError } } });
      });
      await startRun(page);
      await expectProgressOfWholeRun(page);
      release();
      await expect(failed(page)).toBeVisible();
      await expect(failure(page)).toContainText(`The run stopped at turn 2: ${cause}`);
      await expect(failure(page), 'focus goes to what went wrong').toBeFocused();
      // The turns that arrived stay, and no result follows them. Nothing stands in for the sentence: no notice, no empty Watch.
      await expect(logLines(page)).toHaveCount(ROWS);
      await expect(result(page)).toHaveCount(0);
      await expect(page.getByText('Digital twin failed')).toHaveCount(0);
      await expect(noRunOnPage(page)).toHaveCount(0);
      await expect(page.getByRole('region', { name: 'Run status' })
        .getByRole('status', { name: /^Simulation status: Interrupted/ })).toBeVisible();
      // The same twin again only where it may work: spent credits would refuse it as before.
      await expect(failureKeys(page)).toHaveText(['Back to the Digital twin', again ? 'Try again' : 'Clear']);

      await failureKeys(page).first().click();
      await expect(runTab(page)).toHaveAttribute('aria-current', 'page');
      await expect(page).toHaveURL(/[?&]make=twin\b/);
      await expect(changeName(page)).toHaveValue(CHANGE);
      await expect(changeName(page), 'focus goes to the name of the change').toBeFocused();
    });
  }

  test('a twin whose provider ends it at turn 2 of 4 names that turn, and shows none of the turns it never played', async ({ page }) => {
    await page.route(TWIN_ROUTE, route => {
      const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
      return route.continue({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: TWIN_ENGINE_CUT } }) });
    });
    await startTurns(page, 4);
    await expect(failure(page)).toContainText('The run stopped at turn 2: the model provider ran out of credits.');
    await expect(counts(page)).toContainText('turn 2/4');
    await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 2 of 4 on screen. The run stopped here.');
    await expect(turnBlock(page, 2)).toBeVisible();
    for (const turn of [3, 4]) await expect(turnBlock(page, turn)).toHaveCount(0);
    await expect(figureLines(page).locator('[data-twin-figure="hba1c"]').getByRole('img')).toHaveAccessibleName('HbA1c: 7.7% at turn 1, 7.6% at turn 2');
  });

  test('a twin whose answer comes back cut short shows no result: Watch keeps its turns, stopped', async ({ page }) => {
    // The server stopped the twin with no Stop from this page: its answer is what the engine had, marked aborted.
    // The answer waits until the run's events are on the page, as the server answers once its engine has returned.
    let release = () => {};
    const released = new Promise<void>(resolve => { release = resolve; });
    await page.route(TWIN_ROUTE, async route => {
      const answer = await route.fetch();
      const json = await answer.json() as { artifact: Record<string, unknown> };
      await released;
      await route.fulfill({ response: answer, json: { ...json, artifact: { ...json.artifact, aborted: true } } });
    });
    await startRun(page);
    await expectProgressOfWholeRun(page);
    release();
    await expect(stopped(page)).toBeVisible();
    await expect(running(page)).toHaveCount(0);
    await expect(result(page)).toHaveCount(0);
    // The line opens with its warning mark, which a screen reader skips.
    await expect(runHead(page).getByRole('status'))
      .toContainText('The run stopped at turn 2: the server interrupted it. The twin’s fields are kept on Run.');
    await expect(stopKey(page)).toHaveCount(0);
    await expect(logLines(page)).toHaveCount(ROWS);
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Interrupted/ })).toBeVisible();
  });

  test('after Stop the Digital twin tab takes the next run at once, though the stopped run\'s answer is still out', async ({ page }) => {
    // The stopped run's request is answered once its last model call is back: here, when the test lets it in.
    let letIn = () => {};
    const held = new Promise<void>(resolve => { letIn = resolve; });
    let posts = 0;
    await page.route(TWIN_ROUTE, async route => {
      posts += 1;
      if (posts > 1) return route.continue();
      const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
      const answer = await route.fetch({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: TWIN_ENGINE_HELD } }) });
      await held;
      return route.fulfill({ response: answer });
    });
    await startRun(page);
    await expect(turnBlock(page, 2)).toContainText('Week 8 labs');
    await stopKey(page).click();
    await expect(page.getByRole('button', { name: 'Keep watching', exact: true })).toBeFocused();
    await stopKey(page).click();
    await expect(stopped(page)).toBeVisible();
    await runHead(page).getByRole('link', { name: 'Go to Run', exact: true }).click();
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
    await expect(page.getByTestId('twin-on-watch')).toHaveCount(0);

    // The next run goes to its Result, and the first one's late answer changes nothing of it.
    await pressTwinStart(page);
    await expectWholeRun(page);
    const late = page.waitForResponse(TWIN_ROUTE);
    letIn();
    await answerDrawn(page, late);
    await expect(result(page)).toBeVisible();
    await openTab(page, 'quickstart');
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
    await expect(twinFailure(page)).toHaveCount(0);
    expect(posts).toBe(2);
  });

  test('Stop on Watch stops a running twin: the page posts the stop, says at which turn, keeps its events, and the card keeps its fields', async ({ page }) => {
    const launch = await holdEngine(page);
    await page.goto(TWIN_TAB);
    await page.getByRole('button', { name: 'Patient · treatment' }).click();
    const fields = twinCard(page).locator('input, textarea, select');
    const values = () => fields.evaluateAll(nodes => nodes.map(node =>
      (node as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value,
    ));
    const before = await values();
    expect(before.length).toBeGreaterThan(0);
    const answered = page.waitForResponse(TWIN_ROUTE);
    await pressTwinStart(page);

    // The running twin: the run head a pair has, over the twin's turns, with its Stop. It says what the twin is of, and
    // took focus as the run opened.
    await expect(running(page)).toBeVisible();
    const head = runHead(page);
    const heading = head.getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    await expect(head).toContainText(`World: T2D + GLP-1 Care · Decider: ${LEADER} · 2 turns`);
    await expect(counts(page)).toContainText('turn 2/2');
    await expect(logLines(page)).toHaveCount(HELD_ROWS);
    await expect(head.getByRole('status')).toHaveText('Turn 2 is running.');
    await expect(result(page)).toHaveCount(0);

    // The key asks first. Escape keeps the run and gives the key its focus back.
    await stopKey(page).click();
    const fold = head.getByRole('group', { name: 'Stop the run? Turns that arrived stay on this page.' });
    await expect(fold.getByRole('button', { name: 'Keep watching', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(fold).toHaveCount(0);
    await expect(stopKey(page)).toBeFocused();
    await expect(running(page)).toBeVisible();

    // Enter on the key asks again, and the confirmation posts the stop: the run's key, and its token in the header.
    await page.keyboard.press('Enter');
    await expect(fold).toBeVisible();
    const posted = page.waitForRequest(sent => sent.method() === 'POST' && new URL(sent.url()).pathname === '/clear'
      && (sent.postData() ?? '').includes('"stop":true'));
    await fold.getByRole('button', { name: 'Stop the run', exact: true }).click();
    const stop = await posted;
    expect(typeof launch.runKey).toBe('string');
    expect(stop.postDataJSON()).toEqual({ runKey: launch.runKey, stop: true });
    expect(stop.headers()['x-paracosm-run-token']).toBe(`${launch.runKey}.${launch.runToken}`);
    expect(await (await stop.response())?.json()).toEqual({ cleared: true, runKey: launch.runKey });

    // The stopped twin: the turn it stopped at, the turns that arrived with their events, and no Stop.
    await expect(stopped(page)).toBeVisible();
    await expect(running(page)).toHaveCount(0);
    await expect(head.getByRole('status')).toHaveText('You stopped the run at turn 2. The twin’s fields are kept on Run.');
    await expect(stopKey(page)).toHaveCount(0);
    await expect(counts(page)).toContainText('turn 2/2');
    await expect(counts(page)).toContainText('1 tool');
    await expect(logLines(page)).toHaveCount(HELD_ROWS);
    await openFold(turnBlock(page, 1), 'What the departments read');
    await expect(turnRead(page, 1)).toBeVisible();
    await expect(turnRead(page, 1)).toContainText('Turn 1: HbA1c is falling.');
    await expect(turnBlock(page, 2).getByText('Week 8 labs').first()).toBeVisible();
    await expect(turnBlock(page, 2)).toContainText('The run stopped before this decision.');
    // The run line's last mark says where it stopped, and has no Result after it.
    await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 2 of 2 on screen. The run stopped here.');
    await expect(mark(page, 'end')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Interrupted\./ })).toBeVisible();

    // The stopped twin's request answers with what the engine had. The page shows none of it as a result.
    await answerDrawn(page, answered);
    await expect(result(page)).toHaveCount(0);
    await expect(stopped(page)).toBeVisible();

    // The way back: Run's Digital twin tab, the card's fields as they were. Watch keeps the stopped twin.
    await head.getByRole('link', { name: 'Go to Run', exact: true }).click();
    await expect(runTab(page)).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveURL(/[?&]make=twin\b/);
    expect(await values()).toEqual(before);
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
    await openTab(page, 'sim');
    await expect(stopped(page)).toBeVisible();
    await expect(logLines(page)).toHaveCount(HELD_ROWS);
  });

  test('clearing local data clears the result', async ({ page }) => {
    await startRun(page);
    await expect(result(page)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();

    page.once('dialog', dialog => void dialog.accept());
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    await page.getByRole('menuitem', { name: /Clear local data/ }).click();
    await openTab(page, 'sim');

    await expect(result(page)).toHaveCount(0);
    await expect(noRunOnPage(page)).toBeVisible();
  });

  test('Delete server data clears the result of a finished twin, whose run the server drops', async ({ page }) => {
    // The admin token is saved in this browser before the page loads, as an operator's is.
    await page.addInitScript(([key, token]) => window.localStorage.setItem(key, token), [ADMIN_TOKEN_KEY, ADMIN_TOKEN] as const);
    await startRun(page);
    await expect(result(page)).toBeVisible();

    page.once('dialog', dialog => void dialog.accept());
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    await page.getByRole('menuitem', { name: 'Delete server data' }).click();
    await expect(page.getByText(/ files deleted on the server\./).first()).toBeVisible();
    await openTab(page, 'sim');

    await expect(result(page)).toHaveCount(0);
    await expect(noRunOnPage(page)).toBeVisible();
  });

  test('clearing local data while a twin still runs keeps the twin\'s later events out of the page\'s views', async ({ page }) => {
    // The twin writes an event every 150 ms, and the page's /clear takes a
    // second to reach the server: the twin's events in that second arrive
    // after the page dropped its run and before the server says which run
    // is writing.
    await page.route('**/clear', async route => {
      await new Promise(resolve => setTimeout(resolve, 1000));
      await route.continue();
    });
    await page.route(TWIN_ROUTE, route => {
      const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
      return route.continue({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: TWIN_ENGINE_SLOW } }) });
    });
    const answered = page.waitForResponse(TWIN_ROUTE);
    await startRun(page);
    await expect(running(page)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Running/ })).toBeVisible();
    await expect(counts(page)).toContainText('turn 1/2');

    page.once('dialog', dialog => void dialog.accept());
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    await page.getByRole('menuitem', { name: /Clear local data/ }).click();
    await openTab(page, 'sim');

    await answerDrawn(page, answered);
    await expect(running(page)).toHaveCount(0);
    await expect(result(page)).toHaveCount(0);
    await expect(noRunOnPage(page)).toBeVisible();
    await expect(page.getByText('Week 8 labs')).toHaveCount(0);
  });

  test('a run whose engine fails says at which turn and why, and Try again runs the same twin', async ({ page }) => {
    let fails = true;
    await page.route(TWIN_ROUTE, (route: Route) => {
      const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
      return route.continue(fails ? { postData: JSON.stringify({ ...body, subject: { ...body.subject, id: TWIN_ENGINE_FAILS } }) } : undefined);
    });
    await startRun(page);
    await expect(failed(page)).toBeVisible();
    await expect(failure(page)).toContainText(`The run stopped at turn 1: ${TWIN_ENGINE_ERROR}.`);
    await expect(turnBlock(page, 1)).toContainText('Week 4 labs');
    await expect(running(page)).toHaveCount(0);
    // The card keeps the failure and the fields behind it.
    await failureKeys(page).first().click();
    await expect(twinFailure(page)).toHaveText(`Intervention run failed: ${TWIN_ENGINE_ERROR}`);
    await openTab(page, 'sim');
    await expect(failure(page)).toBeVisible();

    // A page loaded again shows the same failure over the same turns, never the run in another view.
    await page.reload();
    await expect(failure(page)).toContainText(`The run stopped at turn 1: ${TWIN_ENGINE_ERROR}.`);
    await expect(turnBlock(page, 1)).toContainText('Week 4 labs');
    await expect(page.getByText('Simulation Error')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Run a digital twin', includeHidden: true }), 'the card stands behind Watch').toBeAttached();

    // The same twin once more, from where it failed: its fields are the card's, and the run is one of its own.
    fails = false;
    await failureKeys(page).last().click();
    await expect(failed(page)).toHaveCount(0);
    await expect(runHead(page).getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true })).toBeVisible();
    await expectWholeRun(page);
  });

  /**
   * Lets the twin's request through to the server, which runs `subjectId` to
   * its end, and gives the page `answer` in place of the server's own when the
   * returned function is called.
   */
  async function loseAnswer(page: Page, subjectId: string, answer: (route: Route) => Promise<void>): Promise<() => void> {
    let lose = () => {};
    const lost = new Promise<void>(resolve => { lose = resolve; });
    await page.route(TWIN_ROUTE, async route => {
      const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
      void route.fetch({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: subjectId } }) }).catch(() => undefined);
      await lost;
      await answer(route);
    });
    return lose;
  }

  for (const { name, answer } of [
    { name: 'a connection that drops', answer: (route: Route) => route.abort('connectionreset') },
    { name: 'a proxy that gives up waiting', answer: (route: Route) => route.fulfill({ status: 524, contentType: 'text/html', body: '<h1>A timeout occurred</h1>' }) },
  ]) {
    test(`${name} takes a twin's answer, and the page goes on with the run to its result`, async ({ page }) => {
      const lose = await loseAnswer(page, TWIN_ENGINE_SLOW, answer);
      await startRun(page);
      await expect(turnBlock(page, 1)).toContainText('Turn 1: HbA1c is falling.');
      lose();
      await twinAnswerHandled(page);
      // The run's stream brings the result, and the server saves the run as any finished twin's.
      await expectWholeRun(page);
      await expect(page.getByText('Digital twin failed')).toHaveCount(0);
      await savedTwinId(page);
    });
  }

  test('a twin that failed while its answer was lost says why', async ({ page }) => {
    const lose = await loseAnswer(page, TWIN_ENGINE_FAILS, route => route.abort('connectionreset'));
    await startRun(page);
    await expect(page.getByText('Week 4 labs').first()).toBeVisible();
    lose();
    await expect(failure(page)).toContainText(`The run stopped at turn 1: ${TWIN_ENGINE_ERROR}.`);
    await expect(running(page)).toHaveCount(0);
  });

  test('a run in the page\'s scenario that takes the feed leaves the twin\'s run and its result as they were', async ({ page }) => {
    // The answer and the stream come from here, as in the reconnect tests
    // below, so another visitor's run can arrive during this page's twin.
    const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    let body = sse('connected', {}) + sse('replay_done', {});
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    let release = () => {};
    const released = new Promise<void>(resolve => { release = resolve; });
    await page.route(TWIN_ROUTE, async route => {
      const request = route.request().postDataJSON() as { subject: unknown; intervention: unknown; runKey?: string };
      body = [
        sse('connected', {}),
        sse('active_scenario', { id: 't2d-glp1-protocol', name: 't2d-glp1-protocol', runKey: request.runKey, forkedFrom: null }),
        sse('status', { phase: 'parallel', maxTurns: 2, actors: [{ name: LEADER, archetype: 'The Methodical Evaluator' }] }),
        ...twinEvents(LEADER).map(event => sse('sim', event)),
        sse('replay_done', {}),
      ].join('');
      await released;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ artifact: twinArtifact(request.subject, request.intervention), durationMs: 1 }) });
    });

    await startRun(page);
    await expectProgressOfWholeRun(page);

    // Another visitor's run in this page's scenario takes the server's buffer.
    const otherLeader = 'Another Visitor';
    body = [
      sse('connected', {}),
      sse('active_scenario', { id: 'mars-genesis', name: 'mars-genesis', runKey: 'another-visitors-run', forkedFrom: null }),
      sse('status', { phase: 'parallel', maxTurns: 1, actors: [{ name: otherLeader, archetype: 'The Visitor' }] }),
      ...twinEvents(otherLeader, 1).map(event => sse('sim', event)),
      sse('complete', {}),
      sse('replay_done', {}),
    ].join('');
    const seen = served;
    await expect.poll(() => served).toBeGreaterThan(seen + 2);
    await expectProgressOfWholeRun(page);

    release();
    await expectWholeRun(page);

    // Clearing the result hands the page to the run its feed holds.
    await dismiss(page).click();
    await expect(result(page)).toHaveCount(0);
    await expect(finishedRun(page)).toBeVisible();
    await expect(page.getByText('Week 8 labs')).toHaveCount(0);
  });

  for (const scenarioId of ['t2d-glp1-protocol', 'mars-genesis']) {
    test(`a page that reconnects during its run in ${scenarioId} counts each event once`, async ({ page }) => {
      // The stream ends after its replay, so the page reconnects about every
      // half second and is handed the whole run each time, as a dropped
      // connection is. The answer comes from here, so no run starts.
      const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      let body = sse('connected', {}) + sse('replay_done', {});
      let served = 0;
      await page.route('**/events', route => {
        served += 1;
        return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
      });
      let release = () => {};
      const released = new Promise<void>(resolve => { release = resolve; });
      await page.route(TWIN_ROUTE, async route => {
        const request = route.request().postDataJSON() as { subject: unknown; intervention: unknown; runKey?: string };
        body = [
          sse('connected', {}),
          sse('active_scenario', { id: scenarioId, name: scenarioId, runKey: request.runKey, forkedFrom: null }),
          sse('status', { phase: 'parallel', maxTurns: 2, actors: [{ name: LEADER, archetype: 'The Methodical Evaluator' }] }),
          ...twinEvents(LEADER).map(event => sse('sim', event)),
          sse('complete', {}),
          sse('replay_done', {}),
        ].join('');
        await released;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ artifact: twinArtifact(request.subject, request.intervention), durationMs: 1 }) });
      });

      await startRun(page);
      await expectProgressOfWholeRun(page);
      const seen = served;
      await expect.poll(() => served).toBeGreaterThan(seen + 2);
      await expectProgressOfWholeRun(page);

      release();
      await expectWholeRun(page);

      // After the result is cleared the run goes from the page, in the page's
      // own scenario as in another one, however often the feed replays it.
      await dismiss(page).click();
      await expect(result(page)).toHaveCount(0);
      const cleared = served;
      await expect.poll(() => served).toBeGreaterThan(cleared + 1);
      await expect(finishedRun(page)).toHaveCount(0);
      await openTab(page, 'sim');
      await expect(noRunOnPage(page)).toBeVisible();
      await expect(page.getByText('Week 8 labs')).toHaveCount(0);
    });
  }

  test('a twin in the page\'s own scenario that the feed brings back opens in the twin\'s own view, and Clear takes it off the page', async ({ page }) => {
    // The page that ran it is gone (another tab, or a reload before the save
    // landed): the feed's run says it is a twin's, and holds its result.
    const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    const artifact = twinArtifact(
      { id: 'patient-maria-2026', name: SUBJECT },
      { id: 'glp1-12wk-protocol', name: CHANGE, description: 'A 12-week protocol.' },
    );
    let body = [
      sse('connected', {}),
      sse('active_scenario', { id: 'mars-genesis', name: 'mars-genesis', runKey: 'a-finished-twins-run', kind: 'intervention', forkedFrom: null }),
      sse('status', { phase: 'parallel', maxTurns: 2, actors: [{ name: LEADER, archetype: 'The Methodical Evaluator' }] }),
      ...twinEvents(LEADER).map(event => sse('sim', event)),
      sse('result', { leader: LEADER, summary: {}, fingerprint: null, artifact }),
      sse('complete', {}),
      sse('replay_done', {}),
    ].join('');
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    await page.goto('/sim?tab=sim');
    await expectWholeRun(page);

    // Clear returns to the twin's card. The feed goes on replaying the run, and the page stays without it.
    await dismiss(page).click();
    await expect(page).toHaveURL(/[?&]make=twin(&|$)/);
    const cleared = served;
    await expect.poll(() => served).toBeGreaterThan(cleared + 1);
    await openTab(page, 'sim');
    await expect(noRunOnPage(page)).toBeVisible();
    await expect(result(page)).toHaveCount(0);
    // A reload of the tab replays the run once more, and the page stays without it.
    await page.reload();
    await expect(noRunOnPage(page)).toBeVisible();
    await expect(result(page)).toHaveCount(0);

    // Start empties the page for the run it asks for. The feed is on the cleared twin until another run opens, and
    // the frames it sends of that one before then are none of the new run's.
    await refuseRuns(page);
    body = [sse('connected', {}), ...twinEvents(LEADER).map(event => sse('sim', event)), sse('replay_done', {})].join('');
    await pressStart(page);
    await expect(page.getByTestId('start-failure')).toHaveText(RUN_DID_NOT_START);
    const started = served;
    await expect.poll(() => served).toBeGreaterThan(started + 1);
    await openTab(page, 'sim');
    await expect(noRunOnPage(page)).toBeVisible();
    await expect(page.getByText('Week 8 labs')).toHaveCount(0);
  });

  test('the run actions menu on a kept twin copies its link to Watch and saves its own file', async ({ page, context, baseURL }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseURL });
    await startRun(page);
    await expect(result(page)).toBeVisible();
    const id = await savedTwinId(page);
    await page.goto(`/sim?replay=${id}&tab=sim`);
    await expect(result(page)).toBeVisible();

    // The link opens the twin where its result is: on Watch, never on Visualization.
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    await expect(page.getByRole('menuitem', { name: /Share viz link/ })).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Copy link', exact: true }).click();
    await expect(page.getByRole('status', { name: 'Share link' }).getByRole('textbox', { name: 'Link to this run' }))
      .toHaveValue(new RegExp(`/sim\\?replay=${id}&tab=sim$`));

    // Save writes the file Download the record writes: a twin's, in the twin's own scenario, on a page whose scenario is another.
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    const [saved] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Save', exact: true }).click()]);
    expect(saved.suggestedFilename()).toMatch(/^digital-twin-maria-chen-\d+events\.json$/);
    const file = JSON.parse(readFileSync(await saved.path(), 'utf8')) as { kind?: string; scenario?: { id?: string } };
    expect(file.kind).toBe('digital-twin');
    expect(file.scenario?.id).toBe('t2d-glp1-protocol');
  });

  test('Delete on a kept twin takes the copy this browser keeps of its run as well', async ({ page }) => {
    await startRun(page);
    await expect(result(page)).toBeVisible();
    const id = await savedTwinId(page);
    const { sessions } = await (await page.request.get('/sessions')).json() as { sessions: Array<{ id: string; launchKey?: string }> };
    const launchKey = sessions.find(session => session.id === id)?.launchKey;
    expect(launchKey, 'the list names the key of the twin\'s run').toBeTruthy();
    // The copy a page keeps of a twin run in its own scenario: under the run's key, with no replay of its own.
    const artifact = twinArtifact(
      { id: 'patient-maria-2026', name: SUBJECT },
      { id: 'glp1-12wk-protocol', name: CHANGE, description: 'A 12-week protocol.' },
    );
    await page.evaluate(({ key, copy }) => window.localStorage.setItem(key, JSON.stringify([copy])), {
      key: HISTORY_KEY,
      copy: {
        id: 1_800_000_000_000, createdAt: new Date().toISOString(), scenarioShortName: 'Mars Genesis', runKey: launchKey, verdict: null,
        events: twinEvents(LEADER), results: [{ leader: LEADER, summary: {}, fingerprint: null, artifact }],
        summary: { actorNames: [LEADER], turnCount: 2, eventCount: twinEvents(LEADER).length },
      },
    });
    await page.goto('/sim?tab=library');
    const row = libraryRow(page, id);
    await expect(row).toBeVisible();
    // One run is one row: the server's, with the browser's copy behind it.
    await expect(page.locator('#tabpanel-library [data-run-key^="browser:"]')).toHaveCount(0);
    await row.click();
    await libraryPanel(page).getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Delete this run?' }).getByRole('button', { name: 'Delete this run' }).click();
    await expect(row).toHaveCount(0);
    await expect.poll(() => page.evaluate(key => (JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown[]).length, HISTORY_KEY)).toBe(0);
    await page.reload();
    await expect(page.locator('#tabpanel-library')).toBeVisible();
    await expect(page.locator('#tabpanel-library [data-run-key^="browser:"]')).toHaveCount(0);
    await expect(libraryRow(page, id)).toHaveCount(0);
  });

  test('a twin\'s file that holds no result, or one that cannot be read, is refused by its name', async ({ page }) => {
    await page.goto('/sim?tab=studio');
    const choose = async (name: string, value: unknown) => {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: /^Choose (a|another) file$/ }).click();
      await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
    };
    const file = { kind: 'digital-twin', schemaVersion: 3, events: twinEvents(LEADER) };
    await choose('emptied.json', { ...file, results: [] });
    await expect(page.getByText('emptied.json is marked as a digital twin’s saved run, and it holds no twin’s result to open.')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Load simulation' })).toHaveCount(0);
    const broken = { ...twinArtifact({ id: 's', name: SUBJECT }, { id: 'i', name: CHANGE }), trajectory: { timepoints: { 0: {} } } };
    await choose('broken.json', { ...file, results: [{ leader: LEADER, artifact: broken }] });
    await expect(page.getByText('broken.json holds a digital twin’s result that cannot be read.')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Load simulation' })).toHaveCount(0);
    await expect(page.getByTestId('kind-line')).toHaveCount(0);
  });

  test('a twin\'s file that says nothing of its run opens with what it holds', async ({ page }) => {
    await page.goto('/sim?tab=studio');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose a file', exact: true }).click();
    const file = {
      kind: 'digital-twin', schemaVersion: 3, events: twinEvents(LEADER),
      results: [{ leader: LEADER, artifact: { subject: { name: SUBJECT }, intervention: { name: CHANGE } } }],
    };
    await (await chooser).setFiles({ name: 'bare.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await page.getByRole('dialog', { name: 'Load simulation' }).getByRole('button', { name: /^(Load|Replace current simulation)$/ }).click();
    await expect(result(page)).toBeVisible();
    await expect(runHead(page).getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true })).toBeVisible();
    await expect(page.getByTestId('twin-figures').getByRole('img', { name: /^HbA1c: / })).toBeVisible();
  });
});

const atlasArtifact = JSON.parse(readFileSync(
  new URL('../../output/cookbook/06-output-digital-twin-artifact.json', import.meta.url), 'utf8',
));
const colonyMetrics = [
  'powerKw', 'foodMonthsReserve', 'waterLitersPerDay', 'pressurizedVolumeM3',
  'lifeSupportCapacity', 'infrastructureModules', 'scienceOutput',
];
const offlineMessage = 'Could not reach the server. Check your connection and press Start again.';
const runTab = (page: Page) => page.getByRole('link', { name: 'Run', exact: true });
const twinCard = (page: Page) => page.getByRole('heading', { name: 'Run a digital twin' }).locator('xpath=../..');
/** Start, in the band under the card. */
const twinButton = twinStartKey;
/** The card's last line: what the run uses beside its world and its decider. */
const twinSettings = (page: Page) => twinCard(page).getByTestId('twin-settings-line');
/** The sentence above Start that says why the last press brought no run. */
const twinFailure = (page: Page) => twinStartBand(page).getByRole('alert');
/** The card's field that names the change. */
const changeName = (page: Page) => twinCard(page).getByRole('group', { name: 'Intervention', exact: true }).getByLabel('Name', { exact: true });
/** The figures' lines, each an image named by its values. */
const figureLines = (page: Page) => page.getByTestId('twin-figures');
/** What the run was given, opened. */
async function given(page: Page): Promise<Locator> {
  await openFold(twinView(page), 'What this run was given');
  return twinView(page);
}
/** The card's Run group: the world the twin runs in, who decides in it and how many turns it takes. */
const runGroup = (page: Page) => twinCard(page).getByRole('group', { name: 'Run', exact: true });
const runWorld = (page: Page) => runGroup(page).getByRole('combobox', { name: 'World', exact: true });
const runDecider = (page: Page) => runGroup(page).getByRole('combobox', { name: 'Decider', exact: true });
const runTurns = (page: Page) => runGroup(page).getByRole('spinbutton', { name: 'Turns', exact: true });
/** First Week With a Tool as its file writes it: a world of days, two days a turn from day 1, with leaders of its own. */
const firstWeek = JSON.parse(readFileSync(new URL('../../scenarios/product-first-week.json', import.meta.url), 'utf8')) as {
  id: string;
  labels: { name: string };
  presets: Array<{ leaders: Array<{ name: string; archetype: string; hexaco: Record<string, number> }> }>;
};

async function showAtlasResult(page: Page, artifact = atlasArtifact): Promise<void> {
  await page.route(TWIN_ROUTE, route => route.fulfill({ json: { artifact, durationMs: 1 } }));
  await page.goto(TWIN_TAB);
  await page.getByRole('button', { name: 'Market · launch' }).click();
  await pressTwinStart(page);
  await expect(result(page)).toBeVisible();
}

test('a twin result that came by its answer alone opens its own scenario from the run menu', async ({ page }) => {
  await showAtlasResult(page);
  await page.getByRole('button', { name: 'Open run actions menu' }).click();
  await page.getByRole('menuitem', { name: 'Edit this scenario', exact: true }).click();
  // The result's file names its scenario, and no version of it.
  await expect(page.getByTestId('kind-line')).toContainText("under the id corporate-quarterly-copy. This run's file does not say which version of");
});

test('the Atlas Lab twin prints its founding year as written, under its field in words', async ({ page }) => {
  await showAtlasResult(page);
  const view = await given(page);
  await expect(view.getByText('Founded year', { exact: true }).locator('..')).toContainText('2018');
  await expect(view.getByText('foundedYear')).toHaveCount(0);
});

test('the Atlas Lab twin draws its own world\'s measures in their units, and no colony default', async ({ page }) => {
  await showAtlasResult(page);
  const lines = figureLines(page);
  // Its record names its first turn and the values it ended on. The names and the units are the world's own.
  await expect(lines.getByRole('img', { name: /^ARR: [\d.]+M\sUSD at turn 1, 6M\sUSD at turn 2$/ })).toBeVisible();
  await expect(lines.getByRole('img', { name: /^Engagement: [\d.]+% at turn 1, 85\.4% at turn 2$/ })).toBeVisible();
  await openFold(lines, /^Show all \d+ figures$/);
  await expect(lines.getByRole('img', { name: /^Hiring Capacity: / })).toBeVisible();
  for (const key of colonyMetrics) await expect(lines.locator(`[data-twin-figure="${key}"]`)).toHaveCount(0);
});

test('the twin keeps a colony metric declared by its own scenario', async ({ page }) => {
  const scenario = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));
  const artifact = {
    ...atlasArtifact,
    metadata: { ...atlasArtifact.metadata, scenario: { id: scenario.id, name: scenario.labels.name } },
    scenarioExtensions: { declaredMetricKeys: Object.keys({ ...scenario.world.metrics, ...scenario.world.capacities }) },
  };
  await showAtlasResult(page, artifact);
  const lines = figureLines(page);
  await openFold(lines, /^Show all \d+ figures$/);
  await expect(lines.locator('[data-twin-figure="powerKw"]')).toBeVisible();
  await expect(lines.locator('[data-twin-figure="lifeSupportCapacity"]')).toBeVisible();
});

for (const refused of [
  { name: 'an offline POST', respond: (route: Route) => route.abort('internetdisconnected'), message: offlineMessage, line: 'The run did not start: Could not reach the server.' },
  { name: 'a POST with a server error', respond: (route: Route) => route.fulfill({
    status: 500, json: { error: 'Intervention run failed: the analysis did not complete.' },
  }), message: 'Intervention run failed: the analysis did not complete.', line: 'The run stopped before the first turn: the analysis did not complete.' },
]) {
  test(`${refused.name} is written on Watch, and leads back to the twin card with its inputs ready to retry`, async ({ page }) => {
    await page.route(TWIN_ROUTE, refused.respond);
    await page.goto(TWIN_TAB);
    const card = twinCard(page);
    await card.getByRole('button', { name: 'Market · launch' }).click();
    const subjectName = card.getByRole('group', { name: 'Subject' }).getByLabel('Name', { exact: true });
    await subjectName.fill(atlasArtifact.subject.name);
    // This example names no scenario: World settles on the one loaded on Run before the fields are read.
    await expect(runWorld(page)).toHaveValue('mars-genesis');
    const fields = card.locator('input, textarea, select');
    const before = await fields.evaluateAll(nodes => nodes.map(node =>
      (node as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value,
    ));
    expect(before.length).toBeGreaterThan(0);

    await pressTwinStart(page);

    // The failure stands where the run was, with what the run was given: no notice alone, no empty Watch.
    await expect(failure(page)).toContainText(refused.line);
    await expect(failureKeys(page)).toHaveText(['Back to the Digital twin', 'Try again']);
    await expect(runHead(page).getByRole('heading', { name: /^Atlas Lab under / })).toBeVisible();
    await expect(twinView(page).getByTestId('twin-lasts-line')).toBeVisible();
    await expect(page.getByText('Digital twin failed', { exact: true })).toHaveCount(0);
    await expect(noRunOnPage(page)).toHaveCount(0);
    await failureKeys(page).first().click();

    await expect(runTab(page)).toHaveAttribute('aria-current', 'page');
    await expect(changeName(page)).toBeFocused();
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
    await expect(twinFailure(page)).toHaveText(refused.message);
    await expect(page.getByText('Failed to fetch')).toHaveCount(0);
    expect(await fields.evaluateAll(nodes => nodes.map(node =>
      (node as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value,
    ))).toEqual(before);
  });
}

for (const refused of [
  { name: 'a POST with no server message', respond: (route: Route) => route.fulfill({
    status: 500, contentType: 'text/plain', body: 'Server error',
  }), message: RUN_DID_NOT_START },
  { name: 'a server with every run slot in use', respond: (route: Route) => route.fulfill({
    status: 503, json: { error: 'The server is running 3 runs, its most.', runsInFlight: 3, maxRuns: 3 },
  }), message: 'Every run slot on the server is in use. Press Start again in a minute.' },
]) {
  test(`${refused.name} brings the visitor back to the twin's Start, with the reason above it and the inputs as they were`, async ({ page }) => {
    await page.route(TWIN_ROUTE, refused.respond);
    await page.goto(TWIN_TAB);
    await twinCard(page).getByRole('button', { name: 'Market · launch' }).click();
    const subjectName = twinCard(page).getByRole('group', { name: 'Subject' }).getByLabel('Name', { exact: true });
    await subjectName.fill(atlasArtifact.subject.name);
    await pressTwinStart(page);

    await expect(twinFailure(page)).toHaveText(refused.message);
    await expect(runTab(page)).toHaveAttribute('aria-current', 'page');
    await expect(twinButton(page)).toBeFocused();
    await expect(subjectName).toHaveValue(atlasArtifact.subject.name);
    await expect(page.getByText(/^Digital twin (failed|did not start)$/)).toHaveCount(0);
    // No run opened, so nothing of one stands on Watch.
    await openTab(page, 'sim');
    await expect(noRunOnPage(page)).toBeVisible();
  });
}

test('a key the page may not send, there once the run before is let go, keeps the twin from starting', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'isSecureContext', { value: false }));
  let posted = false;
  await page.route(TWIN_ROUTE, route => {
    posted = true;
    return route.abort();
  });
  await page.goto(TWIN_TAB);
  await page.getByRole('button', { name: 'Market · launch' }).click();

  let releaseClear = () => {};
  const clearHeld = new Promise<void>(resolve => { releaseClear = resolve; });
  await page.route('**/clear', async route => {
    await clearHeld;
    await route.continue();
  });
  const clearArrived = page.waitForRequest(request => new URL(request.url()).pathname === '/clear');
  await pressTwinStart(page);
  await clearArrived;
  try {
    await openTab(page, 'settings');
    // A page that may not send a key takes none in its field: the tab holds one from a release that did.
    await expect(page.locator('#key-openai')).toHaveAttribute('aria-disabled', 'true');
    await page.evaluate(() => {
      sessionStorage.setItem('paracosm:keyOverrides', JSON.stringify({ openai: 'test-provider-credential' }));
      window.dispatchEvent(new Event('paracosm:key-overrides-changed'));
    });
  } finally {
    releaseClear();
  }

  // The visitor is on Settings: a notice says it there, and the Digital twin tab says why above Start.
  await expect(page.getByText('Digital twin did not start', { exact: true })).toBeVisible();
  await openTab(page, 'quickstart');
  await expect(twinFailure(page)).toHaveText('Send API keys over HTTPS, or use a dashboard on this computer.');
  await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
  // Nothing was sent, so nothing of a run stands on Watch.
  await openTab(page, 'sim');
  await expect(noRunOnPage(page)).toBeVisible();
  expect(posted).toBe(false);
});

test('all twin card text is at least 15 px on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(TWIN_TAB);
  const card = twinCard(page);
  await card.getByRole('button', { name: 'Market · launch' }).click();
  const undersized = await card.locator('*').evaluateAll(nodes => nodes.flatMap(node => {
    const ownsText = Array.from(node.childNodes).some(child =>
      child.nodeType === Node.TEXT_NODE && child.textContent?.trim(),
    );
    const isField = node.matches('input, textarea, select');
    const size = getComputedStyle(node).fontSize;
    return (ownsText || isField) && parseFloat(size) < 15
      ? [{ text: node.textContent?.trim() || node.getAttribute('placeholder') || node.tagName, size }]
      : [];
  }));
  expect(undersized).toEqual([]);
});

test('a twin runs in the world, under the decider and for the turns its card is set to, and the card, Watch and the result say them', async ({ page }) => {
  const leader = firstWeek.presets[0].leaders[0];
  // The answer is held, so Watch shows the run; it never reaches the server, whose engine stub plays its own twin world only.
  let posted: { scenarioId?: string; leader?: unknown; options?: unknown; subject?: unknown; intervention?: { duration?: unknown } } | undefined;
  let release = () => {};
  const released = new Promise<void>(resolve => { release = resolve; });
  await page.route(TWIN_ROUTE, async route => {
    posted = route.request().postDataJSON() as NonNullable<typeof posted>;
    await released;
    // The run's file as the engine writes it for three turns of this world: its turns' times, its unit and its leader.
    const artifact = {
      ...twinArtifact(posted.subject, posted.intervention),
      metadata: { runId: 'twin-first-week', scenario: { id: firstWeek.id, name: firstWeek.labels.name }, mode: 'turn-loop', startedAt: '2026-11-02T00:00:00.000Z', seed: 11 },
      finalState: { metrics: { setupDone: 0.4, confidence: 0.5 } },
      trajectory: {
        timeUnit: { singular: 'day', plural: 'days' },
        timepoints: [1, 3, 5].map(time => ({ time, label: `Day ${time}`, worldSnapshot: { metrics: { setupDone: time / 20, confidence: 0.3 + time / 25 } } })),
      },
      scenarioExtensions: { paracosmInternal: { leader: { name: leader.name, archetype: leader.archetype } } },
    };
    await route.fulfill({ json: { artifact, durationMs: 1 } });
  });
  // A world chosen for a twin stays on the card: Run keeps the scenario it has loaded.
  let switched = false;
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/scenario/switch') switched = true;
  });
  await page.goto(TWIN_TAB);
  const card = twinCard(page);
  const runLine = card.getByTestId('twin-run-line');
  const lastsLine = card.getByTestId('twin-lasts');

  // An example that names no scenario: the world opens on the one loaded on Run, under the default decider, for 2 turns.
  await card.getByRole('button', { name: 'Market · launch' }).click();
  await expect(runWorld(page)).toHaveValue('mars-genesis');
  await expect(runDecider(page)).toHaveValue('');
  await expect(runTurns(page)).toHaveValue('2');
  await expect(runLine).toHaveText('This twin runs in Mars Genesis, decided by Cautious Methodical Evaluator, for 2 turns.');
  // Mars Genesis steps 8 years a turn from 2035: a change of 6 months ends inside the first step.
  await expect(lastsLine).toHaveText('2 turns cover 8 years, Year 2035 to Year 2043. The change lasts 6 months (0.5 years) and ends between turns 1 and 2.');
  await expect(twinSettings(page)).toHaveText('2 turns · seed 11 · economy preset');

  // Another world, one of its own leaders and 3 turns: each line follows.
  await runWorld(page).selectOption({ label: firstWeek.labels.name });
  await expect(runWorld(page)).toHaveValue(firstWeek.id);
  await runDecider(page).selectOption({ label: leader.name });
  await runTurns(page).fill('3');
  await expect(runLine).toHaveText(`This twin runs in ${firstWeek.labels.name}, decided by ${leader.name}, for 3 turns.`);
  await expect(lastsLine).toHaveText('3 turns cover 4 days, Day 1 to Day 5. The change lasts 6 months (about 183 days), past the last turn.');
  await expect(twinSettings(page)).toHaveText('3 turns · seed 11 · economy preset');
  // A shorter change ends between two of the run's turns, and the line says which.
  const change = card.getByRole('group', { name: 'Intervention', exact: true });
  await change.getByRole('spinbutton', { name: 'Duration', exact: true }).fill('3');
  await change.getByRole('combobox', { name: 'Unit', exact: true }).selectOption('days');
  const lasts = '3 turns cover 4 days, Day 1 to Day 5. The change lasts 3 days and ends between turns 2 and 3.';
  await expect(lastsLine).toHaveText(lasts);

  // A number the route does not take holds the run, and the line above the key says the range.
  await runTurns(page).fill('7');
  await expect(twinButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(twinStartBand(page).getByTestId('twin-waits-for')).toHaveText('Turns: choose 1 to 6.');
  await expect(twinButton(page)).toHaveAccessibleDescription('Turns: choose 1 to 6.');
  await expect(runTurns(page)).toHaveAttribute('aria-invalid', 'true');
  await runTurns(page).fill('3');
  await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');

  // The fields are kept for a reload, the world, the decider and the turns among them.
  await page.reload();
  await expect(runWorld(page)).toHaveValue(firstWeek.id);
  await expect(runDecider(page)).toHaveValue(leader.name);
  await expect(runTurns(page)).toHaveValue('3');
  await expect(lastsLine).toHaveText(lasts);

  await pressTwinStart(page);
  await expect.poll(() => posted?.scenarioId, { message: 'the request names the chosen world' }).toBe(firstWeek.id);
  expect(posted?.options).toEqual({ maxTurns: 3, seed: 11, costPreset: 'economy' });
  expect(posted?.leader).toMatchObject({ name: leader.name, archetype: leader.archetype, hexaco: leader.hexaco });
  expect(posted?.intervention?.duration).toEqual({ value: 3, unit: 'days' });
  expect(switched, 'no /scenario/switch is posted').toBe(false);

  // Watch names the world and the decider in the run's head, and what the run was given repeats the card's line.
  await expect(running(page)).toBeVisible();
  await expect(runHead(page)).toContainText(`World: ${firstWeek.labels.name} · Decider: ${leader.name} · 3 turns`);
  await expect(page.getByTestId('twin-waiting')).toContainText('Waiting for the first turn…');
  await expect(running(page).getByTestId('twin-lasts-line')).toHaveText(lasts);

  // The result reads the same line and the decider from the run's file, and its figures in this world's names and units.
  release();
  await expect(result(page)).toBeVisible();
  await expect(twinView(page).getByText('From turn 1 to turn 3', { exact: true })).toBeVisible();
  await expect(figureLines(page).getByRole('img', { name: 'Setup Done: 5% at turn 1, 15% at turn 2, 25% at turn 3', exact: true })).toBeVisible();
  await expect(runHead(page)).toContainText(`Decider: ${leader.name}`);
  const view = await given(page);
  await expect(view.getByTestId('twin-lasts-line')).toHaveText(lasts);
  // A turn is named by the time it stands at in this world.
  await mark(page, 2).click();
  await expect(turnBlock(page, 2).getByRole('heading', { name: 'Turn 2, Day 3', exact: true })).toBeVisible();
});

test('an example drawn from a scenario opens on that world, and its line follows the turns', async ({ page }) => {
  await page.goto(TWIN_TAB);
  const card = twinCard(page);
  // The patient's world is the server's own twin world: its request names no scenario, as before.
  await card.getByRole('button', { name: 'Patient · treatment' }).click();
  await expect(runWorld(page)).toHaveValue('t2d-glp1-protocol');
  await expect(card.getByTestId('twin-run-line')).toHaveText('This twin runs in T2D + GLP-1 Care, decided by Cautious Methodical Evaluator, for 2 turns.');
  await expect(card.getByTestId('twin-example-cap')).toHaveText('The demo runs 1 patient for 2 of 6 turns.');
  await expect(card.getByTestId('twin-lasts')).toHaveText('2 turns cover 2 weeks, Week 1 to Week 3. The change lasts 84 days (12 weeks), past the last turn.');
  await runTurns(page).fill('6');
  await expect(card.getByTestId('twin-example-cap')).toHaveCount(0);
  await expect(card.getByTestId('twin-lasts')).toHaveText('6 turns cover 10 weeks, Week 1 to Week 11. The change lasts 84 days (12 weeks), past the last turn.');
  await expect(twinSettings(page)).toHaveText('6 turns · seed 11 · economy preset');

  // Another example with a scenario takes the world to its own, under the default decider; the turns stay as set.
  await runTurns(page).fill('3');
  await card.getByRole('button', { name: 'Person · product change' }).click();
  await expect(runWorld(page)).toHaveValue(firstWeek.id);
  await expect(runDecider(page)).toHaveValue('');
  await expect(card.getByTestId('twin-example-cap')).toHaveText('The demo runs 1 person for 3 of 4 turns.');
  await expect(card.getByTestId('twin-lasts')).toHaveText('3 turns cover 4 days, Day 1 to Day 5. The change lasts 7 days, past the last turn.');

  // Clear puts the run back as the card opens: the scenario loaded on Run, the default decider, 2 turns.
  await card.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(runWorld(page)).toHaveValue('mars-genesis');
  await expect(runTurns(page)).toHaveValue('2');
});

test('a list of worlds that did not load says so, and the twin runs in the world the card names', async ({ page }) => {
  await page.route('**/scenarios', route => route.abort('failed'));
  await page.goto(TWIN_TAB);
  const card = twinCard(page);
  await card.getByRole('button', { name: 'Market · launch' }).click();
  const notice = card.getByTestId('twin-world-notice');
  await expect(notice).toHaveText('The list of worlds did not load. This twin runs in Mars Genesis.');
  await expect(runWorld(page)).toHaveValue('mars-genesis');
  await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
  // The list is asked for again, and the line leaves once it answers.
  await page.unroute('**/scenarios');
  await expect(notice).toHaveCount(0, { timeout: 30_000 });
  await expect(runWorld(page).locator(`option[value="${firstWeek.id}"]`)).toHaveCount(1);
});

test('a world of the visitor\'s own that the server has let go says so, and the twin runs in the world the card opens on', async ({ page }) => {
  // The server's list with one more scenario of this visitor's, until the server lets it go.
  let held = true;
  let name = 'My Clinic';
  await page.route('**/scenarios', async route => {
    const response = await route.fetch();
    const body = await response.json() as { scenarios: Array<Record<string, unknown>> };
    if (held) body.scenarios.push({ id: 'my-clinic', name, description: 'Stored in memory', departments: 3, source: 'memory' });
    await route.fulfill({ response, json: body });
  });
  await page.goto(TWIN_TAB);
  const card = twinCard(page);
  await card.getByRole('button', { name: 'Market · launch' }).click();
  // The visitor's own stand in a group of their own, after the built-ins.
  await expect(runWorld(page).locator('optgroup[label="Yours"] option')).toHaveText(['My Clinic']);
  await runWorld(page).selectOption('my-clinic');
  await expect(card.getByTestId('twin-run-line')).toContainText('This twin runs in My Clinic,');

  // Renamed since: the list is read again when the control takes focus, and the line calls the world by its new name.
  await runTurns(page).focus();
  name = 'My Clinic, March';
  await runWorld(page).focus();
  await expect(card.getByTestId('twin-run-line')).toContainText('This twin runs in My Clinic, March,');

  // The server holds it no more.
  await runTurns(page).focus();
  held = false;
  await runWorld(page).focus();
  await expect(card.getByTestId('twin-world-notice')).toHaveText('The server does not hold My Clinic, the world this twin was set to. It runs in Mars Genesis.');
  await expect(runWorld(page)).toHaveValue('mars-genesis');
  await expect(runWorld(page).locator('option[value="my-clinic"]')).toHaveCount(0);
  await expect(card.getByTestId('twin-run-line')).toHaveText('This twin runs in Mars Genesis, decided by Cautious Methodical Evaluator, for 2 turns.');
});

test('a world the visitor picks stays when Run loads another scenario, the one the card opened on included', async ({ page }) => {
  await page.goto(TWIN_TAB);
  await twinCard(page).getByRole('button', { name: 'Market · launch' }).click();
  await expect(runWorld(page)).toHaveValue('mars-genesis');
  await expect(runWorld(page).locator(`option[value="${firstWeek.id}"]`)).toHaveCount(1);
  await runWorld(page).selectOption(firstWeek.id);
  await runWorld(page).selectOption('mars-genesis');
  // The page opens again with another scenario on Run.
  await page.route(url => url.pathname === '/scenario' && url.search === '', async route => {
    const url = new URL(route.request().url());
    url.search = '?id=lunar-outpost';
    await route.fulfill({ response: await route.fetch({ url: url.toString() }) });
  });
  const loaded = page.waitForResponse(response => new URL(response.url()).pathname === '/scenario' && response.ok());
  await page.reload();
  await loaded;
  await expect(runWorld(page).locator(`option[value="${firstWeek.id}"]`)).toHaveCount(1);
  await expect(runWorld(page)).toHaveValue('mars-genesis');
  await expect(twinCard(page).getByTestId('twin-run-line')).toContainText('This twin runs in Mars Genesis,');
  // Clear follows Run again.
  await twinCard(page).getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(runWorld(page)).toHaveValue('lunar-outpost');
});

test('the scenario loaded on Run leaves the card once the server holds it no more, and stays while it is only unlisted', async ({ page }) => {
  let gone = false;
  await page.route('**/scenarios', async route => {
    const response = await route.fetch();
    const body = await response.json() as { scenarios: Array<{ id: string }> };
    await route.fulfill({ response, json: { ...body, scenarios: body.scenarios.filter(row => row.id !== 'mars-genesis') } });
  });
  let asked = 0;
  await page.route(url => url.pathname === '/scenario' && url.searchParams.get('id') === 'mars-genesis', async route => {
    asked += 1;
    await (gone ? route.fulfill({ status: 404, json: { error: 'Unknown scenario: mars-genesis' } }) : route.continue());
  });
  await page.goto(TWIN_TAB);
  await twinCard(page).getByRole('button', { name: 'Market · launch' }).click();
  // The list lacks it, the server still opens it by its id.
  await expect.poll(() => asked).toBeGreaterThan(0);
  await expect(runWorld(page).locator(`option[value="${firstWeek.id}"]`)).toHaveCount(1);
  await expect(runWorld(page)).toHaveValue('mars-genesis');
  // The server lets it go: the card stops offering it and runs in the server's own twin world.
  gone = true;
  await runTurns(page).focus();
  await runWorld(page).focus();
  await expect(runWorld(page)).toHaveValue('t2d-glp1-protocol');
  await expect(runWorld(page).locator('option[value="mars-genesis"]')).toHaveCount(0);
  await expect(twinCard(page).getByTestId('twin-run-line')).toContainText('This twin runs in T2D + GLP-1 Care,');
});

test('Watch says a change has no end, and places a run started before its world was read', async ({ page }) => {
  // Neither answer comes until the test gives it: the world's own, and the run's.
  let giveWorld = () => {};
  const worldGiven = new Promise<void>(resolve => { giveWorld = resolve; });
  await page.route(url => url.pathname === '/scenario' && url.searchParams.get('id') === firstWeek.id, async route => {
    await worldGiven;
    await route.continue().catch(() => undefined);
  });
  let release = () => {};
  const released = new Promise<void>(resolve => { release = resolve; });
  await page.route(TWIN_ROUTE, async route => {
    const posted = route.request().postDataJSON() as { subject?: unknown; intervention?: { duration?: unknown } };
    expect(posted.intervention?.duration).toBeUndefined();
    await released;
    const artifact = {
      ...twinArtifact(posted.subject, posted.intervention),
      finalState: { metrics: { setupDone: 0.4, confidence: 0.5 } },
      trajectory: {
        timeUnit: { singular: 'day', plural: 'days' },
        timepoints: [1, 3].map(time => ({ time, label: `Day ${time}`, worldSnapshot: { metrics: { setupDone: time / 20, confidence: 0.3 } } })),
      },
    };
    await route.fulfill({ json: { artifact, durationMs: 1 } });
  });
  await page.goto(TWIN_TAB);
  const card = twinCard(page);
  await card.getByRole('button', { name: 'Person · product change' }).click();
  await expect(runWorld(page)).toHaveValue(firstWeek.id);
  await card.getByRole('group', { name: 'Intervention', exact: true }).getByRole('spinbutton', { name: 'Duration', exact: true }).fill('');
  await expect(card.getByTestId('twin-lasts')).toHaveCount(0);
  await pressTwinStart(page);
  await expect(running(page)).toBeVisible();
  const watch = running(page);
  await expect(watch.getByText('World', { exact: true }).locator('..')).toContainText(firstWeek.labels.name);
  await expect(watch.getByTestId('twin-lasts-line')).toHaveCount(0);
  giveWorld();
  const lasts = '2 turns cover 2 days, Day 1 to Day 3. No duration is set, so the run is told no end for the change.';
  await expect(watch.getByTestId('twin-lasts-line')).toHaveText(lasts);
  release();
  await expect(result(page)).toBeVisible();
  await expect((await given(page)).getByTestId('twin-lasts-line')).toHaveText(lasts);
});

test('at 390 px the World, Decider and Turns fields share one row, none alone on a row of its own', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(TWIN_TAB);
  await twinCard(page).getByRole('button', { name: 'Person · product change' }).click();
  await expect(runWorld(page)).toHaveValue(firstWeek.id);
  const boxes = await Promise.all([runWorld(page), runDecider(page), runTurns(page)].map(field => field.boundingBox()));
  const tops = boxes.map(box => Math.round(box!.y));
  expect(Math.max(...tops) - Math.min(...tops), `the three fields' tops: ${tops.join(', ')}`).toBeLessThanOrEqual(2);
  // Each field keeps a target of 44 px, and the page does not scroll sideways.
  for (const box of boxes) expect(box!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

/** Starts the first example's twin for `turns` turns; the engine that plays it is the server's stub. */
async function startTurns(page: Page, turns: number): Promise<void> {
  await page.goto(TWIN_TAB);
  await twinCard(page).getByRole('button', { name: 'Patient · treatment' }).click();
  await runTurns(page).fill(String(turns));
  await twinButton(page).click();
}

/**
 * A twin of three turns whose stream and answer come from the test: its turns
 * arrive as the test lets them, and its answer last. The page reconnects about
 * every half second and is handed the run as far as it has come.
 */
async function playTwin(page: Page): Promise<{ arrive: (turn: number) => void; answer: () => void }> {
  const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const events = twinEvents(LEADER, 3);
  let runKey: string | undefined;
  let body = sse('connected', {}) + sse('replay_done', {});
  const frames = (upTo: number, over = false) => [
    sse('connected', {}),
    sse('active_scenario', { id: 't2d-glp1-protocol', name: 't2d-glp1-protocol', runKey, kind: 'intervention', forkedFrom: null }),
    sse('status', { phase: 'parallel', maxTurns: 3, actors: [{ name: LEADER, archetype: 'The Methodical Evaluator' }] }),
    ...events.filter(event => (event.data.turn as number) <= upTo).map(event => sse('sim', event)),
    ...(over ? [sse('complete', {})] : []),
    sse('replay_done', {}),
  ].join('');
  await page.route('**/events', route => route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body }));
  let answer = () => {};
  const answered = new Promise<void>(resolve => { answer = resolve; });
  await page.route(TWIN_ROUTE, async route => {
    const posted = route.request().postDataJSON() as { subject: unknown; intervention: unknown; runKey?: string };
    runKey = posted.runKey;
    body = frames(0);
    await answered;
    await route.fulfill({ json: { artifact: twinArtifact(posted.subject, posted.intervention, 3), durationMs: 1, runKey } }).catch(() => undefined);
  });
  await startTurns(page, 3);
  return {
    arrive: turn => { body = frames(turn); },
    answer: () => {
      body = frames(3, true);
      answer();
    },
  };
}

test('the turns of a twin arrive one at a time, each block with its own turn, and the arrow keys move between them', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const run = await playTwin(page);
  await expect(page.getByTestId('twin-waiting')).toContainText('Waiting for the first turn…');
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Waiting for turn 1');
  // The marks stand at once: three turns, then the Result.
  await expect(page.locator('#tabpanel-sim [data-run-mark]')).toHaveCount(4);

  for (const turn of [1, 2, 3]) {
    run.arrive(turn);
    const block = turnBlock(page, turn);
    await expect(block.getByRole('heading', { name: turn === 1 ? 'Turn 1' : `Turn ${turn}, Week ${2 * turn - 1}`, exact: true })).toBeVisible();
    await expect(page.locator('[data-twin-turn]')).toHaveCount(turn);
    await expect(runLine(page)).toHaveAttribute('aria-valuetext', `Turn ${turn} of 3 on screen`);
    await expect(block).toContainText(`Week ${turn * 4} labs`);
    await expect(turnRead(page, turn), 'the newest turn\'s reads stand open').toBeVisible();
    await expect(turnRead(page, turn)).toContainText(`Turn ${turn}: HbA1c is falling.`);
    await expect(block.getByText(twinDecision(turn).decision, { exact: true })).toBeVisible();
    await expect(block.getByText(twinDecision(turn).rationale, { exact: true })).toBeVisible();
    for (const other of [1, 2, 3].filter(one => one !== turn)) {
      await expect(block, `turn ${turn} holds nothing of turn ${other}`).not.toContainText(twinDecision(other).decision);
      await expect(block).not.toContainText(`Turn ${other}: HbA1c is falling.`);
    }
    // What moved is each figure from its value at the turn before, the first from what the run opened on.
    const moved = block.locator('[data-twin-move="hba1c"]');
    await expect(moved).toHaveAttribute('data-from', `${(7.8 - (turn - 1) / 10).toFixed(1)}%`);
    await expect(moved).toHaveAttribute('data-to', `${(7.8 - turn / 10).toFixed(1)}%`);
    if (turn > 1) await expect(turnRead(page, turn - 1), 'the turn before folds its reads').toBeHidden();
  }

  // The run line's own keys, with focus kept on it.
  await runLine(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 2 of 3 on screen');
  await expect(turnBlock(page, 3)).toHaveCount(0);
  await page.keyboard.press('Home');
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 1 of 3 on screen');
  await page.keyboard.press('ArrowRight');
  await expect(turnBlock(page, 2)).toBeVisible();
  await expect(runLine(page)).toBeFocused();

  // A reader who holds a turn keeps it, on another tab and when the Result comes, and is told of it.
  await openTab(page, 'library');
  await openTab(page, 'sim');
  await expect(runLine(page)).toHaveAttribute('aria-valuetext', 'Turn 2 of 3 on screen');
  run.answer();
  await expect(page.getByText('The result is in. Press Latest to see it, or keep going and it follows turn 3.', { exact: true })).toBeVisible();
  await expect(result(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Latest', exact: true }).click();
  await expect(result(page)).toBeFocused();
  await expect(twinView(page).getByText('From turn 1 to turn 3', { exact: true })).toBeVisible();
  // The decisions in order, each with its reason.
  const decided = page.locator('[data-twin-decision]');
  await expect(decided).toHaveCount(3);
  for (const turn of [1, 2, 3]) {
    await expect(decided.nth(turn - 1)).toContainText(twinDecision(turn).decision);
    await expect(decided.nth(turn - 1)).toContainText(twinDecision(turn).rationale);
  }

  // Change one thing: the card with every field as it was, on the name of the change. The Result stays on Watch.
  await resultKeys(page).getByRole('button', { name: 'Change one thing', exact: true }).click();
  await expect(changeName(page)).toBeFocused();
  await expect(changeName(page)).toHaveValue(CHANGE);
  await expect(runTurns(page)).toHaveValue('3');
  await openTab(page, 'sim');
  await expect(result(page)).toBeVisible();
});

test('a run that ends while its reader follows it takes focus to its Result', async ({ page }) => {
  const run = await playTwin(page);
  run.arrive(3);
  await expect(turnBlock(page, 3)).toBeVisible();
  run.answer();
  await expect(result(page)).toBeFocused();
});

test('a run that ends while its visitor is on another tab opens Watch with focus on its Result', async ({ page }) => {
  const run = await playTwin(page);
  run.arrive(3);
  await expect(turnBlock(page, 3)).toBeVisible();
  await openTab(page, 'library');
  run.answer();
  await expect(result(page)).toBeFocused();
  // Leaving and coming back takes focus from nothing.
  await openTab(page, 'library');
  await openTab(page, 'sim');
  await expect(result(page)).toBeVisible();
  await expect(result(page)).not.toBeFocused();
});

test('a figure\'s line is drawn from the values its name says, in its world\'s units', async ({ page }) => {
  await startTurns(page, 3);
  await expect(result(page)).toBeVisible();
  const figure = (id: string) => figureLines(page).locator(`[data-twin-figure="${id}"]`);
  await expect(figure('hba1c').getByRole('img')).toHaveAccessibleName('HbA1c: 7.7% at turn 1, 7.6% at turn 2, 7.5% at turn 3');
  await expect(figure('exerciseAdherence').getByRole('img')).toHaveAccessibleName('Exercise Adh.: 13% at turn 1, 21% at turn 2, 29% at turn 3');
  await expect(figure('weight').getByRole('img')).toHaveAccessibleName(/^Weight: 175\slb at turn 1, 172\slb at turn 2, 169\slb at turn 3$/);
  // The end of the line says the figure's name and its last value, its start the first.
  await expect(figure('hba1c')).toContainText('HbA1c7.5%');
  await expect(figure('hba1c')).toContainText(/7\.7% at turn 1, down 0\.2\spoints by turn 3/);
  // The points stand where the values do: even steps down for a figure that falls evenly, and up for one that rises.
  const heights = (id: string) => figure(id).locator('polyline').evaluate(line =>
    (line.getAttribute('points') ?? '').split(' ').map(point => Number(point.split(',')[1])));
  const falls = await heights('hba1c');
  expect(falls).toHaveLength(3);
  expect(falls[0]).toBeLessThan(falls[1]);
  expect(falls[2] - falls[1]).toBeCloseTo(falls[1] - falls[0], 0);
  const rises = await heights('exerciseAdherence');
  expect(rises[0]).toBeGreaterThan(rises[1]);
  expect(rises[1]).toBeGreaterThan(rises[2]);
  // A turn picked on the run line draws the lines as far as that turn.
  await page.setViewportSize({ width: 1440, height: 900 });
  await mark(page, 2).click();
  await expect(figure('hba1c').getByRole('img')).toHaveAccessibleName('HbA1c: 7.7% at turn 1, 7.6% at turn 2');
});

test('a phone shows one turn at a time, a tablet two side by side, and a desktop the turns beside the figures', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startTurns(page, 3);
  await expect(result(page)).toBeVisible();
  await mark(page, 3).click();
  const blocks = page.locator('[data-twin-turn]');
  await expect(blocks).toHaveCount(1);
  await expect(turnBlock(page, 3)).toBeVisible();
  await expect(figureLines(page), 'a phone\'s figures wait for the Result').toHaveCount(0);
  await mark(page, 1).click();
  await expect(blocks).toHaveCount(1);
  await expect(turnBlock(page, 1)).toBeVisible();
  for (const position of [1, 2, 3]) expect((await mark(page, position).boundingBox())!.width).toBeGreaterThanOrEqual(44);
  await mark(page, 3).click();

  const box = async (locator: Locator) => (await locator.boundingBox())!;
  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(blocks).toHaveCount(3);
  const [first, second] = [await box(turnBlock(page, 1)), await box(turnBlock(page, 2))];
  expect(Math.abs(first.y - second.y), 'two turns side by side').toBeLessThan(2);
  expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
  expect((await box(figureLines(page))).y, 'the figures stand under the turns').toBeGreaterThan((await box(turnBlock(page, 3))).y);

  for (const width of [1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const [a, b, lines] = [await box(turnBlock(page, 1)), await box(turnBlock(page, 2)), await box(figureLines(page))];
    expect(b.y, `${width} px: the turns stand in a column`).toBeGreaterThanOrEqual(a.y + a.height);
    expect(lines.x, `${width} px: the figures stand beside them`).toBeGreaterThanOrEqual(a.x + a.width);
  }
});

for (const width of [390, 768, 1100, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test(`nothing of a twin's run reads under 15 px or leaves the site's column at ${width} px in ${look}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
      await startTurns(page, 3);
      await expect(result(page)).toBeVisible();
      await expect(page.locator('html')).toHaveCSS('color-scheme', look);
      const gutter = width < 600 ? 16 : 24;
      const inset = Math.max(gutter, (width - 1200) / 2);
      const check = async (state: string) => {
        await settle(twinView(page));
        const small = failures(await measureText(page, twinView(page))).filter(({ text }) => /[\p{L}\p{N}]/u.test(text));
        expect(small.map(({ text, px, ratio }) => `${text}: ${px} px, ${ratio}`), `${state}: words under their floors`).toEqual([]);
        // A row of keys past its room scrolls inside itself; everything else stands between the header row's two edges.
        const past = await page.getByTestId('twin-page').evaluate((view, [left, right]) => Array.from(view.querySelectorAll('*')).flatMap(node => {
          const at = node.getBoundingClientRect();
          if (at.width <= 1 || at.height <= 1 || node.closest('[data-fade-start]')) return [];
          return at.left < left - 1 || at.right > right + 1 ? [`${node.tagName} ${(node.textContent ?? '').slice(0, 40)}: ${at.left} to ${at.right}`] : [];
        }), [inset, width - inset] as const);
        expect(past, `${state}: past the column`).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), `${state}: the page scrolls sideways`).toBe(false);
      };
      await given(page);
      await check('the Result');
      await mark(page, 3).click();
      await expect(turnBlock(page, 3)).toBeVisible();
      await openFold(turnBlock(page, 3), /^Show the log/);
      await check('a turn');
    });
  }
}

test('a world of more than one person shows its people beside the turns, and a patient\'s shows none', async ({ page }) => {
  const release = await holdAnswer(page, TWIN_ENGINE_PEOPLED);
  await startTurns(page, 2);
  await expect(turnBlock(page, 2)).toBeVisible();
  const people = page.getByTestId('twin-people');
  await expect(people.getByText(`${TWIN_PEOPLE} people in 3 departments`, { exact: true })).toBeVisible();
  release();
  await expect(result(page)).toBeVisible();
  await expect(people).toBeVisible();
  // The count of a world of more than one is a figure of it.
  await openFold(figureLines(page), /^Show all \d+ figures$/);
  await expect(figureLines(page).locator('[data-twin-figure="population"]')).toBeVisible();
  // The run is of another scenario than the page's, in a state of its own that Chat does not read: no key to talk with it.
  const talk = page.locator('#tabpanel-sim [data-talk-key]');
  await expect(talk).toHaveCount(0);
  // Opened again from its saved run it is the page's own, and its people are there to talk with beside its Result.
  await page.reload();
  await expect(result(page)).toBeVisible();
  await talk.click();
  const chat = page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
  await expect(chat.getByRole('option')).toHaveCount(TWIN_PEOPLE);
  await expect(result(page)).toBeVisible();
  for (const width of [1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // The twin's page is laid out in the room beside the conversation: nothing of it stands under the panel.
    const room = (await page.locator('#tabpanel-chat').boundingBox())!.x;
    const past = await page.getByTestId('twin-page').evaluate((view, edge) => Array.from(view.querySelectorAll('*'))
      .filter(node => { const at = node.getBoundingClientRect(); return at.width > 1 && at.height > 1 && !node.closest('[data-fade-start]') && at.right > edge; })
      .map(node => `${node.tagName} ${(node.textContent ?? '').slice(0, 40)}`), room);
    expect(past, `${width} px: under the conversation`).toEqual([]);
    await settle(twinView(page));
    await page.screenshot({ path: `test-pictures/chat-beside/twin-people-${width}.png`, animations: 'disabled' });
  }
  await page.keyboard.press('Escape');
  await expect(chat).toBeHidden();
  await expect(talk).toBeFocused();

  await page.unroute(TWIN_ROUTE);
  await startTurns(page, 2);
  await expect(result(page)).toBeVisible();
  await expect(figureLines(page)).toBeVisible();
  await expect(people).toHaveCount(0);
  await expect(page.locator('[data-twin-figure="population"]')).toHaveCount(0);
});

test('a page loaded again while its twin runs goes on with it, and its Stop still reaches it', async ({ page }) => {
  const launch = await holdEngine(page);
  await startRun(page);
  await expect(logLines(page)).toHaveCount(HELD_ROWS);
  await page.reload();
  await expect(running(page)).toBeVisible();
  await expect(runHead(page).getByRole('heading', { name: `${SUBJECT} under ${CHANGE}`, exact: true })).toBeVisible();
  await expect(runHead(page)).toContainText(`World: T2D + GLP-1 Care · Decider: ${LEADER} · 2 turns`);
  await expect(logLines(page)).toHaveCount(HELD_ROWS);
  await expect(counts(page)).toContainText('turn 2/2');
  await stopKey(page).click();
  const posted = page.waitForRequest(sent => sent.method() === 'POST' && new URL(sent.url()).pathname === '/clear' && (sent.postData() ?? '').includes('"stop":true'));
  await stopKey(page).click();
  expect((await posted).postDataJSON()).toEqual({ runKey: launch.runKey, stop: true });
  await expect(stopped(page)).toBeVisible();
  await expect(logLines(page)).toHaveCount(HELD_ROWS);
  // A stopped run is not taken up again.
  await page.reload();
  await expect(noRunOnPage(page)).toBeVisible();
});

test('a page loaded again while its twin runs shows its Result once the run is over', async ({ page }) => {
  await page.route(TWIN_ROUTE, route => {
    const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
    return route.continue({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: TWIN_ENGINE_SLOW } }) });
  });
  await startRun(page);
  await expect(turnBlock(page, 1)).toBeVisible();
  await page.reload();
  await expectWholeRun(page);
  await savedTwinId(page);
});

test('a twin opened by its link by another visitor gives its fields to Change one thing, and never takes the place of a twin they wrote', async ({ page, browser, baseURL }) => {
  await startRun(page);
  await expect(result(page)).toBeVisible();
  const link = `/sim?replay=${await savedTwinId(page)}&tab=sim`;
  const other = await browser.newContext({ baseURL });
  try {
    const guest = await other.newPage();
    await guest.goto(link);
    await expectWholeRun(guest);
    await expect(resultKeys(guest).getByRole('button', { name: 'Copy link', exact: true })).toBeVisible();
    await resultKeys(guest).getByRole('button', { name: 'Change one thing', exact: true }).click();
    await expect(changeName(guest)).toBeFocused();
    await expect(changeName(guest)).toHaveValue(CHANGE);
    const subjectName = twinCard(guest).getByRole('group', { name: 'Subject', exact: true }).getByLabel('Name', { exact: true });
    await expect(subjectName).toHaveValue(SUBJECT);
    await expect(runWorld(guest)).toHaveValue('t2d-glp1-protocol');
    await expect(runTurns(guest)).toHaveValue('2');
    await expect(twinButton(guest)).toBeEnabled();

    // The visitor's own twin stays on the card, and the page says so.
    await subjectName.fill('Someone I wrote');
    await guest.goto(link);
    await expect(result(guest)).toBeVisible();
    await resultKeys(guest).getByRole('button', { name: 'Change one thing', exact: true }).click();
    await expect(guest.getByText('Your own twin is on the tab', { exact: true })).toBeVisible();
    await expect(subjectName).toHaveValue('Someone I wrote');
  } finally {
    await other.close();
  }
});

test.describe('Digital Twin pictures', () => {
  test.skip(!process.env.TWIN_RESULT_PICTURES, 'Captured by the Digital Twin pictures workflow.');
  test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce' });

  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    for (const look of ['light', 'dark'] as const) {
      test(`Atlas Lab result at ${viewport.width} in ${look} @twin-picture`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: look });
        await showAtlasResult(page);
        await expect(page.locator('html')).toHaveCSS('color-scheme', look);
        await page.screenshot({
          path: `test-pictures/twin-result/result-${viewport.width}-${look}.png`,
          animations: 'disabled',
        });
      });

      test(`the card's world, decider and turns at ${viewport.width} in ${look} @twin-picture`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: look });
        await page.goto(TWIN_TAB);
        const card = twinCard(page);
        // The worked example in its own world, under one of that world's leaders, for 3 turns.
        await card.getByRole('button', { name: 'Person · product change' }).click();
        await expect(runWorld(page)).toHaveValue(firstWeek.id);
        await runDecider(page).selectOption({ label: firstWeek.presets[0].leaders[0].name });
        await runTurns(page).fill('3');
        await expect(card.getByTestId('twin-run-line')).toHaveText(
          `This twin runs in ${firstWeek.labels.name}, decided by ${firstWeek.presets[0].leaders[0].name}, for 3 turns.`,
        );
        await expect(card.getByTestId('twin-lasts')).toHaveText('3 turns cover 4 days, Day 1 to Day 5. The change lasts 7 days, past the last turn.');
        await expect(page.locator('html')).toHaveCSS('color-scheme', look);
        await card.screenshot({
          path: `test-pictures/twin-result/card-${viewport.width}-${look}.png`,
          animations: 'disabled',
        });
      });
    }

    for (const look of ['light', 'dark'] as const) {
      test(`Stop on a running twin, its question and the stopped twin at ${viewport.width} in ${look} @twin-picture`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: look });
        await holdEngine(page);
        await startRun(page);
        await expect(running(page)).toBeVisible();
        await expect(turnBlock(page, 2)).toContainText('Week 8 labs');
        await expect(page.locator('html')).toHaveCSS('color-scheme', look);
        // On a phone a run that is not on the visitor's own key keeps Stop in the run menu.
        const phone = viewport.width < 600;
        const menuStop = page.getByRole('menuitem', { name: 'Stop the run', exact: true });
        if (phone) {
          await page.getByRole('button', { name: 'Open run actions menu' }).click();
          await expect(menuStop).toBeVisible();
        } else {
          await expect(stopKey(page)).toBeVisible();
        }
        await page.screenshot({ path: `test-pictures/twin-result/stop-running-${viewport.width}-${look}.png`, animations: 'disabled' });

        if (phone) await menuStop.click();
        else await stopKey(page).click();
        await expect(page.getByRole('button', { name: 'Keep watching', exact: true })).toBeFocused();
        await page.screenshot({ path: `test-pictures/twin-result/stop-asked-${viewport.width}-${look}.png`, animations: 'disabled' });

        await stopKey(page).click();
        await expect(stopped(page)).toBeVisible();
        await expect(turnBlock(page, 2)).toBeVisible();
        await twinAnswerHandled(page);
        await page.screenshot({ path: `test-pictures/twin-result/stop-stopped-${viewport.width}-${look}.png`, animations: 'disabled' });
      });
    }

    for (const look of ['light', 'dark'] as const) {
      test(`a kept twin's result keys and its Library row at ${viewport.width} in ${look} @twin-picture`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: look });
        await startRun(page);
        await expect(result(page)).toBeVisible();
        const id = await savedTwinId(page);
        await expect(page.locator('html')).toHaveCSS('color-scheme', look);
        // The result with its row of keys.
        await expect(downloadKey(page)).toBeVisible();
        await dismiss(page).scrollIntoViewIfNeeded();
        await page.screenshot({
          path: `test-pictures/twin-result/kept-result-keys-${viewport.width}-${look}.png`,
          animations: 'disabled',
        });
        // Library with the twin's row, then with the row's run open.
        await openTab(page, 'library');
        const row = libraryRow(page, id);
        await expect(row).toBeVisible();
        await row.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: `test-pictures/twin-result/library-twin-row-${viewport.width}-${look}.png`,
          animations: 'disabled',
        });
        await row.click();
        await expect(libraryPanel(page).getByTestId('library-twin-note')).toBeVisible();
        await page.screenshot({
          path: `test-pictures/twin-result/library-twin-open-${viewport.width}-${look}.png`,
          animations: 'disabled',
        });
      });
    }

    for (const look of ['light', 'dark'] as const) {
      test(`a twin that waits for its first turn, and one that did not start, at ${viewport.width} in ${look} @twin-picture`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: look });
        // The request is held, then refused by a connection that drops: no run opens.
        let drop = () => {};
        const dropped = new Promise<void>(resolve => { drop = resolve; });
        await page.route(TWIN_ROUTE, async route => {
          await dropped;
          await route.abort('internetdisconnected');
        });
        await startTurns(page, 3);
        await expect(page.getByTestId('twin-waiting')).toBeVisible();
        await expect(page.locator('html')).toHaveCSS('color-scheme', look);
        await page.screenshot({ path: `test-pictures/twin-result/waiting-${viewport.width}-${look}.png`, animations: 'disabled' });
        drop();
        await expect(failure(page)).toBeVisible();
        await page.screenshot({ path: `test-pictures/twin-result/failure-${viewport.width}-${look}.png`, animations: 'disabled' });
        await failureKeys(page).first().click();
        await expect(twinFailure(page)).toHaveText(offlineMessage);
        await twinStartBand(page).scrollIntoViewIfNeeded();
        await page.screenshot({ path: `test-pictures/twin-result/failure-card-${viewport.width}-${look}.png`, animations: 'disabled' });
      });
    }
  }

  // The run turn by turn, its Result and a world of people, at the four arrangements, as the window shows each and whole.
  for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1100, height: 900 }, { width: 1440, height: 900 }]) {
    for (const look of ['light', 'dark'] as const) {
      test(`a twin's turns, its Result and its world's people at ${viewport.width} in ${look} @twin-picture`, async ({ page }) => {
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
        const launch = await holdEngine(page);
        await startTurns(page, 3);
        await expect(turnBlock(page, 2)).toContainText('Week 8 labs');
        await expect(page.locator('html')).toHaveCSS('color-scheme', look);
        await shoot('running');
        // The held run is stopped first: while it runs, the tab starts no other, on a page loaded again as well.
        expect((await page.request.post('/clear', { data: { runKey: launch.runKey, stop: true } })).ok()).toBe(true);
        await expect(running(page)).toHaveCount(0);
        await page.unroute(TWIN_ROUTE);
        await startTurns(page, 3);
        await expect(result(page)).toBeVisible();
        await savedTwinId(page);
        await shoot('twin-result');
        await mark(page, 3).click();
        await expect(turnBlock(page, 3)).toBeVisible();
        await openFold(turnBlock(page, 3), /^Show the log/);
        await shoot('turns');
        const release = await holdAnswer(page, TWIN_ENGINE_PEOPLED);
        await startTurns(page, 2);
        await expect(page.getByTestId('twin-people')).toBeVisible();
        release();
        await expect(result(page)).toBeVisible();
        await mark(page, 2).click();
        await expect(page.getByTestId('twin-people')).toBeVisible();
        await shoot('people');
      });
    }
  }
});

test('the empty fields\' hints are the worked example, a person and a product change, and name no patient', async ({ page }) => {
  await page.goto(TWIN_TAB);
  const subject = page.getByRole('group', { name: 'Subject', exact: true });
  const intervention = page.getByRole('group', { name: 'Intervention', exact: true });
  await expect(subject.getByRole('textbox', { name: 'ID', exact: true })).toHaveAttribute('placeholder', 'persona-dana');
  await expect(subject.getByRole('textbox', { name: 'Name', exact: true })).toHaveAttribute('placeholder', 'Dana Okafor');
  await expect(subject.getByRole('textbox', { name: 'Profile (JSON)', exact: true })).toHaveAttribute('placeholder', '{"age": 31, "job": "shift nurse", "device": "phone"}');
  await expect(subject.getByRole('textbox', { name: 'Signals (JSON)', exact: true })).toHaveAttribute('placeholder', '[{"label":"sessions a week","value":4}]');
  await expect(intervention.getByRole('textbox', { name: 'ID', exact: true })).toHaveAttribute('placeholder', 'three-step-setup');
  await expect(intervention.getByRole('textbox', { name: 'Name', exact: true })).toHaveAttribute('placeholder', 'Three-step setup');
  await expect(intervention.getByRole('textbox', { name: 'Description', exact: true })).toHaveAttribute('placeholder', 'First use asks three questions in place of twelve and offers a worked example.');
  const hints = await page.locator('fieldset [placeholder]').evaluateAll(fields => fields.map(field => field.getAttribute('placeholder') ?? ''));
  expect(hints.length).toBeGreaterThanOrEqual(8);
  for (const hint of hints) expect(hint, `"${hint}" names no patient or clinical measure`).not.toMatch(/patient|maria|hba1c|semaglutide|bmi|glucose|dose|monitoring/i);
});
