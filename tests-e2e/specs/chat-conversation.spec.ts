/**
 * The conversation in Chat (issue #449;
 * docs/design/chat-redesign-2026-12-06, features 3 and 5).
 *
 * An answer is written to the screen as it arrives and can be stopped;
 * under reduced motion it appears whole. The field counts the bytes a
 * message has left and takes no more than the route does. With no
 * connection a question is kept in its field and sent when the connection
 * is back. A conversation open past three hours shows the notice once
 * more. A failed answer says so in the screen's words and keeps the
 * question.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts).
 * Its agent calls no model and writes its reply a word at a time, as a
 * model does; a question that holds "slowly" is answered with a pause
 * before each word.
 *
 * Pictures go to test-pictures/chat-conversation/.
 */
import { test, expect, type Browser, type Page, type Request, type TestInfo } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-conversation';
const NOTICE = "You are talking with simulated people. An AI model writes each answer from this person's record in the run.";
type Look = 'light' | 'dark';

let addresses = 0;
async function openChat(browser: Browser, info: TestInfo, width: number, height: number, look: Look, motion: 'reduce' | 'no-preference' = 'reduce') {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: motion,
    extraHTTPHeaders: { 'x-real-ip': `198.51.103.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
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
const fieldOf = (page: Page) => chatOf(page).getByRole('textbox', { name: 'Message to Erik', exact: true });
const chooseErik = (page: Page) => chatOf(page).getByRole('option', { name: /^Erik Lindqvist,/ }).click();

for (const look of ['dark', 'light'] as const) {
  test(`an answer is written as it arrives, and Stop keeps the part that arrived, 1440 px, ${look}`, async ({ browser }, info) => {
    const { context, page, chats } = await openChat(browser, info, 1440, 900, look, 'no-preference');
    try {
      const chat = chatOf(page);
      const log = chat.getByRole('log');
      await chooseErik(page);
      const field = fieldOf(page);
      await expect(field).toBeFocused();

      await test.step('Send is inactive while nothing is typed, and says why', async () => {
        const send = chat.getByRole('button', { name: 'Send, nothing typed yet', exact: true });
        await expect(send).toBeDisabled();
        await field.fill('Tell me slowly what happened at turn 2.');
        await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
      });

      await test.step('the words arrive under the name, Send is Stop meanwhile, and no row of keys stands under an answer in flight', async () => {
        await field.press('Enter');
        const writing = log.locator('[data-answer-writing]');
        await expect(writing).toContainText('Erik Lindqvist, Senior Structural');
        await expect(chat.getByRole('button', { name: 'Stop', exact: true })).toBeEnabled();
        await expect(chat.getByRole('button', { name: /^Send/ })).toHaveCount(0);
        await expect(log).toHaveAttribute('aria-busy', 'true');
        await expect(field).toHaveAttribute('readonly', '');
        await expect(log.getByRole('button', { name: /^Drew on/ })).toHaveCount(0);
        await expect(log.getByRole('button', { name: 'Copy answer', exact: true })).toHaveCount(0);
        // The request asked for the answer as it is written.
        expect(chats[0].postDataJSON()).toMatchObject({ stream: true, message: 'Tell me slowly what happened at turn 2.' });
        await page.screenshot({ path: `${PICTURES}/writing-1440-${look}.png`, animations: 'disabled' });
      });

      await test.step('the finished answer stands whole with its row of keys, and Stop is Send again', async () => {
        await expect(log.getByText(/You asked: Tell me slowly what happened at turn 2\.$/)).toBeVisible({ timeout: 20_000 });
        await expect(log.locator('[data-answer-writing]')).toHaveCount(0);
        await expect(log).toHaveAttribute('aria-busy', 'false');
        // The line that names the records is the server's to read: it never reached the screen.
        await expect(log).not.toContainText('Drew on:');
        await expect(log.getByRole('button', { name: /^Drew on \d+ events?$/ })).toHaveCount(1);
        await expect(chat.getByRole('button', { name: 'Send, nothing typed yet', exact: true })).toBeDisabled();
        await expect(field).not.toHaveAttribute('readonly', '');
      });

      await test.step('Stop ends an answer where it is and keeps the part that arrived', async () => {
        await field.fill('Now tell me slowly about turn 5.');
        await field.press('Enter');
        const writing = log.locator('[data-answer-writing]');
        await expect(writing).toContainText('Erik Lindqvist, Senior');
        const stop = chat.getByRole('button', { name: 'Stop', exact: true });
        await stop.click();
        await expect(log.getByText('Stopped. The part that arrived is kept.', { exact: true })).toBeVisible();
        await expect(writing).toHaveCount(0);
        // The question stands in the conversation, the part of the answer under it, and the rest never comes.
        await expect(log.getByText('Now tell me slowly about turn 5.', { exact: true })).toBeVisible();
        await page.waitForTimeout(1_000);
        await expect(log).not.toContainText('You asked: Now tell me slowly about turn 5.');
        // A stopped answer names no records: the one row of keys is the finished answer's.
        await expect(log.getByRole('button', { name: /^Drew on/ })).toHaveCount(1);
        // The key is Send again, and the field takes words again.
        await expect(chat.getByRole('button', { name: 'Send, nothing typed yet', exact: true })).toBeDisabled();
        await expect(field).not.toHaveAttribute('readonly', '');
        await page.screenshot({ path: `${PICTURES}/stopped-1440-${look}.png`, animations: 'disabled' });
      });

      await test.step('the conversation goes on after a stopped answer', async () => {
        await field.fill('And turn 6?');
        await field.press('Enter');
        await expect(log.getByText(/You asked: And turn 6\?$/)).toBeVisible();
        expect(chats).toHaveLength(3);
      });
    } finally {
      await context.close();
    }
  });
}

test('under reduced motion the answer appears whole, behind the line that says it is coming, 390 px', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, 390, 844, 'dark', 'reduce');
  try {
    const chat = chatOf(page);
    const log = chat.getByRole('log');
    await chooseErik(page);
    await fieldOf(page).fill('Tell me slowly what happened at turn 2.');
    await fieldOf(page).press('Enter');
    const writing = log.locator('[data-answer-writing]');
    await expect(writing.getByText('Erik is answering…', { exact: true })).toBeVisible();
    // Words have left the server by now; none is drawn until the answer is whole.
    await page.waitForTimeout(1_200);
    await expect(writing.getByText('Erik is answering…', { exact: true })).toBeVisible();
    await expect(writing).not.toContainText('Senior Structural');
    await expect(chat.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await expect(log.getByText(/You asked: Tell me slowly what happened at turn 2\.$/)).toBeVisible({ timeout: 20_000 });
    await expect(writing).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('the field counts the bytes a message has left, and takes no more than 4,096', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, 390, 844, 'light');
  try {
    const chat = chatOf(page);
    await chooseErik(page);
    const field = fieldOf(page);
    await field.fill('a'.repeat(3_700));
    await expect(chat.getByText(/bytes left$/)).toHaveCount(0);
    await field.fill('a'.repeat(3_900));
    await expect(chat.getByText('196 bytes left', { exact: true })).toBeVisible();
    // A character of four bytes takes four.
    await field.press('End');
    await page.keyboard.insertText('𝄞');
    await expect(chat.getByText('192 bytes left', { exact: true })).toBeVisible();
    await field.fill('a'.repeat(4_096));
    await expect(chat.getByText('This message is at its longest. Send it, or cut it.', { exact: true })).toBeVisible();
    await field.press('End');
    await page.keyboard.insertText('bcd');
    expect((await field.inputValue()).length).toBe(4_096);
    // A paste that would pass the limit is cut at a whole character, never through one.
    await field.fill(`${'a'.repeat(4_094)}𝄞`);
    expect(await field.inputValue()).toBe('a'.repeat(4_094));
    await expect(chat.getByText('2 bytes left', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${PICTURES}/bytes-left-390-light.png`, animations: 'disabled' });
  } finally {
    await context.close();
  }
});

