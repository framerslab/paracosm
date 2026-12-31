import { expect, type Page } from '@playwright/test';
import { TAB_NAMES } from '../../src/dashboard/src/components/layout/frameWords.js';
import type { ScenarioClientPayload } from '../../src/dashboard/src/hooks/useScenario.js';
import type { DashboardTab } from '../../src/dashboard/src/tab-routing.js';

export const SERVERS = {
  dashboard: 'http://127.0.0.1:3456',
  admin: 'http://127.0.0.1:3461',
  replay: 'http://127.0.0.1:3462',
  consent: 'http://127.0.0.1:3464',
  demo: 'http://127.0.0.1:3470',
} as const;

export const ENTRY_SCRIPT = '**/assets/index-*.js';

export async function holdScript(page: Page, ms: number): Promise<void> {
  await page.route(ENTRY_SCRIPT, async (route) => {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });
}

/**
 * A browser that spares its connection (`saveData`): the dashboard asks for a
 * tab's code as its key is come to, and not ahead of it. A test that holds or
 * refuses a tab's files opens its page this way, so none of them is in before
 * the test says so.
 */
export async function fetchTabsOnPress(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { configurable: true, get: () => ({ saveData: true }) });
  });
}

export async function lookOf(page: Page): Promise<{ light: boolean; scheme: string; ground: string; metas: string[] }> {
  return page.evaluate(() => ({
    light: document.documentElement.classList.contains('light'),
    scheme: getComputedStyle(document.documentElement).colorScheme,
    ground: getComputedStyle(document.body).backgroundColor,
    metas: Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'), (meta) => meta.content),
  }));
}

/** Finds a section menu item by the visible title that precedes its description. */
export function sectionMenuItem(page: Page, title: string) {
  return page.getByRole('menu', { name: 'Sections', exact: true }).getByRole('menuitem')
    .filter({ has: page.getByText(title, { exact: true }) });
}

/**
 * Opens a dashboard tab by its accessible key: the row's key where the row
 * shows it, else its row in More's menu. The row holds Run, Watch, Studio,
 * Visualization and Library, then Docs and About, where they fit; the keys
 * that do not fit, and Reports, Chat and Settings at every width, stand in
 * More's menu. About is the site's About page.
 */
export async function openTab(page: Page, tab: DashboardTab): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Sections', exact: true });
  const label = TAB_NAMES[tab];
  await expect(nav).toBeVisible();
  // The header measures its fold on the frames after a resize or a change of
  // text: read which keys the row shows only once it has measured and those
  // frames have passed.
  await expect(page.locator('#root .sh-bar[data-measured]')).toHaveCount(1);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const link = nav.getByRole('link', { name: label, exact: true });
  if (tab !== 'settings' && await link.isVisible()) {
    await link.click();
    return;
  }
  // getByRole has no `has` option: the filter picks More out of the row's arrow keys.
  const key = nav.getByRole('button').filter({ has: page.locator('[data-more-label]') });
  if (await key.getAttribute('aria-expanded') !== 'true') await key.click();
  await sectionMenuItem(page, label).click();
}

/** Scales the computed text sizes together, including fixed pixel line heights. */
export async function scaleText(page: Page, factor: number): Promise<void> {
  await page.evaluate((scale) => {
    const entries = Array.from(document.querySelectorAll<HTMLElement>('body, body *')).flatMap(element => {
      if (!(element instanceof HTMLElement)) return [];
      const style = getComputedStyle(element);
      return [{ element, fontSize: parseFloat(style.fontSize), lineHeight: style.lineHeight }];
    });
    for (const { element, fontSize, lineHeight } of entries) {
      if (Number.isFinite(fontSize)) element.style.setProperty('font-size', fontSize * scale + 'px', 'important');
      if (lineHeight.endsWith('px')) element.style.setProperty('line-height', parseFloat(lineHeight) * scale + 'px', 'important');
    }
  }, factor);
}

/** Waits for the dashboard to process the run feed's connection frame before loading a file. */
export async function waitForRunConnection(page: Page): Promise<void> {
  await expect(page.getByRole('main')).toHaveAttribute('data-run-connection', 'connected');
}

/** Drops a run file on the page, as one dragged from a folder, and loads it from the preview that opens. */
export async function dropRunFile(page: Page, recording: unknown): Promise<void> {
  const preview = page.getByRole('dialog', { name: 'Load simulation' });
  await expect(async () => {
    await page.evaluate(text => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], 'saved-pair.json', { type: 'application/json' }));
      for (const type of ['dragenter', 'dragover', 'drop']) {
        window.dispatchEvent(new DragEvent(type, { dataTransfer: transfer, bubbles: true, cancelable: true }));
      }
    }, JSON.stringify(recording));
    await expect(preview).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await preview.getByRole('button', { name: /^(Load|Load anyway|Replace current simulation)$/ }).click();
  await expect(preview).toHaveCount(0);
}

/** Changes selected facts on the real scenario response. */
export async function routeScenario(page: Page, patch: (scenario: ScenarioClientPayload) => ScenarioClientPayload): Promise<void> {
  await page.route('**/scenario', async route => {
    const response = await route.fetch();
    const scenario = await response.json() as ScenarioClientPayload;
    await route.fulfill({ response, json: patch(scenario) });
  });
}
