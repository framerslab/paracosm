/**
 * The same question again in Chat: under the other leader, or of someone
 * else (issue #449; docs/design/chat-redesign-2026-12-06, feature 8).
 *
 * Under an answer, Ask the same… puts the answer's question to the same
 * person as they lived under the other leader, or to someone else of the
 * colony. The two answers stand side by side under the question where the
 * messages are 720 px wide or more, each under what tells them apart and
 * with its own row of keys; below that one shows at a time, with the first
 * line of the other under it. On a phone the conversation's head carries
 * the two leaders as a switch. In the page frame (issue #582) the person's
 * turns, which stand beside the messages from 1,100 px, fold into the head
 * while two answers stand beside each other, so the answers keep that room.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts).
 *
 * Pictures go to test-pictures/chat-ask-same/.
 */
import { test, expect, type Browser, type BrowserContext, type Page, type Request, type Route, type TestInfo } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-ask-same';
const QUESTION = 'What happened at turn 2?';
type Look = 'light' | 'dark';

let addresses = 0;
async function open(browser: Browser, info: TestInfo, width: number, height: number, look: Look) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.110.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  const chats: Request[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/chat') chats.push(request);
  });
  await page.goto('/sim?tab=chat');
  return { context, page, chats };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const logOf = (page: Page) => chatOf(page).getByRole('log');
const half = (page: Page, name: string) => logOf(page).getByRole('region', { name, exact: true });

/** Chooses Erik Lindqvist under Aria Chen and asks him one question. */
async function askErik(page: Page) {
  const chat = chatOf(page);
  await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
  const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });
  await field.fill(QUESTION);
  await field.press('Enter');
  await expect(logOf(page).getByText(/^Erik Lindqvist, Senior Structural Engineer, under Aria Chen: .* You asked: What happened at turn 2\?$/)).toBeVisible();
}

/** Spends messages of the context's address through the route itself. */
async function spend(context: BrowserContext, count: number) {
  for (let sent = 0; sent < count; sent++) {
    const response = await context.request.post('/chat', {
      data: { run: 'example', agentId: 'col-mei-okafor', leader: 'Aria Chen', message: `Spent ${sent + 1}.` },
    });
    expect(response.status()).toBe(200);
  }
}

