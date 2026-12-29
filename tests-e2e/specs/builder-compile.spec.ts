import { expect, test } from '@playwright/test';
import { axeFindings, measureReadability, rowsOnOneRow } from '../support/first-screen-measure.js';
import { measureText, TEXT_SPACING } from '../support/readability.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import {
  BUILDER_LAYOUTS, BUILDER_LOOKS, BUILDER_SIDES, builderToTop, captureBuilder,
  compareBuilderPictures, openBuilder,
} from '../support/builder-pictures.js';
import { openTab } from '../support/frame.js';

const SERVER = 'http://127.0.0.1:3485';
const COMPILE = '/api/quickstart/compile-from-seed';
const brief = 'A coastal research station must decide whether to repair its damaged breakwater before the next storm or move its fuel depot inland. The port director balances the safety of the crews, the cost of lost access and the time needed to supply the clinics.'.repeat(2);

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The compile fixture uses its own server.');
// Only the picture steps run without the fixture servers; every other case
// needs them, so a plain local run skips rather than failing to connect.
test.beforeEach(({}, info) => {
  const pictures = /captures the (before|after) builder|compares the published builder pictures/.test(info.title);
  test.skip(!pictures && process.env.BUILDER_COMPILE_FIXTURE !== '1', 'Set BUILDER_COMPILE_FIXTURE=1 to start the compile fixture servers.');
});

const builderRegion = '[data-testid="write-your-own"]';
const guidance = [
  'Pick a scenario above, or write your own and press Compile.',
  'Choose who leads.',
  'Press Start, watch the run on Watch, and read the Report.',
];

for (const look of ['light', 'dark'] as const) {
  for (const width of [320, 390, 1440]) {
    test(`the custom scenario entrance and steps are visible at ${width}px in ${look}`, async ({ browser }) => {
      const context = await browser.newContext({
        baseURL: SERVER,
        viewport: { width, height: width === 1440 ? 900 : 844 },
        reducedMotion: 'reduce',
      });
      try {
        await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
        const page = await context.newPage();
        await page.goto('/sim');
        await page.getByRole('button', { name: 'Reject all', exact: true }).click();
        const part = page.locator(builderRegion);
        const field = part.getByRole('textbox', { name: 'Brief', exact: true });
        const custom = page.getByRole('button', { name: 'Write your own', exact: true });
        const picker = page.getByTestId('scenario-control');
        const steps = page.getByRole('list', { name: 'How to run a scenario' });
        await expect(steps.getByRole('listitem')).toHaveText(guidance);
        for (const step of await steps.getByRole('listitem').all()) {
          await expect(step).toBeVisible();
          await expect(step).toHaveCSS('list-style-type', 'decimal');
        }
        await expect(steps).toBeInViewport({ ratio: 1 });
        const pickBox = (await picker.boundingBox())!;
        const customBox = (await custom.boundingBox())!;
        expect(Math.min(pickBox.y + pickBox.height, customBox.y + customBox.height))
          .toBeGreaterThan(Math.max(pickBox.y, customBox.y));
        expect(customBox.height).toBeGreaterThanOrEqual(44);
        await expect(page.getByTestId('start-band-place')).toBeAttached();
        const startPosition = await page.getByTestId('start-band-place').evaluate(el => el.getBoundingClientRect().top);
        expect((await part.boundingBox())!.y).toBeLessThan(startPosition);
        if (width === 1440) {
          expect(await page.evaluate(() => window.scrollY)).toBe(0);
          await expect(field).toBeInViewport({ ratio: 1 });
          const briefBounds = (await field.boundingBox())!;
          const startBar = (await page.getByTestId('start-bar').boundingBox())!;
          expect(briefBounds.y + briefBounds.height).toBeLessThanOrEqual(startBar.y);
        }
        // The examples wrap onto as many rows as they need: no arrow keys, no
        // sideways scroll, every key 44 px tall and inside the list.
        const examples = part.locator('[data-brief-example]');
        await expect(examples).toHaveCount(5);
        await expect(part.getByRole('button', { name: 'Show previous examples' })).toHaveCount(0);
        await expect(part.getByRole('button', { name: 'Show next examples' })).toHaveCount(0);
        const list = part.getByTestId('brief-examples');
        const listed = await list.evaluate(row => ({ scroll: row.scrollWidth, client: row.clientWidth, overflow: getComputedStyle(row).overflowX, wrap: getComputedStyle(row).flexWrap }));
        expect(listed.scroll).toBeLessThanOrEqual(listed.client);
        expect(listed.wrap).toBe('wrap');
        const boxes = await examples.evaluateAll(keys => keys.map(key => {
          const bounds = key.getBoundingClientRect();
          const row = key.parentElement!.getBoundingClientRect();
          return { top: Math.round(bounds.top), left: bounds.left, right: bounds.right, height: bounds.height, rowLeft: row.left, rowRight: row.right };
        }));
        for (const box of boxes) {
          expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.left).toBeGreaterThanOrEqual(box.rowLeft - 0.5);
          expect(box.right).toBeLessThanOrEqual(box.rowRight + 0.5);
        }
        if (width < 600) expect(new Set(boxes.map(box => box.top)).size).toBeGreaterThan(1);
        const text = await measureText(page, steps, { unroundedContrast: true });
        expect(text).toHaveLength(guidance.length);
        for (const item of text) {
          expect(item.px).toBeGreaterThanOrEqual(15);
          expect(item.ratio).toBeGreaterThanOrEqual(7);
        }

        await part.getByRole('tab', { name: 'Link', exact: true }).click();
        await custom.click();
        await expect(part.getByRole('tab', { name: 'Write', exact: true })).toHaveAttribute('aria-selected', 'true');
        await expect(field).toBeFocused();
        await expect(field).toBeInViewport();
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

        await page.goto('/sim?prompt=hello%20world');
        await expect(field).toHaveValue('hello world');
        await expect(part.getByRole('button', { name: 'Compile, needs 200 characters' })).toBeFocused();
      } finally {
        await context.close();
      }
    });
  }

  for (const width of [320, 360, 390, 430, 480, 600, 768, 1100, 1440]) {
    test(`builder sources keep their reading bounds and controls at ${width}px in ${look}`, async ({ browser }) => {
      const context = await browser.newContext({
        baseURL: SERVER, viewport: { width, height: 900 }, reducedMotion: 'reduce',
      });
      try {
        await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
        const page = await context.newPage();
        await page.goto('/sim');
        const part = page.locator(builderRegion);
        await expect(part.getByRole('heading', { name: 'Make or choose a scenario' })).toBeVisible();
        for (const source of ['Write', 'Link', 'PDF', 'Ready'] as const) {
          await part.getByRole('tab', { name: source, exact: true }).click();
          expect.soft(await measureReadability(page, builderRegion), source).toEqual([]);
          expect.soft(await rowsOnOneRow(page), source).toEqual([]);
          expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), source).toBe(width);
        }
        if (width === 320 || width === 1440) {
          expect(await axeFindings(page, builderRegion)).toEqual([]);
          await page.addStyleTag({ content: TEXT_SPACING.replaceAll('[role="dialog"]', builderRegion) });
          await part.getByRole('tab', { name: 'Write', exact: true }).click();
          await expect(part.getByRole('textbox', { name: 'Brief', exact: true })).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }
      } finally {
        await context.close();
      }
    });
  }
}

