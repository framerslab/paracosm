/**
 * What a visitor chooses in Settings holds from the moment it is chosen: the
 * provider, the cost profile, a role's model changed by hand and web search.
 * Run's Start, Run again, a launch from Settings, the leaders a run writes and
 * a brief's compile all take it, with no launch from Settings first. A run is
 * sent the profile and only the roles changed by hand, so Economy and Quality
 * change its models, and a free run is sent none of it.
 *
 * Runs on the hosted demo's server (port 3470) with made-up keys, and on the
 * dashboard on this computer (port 3456) for a model on Ollama and for a
 * browser that stores nothing. Each request that would start a run, write
 * leaders or compile a brief is held here and answered 503, so nothing reaches
 * a model and no free run is spent. The models expected are worked out from the
 * server's own tables, so these checks hold when a model changes.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEFAULT_MODELS } from '../../src/cli/sim-config.js';
import { resolveEconomicsProfile, type SimulationEconomicsProfileId } from '../../src/runtime/economics/economics-profile.js';
import { MODEL_PRICING } from '../../src/runtime/economics/pricing.js';
import { measureReadability } from '../support/first-screen-measure.js';
import { openTab } from '../support/frame.js';
import { againItem } from '../support/run-again.js';
import {
  answerConsent, chooseCost, expectCost, keyButton, keyGroup, keyRow, modelGroup, openRunForm, removeKey, runStatus, saveKey, searchGroup, searchSwitch,
  useForRuns, type KeyName,
} from '../support/settings.js';
import { openRunTab, pressStart } from '../support/start-run.js';

const HOSTED = 'http://127.0.0.1:3470';
const LOCAL = 'http://127.0.0.1:3456';
const CHOICE = 'paracosm:modelChoice';
const LAST_LAUNCH = 'paracosm:lastLaunchConfig';
const ROLES = ['departments', 'commander', 'director', 'judge', 'agentReactions'] as const;

type Provider = 'openai' | 'anthropic';
type Role = (typeof ROLES)[number];
type Models = Record<Role, string>;
type Body = Record<string, unknown>;

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the fixture servers.');

/** The models the server runs the roles on under a profile, with the roles a request names. */
const served = (provider: Provider, profileId: SimulationEconomicsProfileId, named: Partial<Models> = {}): Models =>
  resolveEconomicsProfile({ profileId, provider, baseModels: DEFAULT_MODELS[provider]!, overrides: named }).models as Models;

const role = (page: Page, name: Role): Locator => page.locator(`#model-${name}`);
const row = (page: Page, name: Role): Locator => page.locator(`[data-tier="${name}"]`);
/** Every role that says it was changed by hand. */
const changed = (page: Page): Locator => modelGroup(page).getByText('Changed', { exact: true });
/** The provider the runs go to, marked in its own row. */
const inUse = (page: Page, name: 'openai' | 'anthropic'): Locator => keyRow(page, name).getByText('In use', { exact: true });
/** The sentence under Web search: what it does, or what keeps a run from searching. */
const why = (page: Page): Locator => searchGroup(page).locator('p').first();

/** The five roles read these models. */
async function expectModels(page: Page, models: Models): Promise<void> {
  for (const name of ROLES) await expect(role(page, name), name).toHaveValue(models[name]);
}

async function openSettings(page: Page, keys: Partial<Record<KeyName, string>> = {}, server = HOSTED): Promise<void> {
  await page.goto(`${server}/sim?tab=settings`);
  if (server === HOSTED) await answerConsent(page);
  for (const [name, value] of Object.entries(keys)) await saveKey(page, name as KeyName, value);
}

/** Holds every POST to `path` and keeps its body: nothing is started, written or compiled. */
async function hold(page: Page, path: string): Promise<Body[]> {
  const bodies: Body[] = [];
  await page.route(`**${path}`, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    bodies.push(route.request().postDataJSON() as Body);
    await route.fulfill({ status: 503, json: { error: 'The test holds this request.' } });
  });
  return bodies;
}

