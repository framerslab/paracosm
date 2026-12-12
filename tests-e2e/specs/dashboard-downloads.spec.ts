import { readFileSync } from 'node:fs';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { openTab, waitForRunConnection } from '../support/frame.js';
import { ARIA, pairRunFrames } from '../support/pair-run.js';
import { framesToSimEvents } from '../support/run-frames.js';

const scenario = JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8'));
const draft = JSON.parse(readFileSync(new URL('../../scenarios/submarine.json', import.meta.url), 'utf8'));
const citation = { text: scenario.labels.name, url: scenario.sourceUrl };
const events = framesToSimEvents(pairRunFrames()).map(event =>
  event.type === 'specialist_done' && event.leader === ARIA.name
    && event.data?.department === 'engineering' && event.data.turn === 1
    ? { ...event, data: { ...event.data, citations: 1, citationList: [citation] } }
    : event,
);
const savedRun = {
  schemaVersion: 3,
  scenario: { id: scenario.id, version: scenario.version, shortName: scenario.labels.shortName },
  events,
  results: [],
  verdict: null,
};

async function loadSavedRun(page: Page, run: object = savedRun) {
  await page.goto('/sim?tab=sim');
  await waitForRunConnection(page);
  await openTab(page, 'studio');
  const preview = await showSavedRunPreview(page, run);
  await preview.getByRole('button', { name: /^(Load|Load anyway|Replace current simulation)$/ }).click();
  await expect(preview).toBeHidden();
}

async function showSavedRunPreview(page: Page, run: object = savedRun) {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose a file', exact: true }).click(),
  ]);
  await chooser.setFiles({
    name: 'saved-run.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(run)),
  });
  return page.getByRole('dialog', { name: 'Load simulation' });
}

/** Observe the native anchor click while allowing the browser to download the file. */
async function downloadJsonFrom(page: Page, button: Locator, filename: string) {
  const lifecycle = await page.evaluateHandle(() => {
    const state = { attachedAtClick: false, revokedAfterClick: null as boolean | null };
    const click = HTMLAnchorElement.prototype.click;
    const revoke = URL.revokeObjectURL;
    const revoked = new Set<string>();
    URL.revokeObjectURL = (url) => {
      revoked.add(url);
      revoke.call(URL, url);
    };
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) {
        click.call(this);
        return;
      }
      const url = this.href;
      state.attachedAtClick = this.isConnected;
      HTMLAnchorElement.prototype.click = click;
      queueMicrotask(() => {
        state.revokedAfterClick = revoked.has(url);
        URL.revokeObjectURL = revoke;
      });
      click.call(this);
    };
    return state;
  });

  try {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      (async () => {
        await button.click();
        expect(await lifecycle.jsonValue(), 'the anchor is attached at click and its blob URL survives the handler')
          .toEqual({ attachedAtClick: true, revokedAfterClick: false });
      })(),
    ]);
    expect(download.suggestedFilename()).toBe(filename);
    return JSON.parse(readFileSync(await download.path(), 'utf8'));
  } finally {
    await lifecycle.dispose();
  }
}

test('Studio downloads a scenario through an attached link', async ({ page }) => {
  // The scenario opens in Studio's creator under an id of its own, so it is not a built-in's copy.
  const own = { ...draft, id: 'downloads-station' };
  await page.goto('/sim?tab=studio');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Choose a file', exact: true }).click(),
  ]);
  await chooser.setFiles({
    name: 'downloads-station.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(own, null, 2)),
  });
  const keys = page.getByRole('group', { name: 'Save and run', exact: true });
  const filename = 'downloads-station.json';
  const data = await downloadJsonFrom(page, keys.getByRole('button', { name: 'Download', exact: true }), filename);
  expect(data).toEqual(own);
  await expect(page.getByText(`Downloaded ${filename}`, { exact: true })).toBeVisible();
});

