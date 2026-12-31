/**
 * Settings' own screen, on the hosted demo and on a dashboard someone runs
 * themselves: whose key the runs use and the way back to Run at the end of
 * its tab row; a row a provider for the keys a visitor gives; the four cost
 * choices with the model of each role, its two prices and what it cost in
 * the run on screen; and web search and its keys.
 *
 * What it holds the screen to:
 * - Each state says what is true of it, with the server's own figures: no
 *   key, no free run left, one key, two, a key its provider refused, a key
 *   being taken away, settings that did not load, and no connection.
 * - What the browser keeps and the admin token are rows of their own
 *   (settings-stored-data.spec.ts).
 * - The amounts are the ones Reports breaks the run down by, the verdict's
 *   call among them, each with a bar as long as its share of the dearest.
 * - At 320, 390, 600, 768, 1,100 and 1,440 px in both looks every word is
 *   15 px or more (18 px for a sentence) at 7 to 1 or better (12 to 1), each
 *   row of keys is one row, each control is 44 px tall, nothing scrolls
 *   sideways, and the automated WCAG 2.2 A and AA check finds nothing.
 * - Two columns stand from 1,100 px, where the whole tab fits a 1,440 by 900
 *   window, and one column below that.
 * - It starts no run: its last line links to Run, where one is set, and to
 *   Studio, where scenario files are edited.
 * - The keyboard alone does all of it, with the focused control in view and
 *   under neither the tab row nor the consent bar.
 * - Text at 200 per cent turns the table into the phone's blocks and cuts
 *   nothing.
 *
 * Runs on the hosted demo's server (port 3470) and the dashboard on this
 * computer (port 3456) with made-up keys. The run on screen is a feed the
 * spec writes, with made-up amounts; no request here reaches a model.
 *
 * With SETTINGS_PICTURES set to `before` or `after` the last test pictures
 * the tab as it opens, and its Stored data in view, on a server that takes
 * admin writes at 390 and 1,440 px in both looks, for a pull request:
 * .github/workflows/settings-pictures.yml runs it on the base and the head.
 * It reads nothing of the layout, so an older Settings is pictured too.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { credentialFingerprint } from '../../src/engine/provider/credentials.js';
import { DEFAULT_MODELS } from '../../src/runtime/economics/default-models.js';
import { resolveEconomicsProfile, resolveVerdictModel, type SimulationEconomicsProfileId } from '../../src/runtime/economics/economics-profile.js';
import { MODEL_PRICING } from '../../src/runtime/economics/pricing.js';
import { axeFindings, measureReadability, rowsOnOneRow } from '../support/first-screen-measure.js';
import { boxesOf, holdReads, withoutBootAnswers } from '../support/boot-answers.js';
import { openTab, scaleText, SERVERS } from '../support/frame.js';
import { frameCount, openHeldFeed } from '../support/held-feed.js';
import { measureTargets, settle, spacingFaults } from '../support/readability.js';
import { frame, sim } from '../support/run-frames.js';
import {
  answerConsent, chooseCost, clearRunOnScreen, KEY_LABELS, keyButton, keyField, keyGroup, keyRow, modelGroup, removeKey, runStatus, saveKey,
  searchGroup, searchSwitch, SETTINGS_SCREEN, storedLine, storedRow, useForRuns, type KeyName,
} from '../support/settings.js';
import { watchPairVerdict } from '../support/watch-pair-frames.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the fixture servers.');
test.use({ baseURL: SERVERS.demo, locale: 'en-US', timezoneId: 'America/Los_Angeles' });

const LOOKS = ['light', 'dark'] as const;
type Look = (typeof LOOKS)[number];
const WIDTHS = [320, 390, 600, 768, 1100, 1440] as const;
const sizeAt = (width: number) => ({ width, height: width < 1100 ? 844 : 900 });
const PICTURES = 'test-pictures/settings-screen';

/** Made-up keys, none of them ever a real one. */
const KEYS: Readonly<Record<KeyName, string>> = {
  openai: 'sk-proj-made-up-for-a-test-w7Qd',
  anthropic: 'sk-ant-made-up-for-a-test-9kQ2',
  serper: 'made-up-search-key-for-a-test-4f1b',
  tavily: 'tvly-made-up-for-a-test-2c8e',
  firecrawl: 'fc-made-up-for-a-test-7d3a',
  cohere: 'made-up-rank-key-for-a-test-5b6c',
};
const MASK = '•'.repeat(12);

/* The run on screen. */

const LEADERS = ['Aria Chen', 'Dietrich Voss'];
/** Each role as Settings names it, as Reports' breakdown names its stage, and what it cost in the run, in USD. Made up. */
const ROLES = [
  { tier: 'departments', name: 'Departments', site: 'departments', stage: 'Department Analysis', usd: 0.1845, words: '$0.18' },
  { tier: 'commander', name: 'Leaders', site: 'commander', stage: 'Commander', usd: 0.0631, words: '$0.06' },
  { tier: 'director', name: 'Event director', site: 'director', stage: 'Event Director', usd: 0.0212, words: '$0.02' },
  { tier: 'judge', name: 'Judge', site: 'judge', stage: 'Forge Judge', usd: 0.0094, words: '$0.0094' },
  { tier: 'agentReactions', name: 'Reactions', site: 'reactions', stage: 'Agent Reactions', usd: 0.0048, words: '$0.0048' },
] as const;
const VERDICT = { usd: 0.0329, words: '$0.03' };
/** The leaders' calls and the verdict's: 0.283 and 0.0329. */
const TOTAL = '$0.32';
const TOTAL_WITHOUT_VERDICT = '$0.28';

const MODELS = DEFAULT_MODELS.openai!;
const resolved = (profileId: SimulationEconomicsProfileId) => resolveEconomicsProfile({ profileId, provider: 'openai', baseModels: MODELS });
const round4 = (usd: number): number => Math.round(usd * 10_000) / 10_000;

