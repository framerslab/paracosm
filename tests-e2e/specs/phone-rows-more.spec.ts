/**
 * Three more rows and windows of the Viz tab on a phone, found while the
 * rows of keys were made one row (phone-rows-and-grid-window.spec.ts).
 *
 * Every row of keys stays one row at every width from 320 px: fewer parts
 * first, then a More panel, then a row that scrolls sideways with a visible
 * fade at each edge that hides parts and a named Previous and Next key beside
 * it, each disabled at its end, moving about one view, gliding, and in one
 * step under reduced motion. No key is made smaller to fit.
 *
 * - The timeline (the step keys, play, the turn line with its scrubber and
 *   marks, the speed and Latest) is one row inside the window at 320, 390 and
 *   1440 in both looks: no part stands outside the row or spills past it, the
 *   turn on screen is marked, and on a phone every key is 44 px tall and wide
 *   and the scrubber is at least 44 px wide and tall.
 * - On a phone the 24-leader run's turn words, in the Turn story panel, point
 *   to the list of leaders for the rest of them.
 *
 * The stored runs are the real server's: the pair run
 * (tests-e2e/support/shared-run-server.ts) and the 24-actor run
 * (tests-e2e/support/cohort-run-server.ts), each played through the server's
 * own replay route.
 *
 * Pictures of each surface at 320, 390 and 1440 in both looks go to
 * test-pictures/phone-rows-more/, which CI uploads. Each is taken before that
 * surface's checks, so a failing run leaves them too.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { COHORT_SERVER, LOOKS, PAIR_SERVER, RUNS, pairSessionId, replayUrl, sessionIdByName, useLook, type Look } from '../support/forge-view-pages';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on local servers of their own.');

test.use({ deviceScaleFactor: 2 });

const PICTURES = 'test-pictures/phone-rows-more';
/** The first of the 24-actor run's actors: tests-e2e/support/forge-fixtures.ts. */
const FIRST_ACTOR = 'Aria Chen';

/** The widths every row is read at: a desktop, a phone and the narrowest phone. */
const WIDTHS = [1440, 390, 320] as const;
/** Below this width a key is a phone's: 44 px tall and wide or more. */
const PHONE_BELOW = 900;
const PHONE_TARGET = 44;
const MIN_ROW_FONT = 15;

const sizeOf = (width: number) => ({ width, height: width < PHONE_BELOW ? 844 : 900 });

/** Waits until the page shows the look it was opened in. */
const lookShown = (page: Page, look: Look) =>
  page.waitForFunction((l) => document.documentElement.classList.contains('light') === (l === 'light'), look);

/** Waits until the replay has played in to its end: the page's run status reads Complete. */
const replayComplete = (page: Page, timeout: number) =>
  expect(page.getByRole('status', { name: /^Simulation status: Complete\./ })).toBeAttached({ timeout });

/** Lets the page lay out and paint twice after a change. */
const painted = (page: Page) =>
  page.evaluate(() => new Promise<void>((resolve) => { requestAnimationFrame(() => requestAnimationFrame(() => resolve())); }));

/** A picture of the window, or of the band of it that holds `part` when the window is a desktop's. */
async function picture(page: Page, name: string, part?: Locator, pad = 160): Promise<void> {
  const path = `${PICTURES}/${name}.png`;
  const { width, height } = page.viewportSize()!;
  const box = part && width >= PHONE_BELOW ? await part.boundingBox() : null;
  if (!box) {
    await page.screenshot({ path, animations: 'disabled' });
    return;
  }
  const top = Math.max(0, Math.floor(box.y - pad));
  const bottom = Math.min(height, Math.ceil(box.y + box.height + pad));
  await page.screenshot({ path, animations: 'disabled', clip: { x: 0, y: top, width, height: bottom - top } });
}

/** Opens a stored run's replay on the Viz tab at one size in one look, played in to its end. */
async function openViz(page: Page, request: APIRequestContext, run: 'pair' | string, look: Look, size: { width: number; height: number }, timeout: number): Promise<void> {
  const server = run === 'pair' ? PAIR_SERVER : COHORT_SERVER;
  const id = run === 'pair' ? await pairSessionId(request) : await sessionIdByName(request, COHORT_SERVER, run);
  await page.setViewportSize(size);
  await useLook(page, look);
  // The Viz tab keeps its mode on the device: each open starts from LIVING.
  await page.addInitScript(() => { window.localStorage.removeItem('paracosm:gridMode'); });
  await page.goto(replayUrl(server, id, 'viz'));
  await lookShown(page, look);
  await replayComplete(page, timeout);
}