test('example replacement and undo keep the original brief', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER, viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(() => localStorage.setItem('paracosm-theme', 'light'));
    const page = await context.newPage();
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    const field = part.getByRole('textbox', { name: 'Brief', exact: true });
    const original = brief.slice(0, 300);
    await field.fill(original);
    const example = part.getByRole('button', { name: 'Hurricane evacuation', exact: true });
    await example.click();
    await expect(field).not.toHaveValue(original);
    await expect(example).toHaveAttribute('aria-pressed', 'true');
    await expect(part.getByText('Replaced your brief with the example.', { exact: true })).toHaveRole('status');
    const undo = part.getByRole('button', { name: 'Undo', exact: true });
    await undo.click();
    await expect(field).toHaveValue(original);
    await example.click();
    await field.press('End');
    await page.keyboard.insertText('!');
    await expect(undo).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('an example starts the brief over, is never called a draft, and goes on from the key in the bar', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${240 + info.retry}` },
  });
  let release = () => {};
  let hold: Promise<void> | null = new Promise<void>(resolve => { release = resolve; });
  try {
    await context.addInitScript(() => localStorage.setItem('paracosm-theme', 'dark'));
    const page = await context.newPage();
    await page.route(`**${COMPILE}/status`, async route => {
      if (hold) await hold;
      await route.continue().catch(() => undefined);
    });
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    const field = part.getByRole('textbox', { name: 'Brief', exact: true });
    const pick = (name: string) => part.getByRole('button', { name, exact: true });
    const waits = page.getByTestId('start-held');
    const key = page.getByTestId('start-key');
    const result = part.getByRole('region', { name: 'Compiled scenario' });
    const undo = part.getByRole('button', { name: 'Undo', exact: true });
    const loadedName = await page.getByRole('heading', { level: 1 }).innerText();
    const own = `${brief} The visitor's own words.`;

    // Their own draft, then two examples: the second starts over, and Undo brings the draft back.
    await field.fill(own);
    await expect(waits).toContainText('You have a draft brief');
    await part.getByLabel('Industry or domain (optional)').fill('Shipping');
    await pick('Hurricane evacuation').click();
    await expect(waits).toContainText(`Hurricane evacuation is an example. Compile it to run it, or go back to ${loadedName}.`);
    await expect(page.getByText(/your draft|draft brief/i).filter({ visible: true })).toHaveCount(0);
    await expect(part.getByLabel('Industry or domain (optional)')).toHaveValue('');
    await pick('Congestion pricing').click();
    await expect(waits).toContainText('Congestion pricing is an example.');
    await expect(key).toHaveAccessibleName('Compile Congestion pricing');
    await undo.click();
    await expect(field).toHaveValue(own);
    await expect(part.getByLabel('Industry or domain (optional)')).toHaveValue('Shipping');

    // Back takes an example out and Start is there again.
    await pick('Congestion pricing').click();
    await waits.getByRole('button', { name: `Back to ${loadedName}`, exact: true }).click();
    await expect(waits).toHaveCount(0);
    await expect(key).toHaveAccessibleName(new RegExp(`^Start ${loadedName}`));

    // A new example while another compiles lets go of that one.
    await pick('Hurricane evacuation').click();
    const poll = page.waitForRequest(request => new URL(request.url()).pathname === `${COMPILE}/status`);
    await key.click();
    await poll;
    await expect(waits).toContainText('Compiling Hurricane evacuation.');
    await expect(key).toHaveText('Compiling');
    await expect(key).toHaveAttribute('aria-disabled', 'true');
    await pick('A $14 middle plan').click();
    await expect(field).toHaveValue(/^StackPulse/);
    await expect(waits).toContainText('A $14 middle plan is an example.');
    await expect(key).toHaveAccessibleName('Compile A $14 middle plan');
    hold = null;
    release();
    await expect(result).toHaveCount(0);

    // The bar's key goes on to the end: it compiles, then loads what was made, and Start starts that.
    await key.click();
    await expect(result.getByRole('heading', { level: 3 })).toBeVisible({ timeout: 15_000 });
    const made = (await result.getByRole('heading', { level: 3 }).innerText()).replace(/^Compiled: /, '');
    await expect(waits).toContainText(`${made} is ready. Load it`);
    await expect(key).toHaveAccessibleName(`Load ${made}`);
    // While it loads the key is inactive and says so.
    let load = () => {};
    const loading = new Promise<void>(resolve => { load = resolve; });
    await page.route('**/scenario/switch', async route => { await loading; await route.continue(); });
    const again = page.waitForEvent('load');
    await key.click();
    await expect(key).toHaveText('Loading');
    await expect(key).toHaveAttribute('aria-disabled', 'true');
    await expect(waits).toContainText('Loading the new scenario.');
    load();
    await again;
    await expect(page.getByRole('heading', { level: 1, name: made, exact: true })).toBeVisible();
    await expect(waits).toHaveCount(0);
    await expect(key).toHaveAccessibleName(new RegExp(`^Start ${made}`));
  } finally {
    hold = null;
    release();
    await context.close();
  }
});

