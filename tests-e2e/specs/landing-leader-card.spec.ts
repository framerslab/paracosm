/**
 * A leader's card on the home page's saved run (issue #651): hovering or
 * focusing a leader's name shows the leader's name and archetype, the six
 * HEXACO scores, each a bar with its score, and the orders the run records
 * the leader running on, in full. The pinned run records no orders, so its
 * cards show the scores alone, never a preset's orders the run may not have
 * run on. Served by the real server at / with the real build's digest of
 * the pinned run (GET /landing-replay.json).
 *
 * What it proves, at 390 by 844 and 1,440 by 900 px in both looks:
 * - the name (each side's head from 768 px, the switch on a phone) names its
 *   card with aria-describedby, and hover opens the card with the same rows,
 *   words and scores as the traits table under the run, and no orders;
 * - the card overlays the run, adds no height to the page, its scores fill
 *   its width, it scrolls only inside itself, and its words are 15 px or
 *   larger at 7:1 or more;
 * - leaving the name and the card closes it, and Escape closes it;
 * - Tab reaches each name and opens its card, and Escape closes it, with no
 *   pointer;
 * - the card stays open while the run plays on to the next turn;
 * - a press on a side's name keeps its card open, and a press outside closes
 *   it; on a touch screen a tap on the switch shows the colony, a tap on the
 *   shown colony's switch opens its leader's card, and a second tap or a tap
 *   outside closes it;
 * - on the hosted demo each leader's first card counts once a page view as
 *   leader_card_open, the landing page's (tests-e2e/support/consent-server.ts).
 *
 * Each width and look saves a picture of each card into
 * test-pictures/landing-leader-card/, which CI uploads.
 */
import { mkdirSync } from 'node:fs';
import { test, expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test';
import { measureText, saidOf, type TextMeasure } from '../support/readability.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The landing page is read from the local servers this suite starts.');

const BASE = 'http://127.0.0.1:3456';
/** The hosted demo's server with its analytics on (tests-e2e/support/consent-server.ts) and its count sink. */
const HOSTED = 'http://127.0.0.1:3464';
const SINK = 'http://127.0.0.1:3465';
const PICTURES = 'test-pictures/landing-leader-card';
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];
type Side = 0 | 1;

interface Leader { name: string; archetype: string; hexaco: Record<string, number>; instructions: string }
let leaders: Leader[];

test.beforeAll(async ({ request }) => {
  mkdirSync(PICTURES, { recursive: true });
  const response = await request.get(`${BASE}/landing-replay.json`);
  expect(response.status(), 'the server sends the build’s digest of the pinned run').toBe(200);
  leaders = (await response.json() as { leaders: Leader[] }).leaders;
  expect(leaders).toHaveLength(2);
  for (const leader of leaders) {
    expect(leader.instructions, `the pinned run records no orders for ${leader.name}, and the digest takes none from the scenario`).toBe('');
  }
});

