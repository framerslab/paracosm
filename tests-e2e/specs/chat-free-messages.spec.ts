/**
 * The hour's free messages and the visitor's own key in Chat (issue #449;
 * docs/design/chat-redesign-2026-12-06, feature 10).
 *
 * One quiet line under the field says the hour's free messages before
 * they matter and counts down from 5. At the limit Send is inactive and
 * one sentence says when sending opens again, in the visitor's own time,
 * that the limit is shared across their network, and that their own key in
 * Settings lifts it. The demo-wide limit, the limit on answers at once and
 * a host key that takes no chat each have their own sentence. Every figure
 * is the server's.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts):
 * 30 messages an hour an address, counted by the real limiter. Each test
 * sends an address of its own, and spends messages through the route
 * itself from that address.
 *
 * Pictures go to test-pictures/chat-free-messages/.
 */
import { test, expect, type Browser, type BrowserContext, type Page, type Request, type TestInfo } from '@playwright/test';
import { withoutBootAnswers } from '../support/boot-answers.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-free-messages';
const FREE_LINE = '30 free messages an hour. No key needed.';
/** A time in the visitor's zone with the zone's short name: "4:05 PM PST". */
const TIME = String.raw`\d{1,2}:\d{2}\s[AP]M\s\S+`;
const LIMIT = new RegExp(String.raw`^You have used this hour's 30 free messages, which everyone on your network shares\. You can send again at ${TIME}, or add your own key in Settings and go on now\.$`);
const SEND_OFF = new RegExp(`^Send, off until ${TIME}$`);
type Look = 'light' | 'dark';

let addresses = 0;
/** A browser context at one size and look with a client address of its own. */
async function newVisitor(browser: Browser, info: TestInfo, width: number, height: number, look: Look) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.105.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  return context;
}

async function openChat(context: BrowserContext) {
  const page = await context.newPage();
  const chats: Request[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/chat') chats.push(request);
  });
  await page.goto('/sim?tab=chat');
  return { page, chats };
}