test('a short or offline brief stays editable and unsupported files explain the next step', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER, viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript(() => localStorage.setItem('paracosm-theme', 'dark'));
    const page = await context.newPage();
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    const field = part.getByRole('textbox', { name: 'Brief', exact: true });
    await field.fill(brief.slice(0, 40));
    await expect(part.getByTestId('seed-min-note')).toHaveText('At least 200 characters. 160 to go.');
    await field.fill(brief);
    await context.setOffline(true);
    await expect(part.getByRole('button', { name: 'Compile', exact: true })).toBeDisabled();
    await expect(part.getByText('Compile when you are back online.', { exact: true })).toBeVisible();
    await expect(field).toHaveValue(brief);
    await context.setOffline(false);
    await expect(part.getByRole('button', { name: 'Compile', exact: true })).toBeEnabled();
    await part.getByRole('tab', { name: 'PDF', exact: true }).click();
    const file = part.locator('input[type=file]');
    await file.setInputFiles({
      name: 'oversize.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(14 * 1024 * 1024),
    });
    await expect(part.getByRole('alert')).toHaveText('This PDF is 14 MB; the most is 10 MB.');
    await file.setInputFiles({ name: 'brief.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('brief') });
    await expect(part.getByRole('alert')).toHaveText('This file is not a PDF. Choose a PDF, or paste its text into Write.');

    await page.route('**/api/quickstart/fetch-seed', route => route.fulfill({
      status: 422, json: { error: 'This page could not be read.' },
    }));
    await part.getByRole('tab', { name: 'Link', exact: true }).click();
    await part.getByRole('textbox', { name: 'Public link' }).fill('https://example.org/report');
    await part.getByRole('button', { name: 'Fetch', exact: true }).click();
    await expect(part.getByRole('alert')).toHaveText('This page could not be read. Paste the page’s text into Write.');
    await part.getByRole('button', { name: 'Open Write', exact: true }).click();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(brief);

    // Reading a link with an empty brief still holds Start inactive and shows Reading without calling it a draft.
    await field.fill('');
    await field.blur();
    await part.getByRole('tab', { name: 'Link', exact: true }).click();
    await expect(page.getByTestId('start-held')).toHaveCount(0);
    let finishRead = () => {};
    const readingLink = new Promise<void>(resolve => { finishRead = resolve; });
    await page.unroute('**/api/quickstart/fetch-seed');
    await page.route('**/api/quickstart/fetch-seed', async route => {
      await readingLink;
      await route.fulfill({ status: 422, json: { error: 'This page could not be read.' } });
    });
    await part.getByRole('textbox', { name: 'Public link' }).fill('https://example.org/empty-brief');
    await part.getByRole('button', { name: 'Fetch', exact: true }).click();
    await expect(page.getByTestId('start-key')).toHaveText('Reading');
    await expect(page.getByTestId('start-key')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('start-held')).toContainText('Reading into the brief.');
    await expect(page.getByTestId('start-held').getByRole('link', { name: 'Go to the brief', exact: true })).toBeVisible();
    await expect(page.getByTestId('start-held').getByRole('button')).toHaveCount(0);
    await expect(page.getByTestId('start-held')).not.toContainText('your draft');
    await expect(page.getByTestId('start-held')).not.toContainText('draft brief');
    finishRead();
    await expect(part.getByRole('alert')).toHaveText('This page could not be read. Paste the page’s text into Write.');
    await expect(page.getByTestId('start-held')).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('Stop waiting keeps the job and Start stays separate from Compile', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${180 + info.retry}` },
  });
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  try {
    await context.addInitScript(() => localStorage.setItem('paracosm-theme', 'dark'));
    const page = await context.newPage();
    await page.route(`**${COMPILE}/status`, async route => {
      await held;
      await route.continue().catch(() => undefined);
    });
    let starts = 0;
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === COMPILE) starts++;
    });
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    await part.getByRole('textbox', { name: 'Brief', exact: true }).fill(brief + brief.slice(0, 98));
    await expect(part.getByText('Compiling does not use your free run.', { exact: true })).toBeVisible();
    const poll = page.waitForRequest(request => new URL(request.url()).pathname === `${COMPILE}/status`);
    const compile = part.getByRole('button', { name: 'Compile', exact: true });
    await compile.click();
    await poll;
    await expect(page.getByTestId('start-key')).toBeDisabled();
    await expect(page.getByTestId('start-held')).toContainText('Compiling your brief. Load the new scenario when it is ready');
    const progress = part.getByRole('region', { name: 'Compile progress' });
    const stylesFor = (locator: typeof progress) => locator.evaluateAll(elements => elements.map(element => {
      const style = getComputedStyle(element);
      return { face: style.fontFamily, size: style.fontSize, weight: style.fontWeight };
    }));
    await expect(progress.getByRole('heading', { level: 3 })).toBeVisible();
    await expect(progress.getByRole('listitem')).toHaveCount(3);
    const headingStyles = [];
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const [heading] = await stylesFor(progress.getByRole('heading'));
      headingStyles.push(heading);
      expect(heading).toEqual({ face: expect.stringMatching(/^["']?Inter["']?(?:,|$)/), size: '18px', weight: '600' });
      expect(await stylesFor(progress.getByRole('listitem'))).toEqual([heading, heading, heading]);
      expect(await stylesFor(progress.locator('p, time'))).toEqual(Array.from({ length: 2 }, () => ({
        face: expect.stringMatching(/^["']?JetBrains Mono["']?(?:,|$)/), size: '15px', weight: '400',
      })));
    }
    await part.getByRole('button', { name: 'Stop waiting', exact: true }).click();
    await expect(part.getByText('Press Compile again within 10 minutes to pick up its result.', { exact: true })).toBeVisible();
    release();
    await compile.click();
    const result = part.getByRole('region', { name: 'Compiled scenario' });
    await expect(result.getByRole('heading', { level: 3 })).toBeVisible({ timeout: 15_000 });
    expect(await stylesFor(result.getByRole('heading'))).toEqual([headingStyles[0]]);
    expect(headingStyles[1]).toEqual(headingStyles[0]);
    expect(starts).toBe(1);
    const limits = await (await page.request.get('/rate-limit')).json();
    expect(limits).toMatchObject({ remaining: 1, compile: { remaining: 4 } });
  } finally {
    release();
    await context.close();
  }
});

test('a page read over a written brief can be undone, and a paste over the whole brief drops its link', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER, viewport: { width: 1440, height: 900 } });
  try {
    await context.addInitScript(() => localStorage.setItem('paracosm-theme', 'light'));
    const page = await context.newPage();
    await page.route('**/api/quickstart/fetch-seed', route => route.fulfill({
      status: 200, json: { text: brief, title: 'Harbour report', sourceUrl: 'https://example.org/report' },
    }));
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    const field = part.getByRole('textbox', { name: 'Brief', exact: true });
    const original = brief.slice(0, 300);
    await field.fill(original);
    const fetchPage = async () => {
      await part.getByRole('tab', { name: 'Link', exact: true }).click();
      await part.getByRole('textbox', { name: 'Public link' }).fill('https://example.org/report');
      await part.getByRole('button', { name: 'Fetch', exact: true }).click();
      await expect(field).toHaveValue(brief);
    };
    await fetchPage();
    await expect(part.getByText('Replaced your brief with the page’s text.', { exact: true })).toHaveRole('status');
    await expect(part.getByText('From example.org', { exact: true })).toBeVisible();
    await part.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(field).toHaveValue(original);
    await expect(part.getByText('From example.org', { exact: true })).toHaveCount(0);

    // A paste that no beforeinput event announces, as in browsers where React
    // reads paste from its fallback path, still replaces the whole brief.
    await fetchPage();
    await expect(part.getByText('From example.org', { exact: true })).toBeVisible();
    await field.focus();
    await field.evaluate((element: HTMLTextAreaElement) => {
      element.setSelectionRange(0, element.value.length);
      const data = new DataTransfer();
      data.setData('text/plain', 'A different brief.');
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(part.getByText('From example.org', { exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('a paste on the brief while it compiles keeps the link it came from', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${240 + info.retry}` },
  });
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  try {
    const page = await context.newPage();
    await page.route('**/api/quickstart/fetch-seed', route => route.fulfill({
      status: 200, json: { text: brief, title: 'Harbour report', sourceUrl: 'https://example.org/report' },
    }));
    await page.route(`**${COMPILE}/status`, async route => {
      await held;
      await route.continue().catch(() => undefined);
    });
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    const field = part.getByRole('textbox', { name: 'Brief', exact: true });
    await part.getByRole('tab', { name: 'Link', exact: true }).click();
    await part.getByRole('textbox', { name: 'Public link' }).fill('https://example.org/report');
    await part.getByRole('button', { name: 'Fetch', exact: true }).click();
    await expect(field).toHaveValue(brief);
    await expect(part.getByText('From example.org', { exact: true })).toBeVisible();
    const poll = page.waitForRequest(request => new URL(request.url()).pathname === `${COMPILE}/status`);
    await part.getByRole('button', { name: 'Compile', exact: true }).click();
    await poll;
    await expect(field).toHaveJSProperty('readOnly', true);
    // The read-only brief takes no edit, but the browser still fires paste on
    // it; the link the brief came from, and the recipe's sourceUrl, stay.
    await field.evaluate((element: HTMLTextAreaElement) => {
      element.focus();
      element.setSelectionRange(0, element.value.length);
      const data = new DataTransfer();
      data.setData('text/plain', 'A different brief.');
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await expect(field).toHaveValue(brief);
    await expect(part.getByText('From example.org', { exact: true })).toBeVisible();
  } finally {
    release();
    await context.close();
  }
});

test('Stop waiting before the server answers says the compile was not confirmed', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${200 + info.retry}` },
  });
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  try {
    await context.addInitScript(() => localStorage.setItem('paracosm-theme', 'dark'));
    const page = await context.newPage();
    await page.route(`**${COMPILE}`, async route => {
      if (route.request().method() !== 'POST') return route.continue();
      await held;
      await route.abort().catch(() => undefined);
    });
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    await part.getByRole('textbox', { name: 'Brief', exact: true }).fill(brief + brief.slice(0, 61));
    const started = page.waitForRequest(request => new URL(request.url()).pathname === COMPILE);
    await part.getByRole('button', { name: 'Compile', exact: true }).click();
    await started;
    await part.getByRole('button', { name: 'Stop waiting', exact: true }).click();
    await expect(part.getByText('The compile was not confirmed. Press Compile to start it again.', { exact: true })).toHaveRole('status');
    await expect(part.getByText(/within \d+ minutes? to pick up its result/)).toHaveCount(0);
    await expect(part.getByRole('button', { name: 'Compile', exact: true })).toBeVisible();
  } finally {
    release();
    await context.close();
  }
});

test('Clear your draft in the Start band also drops the compiled result', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${220 + info.retry}` },
  });
  try {
    await context.addInitScript(() => localStorage.setItem('paracosm-theme', 'light'));
    const page = await context.newPage();
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.locator(builderRegion);
    const field = part.getByRole('textbox', { name: 'Brief', exact: true });
    await field.fill(brief + brief.slice(0, 77));
    await part.getByRole('button', { name: 'Compile', exact: true }).click();
    const held = page.getByTestId('start-held');
    await expect(held.locator('p').first()).toHaveRole('status');
    const result = part.getByRole('region', { name: 'Compiled scenario' });
    await expect(result.getByRole('heading', { level: 3 })).toBeVisible({ timeout: 15_000 });
    await held.getByRole('button', { name: 'Clear your draft', exact: true }).click();
    // With the draft gone, the brief shows the loaded scenario's own text again.
    await expect(field).toHaveAttribute('data-shows', 'scenario');
    await expect(field).not.toHaveValue(brief + brief.slice(0, 77));
    await expect(result).toHaveCount(0);
    await expect(part.getByRole('button', { name: 'Read it', exact: true })).toHaveCount(0);
    await expect(part.getByRole('button', { name: 'Load it', exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the builder stays in place while the selected scenario is loading', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/scenario', async route => {
      await gate;
      await route.continue();
    });
    await page.goto('/sim');
    const builder = page.locator(builderRegion);
    const line = page.getByTestId('scenario-line');
    await expect(line).toHaveAttribute('aria-busy', 'true');
    await expect(builder.getByRole('textbox', { name: 'Brief', exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const entrance = line.locator('[data-row="scenario entrances"]');
    const loadingRow = await entrance.boundingBox();
    expect(loadingRow).not.toBeNull();
    const previous = (await builder.boundingBox())!.y;
    release();
    await expect(line.getByRole('heading', { name: 'Mars Genesis', exact: true })).toBeVisible();
    expect(Math.abs((await entrance.boundingBox())!.height - loadingRow!.height)).toBeLessThanOrEqual(1);
    expect(Math.abs((await builder.boundingBox())!.y - previous)).toBeLessThan(84.4);
  } finally {
    await context.close();
  }
});

test('fresh, cached and resumed jobs preserve the pick and Watch', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${100 + info.retry}` },
  });
  const second = await browser.newContext({ baseURL: SERVER });
  try {
    const page = await context.newPage();
    await page.goto('/sim');
    expect(await context.cookies()).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'paracosm_visitor' }),
    ]));
    expect((await page.request.post('/scenario/switch', { data: { id: 'atlas-lab' } })).ok()).toBe(true);
    await page.reload();
    await page.getByRole('button', { name: /^Start Atlas Lab:/ }).click();
    await page.waitForURL(url => url.searchParams.get('tab') === 'sim');
    const complete = page.getByRole('region', { name: 'Run status' })
      .getByRole('status', { name: /^Simulation status: Complete\./ });
    await expect(complete).toBeVisible();
    const selected = async () => (await (await page.request.get('/scenarios')).json()).active;
    const watch = async () => (await (await page.request.get('/results')).json()).runKey;
    const limits = async () => (await (await page.request.get('/rate-limit')).json());
    const before = [await selected(), await watch(), (await limits()).remaining];
    expect(before).toEqual(['atlas-lab', expect.any(String), 0]);
    expect((await limits()).compile).toMatchObject({ limit: 5, remaining: 5, resetAt: expect.any(Number) });

    const data = { seedText: brief, readBeforeLoad: true };
    const submitted = await page.request.post(COMPILE, { data });
    expect(submitted.status()).toBe(202);
    const { jobId } = await submitted.json();
    expect(await (await page.request.post(COMPILE, { data })).json()).toMatchObject({ jobId });

    const otherPage = await second.newPage();
    await otherPage.goto('/sim');
    const poll = { jobId, readBeforeLoad: true };
    expect((await otherPage.request.post(`${COMPILE}/status`, { data: poll })).status()).toBe(404);
    expect((await page.request.post(`${COMPILE}/status`, { data: { jobId } })).status()).toBe(404);
    const readJob = async () => (await (await page.request.post(`${COMPILE}/status`, { data: poll })).json());
    await expect.poll(async () => (await readJob()).status).toBe('done');
    const { scenarioId } = await readJob();
    expect(scenarioId).toMatch(/^harbour-evacuation(?:-\d+)?$/);
    const cached = await page.request.post(COMPILE, { data });
    expect(cached.status()).toBe(200);
    expect(await cached.json()).toMatchObject({ jobId, cached: true, scenarioId });
    expect((await otherPage.request.get(`/scenarios/${scenarioId}`)).status()).toBe(404);
    expect([await selected(), await watch(), (await limits()).remaining]).toEqual(before);
    expect((await limits()).compile.remaining).toBe(4);
    await expect(complete).toBeVisible();

    expect((await page.request.post('/scenario/switch', { data: { id: scenarioId } })).ok()).toBe(true);
    expect(await selected()).toBe(scenarioId);
  } finally {
    await context.close();
    await second.close();
  }
});

test('provider fallbacks and compiler searches populate ordered kept sources', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${120 + info.retry}` },
  });
  try {
    const page = await context.newPage();
    await page.goto('/sim');
    const data = { seedText: brief, domainHint: 'Coastal infrastructure', readBeforeLoad: true, ground: true };
    const started = await page.request.post(COMPILE, { data });
    expect(started.status()).toBe(202);
    const { jobId } = await started.json();
    const read = async () => (await (await page.request.post(`${COMPILE}/status`, {
      data: { jobId, readBeforeLoad: true },
    })).json());

    const preMilestone = await read();
    expect(preMilestone.status).toBe('pending');
    expect(preMilestone.milestones).toEqual([]);
    await expect.poll(async () => (await read()).status).toBe('done');
    const job = await read();
    expect(job.steps).toEqual(expect.arrayContaining([
      expect.objectContaining({ step: 'draft', status: 'done' }),
      expect.objectContaining({ step: 'milestones', status: 'done' }),
      expect.objectContaining({ step: 'grounding', status: 'done' }),
    ]));
    expect(job.searches).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'seed', status: 'done' }),
      expect.objectContaining({ path: 'grounding', provider: 'serper', status: 'failed' }),
    ]));
    expect(job.sources.map(({ title, link, domain }: { title: string; link: string; domain: string }) =>
      [title, link, domain])).toEqual([
      ['Breakwater report', 'https://research.example/breakwater', 'research.example'],
      ['Evacuation guidance', 'https://safety.example/evacuation', 'safety.example'],
    ]);
    expect(job.milestones).toMatchObject([
      { turn: 1, title: 'Choose the first evacuation route' },
      { title: 'Review the evacuation route' },
    ]);
    const sequence = [...job.steps, ...job.searches, ...job.sources].map(event => event.sequence);
    expect(new Set(sequence).size).toBe(sequence.length);

    const cached = await page.request.post(COMPILE, { data });
    expect(cached.status()).toBe(200);
    expect(await cached.json()).toMatchObject({ jobId, cached: true, sources: job.sources, milestones: job.milestones });
  } finally {
    await context.close();
  }
});