test('with no connection a question is kept and sends when the connection is back, 390 px', async ({ browser }, info) => {
  const { context, page, chats } = await openChat(browser, info, 390, 844, 'dark');
  try {
    const chat = chatOf(page);
    await expect(chat.getByRole('button', { name: /^Ask / })).toHaveCount(3);

    await test.step('the people stay listed and the three people to start with wait', async () => {
      await context.setOffline(true);
      await expect(chat.getByText('You are offline.', { exact: true })).toBeVisible();
      await expect(chat.getByText('You are offline. The list shows what has arrived.', { exact: true })).toBeVisible();
      for (const row of await chat.getByRole('button', { name: /^Ask / }).all()) await expect(row).toBeDisabled();
      await expect(chat.getByRole('option')).toHaveCount(53);
      await page.screenshot({ path: `${PICTURES}/offline-first-390-dark.png`, animations: 'disabled' });
    });

    await test.step('a question sent offline stays in the field under the sentence that says so', async () => {
      await chooseErik(page);
      const field = fieldOf(page);
      await field.fill('Are you there?');
      await field.press('Enter');
      await expect(chat.getByText('You are offline. Your question is kept and sends when you are back.', { exact: true })).toBeVisible();
      await expect(field).toHaveValue('Are you there?');
      expect(chats).toHaveLength(0);
      // The notice and the line on the free messages stand as they were.
      await expect(chat.getByText(NOTICE, { exact: true })).toBeVisible();
      await expect(chat.getByText('30 free messages an hour. No key needed.', { exact: true })).toBeVisible();
      await page.screenshot({ path: `${PICTURES}/offline-kept-390-dark.png`, animations: 'disabled' });
    });

    await test.step('a waiting question wiped from the field waits no more, and its sentence goes; typed again it waits again', async () => {
      const field = fieldOf(page);
      const kept = chat.getByText('You are offline. Your question is kept and sends when you are back.', { exact: true });
      await field.fill('');
      await expect(kept).toHaveCount(0);
      await field.fill('Are you there?');
      await field.press('Enter');
      await expect(kept).toBeVisible();
      await expect(field).toHaveValue('Are you there?');
      expect(chats).toHaveLength(0);
    });

    await test.step('back online the question sends itself', async () => {
      await context.setOffline(false);
      const log = chat.getByRole('log');
      await expect(log.getByText(/You asked: Are you there\?$/)).toBeVisible();
      await expect(fieldOf(page)).toHaveValue('');
      await expect(chat.getByText('You are offline. Your question is kept and sends when you are back.', { exact: true })).toHaveCount(0);
      expect(chats).toHaveLength(1);
    });
  } finally {
    await context.close();
  }
});