async function open(browser: Browser, look: Look, options: BrowserContextOptions & { base?: string } = {}): Promise<{ page: Page; errors: string[]; close: () => Promise<void> }> {
  const { base = BASE, ...contextOptions } = options;
  const context = await browser.newContext({ baseURL: base, viewport: { width: 1440, height: 900 }, ...contextOptions });
  await context.addInitScript((chosen) => {
    try { localStorage.setItem('paracosm-theme', chosen); } catch { /* storage refused: the look stays the default */ }
  }, look);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(replay(page)).toHaveAttribute('data-state', 'ready', { timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
  return { page, errors, close: () => context.close() };
}

const replay = (page: Page) => page.getByRole('region', { name: 'A saved run of Mars Genesis, replayed' });
const runLine = (page: Page) => replay(page).getByRole('slider', { name: 'Turns' });
const playKey = (page: Page) => replay(page).locator('.lp-play');
const cardOf = (page: Page, side: Side) => replay(page).locator(`#lp-leader-card-${side === 0 ? 'a' : 'b'}`);
/** The name that opens a leader's card: the side's head from 768 px, the switch under it. */
const nameOf = (page: Page, side: Side, width: number): Locator => width >= 768
  ? replay(page).locator(`.lp-side-${side === 0 ? 'a' : 'b'} .lp-leader-name`)
  : replay(page).locator('.lp-leader-key').nth(side);

/** The traits table's rows under the run: each trait's key, its words and the side's score. */
async function tableRows(page: Page, side: Side): Promise<string[][]> {
  return replay(page).locator('.lp-traits tbody tr').evaluateAll((rows, at) => rows.map(row => [
    row.getAttribute('data-trait') ?? '', row.querySelector('th')?.textContent?.trim() ?? '', row.querySelectorAll('td')[at]?.textContent?.trim() ?? '',
  ]), side);
}

/** The card's rows: each trait's key, its words and its score. */
async function cardRows(card: Locator): Promise<string[][]> {
  return card.locator('.lp-leader-trait').evaluateAll(rows => rows.map(row => [
    row.getAttribute('data-trait') ?? '', row.querySelector('.lp-leader-trait-name')?.textContent?.trim() ?? '', row.querySelector('.lp-leader-score')?.textContent?.trim() ?? '',
  ]));
}

/** The card's words under the issue's figures: 15 px or larger, the orders at 12:1, every other word at 7:1. */
function underFigures(words: TextMeasure[]): string[] {
  return words.filter(word => word.px < 15 || word.ratio < (word.role === 'body' ? 12 : 7)).map(saidOf);
}

/** Where the card stands and how it fills itself. */
async function cardBox(card: Locator) {
  return card.evaluate(box => {
    const style = getComputedStyle(box);
    const scores = box.querySelector('.lp-leader-traits') as HTMLElement;
    const inner = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return {
      position: style.position, overflowX: style.overflowX, overflowY: style.overflowY,
      scrollsSideways: box.scrollWidth > box.clientWidth,
      scoresFill: Math.abs(scores.getBoundingClientRect().width - inner) <= 1,
      left: box.getBoundingClientRect().left, right: box.getBoundingClientRect().right,
    };
  });
}

const pageHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

for (const viewport of VIEWPORTS) {
  for (const look of LOOKS) {
    test(`a leader's name opens the card with the traits table's scores and no orders at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport });
      try {
        for (const side of [0, 1] as const) {
          const name = nameOf(page, side, viewport.width);
          const card = cardOf(page, side);
          await expect(name).toHaveAttribute('aria-describedby', `lp-leader-card-${side === 0 ? 'a' : 'b'}`);
          await expect(card).toBeHidden();
          const height = await pageHeight(page);
          await name.hover();
          await expect(card).toBeVisible();
          await expect(card).toHaveAttribute('role', 'tooltip');
          await expect(card.locator('.lp-peek-name')).toHaveText(leaders[side].name);
          await expect(card).toContainText(leaders[side].archetype);
          const rows = await cardRows(card);
          expect(rows, 'six trait rows').toHaveLength(6);
          expect(rows, "the card's rows are the traits table's").toEqual(await tableRows(page, side));
          for (const [key, , score] of rows) expect(score).toBe(leaders[side].hexaco[key].toFixed(2));
          // The pinned run records no orders: the card shows the scores alone.
          await expect(card.locator('.lp-leader-orders')).toHaveCount(0);
          await expect(card).not.toContainText('orders');
          // Over the run, taking no room of its own, filling its width and scrolling only inside itself.
          expect(await pageHeight(page), 'the card adds no height to the page').toBe(height);
          const box = await cardBox(card);
          expect(box).toMatchObject({ position: 'absolute', overflowX: 'hidden', overflowY: 'auto', scrollsSideways: false, scoresFill: true });
          expect(box.left).toBeGreaterThanOrEqual(0);
          expect(box.right).toBeLessThanOrEqual(viewport.width);
          expect(underFigures(await measureText(page, card))).toEqual([]);
          await page.waitForTimeout(300);
          await page.screenshot({ path: `${PICTURES}/${viewport.width}-${look}-${side + 1}.png` });
          // Leaving the name and the card closes it.
          await page.mouse.move(2, viewport.height - 2);
          await expect(card).toBeHidden();
          // Escape closes it too.
          await name.hover();
          await expect(card).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(card).toBeHidden();
          await page.mouse.move(2, viewport.height - 2);
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });

    test(`Tab opens each leader's card and Escape closes it, with no pointer, at ${viewport.width} px in the ${look} look`, async ({ browser }) => {
      const { page, errors, close } = await open(browser, look, { viewport, reducedMotion: 'reduce' });
      try {
        await runLine(page).focus();
        for (const side of [0, 1] as const) {
          const name = nameOf(page, side, viewport.width);
          for (let press = 0; press < 40; press++) {
            await page.keyboard.press('Tab');
            if (await name.evaluate(element => element === document.activeElement)) break;
          }
          await expect(name).toBeFocused();
          await expect(cardOf(page, side)).toBeVisible();
          await expect(cardOf(page, side).locator('.lp-leader-orders')).toHaveCount(0);
          expect(await cardRows(cardOf(page, side))).toEqual(await tableRows(page, side));
          const card = cardOf(page, side);
          if (viewport.width < 768 && await card.evaluate(box => box.scrollHeight > box.clientHeight + 1)) {
            // Where the card is taller than its room, the arrow and page keys scroll it from the name.
            await page.keyboard.press('PageDown');
            await expect.poll(() => card.evaluate(box => box.scrollTop)).toBeGreaterThan(0);
            await page.keyboard.press('End');
            await expect.poll(() => card.evaluate(box => Math.ceil(box.scrollTop + box.clientHeight) >= box.scrollHeight)).toBe(true);
            await page.keyboard.press('Home');
            await expect.poll(() => card.evaluate(box => box.scrollTop)).toBe(0);
            await expect(name, 'focus stays on the name').toBeFocused();
          }
          await page.keyboard.press('Escape');
          await expect(cardOf(page, side)).toBeHidden();
          await expect(name, 'focus stays on the name').toBeFocused();
        }
        expect(errors).toEqual([]);
      } finally {
        await close();
      }
    });
  }
}

test("the card stays open while the run plays on to the next turn", async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 } });
  try {
    if ((await playKey(page).textContent())?.trim() === 'Play') await playKey(page).click();
    await expect(playKey(page)).toHaveText('Pause');
    await nameOf(page, 0, 1440).hover();
    await expect(cardOf(page, 0)).toBeVisible();
    const before = Number(await runLine(page).inputValue());
    await expect.poll(async () => Number(await runLine(page).inputValue()), { timeout: 20_000 }).toBeGreaterThan(before);
    await expect(cardOf(page, 0)).toBeVisible();
    await expect(cardOf(page, 0).locator('.lp-leader-trait')).toHaveCount(6);
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test("a press on a side's name keeps its card open until a press outside or a second press", async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'dark', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const name = nameOf(page, 1, 1440);
    await name.click();
    await expect(cardOf(page, 1)).toBeVisible();
    await page.mouse.move(2, 600);
    await page.waitForTimeout(400);
    await expect(cardOf(page, 1), 'a pressed card stays when the pointer leaves').toBeVisible();
    await page.mouse.click(2, 600);
    await expect(cardOf(page, 1)).toBeHidden();
    await name.click();
    await expect(cardOf(page, 1)).toBeVisible();
    await name.click();
    await expect(cardOf(page, 1)).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

test('on a touch screen a tap on the switch shows the colony, a tap on the shown colony’s switch opens its leader’s card, and a tap outside closes it', async ({ browser }) => {
  const { page, errors, close } = await open(browser, 'light', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  try {
    const key = replay(page).locator('.lp-leader-key').nth(1);
    await key.tap();
    await expect(replay(page).locator('.lp-sides'), 'the switch shows its colony, as it did').toHaveAttribute('data-shown', '1');
    // A tap that changes the colony leaves its field uncovered.
    await expect(cardOf(page, 1)).toBeHidden();
    await key.tap();
    await expect(cardOf(page, 1)).toBeVisible();
    await expect(cardOf(page, 1).locator('.lp-leader-trait')).toHaveCount(6);
    await page.locator('#lp-title').tap();
    await expect(cardOf(page, 1)).toBeHidden();
    // A second tap on the shown colony's switch closes the card too.
    await key.tap();
    await expect(cardOf(page, 1)).toBeVisible();
    await key.tap();
    await expect(cardOf(page, 1)).toBeHidden();
    // With a card open, a tap on the other colony's switch shows that colony with no card over it.
    await key.tap();
    await expect(cardOf(page, 1)).toBeVisible();
    await replay(page).locator('.lp-leader-key').nth(0).tap();
    await expect(replay(page).locator('.lp-sides')).toHaveAttribute('data-shown', '0');
    await expect(cardOf(page, 1)).toBeHidden();
    await expect(cardOf(page, 0)).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});

/** The count events the hosted server forwarded for one browser, by its user agent. */
async function forwarded(agent: string): Promise<Array<{ name?: string; url?: string; props?: Record<string, string> }>> {
  const all = await (await fetch(`${SINK}/received`)).json() as Array<{ body: { name?: string; url?: string; props?: Record<string, string> }; userAgent: string | null }>;
  return all.filter(event => event.userAgent === agent).map(event => event.body);
}

test("each leader's card counts once a page view as the landing page's leader_card_open", async ({ browser }) => {
  const agent = `paracosm-leader-card-e2e/${Math.random().toString(36).slice(2, 10)}`;
  // A tall window keeps the names above the analytics choices bar, which stays up unanswered so the count runs.
  const { page, errors, close } = await open(browser, 'dark', { base: HOSTED, viewport: { width: 1440, height: 1400 }, userAgent: agent, reducedMotion: 'reduce' });
  try {
    await page.waitForFunction(() => (window as { paracosmConsent?: { ready?: boolean } }).paracosmConsent?.ready === true);
    for (const side of [0, 0, 1] as const) {
      await nameOf(page, side, 1440).hover();
      await expect(cardOf(page, side)).toBeVisible();
      await page.mouse.move(2, 1300);
      await expect(cardOf(page, side)).toBeHidden();
    }
    const cards = async () => (await forwarded(agent)).filter(event => event.name === 'leader_card_open');
    await expect.poll(async () => (await cards()).length, { timeout: 10_000 }).toBe(2);
    await page.waitForTimeout(1_500);
    const counted = await cards();
    expect(counted, 'once a leader').toHaveLength(2);
    for (const event of counted) {
      expect(event).toEqual(expect.objectContaining({ url: 'https://paracosm.agentos.sh/', props: { surface: 'home', trait_model: 'hexaco' } }));
    }
    expect(errors).toEqual([]);
  } finally {
    await close();
  }
});