/**
 * The server skips the web search of a brief on a model on this computer and
 * says so in its first status, so the page names no search it does not make.
 * The compile is answered here, since this server is the hosted demo, which
 * takes no local model. `BRIEF_SEARCH_PICTURES` (`before` on a base build,
 * whose words are the old ones, or `after`) also keeps a picture of each view.
 */
test('a brief that is not searched for says so from its first status', async ({ browser }) => {
  test.setTimeout(120_000);
  const side = process.env.BRIEF_SEARCH_PICTURES;
  const sources = side === 'before' ? 'Ground it in sources' : 'No web search for this brief';
  for (const look of ['light', 'dark'] as const) {
    for (const width of [390, 1440]) {
      await test.step(`${width}px in ${look}`, async () => {
        const context = await browser.newContext({
          baseURL: SERVER, viewport: { width, height: width === 1440 ? 900 : 844 }, reducedMotion: 'reduce',
        });
        try {
          await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
          const page = await context.newPage();
          const job = { jobId: 'a-brief-on-a-local-model', status: 'pending' };
          await page.route(`**${COMPILE}`, route => route.fulfill({ status: 202, json: job }));
          await page.route(`**${COMPILE}/status`, route => route.fulfill({ json: {
            ...job,
            elapsedMs: 2_000,
            steps: [
              { sequence: 1, step: 'grounding', status: 'skipped' },
              { sequence: 2, step: 'draft', status: 'generating' },
            ],
            searches: [], sources: [], milestones: [],
          } }));
          await page.goto('/sim');
          await page.getByRole('button', { name: 'Reject all', exact: true }).click();
          const part = page.locator(builderRegion);
          await part.getByRole('textbox', { name: 'Brief', exact: true }).fill(brief);
          await part.getByRole('button', { name: 'Compile', exact: true }).click();
          const progress = part.getByRole('region', { name: 'Compile progress' });
          await expect(progress.getByText(/step 1 of 3/)).toBeVisible({ timeout: 15_000 });
          await expect(progress.getByRole('listitem')).toHaveText(['Draft the world', sources, 'Write the departments and the events']);
          await expect(progress.getByRole('listitem').first()).toHaveAttribute('aria-current', 'step');
          if (side) {
            await progress.evaluate(element => element.scrollIntoView({ block: 'center' }));
            await page.screenshot({ path: `test-pictures/brief-no-search/${side}-${width}-${look}.png` });
          }
          if (side !== 'before') {
            expect(await measureReadability(page, builderRegion)).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          }
        } finally {
          await context.close();
        }
      });
    }
  }
});