test('a conversation open past three hours shows the notice once more, above the next question, and not again', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, 1440, 900, 'dark');
  try {
    const chat = chatOf(page);
    const log = chat.getByRole('log');
    await chooseErik(page);
    const ask = async (question: string) => {
      await fieldOf(page).fill(question);
      await fieldOf(page).press('Enter');
      await expect(log.getByText(new RegExp(`You asked: ${question.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}$`))).toBeVisible();
    };
    await ask('What happened at turn 2?');
    await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(1);
    await ask('And at turn 3?');
    await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(1);

    // Three hours and a minute on.
    await page.clock.setFixedTime(new Date(Date.now() + 3 * 60 * 60 * 1000 + 60_000));
    await ask('And at turn 4?');
    await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(2);
    // The second stands inside the conversation, above the question asked after the three hours.
    const again = log.getByText(NOTICE, { exact: true });
    await expect(again).toHaveCount(1);
    const [notice, question] = await Promise.all([again.boundingBox(), log.getByText('And at turn 4?', { exact: true }).boundingBox()]);
    expect(notice!.y + notice!.height).toBeLessThanOrEqual(question!.y);

    await page.clock.setFixedTime(new Date(Date.now() + 7 * 60 * 60 * 1000));
    await ask('And at turn 5?');
    await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(2);
  } finally {
    await context.close();
  }
});

test('a failed answer says so in the screen\'s words, keeps the question, and Try again sends it', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, 1440, 900, 'light');
  try {
    const chat = chatOf(page);
    const log = chat.getByRole('log');
    await chooseErik(page);
    await page.route('**/chat', route => (route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Error: upstream failed' }) })
      : route.fallback()));
    const field = fieldOf(page);
    await field.fill('What happened at turn 2?');
    await field.press('Enter');
    await expect(log.getByText('Erik could not answer. Your question is kept.', { exact: true })).toBeVisible();
    await expect(field).toHaveValue('What happened at turn 2?');
    // The server's own words never stand in the conversation.
    await expect(chat).not.toContainText('upstream failed');
    await expect(log.getByText('What happened at turn 2?', { exact: true })).toHaveCount(0);

    await page.unroute('**/chat');
    await log.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(log.getByText(/You asked: What happened at turn 2\?$/)).toBeVisible();
    await expect(log.getByText('Erik could not answer. Your question is kept.', { exact: true })).toHaveCount(0);
    await expect(field).toHaveValue('');
  } finally {
    await context.close();
  }
});
