/**
 * A Digital Twin run's events reach the page that ran it.
 *
 * The route forwarded each engine event under its own type name, which the
 * dashboard's one EventSource has no listener for, so the progress view read
 * "Waiting for the first server event..." until the response came back, and
 * the result's playback had nothing to walk. And the run is in
 * t2d-glp1-protocol while the page is on its own scenario, so the live feed's
 * scenario check would skip those events once they arrived.
 *
 * The first tests talk to the real server, over HTTP and SSE, with its engine
 * stubbed (tests-e2e/support/digital-twin-server.ts). The page's request stays
 * open until the test answers it: the server has finished by then, so what the
 * progress view shows came over /events and nowhere else. That server holds
 * one run at a time, so the tests run in order.
 *
 * A run started from the Run tab's Start replaces the Digital Twin views:
 * the page opens the run on the Sim tab. The result panel and the progress
 * view once stayed on the SIM tab over a new run, and a twin's answer that
 * came back after the page left it brought the panel back. A run the server
 * refuses replaces nothing, and a run loaded from a file or a clear of the
 * page's local data replaces the views as a new run does.
 *
 * Delete server data drops every finished run the server holds and tells the
 * pages showing one. A finished twin's result is such a view, so it empties
 * too: the server holds nothing of that run to show again.
 *
 * A twin that finishes is kept. The server saves its run as it saves a
 * Simulation's, so a reload of the page that ran it opens the result again
 * with its playback, Library lists it and opens it on Watch, and the
 * result's Download file writes a run file that Studio opens in the same
 * view. Clear on a kept twin's result takes it off the page and leaves it in
 * Library. A kept run of a subject with no change opens the same ways, with
 * "No change" where the change stands.
 *
 * A twin on Watch carries the run head a pair carries, with its Stop. Watch
 * had no Stop for a twin: the only way out was Clear local data, which kept
 * nothing. Stop posts the run's key and token, the server ends the run, and
 * Watch keeps what arrived: the turn it stopped at, the events and their
 * playback, and the way back to the card, whose fields are as they were. A
 * stopped twin shows no result.
 *
 * A twin's answer comes once its run is over, so a long run's can be lost on
 * the way: a phone that sleeps, a network that changes, a proxy that gives up
 * waiting. The page took the run for failed and let go of it while the server
 * went on. It follows the run on its stream now, to its result or its end.
 */
import { readFileSync } from 'node:fs';
import { test, expect, type Page, type Route } from '@playwright/test';
import { openTab } from '../support/frame.js';
import {
  TWIN_ENGINE_ERROR, TWIN_ENGINE_FAILS, TWIN_ENGINE_FALLBACK, TWIN_ENGINE_HELD, TWIN_ENGINE_SLOW, twinArtifact, twinEvents, twinEventsBeforeHold, twinRows,
} from '../support/digital-twin-run.js';
import { noRunOnPage, pressStart, pressTwinStart, twinAnswerHandled, twinStartBand, twinStartKey } from '../support/start-run.js';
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

const running = (page: Page) => page.getByRole('heading', { name: /Digital Twin · Running/ });
const stopped = (page: Page) => page.getByRole('heading', { name: 'Digital Twin · Stopped' });
/** Watch's run head: the pair's, which a twin carries too. */
const runHead = (page: Page) => page.locator('#tabpanel-sim section[aria-label="Run"]');
const stopKey = (page: Page) => page.getByRole('button', { name: 'Stop the run', exact: true });
const heldPlayback = (page: Page) => page.getByRole('heading', { name: `Playback · ${HELD_ROWS} / ${HELD_ROWS} events` });
const result = (page: Page) => page.getByRole('heading', { name: 'Digital Twin · Intervention Result' });
const playback = (page: Page, position: number) => page.getByRole('heading', { name: `Playback · ${position} / ${ROWS} events` });
const dismiss = (page: Page) => page.getByRole('button', { name: 'Clear · run another' });
const pairRunning = (page: Page) => page.getByRole('status', { name: /^Simulation status: Running\./ });
/** What the Run tab says above Start when the server refuses the run. */
const RUN_DID_NOT_START = 'The run did not start. Press Start again.';
const stat = (page: Page, label: string) => page.locator('[class*="statsBar"]').getByText(label, { exact: true }).locator('xpath=..');