test('all three sources can compile, read, load and then run the exact world', async ({ browser }, info) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    baseURL: SERVER,
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${140 + info.retry}` },
  });
  try {
    const page = await context.newPage();
    const setups: Array<{ quickstart?: { scenarioId?: string } }> = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/setup') {
        setups.push(request.postDataJSON());
      }
    });
    await page.route('**/api/quickstart/fetch-seed', route => route.fulfill({
      json: { text: brief + ' The public report covers evacuation traffic.', title: 'Coastal report', sourceUrl: 'https://example.org/report' },
    }));
    await page.goto('/sim');
    await page.getByRole('button', { name: 'Reject all', exact: true }).click();
    const part = page.getByRole('region', { name: 'Make or choose a scenario' });
    const field = part.getByRole('textbox', { name: 'Brief', exact: true });
    const result = part.getByRole('region', { name: 'Compiled scenario' });
    await field.fill(brief.slice(0, 199));
    await expect(part.getByRole('button', { name: /^Compile, needs/ })).toBeDisabled();
    await field.fill(brief.slice(0, 200));
    await expect(part.getByRole('button', { name: 'Compile', exact: true })).toBeEnabled();

    for (const source of ['Write', 'Link', 'PDF'] as const) {
      await test.step(source, async () => {
        if (source === 'Write') {
          await field.fill(brief);
        } else if (source === 'Link') {
          await part.getByRole('tab', { name: 'Link', exact: true }).click();
          await part.getByRole('textbox', { name: 'Public link' }).fill('https://example.org/report');
          await part.getByRole('button', { name: 'Fetch' }).click();
          await expect(part.getByText('From example.org')).toBeVisible();
        } else {
          await part.getByRole('tab', { name: 'PDF', exact: true }).click();
          const file = part.locator('input[type=file]');
          await file.setInputFiles('tests-e2e/fixtures/scanned.pdf');
          await expect(part.getByRole('alert')).toContainText('scanned image');
          await part.getByRole('button', { name: 'Open Write' }).click();
          await expect(field).toBeFocused();
          await part.getByRole('tab', { name: 'PDF', exact: true }).click();
          await file.setInputFiles('tests-e2e/fixtures/sample.pdf');
          await expect(part.getByText('From sample.pdf, the first 50 KB of its text')).toBeVisible();
        }
        await part.getByRole('button', { name: 'Compile', exact: true }).click();
        await expect(result.getByRole('heading')).toBeFocused({ timeout: 15_000 });
        expect(setups).toHaveLength(0);
        expect((await (await page.request.get('/scenarios')).json()).active).toBe('mars-genesis');
      });
    }
    await result.getByRole('button', { name: 'Read it' }).click();
    const reader = page.getByRole('dialog', { name: /Harbour Evacuation/ });
    await reader.getByRole('button', { name: 'View as code' }).click();
    await expect(reader.getByText(/WorldModel.fromScenario/)).toBeVisible();
    await expect(reader.getByText(/await wm.batch/)).toBeVisible();
    await reader.getByRole('tab', { name: 'curl' }).click();
    await expect(reader.getByText(/\/scenario\/switch/)).toBeVisible();
    await expect(reader.getByRole('button', { name: 'Download curl recipe' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(result.getByRole('button', { name: 'Read it' })).toBeFocused();
    const selection = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === '/scenario/switch');
    await result.getByRole('button', { name: 'Load it' }).click();
    const { id } = (await selection).postDataJSON();
    expect(id).toMatch(/^harbour-evacuation(?:-\d+)?$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Harbour Evacuation' })).toBeVisible();
    expect(setups).toHaveLength(0);
    await page.getByRole('button', { name: /^Start Harbour Evacuation:/ }).click();
    await expect.poll(() => setups).toEqual([expect.objectContaining({ quickstart: { scenarioId: id } })]);
  } finally {
    await context.close();
  }
});

test('the sixth compile is refused with a saved key and no key offer', async ({ browser }, info) => {
  const context = await browser.newContext({
    baseURL: SERVER,
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${160 + info.retry}` },
  });
  try {
    await context.addInitScript(() => sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-test"}'));
    const page = await context.newPage();
    await page.goto('/sim');
    const part = page.getByRole('region', { name: 'Make or choose a scenario' });
    for (let n = 1; n <= 5; n++) {
      await part.getByRole('textbox', { name: 'Brief', exact: true }).fill(`${brief} District ${n}.`);
      await part.getByRole('button', { name: 'Compile', exact: true }).click();
      await expect(part.getByRole('region', { name: 'Compiled scenario' })).toBeVisible({ timeout: 15_000 });
    }
    await part.getByRole('textbox', { name: 'Brief', exact: true }).fill(`${brief} District 6.`);
    await expect(part.getByText(/No compile left today.*midnight UTC/)).toBeVisible();
    await expect(part.getByRole('button', { name: 'Compile', exact: true })).toBeDisabled();
    await expect(part.getByRole('link', { name: /key in Settings/ })).toHaveCount(0);
    const limits = await (await page.request.get('/rate-limit')).json();
    expect(limits).toMatchObject({ remaining: 1, compile: { remaining: 0, limit: 5 } });
  } finally {
    await context.close();
  }
});