/** A finished pair as the feed plays it back: who paid, the models it ran on and what each stage cost each leader. */
function runFrames({ payer = 'own', verdictCost = VERDICT.usd }: { payer?: 'own' | 'host'; verdictCost?: number | null } = {}): string[] {
  const costOf = (leader: number) => {
    const parts = ROLES.map(({ site, usd }) => {
      const first = round4(usd * 0.6);
      return [site, { totalTokens: 9_000, totalCostUSD: leader === 0 ? first : round4(usd - first), calls: 4 }] as const;
    });
    return {
      totalTokens: 9_000 * parts.length, llmCalls: 4 * parts.length,
      totalCostUSD: round4(parts.reduce((sum, [, part]) => sum + part.totalCostUSD, 0)),
      breakdown: Object.fromEntries(parts),
    };
  };
  const verdictModel = resolveVerdictModel('openai', resolved('balanced'))!;
  return [
    frame('connected', {}),
    frame('active_scenario', {
      id: 'mars-genesis', name: 'Mars Genesis', runKey: 'settings-screen-run', forkedFrom: null, payer, leaders: 2, turns: 2, seed: 950,
      provenance: { aiGenerated: true, generator: 'paracosm', models: { ...MODELS } },
    }),
    frame('status', { phase: 'parallel', maxTurns: 2, actors: LEADERS.map(name => ({ name, archetype: 'The Engineer' })) }),
    ...[1, 2].flatMap(turn => LEADERS.flatMap((name, place) => [
      sim(name, 'turn_start', { turn, time: 2035 + turn, title: 'Landfall' }),
      sim(name, 'turn_done', { turn, time: 2035 + turn, metrics: { population: 30, morale: 0.8 }, ...(turn === 2 ? { _cost: costOf(place) } : {}) }),
    ])),
    frame('verdict', {
      ...watchPairVerdict(LEADERS), verdictModel,
      ...(verdictCost === null ? {} : { _cost: { totalTokens: 9_800, totalCostUSD: verdictCost, llmCalls: 1, breakdown: { verdict: { totalTokens: 9_800, totalCostUSD: verdictCost, calls: 1 } } } }),
    }),
    frame('complete', { timestamp: '2026-12-24T12:00:00.000Z' }),
    frame('replay_done', {}),
  ];
}

/* Opening the screen in a state. */

interface Opened {
  look?: Look;
  width?: number;
  keys?: readonly KeyName[];
  /** The provider the runs were sent to, chosen before. */
  provider?: string;
  webSearch?: boolean;
  /** The provider that refused its key. */
  refused?: 'openai' | 'anthropic';
  /** A finished run on screen, and what it is made of. */
  run?: Parameters<typeof runFrames>[0] | true;
  /** Lays fields over the server's own answers. */
  config?: Record<string, unknown>;
  rate?: Record<string, unknown>;
  server?: string;
  /** Leaves the consent bar standing. */
  consent?: boolean;
}

/** The feeds a test opened, the newest last, closed after it. */
const feeds: Array<Awaited<ReturnType<typeof openHeldFeed>>> = [];
test.afterEach(() => { for (const feed of feeds.splice(0)) feed.close(); });

/** Takes away the page's own line on a finished run, which stands over every tab until it is dismissed. */
async function dismissVerdictLine(page: Page): Promise<void> {
  const dismiss = page.getByRole('button', { name: 'Dismiss verdict banner', exact: true });
  await dismiss.waitFor({ timeout: 10_000 }).catch(() => undefined);
  if (await dismiss.isVisible()) await dismiss.click();
}

async function layOver(page: Page, path: string, fields: Record<string, unknown>): Promise<void> {
  await page.route(`**${path}`, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json() as object, ...fields } });
  });
}

async function openSettings(page: Page, {
  look = 'dark', width = 1440, keys = [], provider, webSearch, refused, run, config, rate, server = SERVERS.demo, consent = false,
}: Opened = {}): Promise<Locator> {
  await page.setViewportSize(sizeAt(width));
  await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
  await page.addInitScript(saved => {
    localStorage.setItem('paracosm-theme', saved.look);
    // Once a tab: what the test does to its keys after stands through a reload.
    if (sessionStorage.getItem('settings-fixture')) return;
    sessionStorage.setItem('settings-fixture', '1');
    if (saved.keys) sessionStorage.setItem('paracosm:keyOverrides', saved.keys);
    if (saved.refused) sessionStorage.setItem('paracosm:refusedKeys', saved.refused);
    if (saved.choice) localStorage.setItem('paracosm:modelChoice', saved.choice);
  }, {
    look,
    keys: keys.length ? JSON.stringify(Object.fromEntries(keys.map(name => [name, KEYS[name]]))) : null,
    refused: refused ? JSON.stringify({ [refused]: credentialFingerprint(KEYS[refused]) }) : null,
    choice: provider || webSearch !== undefined ? JSON.stringify({ ...(provider ? { provider } : {}), ...(webSearch === undefined ? {} : { webSearch }) }) : null,
  });
  if (config || rate) await withoutBootAnswers(page);
  if (config) await layOver(page, '/admin-config', config);
  if (rate) await layOver(page, '/rate-limit', rate);
  if (run) feeds.push(await openHeldFeed(page, runFrames(run === true ? {} : run)));
  await page.goto(`${server}/sim?tab=settings`);
  if (consent) await expect(page.getByRole('button', { name: 'Reject all', exact: true })).toBeVisible();
  else if (server !== SERVERS.dashboard) await answerConsent(page);
  const screen = page.locator(SETTINGS_SCREEN);
  await expect(screen).toBeVisible();
  await expect(runStatus(page)).toHaveText(/\S/);
  await expect(runStatus(page).locator('[aria-hidden="true"]')).toHaveCount(0);
  if (run) {
    await expect.poll(() => frameCount(page, 'replay_done')).toBeGreaterThan(0);
    await dismissVerdictLine(page);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return screen;
}

/** How far the document runs past the window's foot, in px: Settings scrolls inside itself, so it does not. */
const pastFoot = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);

