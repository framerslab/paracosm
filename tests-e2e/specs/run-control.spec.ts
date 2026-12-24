/**
 * The dashboard's Run controls and the active scenario.
 *
 * useScenario renders the Mars Genesis fallback until GET /scenario
 * answers, so a Run pressed in that window posted Mars's values to a
 * server on another scenario. And the Run button read `presets[].actors`
 * while /scenario sends `presets[].leaders`, so an Atlas Lab run started
 * with "Actor A" and "Actor B" in units named "Colony Alpha" and "Colony
 * Beta".
 *
 * A new run starts from the Run tab's Start or from a finished run's Run
 * again; each waits for GET /scenario. Start posts each leader as the
 * scenario writes it, with what the visitor changed on its card.
 *
 * The page talks to the real server, with its own browser context
 * switched to Atlas Lab. /setup is intercepted, so nothing here starts a
 * run or calls a model; the body the real server takes is covered in
 * tests/cli/dashboard-run-payload.test.ts. The pick is the context's own
 * paracosm_scenario cookie, so the tests run in parallel without moving
 * one another's scenario.
 */
import { test, expect, type Page } from '@playwright/test';
import { openTab } from '../support/frame.js';
import { openRunTab, pressStart, startKey } from '../support/start-run.js';
import { againItem } from '../support/run-again.js';
import { leaderField, openLeaderForm, writeOwnLeaders } from '../support/run-leaders.js';

// Each browser context holds its own pick, so the tests need no order.
test.describe.configure({ mode: 'parallel' });

interface SetupBody {
  actors: Array<{ name: string; unit?: string; description?: string; instructions?: string }>;
  scenarioId?: string;
  startTime?: number;
  population?: number;
  seed?: number;
  quickstart?: { scenarioId?: string };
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

/** Holds GET /scenario until the returned function is called. */
async function holdScenario(page: Page): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/scenario', async route => {
    await released;
    await route.continue();
  });
  return release;
}


const orderSweeps = [320, 390, 1440].flatMap(width =>
  (['light', 'dark'] as const).map(look => ({ width, look, reducedMotion: 'no-preference' as const })),
);
const reducedSweep = { width: 390, look: 'dark', reducedMotion: 'reduce' } as const;
for (const { width, look, reducedMotion } of [...orderSweeps, reducedSweep]) {
  test(`Start preserves leader orders at ${width} px in ${look} with ${reducedMotion}`, async ({ page }) => {
    const bodies = await captureSetup(page);
    const description = 'Check the stores.';
    const instructions = '  Keep the reserve.\nWait.  ';
    const scenarioId = 'mars-genesis';
    const switched = await page.request.post('/scenario/switch', { data: { id: scenarioId } });
    expect(switched.ok()).toBe(true);
    const response = await page.request.get('/scenario');
    expect(response.ok()).toBe(true);
    const scenario = await response.json();
    const preset = scenario.presets.find((entry: { id: string }) => entry.id === 'default');
    const leaders = [
      { ...preset.leaders[0], description, instructions: '' },
      { ...preset.leaders[1], instructions },
    ];
    await page.route('**/scenario', route => route.fulfill({
      json: { ...scenario, presets: [{ ...preset, leaders }] },
    }));
    await page.setViewportSize({ width, height: 960 });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);

    const checkOrders = (body: SetupBody) => {
      expect(body.actors.map(actor => actor.name)).toEqual(['Aria Chen', 'Dietrich Voss']);
      expect(Object.hasOwn(body.actors[0], 'instructions')).toBe(false);
      expect(body.actors[0].description).toBe(description);
      expect(body.actors[1].instructions).toBe(instructions);
    };

    await page.goto('/sim?tab=settings');
    await openRunTab(page);
    await expect(page.getByTestId('living-colony-grid-rest')).toBeVisible();
    const comparison = page.getByTestId('leaders');
    for (const name of ['Aria Chen', 'Dietrich Voss']) {
      await expect(comparison.getByText(name, { exact: true }).first()).toBeVisible();
    }
    await pressStart(page);
    await expect.poll(() => bodies.length).toBe(1);
    await expect(page).toHaveURL(/[?&]tab=sim\b/);
    expect(bodies[0].quickstart?.scenarioId).toBe(scenarioId);
    checkOrders(bodies[0]);

    // Orders typed on a leader's card and emptied again are no orders, and the other leader's are untouched.
    await page.goto('/sim?tab=quickstart');
    // Under 1,100 px one card shows at a time, under a switch of two keys.
    const second = comparison.getByRole('tab', { name: /Dietrich Voss/ });
    if (width < 1100) await second.click();
    await openLeaderForm(page, 2);
    await expect(leaderField(page, 'Orders')).toHaveValue(instructions);
    await comparison.getByRole('button', { name: 'Done with Dietrich Voss', exact: true }).click();
    if (width < 1100) await comparison.getByRole('tab', { name: /Aria Chen/ }).click();
    await openLeaderForm(page, 1);
    await expect(leaderField(page, 'Orders')).toHaveValue('');
    await leaderField(page, 'Orders').fill('Check the water.');
    await leaderField(page, 'Orders').fill('   ');
    await pressStart(page);
    await expect.poll(() => bodies.length).toBe(2);
    await expect(page).toHaveURL(/[?&]tab=sim\b/);
    checkOrders(bodies[1]);
  });
}

