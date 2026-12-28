/**
 * Starting a run from the page as a visitor does: the Run tab's Start, the
 * one control that starts a new run. Start posts the run and the page opens
 * it on the Sim tab. The Digital twin tab has the same key in the same
 * place, which starts the twin its card holds.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { openTab } from './frame.js';

/** The Run tab's Start key. */
export const startKey = (page: Page): Locator => page.getByTestId('start-key');

/** The Digital twin tab's Start band, on the page while that tab shows. */
export const twinStartBand = (page: Page): Locator => page.locator('#run-panel-twin').getByTestId('start-band');

/** The Digital twin tab's Start key. */
export const twinStartKey = (page: Page): Locator => page.locator('#run-panel-twin').getByTestId('start-key');

/** Presses Start on the Digital twin tab once its card makes a run. */
export async function pressTwinStart(page: Page): Promise<void> {
  await expect(twinStartBand(page)).toHaveAttribute('data-state', 'ready');
  await twinStartKey(page).click();
}

/**
 * Waits until the Digital twin tab has handled its run's answer: from the
 * press until then the card's fields and keys are off, whichever tab of the
 * page is open.
 */
export async function twinAnswerHandled(page: Page): Promise<void> {
  await expect(page.locator('#run-panel-twin').getByRole('button', { name: 'Clear', exact: true, includeHidden: true })).toBeEnabled();
}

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