const row = (page: Page, tier: string): Locator => page.locator(`[data-tier="${tier}"]`);
const link = (page: Page, name: RegExp): Locator => keyGroup(page).getByRole('link', { name });
const picture = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `${PICTURES}/${name}.png`, animations: 'disabled' });
const sideways = (page: Page): Promise<number> => page.locator(SETTINGS_SCREEN).evaluate(el => Math.max(
  el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth,
));

/* API keys. */

test('with no key: the free runs first, with the server’s own figures, a field a provider, and the models as words', async ({ page }) => {
  await openSettings(page);
  const { limit } = await (await page.request.get('/rate-limit')).json() as { limit: number };
  const { demoCaps } = await (await page.request.get('/admin-config')).json() as { demoCaps: { maxTurns: number; maxPopulation: number } };
  await expect(runStatus(page)).toHaveText('Free runs use our key');
  await expect(keyGroup(page)).toContainText(
    `You can try Paracosm with no key: ${limit === 1 ? '1 free run a day uses' : `${limit} free runs a day use`} ours, up to ${demoCaps.maxTurns} turns and ${demoCaps.maxPopulation} people each. A key of your own lifts both limits, and your provider bills you.`,
  );
  await expect(keyGroup(page)).not.toContainText('.env');
  for (const [name, keysAt] of [['openai', 'https://platform.openai.com/api-keys'], ['anthropic', 'https://platform.claude.com/keys/api-keys']] as const) {
    await expect(keyField(page, name)).toBeVisible();
    await expect(keyField(page, name)).toHaveAttribute('placeholder', `Paste your ${KEY_LABELS[name]} key`);
    const get = keyRow(page, name).getByRole('link', { name: `Get a key at ${KEY_LABELS[name]}, in a new tab`, exact: true });
    await expect(get).toHaveAttribute('href', keysAt);
    await expect(get).toHaveAttribute('target', '_blank');
  }
  // The hosted demo takes a visitor's key for two providers, and offers no other.
  await expect(page.getByText('Ollama (this computer)')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Another provider' })).toHaveCount(0);
  // With nothing saved, where a key goes stands open.
  await expect(page.getByTestId('visitor-key-notes')).toContainText('We send your key to our server for each run and chat you start.');
  await expect(link(page, /^Set a limit at OpenAI/)).toBeVisible();
  await expect(keyGroup(page).getByRole('button', { name: 'What happens to my key' })).toHaveCount(0);
  // The screen is one page heading and a heading a part.
  await expect(page.locator(SETTINGS_SCREEN).getByRole('heading', { level: 2 })).toHaveText(['API keys', 'Models and cost', 'Web search', 'Stored data']);
});

test('with no free run left the sentence says when they return, in the visitor’s own hour, and that a key starts one now', async ({ page }) => {
  // Four in the afternoon in Los Angeles, the next day's start in UTC.
  const resetAt = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1);
  const hour = await page.evaluate(at => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(at)), resetAt);
  await openSettings(page, { rate: { allowed: false, remaining: 0, resetAt, scope: 'address' } });
  await expect(runStatus(page)).toHaveText('No free run left today');
  await expect(keyGroup(page)).toContainText(`No free run is left today. They return at ${hour}. A key of your own starts a run now.`);
  // A key of one's own is not held by the day's count.
  await saveKey(page, 'openai', KEYS.openai);
  await expect(runStatus(page)).toHaveText('Runs use your OpenAI key');
  await expect(keyGroup(page)).toContainText('Your runs and chats use your own key, with no daily limit. Your provider bills you.');
});

test('a saved key is told by its last four characters, shown whole on a press, copied, and taken away after a question', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SERVERS.demo });
  await openSettings(page, { keys: ['openai'] });
  const openai = keyRow(page, 'openai');
  const markup = () => page.evaluate(() => document.documentElement.outerHTML);
  await expect(openai.getByText('In use', { exact: true })).toBeVisible();
  await expect(openai.getByText(`sk-${MASK}w7Qd`, { exact: true })).toBeVisible();
  await expect(openai).toContainText('OpenAI key ending in w7Qd');
  expect(await markup(), 'masked, the key is nowhere in the page').not.toContain(KEYS.openai);

  await keyButton(page, 'Show', 'openai').click();
  await expect(openai.getByText(KEYS.openai, { exact: true })).toBeVisible();
  await keyButton(page, 'Hide', 'openai').click();
  expect(await markup()).not.toContain(KEYS.openai);
  // Another tab hides a key left shown.
  await keyButton(page, 'Show', 'openai').click();
  await page.getByRole('tab', { name: 'Event log', exact: true }).click();
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(keyButton(page, 'Show', 'openai')).toBeVisible();
  expect(await markup()).not.toContain(KEYS.openai);

  await keyButton(page, 'Copy', 'openai').click();
  await expect(keyButton(page, 'Copied', 'openai')).toHaveText('Copied');
  await expect(openai.getByRole('status')).toHaveText('OpenAI key copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(KEYS.openai);
  await expect(keyButton(page, 'Copy', 'openai')).toHaveText('Copy');

  const asked: string[] = [];
  page.on('request', request => { if (new URL(request.url()).pathname === '/forget-keys') asked.push(request.method()); });
  await keyButton(page, 'Remove', 'openai').click();
  const question = page.getByRole('group', { name: 'Remove this OpenAI key? A run or a chat that uses it stops.', exact: true });
  await expect(question.getByRole('button', { name: 'Keep it', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(keyButton(page, 'Remove', 'openai')).toBeFocused();
  expect(asked).toEqual([]);

  await keyButton(page, 'Remove', 'openai').press('Enter');
  await question.getByRole('button', { name: 'Remove key', exact: true }).click();
  await expect(openai.getByRole('status')).toHaveText('Key removed. Free runs use our key again.');
  await expect(keyField(page, 'openai')).toBeFocused();
  await expect(keyField(page, 'openai')).toHaveValue('');
  expect(asked).toEqual(['POST']);
  expect(await page.evaluate(() => sessionStorage.getItem('paracosm:keyOverrides'))).toBeNull();
  await expect(runStatus(page)).toHaveText('Free runs use our key');
});

test('a browser that refuses the clipboard is told so, with the way to copy by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('Refused', 'NotAllowedError')) } });
    document.execCommand = () => false;
  });
  await openSettings(page, { keys: ['openai'] });
  await keyButton(page, 'Copy', 'openai').click();
  await expect(keyRow(page, 'openai').getByRole('status')).toHaveText('Not copied. Press Show and copy it by hand.');
});