/** The one body `act` posts. */
async function posted(bodies: Body[], act: () => Promise<void>): Promise<Body> {
  const before = bodies.length;
  await act();
  await expect.poll(() => bodies.length).toBe(before + 1);
  return bodies[before];
}

const start = (page: Page, runs: Body[]): Promise<Body> => posted(runs, () => pressStart(page));

const launch = (page: Page, runs: Body[]): Promise<Body> => posted(runs, async () => {
  await openTab(page, 'settings');
  await (await openRunForm(page)).click();
});

/** Saves values in the browser before its first page load, as an earlier visit left them. */
async function leftFromBefore(page: Page, values: Record<string, unknown>): Promise<void> {
  await page.addInitScript(saved => {
    if (sessionStorage.getItem('e2e:seeded')) return;
    sessionStorage.setItem('e2e:seeded', '1');
    for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, JSON.stringify(value));
  }, values);
}

test('a cost profile chosen in Settings and never launched is the one Start posts, with no model named', async ({ page }) => {
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai' });
  await expectCost(page, 'balanced');
  await expectModels(page, served('openai', 'balanced'));

  await chooseCost(page, 'economy');
  await expectModels(page, served('openai', 'economy'));
  // Every model on offer stands with the two prices a run is billed at.
  for (const option of await role(page, 'judge').locator('option').all()) {
    const rate = MODEL_PRICING[await option.getAttribute('value') ?? ''];
    const shown = (await option.textContent())?.match(/\$([\d.]+) in, \$([\d.]+) out/);
    expect([Number(shown?.[1]), Number(shown?.[2])]).toEqual([rate.input, rate.output]);
  }

  const run = await start(page, runs);
  expect(run).toMatchObject({ apiKey: 'fixture-openai', provider: 'openai', economics: { profileId: 'economy' } });
  expect(run).not.toHaveProperty('models');

  // A launch from Settings sends the same, so the server runs the profile's own models there too.
  const launched = await launch(page, runs);
  expect(launched).toMatchObject({ provider: 'openai', economics: { profileId: 'economy' } });
  expect(launched).not.toHaveProperty('models');
});

test('a role changed by hand says so, is the only model posted, and goes back with Put back', async ({ page }) => {
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai' });
  const own = served('openai', 'balanced');
  const judge = own.departments;
  expect(judge, 'a model the judge does not run on by itself').not.toBe(own.judge);

  await role(page, 'judge').selectOption(judge);
  await expect(changed(page)).toHaveCount(1);
  await expect(row(page, 'judge').getByText('Changed', { exact: true })).toBeVisible();
  await expectModels(page, { ...own, judge });
  expect((await start(page, runs)).models).toEqual({ judge });

  // Quality moves the other four and leaves the judge where it was put.
  await openTab(page, 'settings');
  await chooseCost(page, 'quality');
  await expectModels(page, { ...served('openai', 'quality'), judge });
  await expect(changed(page)).toHaveCount(1);

  // Another tab and back, then a reload: the same choice and the same change.
  await openTab(page, 'quickstart');
  await openTab(page, 'settings');
  await expectModels(page, { ...served('openai', 'quality'), judge });
  await page.reload();
  await expectCost(page, 'quality');
  await expectModels(page, { ...served('openai', 'quality'), judge });
  const both = await launch(page, runs);
  expect(both).toMatchObject({ economics: { profileId: 'quality' }, models: { judge } });
  expect(Object.keys(both.models as object)).toEqual(['judge']);

  // Put back gives the role the profile's own model, and the focus to its list.
  await chooseCost(page, 'economy');
  await expectModels(page, { ...served('openai', 'economy'), judge });
  await row(page, 'judge').getByRole('button', { name: 'Put back Judge', exact: true }).press('Enter');
  await expect(role(page, 'judge')).toBeFocused();
  await expect(changed(page)).toHaveCount(0);
  await expectModels(page, served('openai', 'economy'));
  expect(await start(page, runs)).not.toHaveProperty('models');
});