for (const look of ['dark', 'light'] as const) {
  test(`the same question under the other leader stands beside the first answer, 1440 px, ${look}`, async ({ browser }, info) => {
    const { context, page, chats } = await open(browser, info, 1440, 900, look);
    try {
      const chat = chatOf(page);
      const log = logOf(page);
      await askErik(page);
      const key = log.getByRole('button', { name: 'Ask the same…', exact: true });

      await test.step('Ask the same… is the third key of the row, and opens a short menu that Escape closes', async () => {
        const [copy, ask] = await Promise.all([log.getByRole('button', { name: 'Copy answer', exact: true }).boundingBox(), key.boundingBox()]);
        expect(Math.abs(copy!.y - ask!.y)).toBeLessThan(1);
        expect(ask!.x).toBeGreaterThan(copy!.x);
        await expect(key).toHaveAttribute('aria-expanded', 'false');
        await key.click();
        const menu = log.getByRole('menu', { name: 'Ask the same…', exact: true });
        await expect(menu.getByRole('menuitem')).toHaveText(['Under Dietrich Voss', 'Of someone else', 'Close']);
        await expect(menu.getByRole('menuitem', { name: 'Under Dietrich Voss', exact: true })).toBeFocused();
        // The menu is as wide as the row of keys, and stands under it.
        const [row, box] = await Promise.all([log.locator('[data-answer-keys="1"]').boundingBox(), menu.boundingBox()]);
        expect(Math.abs(box!.width - row!.width)).toBeLessThan(2);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
        await expect(key).toBeFocused();
        // A press outside closes it too, and so does Close.
        await key.click();
        await chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true }).click();
        await expect(menu).toHaveCount(0);
        await key.click();
        await menu.getByRole('menuitem', { name: 'Close', exact: true }).click();
        await expect(menu).toHaveCount(0);
      });

      // The person's turns: the column at the left of the messages, or the head's key that opens them.
      const turnsColumn = chat.getByRole('complementary', { name: 'What Erik lived through', exact: true });
      const turnsKey = chat.getByRole('button', { name: 'What Erik lived through', exact: true });

      await test.step('Under Dietrich Voss asks the same person in the other colony, and the two answers stand side by side', async () => {
        await expect(turnsColumn).toBeVisible();
        await expect(turnsKey).toHaveCount(0);
        await key.click();
        await log.getByRole('menuitem', { name: 'Under Dietrich Voss', exact: true }).click();
        const first = half(page, 'Erik under Aria Chen');
        const second = half(page, 'Erik under Dietrich Voss');
        await expect(second.getByText(/^Erik Lindqvist, Senior Structural Engineer, under Dietrich Voss: .* You asked: What happened at turn 2\?$/)).toBeVisible();
        await expect(first.getByText('Under Aria Chen', { exact: true })).toBeVisible();
        await expect(second.getByText('Under Dietrich Voss', { exact: true })).toBeVisible();
        // The menu's row is gone, and focus is not lost with it: it is on the conversation, where the two answers stand.
        await expect(log).toBeFocused();
        // Side by side under the one question: the same top, the second at the right of the first.
        const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()]);
        expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
        expect(b!.x).toBeGreaterThanOrEqual(a!.x + a!.width);
        // The two take the messages' whole room: the person's turns fold into the head while they stand.
        await expect(turnsColumn).toHaveCount(0);
        await expect(turnsKey).toHaveAttribute('aria-expanded', 'false');
        await expect(log.getByText(QUESTION, { exact: true })).toHaveCount(1);
        // Each half has its own row of keys and its own events.
        await expect(first.getByRole('button', { name: 'Copy answer', exact: true })).toBeVisible();
        await expect(second.getByRole('button', { name: 'Copy answer', exact: true })).toBeVisible();
        await expect(first.getByRole('button', { name: /^Drew on \d+ events?$/ })).toBeVisible();
        await expect(second.getByRole('button', { name: /^Drew on \d+ events?$/ })).toBeVisible();
        // The second answer's turns are the other colony's own.
        await expect(second.getByRole('group', { name: 'Events this answer drew on', exact: true })).toContainText('Perchlorate Spike Suspected in Stored Water');
        // The request named the other leader and carried the same question.
        expect(chats).toHaveLength(2);
        expect(chats[1].postDataJSON()).toMatchObject({ agentId: 'col-erik-lindqvist', leader: 'Dietrich Voss', run: 'example', message: QUESTION });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: `${PICTURES}/side-by-side-1440-${look}.png`, animations: 'disabled' });
      });

      await test.step('Back to one answer leaves the first answer as it was, and the other colony keeps its own conversation', async () => {
        await half(page, 'Erik under Aria Chen').getByRole('button', { name: 'Back to one answer', exact: true }).click();
        await expect(half(page, 'Erik under Dietrich Voss')).toHaveCount(0);
        await expect(log.getByRole('button', { name: 'Ask the same…', exact: true })).toBeVisible();
        // One answer again: the person's turns stand back at the left of the messages.
        await expect(turnsColumn).toBeVisible();
        await expect(turnsKey).toHaveCount(0);
        await chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
        await expect(chat.getByText("Senior Structural Engineer, Engineering · Dietrich Voss's colony · Simulated person", { exact: true })).toBeVisible();
        await expect(logOf(page).getByText(QUESTION, { exact: true })).toBeVisible();
        await expect(logOf(page).getByText(/under Dietrich Voss: .* You asked: What happened at turn 2\?$/)).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });
}

test('Of someone else asks a second person of the colony, each answer under its name, 1440 px', async ({ browser }, info) => {
  const { context, page, chats } = await open(browser, info, 1440, 900, 'dark');
  try {
    const chat = chatOf(page);
    const log = logOf(page);
    await askErik(page);
    const list = chat.getByRole('listbox', { name: "People of Aria Chen's colony", exact: true });

    await test.step('the people column takes focus under the words, and Escape gives the choice up', async () => {
      await log.getByRole('button', { name: 'Ask the same…', exact: true }).click();
      await log.getByRole('menuitem', { name: 'Of someone else', exact: true }).click();
      await expect(chat.getByText('Choose who else to ask', { exact: true })).toBeVisible();
      await expect(list).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(chat.getByText('Choose who else to ask', { exact: true })).toHaveCount(0);
      await expect(log.getByRole('button', { name: 'Ask the same…', exact: true })).toBeFocused();
      expect(chats).toHaveLength(1);
    });

    await test.step("a press on a row asks that person, and her answer stands beside Erik's", async () => {
      await log.getByRole('button', { name: 'Ask the same…', exact: true }).click();
      await log.getByRole('menuitem', { name: 'Of someone else', exact: true }).click();
      await chat.getByRole('option', { name: /^Dr\. Yuki Tanaka,/ }).click();
      const first = half(page, 'Erik under Aria Chen');
      const second = half(page, 'Yuki under Aria Chen');
      await expect(second.getByText(/^Dr\. Yuki Tanaka, Senior Physician, Radiation Medicine, under Aria Chen: .* You asked: What happened at turn 2\?$/)).toBeVisible();
      // Each under its own name.
      await expect(first.getByText('Erik Lindqvist', { exact: true })).toBeVisible();
      await expect(second.getByText('Dr. Yuki Tanaka', { exact: true })).toBeVisible();
      const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()]);
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
      // The conversation is still Erik's: the head, the field and the chosen row are his.
      await expect(chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
      await expect(chat.getByRole('textbox', { name: 'Message to Erik', exact: true })).toBeVisible();
      await expect(chat.getByText('Choose who else to ask', { exact: true })).toHaveCount(0);
      expect(chats).toHaveLength(2);
      expect(chats[1].postDataJSON()).toMatchObject({ agentId: 'col-dr-yuki-tanaka', leader: 'Aria Chen', message: QUESTION });
      await page.screenshot({ path: `${PICTURES}/someone-else-1440-dark.png`, animations: 'disabled' });
      await first.getByRole('button', { name: 'Back to one answer', exact: true }).click();
      await expect(second).toHaveCount(0);
    });
  } finally {
    await context.close();
  }
});