test('a wrong key says why in its row, and what was typed stays', async ({ page }) => {
  await openSettings(page);
  for (const [typed, words] of [
    ['sk-...', 'This is a masked key. Paste the whole key.'],
    [`sk-${MASK}w7Qd`, 'This is a masked key. Paste the whole key.'],
    [KEYS.anthropic, 'This looks like an Anthropic key. Paste it under Anthropic.'],
  ]) {
    await keyField(page, 'openai').fill(typed);
    await keyButton(page, 'Save', 'openai').click();
    await expect(keyRow(page, 'openai').getByRole('alert')).toHaveText(words);
    await expect(keyField(page, 'openai')).toHaveValue(typed);
    await expect(keyField(page, 'openai')).toHaveAttribute('aria-invalid', 'true');
    await expect(keyField(page, 'openai')).toHaveAccessibleDescription(words);
  }
  expect(await page.evaluate(() => sessionStorage.getItem('paracosm:keyOverrides'))).toBeNull();
});

test('a second key leaves the runs where they were, Use for runs moves them, and taking the one in use away moves them back', async ({ page }) => {
  await openSettings(page, { keys: ['openai'] });
  await expect(keyRow(page, 'anthropic')).toContainText('Not added');
  await expect(page.getByRole('button', { name: 'Remove all keys' })).toHaveCount(0);
  await saveKey(page, 'anthropic', KEYS.anthropic);
  await expect(keyRow(page, 'anthropic').getByRole('status')).toHaveText('Anthropic key saved in this tab. Runs use your OpenAI key.');
  await expect(keyRow(page, 'openai').getByText('In use', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use OpenAI for runs' })).toHaveCount(0);

  await useForRuns(page, 'anthropic');
  // The words take the button's place and its focus, and the change is said once.
  await expect(keyRow(page, 'anthropic').getByText('In use', { exact: true })).toBeFocused();
  await expect(runStatus(page)).toContainText('Runs now use your Anthropic key.');
  await expect(page.getByRole('button', { name: 'Use OpenAI for runs', exact: true })).toBeVisible();
  await page.reload();
  await expect(runStatus(page)).toHaveText('Runs use your Anthropic key');

  await removeKey(page, 'anthropic');
  await expect(keyRow(page, 'openai').getByText('In use', { exact: true })).toBeVisible();
  await expect(keyRow(page, 'anthropic').getByRole('status')).toHaveText('Key removed. Runs use your OpenAI key.');
});

test('with no connection the status says so, rows work, and the server lets go of a key when the page is back online', async ({ page, context }) => {
  await openSettings(page, { keys: ['openai'] });
  await context.setOffline(true);
  await expect(runStatus(page)).toHaveText('You are offline');
  let asked = 0;
  page.on('request', request => { if (new URL(request.url()).pathname === '/forget-keys') asked += 1; });
  await removeKey(page, 'openai');
  await expect(keyRow(page, 'openai').getByRole('status')).toHaveText('You are offline. The server lets go of the key when you are back online.');
  expect(asked).toBe(0);
  await context.setOffline(false);
  await expect(keyRow(page, 'openai').getByRole('status')).toHaveText('Key removed. Free runs use our key again.');
  expect(asked).toBe(1);
});

test('settings that did not load say so where the status stands, and a key is saved all the same', async ({ page }) => {
  let failing = true;
  let asked = 0;
  await withoutBootAnswers(page);
  await page.route('**/admin-config', route => {
    asked += 1;
    return failing ? route.fulfill({ status: 503 }) : route.continue();
  });
  await page.goto('/sim?tab=settings');
  await answerConsent(page);
  await expect(runStatus(page)).toHaveText('This server’s settings did not load.');
  await saveKey(page, 'openai', KEYS.openai);
  await expect(runStatus(page)).toHaveText('Runs use your OpenAI key');
  await removeKey(page, 'openai');
  await expect(runStatus(page)).toHaveText('This server’s settings did not load.');
  const before = asked;
  await page.getByTestId('settings-tab-row').getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.poll(() => asked, 'Try again asks at once').toBeGreaterThan(before);
  failing = false;
  await expect(runStatus(page)).toHaveText('Free runs use our key', { timeout: 20_000 });
});

/** Where each part of the screen stands, whatever is in it yet. */
const PARTS = {
  tabs: '[data-testid="settings-tab-row"]',
  keys: '[data-testid="settings-key-group"]',
  field: '[data-key="openai"]',
  story: '[data-testid="visitor-key-notes"]',
  models: '[data-testid="settings-model-group"]',
  search: '[data-testid="settings-search"]',
  stored: '[data-testid="settings-stored-data"]',
  line: '[data-testid="settings-scenarios-line"]',
} as const;

for (const width of [390, 1440]) {
  for (const first of ['/admin-config', '/rate-limit'] as const) {
    test(`before the server has answered no line says whose key pays, and nothing moves when it does, ${width} px, ${first} first`, async ({ page }) => {
      const other = first === '/admin-config' ? '/rate-limit' : '/admin-config';
      await page.setViewportSize(sizeAt(width));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await withoutBootAnswers(page);
      await layOver(page, '/rate-limit', { allowed: true, remaining: 3, limit: 3 });
      const answerFirst = await holdReads(page, first);
      const answerOther = await holdReads(page, other);
      await page.goto('/sim?tab=settings');
      await answerConsent(page);
      const screen = page.locator(SETTINGS_SCREEN);
      await expect(screen.getByRole('heading', { level: 2 })).toHaveText(['API keys', 'Models and cost', 'Web search', 'Stored data']);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));

      /** The words of the screen that would name a payer, or a free run. */
      const says = /Runs use|Free runs?\b|free run|runs a day|your own key|this server’s|our server|did not load/i;
      const waits = async () => {
        await expect(screen).not.toContainText(says);
        await expect(runStatus(page)).toHaveText('');
        // What waits for nothing stands: the fields take a key, and the roles are named.
        await expect(keyField(page, 'openai')).toBeEditable();
        await expect(modelGroup(page)).toContainText('Departments');
      };
      await waits();
      const before = await boxesOf(page, PARTS);
      await picture(page, `waiting-${width}-${first.slice(1)}`);

      // One of the two answers: the screen waits for both, so it changes once.
      const heard = page.waitForResponse(response => new URL(response.url()).pathname === first);
      answerFirst();
      await heard;
      // Long enough for the page to draw what it heard.
      await page.waitForTimeout(200);
      await waits();
      expect(await boxesOf(page, PARTS)).toEqual(before);

      answerOther();
      await expect(runStatus(page)).toHaveText('Free runs use our key');
      await expect(keyGroup(page)).toContainText('You can try Paracosm with no key:');
      const after = await boxesOf(page, PARTS);
      for (const [name, box] of Object.entries(before)) {
        expect(box, `${name} stood before the answers`).not.toBeNull();
        for (const side of [0, 1, 2, 3] as const) {
          expect(Math.abs(after[name]![side] - box![side]), `${name}: ${JSON.stringify(box)} became ${JSON.stringify(after[name])}`).toBeLessThanOrEqual(1);
        }
      }
    });
  }
}

