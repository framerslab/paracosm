/**
 * Settings on a dashboard on this computer goes on past the two rows every
 * server has: Ollama, in a row of its own, and one list of the other
 * providers the server reads from AgentOS. Sending the runs to Ollama opens
 * its row on the model and the address it is asked at, says that no key goes
 * anywhere, and shows the one model every role runs on with no price; a run,
 * the Digital twin tab and Studio's Run then post the provider, the model
 * and the address with no OpenAI key. The choice holds from the moment it is
 * made, with no launch.
 *
 * Runs against the local server (port 3456, local mode).
 */
import { expect, test, type Page } from '@playwright/test';
import { withoutBootAnswers } from '../support/boot-answers.js';
import { SERVERS } from '../support/frame.js';
import { keyGroup, keyRow, modelGroup, runStatus, searchGroup, statusWords } from '../support/settings.js';
import { pressStart, pressTwinStart } from '../support/start-run.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the local server.');
test.use({ baseURL: SERVERS.dashboard });

const ollama = (page: Page) => page.getByRole('group', { name: 'Ollama (this computer)', exact: true });
const others = (page: Page) => page.getByRole('combobox', { name: 'Another provider', exact: true });
const model = (page: Page) => page.getByRole('textbox', { name: 'Model', exact: true });
const address = (page: Page) => page.getByRole('textbox', { name: 'Address', exact: true });

async function openSettings(page: Page): Promise<void> {
  await page.goto('/sim?tab=settings');
  await expect(ollama(page)).toBeVisible();
}

/** Sends the runs to Ollama, on a model and an address. */
async function chooseOllama(page: Page, named: string, at: string): Promise<void> {
  await ollama(page).getByRole('button', { name: 'Use Ollama for runs', exact: true }).click();
  await expect(ollama(page).getByText('In use', { exact: true })).toBeFocused();
  await model(page).fill(named);
  await address(page).fill(at);
  await address(page).blur();
}

test('Settings lists AgentOS’s providers, and Ollama takes a model and an address in place of a key', async ({ page }) => {
  await openSettings(page);
  for (const id of ['gemini', 'groq']) await expect(others(page).locator(`option[value="${id}"]`), `${id} is listed`).toHaveCount(1);
  for (const id of ['openai', 'anthropic', 'ollama']) await expect(others(page).locator(`option[value="${id}"]`), `${id} has a row of its own`).toHaveCount(0);
  await expect(model(page)).toHaveCount(0);

  await ollama(page).getByRole('button', { name: 'Use Ollama for runs', exact: true }).click();
  await expect(model(page)).toHaveAttribute('placeholder', /\S/);
  await expect(address(page)).toHaveAttribute('placeholder', 'http://localhost:11434');
  await expect(ollama(page)).toContainText('Empty: OLLAMA_BASE_URL in this server’s .env, else http://localhost:11434.');
  await model(page).fill('qwen2.5:14b');
  await expect(ollama(page)).toContainText('Pull it first: ollama pull qwen2.5:14b');
  await address(page).fill('localhost:11434');
  await address(page).blur();
  await expect(statusWords(page)).toHaveText('Runs use Ollama on this computer');
  await expect(runStatus(page)).toContainText('Runs now use Ollama on this computer.');

  // No key goes anywhere, and the paragraph on keys gives way to the line that says so.
  await expect(page.getByTestId('settings-provider-key-note')).toHaveText('Ollama needs no key. With web search off, nothing leaves this computer.');
  await expect(page.getByTestId('visitor-key-notes')).toHaveCount(0);
  for (const name of ['openai', 'anthropic'] as const) await expect(keyRow(page, name)).toBeVisible();
  await expect(modelGroup(page)).toContainText('A model on this computer bills nothing');
  await expect(modelGroup(page)).toContainText('Every role runs on the model you named for Ollama.');
  await expect(modelGroup(page).getByRole('cell', { name: 'qwen2.5:14b', exact: true })).toHaveCount(6);
  await expect(modelGroup(page)).not.toContainText('$');
  await expect(searchGroup(page)).toBeVisible();

  // Another computer is named as it is, with no word that the prompts stay on this one.
  await address(page).fill('http://192.168.1.20:11434');
  await address(page).blur();
  await expect(ollama(page)).toContainText('Prompts go to 192.168.1.20.');
  await expect(page.getByTestId('settings-provider-key-note')).toHaveText('Ollama needs no key. Prompts go to 192.168.1.20.');
  await expect(statusWords(page)).toHaveText('Runs use Ollama at 192.168.1.20');
});