for (const look of ['dark', 'light'] as const) {
  test(`on a phone the head carries the two leaders, and two answers show one at a time, 390 px, ${look}`, async ({ browser }, info) => {
    const { context, page } = await open(browser, info, 390, 844, look);
    try {
      const chat = chatOf(page);
      const log = logOf(page);
      await askErik(page);

      await test.step('"Lived under" and the two leaders in one row of the head', async () => {
        const lived = chat.getByRole('tablist', { name: 'Lived under', exact: true });
        const aria = lived.getByRole('tab', { name: 'Erik under Aria Chen', exact: true });
        const voss = lived.getByRole('tab', { name: 'Erik under Dietrich Voss', exact: true });
        await expect(aria).toHaveAttribute('aria-selected', 'true');
        await expect(voss).toHaveAttribute('aria-selected', 'false');
        const [words, a, v] = await Promise.all([chat.getByText('Lived under', { exact: true }).boundingBox(), aria.boundingBox(), voss.boundingBox()]);
        expect(Math.abs(a!.y - v!.y)).toBeLessThan(1);
        expect(Math.abs((words!.y + words!.height / 2) - (a!.y + a!.height / 2))).toBeLessThan(6);
        expect(a!.height).toBeGreaterThanOrEqual(44);
        await voss.click();
        await expect(chat.getByText("Senior Structural Engineer, Engineering · Dietrich Voss's colony · Simulated person", { exact: true })).toBeVisible();
        await expect(voss).toHaveAttribute('aria-selected', 'true');
        await aria.click();
        await expect(log.getByText(QUESTION, { exact: true })).toBeVisible();
      });

      await test.step('two answers show one at a time, each with the first line of the other under it', async () => {
        await log.getByRole('button', { name: 'Ask the same…', exact: true }).click();
        await log.getByRole('menuitem', { name: 'Under Dietrich Voss', exact: true }).click();
        const first = half(page, 'Erik under Aria Chen');
        const second = half(page, 'Erik under Dietrich Voss');
        await expect(second.getByText(/under Dietrich Voss: .* You asked: What happened at turn 2\?$/)).toBeVisible();
        await expect(first).toBeHidden();
        const switcher = log.getByRole('tablist', { name: 'Lived under', exact: true });
        await expect(switcher.getByRole('tab', { name: 'Erik under Dietrich Voss', exact: true })).toHaveAttribute('aria-selected', 'true');
        // Under the answer shown, the other's first line under its leader's name: a press shows that answer.
        const peek = second.getByRole('button', { name: /^Under Aria Chen: Erik Lindqvist, Senior Structural Engineer, under Aria Chen/ });
        await expect(peek).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `${PICTURES}/one-at-a-time-390-${look}.png`, animations: 'disabled' });
        await peek.click();
        await expect(first).toBeVisible();
        await expect(second).toBeHidden();
        await switcher.getByRole('tab', { name: 'Erik under Dietrich Voss', exact: true }).click();
        await expect(second).toBeVisible();
      });

      await test.step('Of someone else opens the people with the words over the list, and Back to Erik returns', async () => {
        await log.getByRole('tablist', { name: 'Lived under', exact: true }).getByRole('tab', { name: 'Erik under Aria Chen', exact: true }).click();
        await half(page, 'Erik under Aria Chen').getByRole('button', { name: 'Back to one answer', exact: true }).click();
        await log.getByRole('button', { name: 'Ask the same…', exact: true }).click();
        await log.getByRole('menuitem', { name: 'Of someone else', exact: true }).click();
        await expect(chat.getByText('Choose who else to ask', { exact: true })).toBeVisible();
        const back = chat.getByRole('button', { name: 'Back to Erik', exact: true });
        await expect(back).toBeVisible();
        await expect(chat.getByRole('textbox', { name: /^Message to/ })).toBeHidden();
        await back.click();
        await expect(chat.getByRole('textbox', { name: 'Message to Erik', exact: true })).toBeVisible();
        await expect(log.getByRole('button', { name: 'Ask the same…', exact: true })).toBeFocused();

        await log.getByRole('button', { name: 'Ask the same…', exact: true }).click();
        await log.getByRole('menuitem', { name: 'Of someone else', exact: true }).click();
        await chat.getByRole('option', { name: /^Dr\. Yuki Tanaka,/ }).click();
        // Back in the conversation, her answer shows under the question, with a switch of the two names.
        const names = log.getByRole('tablist', { name: 'Two answers', exact: true });
        await expect(names.getByRole('tab')).toHaveText(['Erik Lindqvist', 'Dr. Yuki Tanaka']);
        await expect(half(page, 'Yuki under Aria Chen').getByText(/^Dr\. Yuki Tanaka, .* You asked: What happened at turn 2\?$/)).toBeVisible();
        await expect(chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });
}

test('someone born in one colony alone has no switch, and is asked again of someone else alone', async ({ browser }, info) => {
  const { context, page } = await open(browser, info, 390, 844, 'dark');
  try {
    const chat = chatOf(page);
    // The Sol Tanaka of Science was born at turn 5 in Aria Chen's colony. Dietrich Voss's colony gave the same id
    // to a child of another name, who is another person.
    await chat.getByRole('listbox', { name: "People of Aria Chen's colony", exact: true }).locator('[data-person="col-born-2066-8807"]').click();
    await expect(chat.getByText(/^Born in Aria Chen's colony at turn 5\. Lived through /)).toBeVisible();
    await expect(chat.getByRole('tablist', { name: 'Lived under', exact: true })).toHaveCount(0);
    const field = chat.getByRole('textbox', { name: /^Message to / });
    await field.fill(QUESTION);
    await field.press('Enter');
    const log = logOf(page);
    await expect(log.getByText(/You asked: What happened at turn 2\?$/)).toBeVisible();
    await log.getByRole('button', { name: 'Ask the same…', exact: true }).click();
    await expect(log.getByRole('menu').getByRole('menuitem')).toHaveText(['Of someone else', 'Close']);
  } finally {
    await context.close();
  }
});

test('a second answer that fails says so in its own half, with Try again, and the first stands', async ({ browser }, info) => {
  const { context, page } = await open(browser, info, 1440, 900, 'light');
  try {
    const log = logOf(page);
    await askErik(page);
    // The other colony's answer fails; the first colony's is untouched.
    const failsUnderVoss = async (route: Route) => {
      const body = route.request().postDataJSON() as { leader?: string } | null;
      if (route.request().method() === 'POST' && body?.leader === 'Dietrich Voss') {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"upstream failed"}' });
      } else {
        await route.fallback();
      }
    };
    await page.route('**/chat', failsUnderVoss);
    await log.getByRole('button', { name: 'Ask the same…', exact: true }).click();
    await log.getByRole('menuitem', { name: 'Under Dietrich Voss', exact: true }).click();
    const first = half(page, 'Erik under Aria Chen');
    const second = half(page, 'Erik under Dietrich Voss');
    const failed = second.getByText('Erik could not answer under Dietrich Voss.', { exact: true });
    await expect(failed).toBeVisible();
    await expect(failed.locator('svg')).toHaveCount(1);
    await expect(first.getByText(/under Aria Chen: .* You asked: What happened at turn 2\?$/)).toBeVisible();
    await expect(log).not.toContainText('upstream failed');

    await page.unroute('**/chat', failsUnderVoss);
    await second.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(second.getByText(/under Dietrich Voss: .* You asked: What happened at turn 2\?$/)).toBeVisible();
    await expect(failed).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('from 5 free messages left the key says what asking again uses, and it waits once the hour is spent', async ({ browser }, info) => {
  const { context, page } = await open(browser, info, 1440, 900, 'dark');
  try {
    const log = logOf(page);
    await spend(context, 24);
    await askErik(page);
    await expect(log.getByText('Uses 1 of your 5 free messages left', { exact: true })).toBeVisible();
    await spend(context, 5);
    const field = chatOf(page).getByRole('textbox', { name: 'Message to Erik', exact: true });
    await field.fill('And at turn 3?');
    await field.press('Enter');
    // The hour is spent: the key waits, and its name says until when.
    const key = log.getByRole('button', { name: /^Ask the same…, off until \d{1,2}:\d{2}\s[AP]M\s\S+$/ });
    await expect(key).toHaveCount(1);
    await expect(key).toBeDisabled();
    await expect(log.getByText(/^Uses /)).toHaveCount(0);
  } finally {
    await context.close();
  }
});