/* Models and cost. */

test('the panel shows what the run on screen cost, role by role, as Reports breaks it down, and clears with the run', async ({ page }) => {
  await openSettings(page, { keys: ['openai'], run: true });
  await expect(page.getByTestId('settings-run-cost')).toHaveText(`The run on screen cost ${TOTAL}`);
  const shown: Record<string, string> = {};
  for (const { tier, name, stage, words } of ROLES) {
    await expect(row(page, tier).getByRole('rowheader'), tier).toContainText(name);
    await expect(row(page, tier).getByRole('cell', { name: words, exact: true }), tier).toBeVisible();
    shown[stage] = words;
  }
  await expect(row(page, 'verdict').getByRole('cell', { name: VERDICT.words, exact: true })).toBeVisible();
  shown.Verdict = VERDICT.words;

  // The dearest role's bar runs the whole track, and each other's is its share of it.
  const bars = [...ROLES, { tier: 'verdict', usd: VERDICT.usd }];
  for (const { tier, usd } of bars) {
    const [track, bar] = await row(page, tier).getByTestId('cost-bar').evaluate(el => [el.getBoundingClientRect().width, el.firstElementChild!.getBoundingClientRect().width]);
    expect(Math.abs(bar - Math.max(2, track * (usd / ROLES[0].usd))), `${tier}: the bar's length`).toBeLessThanOrEqual(1);
  }

  await openTab(page, 'reports');
  const cost = page.locator('#report-details').getByRole('term').filter({ hasText: /^Cost$/ }).locator('..');
  await expect(cost).toContainText(TOTAL);
  await cost.getByRole('button', { name: 'Cost breakdown', exact: true }).click();
  const breakdown = page.getByRole('dialog', { name: 'Cost breakdown', exact: true });
  for (const [stage, words] of Object.entries(shown)) {
    await expect(breakdown.getByRole('row').filter({ hasText: stage }).getByRole('cell', { name: words, exact: true }), stage).toBeVisible();
  }
  await page.keyboard.press('Escape');

  // The run cleared from the page takes its amounts with it, and the server holds it no more.
  feeds.at(-1)!.replay(frame('connected', {}), frame('replay_done', {}));
  await page.route('**/clear', route => route.fulfill({ status: 200, json: { ok: true } }));
  await openTab(page, 'settings');
  await expect(storedLine(page, 'run-on-screen')).toHaveText('Mars Genesis, turn 2 of 2');
  await clearRunOnScreen(page);
  await expect(page.getByTestId('settings-run-cost')).toHaveCount(0);
  await expect(page.getByTestId('cost-bar')).toHaveCount(0);
  await expect(modelGroup(page).getByRole('columnheader')).toHaveText(['Role', 'Model', 'In', 'Out']);
});

test('a run judged before the verdict’s call was counted says so, and a run on the host’s keys shows no amount', async ({ browser }) => {
  for (const [run, total] of [[{ verdictCost: null }, TOTAL_WITHOUT_VERDICT], [{ payer: 'host' }, null]] as const) {
    const context = await browser.newContext({ baseURL: SERVERS.demo });
    try {
      const page = await context.newPage();
      await openSettings(page, { keys: ['openai'], run });
      if (total === null) {
        await expect(page.getByTestId('settings-run-cost')).toHaveCount(0);
        await expect(modelGroup(page).getByRole('columnheader', { name: 'Cost' })).toHaveCount(0);
      } else {
        await expect(page.getByTestId('settings-run-cost')).toHaveText(`The run on screen cost ${total}`);
        await expect(row(page, 'verdict').getByRole('cell', { name: 'not counted', exact: true })).toBeVisible();
        await expect(row(page, 'verdict').getByTestId('cost-bar')).toHaveCount(0);
      }
    } finally {
      await context.close();
    }
  }
});

test('a role put on another model says what the run on screen used, keeps that run’s cost, and goes back', async ({ page }) => {
  await openSettings(page, { keys: ['openai'], run: true });
  const other = MODELS.departments;
  expect(other, 'a model the judge did not run on').not.toBe(MODELS.judge);
  const foot = 'In and out in USD per 1M tokens';
  await expect(modelGroup(page).getByText(foot, { exact: true })).toBeVisible();

  const judge = row(page, 'judge');
  await modelGroup(page).getByRole('combobox', { name: 'Judge model', exact: true }).selectOption(other);
  await expect(judge.getByRole('rowheader')).toContainText('Changed');
  await expect(judge.getByRole('rowheader')).toContainText(`was ${MODELS.judge}`);
  await expect(modelGroup(page).getByText(/^was /)).toHaveCount(1);
  await expect(judge.getByRole('cell', { name: '$0.0094', exact: true })).toBeVisible();
  const rate = MODEL_PRICING[other];
  // The model's own cell lists the price too: the price's cell is the one that begins with it.
  await expect(judge.getByRole('cell', { name: new RegExp(`^\\$${rate.input.toFixed(2).replace('.', '\\.')}`) })).toBeVisible();
  await expect(modelGroup(page).getByText(`${foot}. A change holds from your next run.`, { exact: true })).toBeVisible();

  await judge.getByRole('button', { name: 'Put back Judge', exact: true }).click();
  await expect(modelGroup(page).getByText(/^was /)).toHaveCount(0);
  await expect(modelGroup(page).getByText(foot, { exact: true })).toBeVisible();
  await expect(modelGroup(page).getByRole('combobox', { name: 'Judge model', exact: true })).toBeFocused();
});

