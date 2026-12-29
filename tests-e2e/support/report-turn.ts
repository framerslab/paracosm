/**
 * The report shows one turn at a time (components/result/TurnStage.tsx): the
 * ways a spec brings a turn on, and the key that runs again from it.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** The turn the report on screen shows. */
export const reportStage = (page: Page): Locator => page.locator('#tabpanel-reports').getByTestId('turn-stage');

/** Opens a turn of the report on screen by its address, as a link to it does. */
export async function openReportTurn(page: Page, turn: number): Promise<Locator> {
  const stage = reportStage(page);
  await expect(stage).toBeAttached({ timeout: 30_000 });
  await page.evaluate(number => { window.location.hash = `turn-${number}`; }, turn);
  await expect(stage).toHaveAttribute('data-turn', String(turn));
  return stage;
}

/** The key of the turn on screen that runs the finished run again from it. */
export const runAgainKey = (page: Page, turn: number): Locator =>
  reportStage(page).getByRole('button', { name: `Run again from turn ${turn}`, exact: true });

/** Opens a turn of the report on screen and presses its key that runs again from it. */
export async function runAgainFrom(page: Page, turn: number): Promise<void> {
  await openReportTurn(page, turn);
  await runAgainKey(page, turn).click();
}
