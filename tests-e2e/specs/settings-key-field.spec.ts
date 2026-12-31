/**
 * The way to a visitor's key in Settings and back, on the hosted demo: each
 * link that asks for a key finds its provider's row in view with the focus
 * on it, a key saves on Save, on Enter and when its field is left, one the
 * browser cannot store is said to be the page's alone, taking keys away
 * empties the tab and asks the server to let go, and a key its provider
 * refused stays in its row to be replaced. The key group and the refused
 * key's alert on Watch are measured at nine widths in both looks.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { withoutBootAnswers } from '../support/boot-answers.js';
import { measureReadability, rowsOnOneRow } from '../support/first-screen-measure.js';
import { openTab, scaleText, SERVERS } from '../support/frame.js';
import { FIGURES, measureText, saidOf, settle, spacingFaults } from '../support/readability.js';
import {
  answerConsent, keyButton, keyControl, keyField, keyGroup, keyRow, openKeyField, removeKey, runStatus, saveKey, searchGroup, type KeyName,
} from '../support/settings.js';
import { startKey } from '../support/start-run.js';

const SERVER = SERVERS.demo;
const SLOT = 'paracosm:keyOverrides';
const FIELD_URL = '/sim?tab=settings&focus=api-key';
const REFUSED = 'Your API key was refused by its provider.';
const FREE_AGAIN = 'Free runs use our key again.';
const PROVIDERS = ['openai', 'anthropic', 'serper', 'tavily', 'firecrawl', 'cohere'] as const satisfies readonly KeyName[];
const SCENARIO_ID = 'key-refusal-fixture';
const eventLog = (page: Page) => page.getByRole('tab', { name: 'Event log', exact: true });
const back = (page: Page) => page.getByTestId('settings-tab-row').getByRole('link', { name: 'Back to Run', exact: true });
const recovery = (page: Page) => page.getByTestId('visitor-key-refusal');

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the hosted fixture server.');
test.use({ baseURL: SERVER, deviceScaleFactor: 2 });

async function atLimit(page: Page) {
  await withoutBootAnswers(page);
  await page.route('**/rate-limit', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), allowed: false, remaining: 0 } });
  });
}

/** Storage that refuses this tab's keys from here on, as a full one does. */
function refuseKeyWrites(slot: string) {
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (this === sessionStorage && key === slot) throw new DOMException('Storage blocked', 'SecurityError');
    setItem.call(this, key, value);
  };
}

async function openKeyLink(page: Page, link: Locator, provider: 'openai' | 'anthropic' = 'openai') {
  await link.focus();
  await expect(link).toBeFocused();
  await link.press('Enter');
  await expect(page).toHaveURL(provider === 'anthropic' ? /tab=settings&focus=api-key-anthropic$/ : /tab=settings&focus=api-key$/);
  await expect(keyControl(page, provider)).toBeFocused();
  await expect(keyControl(page, provider)).toBeInViewport({ ratio: 1 });
}

test('key link focuses the mounted field', async ({ page }) => {
  await atLimit(page);
  await page.goto('/sim?size=2');
  await answerConsent(page);
  await openKeyLink(page, page.getByTestId('add-key-link'));
  await expect(keyField(page, 'openai')).toBeFocused();
  await eventLog(page).click();
  await expect(eventLog(page)).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/sub=log$/);
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(keyField(page, 'openai')).toBeVisible();
  await expect(keyField(page, 'openai')).not.toBeFocused();

  await page.goto('/sim?tab=settings&focus=api-key&sub=log');
  await expect(keyField(page, 'openai')).toBeFocused();
  await page.goto('/sim?tab=settings#key-openai');
  await expect(keyField(page, 'openai')).toBeFocused();
  await openTab(page, 'quickstart');
  await openTab(page, 'settings');
  await expect(keyField(page, 'openai')).toBeVisible();
  await expect(keyField(page, 'openai')).not.toBeFocused();
  await expect(page).toHaveURL(/tab=settings$/);

  await openTab(page, 'quickstart');
  await openKeyLink(page, page.getByTestId('add-key-link'));
});

