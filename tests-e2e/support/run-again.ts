/**
 * Run again, which stands in the header's run actions menu once the page's run
 * is over (RunAgainItem.tsx), and the mark on the menu's key that says it is.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** Shown once the page's run is over: the run actions key, marked as holding Run again. */
export const finishedRun = (page: Page): Locator => page.locator('#run-actions-key[data-run-over="true"]');

/**
 * Run again's item, with the menu opened where it is closed: across the page
 * load a start makes, and once the run that plays is over.
 */
export async function againItem(page: Page): Promise<Locator> {
  const item = page.getByRole('menuitem').filter({ hasText: 'Spin up a new run' });
  const menu = page.getByRole('button', { name: 'Open run actions menu' });
  await expect(async () => {
    if (!(await item.isVisible()) && await menu.isVisible()) await menu.click({ timeout: 2_000 });
    await expect(item).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 45_000 });
  return item;
}