/** The Run tab's Digital twin tab, which holds the twin's card. */
const TWIN_TAB = '/sim?tab=quickstart&make=twin';
/** The first preset's subject and its change, by the names its saved run is listed under. */
const SUBJECT = 'Maria Chen';
const CHANGE = '12-week semaglutide + lifestyle protocol';
/** The key on the result that downloads the twin's run file. */
const downloadKey = (page: Page) => page.getByRole('button', { name: 'Download file', exact: true });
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
  await expect(stat(page, 'Turn')).toContainText('2 / 2');
  // This server's keys pay for a run that brings none: the page shows no call or cost figure of it.
  await expect(stat(page, 'LLM Calls')).toHaveCount(0);
  await expect(stat(page, 'Cost')).toHaveCount(0);
  await expect(stat(page, 'Tools forged')).toContainText('1');
  await expect(stat(page, 'Citations')).toContainText('2');
  await expect(page.getByText(`${ROWS} events`, { exact: true })).toBeVisible();
  await expect(page.getByText('Waiting for the first server event')).toHaveCount(0);
  await expect(page.getByText('Turn 2: HbA1c is falling.')).toBeVisible();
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
    expect(await page.evaluate(() => (window as Window & { addedWithTurn?: boolean }).addedWithTurn)).toBe(false);
    // The server paid for the run: its status bar names no spend either.
    await expect(status).not.toContainText(/tokens|calls|\$/);

    release();
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();
    // At the end every event is listed and the key reads Replay: it plays the
    // run again from its first event, and Pause holds the event it reached.
    await page.getByRole('button', { name: 'Replay', exact: true }).click();
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    await expect(pause, 'Replay starts the playback again').toBeVisible();
    await expect(playback(page, ROWS)).toHaveCount(0);
    await pause.click();
    const heading = page.getByRole('heading', { name: /^Playback · \d+ \/ \d+ events$/ });
    const held = await heading.textContent();
    expect(Number(/· (\d+) \//.exec(held ?? '')?.[1]), held ?? '').toBeLessThan(ROWS);
    await page.waitForTimeout(1_500);
    await expect(heading, 'nothing moves while paused').toHaveText(held!);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(playback(page, 0)).toBeVisible();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(playback(page, 1)).toBeVisible();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();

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
    await expect(stat(page, 'Turn')).toContainText('2 / 2');
    await expect(stat(page, 'LLM Calls')).toContainText('18');
    await expect(stat(page, 'Cost')).toContainText('$0.0180');
    // The status bar's spend is the twin's: the page's own scenario ran nothing.
    const status = page.getByRole('region', { name: 'Run status' });
    await expect(status).toContainText(/\d+k tokens/);

    release();
    await expect(result(page)).toBeVisible();
    await expect(page.getByText('$0.018', { exact: true })).toBeVisible();
    await expect(page.getByText('18 LLM calls', { exact: true })).toBeVisible();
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
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();
    const id = await savedTwinId(page);

    // The chart names its turns in full, at a size that reads.
    const chart = resultSection(page, 'Trajectory');
    const chartBox = (await chart.boundingBox())!;
    for (const name of ['Turn 1', 'Turn 2']) {
      const turn = chart.getByText(name, { exact: true });
      const box = (await turn.boundingBox())!;
      expect(box.x, `${name} is not cut at the chart's edge`).toBeGreaterThanOrEqual(chartBox.x);
      expect(box.x + box.width).toBeLessThanOrEqual(chartBox.x + chartBox.width);
      expect(await turn.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(15);
    }

    // The result's two keys stand on one row, each a full target.
    const keys = page.getByRole('group', { name: 'Result actions' });
    await expect(keys.getByRole('button')).toHaveCount(2);
    const download = (await downloadKey(page).boundingBox())!;
    const clear = (await dismiss(page).boundingBox())!;
    expect(Math.abs(download.y - clear.y), 'Download file and Clear share one row').toBeLessThan(2);
    expect(download.x + download.width, 'Download file stands before Clear').toBeLessThanOrEqual(clear.x);
    expect(download.height).toBeGreaterThanOrEqual(44);
    expect(clear.height).toBeGreaterThanOrEqual(44);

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

    // A reload opens the saved twin by its saved run's address, in the twin's own view, with its playback.
    await page.reload();
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${id}(&|$)`));
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Replay', exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Watching a saved digital twin: Maria Chen, 12-week semaglutide/ })).toBeVisible();
    // Reports, which sets a run's leaders side by side under a verdict, says where the twin is.
    await openTab(page, 'reports');
    await expect(page.getByRole('heading', { name: 'A digital twin has no report.', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Open Watch', exact: true }).click();
    await expect(result(page)).toBeVisible();
    // The two-column run view is not drawn for it, and its address asks for no turn.
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveCount(0);
    await expect(page).not.toHaveURL(/watchPlay/);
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
    await expect(panel.getByTestId('library-twin-note')).toHaveText('A digital twin’s result and its playback open on Watch. Reports and Compare are for a Simulation’s runs.');

    // Watch opens it in the twin's own view.
    await panel.getByRole('link', { name: 'Watch', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${id}(&|$)`));
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();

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
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();
    await expect(page).not.toHaveURL(/[?&]replay=/);
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveCount(0);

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
      await expect(where.locator('#tabpanel-sim').getByText('No change', { exact: true })).toBeVisible();
      await expect(where.getByRole('slider', { name: 'Run line' })).toHaveCount(0);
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
    await expect(page.locator('#tabpanel-sim').getByText('No change', { exact: true })).toBeVisible();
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
      await expect(playback(page, ROWS)).toBeVisible();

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
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();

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
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();
  });

  test('a run the server refuses leaves a finished twin\'s result and its playback', async ({ page }) => {
    await refuseRuns(page);
    await startRun(page);
    await expect(playback(page, ROWS)).toBeVisible();

    await pressStart(page);
    await expect(page.getByTestId('start-failure')).toHaveText(RUN_DID_NOT_START);
    await openTab(page, 'sim');
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();
  });

  test('a twin\'s failure that comes back after the page left it says nothing on the Quickstart tab', async ({ page }) => {
    const release = await holdAnswer(page, TWIN_ENGINE_FAILS);
    await startRun(page);
    await expect(running(page)).toBeVisible();

    // The page leaves the twin for a run loaded from a file, and stays open.
    await loadSavedRun(page);
    await expect(running(page)).toHaveCount(0);
    await expect(finishedRun(page)).toBeVisible();

    release();
    await page.waitForResponse(response => response.url().endsWith('/api/quickstart/simulate-intervention'));
    await twinAnswerHandled(page);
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

  test('a twin the provider stopped reads Interrupted in the run status', async ({ page }) => {
    await page.route(TWIN_ROUTE, async route => {
      const answer = await route.fetch();
      const json = await answer.json() as { artifact: Record<string, unknown> };
      const providerError = { kind: 'quota', provider: 'openai', message: 'No credits' };
      await route.fulfill({ response: answer, json: { ...json, artifact: { ...json.artifact, aborted: true, providerError } } });
    });
    await startRun(page);
    await expect(result(page)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Interrupted/ })).toBeVisible();
  });

  test('a twin whose answer comes back cut short shows no result: Watch keeps its progress, stopped', async ({ page }) => {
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
    await expect(playback(page, ROWS)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Interrupted/ })).toBeVisible();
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
    await pressTwinStart(page);

    // The running twin: the run head a pair has, over the twin's progress, with its Stop.
    await expect(running(page)).toBeVisible();
    const head = runHead(page);
    await expect(head.getByRole('heading', { name: 'Digital twin, Maria Chen', exact: true })).toBeVisible();
    await expect(head).toContainText('1 leader · 2 turns');
    await expect(stat(page, 'Turn')).toContainText('2 / 2');
    await expect(page.getByText(`${HELD_ROWS} events`, { exact: true })).toBeVisible();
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

    // The stopped twin: the turn it stopped at, the turns and events that arrived, their playback, and no Stop.
    await expect(stopped(page)).toBeVisible();
    await expect(running(page)).toHaveCount(0);
    await expect(head.getByRole('status')).toHaveText('You stopped the run at turn 2. The twin’s fields are kept on Run.');
    await expect(stopKey(page)).toHaveCount(0);
    await expect(page.getByText('Stopped at turn 2 of 2', { exact: true })).toBeVisible();
    await expect(stat(page, 'Turn')).toContainText('2 / 2');
    await expect(stat(page, 'Tools forged')).toContainText('1');
    await expect(heldPlayback(page)).toBeVisible();
    await expect(page.getByText('Turn 1: HbA1c is falling.')).toBeVisible();
    await expect(page.getByText('Week 8 labs').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Interrupted\./ })).toBeVisible();

    // The stopped twin's request answers with what the engine had. The page shows none of it as a result.
    await twinAnswerHandled(page);
    await expect(result(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Final state/ })).toHaveCount(0);
    await expect(stopped(page)).toBeVisible();

    // The way back: Run's Digital twin tab, the card's fields as they were. Watch keeps the stopped twin.
    await head.getByRole('link', { name: 'Go to Run', exact: true }).click();
    await expect(runTab(page)).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveURL(/[?&]make=twin\b/);
    expect(await values()).toEqual(before);
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
    await openTab(page, 'sim');
    await expect(stopped(page)).toBeVisible();
    await expect(heldPlayback(page)).toBeVisible();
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
    await startRun(page);
    await expect(running(page)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Running/ })).toBeVisible();
    await expect(stat(page, 'Turn')).toContainText('1 / 2');

    page.once('dialog', dialog => void dialog.accept());
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    await page.getByRole('menuitem', { name: /Clear local data/ }).click();
    await openTab(page, 'sim');

    await twinAnswerHandled(page);
    await expect(running(page)).toHaveCount(0);
    await expect(result(page)).toHaveCount(0);
    await expect(noRunOnPage(page)).toBeVisible();
    await expect(page.getByText('Week 8 labs')).toHaveCount(0);
  });

  test('a run that fails ends the progress view and says why', async ({ page }) => {
    await page.route(TWIN_ROUTE, (route: Route) => {
      const body = route.request().postDataJSON() as { subject: Record<string, unknown> };
      return route.continue({ postData: JSON.stringify({ ...body, subject: { ...body.subject, id: TWIN_ENGINE_FAILS } }) });
    });
    await startRun(page);
    await expect(twinFailure(page)).toHaveText(`Intervention run failed: ${TWIN_ENGINE_ERROR}`);
    await expect(running(page)).toHaveCount(0);
    await expect(runTab(page)).toHaveAttribute('aria-current', 'page');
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
      await expect(page.getByText('Turn 1: HbA1c is falling.')).toBeVisible();
      lose();
      await twinAnswerHandled(page);
      // The run's stream brings the result, and the server saves the run as any finished twin's.
      await expect(result(page)).toBeVisible();
      await expect(playback(page, ROWS)).toBeVisible();
      await expect(page.getByText('Digital twin failed')).toHaveCount(0);
      await savedTwinId(page);
    });
  }

  test('a twin that failed while its answer was lost says why', async ({ page }) => {
    const lose = await loseAnswer(page, TWIN_ENGINE_FAILS, route => route.abort('connectionreset'));
    await startRun(page);
    await expect(page.getByText('Week 4 labs').first()).toBeVisible();
    lose();
    await expect(twinFailure(page)).toHaveText(`Intervention run failed: ${TWIN_ENGINE_ERROR}`);
    await expect(running(page)).toHaveCount(0);
  });

  test('a run in the page\'s scenario that takes the feed leaves the twin\'s progress and playback as they were', async ({ page }) => {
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
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();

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
      await expect(playback(page, ROWS)).toBeVisible();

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
    await expect(result(page)).toBeVisible();
    await expect(playback(page, ROWS)).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveCount(0);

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

    // Save writes the file Download file writes: a twin's, in the twin's own scenario, on a page whose scenario is another.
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
    await expect(resultPanel(page).getByText(SUBJECT, { exact: true })).toBeVisible();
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
const resultPanel = (page: Page) => result(page).locator('xpath=../../..');
const resultSection = (page: Page, name: string) => resultPanel(page).getByRole('heading', { name, exact: true }).locator('..');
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

test('the Atlas Lab twin prints its founding year as written', async ({ page }) => {
  await showAtlasResult(page);
  const subject = resultPanel(page).getByText('Atlas Lab', { exact: true }).locator('..');
  await expect(subject.getByText('foundedYear', { exact: true }).locator('..')).toContainText('2018');
});

test('the Atlas Lab twin omits undeclared colony metrics', async ({ page }) => {
  await showAtlasResult(page);
  const metrics = resultSection(page, 'Final state · delta vs initial');
  await expect(metrics.getByText('Revenue ARR', { exact: true })).toBeVisible();
  for (const key of colonyMetrics) await expect(metrics.getByText(key, { exact: true })).toHaveCount(0);
});

test('the twin keeps a colony metric declared by its own scenario', async ({ page }) => {
  const scenario = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));
  const artifact = {
    ...atlasArtifact,
    metadata: { ...atlasArtifact.metadata, scenario: { id: scenario.id, name: scenario.labels.name } },
    scenarioExtensions: { declaredMetricKeys: Object.keys({ ...scenario.world.metrics, ...scenario.world.capacities }) },
  };
  await showAtlasResult(page, artifact);
  const metrics = resultSection(page, 'Final state · delta vs initial');
  await expect(metrics.getByText('powerKw', { exact: true })).toBeVisible();
  await expect(metrics.getByText('lifeSupportCapacity', { exact: true })).toBeVisible();
});

