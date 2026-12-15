/**
 * Steps the specs take in Library (/sim?tab=library): one table of runs,
 * one row a run, a run opened in a panel beside the list
 * (src/dashboard/src/components/library/LibraryTab.tsx and RunPanel.tsx).
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** The Library's heading, drawn once the tab has drawn. */
export function libraryHeading(page: Page): Locator {
  return page.locator('#tabpanel-library').getByRole('heading', { name: 'Library', level: 2 });
}

/** The open run's panel. */
export function runPanel(page: Page): Locator {
  return page.getByTestId('library-run-panel');
}

/**
 * A key of the open run. From 600 px each stands in the panel's row of
 * keys; on a phone Watch stands alone and every other key is in the More
 * menu, which this opens.
 */
export async function runKey(page: Page, name: string): Promise<Locator> {
  if ((page.viewportSize()?.width ?? 1440) >= 600 || name === 'Watch') return runPanel(page).getByRole('button', { name, exact: true });
  const more = runPanel(page).getByRole('button', { name: 'More', exact: true });
  if (await more.getAttribute('aria-expanded') !== 'true') await more.click();
  return page.getByRole('menu', { name: 'More' }).getByRole('menuitem', { name, exact: true });
}

/** The first row of the Library whose name holds `name`. */
export function runRow(page: Page, name: string | RegExp): Locator {
  return page.locator('#tabpanel-library tbody tr[data-run-card]').and(page.getByRole('row', { name })).first();
}

/** Opens the first row whose name holds `name`, and answers its panel. */
export async function openRun(page: Page, name: string | RegExp): Promise<Locator> {
  await runRow(page, name).click();
  const panel = runPanel(page);
  await expect(panel).toBeVisible();
  return panel;
}

/** The open run's Watch key: a link to its saved replay, or a key that puts the browser's copy on Watch. */
export function watchKey(page: Page): Locator {
  return runPanel(page).getByRole('link', { name: 'Watch', exact: true })
    .or(runPanel(page).getByRole('button', { name: 'Watch', exact: true }));
}

/** The rows of the runs this browser keeps and the server does not. */
export function keptRows(page: Page): Locator {
  return page.getByRole('region', { name: 'Kept in this browser only', exact: true }).locator('tbody tr[data-run-card]');
}

/**
 * Presses Watch in the open run's panel; when the page asks whether the
 * kept run should replace the run on screen, `answer` answers it.
 */
export async function pressWatch(page: Page, answer: 'Replace' | 'Keep it' = 'Replace'): Promise<void> {
  await watchKey(page).click();
  const question = page.getByRole('alertdialog', { name: 'Replace the run on screen with this one?' });
  if (await question.waitFor({ timeout: 1_500 }).then(() => true, () => false)) {
    await question.getByRole('button', { name: answer, exact: true }).click();
  }
}

/**
 * Leaves the runs this browser keeps as runs only it holds: their launch
 * key and the replay they were written from are dropped, as for a run the
 * server has let go of.
 */
export async function keepOnlyInBrowser(page: Page): Promise<void> {
  // The copy is written once the page has read the server's example runs, which can be after the run reads Complete.
  await page.waitForFunction(() => JSON.parse(window.localStorage.getItem('paracosm-local-history-v2') ?? '[]').length > 0);
  await page.evaluate(() => {
    const key = 'paracosm-local-history-v2';
    const ring = JSON.parse(window.localStorage.getItem(key) ?? '[]') as Array<Record<string, unknown>>;
    window.localStorage.setItem(key, JSON.stringify(ring.map(({ runKey, replayId, ...entry }) => {
      void runKey;
      void replayId;
      return entry;
    })));
  });
}

/** The Export menu's three files, by their names. */
export const EXPORTS = { json: 'Run file (.json)', html: 'Report (.html)', pdf: 'Report (.pdf)' } as const;

/** Presses Export in the open run's panel, then the file named `format`; resolves to its download. */
export async function exportRun(page: Page, format: keyof typeof EXPORTS) {
  const panel = runPanel(page);
  await panel.getByRole('button', { name: 'Export', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    // The menu stands over the whole window, outside the panel.
    page.getByRole('menu', { name: 'Export' }).getByRole('menuitem', { name: EXPORTS[format], exact: true }).click(),
  ]);
  return download;
}