test('a link to a provider with no key opens its field where another key is saved', async ({ page }) => {
  await page.goto(FIELD_URL);
  await answerConsent(page);
  await saveKey(page, 'openai', 'fixture-openai');
  await expect(keyButton(page, 'Add', 'anthropic')).toBeVisible();
  for (const address of ['/sim?tab=settings#key-anthropic', '/sim?tab=settings&focus=api-key-anthropic']) {
    await page.goto(address);
    await expect(keyField(page, 'anthropic')).toBeFocused();
  }
  // The row that holds a key takes the focus on its first control.
  await page.goto('/sim?tab=settings#key-openai');
  await expect(keyButton(page, 'Show', 'openai')).toBeFocused();
});

test('a key field address is dropped on the Event log and Settings stays open', async ({ page }) => {
  // Answer the consent bar first: its key would take the focus the address puts in the field.
  await page.goto('/sim');
  await answerConsent(page);
  for (const [address, provider] of [['/sim?tab=settings#key-anthropic', 'anthropic'], ['/sim#key-openai', 'openai']] as const) {
    await page.goto(address);
    await expect(keyField(page, provider)).toBeFocused();
    await eventLog(page).click();
    await expect(eventLog(page)).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/\/sim\?tab=settings&sub=log$/);
    await page.reload();
    await expect(eventLog(page)).toHaveAttribute('aria-selected', 'true');
    await expect(keyControl(page, provider)).toHaveCount(0);
  }
});

test('saved key returns to Run', async ({ page }) => {
  await atLimit(page);
  await page.goto('/sim?scenario=lunar-outpost&size=2&tab=settings&focus=api-key');
  await answerConsent(page);
  // A masked key is no key: the row says so and keeps what was typed.
  await keyField(page, 'openai').fill('sk-...');
  await keyField(page, 'openai').press('Enter');
  await expect(keyRow(page, 'openai').getByRole('alert')).toHaveText('This is a masked key. Paste the whole key.');
  await expect(keyField(page, 'openai')).toHaveValue('sk-...');
  await expect(runStatus(page)).toHaveText('No free run left today');

  await saveKey(page, 'anthropic', 'fixture-anthropic');
  await expect(keyRow(page, 'anthropic').getByRole('status')).toHaveText('Anthropic key saved in this tab. Your next run or chat uses it.');
  await expect(runStatus(page)).toHaveText('Runs use your Anthropic key');
  // What could not be saved in the other row is there to be put right.
  await expect(keyField(page, 'openai')).toHaveValue('sk-...');
  await back(page).press('Enter');
  await expect(page).toHaveURL(/scenario=lunar-outpost&size=2&tab=quickstart$/);
  await expect(startKey(page)).toBeEnabled();
  await expect(page.getByTestId('notice-pays')).toHaveText(
    'This run uses your Anthropic API key, and your provider bills you. Runs on your key skip the daily limit and do not use your free runs. They are not held to this demo’s size, so they can be larger than the free run.',
  );
});

test('a key saves on Enter, on Save and when its field is left, and Run says whose key pays', async ({ page }) => {
  const kept = () => page.evaluate(slot => JSON.parse(sessionStorage.getItem(slot) ?? '{}') as Record<string, string>, SLOT);
  for (const [how, leave] of [
    ['Enter', () => keyField(page, 'openai').press('Enter')],
    ['Save', () => keyButton(page, 'Save', 'openai').click()],
    ['Tab', () => keyField(page, 'openai').press('Tab')],
    ['another part of the page', () => page.getByRole('heading', { name: 'Models and cost', exact: true }).click()],
  ] as const) {
    await page.goto(FIELD_URL);
    await answerConsent(page);
    await keyField(page, 'openai').fill(`fixture-${how}`);
    expect(await kept(), 'nothing is stored while a key is typed').toEqual({});
    await leave();
    await expect(keyRow(page, 'openai').getByText('In use', { exact: true }), how).toBeVisible();
    expect(await kept(), how).toEqual({ openai: `fixture-${how}` });
    await removeKey(page, 'openai');
  }
  // Another tab of the page opened with the key half way: it is saved as the field goes.
  await keyField(page, 'openai').fill('fixture-left');
  await openTab(page, 'quickstart');
  await expect(page.getByTestId('notice-pays')).toContainText('This run uses your OpenAI API key');
  expect(await kept()).toEqual({ openai: 'fixture-left' });
});

