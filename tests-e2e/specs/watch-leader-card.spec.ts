/**
 * A leader's card on Watch (issue #651): hovering or focusing a leader's name
 * on a colony's head, on a colony's tab or in the actor bar shows the
 * leader's name and archetype, the trait scores, each a bar with its score,
 * and the orders the leader runs on, in full.
 *
 * The page talks to the real server over HTTP
 * (tests-e2e/support/run-view-server.ts). Its runs are the hosted demo's
 * example (Mars Genesis, Aria Chen against Dietrich Voss) as its replay
 * streams it, whose opening roster carries each leader's scores and no
 * orders, so each card shows the orders Mars Genesis gives its preset leader;
 * the same run with each leader's orders on its opening roster, as a run's
 * first frame carries them, the first leader with no scores and the second
 * on the ai-agent trait model with orders long enough to scroll; and the same
 * run whose first leader is not the preset leader and has no orders.
 *
 * - At 1440 and 390 px in both looks each colony's head, each tab and the
 *   actor bar name their card with aria-describedby, and hover opens it with
 *   the run's scores and orders; the card stands over the page, adds no
 *   height, fills its width, scrolls only inside itself, and its words are
 *   15 px or larger, the orders at 12:1 and every other word at 7:1.
 * - Leaving the name and the card closes it, and Escape closes it.
 * - Tab reaches a colony's name and opens its card, and Escape closes it,
 *   with no pointer.
 * - The card stays open while the run plays on to the next turn.
 * - On a touch screen a tap on a colony's tab selects it and opens its card,
 *   and a tap outside closes it. A press on a colony's name opens the
 *   leader's report, as it did, and the card goes.
 * - A leader on the ai-agent model shows that model's axes and never HEXACO's;
 *   a leader with no scores shows its orders alone, and one with no orders its
 *   scores alone.
 * - Each leader's first card counts once a page view as leader_card_open.
 *
 * Each journey saves its pictures into test-pictures/watch-leader-card/,
 * which CI uploads.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test, expect, type Browser, type Locator, type Page } from '@playwright/test';
import { measureText, saidOf, type TextMeasure } from '../support/readability.js';
import { AI_AGENT_TRAITS, NOT_PRESET_OPENNESS, ORDERS_FIRST, ORDERS_SECOND, RUN_LABELS } from '../support/run-view.js';
import { aiAgentModel } from '../../src/engine/traits/ai-agent.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on a local server of their own.');
test.skip(process.env.RUN_VIEW_FIXTURE !== '1', "Set RUN_VIEW_FIXTURE=1 to start the stored runs' server (playwright.config.ts).");

const SERVER = 'http://127.0.0.1:3507';
const PICTURES = 'test-pictures/watch-leader-card';
const TURNS = 6;
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];
const HEXACO = [
  ['honestyHumility', 'Honesty-Humility'], ['emotionality', 'Emotionality'], ['extraversion', 'Extraversion'],
  ['agreeableness', 'Agreeableness'], ['conscientiousness', 'Conscientiousness'], ['openness', 'Openness'],
] as const;

interface Leader { name: string; archetype: string; hexaco: Record<string, number> }
/** The example run's opening roster, as its replay records it. */
const roster = (gunzipSync(readFileSync(new URL('../fixtures/example-run.jsonl.gz', import.meta.url))).toString('utf8').trim().split('\n')
  .map(line => JSON.parse(line) as [string, Record<string, unknown>])
  .find(([event, data]) => event === 'status' && data.phase === 'parallel')![1].actors as Leader[]);
/** The orders Mars Genesis gives each preset leader. */
const presetOrders = new Map((JSON.parse(readFileSync(new URL('../../scenarios/mars.json', import.meta.url), 'utf8')) as {
  presets: Array<{ leaders: Array<{ name: string; instructions: string }> }>;
}).presets[0].leaders.map(leader => [leader.name, leader.instructions]));