test('References downloads the cited source through an attached link', async ({ page }) => {
  await loadSavedRun(page);
  await page.getByRole('button', { name: 'Open References list (1 sources)' }).click();
  const dialog = page.getByRole('dialog', { name: 'References · 1' });
  const data = await downloadJsonFrom(page, dialog.getByRole('button', { name: 'EXPORT JSON', exact: true }), 'paracosm-references.json');
  expect(data.provenance).toEqual({ aiGenerated: true, generator: 'paracosm', models: {} });
  expect(data.references).toEqual([{
    ...citation,
    n: 1,
    departments: ['engineering'],
    actorNames: [ARIA.name],
  }]);
});

test('Save downloads the simulation through an attached link', async ({ page }) => {
  await loadSavedRun(page);
  await page.getByRole('button', { name: 'Open run actions menu' }).click();
  const filename = `${savedRun.scenario.shortName}-${events.length}events.json`;
  const data = await downloadJsonFrom(page, page.getByRole('menuitem', { name: 'Save', exact: true }), filename);
  const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  expect(data).toEqual({
    ...savedRun,
    provenance: { aiGenerated: true, generator: 'paracosm', models: {} },
    config: null,
    startedAt: expect.stringMatching(isoTime),
    completedAt: expect.stringMatching(isoTime),
  });
});

test('Save keeps the version of its scenario the run played, and Edit this scenario reads it from the file again', async ({ page }) => {
  const played = `sha256:${'0'.repeat(64)}`;
  // A file Watch saved: its run's first frame is not among its events, and its scenario names the version played.
  const run = { ...savedRun, scenario: { ...savedRun.scenario, sourceDigest: played }, events: events.filter(event => String(event.type) !== 'active_scenario') };
  await loadSavedRun(page, run);
  await page.getByRole('button', { name: 'Open run actions menu' }).click();
  const data = await downloadJsonFrom(page, page.getByRole('menuitem', { name: 'Save', exact: true }), `${savedRun.scenario.shortName}-${run.events.length}events.json`);
  expect(data.scenario).toEqual(run.scenario);
  await page.getByRole('button', { name: 'Open run actions menu' }).click();
  await page.getByRole('menuitem', { name: 'Edit this scenario', exact: true }).click();
  await expect(page.getByTestId('kind-line')).toContainText(`This run played an earlier version of ${scenario.labels.name}. This is the version the server holds now.`);
});

test('Toolbox shows its error when the browser cannot create the download URL', async ({ page }) => {
  await loadSavedRun(page);
  await page.getByRole('button', { name: /^Open Forged Toolbox/ }).click();
  const toolbox = page.getByRole('dialog', { name: /^Forged toolbox, / });
  await page.evaluate(() => {
    URL.createObjectURL = () => { throw new Error('Could not create the download URL'); };
  });
  await toolbox.getByRole('button', { name: 'Export JSON', exact: true }).click();
  await expect(toolbox.getByText('Could not export. Try again.', { exact: true }).filter({ visible: true })).toBeVisible();
});


for (const width of [390, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test(`the saved run preview and References return focus at ${width}px in ${look}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
      await page.goto('/sim?tab=sim');
      await waitForRunConnection(page);
      await openTab(page, 'studio');
      const picker = page.getByRole('button', { name: 'Choose a file', exact: true });
      async function dismiss(dialog: Locator, way: string, close: string) {
        await expect(dialog).toBeVisible();
        if (way === 'Escape') await page.keyboard.press('Escape');
        if (way === 'outside') await page.mouse.click(3, 3);
        if (way === 'close') await dialog.getByRole('button', { name: close, exact: true }).click();
        await expect(dialog).toBeHidden();
      }
      for (const way of ['Escape', 'outside', 'close']) {
        await test.step(`dismiss the file preview with ${way}`, async () => {
          await dismiss(await showSavedRunPreview(page), way, 'Close load preview');
          await expect(picker).toBeFocused();
        });
      }
      const preview = await showSavedRunPreview(page);
      await preview.getByRole('button', { name: /^(Load|Load anyway|Replace current simulation)$/ }).click();
      const references = page.getByRole('button', { name: 'Open References list (1 sources)' });
      for (const way of ['Escape', 'outside', 'close']) {
        await references.click();
        await dismiss(page.getByRole('dialog', { name: 'References · 1' }), way, 'Close');
        await expect(references).toBeFocused();
      }
    });
  }
}