/** One row of parts as the page lays it out. */
interface RowRead {
  /** How many of the row's own parts are drawn. */
  parts: number;
  /** Every drawn part shares one line: the lowest top is above the highest bottom. */
  oneRow: boolean;
  /** The row scrolls sideways: its parts are wider than its window and it lets them scroll. */
  scrolls: boolean;
  clientWidth: number;
  scrollWidth: number;
  /** Parts that stand outside the row's window while the row does not scroll. */
  outside: string[];
  /** The row's window ends inside the page's. */
  inWindow: boolean;
  /** The mask the row is drawn through: its edge fade. */
  fade: string;
  /** Each key and menu in the row, with its size. */
  keys: Array<{ name: string; width: number; height: number }>;
  /** The row's sliders, with their width and whether each stands inside the row. */
  sliders: Array<{ name: string; width: number; height: number; inside: boolean }>;
  /** The type size of each visible text label or control. */
  labels: Array<{ name: string; fontSize: number }>;
  /** The row's words, as a reader sees them. */
  text: string;
}

async function readRow(row: Locator): Promise<RowRead> {
  return row.evaluate((el) => {
    const drawn = (c: Element) => {
      const r = c.getBoundingClientRect();
      return getComputedStyle(c).display !== 'none' && r.width > 0 && r.height > 0;
    };
    const named = (c: Element) => (c.getAttribute('aria-label') ?? (c as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 48);
    const shown = Array.from(el.children).filter(drawn);
    const rects = shown.map(c => c.getBoundingClientRect());
    const cs = getComputedStyle(el);
    const scrolls = (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1;
    const box = el.getBoundingClientRect();
    const left = box.left + el.clientLeft;
    const right = left + el.clientWidth;
    const inside = (r: DOMRect) => r.left >= left - 0.5 && r.right <= right + 0.5;
    return {
      parts: shown.length,
      oneRow: rects.length <= 1 || Math.max(...rects.map(r => r.top)) < Math.min(...rects.map(r => r.bottom)),
      scrolls,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      outside: scrolls ? [] : shown.filter((_, i) => !inside(rects[i])).map(named),
      inWindow: box.left >= -0.5 && box.right <= document.documentElement.clientWidth + 0.5,
      fade: cs.getPropertyValue('mask-image') || cs.getPropertyValue('-webkit-mask-image') || 'none',
      keys: Array.from(el.querySelectorAll('button, select')).filter(drawn).map((c) => {
        const r = c.getBoundingClientRect();
        return { name: named(c), width: r.width, height: r.height };
      }),
      sliders: Array.from(el.querySelectorAll('input[type="range"]')).filter(drawn).map((c) => {
        const r = c.getBoundingClientRect();
        return { name: named(c), width: r.width, height: r.height, inside: inside(r) };
      }),
      labels: Array.from(el.querySelectorAll('span, button, select')).filter(drawn)
        .map(c => ({ name: named(c), fontSize: parseFloat(getComputedStyle(c).fontSize) })),
      text: (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim(),
    };
  });
}

/** The page does not scroll sideways. */
const pageScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * Puts back any box around a row that a pointer action scrolled sideways, and
 * names each one in the test's annotations.
 */
async function unshift(row: Locator): Promise<void> {
  const moved = await row.evaluate((el) => {
    const out: string[] = [];
    for (let box = el.parentElement; box; box = box.parentElement) {
      if (box.scrollLeft === 0) continue;
      out.push(`${box.tagName.toLowerCase()}${box.id ? `#${box.id}` : ''}.${String(box.className).split(/\s+/).filter(Boolean)[0] ?? ''} at ${box.scrollLeft} px`);
      box.scrollLeft = 0;
    }
    return out;
  });
  if (moved.length) test.info().annotations.push({ type: 'scrolled sideways, put back', description: moved.join('; ') });
}

/** The keys of a row that scrolls: its named Previous and Next keys, beside the row. */
const previousKey = (row: Locator) => row.locator('xpath=..').getByRole('button', { name: /^Show previous / });
const nextKey = (row: Locator) => row.locator('xpath=..').getByRole('button', { name: /^Show next / });

/**
 * One row at one width: drawn, one row, inside the window, with no part
 * outside it while it does not scroll, and the page not scrolling sideways.
 * Soft checks, so one run names every row that misses.
 */
async function expectOneRow(page: Page, row: Locator, where: string): Promise<RowRead> {
  await unshift(row);
  const read = await readRow(row);
  expect.soft(read.parts, `${where}: the row draws its parts`).toBeGreaterThan(0);
  expect.soft(read.oneRow, `${where}: the row is one row`).toBe(true);
  expect.soft(read.outside, `${where}: no part stands outside the row while it does not scroll`).toEqual([]);
  expect.soft(read.inWindow, `${where}: the row ends inside the window`).toBe(true);
  expect.soft(await pageScroll(page), `${where}: the page does not scroll sideways`).toBeLessThanOrEqual(0);
  return read;
}

/**
 * A row that scrolls: an edge fade, and its named Previous and Next keys,
 * 44 px tall and wide on a phone. True when both keys are there.
 */
async function expectScrollParts(row: Locator, read: RowRead, where: string, width: number): Promise<boolean> {
  const previous = previousKey(row);
  const next = nextKey(row);
  expect.soft(read.fade, `${where}: the row that scrolls fades at its edge`).toContain('gradient');
  await expect.soft(previous, `${where}: the row that scrolls has its Previous key`).toBeVisible();
  await expect.soft(next, `${where}: the row that scrolls has its Next key`).toBeVisible();
  const both = (await previous.count()) === 1 && (await next.count()) === 1;
  if (both && width < PHONE_BELOW) {
    for (const key of [previous, next]) {
      const box = await key.boundingBox();
      const name = await key.getAttribute('aria-label');
      expect.soft(box?.height ?? 0, `${where}: the row's ${name} key is 44 px tall on a phone`).toBeGreaterThanOrEqual(PHONE_TARGET - 0.5);
      expect.soft(box?.width ?? 0, `${where}: the row's ${name} key is 44 px wide on a phone`).toBeGreaterThanOrEqual(PHONE_TARGET - 0.5);
    }
  }
  return both;
}

/**
 * Presses a scroll key and waits until the row has moved and then stands
 * still across two frames, so the next read sees the glide's end. The keys
 * are enabled only while more than 1 px is left, so every press moves the row.
 */
async function pressAndSettle(row: Locator, key: Locator, message: string): Promise<void> {
  const from = await row.evaluate(el => el.scrollLeft);
  await key.click();
  await expect.poll(() => row.evaluate((el, start) => new Promise<boolean>((resolve) => {
    const at = el.scrollLeft;
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(Math.abs(at - start) > 0.25 && el.scrollLeft === at)));
  }), from), { message }).toBe(true);
}

/**
 * The Previous and Next keys of a row that scrolls: disabled at their ends,
 * each press about one view, a glide with motion and one step without.
 */
async function expectScrollKeys(page: Page, row: Locator, where: string): Promise<void> {
  const previous = previousKey(row);
  const next = nextKey(row);
  await row.evaluate((el) => { el.scrollLeft = 0; });
  await painted(page);
  await expect.soft(previous, `${where}: Previous is disabled at the start`).toBeDisabled();
  await expect.soft(next, `${where}: Next is enabled at the start`).toBeEnabled();

  // A press glides: the row scrolls through several frames to its place.
  const counted = await row.evaluate((el) => {
    const w = window as unknown as { __rowScrolls: number; __rowCounter?: { el: Element; count: () => void } };
    if (w.__rowCounter) w.__rowCounter.el.removeEventListener('scroll', w.__rowCounter.count);
    w.__rowScrolls = 0;
    const count = () => { w.__rowScrolls += 1; };
    el.addEventListener('scroll', count);
    w.__rowCounter = { el, count };
    return { view: el.clientWidth, end: el.scrollWidth - el.clientWidth };
  });
  await pressAndSettle(row, next, `${where}: Next moves the row and it comes to rest`);
  await expect.poll(() => row.evaluate(el => el.scrollLeft), { message: `${where}: Next moves about one view` })
    .toBeGreaterThanOrEqual(Math.min(counted.view * 0.5, counted.end) - 1);
  expect.soft(await page.evaluate(() => (window as unknown as { __rowScrolls: number }).__rowScrolls), `${where}: the press glides through several frames`).toBeGreaterThan(1);
  await expect.soft(previous, `${where}: Previous is enabled once the row has moved`).toBeEnabled();

  // To the end: Next is disabled there.
  for (let i = 0; i < 40 && !(await next.isDisabled()); i += 1) {
    await pressAndSettle(row, next, `${where}: Next press ${i + 2} moves the row and it comes to rest`);
  }
  await expect.soft(next, `${where}: Next is disabled at the end`).toBeDisabled();
  expect.soft(await row.evaluate(el => el.scrollWidth - el.clientWidth - el.scrollLeft), `${where}: Next brought the row to its end`).toBeLessThanOrEqual(1);

  // Previous moves it back.
  await pressAndSettle(row, previous, `${where}: Previous moves the row back and it comes to rest`);
  await expect.soft(next, `${where}: Next is enabled once the row has moved back`).toBeEnabled();

  // Under reduced motion a press moves the row in one step: Previous, or
  // Next when the row stands at its start again.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const key = (await previous.isEnabled()) ? previous : next;
  const before = await row.evaluate(el => el.scrollLeft);
  await key.click();
  const afterPress = await row.evaluate(el => el.scrollLeft);
  expect.soft(Math.abs(afterPress - before), `${where}: under reduced motion ${await key.getAttribute('aria-label')} moves the row at once`).toBeGreaterThan(1);
  await painted(page);
  expect.soft(await row.evaluate(el => el.scrollLeft), `${where}: under reduced motion the row does not glide on`).toBe(afterPress);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await row.evaluate((el) => { el.scrollLeft = 0; });
}

// ── The Viz tab's play controls ──────────────────────────────────────────

/** The Viz tab's timeline: the play keys, the turn line with its scrubber and marks, the speed and Latest. */
const playRow = (page: Page) => page.getByTestId('viz-timeline');

function expectReadableRow(read: RowRead, where: string): void {
  const small = read.labels.filter(label => label.fontSize < MIN_ROW_FONT)
    .map(label => `${label.name}: ${label.fontSize} px`);
  expect.soft(small, `${where}: the row's labels are at least ${MIN_ROW_FONT} px`).toEqual([]);
}

function expectPhoneKeys(read: RowRead, where: string): void {
  const small = read.keys.filter(key => key.width < PHONE_TARGET - 0.5 || key.height < PHONE_TARGET - 0.5)
    .map(key => `${key.name}: ${key.width.toFixed(1)} × ${key.height.toFixed(1)} px`);
  expect.soft(small, `${where}: every key is at least ${PHONE_TARGET} px wide and tall on a phone`).toEqual([]);
}

for (const look of LOOKS) {
  test(`the Viz play controls are one row inside the window at 320, 390 and 1440, with 44 px keys on a phone, in the ${look} look`, async ({ page, request }) => {
    test.setTimeout(240_000);
    await openViz(page, request, 'pair', look, sizeOf(1440), 60_000);
    for (const width of WIDTHS) {
      await test.step(`${width}`, async () => {
        await page.setViewportSize(sizeOf(width));
        await painted(page);
        const row = playRow(page);
        await expect(row).toBeVisible();
        await row.evaluate((el) => { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
        await painted(page);
        await picture(page, `${width}-${look}-viz-play-row`, row, 220);
        const where = `${width}, ${look}, the play controls`;
        const read = await expectOneRow(page, row, where);
        expectReadableRow(read, where);
        expect.soft(read.scrolls, `${where}: the row fits without scrolling`).toBe(false);
        expect.soft(read.scrollWidth, `${where}: no part spills past the row (${read.scrollWidth} px of parts in ${read.clientWidth} px)`).toBeLessThanOrEqual(read.clientWidth + 1);
        await expect.soft(row.locator('[aria-current="step"]'), `${where}: the row marks the turn on screen`).toHaveCount(1);
        const slider = read.sliders.find(s => s.name === 'Scrub timeline');
        expect.soft(slider?.inside, `${where}: the scrub slider stands inside the row`).toBe(true);
        expect.soft(slider?.width ?? 0, `${where}: the scrub slider is at least 44 px wide`).toBeGreaterThanOrEqual(PHONE_TARGET - 0.5);
        if (width < PHONE_BELOW) {
          expectPhoneKeys(read, where);
          expect.soft(slider?.height ?? 0, `${where}: the scrub slider is at least 44 px tall on a phone`).toBeGreaterThanOrEqual(PHONE_TARGET - 0.5);
        }
      });
    }
  });
}

const foldKey = (page: Page) => page.getByRole('button', { name: 'Collapse per-actor outcomes', exact: true });
const openKey = (page: Page) => page.getByRole('button', { name: 'Expand per-actor outcomes', exact: true });

// ── The "+N more" line ────────────────────────────────────────────────────

test('on a phone the turn words of the 24-actor run point to the list that holds the rest of its leaders', async ({ page, request }) => {
  test.setTimeout(180_000);
  await openViz(page, request, RUNS.dozens, 'dark', { width: 390, height: 844 }, 90_000);
  const more = page.locator('[role="status"] div').filter({ hasText: /^\+\d+ more/ });

  // The turn's words stand in the Turn story panel, in More on a phone.
  await page.getByRole('button', { name: /^Show more tools/ }).click();
  await page.getByRole('button', { name: 'Turn story', exact: true }).click();
  await openKey(page).click();
  await expect(more).toHaveCount(1);
  const words = await more.textContent();
  await picture(page, '390-dark-turn-story-more-line');
  expect.soft(words, `the line points to the list of leaders ("${words}")`).toMatch(/list of 24 leaders/);
});
