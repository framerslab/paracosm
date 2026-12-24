/**
 * What a person does in Settings, for the specs that pass through it: a key
 * saved in its row, one taken away, the runs sent to another provider, the
 * cost choice, the rows of Stored data, and the run form opened from its shut
 * row. Each names a
 * control by what the page calls it, as a person or a screen reader finds it.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** The whole tab, its tab row included. */
export const SETTINGS_SCREEN = '[data-testid="settings-screen"]';

/** The names Settings gives the providers and the search services whose keys a tab keeps. */
export const KEY_LABELS = {
  openai: 'OpenAI', anthropic: 'Anthropic', serper: 'Serper', tavily: 'Tavily', firecrawl: 'Firecrawl', cohere: 'Cohere',
} as const;
export type KeyName = keyof typeof KEY_LABELS;

export const keyGroup = (page: Page): Locator => page.getByRole('group', { name: 'API keys', exact: true });
export const searchGroup = (page: Page): Locator => page.getByRole('group', { name: 'Web search', exact: true });
export const modelGroup = (page: Page): Locator => page.getByRole('group', { name: 'Models and cost', exact: true });
/** What the next runs use, at the tab row's end. */
export const runStatus = (page: Page): Locator => page.getByTestId('settings-status');
/** The status as it is drawn. Once a press here changed it, the change is said to a screen reader in a sentence beside these words. */
export const statusWords = (page: Page): Locator => runStatus(page).locator('[data-part="words"]');

/** A key's row. */
export const keyRow = (page: Page, name: KeyName): Locator => page.locator(`[data-key="${name}"]`);
/** The field of a key's row, where the row holds one. */
export const keyField = (page: Page, name: KeyName): Locator => page.locator(`input#key-${name}`);
/** Where a link into Settings puts the focus: the row's field, else Replace on a refused key, Show on a saved one, Add key with neither. */
export const keyControl = (page: Page, name: KeyName): Locator => page.locator(`#key-${name}`);
/** A control of a key's row, by its word: Show, Hide, Copy, Remove, Replace, Add, Save. */
export const keyButton = (page: Page, word: string, name: KeyName): Locator =>
  page.getByRole('button', { name: `${word} ${KEY_LABELS[name]} key`, exact: true });

/** Answers the consent bar where it shows, so it stands over nothing. */
export async function answerConsent(page: Page): Promise<void> {
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  await reject.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
  if (await reject.isVisible()) await reject.click();
}

/** Opens a key's field where its row keeps it behind Add key, and the row where Web search keeps it behind its own button. */
export async function openKeyField(page: Page, name: KeyName): Promise<Locator> {
  const field = keyField(page, name);
  const add = keyButton(page, 'Add', name);
  if (name !== 'openai' && name !== 'anthropic') {
    const more = searchGroup(page).getByRole('button', { name: 'Add a search key', exact: true });
    await expect(field.or(add).or(more).first()).toBeVisible();
    if (!(await field.isVisible()) && !(await add.isVisible())) await more.click();
  }
  await expect(field.or(add)).toBeVisible();
  if (!(await field.isVisible())) await add.click();
  await expect(field).toBeVisible();
  return field;
}

/** Saves a key in its row, with Enter. */
export async function saveKey(page: Page, name: KeyName, key: string): Promise<void> {
  const field = await openKeyField(page, name);
  await field.fill(key);
  await field.press('Enter');
  await expect(keyButton(page, 'Remove', name)).toBeVisible();
}

/** Takes a key away, and answers its row's question. */
export async function removeKey(page: Page, name: KeyName): Promise<void> {
  await keyButton(page, 'Remove', name).click();
  await keyRow(page, name).getByRole('button', { name: 'Remove key', exact: true }).click();
  await expect(keyButton(page, 'Remove', name)).toHaveCount(0);
}

/** Sends the runs to a provider whose key is saved, from its row. */
export async function useForRuns(page: Page, name: 'openai' | 'anthropic'): Promise<void> {
  await page.getByRole('button', { name: `Use ${KEY_LABELS[name]} for runs`, exact: true }).click();
  await expect(keyRow(page, name).getByText('In use', { exact: true })).toBeVisible();
}