test('a cost choice says how many roles it moved, sets the verdict’s model, and puts no role on the dearest one', async ({ page }) => {
  await openSettings(page, { keys: ['openai'] });
  const verdictOf = (profileId: SimulationEconomicsProfileId) => resolveVerdictModel('openai', resolved(profileId));
  const said = modelGroup(page).getByRole('status');
  let was = resolved('balanced').models as Record<string, string>;
  for (const [choice, label] of [['quality', 'Quality'], ['economy', 'Economy'], ['balanced', 'Balanced']] as const) {
    await chooseCost(page, choice);
    const models = resolved(choice).models as Record<string, string>;
    const moved = ROLES.filter(({ tier }) => models[tier] !== was[tier]).length;
    await expect(said).toHaveText(`${label}: ${moved === 1 ? '1 role' : moved === 0 ? 'no role' : `${moved} roles`} changed.`);
    for (const { tier } of ROLES) await expect(page.locator(`#model-${tier}`), `${choice}: ${tier}`).toHaveValue(models[tier]);
    const verdict = verdictOf(choice)!;
    await expect(row(page, 'verdict')).toContainText(verdict);
    await expect(row(page, 'verdict').getByRole('cell', { name: `$${MODEL_PRICING[verdict].output.toFixed(2)}` })).toBeVisible();
    was = models;
  }
  const dearest = Object.entries(MODEL_PRICING).filter(([model]) => ROLES.some(({ tier }) => (resolved('quality').models as Record<string, string>)[tier] === model) || model === verdictOf('quality'))
    .sort(([, a], [, b]) => b.output - a.output)[0][0];
  expect((resolved('quality').models as Record<string, string>).departments, 'Quality writes tools on a model that is not the dearest').not.toBe(dearest);
  await chooseCost(page, 'deterministic_first');
  await expect(row(page, 'verdict').getByRole('cell', { name: 'No verdict', exact: true })).toBeVisible();
  await expect(modelGroup(page)).toContainText('No verdict and no web search, so two runs differ less.');
});

/* Web search. */

test('web search asks for a key, the first one turns it on, and a service with no key waits behind the button', async ({ page }) => {
  await openSettings(page, { keys: ['openai'] });
  const add = searchGroup(page).getByRole('button', { name: 'Add a search key', exact: true });
  await expect(add).toHaveAttribute('aria-expanded', 'false');
  await expect(searchGroup(page).locator('[data-key]')).toHaveCount(0);
  await add.click();
  // The services open under it, with the focus on the first one's way in.
  await expect(add).toHaveAttribute('aria-expanded', 'true');
  await expect(searchGroup(page).getByRole('heading', { level: 3 })).toHaveText(['Serper', 'Tavily', 'Firecrawl', 'Cohere']);
  await expect(keyButton(page, 'Add', 'serper')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(keyField(page, 'serper')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(keyButton(page, 'Add', 'serper')).toBeFocused();

  // Cohere ranks what the others find: with its key alone nothing can search.
  await saveKey(page, 'cohere', KEYS.cohere);
  await expect(searchSwitch(page)).toHaveCount(0);
  await expect(searchGroup(page)).toContainText('It needs a Serper, Tavily or Firecrawl key.');
  await saveKey(page, 'serper', KEYS.serper);
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'true');
  await expect(keyRow(page, 'serper').getByRole('status')).toHaveText('Serper key saved in this tab. Web search is on for your next run.');
  await expect(searchGroup(page).locator('[data-key]')).toHaveCount(2);
  await expect(searchGroup(page)).toContainText('Tavily and Firecrawl');
  await expect(add).toBeVisible();

  // Turned off by hand, another key leaves it off.
  await searchSwitch(page).click();
  await saveKey(page, 'tavily', KEYS.tavily);
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'false');
  await removeKey(page, 'tavily');
  await expect(add).toBeFocused();
  await expect(searchGroup(page).getByText('Key removed.', { exact: true })).toBeVisible();
});

/* A dashboard someone runs themselves. */

