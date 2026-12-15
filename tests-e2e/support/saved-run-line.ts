/**
 * The line over a saved run (ReplayBanner.tsx), as each width shows it.
 */
import type { Locator, Page } from '@playwright/test';

/** On a phone one row, "Saved run ...", whose sentence opens from it; from 600 px the whole sentence, "Watching a saved run ...". */
export function savedRunLine(page: Page): Locator {
  const phone = (page.viewportSize()?.width ?? 1440) < 600;
  return page.getByRole('region', { name: 'Run', exact: true })
    .getByRole(phone ? 'button' : 'status').filter({ hasText: phone ? /^Saved run/ : /^Watching a saved run/ });
}