test.describe('Run controls @run', () => {
  test.beforeEach(async ({ page }) => {
    // page.request shares the page's cookies, so the pick it gets is the
    // page's; the request fixture would keep it in a jar of its own.
    const switched = await page.request.post('/scenario/switch', { data: { id: 'atlas-lab' } });
    expect(switched.ok()).toBe(true);
  });

  test("Start posts Atlas Lab's leaders, for Atlas Lab", async ({ page }) => {
    const bodies = await captureSetup(page);
    await page.goto('/sim?tab=sim');
    await pressStart(page);

    // Start posts the scenario's written leaders and the scenario's id; the
    // server names each leader's unit for the scenario
    // (tests/cli/dashboard-run-payload.test.ts).
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].quickstart?.scenarioId).toBe('atlas-lab');
    expect(bodies[0].actors.map(a => a.name)).toEqual(['Marcus Reinhardt', 'Priya Kapoor']);
  });

  test("a leader's form on Run names Atlas Lab's leaders and their labs, and Start posts them", async ({ page }) => {
    const bodies = await captureSetup(page);
    await page.goto('/sim?tab=quickstart');
    await openLeaderForm(page, 1);
    await expect(leaderField(page, 'Name')).toHaveValue('Marcus Reinhardt');
    await expect(leaderField(page, 'Lab')).toHaveValue('Lab Alpha');
    await openLeaderForm(page, 2);
    await expect(leaderField(page, 'Name')).toHaveValue('Priya Kapoor');
    await expect(leaderField(page, 'Lab')).toHaveValue('Lab Beta');
    await pressStart(page);

    // Forms opened and left as they were change nothing: the server names each unit.
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].quickstart?.scenarioId).toBe('atlas-lab');
    expect(bodies[0].startTime).toBe(1);
    expect(bodies[0].actors.map(a => a.name)).toEqual(['Marcus Reinhardt', 'Priya Kapoor']);
    expect(bodies[0].actors.map(a => a.unit)).toEqual([undefined, undefined]);
  });

  test('Start waits for GET /scenario', async ({ page }) => {
    const bodies = await captureSetup(page);
    const release = await holdScenario(page);
    await page.goto('/sim?tab=sim');
    await openRunTab(page);

    await expect(startKey(page)).toBeDisabled();
    // A press made in the page reaches the key while it says it is unavailable, and posts nothing.
    await startKey(page).evaluate(el => (el as HTMLElement).click());
    expect(bodies).toHaveLength(0);

    release();
    await expect(startKey(page)).toBeEnabled();
    await expect(startKey(page)).toHaveAccessibleName(/^Start Atlas Lab\b/);
    await startKey(page).click();

    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].quickstart?.scenarioId).toBe('atlas-lab');
    expect(bodies[0].actors.map(a => a.name)).toEqual(['Marcus Reinhardt', 'Priya Kapoor']);
  });

  test("a leader edited on another scenario leaves this scenario's leaders and units alone", async ({ page }) => {
    const bodies = await captureSetup(page);
    const ocean = await page.request.post('/scenario/switch', { data: { id: 'deep-ocean-station' } });
    expect(ocean.ok()).toBe(true);
    await page.goto('/sim?tab=quickstart');
    await openLeaderForm(page, 1);
    await expect(leaderField(page, 'Station')).toHaveValue('Station Alpha');
    await leaderField(page, 'Name').fill('Noor Haddad');
    await leaderField(page, 'Station').fill('Trench Post');
    const lab = await page.request.post('/scenario/switch', { data: { id: 'atlas-lab' } });
    expect(lab.ok()).toBe(true);
    await page.reload();
    await openLeaderForm(page, 1);
    await expect(leaderField(page, 'Name')).toHaveValue('Marcus Reinhardt');
    await expect(leaderField(page, 'Lab')).toHaveValue('Lab Alpha');
    await pressStart(page);

    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].actors.map(a => a.name)).toEqual(['Marcus Reinhardt', 'Priya Kapoor']);
    expect(bodies[0].actors.map(a => a.unit)).toEqual([undefined, undefined]);
  });

  test('a unit named on Run stays on a leader the scenario does not write', async ({ page }) => {
    const bodies = await captureSetup(page);
    await page.goto('/sim?tab=quickstart');
    await writeOwnLeaders(page, 3);
    await openLeaderForm(page, 3);
    await leaderField(page, 'Lab').fill('East Wing');
    await pressStart(page);
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].actors.map(a => a.unit)).toEqual([undefined, undefined, 'East Wing']);
    await expect(page).toHaveURL(/[?&]tab=sim\b/);

    // A fresh load holds the visitor's leaders again, once GET /scenario has said whose they are.
    const release = await holdScenario(page);
    await page.goto('/sim?tab=quickstart&size=3');
    await expect(page.getByTestId('leaders')).toHaveAttribute('data-loading');
    release();
    await openLeaderForm(page, 3);
    await expect(leaderField(page, 'Lab')).toHaveValue('East Wing');
    await pressStart(page);

    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1].actors.map(a => a.unit)).toEqual([undefined, undefined, 'East Wing']);
  });

  test('units named on Run are there when Run opens again from another tab, and after a fresh load', async ({ page }) => {
    const bodies = await captureSetup(page);
    await page.goto('/sim?tab=quickstart');
    await writeOwnLeaders(page, 3);
    await openLeaderForm(page, 1);
    await leaderField(page, 'Lab').fill('East Wing');
    await openLeaderForm(page, 3);
    await leaderField(page, 'Lab').fill('West Wing');
    await openTab(page, 'settings');
    await openRunTab(page);
    await pressStart(page);
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].actors.map(a => a.unit)).toEqual(['East Wing', undefined, 'West Wing']);
    await expect(page).toHaveURL(/[?&]tab=sim\b/);

    const release = await holdScenario(page);
    await page.goto('/sim?tab=quickstart&size=3');
    await expect(page.getByTestId('leaders')).toHaveAttribute('data-loading');
    release();
    await openLeaderForm(page, 1);
    await expect(leaderField(page, 'Lab')).toHaveValue('East Wing');
    await pressStart(page);

    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1].actors.map(a => a.unit)).toEqual(['East Wing', undefined, 'West Wing']);
  });

  test("a finished run's Run again waits for GET /scenario", async ({ page }) => {
    const bodies = await captureSetup(page);
    // The server's event stream replays a finished run, and the last launch on
    // this device was Atlas Lab's. Until the scenario answers, the page holds
    // the Mars fallback and would say it has no launch to run again.
    await page.route('**/events', route => route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
      body: 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\n',
    }));
    await page.addInitScript(() => {
      localStorage.setItem('paracosm:lastLaunchConfig', JSON.stringify({
        scenarioId: 'atlas-lab',
        seed: 7,
        actors: [{ name: 'Marcus Reinhardt' }, { name: 'Priya Kapoor' }],
      }));
    });
    const release = await holdScenario(page);
    await page.goto('/sim?tab=sim');
    const runAgain = await againItem(page);

    await expect(runAgain).toBeDisabled();
    await expect(runAgain).toHaveText(/Loading scenario/);

    release();
    await expect(runAgain).toBeEnabled();
    await expect(runAgain).toHaveText(/Run again/);
    await runAgain.click();

    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].scenarioId).toBe('atlas-lab');
    expect(bodies[0].seed).toBe(8);
  });

  test('a failed GET /scenario keeps Start waiting, and the page tries again', async ({ page }) => {
    let answered = 0;
    let release = () => {};
    const released = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/scenario', async route => {
      answered += 1;
      if (answered === 1) {
        await route.fulfill({ status: 500, body: 'unavailable' });
        return;
      }
      await released;
      await route.continue();
    });
    const failed = page.waitForResponse(r => r.url().endsWith('/scenario') && r.status() === 500);
    await page.goto('/sim?tab=sim');
    await failed;
    await openRunTab(page);

    await expect(startKey(page)).toBeDisabled();
    await expect.poll(() => answered, { timeout: 15_000 }).toBeGreaterThan(1);
    await expect(startKey(page)).toBeDisabled();

    release();
    await expect(startKey(page)).toBeEnabled();
  });

  test('a run an earlier page left waiting across a reload starts nothing', async ({ page }) => {
    const bodies = await captureSetup(page);
    // Pages before the scenario list stashed a run here and started it after the reload.
    await page.addInitScript(() => {
      if (sessionStorage.getItem('e2e:seeded')) return;
      sessionStorage.setItem('e2e:seeded', '1');
      sessionStorage.setItem('paracosm:catalogPendingRun', JSON.stringify({ scenarioId: 'atlas-lab', actorCount: 2, ts: Date.now() }));
    });
    await page.goto('/sim?tab=quickstart');
    await expect(page.getByRole('heading', { level: 1, name: 'Atlas Lab', exact: true })).toBeVisible();
    await expect(startKey(page)).toBeEnabled();
    await page.waitForTimeout(1_000);
    expect(bodies).toHaveLength(0);
  });

  test('a scenario chosen in the dropdown whose switch answer is lost keeps the scenario and runs nothing', async ({ page }) => {
    const bodies = await captureSetup(page);
    // The switch's answer never reaches the page, so no cookie is set.
    await page.route('**/scenario/switch', route => route.abort());
    await page.goto('/sim?tab=quickstart');
    const picker = page.getByTestId('scenario-picker');
    await expect(picker).toHaveAttribute('data-choices', 'many');
    await picker.getByRole('button', { name: /^Scenario: / }).click();
    await picker.getByRole('listbox', { name: 'Scenarios' }).getByRole('option', { name: 'Deep Ocean Station', exact: true }).click();
    await expect(picker.getByTestId('scenario-choice-state').getByRole('status')).toHaveText('Deep Ocean Station did not load.');

    // The reload finds the page's own pick, Atlas Lab, and runs nothing.
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Atlas Lab', exact: true })).toBeVisible();
    await expect(startKey(page)).toBeEnabled();
    await page.waitForTimeout(1_000);
    expect(bodies).toHaveLength(0);
  });
});