test.use({ baseURL: SERVER });
test.beforeAll(() => { mkdirSync(PICTURES, { recursive: true }); });

interface Opened {
  run?: keyof typeof RUN_LABELS;
  size?: { width: number; height: number };
  look?: Look;
  touch?: boolean;
  /** The rest of the address: the turn it opens on, and whether it plays from it. */
  at?: string;
  /** Count every event the page sends, as a visitor whose analytics choices allow it. */
  counted?: Array<{ n: string; u: string; p: Record<string, string> }>;
}

async function openRun(browser: Browser, { run = 'example', size = WIDE, look = 'dark', touch = false, at = 'watchTurn=2', counted }: Opened = {}): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({
    baseURL: SERVER, viewport: size, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC', hasTouch: touch, isMobile: touch,
  });
  await context.addInitScript(theme => { window.localStorage.setItem('paracosm-theme', theme); }, look);
  if (counted) {
    await context.addInitScript(() => { (window as { paracosmConsent?: unknown }).paracosmConsent = { allows: () => true, ready: true }; });
    await context.route('**/api/event', async route => {
      counted.push(JSON.parse(route.request().postData() ?? '{}'));
      await route.fulfill({ status: 204 });
    });
  }
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const answer = await page.request.get('/sessions');
  expect(answer.ok()).toBe(true);
  const { sessions } = await answer.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const stored = sessions.find(session => session.scenarioName === RUN_LABELS[run]);
  expect(stored, `the server stores "${RUN_LABELS[run]}"`).toBeDefined();
  await page.goto(`/sim?replay=${encodeURIComponent(stored!.id)}&tab=sim${at ? `&${at}` : ''}`);
  await expect(line(page)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  return { page, errors };
}

const line = (page: Page) => page.getByRole('slider', { name: 'Run line' });
/** A colony's name in its head, place 1 or 2. */
const headName = (page: Page, place: 1 | 2): Locator => page.locator(`#tabpanel-sim [data-testid="watch-grid-panel"][data-place="${place}"] [data-leader-card$=":head"]`);
/** A colony's tab, on a phone. */
const tabName = (page: Page, place: 1 | 2): Locator => page.locator('#tabpanel-sim [role="tab"][data-leader-card$=":tab"]').nth(place - 1);
/** A leader's name in the actor bar of the all-turns view. */
const barName = (page: Page, place: 1 | 2): Locator => page.locator('#tabpanel-sim .leaders-row [data-leader-card$=":bar"]').nth(place - 1);
/** The card a name names. */
async function cardOf(name: Locator): Promise<Locator> {
  const id = await name.getAttribute('aria-describedby');
  expect(id, 'the name names its card').toBeTruthy();
  return name.page().locator(`[id="${id}"]`);
}

/** The card's rows: each trait's key, its words and its score. */
async function rowsOf(card: Locator): Promise<string[][]> {
  return card.locator('li[data-trait]').evaluateAll(rows => rows.map(row => [
    row.getAttribute('data-trait') ?? '', ...Array.from(row.querySelectorAll(':scope > span')).filter(part => part.textContent).map(part => part.textContent!.trim()),
  ]));
}

/** HEXACO's six rows for a leader's scores, as the card and the home page's traits table write them. */
const hexacoRows = (hexaco: Record<string, number>) => HEXACO.map(([key, label]) => [key, label, hexaco[key].toFixed(2)]);

/** The card's words under the issue's figures: 15 px or larger, the orders at 12:1, every other word at 7:1. */
function underFigures(words: TextMeasure[]): string[] {
  return words.filter(word => word.px < 15 || word.ratio < (word.role === 'body' ? 12 : 7)).map(saidOf);
}

