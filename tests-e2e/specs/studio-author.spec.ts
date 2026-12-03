import { expect, test, type Page } from '@playwright/test';
import { lookOf, openTab, SERVERS } from '../support/frame.js';
import { FIGURES, measureText } from '../support/readability.js';

const capture = process.env.STUDIO_AUTHOR_CAPTURE;
const studio = '/sim?tab=studio';
const guide = (page: Page) => page.getByRole('region', { name: 'How to author a RunArtifact JSON' });
const openSettings = (page: Page) => guide(page).getByRole('link', { name: /^Open Settings/ });
const steps = [
  'Choose a scenario on Run. Use the Scenario picker or select Write your own.',
  'Press Start. The run plays on Watch.',
  'Save the run file. Open the run actions menu and select Save to download the JSON file.',
  'Open the file in Studio. Select Open a run file and pick the JSON you downloaded.',
];

for (const width of [390, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test.describe(`Studio Author at ${width} px in the ${look} look`, () => {
      test.use({ viewport: { width, height: 900 }, colorScheme: look, reducedMotion: 'reduce' });

      test('opens Settings in the dashboard and focuses its heading', async ({ page }) => {
        await page.goto(studio);
        const key = openSettings(page);
        await expect(key).toHaveAttribute('href', '?tab=settings');
        const documentBefore = await page.evaluateHandle(() => document);
        await key.click();
        await expect(page).toHaveURL('/sim?tab=settings');
        const settings = page.getByRole('main', { name: 'Settings', exact: true });
        const heading = settings.getByRole('heading', { name: 'Settings', level: 1, exact: true });
        await expect(heading).toBeVisible();
        await expect(heading).toBeFocused();
        await expect(settings.getByRole('tab', { name: 'Settings', exact: true })).toHaveAttribute('aria-selected', 'true');
        expect(await documentBefore.evaluate(previous => previous === document)).toBe(true);
        await documentBefore.dispose();
      });

      test('draws a readable Open Settings key', async ({ page }) => {
        await page.goto(studio);
        const key = openSettings(page);
        await expect(key).toBeVisible();
        expect((await lookOf(page)).scheme).toBe(look);
        const [label] = await measureText(page, key, { unroundedContrast: true });
        expect(label?.ratio, 'text contrast').toBeGreaterThanOrEqual(FIGURES.otherRatio);
        expect(label?.px, 'text size in px').toBeGreaterThanOrEqual(FIGURES.otherPx);
        expect((await key.boundingBox())?.height, 'key height in px').toBeGreaterThanOrEqual(FIGURES.phoneTarget);
        await expect(key).toHaveAccessibleName('Open Settings');
      });

      test('names the controls for opening a saved run', async ({ page }, testInfo) => {
        await page.goto(SERVERS.replay + studio);
        await expect.soft(guide(page).getByRole('listitem')).toHaveText(steps);
        await expect(page.getByRole('button', { name: 'Open a run file', exact: true })).toBeVisible();
        await openTab(page, 'quickstart');
        const run = page.getByRole('main', { name: 'Run', exact: true });
        const picker = width < 600
          ? run.getByRole('combobox', { name: 'Scenario', exact: true })
          : run.getByRole('button', { name: /^Scenario: / });
        await expect(picker).toBeVisible();
        await expect(run.getByRole('button', { name: 'Write your own', exact: true })).toBeVisible();
        await expect(run.getByRole('button', { name: /^Start\b/ })).toBeVisible();

        // Use a completed Mars Genesis run from the shared-run fixture.
        await openTab(page, 'library');
        await page.getByRole('region', { name: 'Saved runs' })
          .getByRole('link', { name: /(?=.*Aria Chen)(?=.*Dietrich Voss)(?=.*Mars Genesis)/i }).click();
        await expect(page.getByRole('main', { name: 'Watch', exact: true })).toBeVisible();
        const status = page.getByRole('region', { name: 'Run status', exact: true });
        await expect(status.getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();
        await page.getByRole('button', { name: 'Open run actions menu', exact: true }).click();
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('menuitem', { name: 'Save', exact: true }).click(),
        ]);
        const filename = download.suggestedFilename();
        expect(filename).toMatch(/\.json$/);
        const runFile = testInfo.outputPath(filename);
        await download.saveAs(runFile);
        await openTab(page, 'studio');
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser'),
          page.getByRole('button', { name: 'Open a run file', exact: true }).click(),
        ]);
        await chooser.setFiles(runFile);
        await expect(page.getByRole('dialog', { name: 'Load simulation' })).toBeVisible();
      });

      test('captures the Author guide @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await page.evaluate(() => document.fonts.ready);
        await guide(page).screenshot({ path: `test-pictures/studio-author/${capture}-${width}-${look}.png` });
      });
    });
  }
}