export type CostChoice = 'economy' | 'balanced' | 'quality' | 'deterministic_first';
const CHOICES: Readonly<Record<CostChoice, string>> = {
  economy: 'Economy', balanced: 'Balanced', quality: 'Quality', deterministic_first: 'Deterministic first',
};
/** The list the four cost choices are on a phone. */
const choiceList = (page: Page): Locator => modelGroup(page).locator('select#economics-select');

/** Chooses one of the four, in the row or, on a phone, in the list. */
export async function chooseCost(page: Page, choice: CostChoice): Promise<void> {
  if (await choiceList(page).isVisible()) await choiceList(page).selectOption(choice);
  else await modelGroup(page).getByRole('radio', { name: CHOICES[choice], exact: true }).click();
}

export async function expectCost(page: Page, choice: CostChoice): Promise<void> {
  await expect(choiceList(page)).toHaveValue(choice);
  if (!(await choiceList(page).isVisible())) {
    await expect(modelGroup(page).getByRole('radio', { name: CHOICES[choice], exact: true })).toHaveAttribute('aria-checked', 'true');
  }
}

/** The switch that lets a run search the web; none while there is no key it could search with. */
export const searchSwitch = (page: Page): Locator => page.getByRole('switch', { name: 'Web search', exact: true });

export const storedGroup = (page: Page): Locator => page.getByRole('group', { name: 'Stored data', exact: true });
/** A row of Stored data. */
export const storedRow = (page: Page, id: 'runs' | 'run-on-screen' | 'admin-token' | 'server-data'): Locator =>
  storedGroup(page).locator(`[data-stored="${id}"]`);
/** What a row says of what it holds. */
export const storedLine = (page: Page, id: Parameters<typeof storedRow>[1]): Locator => storedRow(page, id).locator('[data-part="line"]');
/** What a row says of the last thing done in it. */
export const storedNote = (page: Page, id: Parameters<typeof storedRow>[1]): Locator => storedRow(page, id).getByRole('status').last();
export const clearRunButton = (page: Page): Locator => storedGroup(page).getByRole('button', { name: 'Clear the run on screen', exact: true });
export const clearKeptButton = (page: Page): Locator => storedGroup(page).getByRole('button', { name: 'Clear runs kept in this browser', exact: true });
export const deleteServerButton = (page: Page): Locator => storedGroup(page).getByRole('button', { name: 'Delete server data', exact: true });

/** Clears the run on screen, and answers its row's question. */
export async function clearRunOnScreen(page: Page): Promise<void> {
  await clearRunButton(page).click();
  await storedRow(page, 'run-on-screen').getByRole('button', { name: 'Clear it', exact: true }).click();
}

/** Deletes the server's data, and answers its row's question. */
export async function deleteServerData(page: Page): Promise<void> {
  await deleteServerButton(page).click();
  await storedRow(page, 'server-data').getByRole('button', { name: 'Delete for everyone', exact: true }).click();
}

/** The field of the admin token's row, open in it once Add token or Replace is pressed. */
export const tokenField = (page: Page): Locator => page.locator('input#admin-token');
export const openTokenButton = (page: Page): Locator => storedRow(page, 'admin-token').getByRole('button', { name: /^(?:Add|Replace) admin token$/ });
export async function openTokenField(page: Page): Promise<Locator> {
  await openTokenButton(page).click();
  await expect(tokenField(page)).toBeFocused();
  return tokenField(page);
}

/** The shut row the run form stands behind. */
export const runFormRow = (page: Page): Locator => page.getByRole('button', { name: /^Set up a run here/ });
/** The run form's Launch, whichever word it says while the scenario loads. */
export const launchKey = (page: Page): Locator => page.getByRole('button', { name: /Launch simulation|Loading scenario/i });

/** Opens the run form, where it is shut, and waits until it can launch, or with `loaded` false only until it is drawn. */
export async function openRunForm(page: Page, { loaded = true }: { loaded?: boolean } = {}): Promise<Locator> {
  if (await runFormRow(page).getAttribute('aria-expanded') !== 'true') await runFormRow(page).click();
  if (loaded) await expect(launchKey(page)).toBeEnabled({ timeout: 30_000 });
  else await expect(launchKey(page)).toBeVisible();
  return launchKey(page);
}
