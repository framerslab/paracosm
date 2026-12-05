import { openTab } from '../support/frame.js';
/**
 * Each visitor keeps the scenario they picked.
 *
 * The server held one scenario for everyone: one visitor's
 * /scenario/switch moved every other open page, whose next Run was
 * refused with 409 and whose reload came up on a scenario it never
 * picked. The pick now lives in the visitor's own paracosm_scenario
 * cookie, so each browser context here holds its own.
 *
 * The pages talk to the real server. /setup is intercepted, so nothing
 * here starts a run or calls a model. A switch goes through
 * page.request, which reads and writes the page's own context cookies;
 * the request fixture is a context of its own and would set a cookie no
 * page sees.
 */
import { test, expect, type Page } from '@playwright/test';
import { waitForRunConnection } from '../support/frame.js';
import { frameCount, openHeldFeed } from '../support/held-feed.js';
import { frame, sim } from '../support/run-frames.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { SimulationKernel } from '../../src/engine/core/kernel.js';

interface SetupBody {
  actors: Array<{ name: string }>;
  scenarioId?: string;
}

/** Answers /setup without starting a run and keeps each body the page sent. */
async function captureSetup(page: Page): Promise<SetupBody[]> {
  const bodies: SetupBody[] = [];
  await page.route('**/setup', async route => {
    bodies.push(route.request().postDataJSON() as SetupBody);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ redirect: '/sim' }) });
  });
  return bodies;
}

const firstName = (page: Page) => page.getByRole('textbox', { name: 'Name', exact: true }).first();
const settingsLaunch = (page: Page) => page.getByRole('button', { name: /Launch simulation|Loading scenario/i });
const finishedRun = (page: Page) => page.getByText('Spin up a new run');

/** Opens Settings and waits for GET /scenario, so the form holds the scenario's leaders. */
async function openSettings(page: Page): Promise<void> {
  await page.goto('/sim?tab=settings');
  await expect(settingsLaunch(page)).toBeEnabled();
}

/** A saved run file, as the dashboard's Save writes it, with a forkable artifact. */
function savedRun(scenarioId: string, name: string, leader: string, turns = [1, 2]) {
  return {
    schemaVersion: 3,
    startedAt: '2026-11-02T00:00:00.000Z',
    completedAt: '2026-11-02T00:10:00.000Z',
    events: turns.flatMap(turn => ['turn_start', 'turn_done'].map(type => ({
      type, leader, data: { turn, time: turn, title: `${name} turn ${turn}` },
    }))),
    results: [{
      leader,
      summary: {},
      fingerprint: null,
      artifact: {
        metadata: { runId: `parent-${scenarioId}`, scenario: { id: scenarioId, name }, mode: 'turn-loop', startedAt: '2026-11-02T00:00:00.000Z', seed: 11 },
        scenarioExtensions: {
          kernelSnapshotsPerTurn: turns.map(turn => ({
            snapshotVersion: 1, scenarioId, turn, time: turn, state: {}, rngState: 0, startTime: 1, seed: 11,
          })),
        },
      },
    }],
    verdict: null,
  };
}

/**
 * Opens Reports on a saved Mars Genesis run of the scenario's own turns,
 * with a real kernel snapshot at the end of each turn, so every turn but the
 * last offers a fork.
 */
async function openForkableMarsRun(page: Page, baseURL: string | undefined): Promise<void> {
  const { id, labels, setup } = marsScenario;
  const leader = 'Aria Chen';
  const turns = Array.from({ length: setup.defaultTurns }, (_, index) => index + 1);
  const run = savedRun(id, labels.name, leader, turns);
  const kernel = new SimulationKernel(11, leader, [], { startTime: setup.defaultStartTime, scenario: marsScenario });
  run.results[0].artifact.scenarioExtensions.kernelSnapshotsPerTurn = turns.map(turn => {
    kernel.advanceTurn(turn, setup.defaultStartTime + turn, marsScenario.hooks?.progressionHook);
    return kernel.toSnapshot(id);
  });
  const fileUrl = `${baseURL}/saved-runs/${id}.json`;
  await page.route(fileUrl, async route => {
    await waitForRunConnection(page);
    await route.fulfill({ json: run });
  });
  await page.goto(`/sim?load=${encodeURIComponent(fileUrl)}&autoload=1&tab=reports`);
}

