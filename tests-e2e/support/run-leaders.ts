/**
 * The leaders of a run on the Run tab, as a visitor edits them: each card's
 * Edit turns it into its form in place (LeaderForm.tsx), and from three
 * leaders the visitor can write the run's leaders themselves.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** The leaders' part of the Run tab's first screen. */
export const leadersPart = (page: Page): Locator => page.getByTestId('leaders');

/** The key that opens the form of the leader in a place of the run, counted from 1. */
export const editLeaderKey = (page: Page, place: number): Locator => leadersPart(page).locator(`[data-edit-place="${place}"]`);

/** A text field of the open leader's form, by its label: Name, Title, Orders, or the scenario's word for a colony. */
export const leaderField = (page: Page, label: string): Locator =>
  leadersPart(page).getByTestId('leader-form').getByRole('textbox', { name: label, exact: true });

/**
 * Opens the form of the leader in a place of the run. A form open on another
 * card shuts. Under 1,100 px a pair shows one card at a time, under a switch
 * of two keys: the leader's own is pressed first.
 */
export async function openLeaderForm(page: Page, place: number): Promise<void> {
  const edit = editLeaderKey(page, place);
  const show = leadersPart(page).getByRole('tab').nth(place - 1);
  await expect(edit.or(show).first()).toBeVisible();
  if (!(await edit.isVisible())) await show.click();
  await edit.click();
  await expect(leaderField(page, 'Name')).toBeFocused();
}

/** Has the visitor write a run of `size` leaders, three to eight, each on a card of its own. */
export async function writeOwnLeaders(page: Page, size: number): Promise<void> {
  await page.getByRole('spinbutton', { name: 'Number of leaders', exact: true }).fill(String(size));
  await leadersPart(page).getByRole('button', { name: 'Write them yourself', exact: true }).click();
  await expect(leadersPart(page).getByRole('article')).toHaveCount(size);
  await expect(editLeaderKey(page, 1)).toBeFocused();
}
