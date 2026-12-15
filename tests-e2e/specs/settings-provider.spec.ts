/**
 * Settings on a dashboard on this computer lists the providers the server
 * reads from AgentOS, Ollama among them. Choosing Ollama shows a field for
 * the model and one for the address in place of the OpenAI and Anthropic key
 * fields, and Launch posts the provider, the model and the address with no
 * OpenAI key. The choice holds from the moment it is made, with no launch:
 * Settings shows it after a reload, and the Digital twin tab and Studio's
 * Run send their model calls there.
 *
 * Runs against the local server (port 3456, local mode). With
 * SETTINGS_PROVIDER_PICTURES set to a name (`before`, `after`), the
 * pictures test captures the provider row and the key group at 390 and
 * 1440 px in both looks into test-pictures/settings-provider/, choosing
 * Ollama when the page lists it; the workflow
 * .github/workflows/settings-provider-pictures.yml runs it on the base and
 * on the head of a pull request.
 */
import { expect, test, type Page } from '@playwright/test';
import { SERVERS } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the local server.');
test.use({ baseURL: SERVERS.dashboard });

const providerSelect = (page: Page) => page.locator('#provider-select');
const launchButton = (page: Page) => page.getByRole('button', { name: 'Launch simulation', exact: true });

async function openSettings(page: Page): Promise<void> {
  await page.goto('/sim?tab=settings');
  await expect(providerSelect(page)).toBeVisible();
  await expect(launchButton(page)).toBeEnabled({ timeout: 30_000 });
}

/** The computed font size of `selector`'s first match, in pixels. */
async function fontSize(page: Page, selector: string): Promise<number> {
  return page.locator(selector).first().evaluate(el => Number.parseFloat(getComputedStyle(el).fontSize));
}

test('Settings lists AgentOS’s providers, and Ollama takes a model and an address in place of the key fields', async ({ page }) => {
  await openSettings(page);
  const select = providerSelect(page);
  await expect(select.locator('option[value="ollama"]')).toHaveText('Ollama (this computer)');
  for (const id of ['openai', 'anthropic', 'gemini', 'groq']) {
    await expect(select.locator(`option[value="${id}"]`), `${id} is listed`).toHaveCount(1);
  }
  await expect(page.locator('#key-openai')).toBeVisible();

  await select.selectOption('ollama');
  await expect(page.locator('#provider-model-input')).toBeVisible();
  await expect(page.locator('#provider-model-input')).toHaveAttribute('placeholder', /\S/);
  await expect(page.locator('#provider-base-url-input')).toHaveAttribute('placeholder', 'http://localhost:11434');
  await expect(page.locator('#key-openai')).toHaveCount(0);
  await expect(page.locator('#key-anthropic')).toHaveCount(0);
  await expect(page.locator('#key-serper')).toBeVisible();
  await expect(page.getByTestId('settings-provider-key-note')).toContainText('needs no key');

  // The additions read at the readable sizes: labels and hints 15 px, fields 18 px.
  expect(await fontSize(page, 'label[for="provider-model-input"]')).toBeGreaterThanOrEqual(15);
  expect(await fontSize(page, '#provider-model-hint')).toBeGreaterThanOrEqual(15);
  expect(await fontSize(page, '#provider-base-url-hint')).toBeGreaterThanOrEqual(15);
  expect(await fontSize(page, '#provider-model-input')).toBeGreaterThanOrEqual(18);
  expect(await fontSize(page, '[data-testid="settings-provider-key-note"]')).toBeGreaterThanOrEqual(15);

  await select.selectOption('openai');
  await expect(page.locator('#key-openai')).toBeVisible();
  await expect(page.locator('#provider-model-input')).toHaveCount(0);
});

test('Launch on Ollama posts the provider, the model and the address, and no OpenAI key', async ({ page }) => {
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
  await providerSelect(page).selectOption('ollama');
  await page.locator('#provider-model-input').fill('qwen2.5:7b');
  await page.locator('#provider-base-url-input').fill('http://127.0.0.1:11434');
  await launchButton(page).click();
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
  await providerSelect(page).selectOption('ollama');
  await page.locator('#provider-model-input').fill(chosen.model);
  await page.locator('#provider-base-url-input').fill(chosen.baseUrl);

  await openSettings(page);
  await expect(providerSelect(page)).toHaveValue('ollama');
  await expect(page.locator('#provider-model-input')).toHaveValue(chosen.model);
  await expect(page.locator('#provider-base-url-input')).toHaveValue(chosen.baseUrl);

  await page.goto('/sim?tab=quickstart&make=twin');
  await page.getByRole('button', { name: 'Patient · treatment' }).click();
  await page.getByRole('button', { name: 'Run digital twin' }).click();
  const twin = '/api/quickstart/simulate-intervention';
  await expect.poll(() => posted[twin]).toBeTruthy();
  expect(posted[twin]).toMatchObject(chosen);
  expect(posted[twin].apiKey).toBeUndefined();

  await page.goto('/sim?tab=studio&make=scenario');
  await page.getByRole('button', { name: /^Template/ }).click();
  const keys = page.getByRole('group', { name: 'Save and run', exact: true });
  await expect(keys).toBeVisible();
  await expect(page.getByText('on your own key')).toHaveCount(0);
  await keys.getByRole('button', { name: 'Run', exact: true }).click();
  await expect.poll(() => posted['/compile'], { timeout: 30_000 }).toBeTruthy();
  expect(posted['/compile']).toMatchObject({ ...chosen, studio: true, webSearch: false });
  expect(posted['/compile'].apiKey).toBeUndefined();
});

test('pictures of the provider row and the key group', async ({ page }) => {
  const name = process.env.SETTINGS_PROVIDER_PICTURES;
  test.skip(!name, 'Set SETTINGS_PROVIDER_PICTURES to capture the pictures.');
  await openSettings(page);
  const select = providerSelect(page);
  // Anthropic is listed once the list is in: on the base it is written in
  // the page, on the head it comes with the server's list, Ollama with it.
  await expect(select.locator('option[value="anthropic"]')).toHaveCount(1);
  if (await select.locator('option[value="ollama"]').count() > 0) {
    await select.selectOption('ollama');
    await page.locator('#provider-model-input').fill('qwen2.5:14b');
  }
  for (const viewport of [{ width: 390, height: 1400 }, { width: 1440, height: 1100 }]) {
    await page.setViewportSize(viewport);
    for (const look of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
      await expect(page.locator('html')).toHaveCSS('color-scheme', look);
      await select.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        const row = document.querySelector('#provider-select')?.closest('fieldset');
        row?.scrollIntoView({ block: 'start' });
      });
      await page.screenshot({ path: `test-pictures/settings-provider/${name}-${viewport.width}-${look}.png`, animations: 'disabled' });
    }
  }
});