test('a key the browser cannot store is the page’s alone, said so, and Start still posts it', async ({ page }) => {
  await page.addInitScript(refuseKeyWrites, SLOT);
  await page.goto(FIELD_URL);
  await answerConsent(page);
  await saveKey(page, 'openai', 'fixture-openai');
  await expect(keyRow(page, 'openai').getByRole('status'))
    .toHaveText('OpenAI key kept until this page reloads: the browser could not store it. Your next run or chat uses it.');
  await expect(keyGroup(page).getByTestId('visitor-key-notes')).toContainText('This browser could not store your key, so this page keeps it until it reloads.');
  expect(await page.evaluate(slot => sessionStorage.getItem(slot), SLOT)).toBeNull();

  const posted: Record<string, unknown>[] = [];
  await page.route('**/setup', async route => {
    posted.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({ status: 503, json: { error: 'The test holds this request.' } });
  });
  await back(page).click();
  await startKey(page).click();
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0]).toMatchObject({ apiKey: 'fixture-openai' });
});

test('a key the tab could not save over a saved one is not called saved', async ({ page }) => {
  await page.goto(FIELD_URL);
  await answerConsent(page);
  await saveKey(page, 'openai', 'fixture-openai');
  await expect(keyRow(page, 'openai').getByRole('status')).toContainText('OpenAI key saved in this tab.');
  await refuseOnLeaders(page, 'openai');
  await page.evaluate(refuseKeyWrites, SLOT);
  await openTab(page, 'settings');
  await keyButton(page, 'Replace', 'openai').click();
  await keyField(page, 'openai').fill('fixture-openai-replaced');
  await keyField(page, 'openai').press('Enter');
  await expect(keyRow(page, 'openai').getByRole('status')).toContainText('OpenAI key kept until this page reloads: the browser could not store it.');
  await expect(keyRow(page, 'openai')).toContainText('In use');
  await expect(keyRow(page, 'openai').getByText('OpenAI refused this key.')).toHaveCount(0);
});

/** Has the provider refuse the tab's key as a run of three leaders is written, with no run started. */
async function refuseOnLeaders(page: Page, provider: 'openai' | 'anthropic') {
  await page.route('**/api/quickstart/generate-actors', route => route.fulfill({
    status: 401, json: { error: 'key_refused', message: 'The provider refused your API key.', provider },
  }));
  await openTab(page, 'quickstart');
  await page.getByRole('button', { name: 'More leaders', exact: true }).click();
  await startKey(page).click();
  await expect(page.getByText('Your API key was refused. Check your API key in Settings.')).toBeVisible();
}