/** Spends messages of the context's address through the route itself, and returns how many the server says are left. */
async function spend(context: BrowserContext, count: number): Promise<number> {
  let remaining = Number.NaN;
  for (let sent = 0; sent < count; sent++) {
    const response = await context.request.post('/chat', {
      data: { run: 'example', agentId: 'col-mei-okafor', leader: 'Aria Chen', message: `Spent ${sent + 1}.` },
    });
    expect(response.status(), await response.text()).toBe(200);
    remaining = (await response.json() as { remaining: number }).remaining;
  }
  return remaining;
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const fieldOf = (page: Page) => chatOf(page).getByRole('textbox', { name: 'Message to Erik', exact: true });
const chooseErik = (page: Page) => chatOf(page).getByRole('option', { name: /^Erik Lindqvist,/ }).click();
async function ask(page: Page, question: string) {
  await fieldOf(page).fill(question);
  await fieldOf(page).press('Enter');
  await expect(chatOf(page).getByRole('log').getByText(new RegExp(`You asked: ${question.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}$`))).toBeVisible();
}

for (const look of ['dark', 'light'] as const) {
  test(`the line counts down from 5, and at the limit one sentence says when sending opens again, 1440 px, ${look}`, async ({ browser }, info) => {
    const context = await newVisitor(browser, info, 1440, 900, look);
    try {
      const { page, chats } = await openChat(context);
      const chat = chatOf(page);

      await test.step("the hour's free messages are said before any question, on the first screen and under the field", async () => {
        await expect(chat.getByText(FREE_LINE, { exact: true })).toBeVisible();
        expect(chats).toHaveLength(0);
        await chooseErik(page);
        const line = chat.getByText(FREE_LINE, { exact: true });
        await expect(line).toBeVisible();
        const [text, field] = await Promise.all([line.boundingBox(), fieldOf(page).boundingBox()]);
        expect(text!.y).toBeGreaterThanOrEqual(field!.y + field!.height);
      });

      await test.step('from 5 left the line counts down', async () => {
        expect(await spend(context, 24)).toBe(6);
        await ask(page, 'What happened at turn 2?');
        await expect(chat.getByText('5 free messages left this hour.', { exact: true })).toBeVisible();
        await expect(chat.getByText(FREE_LINE, { exact: true })).toHaveCount(0);
        await ask(page, 'And at turn 3?');
        await expect(chat.getByText('4 free messages left this hour.', { exact: true })).toBeVisible();
      });

      await test.step('the last free message is answered, and then Send is inactive under the sentence that says when it opens again', async () => {
        expect(await spend(context, 3)).toBe(1);
        await ask(page, 'And at turn 4?');
        const sentence = chat.getByText(LIMIT);
        await expect(sentence).toBeVisible();
        await expect(chat.getByText(/free messages? left this hour/)).toHaveCount(0);
        const send = chat.getByRole('button', { name: SEND_OFF });
        await expect(send).toBeDisabled();
        // The sentence stands above the field's row, in the ink beside the warning glyph.
        const [said, field] = await Promise.all([sentence.boundingBox(), fieldOf(page).boundingBox()]);
        expect(said!.y + said!.height).toBeLessThanOrEqual(field!.y);
        await expect(sentence.locator('svg')).toHaveCount(1);
        expect(await sentence.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBe(18);
      });

      await test.step('the field keeps what is typed, nothing is sent, and the questions say why they wait', async () => {
        const before = chats.length;
        const questions = chat.getByRole('group', { name: "Questions from Erik's turns", exact: true }).getByRole('button');
        await expect(questions).toHaveCount(3);
        for (const key of await questions.all()) {
          await expect(key).toBeDisabled();
          await expect(key).toHaveAccessibleName(new RegExp(`Off until ${TIME}$`));
        }
        await fieldOf(page).fill('One more?');
        await fieldOf(page).press('Enter');
        await expect(fieldOf(page)).toHaveValue('One more?');
        await expect(chat.getByRole('button', { name: SEND_OFF })).toBeDisabled();
        expect(chats).toHaveLength(before);
        // The server's own sentences never stand on the screen.
        await expect(chat).not.toContainText('Chat rate limit exceeded');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: `${PICTURES}/limit-1440-${look}.png`, animations: 'disabled' });
      });

      await test.step("Add a key in Settings opens Settings on the key field, and on the visitor's own key the limit is gone", async () => {
        const link = chat.getByRole('link', { name: 'Add a key in Settings', exact: true });
        await expect(link).toHaveAttribute('href', /[?&]tab=settings(&|$)/);
        await link.click();
        await expect(page).toHaveURL(/[?&]tab=settings(&|$)/);
        await expect(page).toHaveURL(/[?&]focus=api-key(&|$)/);
        const key = page.locator('#key-openai');
        await expect(key).toBeVisible();
        await key.fill('fixture-openai');
        await key.press('Tab');
        await expect.poll(() => page.evaluate(() => Object.values({ ...window.sessionStorage }).join(' '))).toContain('fixture-openai');

        await page.goto('/sim?tab=chat');
        await expect(chat.getByText('On your own key. No hourly limit.', { exact: true })).toBeVisible();
        await expect(chat.getByText(LIMIT)).toHaveCount(0);
        await chooseErik(page);
        await expect(chat.getByText('On your own key. No hourly limit.', { exact: true })).toBeVisible();
        await fieldOf(page).fill('Still there?');
        await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
        await fieldOf(page).press('Enter');
        await expect(chat.getByRole('log').getByText(/You asked: Still there\?$/)).toBeVisible();
        expect(chats[chats.length - 1].postDataJSON()).toMatchObject({ apiKey: 'fixture-openai', message: 'Still there?' });
      });
    } finally {
      await context.close();
    }
  });
}

