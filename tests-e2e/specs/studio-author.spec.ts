import { readFileSync } from 'node:fs';
import { expect, test, type FileChooser, type Page } from '@playwright/test';
import { lookOf, openTab, SERVERS } from '../support/frame.js';
import { FIGURES, measureText } from '../support/readability.js';

const capture = process.env.STUDIO_AUTHOR_CAPTURE;
const studio = '/sim?tab=studio';
const area = (page: Page) => page.getByRole('region', { name: 'Open a file', exact: true });
const instruction = 'Drop a saved run or a bundle of runs, up to 10 MB.';

function jsonFile(name: string, buffer: Buffer) {
  return { name, mimeType: 'application/json', buffer };
}

function bundle(count: number) {
  const fixture = JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-bundle.json', import.meta.url), 'utf8'));
  const artifacts = Array.from({ length: count }, (_, index) => {
    const run = fixture[index % fixture.length];
    return { ...run, metadata: { ...run.metadata, runId: `run_studio_${index}` } };
  });
  return jsonFile(`bundle-${count}.json`, Buffer.from(JSON.stringify({ bundleId: 'mars-fixture', artifacts })));
}

async function choose(page: Page, file: Parameters<FileChooser['setFiles']>[0], label = 'Choose a file') {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    area(page).getByRole('button', { name: label, exact: true }).click(),
  ]);
  await chooser.setFiles(file);
}