/** Where the card stands and how it fills itself. */
async function boxOf(card: Locator) {
  return card.evaluate(box => {
    const style = getComputedStyle(box);
    const orders = box.querySelector('[data-leader-orders]') as HTMLElement | null;
    const inner = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const rect = box.getBoundingClientRect();
    return {
      position: style.position, overflowX: style.overflowX, overflowY: style.overflowY,
      scrollsSideways: box.scrollWidth > box.clientWidth,
      scrollsDown: box.scrollHeight > box.clientHeight + 1,
      ordersFill: orders === null || Math.abs(orders.getBoundingClientRect().width - inner) <= 1,
      inWindow: rect.left >= 0 && rect.right <= window.innerWidth,
    };
  });
}

const pageHeight = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight);

/** Hovers a name and reads its card against a leader of the run. */
async function readCard(page: Page, name: Locator, leader: Leader, orders: string, picture?: string): Promise<Locator> {
  const card = await cardOf(name);
  await expect(card).toBeHidden();
  const height = await pageHeight(page);
  await name.hover();
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('role', 'tooltip');
  await expect(card.locator('p').first()).toHaveText(leader.name);
  await expect(card).toContainText(leader.archetype);
  expect(await rowsOf(card), `${leader.name}'s six scores, as the run records them`).toEqual(hexacoRows(leader.hexaco));
  await expect(card.locator('[data-leader-orders]')).toHaveText(orders);
  expect(await pageHeight(page), 'the card adds no height to the page').toBe(height);
  expect(await boxOf(card)).toMatchObject({ position: 'fixed', overflowX: 'hidden', overflowY: 'auto', scrollsSideways: false, ordersFill: true, inWindow: true });
  expect(underFigures(await measureText(page, card))).toEqual([]);
  if (picture) {
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${PICTURES}/${picture}.png` });
  }
  return card;
}

/** Moves the pointer off every name and card. */
const away = (page: Page) => page.mouse.move(2, (page.viewportSize()?.height ?? 800) - 2);

for (const look of LOOKS) {
  test(`at 1440 px in the ${look} look, each colony's head and the actor bar open the leader's card with the run's scores and orders`, async ({ browser }) => {
    const { page, errors } = await openRun(browser, { look });
    try {
      for (const place of [1, 2] as const) {
        const leader = roster[place - 1];
        const card = await readCard(page, headName(page, place), leader, presetOrders.get(leader.name)!, `1440-${look}-head-${place}`);
        // The run records no orders: the card says these are the scenario's.
        await expect(card).toContainText("The scenario's orders for this leader");
        await away(page);
        await expect(card).toBeHidden();
        await headName(page, place).hover();
        await expect(card).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(card).toBeHidden();
        await away(page);
      }
      // The actor bar, over the run's turns read all at once.
      await page.getByRole('button', { name: `Read all ${TURNS} turns at once`, exact: true }).click();
      for (const place of [1, 2] as const) {
        const leader = roster[place - 1];
        const card = await readCard(page, barName(page, place), leader, presetOrders.get(leader.name)!, place === 1 ? `1440-${look}-bar` : undefined);
        await page.keyboard.press('Escape');
        await expect(card).toBeHidden();
        await away(page);
      }
      expect(errors).toEqual([]);
    } finally {
      await page.context().close();
    }
  });

  // On a phone a saved run's colony heads keep their people line alone (#581): the tabs name the leaders.
  test(`at 390 px in the ${look} look, each colony's tab and the actor bar open the leader's card`, async ({ browser }) => {
    const { page, errors } = await openRun(browser, { look, size: PHONE });
    try {
      for (const place of [1, 2] as const) {
        const leader = roster[place - 1];
        const card = await readCard(page, tabName(page, place), leader, presetOrders.get(leader.name)!, `390-${look}-tab-${place}`);
        await page.keyboard.press('Escape');
        await expect(card).toBeHidden();
        await away(page);
      }
      await page.getByRole('button', { name: `Read all ${TURNS} turns at once`, exact: true }).click();
      const bar = barName(page, 2);
      await bar.scrollIntoViewIfNeeded();
      await readCard(page, bar, roster[1], presetOrders.get(roster[1].name)!, `390-${look}-bar`);
      expect(errors).toEqual([]);
    } finally {
      await page.context().close();
    }
  });
}