test('another provider says where its key is read from, and a run waits for it', async ({ page }) => {
  // The server's own list, with a key in its environment for one of the two.
  await withoutBootAnswers(page);
  await page.route('**/admin-config', async route => {
    const response = await route.fetch();
    const body = await response.json() as { providers: Array<{ id: string; keySet?: boolean }> };
    const providers = body.providers.map(entry => (entry.id === 'groq' ? { ...entry, keySet: false } : entry.id === 'mistral' ? { ...entry, keySet: true } : entry));
    await route.fulfill({ response, json: { ...body, providers } });
  });
  await openSettings(page);
  await others(page).selectOption('groq');
  const groq = page.getByRole('group', { name: 'Groq', exact: true });
  await expect(groq).toContainText('Groq reads its key from GROQ_API_KEY in this server’s .env, which is not set.');
  await expect(groq.getByText('In use', { exact: true })).toHaveCount(0);
  await expect(statusWords(page)).toHaveText('No key, so runs cannot start');

  await others(page).selectOption('mistral');
  const mistral = page.getByRole('group', { name: 'Mistral', exact: true });
  await expect(mistral).toContainText('Mistral reads its key from MISTRAL_API_KEY in this server’s .env, which is set.');
  await expect(mistral.getByText('In use', { exact: true })).toBeVisible();
  await expect(groq).toHaveCount(0);
  await expect(statusWords(page)).toHaveText('Runs use this server’s Mistral key');

  // The choice is this browser's: a reload finds it, and Choose one lets go of it.
  await page.reload();
  await expect(others(page)).toHaveValue('mistral');
  await others(page).selectOption('');
  await expect(mistral).toHaveCount(0);
  await expect(keyGroup(page).getByText('In use', { exact: true })).toHaveCount(0);
});

test('Start on Ollama posts the provider, the model and the address, and no OpenAI key', async ({ page }) => {
  // An OpenAI key held in this tab must not go with a run on a local model.
  await page.addInitScript(() => {
    sessionStorage.setItem('paracosm:keyOverrides', JSON.stringify({ openai: 'sk-not-a-real-key-for-a-test' }));
  });
  let posted: Record<string, unknown> | null = null;
  await page.route('**/setup', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    posted = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'The test holds this run.' }) });
  });
  await openSettings(page);
  await chooseOllama(page, 'qwen2.5:7b', 'http://127.0.0.1:11434');
  await pressStart(page);
  await expect.poll(() => posted).not.toBeNull();
  const body = posted as unknown as Record<string, unknown>;
  expect(body.provider).toBe('ollama');
  expect(body.baseUrl).toBe('http://127.0.0.1:11434');
  expect(body.models).toEqual({ commander: 'qwen2.5:7b', departments: 'qwen2.5:7b', director: 'qwen2.5:7b', judge: 'qwen2.5:7b', agentReactions: 'qwen2.5:7b' });
  expect(body.apiKey).toBeUndefined();
  expect(body.anthropicKey).toBeUndefined();
});

test('Ollama chosen in Settings and never launched: the Digital twin tab and Studio post it, with no OpenAI key', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('paracosm:keyOverrides', JSON.stringify({ openai: 'sk-not-a-real-key-for-a-test' }));
  });
  const posted: Record<string, Record<string, unknown>> = {};
  for (const path of ['/api/quickstart/simulate-intervention', '/compile']) {
    await page.route(`**${path}`, async route => {
      posted[path] = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'The test holds this request.' }) });
    });
  }
  const chosen = { provider: 'ollama', model: 'qwen2.5:7b', baseUrl: 'http://127.0.0.1:11434' };
  await openSettings(page);
  await chooseOllama(page, chosen.model, chosen.baseUrl);

  await openSettings(page);
  await expect(ollama(page).getByText('In use', { exact: true })).toBeVisible();
  await expect(model(page)).toHaveValue(chosen.model);
  await expect(address(page)).toHaveValue(chosen.baseUrl);

  await page.goto('/sim?tab=quickstart&make=twin');
  await page.getByRole('button', { name: 'Patient · treatment' }).click();
  await pressTwinStart(page);
  const twin = '/api/quickstart/simulate-intervention';
  await expect.poll(() => posted[twin]).toBeTruthy();
  expect(posted[twin]).toMatchObject(chosen);
  expect(posted[twin].apiKey).toBeUndefined();

  await page.goto('/sim?tab=studio');
  await page.getByRole('option', { name: /^Template/ }).click();
  const keys = page.getByRole('group', { name: 'Save and run', exact: true });
  await expect(keys).toBeVisible();
  await expect(page.getByText('on your own key')).toHaveCount(0);
  await keys.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => posted['/compile'], { timeout: 30_000 }).toBeTruthy();
  expect(posted['/compile']).toMatchObject({ ...chosen, studio: true, webSearch: false });
  expect(posted['/compile'].apiKey).toBeUndefined();
});