for (const width of [390, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test.describe(`Studio Author at ${width} px in the ${look} look`, () => {
      test.use({ viewport: { width, height: 900 }, colorScheme: look, reducedMotion: 'reduce' });

      test('shows one readable file area in the frame', async ({ page }) => {
        await page.goto(studio);
        const main = page.getByRole('main', { name: 'Studio', exact: true });
        const box = area(page);
        const line = box.getByText(instruction, { exact: true });
        const key = box.getByRole('button', { name: 'Choose a file', exact: true });
        await expect(line).toBeVisible();
        await expect(main.getByRole('tab', { name: 'Author' })).toHaveAttribute('aria-selected', 'true');
        await expect(main.getByRole('tab', { name: 'Branches' })).toBeVisible();
        await expect(main.getByRole('region', { name: 'How to author a RunArtifact JSON' })).toHaveCount(0);
        await expect(main.getByRole('link', { name: /Open Settings|Read the cookbook|Browse example scenarios/i })).toHaveCount(0);
        await expect(main.getByRole('button', { name: /Open a run file|Drop a paracosm RunArtifact JSON/ })).toHaveCount(0);
        await expect(box.locator('input[type="file"]')).toHaveAttribute('accept', '.json');

        expect((await lookOf(page)).scheme).toBe(look);
        const light = look === 'light';
        await expect(line).toHaveCSS('color', light ? 'rgb(26, 18, 8)' : 'rgb(245, 240, 228)');
        const [body] = await measureText(page, line, { unroundedContrast: true });
        expect(body?.ratio).toBeGreaterThanOrEqual(12);
        await expect(box).toHaveCSS('background-color', light ? 'rgb(243, 234, 218)' : 'rgb(20, 17, 14)');
        await expect(box).toHaveCSS('border-top-style', 'dashed');
        await expect(box).toHaveCSS('border-top-color', light ? 'rgb(106, 92, 68)' : 'rgb(168, 152, 120)');
        const target = (await key.boundingBox())!;
        expect(target.height).toBeGreaterThanOrEqual(FIGURES.phoneTarget);
        expect(target.width).toBeGreaterThanOrEqual(160);
        const header = (await page.locator('#root .sh-bar[data-measured]').boundingBox())!;
        const content = (await page.locator('#tabpanel-studio').boundingBox())!;
        expect(content.x).toBeGreaterThanOrEqual(header.x - 1);
        expect(content.x + content.width).toBeLessThanOrEqual(header.x + header.width + 1);

        const before = await box.boundingBox();
        const transfer = await page.evaluateHandle(() => {
          const data = new DataTransfer();
          data.items.add(new File(['{}'], 'drag.json', { type: 'application/json' }));
          return data;
        });
        await box.dispatchEvent('dragover', { dataTransfer: transfer });
        await expect(box.getByText('Drop to open', { exact: true })).toBeVisible();
        await expect(box).toHaveCSS('border-top-color', light ? 'rgb(107, 71, 0)' : 'rgb(232, 180, 74)');
        expect(await box.boundingBox()).toEqual(before);
        await transfer.dispose();
      });

      test('opens a run saved from Watch and focuses its heading', async ({ page }, testInfo) => {
        await page.goto(SERVERS.replay + studio);
        await openTab(page, 'library');
        await page.getByRole('region', { name: 'Saved runs' })
          .getByRole('link', { name: /(?=.*Aria Chen)(?=.*Dietrich Voss)(?=.*Mars Genesis)/i }).click();
        const watch = page.getByRole('main', { name: 'Watch', exact: true });
        await expect(watch).toBeVisible();
        await expect(page.getByRole('region', { name: 'Run status', exact: true })
          .getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();
        await page.getByRole('button', { name: 'Open run actions menu', exact: true }).click();
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('menuitem', { name: 'Save', exact: true }).click(),
        ]);
        const runFile = testInfo.outputPath(download.suggestedFilename());
        await download.saveAs(runFile);

        await openTab(page, 'studio');
        await choose(page, runFile);
        await expect(area(page).getByRole('status')).toHaveText('Opening the run on Watch…');
        const preview = page.getByRole('dialog', { name: 'Load simulation' });
        await preview.getByRole('button', { name: /^(Load|Load anyway|Replace current simulation)$/ }).click();
        await expect(preview).toBeHidden();
        await expect(watch.getByRole('heading', { name: 'Watch', level: 1, exact: true })).toBeFocused();
        await expect(page.getByRole('region', { name: 'Run status', exact: true })
          .getByRole('status', { name: /^Simulation status: Complete/ })).toBeVisible();
      });

      test('opens a bundle of 12 runs in Studio and focuses its loaded bar', async ({ page }) => {
        await page.goto(studio);
        await choose(page, bundle(12));
        const loaded = page.getByRole('region', { name: 'Loaded file', exact: true });
        await expect(loaded).toBeFocused();
        await expect(loaded.getByRole('status')).toHaveText('Opening the bundle of 12 runs in Studio…');
        await expect(loaded).toContainText('bundle-12.json · bundle of 12');
        await expect(page.getByRole('button', { name: 'Promote bundle (12)' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Compare bundle' })).toBeVisible();
      });

      test('names each refusal and lets the visitor pick again', async ({ page }) => {
        await page.goto(studio);
        const cases = [
          [jsonFile('notes.json', Buffer.from('These are notes.')), 'This file is not JSON.'],
          [jsonFile('mars.json', readFileSync(new URL('../../scenarios/mars.json', import.meta.url))), 'This JSON is not a run or a bundle of runs.'],
          [bundle(64), 'A bundle holds 50 runs at most; this one holds 64.'],
          [jsonFile('oversized.json', Buffer.alloc(14 * 1024 * 1024, 32)), 'This file is 14 MB; the most is 10 MB.'],
        ] as const;
        for (const [index, [file, reason]] of cases.entries()) {
          await choose(page, file, index === 0 ? 'Choose a file' : 'Choose another file');
          await expect(area(page).getByRole('status')).toHaveText(`⚠ ${reason}`);
          await expect(area(page).getByRole('button', { name: 'Choose another file', exact: true })).toBeEnabled();
        }
        await choose(page, bundle(12), 'Choose another file');
        await expect(page.getByRole('button', { name: 'Promote bundle (12)' })).toBeVisible();
      });

      test('captures Studio Author @studio-author-picture', async ({ page }) => {
        test.skip(!capture, 'Capture workflow only');
        await page.goto(studio);
        await expect(capture === 'before'
          ? page.getByRole('region', { name: 'How to author a RunArtifact JSON' })
          : area(page)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: `test-pictures/studio-author/${capture}-${width}-${look}.png` });
      });
    });
  }
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Studio Author fits 320 px in the ${colorScheme} look`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width: 320, height: 780 }, colorScheme });
    try {
      await page.goto(SERVERS.dashboard + studio);
      await expect(area(page).getByRole('button', { name: 'Choose a file', exact: true })).toBeVisible();
      const overflowing = await page.locator('html, body, #root, main, #tabpanel-studio')
        .evaluateAll(elements => elements.filter(el => el.scrollWidth > el.clientWidth).map(el => el.tagName));
      expect(overflowing).toEqual([]);
    } finally {
      await page.close();
    }
  });
}