test("Tab reaches a colony's name and opens its card, and Escape closes it, with no pointer", async ({ browser }) => {
  const { page, errors } = await openRun(browser, {});
  try {
    const name = headName(page, 1);
    const card = await cardOf(name);
    await page.locator('body').focus();
    for (let press = 0; press < 120; press++) {
      await page.keyboard.press('Tab');
      if (await name.evaluate(element => element === document.activeElement)) break;
    }
    await expect(name).toBeFocused();
    await expect(card).toBeVisible();
    expect(await rowsOf(card)).toEqual(hexacoRows(roster[0].hexaco));
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(name, 'focus stays on the name').toBeFocused();
    // Tab goes on to the next name, whose card opens in its place.
    const next = headName(page, 2);
    for (let press = 0; press < 60; press++) {
      await page.keyboard.press('Tab');
      if (await next.evaluate(element => element === document.activeElement)) break;
    }
    await expect(next).toBeFocused();
    await expect(await cardOf(next)).toBeVisible();
    await expect(card).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(await cardOf(next)).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

test('the card stays open while the run plays on to the next turn', async ({ browser }) => {
  const { page, errors } = await openRun(browser, { at: 'watchTurn=2&watchPlay=1' });
  try {
    await expect(line(page)).toHaveAttribute('aria-valuetext', `Turn 2 of ${TURNS} on screen`, { timeout: 20_000 });
    const name = headName(page, 1);
    const card = await cardOf(name);
    await name.hover();
    await expect(card).toBeVisible();
    await expect(line(page)).toHaveAttribute('aria-valuetext', `Turn 3 of ${TURNS} on screen`, { timeout: 20_000 });
    await expect(card, 'the card stays open as the turn changes').toBeVisible();
    await expect(card.locator('[data-leader-orders]')).toHaveText(presetOrders.get(roster[0].name)!);
    await page.screenshot({ path: `${PICTURES}/1440-dark-playing.png` });
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

test("on a touch screen a tap on a colony's tab selects it and opens its card, and a tap outside closes it", async ({ browser }) => {
  const { page, errors } = await openRun(browser, { size: PHONE, touch: true, look: 'light' });
  try {
    const tab = tabName(page, 2);
    const card = await cardOf(tab);
    await tab.tap();
    await expect(tab, 'the tab shows its colony').toHaveAttribute('aria-selected', 'true');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-leader-orders]')).toHaveText(presetOrders.get(roster[1].name)!);
    await page.getByRole('slider', { name: 'Run line' }).tap();
    await expect(card).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

test("a press on a colony's name opens the leader's report, as it did, and its card goes", async ({ browser }) => {
  const { page, errors } = await openRun(browser, {});
  try {
    const name = headName(page, 2);
    const card = await cardOf(name);
    await name.hover();
    await expect(card).toBeVisible();
    await name.click();
    await expect(page.getByRole('dialog', { name: `Report for ${roster[1].name}` })).toBeVisible();
    await expect(card).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

test("a leader on another trait model shows that model's axes, a leader with no scores its orders alone, and long orders scroll inside the card", async ({ browser }) => {
  const { page, errors } = await openRun(browser, { run: 'ordersAndModels' });
  try {
    // The first leader records orders and no scores: no rows, no bars.
    const first = await cardOf(headName(page, 1));
    await headName(page, 1).hover();
    await expect(first).toBeVisible();
    await expect(first.locator('li')).toHaveCount(0);
    await expect(first).not.toContainText('scores');
    await expect(first.locator('[data-leader-orders]')).toHaveText(ORDERS_FIRST);
    // Orders the run records are the run's own.
    await expect(first).toContainText('Orders');
    await expect(first).not.toContainText("The scenario's orders");
    await away(page);
    await expect(first).toBeHidden();
    // The second is on the ai-agent model: its own six axes by their names, never HEXACO's.
    const second = await cardOf(headName(page, 2));
    await headName(page, 2).hover();
    await expect(second).toBeVisible();
    await expect(second).toContainText('AI Agent scores, 0 to 1');
    expect(await rowsOf(second)).toEqual(aiAgentModel.axes.map(axis => [axis.id, axis.label, AI_AGENT_TRAITS[axis.id as keyof typeof AI_AGENT_TRAITS].toFixed(2)]));
    for (const [, label] of HEXACO) await expect(second).not.toContainText(label);
    await expect(second.locator('[data-leader-orders]')).toHaveText(ORDERS_SECOND);
    expect(await boxOf(second)).toMatchObject({ overflowY: 'auto', scrollsDown: true, scrollsSideways: false, ordersFill: true, inWindow: true });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${PICTURES}/1440-dark-ai-agent.png` });
    // The pointer reaches the card and scrolls it; the card stays.
    await second.hover();
    await page.mouse.wheel(0, 400);
    await expect.poll(() => second.evaluate(box => box.scrollTop)).toBeGreaterThan(0);
    await expect(second).toBeVisible();
    expect(underFigures(await measureText(page, second))).toEqual([]);
    await page.screenshot({ path: `${PICTURES}/1440-dark-ai-agent-scrolled.png` });
    await away(page);
    await expect(second).toBeHidden();
    // With no pointer: Tab to the name opens the card, and the arrow and page keys scroll its long orders.
    await headName(page, 2).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(headName(page, 2)).toBeFocused();
    await expect(second).toBeVisible();
    expect(await second.evaluate(box => box.scrollTop)).toBe(0);
    await page.keyboard.press('PageDown');
    await expect.poll(() => second.evaluate(box => box.scrollTop)).toBeGreaterThan(0);
    const paged = await second.evaluate(box => box.scrollTop);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => second.evaluate(box => box.scrollTop)).toBeGreaterThan(paged);
    await page.keyboard.press('End');
    await expect.poll(() => second.evaluate(box => Math.ceil(box.scrollTop + box.clientHeight) >= box.scrollHeight)).toBe(true);
    await expect(headName(page, 2), 'focus stays on the name').toBeFocused();
    await page.keyboard.press('Escape');
    await expect(second).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

test('a leader with no orders shows its scores alone', async ({ browser }) => {
  const { page, errors } = await openRun(browser, { run: 'noOrders' });
  try {
    const card = await cardOf(headName(page, 1));
    await headName(page, 1).hover();
    await expect(card).toBeVisible();
    expect(await rowsOf(card)).toEqual(hexacoRows({ ...roster[0].hexaco, openness: NOT_PRESET_OPENNESS }));
    await expect(card.locator('[data-leader-orders]')).toHaveCount(0);
    await expect(card).not.toContainText('Orders');
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});

test("each leader's first card counts once a page view as Watch's leader_card_open", async ({ browser }) => {
  const counted: Array<{ n: string; u: string; p: Record<string, string> }> = [];
  const { page, errors } = await openRun(browser, { counted });
  try {
    for (const place of [1, 1, 2] as const) {
      const card = await cardOf(headName(page, place));
      await headName(page, place).hover();
      await expect(card).toBeVisible();
      await away(page);
      await expect(card).toBeHidden();
    }
    // The actor bar's card of a leader already counted is not counted again.
    await page.getByRole('button', { name: `Read all ${TURNS} turns at once`, exact: true }).click();
    await barName(page, 1).hover();
    await expect(await cardOf(barName(page, 1))).toBeVisible();
    await page.waitForTimeout(1_000);
    const cards = counted.filter(event => event.n === 'leader_card_open');
    expect(cards).toEqual([
      { n: 'leader_card_open', u: '/sim', p: { surface: 'watch', trait_model: 'hexaco' } },
      { n: 'leader_card_open', u: '/sim', p: { surface: 'watch', trait_model: 'hexaco' } },
    ]);
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});