test('stream updates leave the mounted Run builder alone on Watch', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      interface Fiber {
        stateNode: unknown;
        flags: number;
        child: Fiber | null;
        sibling: Fiber | null;
      }

      const NativeEventSource = window.EventSource;
      let stream: EventSource | undefined;
      window.EventSource = class extends NativeEventSource {
        constructor(url: string | URL, init?: EventSourceInit) {
          super(url, init);
          if (new URL(url, location.href).pathname === '/events') stream = this;
        }
      };

      function runPanel(fiber: Fiber | null): Fiber | null {
        for (let node = fiber; node; node = node.sibling) {
          if (node.stateNode instanceof HTMLElement && node.stateNode.id === 'tabpanel-quickstart') return node;
          const found = runPanel(node.child);
          if (found) return found;
        }
        return null;
      }

      let measured: { commits: number; renders: number } | undefined;
      // React DevTools receives production commits. The Run panel's child is
      // QuickstartView, and PerformedWork is set when React invokes it.
      const performedWork = 1;
      Object.assign(window, {
        __REACT_DEVTOOLS_GLOBAL_HOOK__: {
          supportsFiber: true,
          inject: () => 1,
          onCommitFiberRoot: (_id: number, root: { current: Fiber }) => {
            const builder = runPanel(root.current)?.child;
            if (!measured || !builder) return;
            measured.commits++;
            if (builder.flags & performedWork) measured.renders++;
          },
        },
        measureBuilderWhileStreaming: async () => {
          if (!stream || stream.readyState !== NativeEventSource.OPEN) throw new Error('Run stream is unavailable');
          measured = { commits: 0, renders: 0 };
          for (let sequence = 0; sequence < 200; sequence++) {
            stream.dispatchEvent(new MessageEvent('status', {
              data: JSON.stringify({ phase: 'starting', sequence }),
            }));
            // Give the dashboard a commit between packets, as on a replay.
            await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          }
          const result = measured;
          measured = undefined;
          return result;
        },
      });
    });

    await page.goto('/sim');
    const draft = page.getByRole('textbox', { name: 'Brief', exact: true });
    await draft.fill(brief);
    await openTab(page, 'sim');
    await expect(page.locator('#main-content')).toHaveAttribute('data-run-connection', 'connected');
    await expect(page.locator('#tabpanel-quickstart')).toBeHidden();

    const counts = await page.evaluate(() => (window as Window & {
      measureBuilderWhileStreaming(): Promise<{ commits: number; renders: number }>;
    }).measureBuilderWhileStreaming());
    expect(counts.commits).toBeGreaterThanOrEqual(200);
    expect(counts.renders).toBeLessThanOrEqual(2);

    await openTab(page, 'quickstart');
    await expect(draft).toHaveValue(brief);
  } finally {
    await context.close();
  }
});