test('the commander’s model takes the event director with it, as the server does, until the director has one of its own', async ({ page }) => {
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai' });
  const own = served('openai', 'balanced');
  const commander = own.agentReactions;
  expect([own.commander, own.director]).not.toContain(commander);

  await role(page, 'commander').selectOption(commander);
  await expectModels(page, served('openai', 'balanced', { commander }));
  await expect(role(page, 'director')).toHaveValue(commander);
  await expect(row(page, 'director')).toContainText('Runs on the Leaders’ model');
  await expect(changed(page)).toHaveCount(1);
  expect((await start(page, runs)).models).toEqual({ commander });

  await openTab(page, 'settings');
  await role(page, 'director').selectOption(own.director);
  await expectModels(page, { ...own, commander });
  await expect(changed(page)).toHaveCount(2);
  expect((await start(page, runs)).models).toEqual({ commander, director: own.director });
});

test('each provider keeps its own changed roles, and a run is sent only those of the provider it goes to', async ({ page }) => {
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai', anthropic: 'fixture-anthropic' });
  const judge = served('openai', 'balanced').departments;
  await role(page, 'judge').selectOption(judge);

  // The second key left the runs where they were.
  await expect(inUse(page, 'openai')).toBeVisible();
  await useForRuns(page, 'anthropic');
  await expectModels(page, served('anthropic', 'balanced'));
  await expect(changed(page)).toHaveCount(0);
  const onAnthropic = await start(page, runs);
  expect(onAnthropic).toMatchObject({ provider: 'anthropic', apiKey: 'fixture-openai', anthropicKey: 'fixture-anthropic' });
  expect(onAnthropic).not.toHaveProperty('models');
  await expect(page.getByTestId('notice-pays')).toContainText('This run uses your Anthropic API key');

  await openTab(page, 'settings');
  await expect(inUse(page, 'anthropic')).toBeVisible();
  await useForRuns(page, 'openai');
  await expectModels(page, { ...served('openai', 'balanced'), judge });
  expect(await start(page, runs)).toMatchObject({ provider: 'openai', models: { judge } });

  // With one key left the run goes to that key's provider, and Settings shows that provider and its models.
  await openTab(page, 'settings');
  await removeKey(page, 'openai');
  await expect(inUse(page, 'anthropic')).toBeVisible();
  await expect(page.getByRole('button', { name: /for runs$/ })).toHaveCount(0);
  await expectModels(page, served('anthropic', 'balanced'));
  const onOneKey = await start(page, runs);
  expect(onOneKey).toMatchObject({ provider: 'anthropic', anthropicKey: 'fixture-anthropic' });
  expect(onOneKey).not.toHaveProperty('models');
});

test('the leaders a run writes and a brief’s compile go to the provider chosen', async ({ page }) => {
  await hold(page, '/setup');
  const leaders = await hold(page, '/api/quickstart/generate-actors');
  const compiles = await hold(page, '/api/quickstart/compile-from-seed');
  await openSettings(page, { openai: 'fixture-openai', anthropic: 'fixture-anthropic' });
  await useForRuns(page, 'anthropic');
  const chosen = { provider: 'anthropic', apiKey: 'fixture-openai', anthropicKey: 'fixture-anthropic' };

  await page.goto(`${HOSTED}/sim?size=3`);
  expect(await start(page, leaders)).toMatchObject({ ...chosen, count: 3 });

  expect(await compile(page, compiles)).toMatchObject(chosen);
});

