/**
 * Pictures of the Run tab's two tabs, before and after, from the same
 * fixture: the hosted twin server (tests-e2e/support/digital-twin-server.ts)
 * once with the pull request's base build on port 3483 and once with its
 * head build on 3484. Each side opens the same states the same way, with
 * the clock, the locale, the time zone, the look, the motion setting and the
 * visitor's internet address fixed, so a second run of the job draws the
 * same pixels:
 *
 * - simulation: the dashboard as the landing page's Run key opens it.
 * - twin-restored: the twin's form with a subject's name typed, after a
 *   reload; on the base, whose twin card stands under Run's first screen,
 *   the card scrolled to the top of the view.
 * - twin-running: a twin on the host's keys whose every frame has arrived,
 *   its answer held, on Watch.
 * - twin-result: the same twin's result.
 *
 * Four layouts in both looks, each at twice the pixels: 390 by 844, 600 by
 * 900, 1,100 by 900 and 1,440 by 900. Before a picture every scroller of the
 * page has stopped and stands at its top. The files land under
 * test-pictures/sim-first-screen/builder-p14a/{before,after}/, named
 * <state>-<width>-<look>.png; the published copies under
 * docs/design/sim-first-screen/builder-p14a/ are the ones the pull request
 * shows, and compareBuilderPictures holds the new files to them.
 */
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { settle } from './readability.js';
import { pressTwinStart, twinStartKey } from './start-run.js';

export const BUILDER_BEFORE = 'http://127.0.0.1:3483';
export const BUILDER_AFTER = 'http://127.0.0.1:3484';
export const BUILDER_PICTURES = 'test-pictures/sim-first-screen/builder-p14a';
export const BUILDER_PUBLISHED = 'docs/design/sim-first-screen/builder-p14a';

/** True when the job built the base and the head and started a server for each. */
export const BUILDER_CAPTURE = !!process.env.BUILDER_BASE_DIST && !!process.env.BUILDER_HEAD_DIST;

export type BuilderSide = 'before' | 'after';
export type BuilderLook = 'light' | 'dark';
export const BUILDER_SIDES: readonly BuilderSide[] = ['before', 'after'];
export const BUILDER_LOOKS: readonly BuilderLook[] = ['light', 'dark'];
export const BUILDER_STATES = ['simulation', 'twin-restored', 'twin-running', 'twin-result'] as const;
export type BuilderState = (typeof BUILDER_STATES)[number];
export const BUILDER_LAYOUTS = [
  { width: 390, height: 844, scale: 2 },
  { width: 600, height: 900, scale: 2 },
  { width: 1100, height: 900, scale: 2 },
  { width: 1440, height: 900, scale: 2 },
] as const;
export type BuilderLayout = (typeof BUILDER_LAYOUTS)[number];

/** Every picture each side holds, sorted. */
export const BUILDER_FILES: readonly string[] = BUILDER_STATES
  .flatMap((state) => BUILDER_LAYOUTS.flatMap(({ width }) => BUILDER_LOOKS.map((look) => `${state}-${width}-${look}.png`)))
  .sort();

/** The moment every picture's page believes it is. */
const CAPTURE_DATE = new Date('2026-01-01T12:00:00Z');
/** The subject's name the restored twin shows. */
export const RESTORED_NAME = 'Ada Example';

const twinCard = (page: Page): Locator => page.getByRole('heading', { name: 'Run a digital twin' }).locator('xpath=../..');
const twinName = (page: Page): Locator => twinCard(page).getByRole('group', { name: 'Subject' }).getByLabel('Name', { exact: true });
const twinRunning = (page: Page): Locator => page.getByRole('heading', { name: /Digital Twin · Running/ });
const twinResult = (page: Page): Locator => page.getByRole('heading', { name: 'Digital Twin · Intervention Result' });
const twinStat = (page: Page, label: string): Locator =>
  page.locator('[class*="statsBar"]').getByText(label, { exact: true }).locator('xpath=..');

/**
 * A browser context on one side's server at one layout and look, as one
 * visitor with an internet address of its own: the hosted server gives each
 * address one free run a day.
 */
