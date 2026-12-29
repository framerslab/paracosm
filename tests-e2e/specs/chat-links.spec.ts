/**
 * A person's name as a link that opens the conversation with that person
 * (issue #449; docs/design/chat-redesign-2026-12-06, feature 11).
 *
 * Wherever the product names a person of the run, the name opens the
 * conversation with that person chosen in that colony, by their id: in
 * Reports, beside their words, on the Chat page, and on Watch's event cards
 * and Visualization's person card beside the run (issue #728). The link's
 * own address is the Chat page's on every tab, so a press with a modifier
 * key opens that page in a new tab.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts);
 * the run on screen is its one saved run, the example run's own events.
 *
 * Pictures go to test-pictures/chat-links/.
 */
import { test, expect, type Browser, type Page, type TestInfo } from '@playwright/test';
import { reportStage } from '../support/report-turn.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The saved run is read on a local server.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-links';
type Look = 'light' | 'dark';

let addresses = 0;
async function open(browser: Browser, info: TestInfo, width: number, height: number, look: Look, path: string) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.108.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  await page.goto(path);
  return { context, page };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const query = (page: Page) => new URL(page.url()).searchParams;

/** The saved run's id, from the server's own list. */
async function savedRun(page: { get: (url: string) => Promise<{ json: () => Promise<unknown> }> }): Promise<string> {
  const { sessions } = await (await page.get(`${BASE}/sessions`)).json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  return sessions[0].id;
}

/** After a press on a person's link: Chat is the open tab with that person chosen in that colony. */
async function expectChatWith(page: Page, name: string, colony: '1' | '2', saved: string) {
  const chat = chatOf(page);
  await expect(chat.getByRole('heading', { name, exact: true })).toBeVisible();
  expect(query(page).get('tab')).toBe('chat');
  expect(query(page).get('colony')).toBe(colony);
  expect(query(page).get('agent')).toMatch(/^col-/);
  expect(query(page).get('replay')).toBe(saved);
  const leader = colony === '1' ? 'Aria Chen' : 'Dietrich Voss';
  await expect(chat.getByText(new RegExp(` · ${leader}'s colony · Simulated person$`))).toBeVisible();
  // Arriving by a link puts focus on the message field.
  await expect(chat.getByRole('textbox', { name: /^Message to / })).toBeFocused();
}

/** After a press on a person's link on Watch or Visualization: they are chosen in that colony beside the run, whose tab and address stay. */
async function expectBesideWith(page: Page, name: string, colony: '1' | '2', before: string) {
  const chat = chatOf(page);
  await expect(page.locator('#tabpanel-chat')).toHaveAttribute('data-chat-place', 'beside');
  await expect(chat.getByRole('heading', { name, exact: true })).toBeVisible();
  const leader = colony === '1' ? 'Aria Chen' : 'Dietrich Voss';
  await expect(chat.getByText(new RegExp(` · ${leader}'s colony · Simulated person$`))).toBeVisible();
  await expect(chat.getByRole('textbox', { name: /^Message to / })).toBeFocused();
  expect(page.url()).toBe(before);
}