for (const ownKey of [true, false] as const) {
  test(`Watch compares all 24 actors from the compiled scenario on ${ownKey ? 'a visitor key' : 'server keys'}`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: 'http://127.0.0.1:3487' });
    try {
      if (ownKey) await context.addInitScript(() => sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-test"}'));
      const page = await context.newPage();
      await page.goto('/sim?size=24');
      await page.getByRole('textbox', { name: 'Brief', exact: true }).fill(brief);
      await page.getByRole('button', { name: 'Compile', exact: true }).click();
      await page.getByRole('button', { name: 'Load it' }).click();
      await page.getByRole('button', { name: /^Start Harbour Cohort:/ }).click();
      const compare = page.getByRole('button', { name: 'Compare all 24 actors' });
      await expect(compare).toBeVisible({ timeout: 30_000 });
      await openTab(page, 'quickstart');
      await openTab(page, 'sim');
      const runRead = page.waitForResponse(response =>
        response.request().method() === 'GET' && /^\/api\/v1\/runs\/[^/]+$/.test(new URL(response.url()).pathname));
      await compare.click();
      const run = await runRead;
      expect(run.status()).toBe(200);
      expect(await run.json()).toMatchObject({ record: { bundleId: expect.any(String) } });
      const dialog = page.getByRole('dialog', { name: /Compare bundle.*24 actors/ });
      await expect(dialog.getByText('Harbour leader 24', { exact: true })).toBeVisible();
      await expect(dialog.getByText('Harbour leader 1', { exact: true })).toBeVisible();
      if (!ownKey) {
        await expect(dialog.getByText('Total cost')).toHaveCount(0);
        await expect(dialog.getByText(/\$\d/)).toHaveCount(0);
      }
    } finally {
      await context.close();
    }
  });
}

const PICTURE_STATES = ['entrance', 'write-sources', 'compiled', 'cohort-comparison'] as const;
const compilePictures = {
  captures: 'test-pictures/sim-first-screen/builder-p14b',
  published: 'docs/design/sim-first-screen/builder-p14b',
  files: PICTURE_STATES.flatMap(state => BUILDER_LAYOUTS.flatMap(({ width }) =>
    BUILDER_LOOKS.map(look => `${state}-${width}-${look}.png`))),
};

