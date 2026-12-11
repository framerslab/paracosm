/**
 * Keeping, clearing and taking away a conversation in Chat (issue #449;
 * docs/design/chat-redesign-2026-12-06, feature 9).
 *
 * Switching person keeps each conversation, and so does a reload, in this
 * browser. Clear empties one conversation after asking once, in place, and
 * gives it a new id so no later question reaches the cleared session. Copy
 * puts the conversation on the clipboard and Download saves it as a
 * Markdown file, each under a first line that says these are a simulated
 * person's answers. Where the conversation is under 560 px wide the three
 * keys are behind More. A conversation that holds as much as the route
 * takes says so and offers Clear.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts).
 *
 * Pictures go to test-pictures/chat-keep/.
 */
import { readFileSync } from 'node:fs';
import { test, expect, type Browser, type Page, type Request, type TestInfo } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-keep';
const FIRST_LINE = "A simulated person's answers, from Paracosm: Erik Lindqvist under Aria Chen, Mars Genesis.";
const NOTICE = "You are talking with simulated people. An AI model writes each answer from this person's record in the run.";
const ERIK_ADDRESS = '/sim?tab=chat&run=example&colony=1&agent=col-erik-lindqvist';
type Look = 'light' | 'dark';

let addresses = 0;
async function newVisitor(browser: Browser, info: TestInfo, width: number, height: number, look: Look) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
    extraHTTPHeaders: { 'x-real-ip': `198.51.107.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  return context;
}

/** Opens a page of the context on an address and records its requests to the chat routes. */
async function openPage(context: Awaited<ReturnType<typeof newVisitor>>, path = '/sim?tab=chat') {
  const page = await context.newPage();
  const chats: Request[] = [];
  const forgets: Request[] = [];
  page.on('request', request => {
    if (request.method() !== 'POST') return;
    const { pathname } = new URL(request.url());
    if (pathname === '/chat') chats.push(request);
    if (pathname === '/chat/forget') forgets.push(request);
  });
  await page.goto(path);
  return { page, chats, forgets };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const person = (page: Page, name: RegExp) => chatOf(page).getByRole('option', { name });
const fieldOf = (page: Page, firstName = 'Erik') => chatOf(page).getByRole('textbox', { name: `Message to ${firstName}`, exact: true });
const key = (page: Page, name: string | RegExp) => chatOf(page).getByRole('button', { name, exact: true });
async function ask(page: Page, question: string, firstName = 'Erik') {
  await fieldOf(page, firstName).fill(question);
  await fieldOf(page, firstName).press('Enter');
  await expect(chatOf(page).getByRole('log').getByText(new RegExp(`You asked: ${question.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}$`))).toBeVisible();
}

for (const look of ['dark', 'light'] as const) {
  test(`a conversation is kept through a change of person and a reload, copied, downloaded and cleared, 1440 px, ${look}`, async ({ browser }, info) => {
    const context = await newVisitor(browser, info, 1440, 900, look);
    try {
      const { page, chats, forgets } = await openPage(context);
      const chat = chatOf(page);
      const log = chat.getByRole('log');
      await person(page, /^Erik Lindqvist,/).click();

      await test.step('with nothing asked the three keys are inactive, and each name says why', async () => {
        for (const [word, why] of [['Copy', 'Nothing to copy'], ['Download', 'Nothing to download'], ['Clear', 'Nothing to clear']] as const) {
          await expect(key(page, `${word}. ${why}`)).toBeDisabled();
        }
        // The three stand in the head's first row, at the right of the name.
        const [name, copy, clear] = await Promise.all([
          chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true }).boundingBox(),
          key(page, 'Copy. Nothing to copy').boundingBox(),
          key(page, 'Clear. Nothing to clear').boundingBox(),
        ]);
        expect(Math.abs((name!.y + name!.height / 2) - (copy!.y + copy!.height / 2))).toBeLessThan(8);
        expect(copy!.x).toBeGreaterThan(name!.x);
        expect(Math.abs(copy!.y - clear!.y)).toBeLessThan(1);
        await expect(key(page, 'More')).toHaveCount(0);
      });

      await test.step("switching person keeps the conversation, and the row says how many messages it holds", async () => {
        await ask(page, 'What happened at turn 2?');
        await ask(page, 'And at turn 5?');
        await person(page, /^Amara Osei,/).click();
        await expect(chat.getByRole('heading', { name: 'Amara Osei', exact: true })).toBeVisible();
        await expect(person(page, /^Erik Lindqvist,/)).toContainText('4 messages');
        await person(page, /^Erik Lindqvist,/).click();
        await expect(log.getByText('What happened at turn 2?', { exact: true })).toBeVisible();
        await expect(log.getByText(/You asked: And at turn 5\?$/)).toBeVisible();
      });

      await test.step('a reload shows the same person and the same conversation, with each answer and its events', async () => {
        await page.reload();
        await expect(chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
        await expect(log.getByText('What happened at turn 2?', { exact: true })).toBeVisible();
        await expect(log.getByText(/You asked: What happened at turn 2\?$/)).toBeVisible();
        await expect(log.getByText(/You asked: And at turn 5\?$/)).toBeVisible();
        await expect(log.getByRole('button', { name: /^Drew on \d+ events?$/ })).toHaveCount(2);
        await expect(log.locator('[data-ai-model="stub-chat-model"]')).toHaveCount(2);
        await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(1);
        // Nothing was asked again to draw it.
        expect(chats).toHaveLength(2);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: `${PICTURES}/kept-1440-${look}.png`, animations: 'disabled' });
      });

      await test.step('the next question goes on in the same conversation', async () => {
        await ask(page, 'And at turn 6?');
        const [first, , third] = chats.map(request => request.postDataJSON() as { conversation: string; history: Array<{ role: string }> });
        expect(third.conversation).toBe(first.conversation);
        expect(third.history.map(entry => entry.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
      });

      await test.step('Copy puts the conversation on the clipboard under the line that says what it is', async () => {
        await key(page, 'Copy').click();
        await expect(key(page, 'Copied')).toBeVisible();
        await expect(chat.getByRole('status').filter({ hasText: /^Copied$/ })).toHaveCount(1);
        const copied = (await page.evaluate(() => navigator.clipboard.readText())).split('\n');
        expect(copied[0]).toBe(FIRST_LINE);
        expect(copied).toContain('Mars Genesis, the example run. 6 turns, 2035 to 2075.');
        expect(copied).toContain("Erik Lindqvist: Senior Structural Engineer, Engineering · Aria Chen's colony · Simulated person");
        expect(copied).toContain(NOTICE);
        expect(copied).toContain('You: What happened at turn 2?');
        expect(copied.some(line => /^Erik Lindqvist: Erik Lindqvist, Senior Structural Engineer, under Aria Chen: .* You asked: What happened at turn 2\?$/.test(line))).toBe(true);
        expect(copied.some(line => /^Drew on \d+ events?:$/.test(line))).toBe(true);
        expect(copied.some(line => /^- Turn 2, 2043: Perchlorate in the Water Loop/.test(line))).toBe(true);
        // The key reads Copy again after two seconds.
        await expect(key(page, 'Copy')).toBeVisible({ timeout: 4_000 });
      });

      await test.step('Download saves a Markdown file named for the person and the run, holding the same', async () => {
        const [download] = await Promise.all([page.waitForEvent('download'), key(page, 'Download').click()]);
        expect(download.suggestedFilename()).toBe('erik-lindqvist-mars-genesis.md');
        const file = readFileSync(await download.path(), 'utf-8');
        expect(file.split('\n')[0]).toBe(FIRST_LINE);
        expect(file).toContain('\n# Erik Lindqvist\n');
        expect(file).toContain(`\n> ${NOTICE}\n`);
        expect(file).toContain('\n**You:** What happened at turn 2?\n');
        expect(file).toMatch(/\n\*\*Erik Lindqvist:\*\* Erik Lindqvist, Senior Structural Engineer, under Aria Chen: /);
        expect(file).toMatch(/\nDrew on \d+ events?:\n- Turn 2, 2043: /);
      });

      await test.step('Clear asks once, in place: Escape and Keep it put the three keys back', async () => {
        await key(page, 'Clear').click();
        const question = chat.getByRole('group', { name: 'Clear this conversation with Erik?', exact: true });
        await expect(question).toBeVisible();
        await expect(question.getByRole('button', { name: 'Keep it', exact: true })).toBeFocused();
        await expect(key(page, 'Copy')).toHaveCount(0);
        await page.screenshot({ path: `${PICTURES}/clear-asked-1440-${look}.png`, animations: 'disabled' });
        await page.keyboard.press('Escape');
        await expect(question).toHaveCount(0);
        await expect(key(page, 'Clear')).toBeFocused();
        await key(page, 'Clear').click();
        await question.getByRole('button', { name: 'Keep it', exact: true }).click();
        await expect(key(page, 'Clear')).toBeFocused();
        await expect(log.getByText('What happened at turn 2?', { exact: true })).toBeVisible();
      });

      await test.step('Clear it empties the conversation, says so, and asks the server to let the session go', async () => {
        const before = (chats[0].postDataJSON() as { conversation: string }).conversation;
        await key(page, 'Clear').click();
        await chat.getByRole('group', { name: 'Clear this conversation with Erik?', exact: true }).getByRole('button', { name: 'Clear it', exact: true }).click();
        await expect(log.getByText('What happened at turn 2?', { exact: true })).toHaveCount(0);
        await expect(log.locator('[data-ai-generated]')).toHaveCount(0);
        await expect(chat.getByRole('status').filter({ hasText: /^Cleared\.$/ })).toHaveCount(1);
        await expect(fieldOf(page)).toBeFocused();
        // The conversation starts over: its notice, the three questions, the three keys inactive.
        await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(1);
        await expect(chat.getByRole('group', { name: "Questions from Erik's turns", exact: true }).getByRole('button')).toHaveCount(3);
        await expect(key(page, 'Clear. Nothing to clear')).toBeDisabled();
        await expect(person(page, /^Erik Lindqvist,/)).not.toContainText('messages');
        await expect.poll(() => forgets.length).toBe(1);
        expect(forgets[0].postDataJSON()).toEqual({ conversation: before });

        // The next question carries a new id and nothing of what was cleared.
        await ask(page, 'A fresh start.');
        const next = chats[chats.length - 1].postDataJSON() as { conversation: string; history: Array<{ content: string }> };
        expect(next.conversation).not.toBe(before);
        expect(next.history).toEqual([{ role: 'user', content: 'A fresh start.' }]);

        // And a reload shows the new conversation alone.
        await page.reload();
        await expect(log.getByText('A fresh start.', { exact: true })).toBeVisible();
        await expect(log.getByText('What happened at turn 2?', { exact: true })).toHaveCount(0);
      });
    } finally {
      await context.close();
    }
  });

  test(`under 560 px of conversation the three keys are behind More, 390 px, ${look}`, async ({ browser }, info) => {
    const context = await newVisitor(browser, info, 390, 844, look);
    try {
      const { page } = await openPage(context);
      const chat = chatOf(page);
      await person(page, /^Erik Lindqvist,/).click();
      await ask(page, 'What happened at turn 2?');
      const more = key(page, 'More');
      const sheet = chat.getByRole('dialog', { name: 'The conversation with Erik Lindqvist', exact: true });

      await test.step('the head is one row: People, the name and More', async () => {
        await expect(key(page, 'Copy')).toHaveCount(0);
        const [people, name, moreBox] = await Promise.all([
          key(page, 'People').boundingBox(),
          chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true }).boundingBox(),
          more.boundingBox(),
        ]);
        const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
        expect(Math.abs(middle(people!) - middle(name!))).toBeLessThan(8);
        expect(Math.abs(middle(people!) - middle(moreBox!))).toBeLessThan(8);
        expect(moreBox!.height).toBeGreaterThanOrEqual(44);
        await expect(more).toHaveAttribute('aria-expanded', 'false');
      });

      await test.step('More opens a sheet that fills the width, and it closes by Escape, a press outside and Close', async () => {
        await more.click();
        await expect(sheet).toBeVisible();
        await expect(more).toHaveAttribute('aria-expanded', 'true');
        for (const word of ['Copy', 'Download', 'Clear', 'Close']) {
          const row = sheet.getByRole('button', { name: word, exact: true });
          await expect(row).toBeVisible();
          expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(48);
        }
        await expect(sheet.getByRole('button', { name: 'Copy', exact: true })).toBeFocused();
        const box = (await sheet.boundingBox())!;
        expect(box.x).toBe(0);
        expect(box.width).toBe(390);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `${PICTURES}/more-390-${look}.png`, animations: 'disabled' });

        await page.keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
        await expect(more).toBeFocused();

        // A press outside the sheet, on the conversation's head, closes it too.
        await more.click();
        const open = (await sheet.boundingBox())!;
        await page.mouse.click(195, Math.min(200, open.y - 20));
        await expect(sheet).toHaveCount(0);

        await more.click();
        await sheet.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(sheet).toHaveCount(0);
        await expect(more).toBeFocused();
      });

      await test.step("Clear's question takes a row of its own under the name, and Keep it returns to More", async () => {
        await more.click();
        await sheet.getByRole('button', { name: 'Clear', exact: true }).click();
        await expect(sheet).toHaveCount(0);
        const question = chat.getByRole('group', { name: 'Clear this conversation with Erik?', exact: true });
        const keep = question.getByRole('button', { name: 'Keep it', exact: true });
        await expect(keep).toBeFocused();
        const [name, asked, clearIt, keepIt] = await Promise.all([
          chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true }).boundingBox(),
          question.boundingBox(),
          question.getByRole('button', { name: 'Clear it', exact: true }).boundingBox(),
          keep.boundingBox(),
        ]);
        expect(asked!.y).toBeGreaterThanOrEqual(name!.y + name!.height - 1);
        // The two keys share a row, each 44 px high.
        expect(Math.abs(clearIt!.y - keepIt!.y)).toBeLessThan(1);
        expect(clearIt!.height).toBeGreaterThanOrEqual(44);
        await keep.click();
        await expect(more).toBeFocused();
        await expect(chat.getByRole('log').getByText('What happened at turn 2?', { exact: true })).toBeVisible();
      });
    } finally {
      await context.close();
    }
  });
}

test('a refused clipboard and a storage that keeps nothing each say so, and the conversation works', async ({ browser }, info) => {
  const context = await newVisitor(browser, info, 1440, 900, 'dark');
  try {
    await context.addInitScript(() => {
      Clipboard.prototype.writeText = () => Promise.reject(new DOMException('refused', 'NotAllowedError'));
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function refuseChat(name: string, value: string) {
        if (String(name).startsWith('paracosm:chat:')) throw new DOMException('full', 'QuotaExceededError');
        setItem.call(this, name, value);
      };
    });
    const { page } = await openPage(context);
    const chat = chatOf(page);
    await person(page, /^Erik Lindqvist,/).click();
    const kept = chat.getByText('This browser is not keeping conversations, so a reload starts them empty. Download one to keep it.', { exact: true });
    await expect(kept).toHaveCount(0);
    await ask(page, 'What happened at turn 2?');
    await expect(kept).toHaveCount(1);
    await expect(kept.locator('svg')).toHaveCount(1);
    await ask(page, 'And at turn 5?');
    await expect(kept).toHaveCount(1);

    await key(page, 'Copy').click();
    const refused = chat.getByText('Could not copy. Select the text, or download it.', { exact: true });
    await expect(refused).toBeVisible();
    await expect(refused.locator('svg')).toHaveCount(1);
    await expect(key(page, 'Copied')).toHaveCount(0);
    // Download still takes the conversation away.
    const [download] = await Promise.all([page.waitForEvent('download'), key(page, 'Download').click()]);
    expect(readFileSync(await download.path(), 'utf-8').split('\n')[0]).toBe(FIRST_LINE);
  } finally {
    await context.close();
  }
});

test('offline, Copy, Download and Clear work, and a conversation cleared offline starts over on the server too', async ({ browser }, info) => {
  const context = await newVisitor(browser, info, 390, 844, 'dark');
  try {
    const { page, chats, forgets } = await openPage(context);
    const chat = chatOf(page);
    await person(page, /^Erik Lindqvist,/).click();
    await ask(page, 'Remember the word harbour.');
    const before = (chats[0].postDataJSON() as { conversation: string }).conversation;
    const sheet = chat.getByRole('dialog', { name: 'The conversation with Erik Lindqvist', exact: true });

    await context.setOffline(true);
    await key(page, 'More').click();
    await sheet.getByRole('button', { name: 'Copy', exact: true }).click();
    expect((await page.evaluate(() => navigator.clipboard.readText())).split('\n')[0]).toBe(FIRST_LINE);
    await key(page, 'More').click();
    const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'Download', exact: true }).click()]);
    expect(download.suggestedFilename()).toBe('erik-lindqvist-mars-genesis.md');
    await key(page, 'More').click();
    await sheet.getByRole('button', { name: 'Clear', exact: true }).click();
    await chat.getByRole('button', { name: 'Clear it', exact: true }).click();
    await expect(chat.getByRole('log').getByText('Remember the word harbour.', { exact: true })).toHaveCount(0);
    // Nothing was sent to the server while offline.
    expect(forgets).toHaveLength(0);

    await context.setOffline(false);
    await ask(page, 'What word did I give you?');
    const next = chats[chats.length - 1].postDataJSON() as { conversation: string; history: Array<{ content: string }> };
    expect(next.conversation).not.toBe(before);
    expect(next.history).toEqual([{ role: 'user', content: 'What word did I give you?' }]);
    await expect(chat.getByRole('log')).not.toContainText('harbour');
  } finally {
    await context.close();
  }
});

test('a conversation that holds as much as the route takes says it is full and offers Clear', async ({ browser }, info) => {
  const kept = (messages: Array<{ role: string; text: string }>) => JSON.stringify([{
    key: ['example', 'Aria Chen', 'col-erik-lindqvist'].join('\u0000'), at: Date.now(), conversation: 'kept-conversation-1', messages,
  }]);
  const FULL = 'This conversation is full. Clear it to go on with Erik.';

  await test.step('at 32 messages', async () => {
    const context = await newVisitor(browser, info, 1440, 900, 'dark');
    try {
      const thirtyTwo = Array.from({ length: 32 }, (_, index) => (index % 2 === 0
        ? { role: 'user', text: `Question ${index / 2 + 1}?` }
        : { role: 'person', text: `Answer ${(index + 1) / 2}.` }));
      await context.addInitScript(value => {
        if (!window.sessionStorage.getItem('paracosm:chat:v1:example')) window.sessionStorage.setItem('paracosm:chat:v1:example', value);
      }, kept(thirtyTwo));
      const { page, chats } = await openPage(context, ERIK_ADDRESS);
      const chat = chatOf(page);
      // The kept conversation is drawn at once, from this browser.
      await expect(chat.getByRole('log').getByText('Question 16?', { exact: true })).toBeVisible();
      const sentence = chat.getByText(FULL, { exact: true });
      await expect(sentence).toBeVisible();
      await expect(sentence.locator('svg')).toHaveCount(1);
      await expect(chat.getByRole('group', { name: "Questions from Erik's turns", exact: true })).toHaveCount(0);
      await fieldOf(page).fill('One more?');
      await expect(key(page, 'Send, this conversation is full')).toBeDisabled();
      await fieldOf(page).press('Enter');
      expect(chats).toHaveLength(0);
      await page.screenshot({ path: `${PICTURES}/full-1440-dark.png`, animations: 'disabled' });

      // Clear, from the sentence's own key, makes room.
      await chat.getByRole('status').filter({ hasText: FULL }).getByRole('button', { name: 'Clear', exact: true }).click();
      await chat.getByRole('button', { name: 'Clear it', exact: true }).click();
      await expect(sentence).toHaveCount(0);
      await expect(fieldOf(page)).toHaveValue('One more?');
      await fieldOf(page).press('Enter');
      await expect(chat.getByRole('log').getByText(/You asked: One more\?$/)).toBeVisible();
      expect((chats[0].postDataJSON() as { conversation: string }).conversation).not.toBe('kept-conversation-1');
    } finally {
      await context.close();
    }
  });

  await test.step('at 32,768 bytes', async () => {
    const context = await newVisitor(browser, info, 1440, 900, 'light');
    try {
      // Eight questions of 4,096 bytes, each with a short answer: the ninth would pass 32,768.
      const heavy = Array.from({ length: 16 }, (_, index) => (index % 2 === 0
        ? { role: 'user', text: 'q'.repeat(4_096) }
        : { role: 'person', text: 'Yes.' }));
      await context.addInitScript(value => {
        if (!window.sessionStorage.getItem('paracosm:chat:v1:example')) window.sessionStorage.setItem('paracosm:chat:v1:example', value);
      }, kept(heavy));
      const { page, chats } = await openPage(context, ERIK_ADDRESS);
      const chat = chatOf(page);
      await expect(chat.getByText(FULL, { exact: true })).toBeVisible();
      await fieldOf(page).fill('One more?');
      await expect(key(page, 'Send, this conversation is full')).toBeDisabled();
      expect(chats).toHaveLength(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    } finally {
      await context.close();
    }
  });
});