for (const [width, height, look] of [[1440, 900, 'dark'], [390, 844, 'light']] as const) {
  test(`in Reports a person's name opens Chat with them chosen in their colony, ${width} px, ${look}`, async ({ browser, request }, info) => {
    const saved = await savedRun(request);
    const { context, page } = await open(browser, info, width, height, look, `/sim?replay=${encodeURIComponent(saved)}&tab=reports`);
    try {
      // The people who spoke in the turn on screen stand on a tab of it, each leader's on their own side.
      const stage = reportStage(page);
      await stage.getByRole('tab', { name: 'People', exact: true }).click({ timeout: 30_000 });
      const underAria = stage.getByRole('link', { name: /^Talk with .+ in Aria Chen's colony$/ });
      const underVoss = stage.getByRole('link', { name: /^Talk with .+ in Dietrich Voss's colony$/ });
      await expect(underAria.first()).toBeVisible({ timeout: 30_000 });
      await expect(underVoss.first()).toBeVisible();
      const link = underAria.first();
      const name = (await link.innerText()).trim();
      await expect(link).toHaveAccessibleName(`Talk with ${name} in Aria Chen's colony`);
      await expect(link).toHaveAttribute('href', /[?&]tab=chat(&|$)/);
      await expect(link).toHaveAttribute('href', /[?&]colony=1(&|$)/);
      await expect(link).toHaveAttribute('href', /[?&]agent=col-[a-z0-9-]+(&|$)/);
      // The name keeps the colour of its place and is told by its underline.
      expect(await link.evaluate(el => getComputedStyle(el).textDecorationLine)).toBe('underline');
      // The name is read where it stands on the screen: a report is longer than a phone is tall.
      await link.scrollIntoViewIfNeeded();
      if (width < 600) {
        // On a phone the press area reaches 44 px: a press 18 px above the name's middle still lands on the link.
        const box = (await link.boundingBox())!;
        const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('a')?.getAttribute('aria-label') ?? null, {
          x: box.x + Math.min(box.width / 2, 20), y: box.y + box.height / 2 - 18,
        });
        expect(hit).toBe(`Talk with ${name} in Aria Chen's colony`);
      }
      await page.screenshot({ path: `${PICTURES}/reports-names-${width}-${look}.png`, animations: 'disabled' });

      await link.click();
      await expectChatWith(page, name, '1', saved);
      if (width < 600) {
        // The conversation is the whole screen, with People leading back to the list.
        await expect(chatOf(page).getByRole('button', { name: 'People', exact: true })).toBeVisible();
        await expect(chatOf(page).getByRole('listbox', { name: "People of Aria Chen's colony", exact: true })).toBeHidden();
      } else {
        await expect(chatOf(page).getByRole('option', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},`) })).toHaveAttribute('aria-selected', 'true');
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    } finally {
      await context.close();
    }
  });
}

test("a name in the other colony's column opens Chat in that colony", async ({ browser, request }, info) => {
  const saved = await savedRun(request);
  const { context, page } = await open(browser, info, 1440, 900, 'dark', `/sim?replay=${encodeURIComponent(saved)}&tab=reports`);
  try {
    await reportStage(page).getByRole('tab', { name: 'People', exact: true }).click({ timeout: 30_000 });
    const link = reportStage(page).getByRole('link', { name: /^Talk with .+ in Dietrich Voss's colony$/ }).first();
    await expect(link).toBeVisible({ timeout: 30_000 });
    const name = (await link.innerText()).trim();
    await link.click();
    await expectChatWith(page, name, '2', saved);
    await expect(chatOf(page).getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true })).toHaveAttribute('aria-selected', 'true');
  } finally {
    await context.close();
  }
});

test("on Watch a person's name beside their words opens the conversation beside the run, and Chat in a new tab by a modifier key", async ({ browser, request }, info) => {
  const saved = await savedRun(request);
  const { context, page } = await open(browser, info, 1440, 900, 'light', `/sim?replay=${encodeURIComponent(saved)}&tab=sim&watchTurn=end`);
  try {
    // A pair's Watch shows one turn at a time; read all at once, each turn stands with its event cards.
    await page.getByRole('button', { name: /^Read all \d+ turns at once$/ }).first().click({ timeout: 30_000 });
    // A turn's voices fold open to the people's own words.
    const voices = page.locator('details').filter({ has: page.locator('summary', { hasText: /\d+ VOICES/ }) }).first();
    await expect(voices).toBeAttached({ timeout: 30_000 });
    await voices.locator('summary', { hasText: /\d+ VOICES/ }).click();
    await voices.locator('summary', { hasText: /^quotes \(\d+\)$/ }).click();
    const link = voices.getByRole('link', { name: /^Talk with .+ in .+'s colony$/ }).first();
    await expect(link).toBeVisible();
    const name = (await link.innerText()).trim();
    const colony = (await link.getAttribute('href'))!.match(/[?&]colony=(\d)/)![1] as '1' | '2';
    await expect(link).toHaveAccessibleName(new RegExp(`^Talk with ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} in `));
    await page.screenshot({ path: `${PICTURES}/watch-names-1440-light.png`, animations: 'disabled' });
    const before = page.url();
    await link.click();
    await expectBesideWith(page, name, colony, before);
    // Its x gives focus back to the name.
    await chatOf(page).getByRole('button', { name: 'Close the conversation', exact: true }).click();
    await expect(link).toBeFocused();
    const [chatTab] = await Promise.all([context.waitForEvent('page'), link.click({ modifiers: ['ControlOrMeta'] })]);
    await expect(page.locator('#tabpanel-chat')).toBeHidden();
    await expectChatWith(chatTab, name, colony, saved);
  } finally {
    await context.close();
  }
});

test("Visualization's person card opens the conversation beside the run with that person by id", async ({ browser, request }, info) => {
  const saved = await savedRun(request);
  const { context, page } = await open(browser, info, 1440, 900, 'dark', `/sim?replay=${encodeURIComponent(saved)}&tab=viz`);
  try {
    // The grid draws its people on a canvas; its roster lists them as keys, and a row opens the person's card.
    await expect(page.getByRole('img', { name: / colony, turn \d+\./ }).first()).toBeAttached({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Open roster', exact: true }).first().click();
    const roster = page.getByRole('dialog', { name: / roster$/ });
    await expect(roster).toBeVisible();
    await roster.locator('button[title^="Erik Lindqvist · "]').first().press('Enter');
    // The pinned card is the run view's: its Talk with link names the person and their colony.
    const card = page.getByRole('dialog', { name: 'Erik Lindqvist drilldown', exact: true });
    await expect(card).toBeVisible();
    const talk = card.getByRole('link', { name: /^Talk with Erik Lindqvist\b/ });
    const colony = (await talk.getAttribute('href'))!.match(/[?&]colony=(\d)/)![1] as '1' | '2';
    await expect(talk).toHaveAttribute('href', /[?&]agent=col-erik-lindqvist(&|$)/);
    const before = page.url();
    await talk.click();
    await expectBesideWith(page, 'Erik Lindqvist', colony, before);
    expect(query(page).get('tab')).toBe('viz');
    await expect(card, 'the card stands aside').toBeHidden();
    await page.keyboard.press('Escape');
    await expect(card, 'and is back').toBeVisible();
    await expect(talk).toBeFocused();
  } finally {
    await context.close();
  }
});