for (const [layoutIndex, layout] of BUILDER_LAYOUTS.entries()) {
  for (const [lookIndex, look] of BUILDER_LOOKS.entries()) {
    for (const side of BUILDER_SIDES) {
      test(`captures the ${side} builder at ${layout.width}px in ${look}`, async ({ browser }) => {
        test.skip(process.env.BUILDER_COMPILE_CAPTURE !== '1', 'Uses separately built dashboard revisions.');
        test.setTimeout(120_000);
        const before = side === 'before';
        const origin = `http://127.0.0.1:${before ? 3488 : 3489}`;
        const { context, page } = await openBuilder(browser, side, layout, look, layoutIndex * 2 + lookIndex, origin);
        const save = (state: typeof PICTURE_STATES[number]) =>
          captureBuilder(page, side, `${state}-${layout.width}-${look}.png`, layout, compilePictures.captures);
        const builder = page.locator(builderRegion);
        let releaseCompile = () => {};
        let releaseActors = () => {};
        const holdCompile = new Promise<void>(resolve => { releaseCompile = resolve; });
        try {
          if (before) {
            await page.route('**/api/quickstart/compile-from-seed', async route => {
              const response = await route.fetch();
              await holdCompile;
              await route.fulfill({ response });
            });
            const holdActors = new Promise<void>(resolve => { releaseActors = resolve; });
            await page.route('**/api/quickstart/generate-actors', async route => {
              await holdActors;
              const pair = marsScenario.presets[0]!.leaders!;
              const actors = Array.from({ length: route.request().postDataJSON().count as number }, (_, index) => ({
                ...pair[index % pair.length],
                id: `harbour-leader-${index + 1}`,
                name: `Harbour leader ${index + 1}`,
              }));
              await route.fulfill({ json: { actors } });
            });
            await page.route('**/setup', async route => {
              // Keep the legacy results panel mounted as the real run streams in.
              const response = await route.fetch();
              const body = await response.json();
              delete body.redirect;
              await route.fulfill({ response, json: body });
            });
          } else {
            await page.route(`**${COMPILE}/status`, async route => {
              const response = await route.fetch();
              if ((await response.json()).status === 'done') await holdCompile;
              await route.fulfill({ response });
            });
          }

          await page.goto('/sim?size=24');
          await expect(page.getByRole('heading', { level: 1, name: 'Mars Genesis', exact: true })).toBeVisible();
          await expect(builder).toBeVisible();
          await builderToTop(page);
          if (before) {
            await builder.evaluate(el => el.scrollIntoView({ block: 'start' }));
          }
          await save('entrance');

          if (before) {
            // The legacy Watch stream only accepts runs in the page's current
            // scenario. Open that same scenario before the cached paste launch
            // so the old results panel can keep its run in the document.
            const started = await page.request.post(COMPILE, { data: { seedText: brief, actorCount: 24 } });
            expect(started.ok()).toBe(true);
            const job = await started.json();
            if (job.status === 'pending') {
              await expect.poll(async () => {
                const status = await page.request.post(`${COMPILE}/status`, { data: { jobId: job.jobId } });
                return (await status.json()).status;
              }, { timeout: 15_000 }).toBe('done');
            }
            await page.reload();
            await expect(page.getByRole('heading', { level: 1, name: 'Harbour Cohort' })).toBeVisible();
          }
          await builder.locator('[data-quickstart-seed]').fill(brief);
          if (before) {
            const size = builder.getByRole('slider', { name: 'Number of parallel actors to run' });
            await size.focus();
            await size.press('Home');
            for (let n = 2; n < 24; n++) await size.press('ArrowRight');
            await builder.getByRole('button', { name: /^Generate \+ Run 24 Actors/ }).click();
            const stages = page.getByRole('region', { name: 'Quickstart progress' });
            await expect(stages.locator('[data-stage="compile"]')).toHaveAttribute('data-status', 'active');
            await stages.evaluate(el => el.scrollIntoView({ block: 'start' }));
            await save('write-sources');
            releaseCompile();
            await expect(stages.locator('[data-stage="actors"]')).toHaveAttribute('data-status', 'active');
            await save('compiled');
            releaseActors();
          } else {
            await builder.getByRole('button', { name: 'Compile', exact: true }).click();
            const progress = builder.getByRole('region', { name: 'Compile progress' });
            const source = progress.getByRole('link', { name: 'Breakwater report · research.example' });
            await expect(source).toBeVisible();
            await expect(progress.getByRole('listitem').filter({ hasText: 'Draft the world' }))
              .toHaveCSS('list-style-type', 'disc');
            await source.scrollIntoViewIfNeeded();
            await save('write-sources');
            releaseCompile();
            const done = builder.getByRole('region', { name: 'Compiled scenario' });
            await expect(done.getByText(/ · 1\s+source$/)).toBeVisible();
            await done.scrollIntoViewIfNeeded();
            await save('compiled');
            await done.getByRole('button', { name: 'Load it' }).click();
            await page.getByRole('button', { name: /^Start Harbour Cohort:/ }).click();
          }

          await page.getByRole('button', { name: /^Compare all 24 actors/ }).click({ timeout: 30_000 });
          const comparison = page.getByRole('dialog', { name: /Compare bundle.*24 actors/ });
          await expect(comparison.getByText('Harbour leader 24', { exact: true })).toBeVisible();
          await expect(comparison.getByText('Harbour leader 1', { exact: true })).toBeVisible();
          await builderToTop(page);
          await save('cohort-comparison');
        } finally {
          releaseCompile();
          releaseActors();
          await context.close();
        }
      });
    }
  }
}

test('compares the published builder pictures', async ({ page }) => {
  test.skip(process.env.BUILDER_PICTURE_COMPARE_ONLY !== '1', 'The publication step checks the original CI captures.');
  expect(await compareBuilderPictures(page, compilePictures)).toEqual([]);
  console.log(`Compared ${compilePictures.files.length * BUILDER_SIDES.length} published builder PNGs.`);
});