/** Writes a brief on the Run tab and compiles it. */
const compile = (page: Page, compiles: Body[]): Promise<Body> => posted(compiles, async () => {
  await openRunTab(page);
  const builder = page.getByTestId('write-your-own');
  await builder.getByRole('textbox', { name: 'Brief', exact: true })
    .fill('A coastal research station must repair its breakwater before the next storm or move its fuel depot inland. '.repeat(3));
  await builder.getByRole('button', { name: 'Compile', exact: true }).click();
});

test('a saved model the provider does not offer falls back to the profile’s own, and the role says so', async ({ page }) => {
  await leftFromBefore(page, { [CHOICE]: { byProvider: { openai: { roles: { judge: 'gpt-4o' } } } } });
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai' });
  const own = served('openai', 'balanced');
  await expectModels(page, own);
  await expect(row(page, 'judge')).toContainText(`gpt-4o is not offered here. This role uses ${own.judge}.`);
  await expect(changed(page)).toHaveCount(0);
  expect(await start(page, runs)).not.toHaveProperty('models');
});

test('a choice saved before Settings kept more than the provider is still read', async ({ page }) => {
  await leftFromBefore(page, { [CHOICE]: { provider: 'anthropic' } });
  const runs = await hold(page, '/setup');
  await openSettings(page, { anthropic: 'fixture-anthropic', openai: 'fixture-openai' });
  await expect(inUse(page, 'anthropic')).toBeVisible();
  await expectModels(page, served('anthropic', 'balanced'));
  expect(await start(page, runs)).toMatchObject({ provider: 'anthropic' });
});

test('web search is posted as on only where a run can search, and the choice comes back when it can', async ({ page }) => {
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai' });
  await expect(searchSwitch(page)).toHaveCount(0);
  await expect(why(page)).toHaveText('Departments look up sources on the web while a run plays. It needs a Serper, Tavily or Firecrawl key.');

  // The first key a run can search with turns the search on, and the row says so.
  await saveKey(page, 'serper', 'fixture-serper');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'true');
  await expect(keyRow(page, 'serper').getByRole('status')).toHaveText('Serper key saved in this tab. Web search is on for your next run.');
  await expect(why(page)).toContainText('Your search service bills you for them.');
  expect(await start(page, runs)).toMatchObject({ liveSearch: true, serperKey: 'fixture-serper' });

  // Deterministic first never searches, and the switch says why it is still; with Balanced the choice is back.
  await openTab(page, 'settings');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'true');
  await chooseCost(page, 'deterministic_first');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'false');
  await expect(searchSwitch(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(searchSwitch(page)).toHaveAccessibleDescription('Deterministic first never searches.');
  await searchSwitch(page).press('Space');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'false');
  expect(await start(page, runs)).toMatchObject({ liveSearch: false, economics: { profileId: 'deterministic_first' } });
  await openTab(page, 'settings');
  await chooseCost(page, 'balanced');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'true');

  // Turned off by hand, a run is told not to search.
  await searchSwitch(page).press('Space');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'false');
  expect(await start(page, runs)).toMatchObject({ liveSearch: false });
  await openTab(page, 'settings');
  await searchSwitch(page).click();
  expect(await start(page, runs)).toMatchObject({ liveSearch: true });

  // The key taken away: nothing can search, so the run is not told to, and the button is back in the switch's place.
  await openTab(page, 'settings');
  await removeKey(page, 'serper');
  await expect(searchSwitch(page)).toHaveCount(0);
  await expect(searchGroup(page).getByRole('button', { name: 'Add a search key', exact: true })).toBeFocused();
  expect(await start(page, runs)).toMatchObject({ liveSearch: false });
  await openTab(page, 'settings');
  await saveKey(page, 'serper', 'fixture-serper');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'true');
});