test('on a server of one’s own its keys are named as its own, and a key added here is used in their place', async ({ page }) => {
  await openSettings(page, { server: SERVERS.dashboard });
  await expect(runStatus(page)).toHaveText('No key, so runs cannot start');
  await expect(keyGroup(page)).toContainText('No key is set, so a run cannot start. Add a key here, or run a model on this computer.');
  await expect(page.getByTestId('visitor-key-notes')).toContainText('We send your key to this server for each run and chat you start.');
  await expect(page.getByTestId('visitor-key-notes')).not.toContainText('Or run Paracosm on your own computer');
  await expect(link(page, /^Run it yourself/)).toHaveCount(0);

  await layOver(page, '/admin-config', { keys: { openai: true, anthropic: false, serper: true, firecrawl: false, tavily: false, brave: false, cohere: false } });
  await page.reload();
  await expect(runStatus(page)).toHaveText('Runs use this server’s OpenAI key');
  await expect(keyGroup(page)).toContainText('This server reads keys from its .env file. A key you add here is used in this tab instead.');
  await expect(keyRow(page, 'openai')).toContainText('This server has one');
  await expect(keyRow(page, 'openai').getByText('In use', { exact: true })).toBeVisible();
  await expect(keyRow(page, 'anthropic')).toContainText('Not added');
  // Its search key lets a run search, and leaves the switch for the person to turn.
  await expect(keyRow(page, 'serper')).toContainText('This server has one');
  await expect(searchSwitch(page)).toHaveAttribute('aria-checked', 'false');

  await saveKey(page, 'openai', KEYS.openai);
  await expect(runStatus(page)).toHaveText('Runs use your OpenAI key');
  await removeKey(page, 'openai');
  await expect(keyRow(page, 'openai').getByRole('status')).toHaveText('Key removed. Runs use this server’s OpenAI key.');
  // Ollama in use, the server's own key is one press away.
  await page.getByRole('button', { name: 'Use Ollama for runs', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Use OpenAI for runs', exact: true })).toBeVisible();
  await picture(page, 'own-server-1440-dark');
});

/* The last line. */

test('the last line says where a run is set and where scenario files are edited, and links to both', async ({ page }) => {
  await openSettings(page, { keys: ['openai'], width: 390 });
  const line = page.getByTestId('settings-scenarios-line');
  await expect(line).toHaveText('The scenario, its leaders, the turns and the seed are set on Run. Scenario files are edited in Studio.');
  await expect(line.getByRole('link', { name: 'Studio', exact: true })).toHaveAttribute('href', '/sim?tab=studio');
  // Run opens in this page, with no page load.
  const documentStart = () => page.evaluate(() => performance.timeOrigin);
  const before = await documentStart();
  await line.getByRole('link', { name: 'Run', exact: true }).click();
  await expect(page).toHaveURL(/[?&]tab=quickstart(&|$)/);
  await expect(page.getByTestId('scenario-figures')).toBeVisible();
  expect(await documentStart()).toBe(before);
});

/* The keyboard. */

test('the keyboard alone does all of it, with each stop in view and under neither the tab row nor the consent bar', async ({ page }) => {
  for (const width of [1440, 390]) {
    await test.step(`${width} px`, async () => {
      await openSettings(page, { width, keys: ['openai'], consent: true });
      const start = page.getByRole('tab', { name: 'Settings', exact: true });
      await start.focus();
      await page.keyboard.press('ArrowRight');
      await expect(page.getByRole('tab', { name: 'Event log', exact: true })).toBeFocused();
      await expect(page).toHaveURL(/sub=log$/);
      await page.keyboard.press('Home');
      await expect(start).toBeFocused();
      const stops: string[] = [];
      for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press('Tab');
        const stop = await page.evaluate(() => {
          const at = document.activeElement as HTMLElement;
          if (!at || !at.closest('[data-testid="settings-screen"]')) return null;
          const box = at.getBoundingClientRect();
          const covered = [box.top + 2, box.bottom - 2].some(y => {
            const hit = document.elementFromPoint(box.left + box.width / 2, y);
            return hit === null || !(at.contains(hit) || hit.contains(at));
          });
          return { name: at.getAttribute('aria-label') ?? at.getAttribute('aria-labelledby') ?? at.textContent ?? '', covered };
        });
        if (stop === null) break;
        expect(stop.covered, `${stop.name} at ${width} px is in view`).toBe(false);
        stops.push(stop.name);
      }
      // The two tabs are one stop, and so are the four cost choices.
      const order = ['Back to Run', 'Show OpenAI key', 'Copy OpenAI key', 'Remove OpenAI key', 'Add Anthropic key', 'Departments model', 'Judge model', 'Add a search key', 'Run', 'Studio'];
      expect(stops.filter(name => order.includes(name))).toEqual(order);
      expect(stops.filter(name => ['Economy', 'Balanced', 'Quality', 'Deterministic first'].includes(name))).toEqual(width === 1440 ? ['Balanced'] : []);
    });
  }

  await openSettings(page, { keys: ['openai'] });
  await modelGroup(page).getByRole('radio', { name: 'Balanced', exact: true }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(modelGroup(page).getByRole('radio', { name: 'Economy', exact: true })).toBeFocused();
  await expect(modelGroup(page).getByRole('radio', { name: 'Economy', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(modelGroup(page).getByRole('radio', { name: 'Deterministic first', exact: true })).toBeFocused();
});

/* The screen at each width, in both looks. */

const STATES: ReadonlyArray<{ name: string; open: Opened; then?: (page: Page) => Promise<void> }> = [
  { name: 'no-key', open: {} },
  { name: 'one-key', open: { keys: ['openai'], run: true } },
  { name: 'several-keys', open: { keys: ['openai', 'anthropic', 'serper'], webSearch: true, run: true }, then: async page => {
    await modelGroup(page).getByRole('combobox', { name: 'Judge model', exact: true }).selectOption(MODELS.departments);
  } },
  { name: 'refused-key', open: { keys: ['openai'], refused: 'openai', run: true } },
  { name: 'asking', open: { keys: ['openai'] }, then: async page => { await keyButton(page, 'Remove', 'openai').click(); } },
];

for (const look of LOOKS) {
  for (const { name, open, then } of STATES) {
    test(`${name} reads at every width in the ${look} look`, async ({ page }) => {
      test.setTimeout(180_000);
      const screen = await openSettings(page, { ...open, look });
      await then?.(page);
      for (const width of WIDTHS) {
        await test.step(`${width} px`, async () => {
          await page.setViewportSize(sizeAt(width));
          await settle(screen);
          expect.soft(await measureReadability(page, SETTINGS_SCREEN), `${width} px: words, glyphs and edges`).toEqual([]);
          expect.soft(await rowsOnOneRow(page), `${width} px: rows of keys`).toEqual([]);
          expect.soft(await sideways(page), `${width} px: no sideways scroll`).toBeLessThanOrEqual(1);
          expect.soft(await pastFoot(page), `${width} px: the page ends at the window's foot`).toBeLessThanOrEqual(0);
          // The three keys of a saved key's row share an outline 44 px tall, whose line is part of the target.
          const small = (await measureTargets(page, screen)).filter(target => target.height < 44 && !/"(?:Show|Hide|Copy|Copied|Remove) \S+ key"$/.test(target.label));
          expect.soft(small.map(target => `${target.label}: ${target.height}`), `${width} px: 44 px targets`).toEqual([]);
          const [left, right] = [(await keyGroup(page).boundingBox())!, (await modelGroup(page).boundingBox())!];
          if (width >= 1100) expect.soft(right.x, `${width} px: two columns`).toBeGreaterThan(left.x + left.width);
          else expect.soft(right.y, `${width} px: one column, keys first`).toBeGreaterThanOrEqual(left.y + left.height);
          if (open.run && width >= 600) {
            // A figure ends where its column's others do, and the cost at the panel's inner edge.
            for (const column of [3, 4, 5]) {
              const ends = await modelGroup(page).locator(`[role="row"]:not(:first-child) > [role="cell"]:nth-child(${column})`)
                .evaluateAll(cells => cells.map(cell => Math.round(cell.getBoundingClientRect().right)));
              expect.soft(new Set(ends).size, `${width} px: column ${column}`).toBe(1);
            }
          }
          if (width === 390 || width === 1440) {
            expect.soft(await axeFindings(page, SETTINGS_SCREEN), `${width} px: WCAG 2.2 A and AA`).toEqual([]);
            // A phone's picture is the whole column.
            if (width === 390) {
              const tall = await screen.evaluate(el => el.scrollHeight);
              await page.setViewportSize({ width, height: Math.min(tall + 160, 3_200) });
              await settle(screen);
            }
            await screen.evaluate(el => { el.scrollTop = 0; });
            await picture(page, `${name}-${width}-${look}`);
          }
        });
      }
    });
  }
}

test('at 1440 by 900 the whole tab fits one screen with a key saved', async ({ page }) => {
  for (const run of [undefined, true] as const) {
    await test.step(run ? 'with a run on screen' : 'with no run', async () => {
      // The tallest of it: a server that takes admin writes, as the hosted demo does.
      await openSettings(page, { keys: ['openai'], run, config: { adminWrite: true } });
      await expect(storedRow(page, 'admin-token')).toBeVisible();
      const line = page.getByTestId('settings-scenarios-line');
      await expect(line).toBeInViewport({ ratio: 1 });
      for (const part of [storedRow(page, 'admin-token'), searchGroup(page), modelGroup(page)]) await expect(part).toBeInViewport({ ratio: 1 });
      expect(await page.locator(SETTINGS_SCREEN).evaluate(el => el.scrollHeight - el.clientHeight), 'nothing to scroll to').toBeLessThanOrEqual(0);
    });
  }
});

test('text at 200 per cent and the text spacing of WCAG 1.4.12 cut no word and scroll nothing sideways', async ({ page }) => {
  test.setTimeout(120_000);
  const screen = await openSettings(page, { keys: ['openai', 'anthropic', 'serper'], webSearch: true, run: true });
  for (const width of [390, 1440]) {
    await page.setViewportSize(sizeAt(width));
    const spacing = await page.addStyleTag({ content: `
      ${SETTINGS_SCREEN}, ${SETTINGS_SCREEN} * { letter-spacing: .12em !important; word-spacing: .16em !important; line-height: 1.5 !important; }
      ${SETTINGS_SCREEN} p { margin-bottom: 2em !important; }
    ` });
    expect.soft(await spacingFaults(screen), `text spacing at ${width} px`).toEqual({ cut: [], overlaps: [] });
    expect.soft(await sideways(page), `text spacing at ${width} px`).toBeLessThanOrEqual(1);
    await spacing.evaluate(el => el.remove());
  }
  // The table is a table at this width, and the phone's blocks once its words are twice as large.
  const beside = async () => {
    const [name, model] = await Promise.all([row(page, 'judge').getByRole('rowheader').boundingBox(), row(page, 'judge').locator('select').boundingBox()]);
    return model!.x >= name!.x + name!.width - 1;
  };
  expect(await beside(), 'the model stands beside its role').toBe(true);
  await scaleText(page, 2);
  await settle(screen);
  expect(await beside(), 'the model stands under its role').toBe(false);
  await expect(modelGroup(page).getByRole('combobox', { name: 'Cost and quality', exact: true })).toBeVisible();
  expect.soft(await spacingFaults(screen), '200 per cent text').toEqual({ cut: [], overlaps: [] });
  expect.soft(await sideways(page), '200 per cent text').toBeLessThanOrEqual(1);
});

/* The pictures of a pull request, before and after. */

for (const width of [390, 1440]) {
  for (const look of LOOKS) {
    test(`pictures of Settings as it opens at ${width} in the ${look} look`, async ({ page }) => {
      const phase = process.env.SETTINGS_PICTURES;
      test.skip(!phase, 'Set SETTINGS_PICTURES to capture the pictures.');
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
      await page.addInitScript(({ look, key }) => {
        localStorage.setItem('paracosm-theme', look);
        sessionStorage.setItem('paracosm:keyOverrides', JSON.stringify({ openai: key }));
        // Five runs this browser keeps; the one on screen joins them as it ends, and the oldest goes.
        localStorage.setItem('paracosm-local-history-v2', JSON.stringify(Array.from({ length: 5 }, (_, at) => ({
          id: at + 1, createdAt: '2026-12-20T12:00:00.000Z', scenarioShortName: 'mars', results: ['x'.repeat(810_000)], verdict: null, events: [],
          summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 6, eventCount: 0 },
        }))));
      }, { look, key: KEYS.openai });
      await layOver(page, '/admin-config', { adminWrite: true });
      feeds.push(await openHeldFeed(page, runFrames()));
      await page.goto('/sim?tab=settings');
      await answerConsent(page);
      await expect(page.locator('#key-openai')).toBeVisible({ timeout: 20_000 });
      await expect.poll(() => frameCount(page, 'replay_done')).toBeGreaterThan(0);
      await dismissVerdictLine(page);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: `${PICTURES}/${phase}-${width}-${look}.png`, animations: 'disabled' });
      await page.getByRole('group', { name: 'Stored data' }).evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: `${PICTURES}/${phase}-stored-${width}-${look}.png`, animations: 'disabled' });
    });
  }
}