export async function openBuilder(
  browser: Browser, side: BuilderSide, layout: BuilderLayout, look: BuilderLook, visitor: number,
  origin = side === 'before' ? BUILDER_BEFORE : BUILDER_AFTER,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: layout.width, height: layout.height },
    deviceScaleFactor: layout.scale,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.100.${visitor % 254 + 1}` },
  });
  await context.addInitScript((l) => { window.localStorage.setItem('paracosm-theme', l); }, look);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.clock.setFixedTime(CAPTURE_DATE);
  return { context, page };
}

/**
 * Puts every scroller of the page at its top and waits until none moves: a
 * list that glides to its newest row as frames arrive (the twin's event log)
 * is stopped and set back, and two reads 250 ms apart must agree at the top.
 */
export async function builderToTop(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(async () => {
    const scrollers = () => [document.scrollingElement, ...Array.from(document.querySelectorAll('*'))]
      .filter((el): el is HTMLElement => el instanceof HTMLElement && el.scrollHeight > el.clientHeight);
    const read = () => scrollers().map((el) => el.scrollTop).join(',');
    for (const el of scrollers()) el.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    const first = read();
    await new Promise((resolve) => { window.setTimeout(resolve, 250); });
    const second = read();
    return first === second && /^[0,]*$/.test(second);
  }), { timeout: 15_000, message: 'every scroller stands still at its top' }).toBe(true);
}

/** Opens the twin's form on each side: its own tab after, the card under Run's first screen before. */
async function openTwinForm(page: Page, side: BuilderSide): Promise<void> {
  await page.goto(side === 'after' ? '/sim?tab=quickstart&make=twin' : '/sim?tab=quickstart');
  await expect(startOf(page, side)).toBeVisible();
}

/** The key that starts the twin: the tab's Start after, the card's own key before. */
const startOf = (page: Page, side: BuilderSide): Locator =>
  (side === 'after' ? twinStartKey(page) : twinCard(page).getByRole('button', { name: 'Run digital twin' }));

/** Drives one state on one side; the page is left as its picture shows it. */
export async function driveBuilderState(page: Page, side: BuilderSide, state: BuilderState): Promise<() => void> {
  let release = () => {};
  if (state === 'simulation') {
    const origin = side === 'before' ? BUILDER_BEFORE : BUILDER_AFTER;
    await page.goto('/sim', { referer: `${origin}/` });
    await expect(page.getByTestId('run-first-screen')).toBeVisible();
    await expect(page.getByTestId('start-key')).toBeVisible();
    await builderToTop(page);
    return release;
  }
  await openTwinForm(page, side);
  if (state === 'twin-restored') {
    await twinName(page).fill(RESTORED_NAME);
    await page.reload();
    await expect(startOf(page, side)).toBeVisible();
    await builderToTop(page);
    if (side === 'before') {
      await page.getByRole('heading', { name: 'Run a digital twin' }).evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }));
    }
    return release;
  }
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/quickstart/simulate-intervention', async (route) => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response }).catch(() => undefined);
  });
  await twinCard(page).getByRole('button', { name: 'Patient · treatment' }).click();
  if (side === 'after') await pressTwinStart(page);
  else await startOf(page, side).click();
  await expect(twinRunning(page)).toBeVisible();
  // Every frame of the run has arrived; its answer waits.
  await expect(twinStat(page, 'Turn')).toContainText('2 / 2');
  await expect(twinStat(page, 'Tools forged')).toContainText('1');
  if (state === 'twin-result') {
    release();
    await expect(twinResult(page)).toBeVisible();
  }
  await builderToTop(page);
  return release;
}

/**
 * Writes one picture of the window, with no pointer over a control and no
 * focus ring, and checks it holds the layout's pixels.
 */
export async function captureBuilder(page: Page, side: BuilderSide, file: string, layout: BuilderLayout, folder = BUILDER_PICTURES): Promise<void> {
  const dir = `${folder}/${side}`;
  await mkdir(dir, { recursive: true });
  await page.mouse.move(0, layout.height - 1);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(page.locator('body'));
  const png = await page.screenshot({ path: `${dir}/${file}`, animations: 'disabled', caret: 'hide' });
  expect([png.readUInt32BE(16), png.readUInt32BE(20)], file).toEqual([layout.width * layout.scale, layout.height * layout.scale]);
}

/**
 * Holds the pictures this run wrote to the published ones: the same files on
 * each side, none missing, none extra, none empty, and each the same pixels
 * at the same size. Empty when they match.
 */
export async function compareBuilderPictures(page: Page, matrix?: {
  captures: string;
  published: string;
  files: readonly string[];
}): Promise<string[]> {
  const captures = matrix?.captures ?? BUILDER_PICTURES;
  const originals = matrix?.published ?? BUILDER_PUBLISHED;
  const files = matrix?.files ?? BUILDER_FILES;
  if (files.length === 0) return ['The picture matrix is empty'];
  const faults: string[] = [];
  const names = async (dir: string): Promise<string[]> => (await readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [] as string[];
    throw error;
  })).filter((name) => name.endsWith('.png')).sort();
  for (const side of BUILDER_SIDES) {
    for (const dir of [captures, originals]) {
      const found = await names(`${dir}/${side}`);
      const missing = files.filter((file) => !found.includes(file));
      const extra = found.filter((file) => !files.includes(file));
      if (missing.length) faults.push(`${dir}/${side} lacks ${missing.join(', ')}`);
      if (extra.length) faults.push(`${dir}/${side} holds files no state names: ${extra.join(', ')}`);
    }
    for (const file of files) {
      const [made, published] = await Promise.all([
        readFile(`${captures}/${side}/${file}`).catch(() => null),
        readFile(`${originals}/${side}/${file}`).catch(() => null),
      ]);
      if (!made || !published) continue;
      if (made.length === 0 || published.length === 0) {
        faults.push(`${side}/${file} is empty`);
        continue;
      }
      if (matrix) {
        if (!made.equals(published)) faults.push(`${side}/${file} differs from the published PNG`);
        continue;
      }
      const same = await page.evaluate(async (sources) => {
        const decode = async (png: string) => {
          const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: 'image/png' }));
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          return { size: `${canvas.width}x${canvas.height}`, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
        };
        const [a, b] = await Promise.all(sources.map(decode));
        let differ = 0;
        if (a.pixels.length === b.pixels.length) {
          for (let i = 0; i < a.pixels.length; i += 1) if (a.pixels[i] !== b.pixels[i]) differ += 1;
        }
        return { sizes: [a.size, b.size], differ, comparable: a.pixels.length === b.pixels.length };
      }, [made.toString('base64'), published.toString('base64')]);
      if (!same.comparable || same.sizes[0] !== same.sizes[1]) faults.push(`${side}/${file}: ${same.sizes[0]} drawn, ${same.sizes[1]} published`);
      else if (same.differ > 0) faults.push(`${side}/${file}: ${same.differ} bytes of its pixels differ from the published picture`);
    }
  }
  return faults;
}