test('a free run is sent none of the choices', async ({ page }) => {
  await leftFromBefore(page, { [CHOICE]: {
    provider: 'anthropic', profileId: 'quality', webSearch: true,
    byProvider: { openai: { roles: { judge: DEFAULT_MODELS.openai!.departments } } },
  } });
  const runs = await hold(page, '/setup');
  await openSettings(page);
  // The models of a free run are the host's: words with no price, and nothing to choose.
  await expect(runStatus(page)).toHaveText('Free runs use our key');
  await expect(modelGroup(page)).toContainText('Free runs use these. Add a key to choose.');
  await expect(modelGroup(page).locator('select, button')).toHaveCount(0);
  await expect(modelGroup(page)).not.toContainText('$');
  const free = served('openai', 'economy');
  for (const name of ROLES) await expect(row(page, name), name).toContainText(free[name]);
  await expect(searchSwitch(page)).toHaveCount(0);
  await expect(why(page)).toHaveText('Free runs use the scenario’s own sources.');
  await expect(searchGroup(page).getByRole('button')).toHaveCount(0);

  const choices = ['provider', 'baseUrl', 'models', 'economics', 'liveSearch'];
  for (const run of [await start(page, runs), await launch(page, runs)]) {
    expect(Object.keys(run).filter(field => choices.includes(field))).toEqual([]);
  }
  // A key brings the choices back.
  await saveKey(page, 'openai', 'fixture-openai');
  await expectCost(page, 'quality');
  await expect(changed(page)).toHaveCount(1);
});

test('Run again takes the choices made since the last launch', async ({ page }) => {
  await leftFromBefore(page, { [LAST_LAUNCH]: {
    scenarioId: 'mars-genesis', provider: 'openai', economics: { profileId: 'balanced' }, liveSearch: false,
    turns: 4, seed: 7, actors: [{ name: 'Aria Chen' }, { name: 'Dietrich Voss' }],
  } });
  // A finished run, so the run actions menu offers Run again.
  await page.route('**/events', route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\n',
  }));
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai' });
  const judge = served('openai', 'economy').departments;
  await chooseCost(page, 'economy');
  await role(page, 'judge').selectOption(judge);

  await page.goto(`${HOSTED}/sim?tab=sim`);
  const run = await posted(runs, async () => { await (await againItem(page)).click(); });
  expect(run).toMatchObject({
    scenarioId: 'mars-genesis', turns: 4, seed: 8, apiKey: 'fixture-openai',
    provider: 'openai', economics: { profileId: 'economy' }, models: { judge },
  });
  expect(Object.keys(run.models as object)).toEqual(['judge']);
});

test('Run again waits until the server has said which keys it holds, then posts web search on the server’s own key', async ({ page }) => {
  await leftFromBefore(page, { [LAST_LAUNCH]: {
    scenarioId: 'mars-genesis', provider: 'openai', economics: { profileId: 'balanced' }, liveSearch: true,
    turns: 4, seed: 7, actors: [{ name: 'Aria Chen' }, { name: 'Dietrich Voss' }],
  } });
  await page.route('**/events', route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body: 'event: connected\ndata: {}\n\nevent: complete\ndata: {}\n\n',
  }));
  // Every read of the server's settings fails until `answers`; then it holds a search key of its own.
  let answers = false;
  await page.route('**/admin-config', async route => {
    if (!answers) return route.abort('failed');
    const response = await route.fetch();
    const body = await response.json() as { keys: Record<string, boolean> };
    await route.fulfill({ response, json: { ...body, keys: { ...body.keys, openai: true, serper: true } } });
  });
  const runs = await hold(page, '/setup');
  await page.goto(`${LOCAL}/sim?tab=sim`);
  const again = await againItem(page);
  await expect(again).toBeDisabled();
  await expect(again).toContainText('The server’s settings could not be read. Asking again…');

  // No reload: the page asks by itself, and the item can be pressed.
  answers = true;
  await expect(again).toBeEnabled({ timeout: 30_000 });
  const run = await posted(runs, () => again.click());
  expect(run).toMatchObject({ scenarioId: 'mars-genesis', seed: 8, provider: 'openai', liveSearch: true });
});