test("a message refused because the network's hour is spent stays in the field under the sentence, 390 px", async ({ browser }, info) => {
  const context = await newVisitor(browser, info, 390, 844, 'dark');
  try {
    const { page, chats } = await openChat(context);
    const chat = chatOf(page);
    await chooseErik(page);
    await expect(chat.getByText(FREE_LINE, { exact: true })).toBeVisible();
    // Someone else on the same network spends the hour while this page is open.
    expect(await spend(context, 30)).toBe(0);

    await fieldOf(page).fill('Are you there?');
    await fieldOf(page).press('Enter');
    const sentence = chat.getByText(LIMIT);
    await expect(sentence).toBeVisible();
    expect(chats).toHaveLength(1);
    await expect(fieldOf(page)).toHaveValue('Are you there?');
    await expect(chat.getByRole('button', { name: SEND_OFF })).toBeDisabled();
    // The question is not in the conversation, and the server's own sentence is nowhere.
    await expect(chat.getByRole('log').getByText('Are you there?', { exact: true })).toHaveCount(0);
    await expect(chat).not.toContainText('Chat rate limit exceeded');
    const [said, field, send] = await Promise.all([
      sentence.boundingBox(), fieldOf(page).boundingBox(), chat.getByRole('button', { name: SEND_OFF }).boundingBox(),
    ]);
    expect(said!.y + said!.height).toBeLessThanOrEqual(field!.y);
    // The field and Send still share one row.
    expect(Math.abs((field!.y + field!.height / 2) - (send!.y + send!.height / 2))).toBeLessThan(2);
    expect((await chat.getByRole('link', { name: 'Add a key in Settings', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.screenshot({ path: `${PICTURES}/limit-390-dark.png`, animations: 'disabled' });
  } finally {
    await context.close();
  }
});

for (const [width, height, look] of [[390, 844, 'light'], [1440, 900, 'dark']] as const) {
  test(`a first visit with the hour spent lists the people and says when the first question can be sent, ${width} px, ${look}`, async ({ browser }, info) => {
    const context = await newVisitor(browser, info, width, height, look);
    try {
      expect(await spend(context, 30)).toBe(0);
      const { page, chats } = await openChat(context);
      const chat = chatOf(page);
      await expect(chat.getByText(LIMIT)).toBeVisible();
      await expect(chat.getByText(FREE_LINE, { exact: true })).toHaveCount(0);
      const starters = chat.getByRole('button', { name: /^Ask / });
      await expect(starters).toHaveCount(3);
      for (const row of await starters.all()) {
        await expect(row).toBeDisabled();
        await expect(row).toHaveAccessibleName(new RegExp(`Off until ${TIME}$`));
      }
      await expect(chat.getByRole('listbox', { name: "People of Aria Chen's colony", exact: true }).getByRole('option')).toHaveCount(53);
      await expect(chat.getByRole('link', { name: 'Add a key in Settings', exact: true })).toBeVisible();
      expect(chats).toHaveLength(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.evaluate(() => {
        for (const element of document.querySelectorAll('*')) if (element.scrollTop > 0) element.scrollTop = 0;
      });
      await page.screenshot({ path: `${PICTURES}/first-visit-limit-${width}-${look}.png`, animations: 'disabled' });
    } finally {
      await context.close();
    }
  });
}

test('the demo-wide limit, the limit on answers at once and a closed host key each have their own sentence and way on', async ({ browser }, info) => {
  const refuse = async (page: Page, status: number, body: Record<string, unknown>) => {
    await page.route('**/chat', route => (route.request().method() === 'POST'
      ? route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      : route.fallback()));
  };

  await test.step('across the demo', async () => {
    const context = await newVisitor(browser, info, 1440, 900, 'dark');
    try {
      const { page } = await openChat(context);
      const chat = chatOf(page);
      await chooseErik(page);
      // The demo's hour ends where the server's every hour does, at the top of the next UTC hour: a
      // refusal for an hour that ends before the one held would be an earlier hour's, and is passed over.
      const hourEnds = new Date();
      hourEnds.setUTCMinutes(60, 0, 0);
      await refuse(page, 429, { error: 'Chat rate limit exceeded. Maximum 500 messages per hour. Try again later.', code: 'limit_demo', limit: 500, remaining: 0, resetAt: hourEnds.getTime() });
      await fieldOf(page).fill('What happened at turn 2?');
      await fieldOf(page).press('Enter');
      await expect(chat.getByText(new RegExp(String.raw`^Chat is busy across the demo this hour\. Try again at ${TIME}, or add your own key in Settings\.$`))).toBeVisible();
      await expect(chat.getByRole('link', { name: 'Add a key in Settings', exact: true })).toBeVisible();
      await expect(chat.getByRole('button', { name: SEND_OFF })).toBeDisabled();
      await expect(fieldOf(page)).toHaveValue('What happened at turn 2?');
      // No sentence counts the demo's messages as the visitor's own.
      await expect(chat).not.toContainText('500');
      await expect(chat).not.toContainText('Chat rate limit exceeded');
    } finally {
      await context.close();
    }
  });

  await test.step('answers at once', async () => {
    const context = await newVisitor(browser, info, 1440, 900, 'light');
    try {
      const { page } = await openChat(context);
      const chat = chatOf(page);
      await chooseErik(page);
      await refuse(page, 429, { error: 'Too many concurrent chat requests. Try again in a moment.', code: 'busy' });
      await fieldOf(page).fill('What happened at turn 2?');
      await fieldOf(page).press('Enter');
      await expect(chat.getByText('Chat is answering as many people as it can. Try again in a moment.', { exact: true })).toBeVisible();
      await expect(chat).not.toContainText('Too many concurrent chat requests');
      // The hour is not spent: Send stays active and Try again sends the kept question.
      await expect(chat.getByRole('button', { name: 'Send', exact: true })).toBeEnabled();
      await page.unroute('**/chat');
      await chat.getByRole('button', { name: 'Try again', exact: true }).click();
      await expect(chat.getByRole('log').getByText(/You asked: What happened at turn 2\?$/)).toBeVisible();
    } finally {
      await context.close();
    }
  });

  await test.step("the host's key closed", async () => {
    const context = await newVisitor(browser, info, 1440, 900, 'dark');
    try {
      const { page } = await openChat(context);
      const chat = chatOf(page);
      await chooseErik(page);
      await refuse(page, 503, { error: 'The hosted demo has no OpenAI key.', code: 'host_closed' });
      await fieldOf(page).fill('What happened at turn 2?');
      await fieldOf(page).press('Enter');
      await expect(chat.getByText("Chat on the host's key is closed right now. Add your own key in Settings to talk.", { exact: true })).toBeVisible();
      await expect(chat.getByRole('log').getByRole('link', { name: 'Add a key in Settings', exact: true })).toBeVisible();
      await expect(fieldOf(page)).toHaveValue('What happened at turn 2?');
      await expect(chat).not.toContainText('no OpenAI key');
    } finally {
      await context.close();
    }
  });
});

test("every figure is the server's: a server that allows 10 an hour says 10 in every sentence", async ({ browser }, info) => {
  const context = await newVisitor(browser, info, 1440, 900, 'dark');
  try {
    const page = await context.newPage();
    const resetAt = Date.now() + 40 * 60_000;
    await withoutBootAnswers(page);
    await page.route('**/rate-limit', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), chat: { limit: 10, remaining: 10, resetAt } } });
    });
    await page.goto('/sim?tab=chat');
    const chat = chatOf(page);
    await expect(chat.getByText('10 free messages an hour. No key needed.', { exact: true })).toBeVisible();
    await chooseErik(page);
    await page.route('**/chat', route => (route.request().method() === 'POST'
      ? route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Chat rate limit exceeded. Maximum 10 messages per hour. Try again later.', code: 'limit_visitor', limit: 10, remaining: 0, resetAt }),
      })
      : route.fallback()));
    await fieldOf(page).fill('What happened at turn 2?');
    await fieldOf(page).press('Enter');
    await expect(chat.getByText(/^You have used this hour's 10 free messages, which everyone on your network shares\./)).toBeVisible();
    await expect(chat).not.toContainText('30 free');
  } finally {
    await context.close();
  }
});