test('the Atlas Lab fingerprint fits each chip inside the desktop panel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await showAtlasResult(page);
  const chips = resultSection(page, 'Fingerprint').locator('div > span');
  await expect(chips).toHaveCount(6);
  const panel = (await resultPanel(page).boundingBox())!;
  for (const chip of await chips.all()) {
    const box = (await chip.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
    expect(await chip.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(
      await chip.evaluate(element => element.clientWidth),
    );
  }
});

for (const failure of [
  { name: 'an offline POST', respond: (route: Route) => route.abort('internetdisconnected'), message: offlineMessage },
  { name: 'a POST with a server error', respond: (route: Route) => route.fulfill({
    status: 500, json: { error: 'Intervention run failed: the analysis did not complete.' },
  }), message: 'Intervention run failed: the analysis did not complete.' },
  { name: 'a POST with no server message', respond: (route: Route) => route.fulfill({
    status: 500, contentType: 'text/plain', body: 'Server error',
  }), message: 'The run did not start. Press Start again.' },
]) {
  test(`${failure.name} returns to the twin card with its inputs ready to retry`, async ({ page }) => {
    await page.route(TWIN_ROUTE, failure.respond);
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

    await expect(runTab(page)).toHaveAttribute('aria-current', 'page');
    await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
    await expect(twinFailure(page)).toHaveText(failure.message);
    await expect(page.getByText('Digital twin failed', { exact: true })).toBeVisible();
    await expect(page.getByText('Failed to fetch')).toHaveCount(0);
    expect(await fields.evaluateAll(nodes => nodes.map(node =>
      (node as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value,
    ))).toEqual(before);
  });
}

test('a transport check after reset reports that the twin POST did not reach the server', async ({ page }) => {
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

  await expect(twinFailure(page)).toHaveText(offlineMessage);
  await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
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

  // Watch names the world and the decider, and repeats the card's line under Duration.
  await expect(running(page)).toBeVisible();
  const watch = running(page).locator('xpath=../..');
  await expect(watch.getByTestId('twin-watch-lasts')).toHaveText(lasts);
  await expect(watch.getByText('World', { exact: true }).locator('..')).toContainText(firstWeek.labels.name);
  await expect(watch.getByText('Decider', { exact: true }).locator('..')).toContainText(leader.name);

  // The result reads the same line and the decider from the run's file.
  release();
  await expect(result(page)).toBeVisible();
  await expect(resultPanel(page).getByTestId('twin-result-lasts')).toHaveText(lasts);
  await expect(resultPanel(page).getByText('Decider', { exact: true }).locator('..')).toContainText(leader.name);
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
  const watch = running(page).locator('xpath=../..');
  await expect(watch.getByText('World', { exact: true }).locator('..')).toContainText(firstWeek.labels.name);
  await expect(watch.getByTestId('twin-watch-lasts')).toHaveCount(0);
  giveWorld();
  const lasts = '2 turns cover 2 days, Day 1 to Day 3. No duration is set, so the run is told no end for the change.';
  await expect(watch.getByTestId('twin-watch-lasts')).toHaveText(lasts);
  release();
  await expect(result(page)).toBeVisible();
  await expect(resultPanel(page).getByTestId('twin-result-lasts')).toHaveText(lasts);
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
        await expect(page.getByText(`${HELD_ROWS} events`, { exact: true })).toBeVisible();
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
        await expect(heldPlayback(page)).toBeVisible();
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
        // The result with its keys: Download file beside Clear.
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

    test(`retry after a failed twin run at ${viewport.width} @twin-picture`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.route(TWIN_ROUTE, route => route.abort('internetdisconnected'));
      await page.goto(TWIN_TAB);
      await page.getByRole('button', { name: 'Market · launch' }).click();
      await pressTwinStart(page);
      await expect(twinFailure(page)).toHaveText(offlineMessage);
      await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
      await twinButton(page).scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `test-pictures/twin-result/failure-${viewport.width}-dark.png`,
        animations: 'disabled',
      });
    });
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