test('where the browser stores nothing, the page itself keeps the key and the choices', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, {
        configurable: true,
        get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
      });
    }
  });
  const runs = await hold(page, '/setup');
  const compiles = await hold(page, '/api/quickstart/compile-from-seed');
  await openSettings(page, { openai: 'fixture-openai' }, LOCAL);
  const judge = served('openai', 'economy').departments;
  await chooseCost(page, 'economy');
  await role(page, 'judge').selectOption(judge);

  expect(await start(page, runs)).toMatchObject({ apiKey: 'fixture-openai', economics: { profileId: 'economy' }, models: { judge } });
  expect(await compile(page, compiles)).toMatchObject({ apiKey: 'fixture-openai' });
  await openTab(page, 'settings');
  await keyButton(page, 'Show', 'openai').click();
  await expect(keyRow(page, 'openai')).toContainText('fixture-openai');
  await expect(keyGroup(page)).toContainText('This browser could not store your key, so this page keeps it until it reloads.');
  await expectCost(page, 'economy');
  await expectModels(page, { ...served('openai', 'economy'), judge });
});

test('a model on this computer keeps its name and address through a change of provider, and takes the address in its short form', async ({ page }) => {
  const runs = await hold(page, '/setup');
  await openSettings(page, { openai: 'fixture-openai' }, LOCAL);
  const ollama = page.getByRole('group', { name: 'Ollama (this computer)', exact: true });
  const toOllama = ollama.getByRole('button', { name: 'Use Ollama for runs', exact: true });
  await toOllama.click();
  await page.locator('#provider-model-input').fill('qwen2.5:7b');
  const address = page.locator('#provider-base-url-input');
  await address.fill('not an address');
  await address.blur();
  await expect(ollama.getByRole('alert')).toHaveText('Write it as http://localhost:11434.');
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await address.fill('localhost:11434');
  await address.blur();
  await expect(address).toHaveValue('http://localhost:11434');
  await expect(ollama.getByRole('alert')).toHaveCount(0);

  await useForRuns(page, 'openai');
  await expectModels(page, served('openai', 'balanced'));
  await toOllama.click();
  await expect(page.locator('#provider-model-input')).toHaveValue('qwen2.5:7b');
  await expect(address).toHaveValue('http://localhost:11434');

  const run = await start(page, runs);
  expect(run).toMatchObject({ provider: 'ollama', baseUrl: 'http://localhost:11434' });
  expect(new Set(Object.values(run.models as Models))).toEqual(new Set(['qwen2.5:7b']));
  expect(run).not.toHaveProperty('apiKey');
});

for (const width of [320, 390, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test(`the roles and a changed one read at ${width} px in the ${look} look`, async ({ page }) => {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
      await openSettings(page, { openai: 'fixture-openai' });
      await role(page, 'judge').selectOption(served('openai', 'balanced').departments);
      await expect(page.locator('html')).toHaveCSS('color-scheme', look);

      expect(await measureReadability(page, '[data-testid="settings-model-group"]')).toEqual([]);
      const putBack = row(page, 'judge').getByRole('button', { name: 'Put back Judge', exact: true });
      for (const control of [putBack, ...ROLES.map(name => role(page, name))]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      // The role's name, its mark and Put back stand on one row, inside the page.
      const [name, mark, back] = await Promise.all([
        row(page, 'judge').getByText('Judge', { exact: true }).boundingBox(), changed(page).boundingBox(), putBack.boundingBox(),
      ]);
      expect(Math.max(name!.y, mark!.y, back!.y)).toBeLessThan(Math.min(...[name!, mark!, back!].map(box => box.y + box.height)));
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const note of [why(page), page.locator('#economics-note')]) {
        expect(await note.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(15);
      }
      await modelGroup(page).evaluate(el => el.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: `test-pictures/settings-choices-hold/models-${width}-${look}.png`, animations: 'disabled' });
    });
  }
}
