/**
 * Starting a run from the page as a visitor does: the Run tab's Start, the
 * one control that starts a new run. Start posts the run and the page opens
 * it on the Sim tab.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { openTab } from './frame.js';

/** The Run tab's Start key. */
export const startKey = (page: Page): Locator => page.getByTestId('start-key');

/** The Sim tab's empty state: no run on the page. */
export const noRunOnPage = (page: Page): Locator => page.getByRole('heading', { name: 'No run yet.', exact: true });

/** Opens the Run tab from any tab of the page, on its Simulation tab, where Start is. */
export async function openRunTab(page: Page): Promise<void> {
  await openTab(page, 'quickstart');
  const simulation = page.getByRole('tablist', { name: 'Run sections', exact: true }).getByRole('tab', { name: /^Simulation\b/ });
  if (await simulation.getAttribute('aria-selected') !== 'true') await simulation.click();
}

/** Opens the Run tab and presses Start once it can be pressed. */
export async function pressStart(page: Page): Promise<void> {
  await openRunTab(page);
  await expect(startKey(page)).toBeEnabled();
  await startKey(page).click();
}