test('taking keys away empties the tab, asks the server to let go, and asks again when it did not answer', async ({ page, browser }) => {
  await page.addInitScript(slot => {
    if (sessionStorage.getItem('migration-fixture')) return;
    localStorage.setItem(slot, JSON.stringify({ openai: 'fixture-old-model', tavily: 'fixture-old-search' }));
    sessionStorage.setItem('migration-fixture', '1');
  }, SLOT);
  await page.goto(FIELD_URL);
  await answerConsent(page);
  const stored = () => page.evaluate(slot => ({
    local: localStorage.getItem(slot) !== null,
    tab: sessionStorage.getItem(slot) !== null,
  }), SLOT);
  await expect.poll(stored).toEqual({ local: false, tab: true });
  // Keys an earlier release left for the whole browser are this tab's now, each in its row.
  await expect(keyButton(page, 'Remove', 'openai')).toBeVisible();
  await expect(keyButton(page, 'Remove', 'tavily')).toBeVisible();

  const config = await page.request.get('/admin-config');
  expect(config.ok()).toBe(true);
  const { visitorKeyIdleMinutes: minutes } = await config.json();
  expect(minutes).toBeGreaterThan(0);
  const notes = keyGroup(page).getByTestId('visitor-key-notes');
  // With a key saved the first sentence stands, and the rest is one press away.
  await expect(notes.locator('p')).toHaveText('This browser tab keeps your key until you close it.');
  const more = notes.getByRole('button', { name: 'What happens to my key', exact: true });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(notes.getByRole('link', { name: 'Run it yourself', exact: true })).toHaveCount(0);
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(notes.locator('p')).toHaveText(
    `This browser tab keeps your key until you close it. We send your key to our server for each run and chat you start. It stays in our server’s memory while they are in use, for ${minutes} minutes at most after you stop, and is never written to disk or to a log. Use a separate key with a spending limit, and delete it at your provider when you are done. Or run Paracosm on your own computer, and your key never leaves it.`,
  );
  await expect(notes.getByRole('link', { name: 'Run it yourself', exact: true })).toHaveAttribute('href', '/#get-started');
  await expect(notes.getByRole('link', { name: /^Set a limit at OpenAI/ })).toHaveAttribute('href', 'https://platform.openai.com/api-keys');

  const independent = await browser.newContext({ baseURL: SERVER });
  try {
    const other = await independent.newPage();
    await other.goto(FIELD_URL);
    await answerConsent(other);
    await saveKey(other, 'openai', 'fixture-other-visitor');
    // The keys each request asks the server to let go of, by the fields a launch brings them in.
    const requests: unknown[] = [];
    let fail = false;
    let unblock = () => {};
    const pending = new Promise<void>(resolve => { unblock = resolve; });
    await page.route('**/forget-keys', async route => {
      requests.push([route.request().method(), route.request().postDataJSON()]);
      if (!fail) return route.continue();
      await pending;
      return route.fulfill({ status: 503 });
    });
    // One question for every key, the search key among them, with the focus on the answer that keeps them.
    const all = keyGroup(page).getByRole('button', { name: 'Remove all keys', exact: true });
    await all.click();
    const question = page.getByRole('group', { name: 'Remove all 2 keys? A run or a chat that uses one stops.', exact: true });
    await expect(question.getByRole('button', { name: 'Keep them', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(all).toBeFocused();
    expect(requests).toEqual([]);
    await all.click();
    await question.getByRole('button', { name: 'Remove all keys', exact: true }).click();
    await expect(keyGroup(page).getByText(`Keys removed. ${FREE_AGAIN}`, { exact: true })).toBeVisible();
    expect(requests).toEqual([['POST', { keys: ['apiKey', 'tavilyKey'] }]]);
    expect(await stored()).toEqual({ local: false, tab: false });
    await expect(keyField(page, 'openai')).toBeFocused();
    await expect(keyField(page, 'openai')).toHaveValue('');
    await expect(keyField(page, 'anthropic')).toHaveValue('');
    await expect(searchGroup(page)).not.toContainText('Tavily');
    await expect(runStatus(page)).toHaveText('Free runs use our key');
    await page.reload();
    await expect(keyField(page, 'openai')).toHaveValue('');
    expect(await stored()).toEqual({ local: false, tab: false });

    // One key, and a server that does not answer: gone from the tab at once, with Try again beside what is not known.
    await saveKey(page, 'openai', 'fixture-openai');
    fail = true;
    await removeKey(page, 'openai');
    const said = keyRow(page, 'openai').getByRole('status');
    try {
      await expect(said).toHaveText('Removed from this tab.');
      expect(await stored()).toEqual({ local: false, tab: false });
      await expect(keyField(page, 'openai')).toHaveValue('');
    } finally {
      unblock();
    }
    await expect(said).toContainText('Removed from this tab. The server did not answer.');
    fail = false;
    await said.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(said).toHaveText(`Key removed. ${FREE_AGAIN}`);
    expect(requests.slice(1)).toEqual([['POST', { keys: ['apiKey'] }], ['POST', { keys: ['apiKey'] }]]);

    // An answer that comes late settles its own request alone: the same key taken away again since, with no answer, goes
    // out with the next one.
    await page.unroute('**/forget-keys');
    const asked: unknown[] = [];
    let answerFirst = () => {};
    const late = new Promise<void>(resolve => { answerFirst = resolve; });
    await page.route('**/forget-keys', async route => {
      asked.push(route.request().postDataJSON());
      if (asked.length === 2) return route.fulfill({ status: 503 });
      if (asked.length === 1) await late;
      return route.continue();
    });
    await saveKey(page, 'openai', 'fixture-openai');
    await removeKey(page, 'openai');
    await expect.poll(() => asked.length).toBe(1);
    await saveKey(page, 'openai', 'fixture-openai-again');
    await removeKey(page, 'openai');
    await expect(said).toContainText('The server did not answer.');
    const settled = page.waitForResponse(response => response.url().endsWith('/forget-keys') && response.ok());
    answerFirst();
    await settled;
    await saveKey(page, 'anthropic', 'fixture-anthropic');
    await removeKey(page, 'anthropic');
    await expect.poll(() => asked).toEqual([{ keys: ['apiKey'] }, { keys: ['apiKey'] }, { keys: ['apiKey', 'anthropicKey'] }]);
    await other.reload();
    await expect(keyButton(other, 'Remove', 'openai')).toBeVisible();
  } finally {
    await independent.close();
  }
});

test('every key field is a password field the browser does not fill and a recording leaves out', async ({ page }) => {
  await page.goto(FIELD_URL);
  await answerConsent(page);
  const unrecorded = async (part: Locator, what: string) => {
    await expect(part, what).toHaveAttribute('data-clarity-mask', 'True');
    await expect(part, what).toHaveClass(/\bph-no-capture\b/);
    await expect(part, what).toHaveClass(/\bph-mask\b/);
  };
  for (const provider of PROVIDERS) {
    const field = await openKeyField(page, provider);
    await expect(field, provider).toHaveAttribute('type', 'password');
    await expect(field, provider).toHaveAttribute('autocomplete', 'off');
    await unrecorded(field, `${provider}: the field`);
    await saveKey(page, provider, `fixture-key-of-${provider}`);
    // The words that show a saved key, its mask or the whole of it, are no recording's either.
    await unrecorded(keyRow(page, provider).locator('p.ph-mask'), `${provider}: the saved key`);
  }
});

async function openProviderFailure(page: Page, kind: 'auth' | 'quota', look = 'dark', provider: 'openai' | 'anthropic' = 'openai') {
  await page.addInitScript(({ expected, look }) => {
    localStorage.setItem('paracosm-theme', look);
    const NativeSource = window.EventSource;
    window.EventSource = class extends NativeSource {
      constructor(url: string | URL, init?: EventSourceInit) {
        super(url, init);
        this.addEventListener('sim', event => {
          const { type, data } = JSON.parse((event as MessageEvent<string>).data);
          if (type === 'provider_error' && data.kind === expected) {
            document.documentElement.dataset.testProviderError = expected;
          }
        });
      }
    };
  }, { expected: kind, look });
  await page.goto(FIELD_URL);
  await answerConsent(page);
  const scenario = { ...marsScenario, id: SCENARIO_ID };
  const stored = await page.request.post('/scenario/store', { data: { scenario } });
  expect(stored.ok()).toBe(true);
  expect((await stored.json()).switchable).toBe(true);
  const switched = await page.request.post('/scenario/switch', { data: { id: SCENARIO_ID } });
  expect(switched.ok()).toBe(true);
  await page.reload();
  // Each call must reach the provider wire, including retries and other pictures.
  const marker = `fixture-${provider}-${kind}:${randomUUID()}`;
  // A key an earlier pass of this tab left is taken away first: one key a tab, the one the run goes out on.
  await expect(keyRow(page, provider)).toBeVisible();
  if (await keyButton(page, 'Remove', provider).isVisible()) await removeKey(page, provider);
  await saveKey(page, provider, marker);
  await openTab(page, 'quickstart');
  await expect(startKey(page)).toBeEnabled();
  let accepted: { ok: boolean; hasRunId: boolean; sentProviderKey: boolean } | undefined;
  await page.route('**/setup', async route => {
    const response = await route.fetch();
    const body = await response.json();
    accepted = {
      ok: response.ok(),
      hasRunId: typeof body.runKey === 'string' && body.runKey.length > 0,
      sentProviderKey: route.request().postDataJSON()[provider === 'anthropic' ? 'anthropicKey' : 'apiKey'] === marker,
    };
    await route.fulfill({ response });
  }, { times: 1 });
  await startKey(page).click();
  await expect.poll(() => accepted).toEqual({ ok: true, hasRunId: true, sentProviderKey: true });
  await expect(page).toHaveURL(/[?&]tab=sim(?:&|$)/);
  await expect(page.locator('html')).toHaveAttribute('data-test-provider-error', kind);
}

test('refused key opens the same field', async ({ page }) => {
  await openProviderFailure(page, 'auth');
  const alert = recovery(page);
  await expect(alert).toHaveText(/Your API key was refused by its provider\./);
  await expect(alert.getByText(REFUSED, { exact: true })).toBeVisible();
  await expect(alert.locator('[aria-hidden="true"]')).toHaveText('!');
  await openKeyLink(page, alert.getByRole('link', { name: 'Check it in Settings', exact: true }));
  // The row holds the refused key, says so, and the link landed on the way to replace it.
  const row = keyRow(page, 'openai');
  await expect(keyButton(page, 'Replace', 'openai')).toBeFocused();
  await expect(row.getByRole('alert')).toHaveText('OpenAI refused this key.');
  await expect(row.getByRole('link', { name: /^Check it at OpenAI/ })).toHaveAttribute('href', 'https://platform.openai.com/api-keys');
  await expect(runStatus(page)).toHaveText('OpenAI refused your key');
  await expect(keyGroup(page)).toContainText('Runs and chats stop until you replace this key, or remove it and use the free runs.');
  // A reload keeps the mark, and Escape shuts a Replace field with the refused key kept.
  await page.reload();
  await keyButton(page, 'Replace', 'openai').press('Enter');
  await expect(keyField(page, 'openai')).toBeFocused();
  await expect(row).toContainText('OpenAI refused this key.');
  await page.keyboard.press('Escape');
  await expect(keyButton(page, 'Replace', 'openai')).toBeFocused();
  await keyButton(page, 'Replace', 'openai').press('Enter');
  await keyField(page, 'openai').fill('fixture-openai-that-works');
  await page.keyboard.press('Enter');
  await expect(row.getByRole('alert')).toHaveCount(0);
  await expect(runStatus(page)).toHaveText('Runs use your OpenAI key');

  await openProviderFailure(page, 'quota');
  await expect(page.getByRole('link', { name: 'Add credits →' })).toBeVisible();
  await expect(recovery(page)).toHaveCount(0);
  const replay = await page.request.get('http://127.0.0.1:3472/key-refusal-replay');
  expect(replay.ok()).toBe(true);
  const { id } = await replay.json();
  await page.goto(`/sim?tab=sim&replay=${id}`);
  await expect(page.getByRole('link', { name: 'Fix key →' })).toBeVisible();
  await expect(recovery(page)).toHaveCount(0);
});

test('refused Anthropic key opens the Anthropic field', async ({ page }) => {
  await openProviderFailure(page, 'auth', 'dark', 'anthropic');
  const alert = recovery(page);
  await expect(alert.getByText(REFUSED, { exact: true })).toBeVisible();
  await openKeyLink(page, alert.getByRole('link', { name: 'Check it in Settings', exact: true }), 'anthropic');
  await expect(keyButton(page, 'Replace', 'anthropic')).toBeFocused();
  await expect(keyRow(page, 'anthropic').getByRole('alert')).toHaveText('Anthropic refused this key.');
  await expect(keyRow(page, 'openai').getByRole('alert')).toHaveCount(0);
});

function isUncovered(locator: Locator): Promise<boolean> {
  return locator.evaluate(el => {
    const box = el.getBoundingClientRect();
    const middle = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return middle !== null && el.contains(middle);
  });
}

/** Whether the element's first and last lines both show, not only its middle. */
function isWhollyUncovered(locator: Locator): Promise<boolean> {
  return locator.evaluate(el => {
    const box = el.getBoundingClientRect();
    const x = box.left + box.width / 2;
    return [box.top + 1, box.bottom - 1].every(y => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && el.contains(hit);
    });
  });
}

/** How many CSS px of the element sit below what its clipping and scrolling ancestors show. */
function hiddenBelow(locator: Locator): Promise<number> {
  return locator.evaluate(el => {
    let shown = window.innerHeight;
    for (let node = el.parentElement; node; node = node.parentElement) {
      if (getComputedStyle(node).overflowY !== 'visible') shown = Math.min(shown, node.getBoundingClientRect().bottom);
    }
    return Math.ceil(el.getBoundingClientRect().bottom - shown);
  });
}

for (const width of [390, 1440]) {
  for (const look of ['light', 'dark']) {
    test(`pictures: Settings and Watch at ${width} in ${look}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const capture = async (view: string, part: Locator) => {
        await expect(part).toBeVisible();
        await expect(page.locator('html')).toHaveClass(look === 'light' ? /\blight\b/ : /^(?!.*\blight\b)/);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        if (view === 'watch-refusal') {
          await part.evaluate(element => element.scrollIntoView({ block: 'start' }));
          const link = part.getByRole('link');
          // Let the transient run notices finish before framing the persistent recovery action.
          await expect(page.getByRole('status', { name: /^Simulation status: Interrupted/ })).toBeVisible();
          await expect(page.getByRole('button', { name: 'Dismiss', exact: true })).toHaveCount(0, { timeout: 20_000 });
          await settle(part);
          expect(await isUncovered(link), 'the recovery link is uncovered in the picture').toBe(true);
        } else {
          // At the phone width the parts stack. A taller window fits the rows and all of the key's words.
          if (width === 390) await page.setViewportSize({ width, height: 1440 });
          const dismissOldBanner = page.getByRole('button', { name: 'Dismiss banner', exact: true });
          if (await dismissOldBanner.isVisible()) await dismissOldBanner.click();
          const lastNote = keyGroup(page).getByTestId('visitor-key-notes').locator('p').last();
          const frame = async () => {
            await page.getByTestId('settings-tab-row').evaluate(element => element.scrollIntoView({ block: 'start' }));
            await settle(keyGroup(page));
          };
          await keyControl(page, 'openai').focus();
          await frame();
          // The refused key's alert and the two-row top bar stay above the
          // scroller, so the window grows by the part the scrollers still hide.
          for (let grow = 0; width === 390 && grow < 3 && !(await isWhollyUncovered(lastNote)); grow++) {
            const height = page.viewportSize()?.height ?? 1440;
            await page.setViewportSize({ width, height: height + Math.max(await hiddenBelow(lastNote), 0) + 48 });
            await frame();
          }
          for (const control of [keyControl(page, 'openai'), back(page)]) {
            expect(await isUncovered(control), 'the key and return link are in frame').toBe(true);
          }
          expect(await isWhollyUncovered(lastNote), 'the whole key explanation is in frame').toBe(true);
        }
        await page.screenshot({ path: `test-pictures/sim-first-screen/server-answers/${view}-${width}-${look}.png`, animations: 'disabled' });
      };
      await openProviderFailure(page, 'auth', look);
      await capture('watch-refusal', recovery(page));
      await openKeyLink(page, recovery(page).getByRole('link', { name: 'Check it in Settings', exact: true }));
      await expect(keyRow(page, 'openai').getByRole('alert')).toBeVisible();
      await capture('settings-keys', keyGroup(page));
    });
  }
}

/*
 * The release checks of the changed surfaces: the Settings key group and the
 * refused key's alert on Watch at nine widths, under reduced motion, with the
 * words measured at six widths; one-row actions, 44 px targets, focus, line
 * heights, text spacing and 200 per cent text.
 */
const KEY_GROUP = '[data-testid="settings-key-group"]';
const REFUSAL = '[data-testid="visitor-key-refusal"]';
const MEASURE_WIDTHS = [320, 390, 600, 768, 1100, 1440];

for (const look of ['light', 'dark']) {
  test(`changed text meets the size and contrast floors in ${look}`, async ({ page, context }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openProviderFailure(page, 'auth', look);
    const settings = await context.newPage();
    try {
      await settings.emulateMedia({ reducedMotion: 'reduce' });
      await settings.goto(FIELD_URL);
      await answerConsent(settings);
      await expect(keyField(settings, 'openai')).toBeFocused();
      await keyField(settings, 'openai').fill('fixture-openai');
      await settings.keyboard.press('Enter');
      await expect(keyButton(settings, 'Show', 'openai')).toBeFocused();

      for (const width of [320, 360, 390, 430, 480, 600, 768, 1100, 1440]) {
        await test.step(`Settings and Watch at ${width}`, async () => {
          const viewport = { width, height: width < 900 ? 844 : 900 };
          await Promise.all([page.setViewportSize(viewport), settings.setViewportSize(viewport)]);
          for (const [surfacePage, selector] of [[settings, KEY_GROUP], [page, REFUSAL]] as const) {
            const surface = surfacePage.locator(selector);
            if (MEASURE_WIDTHS.includes(width)) {
              const faults = await measureReadability(surfacePage, selector);
              if (selector === REFUSAL) {
                // The warning mark is a glyph. Apply its contrast floor to the same measurement.
                const glyph = (await measureText(surfacePage, surface)).find(part => part.text === '!');
                expect(glyph).toBeDefined();
                expect.soft(glyph!.ratio).toBeGreaterThanOrEqual(FIGURES.glyphRatio);
                expect.soft(faults.filter(fault => !fault.endsWith(saidOf(glyph!))), selector).toEqual([]);
              } else {
                expect.soft(faults, selector).toEqual([]);
              }
            }
            expect.soft(await overflowOf(surface), selector).toBeLessThanOrEqual(1);
            expect.soft(await rowsOnOneRow(surfacePage), selector).toEqual([]);
          }
          const rowKeys = (['Show', 'Copy', 'Remove'] as const).map(word => keyButton(settings, word, 'openai'));
          const checkKey = recovery(page).getByRole('link');
          const dismiss = recovery(page).getByRole('button');
          for (const key of rowKeys.slice(1)) await expectOneRow(rowKeys[0], key);
          await expectOneRow(back(settings), runStatus(settings));
          await expectOneRow(checkKey, dismiss);
          // The three stand in one outline 44 px tall, whose own line is part of the target.
          expect.soft(await rowKeys[0].locator('..').evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
          for (const control of [back(settings), keyButton(settings, 'Add', 'anthropic'), checkKey, dismiss]) {
            expect.soft(await control.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
          }
        });
      }
      await expect(keyButton(settings, 'Show', 'openai')).toBeFocused();
      await expect(keyButton(settings, 'Show', 'openai')).toHaveCSS('outline-style', 'solid');
      await recovery(page).getByRole('link').focus();
      await expect(recovery(page).getByRole('link')).toBeFocused();
      for (const [word, ratio] of [[runStatus(settings), 1.4], [back(settings), 1.4],
        [keyGroup(settings).getByTestId('visitor-key-notes').locator('p').first(), 1.55],
        [recovery(page).getByText(REFUSED, { exact: true }), 1.55]] as const) {
        expect.soft(await word.evaluate(el => {
          const css = getComputedStyle(el);
          return parseFloat(css.lineHeight) / parseFloat(css.fontSize);
        })).toBeCloseTo(ratio, 2);
      }

      for (const [surfacePage, selector] of [[settings, KEY_GROUP], [page, REFUSAL]] as const) {
        await surfacePage.setViewportSize({ width: 320, height: 844 });
        const surface = surfacePage.locator(selector);
        const spacing = await surfacePage.addStyleTag({ content: `
          ${selector}, ${selector} * { letter-spacing: .12em !important; word-spacing: .16em !important; line-height: 1.5 !important; }
          ${selector} p { margin-bottom: 2em !important; }
        ` });
        expect.soft((await spacingFaults(surface)).cut, `text spacing on ${selector}`).toEqual([]);
        expect.soft(await overflowOf(surface)).toBeLessThanOrEqual(1);
        await spacing.evaluate(el => el.remove());
        await scaleText(surfacePage, 2);
        expect.soft((await spacingFaults(surface)).cut, `200 percent text on ${selector}`).toEqual([]);
        expect.soft(await ownOverflowOf(surface), `200 percent text on ${selector}`).toBeLessThanOrEqual(1);
      }
    } finally {
      await settings.close();
    }
  });
}

async function expectOneRow(a: Locator, b: Locator) {
  const [left, right] = await Promise.all([a.boundingBox(), b.boundingBox()]);
  expect(left).not.toBeNull();
  expect(right).not.toBeNull();
  expect.soft(Math.max(left!.y, right!.y)).toBeLessThan(Math.min(left!.y + left!.height, right!.y + right!.height));
}

/** How far the surface, or the page around it, scrolls sideways, in px. */
function overflowOf(surface: Locator): Promise<number> {
  return surface.evaluate(el => Math.max(
    el.scrollWidth - el.clientWidth,
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  ));
}

/** How far the surface scrolls sideways or stands past the window's right edge, in px. */
function ownOverflowOf(surface: Locator): Promise<number> {
  return surface.evaluate(el => Math.max(
    el.scrollWidth - el.clientWidth,
    el.getBoundingClientRect().right - document.documentElement.clientWidth,
  ));
}
