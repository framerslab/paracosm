/**
 * The chosen person's line of turns in Chat (issue #449;
 * docs/design/chat-redesign-2026-12-06, feature 4).
 *
 * From 1,100 px the turns a person lived stand at the left of the
 * messages, one mark a turn; below that they are behind a disclosure of
 * the conversation's head, in a row with About. A turn opens in place to
 * what the colony decided and how it ended, the person's own words where
 * the run holds them, and a link to that turn on Watch.
 *
 * The server is the one the first-visit spec uses
 * (tests-e2e/support/chat-example-server.ts): the example run's record and
 * the same run saved as a session. It holds no session under the id the
 * example record names, so the example run's turns carry no link to Watch
 * here; the saved run on screen carries it.
 *
 * Pictures go to test-pictures/chat-person-turns/.
 */
import { test, expect, type Browser, type Page, type TestInfo } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is read on a local server.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-person-turns';
type Look = 'light' | 'dark';

let addresses = 0;
async function openChat(browser: Browser, info: TestInfo, width: number, height: number, look: Look, path = '/sim?tab=chat') {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.101.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  await page.goto(path);
  return { context, page };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const person = (page: Page, name: RegExp) => chatOf(page).getByRole('option', { name });
const turnsOf = (page: Page, name: string) => chatOf(page).getByRole('list', { name: `Turns ${name} lived through`, exact: true });
const turnHead = (page: Page, name: string, turn: number) => turnsOf(page, name).getByRole('button', { name: new RegExp(`^Turn ${turn}, `) });

for (const look of ['dark', 'light'] as const) {
  test(`a person's turns stand beside the messages and open in place, 1440 px, ${look}`, async ({ browser }, info) => {
    const { context, page } = await openChat(browser, info, 1440, 900, look);
    try {
      const chat = chatOf(page);
      await person(page, /^Erik Lindqvist,/).click();
      const turns = turnsOf(page, 'Erik Lindqvist');

      await test.step('six turns, each with its tag and title, at the left of the messages', async () => {
        const heading = chat.getByRole('heading', { name: 'What Erik lived through', exact: true });
        await expect(heading).toBeVisible();
        // A heading of this screen is Inter, never the mono face the dashboard gives its headings.
        expect(await heading.evaluate(el => getComputedStyle(el).fontFamily)).toMatch(/^"?Inter/);
        await expect(turns.getByRole('listitem')).toHaveCount(6);
        await expect(turns.getByRole('listitem').nth(0)).toContainText('T1 · 2035');
        await expect(turns.getByRole('listitem').nth(0)).toContainText('Landfall');
        await expect(turns.getByRole('listitem').nth(5)).toContainText('T6 · 2075');
        await expect(turnHead(page, 'Erik Lindqvist', 2)).toHaveAccessibleName('Turn 2, 2043, Perchlorate in the Water Loop: Quiet Poison, Slow Fallout');
        const spine = (await turns.boundingBox())!;
        const field = (await chat.getByRole('textbox', { name: 'Message to Erik', exact: true }).boundingBox())!;
        expect(spine.x + spine.width).toBeLessThanOrEqual(field.x);
        const column = (await chat.getByRole('complementary', { name: 'What Erik lived through', exact: true }).boundingBox())!;
        expect(column.width).toBe(300);
        // The free messages' line keeps its room under the field, clear of the panel's foot.
        const line = (await chat.getByText('30 free messages an hour. No key needed.', { exact: true }).boundingBox())!;
        expect(column.y + column.height - (line.y + line.height)).toBeGreaterThanOrEqual(12);
        // The tag is the one place the mono face stands.
        expect(await turns.getByText('T2 · 2043', { exact: true }).evaluate(el => getComputedStyle(el).fontFamily)).toContain('JetBrains Mono');
        expect(await turns.getByText('T2 · 2043', { exact: true }).evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBe(15);
      });

      await test.step("a turn opens to the colony's record, and says where the run holds no words of the person's", async () => {
        const second = turnHead(page, 'Erik Lindqvist', 2);
        await expect(second).toHaveAttribute('aria-expanded', 'false');
        await second.click();
        await expect(second).toHaveAttribute('aria-expanded', 'true');
        await expect(turns.getByText('Aria Chen decided: Run the full cycle and re-calibrate on the fly. It failed: 1 died, 9 were born.', { exact: true })).toBeVisible();
        await expect(turns.getByText("No words of Erik's from this turn.", { exact: true })).toBeVisible();
        // The example run opens on Watch only where the server holds its saved session; this one does not.
        await expect(turns.getByRole('link')).toHaveCount(0);
        await second.click();
        await expect(second).toHaveAttribute('aria-expanded', 'false');
        await expect(turns.getByText("No words of Erik's from this turn.", { exact: true })).toHaveCount(0);
      });

      await test.step("a turn with the person's own words shows them, marked as written by a model", async () => {
        await turnHead(page, 'Erik Lindqvist', 5).click();
        await expect(turns.getByText("Erik's words that turn", { exact: true })).toBeVisible();
        const quote = turns.getByText(/^My body doesn’t care about morale/);
        await expect(quote).toBeVisible();
        await expect(quote).toHaveAttribute('data-ai-generated', 'true');
        expect(await quote.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBe(18);
      });

      await test.step('the line is one tab stop: arrow keys move from turn to turn and Enter opens one', async () => {
        await turnHead(page, 'Erik Lindqvist', 5).focus();
        await page.keyboard.press('ArrowUp');
        await expect(turnHead(page, 'Erik Lindqvist', 4)).toBeFocused();
        await page.keyboard.press('Home');
        await expect(turnHead(page, 'Erik Lindqvist', 1)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(turnHead(page, 'Erik Lindqvist', 1)).toHaveAttribute('aria-expanded', 'true');
        expect(await turns.locator('[data-turn-head][tabindex="0"]').count()).toBe(1);
      });

      await test.step('About is folded at the foot, and lists what else the run knows', async () => {
        const about = chat.getByRole('button', { name: 'About Erik', exact: true });
        await expect(about).toHaveAttribute('aria-expanded', 'false');
        await expect(chat.getByText('Partner: Mei Kowalski', { exact: true })).toHaveCount(0);
        await about.click();
        await expect(about).toHaveAttribute('aria-expanded', 'true');
        for (const line of ['Age 85', 'Came to the colony from outside', 'Partner: Mei Kowalski', 'Honesty-humility 0.32', 'Emotionality 0.79', 'Extraversion 0.73', 'Agreeableness 0.49', 'Conscientiousness 0.22', 'Openness 0.51']) {
          await expect(chat.getByText(line, { exact: true })).toBeVisible();
        }
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: `${PICTURES}/turns-1440-${look}.png`, animations: 'disabled' });
      });

      await test.step('a name under Trusts chooses that person', async () => {
        await person(page, /^Dr\. Yuki Tanaka,/).click();
        await chat.getByRole('button', { name: 'About Yuki', exact: true }).click();
        await expect(chat.getByText('Children: 2', { exact: true })).toBeVisible();
        await chat.getByRole('button', { name: 'Luna Rivera', exact: true }).click();
        await expect(chat.getByRole('heading', { name: 'Luna Rivera', exact: true })).toBeVisible();
        await expect(person(page, /^Luna Rivera,/)).toHaveAttribute('aria-selected', 'true');
      });

      await test.step('someone born late has the turns they lived, and one turn says so', async () => {
        await person(page, /^Sol Tanaka, Child, Science/).click();
        await expect(turnsOf(page, 'Sol Tanaka').getByRole('listitem')).toHaveCount(2);
        await expect(turnsOf(page, 'Sol Tanaka').getByRole('listitem').nth(0)).toContainText('T5 · 2067');
        await person(page, /^Orion Yamamoto,/).click();
        await expect(turnsOf(page, 'Orion Yamamoto').getByRole('listitem')).toHaveCount(1);
        await expect(chat.getByText('Orion joined at turn 6. One turn to ask about.', { exact: true })).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });

  test(`below 1,100 px the turns and About are two disclosures in one row under the head, 390 px, ${look}`, async ({ browser }, info) => {
    const { context, page } = await openChat(browser, info, 390, 844, look);
    try {
      const chat = chatOf(page);
      await person(page, /^Erik Lindqvist,/).click();
      const lived = chat.getByRole('button', { name: 'What Erik lived through', exact: true });
      const about = chat.getByRole('button', { name: 'About Erik', exact: true });
      await expect(lived).toHaveAttribute('aria-expanded', 'false');
      await expect(about).toHaveAttribute('aria-expanded', 'false');
      const [a, b] = await Promise.all([lived.boundingBox(), about.boundingBox()]);
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
      expect(a!.height).toBeGreaterThanOrEqual(44);
      await expect(turnsOf(page, 'Erik Lindqvist')).toHaveCount(0);

      await lived.click();
      await expect(lived).toHaveAttribute('aria-expanded', 'true');
      await expect(turnsOf(page, 'Erik Lindqvist').getByRole('listitem')).toHaveCount(6);
      const head = turnHead(page, 'Erik Lindqvist', 2);
      expect((await head.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await head.click();
      await expect(chat.getByText('Aria Chen decided: Run the full cycle and re-calibrate on the fly. It failed: 1 died, 9 were born.', { exact: true })).toBeVisible();
      // The turns stand above the messages, over the field.
      const field = (await chat.getByRole('textbox', { name: 'Message to Erik', exact: true }).boundingBox())!;
      expect((await head.boundingBox())!.y).toBeLessThan(field.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${PICTURES}/turns-390-${look}.png`, animations: 'disabled' });

      await about.click();
      await expect(chat.getByText('Partner: Mei Kowalski', { exact: true })).toBeVisible();
      await lived.click();
      await expect(turnsOf(page, 'Erik Lindqvist')).toHaveCount(0);
      await expect(chat.getByText('Partner: Mei Kowalski', { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
}

test('the line moves beside the messages at 1,100 px', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, 1099, 800, 'dark');
  try {
    const chat = chatOf(page);
    await person(page, /^Erik Lindqvist,/).click();
    await expect(chat.getByRole('button', { name: 'What Erik lived through', exact: true })).toBeVisible();
    await expect(turnsOf(page, 'Erik Lindqvist')).toHaveCount(0);
    await page.setViewportSize({ width: 1100, height: 800 });
    await expect(chat.getByRole('button', { name: 'What Erik lived through', exact: true })).toHaveCount(0);
    await expect(turnsOf(page, 'Erik Lindqvist').getByRole('listitem')).toHaveCount(6);
    expect((await chat.getByRole('complementary', { name: 'What Erik lived through', exact: true }).boundingBox())!.width).toBe(260);
  } finally {
    await context.close();
  }
});

test("a turn of a run on screen opens on Watch at that turn, on that colony", async ({ browser, request }, info) => {
  const listed = await request.get(`${BASE}/sessions`);
  const { sessions } = await listed.json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  const { context, page } = await openChat(browser, info, 1440, 900, 'dark', `/sim?replay=${encodeURIComponent(sessions[0].id)}&tab=chat`);
  try {
    const chat = chatOf(page);
    await chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
    await person(page, /^Carlos Fernandez,/).click();
    // Under Dietrich Voss the run holds his own words at turns 2 to 4, and he died as turn 5 began: he lived four turns.
    await expect(turnsOf(page, 'Carlos Fernandez').getByRole('listitem')).toHaveCount(4);
    await turnHead(page, 'Carlos Fernandez', 3).click();
    await expect(turnsOf(page, 'Carlos Fernandez').getByText("Carlos's words that turn", { exact: true })).toBeVisible();
    const link = turnsOf(page, 'Carlos Fernandez').getByRole('link', { name: 'Open turn 3 on Watch', exact: true });
    await expect(link).toHaveAttribute('href', /[?&]tab=sim(&|$)/);
    await expect(link).toHaveAttribute('href', /[?&]watchTurn=3(&|$)/);
    await expect(link).toHaveAttribute('href', /[?&]watchPlace=2(&|$)/);
    await link.click();
    await expect(page).toHaveURL(/[?&]tab=sim(&|$)/);
    await expect(page).toHaveURL(/[?&]watchTurn=3(&|$)/);
    await expect(page).toHaveURL(/[?&]watchPlace=2(&|$)/);
    await expect(chat).toBeHidden();
  } finally {
    await context.close();
  }
});