function forkTurnPicker(page: Page) {
  return page.getByRole('combobox', { name: 'Fork from a turn', exact: true });
}

/** Selects the fork point in Reports Details, which owns the fork dialog. */
async function chooseForkTurn(page: Page, turn: number) {
  const picker = forkTurnPicker(page);
  await picker.selectOption(String(turn));
  await expect(picker).toHaveValue(String(turn));
  return page.getByRole('button', { name: new RegExp(`^Fork at year ${turn}$`, 'i') });
}

/** Captures the dialog at the two report widths in both dashboard looks. */
async function captureForkPictures(page: Page, prefix = ''): Promise<void> {
  if (!process.env.FORK_EVENT_PICTURES) return;
  const notifications = page.getByRole('status', { name: 'Notifications' });
  await expect(notifications.getByRole('button', { name: 'Dismiss', exact: true })).toHaveCount(0);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 960 }]) {
    await page.setViewportSize(viewport);
    for (const look of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveCSS('color-scheme', look);
      await page.screenshot({
        path: `test-pictures/fork-events/${prefix}${viewport.width}-${look}.png`,
        animations: 'disabled',
      });
    }
  }
}

test.describe('Scenario per visitor @scenario', () => {
  test("another visitor's switch leaves this page on its own scenario", async ({ browser }) => {
    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    try {
      const pageA = await contextA.newPage();
      const pageB = await contextB.newPage();
      const bodiesA = await captureSetup(pageA);
      const bodiesB = await captureSetup(pageB);

      await openSettings(pageA);
      await expect(firstName(pageA)).toHaveValue('Aria Chen');

      const switched = await pageB.request.post('/scenario/switch', { data: { id: 'atlas-lab' } });
      expect(switched.ok()).toBe(true);
      await openSettings(pageB);
      await expect(firstName(pageB)).toHaveValue('Marcus Reinhardt');

      await pageA.reload();
      await expect(settingsLaunch(pageA)).toBeEnabled();
      await expect(firstName(pageA)).toHaveValue('Aria Chen');

      await settingsLaunch(pageA).click();
      await expect.poll(() => bodiesA.length).toBe(1);
      expect(bodiesA[0].scenarioId).toBe('mars-genesis');

      await settingsLaunch(pageB).click();
      await expect.poll(() => bodiesB.length).toBe(1);
      expect(bodiesB[0].scenarioId).toBe('atlas-lab');
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });

  test('the page that switched comes up without the run the server still holds', async ({ page }) => {
    // The server's buffer holds a finished run. The switch no longer clears
    // it for everyone, so the page that switched skips that replay itself.
    // This stream ends after its replay, so the page reconnects about every
    // half second and is handed the same run each time.
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body: 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\nevent: replay_done\ndata: {}\n\n',
      });
    });
    await openSettings(page);
    await page.locator('#scenario-select').selectOption('atlas-lab');
    await expect(page.getByRole('heading', { name: 'Atlas Lab', exact: true }).first()).toBeVisible();
    await expect(firstName(page)).toHaveValue('Marcus Reinhardt');

    await openTab(page, 'sim');
    const reloaded = served;
    await expect.poll(() => served).toBeGreaterThan(reloaded + 1);
    await expect(finishedRun(page)).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('paracosm:scenarioSwitched'))).toBeNull();

    // A plain reload is no switch: the page shows what the server holds.
    await page.reload();
    await openTab(page, 'sim');
    await expect(finishedRun(page)).toBeVisible();
  });

  test('the page that compiled a scenario comes up on it without the run the server still holds', async ({ page }) => {
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body: 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\nevent: replay_done\ndata: {}\n\n',
      });
    });
    // The compile is answered here, so no model is called. The id it
    // reports is one the server holds, so the editor's switch to it is real.
    await page.route('**/compile', route => route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
      body: 'event: status\ndata: {"status":"compiling"}\n\nevent: complete\ndata: {"id":"atlas-lab","version":"1.0.0","departments":5,"hooks":7}\n\n',
    }));
    await openSettings(page);
    const compile = page.getByRole('button', { name: 'Compile scenario' });
    await expect(compile).toBeEnabled();
    await compile.click();

    await expect(page.getByRole('heading', { name: 'Atlas Lab', exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Compiled: atlas-lab/)).toBeVisible();
    await openTab(page, 'sim');
    const compiled = served;
    await expect.poll(() => served).toBeGreaterThan(compiled + 1);
    await expect(finishedRun(page)).toHaveCount(0);
  });

  test('the editor shows why the server refused a compile', async ({ page }) => {
    // The editor opens holding the active scenario, Mars Genesis, a built-in.
    // The server refuses a compile under a built-in's id before any model is
    // called, and the editor shows the server's message.
    await openSettings(page);
    const compile = page.getByRole('button', { name: 'Compile scenario' });
    await expect(compile).toBeEnabled();
    await compile.click();
    await expect(page.getByText('"mars-genesis" is taken on this server. Give your scenario an id of its own.')).toBeVisible();
    await expect(compile).toBeEnabled();
  });

  test('a page comes up without the run the server holds for another scenario', async ({ page }) => {
    // The visitor's finished Atlas Lab run (from before a switch, or the
    // anonymous run the page watches) is on the stream, opened by its
    // active_scenario event. This page holds no pick, so it is
    // on Mars Genesis, and that run would draw under Mars Genesis's header
    // metrics and nouns.
    let runScenario = 'atlas-lab';
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body: `event: connected\ndata: {}\n\nevent: active_scenario\ndata: ${JSON.stringify({ id: runScenario })}\n\nevent: complete\ndata: {}\n\nevent: replay_done\ndata: {}\n\n`,
      });
    });
    await openSettings(page);
    await expect(firstName(page)).toHaveValue('Aria Chen');
    await openTab(page, 'sim');
    const opened = served;
    await expect.poll(() => served).toBeGreaterThan(opened + 1);
    await expect(finishedRun(page)).toHaveCount(0);

    // A run in the page's own scenario shows.
    runScenario = 'mars-genesis';
    await expect(finishedRun(page)).toBeVisible();
  });

  test('the page that switched shows a run that opened while it was reconnecting', async ({ page }) => {
    // The run from before the switch names no scenario, so the switch's
    // mark is what skips it. A run that opens while the page is between two
    // connections reaches it in the next replay, not live, and must show.
    let body = 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\nevent: replay_done\ndata: {}\n\n';
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    await openSettings(page);
    await page.locator('#scenario-select').selectOption('atlas-lab');
    await expect(page.getByRole('heading', { name: 'Atlas Lab', exact: true }).first()).toBeVisible();
    await expect(firstName(page)).toHaveValue('Marcus Reinhardt');
    await openTab(page, 'sim');
    const reloaded = served;
    await expect.poll(() => served).toBeGreaterThan(reloaded + 1);
    await expect(finishedRun(page)).toHaveCount(0);

    body = 'event: connected\ndata: {}\n\nevent: active_scenario\ndata: {"id":"atlas-lab"}\n\nevent: complete\ndata: {}\n\nevent: replay_done\ndata: {}\n\n';
    await expect(finishedRun(page)).toBeVisible();
  });

  test('a page whose run another scenario\'s run replaced shows it interrupted, not running', async ({ page }) => {
    // The page holds a Mars Genesis run in progress. The same visitor starts
    // an Atlas Lab run in another tab, which replaces it on the server and
    // opens the stream with its own active_scenario event. The page skips
    // the Atlas Lab run, and with it the end of its own, so it must end
    // that run itself.
    const runBody = (scenarioId: string, leader: string) => [
      'event: connected\ndata: {}',
      `event: active_scenario\ndata: ${JSON.stringify({ id: scenarioId })}`,
      `event: status\ndata: ${JSON.stringify({ phase: 'parallel', maxTurns: 6, actors: [{ name: leader, archetype: 'The Visionary' }] })}`,
      'event: replay_done\ndata: {}',
    ].join('\n\n') + '\n\n';
    let body = runBody('mars-genesis', 'Aria Chen');
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    await openSettings(page);
    await openTab(page, 'sim');
    const opened = served;
    await expect.poll(() => served).toBeGreaterThan(opened + 1);
    await expect(finishedRun(page)).toHaveCount(0);

    body = runBody('atlas-lab', 'Marcus Reinhardt');
    await expect(page.getByRole('status', { name: /^Simulation status: Interrupted\. Run interrupted: you started another run/ }).first()).toBeVisible();
  });

  test("a new run in the page's scenario starts clean after the run it replaced", async ({ page }) => {
    // A Mars Genesis run, then the visitor's Atlas Lab run from another tab,
    // which ends the Mars Genesis run on this page as interrupted, then a new Mars
    // Genesis run. The new run is shown on its own: it inherits neither
    // the interrupted state nor the events of the run before it.
    const runBody = (scenarioId: string, runKey: string, leader: string) => [
      'event: connected\ndata: {}',
      `event: active_scenario\ndata: ${JSON.stringify({ id: scenarioId, runKey })}`,
      `event: status\ndata: ${JSON.stringify({ phase: 'parallel', maxTurns: 6, actors: [{ name: leader, archetype: 'The Visionary' }] })}`,
      `event: sim\ndata: ${JSON.stringify({ type: 'turn_start', leader, data: { turn: 1, time: 2035, title: 'Dust storm' } })}`,
      'event: replay_done\ndata: {}',
    ].join('\n\n') + '\n\n';
    let body = runBody('mars-genesis', 'run-1', 'Aria Chen');
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    await openSettings(page);
    await openTab(page, 'sim');
    const opened = served;
    await expect.poll(() => served).toBeGreaterThan(opened + 1);

    body = runBody('atlas-lab', 'run-2', 'Marcus Reinhardt');
    await expect(page.getByRole('status', { name: /^Simulation status: Interrupted\./ }).first()).toBeVisible();

    body = runBody('mars-genesis', 'run-3', 'Aria Chen');
    await expect(page.getByRole('status', { name: /^Simulation status: Interrupted\./ })).toHaveCount(0);
    await expect(page.getByRole('status', { name: /^Simulation status: Running\./ }).first()).toBeVisible();
  });

  test('a page keeps the run it holds while a fork of it runs', async ({ page }) => {
    // A fork opens with a key of its own, as every run does, and names its
    // parent. The page that forked shows the fork as a branch of the run it
    // holds, so it keeps that run instead of starting clean on the new key.
    const opening = (runKey: string, forkedFrom: unknown) =>
      `event: active_scenario\ndata: ${JSON.stringify({ id: 'mars-genesis', runKey, forkedFrom })}`;
    const parentRun = [
      'event: connected\ndata: {}',
      opening('run-1', null),
      `event: sim\ndata: ${JSON.stringify({ type: 'turn_start', leader: 'Aria Chen', data: { turn: 1, time: 2035, title: 'Dust storm' } })}`,
      'event: complete\ndata: {}',
      'event: replay_done\ndata: {}',
    ].join('\n\n') + '\n\n';
    const forkRun = [
      'event: connected\ndata: {}',
      opening('run-2', { parentRunId: 'parent-1', atTurn: 1 }),
      `event: status\ndata: ${JSON.stringify({ phase: 'fork-running', leader: { name: 'Aria Chen', archetype: 'The Visionary' }, parentRunId: 'parent-1', atTurn: 1 })}`,
      'event: replay_done\ndata: {}',
    ].join('\n\n') + '\n\n';
    let body = parentRun;
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    await openSettings(page);
    await openTab(page, 'sim');
    await expect(page.getByRole('status', { name: /^Simulation status: Complete\./ }).first()).toBeVisible();

    // The fork runs as a branch of the held run: the page keeps that run
    // rather than starting clean, and its run status reads the fork's own
    // state, Running, not the parent's end.
    body = forkRun;
    const forked = served;
    await expect.poll(() => served).toBeGreaterThan(forked + 1);
    await expect(page.getByRole('status', { name: /^Simulation status: Running\./ }).first()).toBeVisible();
    await expect(page.getByRole('status', { name: /^Simulation status: (Complete|Idle)\./ })).toHaveCount(0);
  });

  test("a loaded run offers a fork only in the page's own scenario", async ({ page, baseURL }) => {
    // A fork runs in its parent's scenario and a page shows a run only in
    // its own, so a Mars Genesis page that forked a loaded Atlas Lab run
    // would never see the fork: its branch would read running for good.
    const runs: Record<string, ReturnType<typeof savedRun>> = {
      'mars-genesis': savedRun('mars-genesis', 'Mars Genesis', 'Aria Chen'),
      'atlas-lab': savedRun('atlas-lab', 'Atlas Lab', 'Marcus Reinhardt'),
    };
    await page.route('**/saved-runs/*.json', async route => {
      // The live feed's first connect clears the page's events, so the
      // saved run is answered once the feed is up, or it can be cleared.
      await waitForRunConnection(page);
      const id = new URL(route.request().url()).pathname.split('/').pop()!.replace(/\.json$/, '');
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(runs[id]) });
    });
    const forkButton = () => page.getByRole('button', { name: /^Fork at .* 1$/ });
    const openSaved = (id: string) => page.goto(`/sim?load=${encodeURIComponent(`${baseURL}/saved-runs/${id}.json`)}&autoload=1&tab=reports`);

    // This page holds no pick, so it is on Mars Genesis.
    await openSaved('mars-genesis');
    await expect(page.locator('#turn-1')).toBeVisible();
    await expect(forkButton()).toHaveCount(1);

    await expect(page.getByRole('note')).toHaveCount(0);

    await openSaved('atlas-lab');
    await expect(page.locator('#turn-1')).toBeVisible();
    await expect(page.getByRole('note')).toContainText('This run is in Atlas Lab');
    await expect(forkButton()).toHaveCount(0);
  });

  test('custom events must name a year the fork will play', async ({ page, baseURL }) => {
    await openForkableMarsRun(page, baseURL);
    const key = await chooseForkTurn(page, 3);
    const dialog = page.getByRole('dialog', { name: 'Fork at Year 3' });
    for (const way of ['Escape', 'outside', 'close']) {
      await key.click();
      await expect(dialog).toBeVisible();
      if (way === 'Escape') await page.keyboard.press('Escape');
      if (way === 'outside') await page.mouse.click(3, 3);
      if (way === 'close') await dialog.getByRole('button', { name: 'Close fork modal' }).click();
      await expect(dialog).toBeHidden();
      await expect(key).toBeFocused();
    }
    await key.click();
    await dialog.getByText('Advanced: custom events', { exact: true }).click();
    const events = dialog.getByRole('textbox');
    const fork = dialog.getByRole('button', { name: 'Fork', exact: true });
    const message = 'Line 1 is for Year 3. This fork starts at Year 4.';
    const status = dialog.getByRole('status').filter({ hasText: message });
    const supplyDrop = 'Supply drop: Relief arrives with 3 months of food.';

    await events.fill(`3: ${supplyDrop}`);
    await expect(status).toBeVisible();
    await expect(events).toHaveAccessibleDescription(`Fork is disabled until you fix or remove these lines. ${message}`);
    await expect(fork).toBeDisabled();

    await captureForkPictures(page);

    await events.fill(`4: ${supplyDrop}`);
    await expect(status).toHaveCount(0);
    await expect(fork).toBeEnabled();
  });

  test('on the hosted demo, custom events must fit the turns and the one event a turn the host pays for', async ({ page, baseURL }) => {
    // Reports posts a fork with no provider key, so on the hosted demo the
    // host pays: /setup ends the fork at the demo's turn cap and keeps the
    // first custom event of each turn. This server reports a cap one turn
    // under Mars Genesis's own turns.
    const cap = marsScenario.setup.defaultTurns - 1;
    let answerLimits!: () => void;
    const limitsHeld = new Promise<void>(resolve => { answerLimits = resolve; });
    await page.route('**/admin-config', async route => {
      await limitsHeld;
      const response = await route.fetch();
      const body = await response.json() as { demoCaps?: Record<string, unknown> };
      await route.fulfill({ response, json: { ...body, hostedDemo: true, demoCaps: { ...body.demoCaps, maxTurns: cap } } });
    });
    await openForkableMarsRun(page, baseURL);
    const openFork = await chooseForkTurn(page, 3);
    await expect(openFork).toBeDisabled();
    await expect(openFork).toHaveAccessibleDescription("Checking this demo's limits.");
    answerLimits();
    await openFork.click();

    const dialog = page.getByRole('dialog', { name: 'Fork at Year 3' });
    await dialog.getByText('Advanced: custom events', { exact: true }).click();
    const events = dialog.getByRole('textbox');
    const fork = dialog.getByRole('button', { name: 'Fork', exact: true });
    const lead = 'Fork is disabled until you fix or remove these lines.';

    await events.fill('4: Supply drop: Relief arrives.\n4: Dust storm: Solar output drops.');
    const second = 'Line 2 is a second event for Year 4. This fork keeps only the first, line 1.';
    await expect(dialog.getByRole('status').filter({ hasText: second })).toBeVisible();
    await expect(events).toHaveAccessibleDescription(`${lead} ${second}`);
    await expect(fork).toBeDisabled();

    await events.fill(`${cap + 1}: Arrival: The next crew lands.`);
    const late = `Line 1 is for Year ${cap + 1}. This fork ends at Year ${cap}.`;
    await expect(dialog.getByRole('status').filter({ hasText: late })).toBeVisible();
    await expect(fork).toBeDisabled();

    await events.fill(`4: Supply drop: Relief arrives.\n${cap}: Arrival: The next crew lands.`);
    await expect(dialog.getByRole('status').filter({ hasText: lead })).toHaveCount(0);
    await expect(fork).toBeEnabled();

    // No fork at the cap's last turn, where the host's run has nothing left to play.
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(forkTurnPicker(page).locator(`option[value="${cap}"]`)).toHaveCount(0);
    await expect(await chooseForkTurn(page, cap - 1)).toBeVisible();
  });

  test('Fork stays unavailable while failed limits are retried', async ({ page, baseURL }) => {
    let requests = 0;
    let answerRetry!: () => void;
    const retryHeld = new Promise<void>(resolve => { answerRetry = resolve; });
    await page.route('**/admin-config', async route => {
      if (++requests === 1) {
        await route.fulfill({ status: 503 });
        return;
      }
      await retryHeld;
      await route.continue();
    });

    await openForkableMarsRun(page, baseURL);
    const openFork = await chooseForkTurn(page, 3);
    await expect(openFork).toBeDisabled();
    await expect(openFork).toHaveAccessibleDescription("Couldn't check this demo's limits. Retrying.");
    await expect.poll(() => requests).toBeGreaterThan(1);
    await expect(openFork).toBeDisabled();
    answerRetry();
    await expect(openFork).toBeEnabled();
  });

  test('an open fork checks again and blocks a newly final turn', async ({ page, baseURL }) => {
    const finalTurn = marsScenario.setup.defaultTurns;
    const cap = finalTurn - 1;
    let requests = 0;
    let answerLimits!: () => void;
    const limitsHeld = new Promise<void>(resolve => { answerLimits = resolve; });
    await page.route('**/admin-config', async route => {
      if (++requests === 1) {
        await route.continue();
        return;
      }
      await limitsHeld;
      const response = await route.fetch();
      const body = await response.json() as { demoCaps?: Record<string, unknown> };
      await route.fulfill({ response, json: { ...body, hostedDemo: true, demoCaps: { ...body.demoCaps, maxTurns: cap } } });
    });

    await openForkableMarsRun(page, baseURL);
    await (await chooseForkTurn(page, cap)).click();

    const dialog = page.getByRole('dialog', { name: `Fork at Year ${cap}` });
    const fork = dialog.getByRole('button', { name: 'Fork', exact: true });
    await expect(fork).toBeDisabled();
    await expect(fork).toHaveAccessibleDescription("Checking this demo's limits.");
    await captureForkPictures(page, 'checking-');

    await dialog.getByText('Advanced: custom events', { exact: true }).click();
    const events = dialog.getByRole('textbox');
    await events.fill(`${finalTurn}: Supply drop: Relief arrives.`);
    answerLimits();

    await expect(events).toHaveAccessibleDescription(
      `Fork is disabled until you fix or remove these lines. Line 1 is for Year ${finalTurn}. This fork ends at Year ${cap}.`,
    );
    await events.clear();
    await expect(fork).toBeDisabled();
    await expect(fork).toHaveAccessibleDescription(`No turns remain after Year ${cap}.`);

    await dialog.getByRole('button', { name: 'Close fork modal' }).click();
    await expect(forkTurnPicker(page).locator(`option[value="${cap}"]`)).toHaveCount(0);
    await (await chooseForkTurn(page, cap - 1)).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Fork', exact: true })).toBeEnabled();
  });

  test('an opened file survives held replay frames and gives way to a new live run', async ({ page, baseURL }) => {
    const opener = (runKey: string) => frame('active_scenario', { id: 'mars-genesis', runKey });
    const turn = (leader: string) => sim(leader, 'event_start', { turn: 2, time: 2043, title: leader });
    const feed = await openHeldFeed(page, [
      frame('connected', {}), opener('older-mars-run'), turn('Buffered run'), frame('complete', {}), frame('replay_done', {}),
    ]);
    let answerScenario = () => {};
    const scenarioHeld = new Promise<void>(resolve => { answerScenario = resolve; });
    const file = `${baseURL}/saved-runs/mars-genesis.json`;
    try {
      await page.route('**/scenario', async route => {
        await scenarioHeld;
        await route.continue();
      });
      await page.route(file, async route => {
        await expect.poll(() => frameCount(page, 'replay_done')).toBe(1);
        await route.fulfill({ json: savedRun('mars-genesis', 'Mars Genesis', 'Opened run', [1]) });
      });
      await page.goto(`/sim?load=${encodeURIComponent(file)}&autoload=1&tab=reports`);
      await expect(page.locator('#turn-1')).toBeVisible();

      const answered = page.waitForResponse(response => new URL(response.url()).pathname === '/scenario');
      answerScenario();
      await answered;
      // On the same connection, a continuation of the buffered run must
      // still leave the file on screen after the scenario has been read.
      feed.send(turn('Buffered continuation'));
      await expect.poll(() => frameCount(page, 'sim')).toBe(2);
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(page.locator('#turn-1')).toBeVisible();
      await expect(page.locator('#turn-2')).toHaveCount(0);

      feed.send(opener('new-mars-run'), turn('New live run'));
      await expect(page.locator('#turn-2')).toBeVisible();
      await expect(page.locator('#turn-1')).toHaveCount(0);
    } finally {
      answerScenario();
      await page.close();
      feed.close();
    }
  });

  test('the Privacy page names the cookie that holds the pick', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.locator('h1')).toHaveText('Privacy');
    await expect(page.locator('main')).toContainText('paracosm_scenario');
  });
});
