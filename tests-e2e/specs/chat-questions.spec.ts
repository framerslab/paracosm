/**
 * Questions from the chosen person's own turns (issue #449;
 * docs/design/chat-redesign-2026-12-06, feature 6).
 *
 * A conversation offers three questions built by rule from the person's
 * turns: the turn of their colony that went worst while they lived, the
 * leader's decision at that turn, and the run's last year. Each is a key
 * with the event it is about under it. A press sends it with the event
 * named; a question that was asked leaves the three, and the rest stand
 * again whenever the field is empty and no answer is being written.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts).
 *
 * Pictures go to test-pictures/chat-questions/.
 */
import { test, expect, type Browser, type Locator, type Page, type Request, type TestInfo } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-questions';
type Look = 'light' | 'dark';

let addresses = 0;
/**
 * The focused element's focus ring against the boxes that clip it: how far
 * the ring stands inside them at its left and at its right, negative where
 * a box cuts it off, and the ring's line style.
 */
async function ringRoom(target: Locator): Promise<{ ring: string; left: number; right: number }> {
  return target.evaluate((el) => {
    const style = getComputedStyle(el);
    const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
    const box = el.getBoundingClientRect();
    let left = -Infinity;
    let right = Infinity;
    for (let around = el.parentElement; around; around = around.parentElement) {
      const clips = getComputedStyle(around);
      if (clips.overflowX === 'visible' && clips.overflowY === 'visible') continue;
      const edge = around.getBoundingClientRect();
      left = Math.max(left, edge.left + around.clientLeft);
      right = Math.min(right, edge.left + around.clientLeft + around.clientWidth);
    }
    return { ring: style.outlineStyle, left: box.left - reach - left, right: right - (box.right + reach) };
  });
}

async function openChat(browser: Browser, info: TestInfo, width: number, height: number, look: Look) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.104.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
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
const questionsOf = (page: Page, firstName: string) => chatOf(page).getByRole('group', { name: `Questions from ${firstName}'s turns`, exact: true });

const TURN_2 = 'What happened to you at turn 2? Perchlorate in the Water Loop';
const DECISION = 'Was Aria Chen right at turn 2? Run the full cycle and re-calibrate on the fly.';
const LOOKING_BACK = 'Looking back from 2075, what would you change? Legacy Assessment';

for (const look of ['dark', 'light'] as const) {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    test(`three questions from the person's own turns, each a key that sends itself, ${width} px, ${look}`, async ({ browser }, info) => {
      const { context, page, chats } = await openChat(browser, info, width, height, look);
      try {
        const chat = chatOf(page);
        const log = chat.getByRole('log');
        await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
        const questions = questionsOf(page, 'Erik');
        const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });

        await test.step('the three questions, each with the event it is about', async () => {
          await expect(questions.getByRole('button')).toHaveCount(3);
          await expect(questions.getByRole('button').nth(0)).toHaveAccessibleName(TURN_2);
          await expect(questions.getByRole('button').nth(1)).toHaveAccessibleName(DECISION);
          await expect(questions.getByRole('button').nth(2)).toHaveAccessibleName(LOOKING_BACK);
          // They stand above the field, after the notice.
          const [last, box] = await Promise.all([questions.getByRole('button').nth(2).boundingBox(), field.boundingBox()]);
          expect(last!.y + last!.height).toBeLessThanOrEqual(box!.y);
        });

        await test.step('a question is 15 px at weight 600 in the ink, its event 15 px, the key 48 px high or more', async () => {
          const first = questions.getByRole('button').nth(0);
          const question = first.getByText('What happened to you at turn 2?', { exact: true });
          const event = first.getByText('Perchlorate in the Water Loop', { exact: true });
          const style = (locator: typeof question) => locator.evaluate(el => {
            const computed = getComputedStyle(el);
            return { size: parseFloat(computed.fontSize), weight: computed.fontWeight, face: computed.fontFamily };
          });
          expect(await style(question)).toMatchObject({ size: 15, weight: '600' });
          expect((await style(question)).face).toMatch(/^"?Inter/);
          expect(await style(event)).toMatchObject({ size: 15, weight: '400' });
          for (const key of await questions.getByRole('button').all()) expect((await key.boundingBox())!.height).toBeGreaterThanOrEqual(48);
          const [q, e] = await Promise.all([question.boundingBox(), event.boundingBox()]);
          if (width >= 1100) {
            // From 1,100 px the event stands on the question's own line, at its right.
            expect(Math.abs((q!.y + q!.height / 2) - (e!.y + e!.height / 2))).toBeLessThan(4);
            expect(e!.x).toBeGreaterThan(q!.x + q!.width);
          } else {
            expect(e!.y).toBeGreaterThanOrEqual(q!.y + q!.height - 1);
          }
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await page.screenshot({ path: `${PICTURES}/questions-${width}-${look}.png`, animations: 'disabled' });
        });

        await test.step('the keyboard reaches the three questions, then the field', async () => {
          await questions.getByRole('button').nth(0).focus();
          await page.keyboard.press('Tab');
          await expect(questions.getByRole('button').nth(1)).toBeFocused();
          await page.keyboard.press('Tab');
          await expect(questions.getByRole('button').nth(2)).toBeFocused();
          await page.keyboard.press('Tab');
          await expect(field).toBeFocused();
        });

        await test.step('typing puts the questions away, and an empty field brings them back', async () => {
          await field.fill('Hello');
          await expect(questions).toHaveCount(0);
          await field.fill('');
          await expect(questions.getByRole('button')).toHaveCount(3);
        });

        await test.step('a press sends the question with its event named, and the question leaves the three', async () => {
          await questions.getByRole('button', { name: TURN_2, exact: true }).click();
          await expect(log.getByText('What happened to you at turn 2, “Perchlorate in the Water Loop”?', { exact: true })).toBeVisible();
          await expect(log.getByText(/You asked: What happened to you at turn 2, “Perchlorate in the Water Loop”\?$/)).toBeVisible();
          expect(chats).toHaveLength(1);
          expect(chats[0].postDataJSON()).toMatchObject({
            agentId: 'col-erik-lindqvist', leader: 'Aria Chen', run: 'example',
            message: 'What happened to you at turn 2, “Perchlorate in the Water Loop”?',
          });
          await expect(log).toBeFocused();
          await expect(questions.getByRole('button')).toHaveCount(2);
          await expect(questions.getByRole('button').nth(0)).toHaveAccessibleName(DECISION);
          await expect(questions.getByRole('button').nth(1)).toHaveAccessibleName(LOOKING_BACK);
        });

        await test.step('the decision is sent with its own words, and one question is left', async () => {
          await questions.getByRole('button', { name: DECISION, exact: true }).click();
          await expect(log.getByText('Was Aria Chen right at turn 2? The decision then: “Run the full cycle and re-calibrate on the fly.”', { exact: true })).toBeVisible();
          await expect(questions.getByRole('button')).toHaveCount(1);
          await expect(questions.getByRole('button')).toHaveAccessibleName(LOOKING_BACK);
        });

        await test.step('from the keyboard, the question\'s focus ring and the conversation\'s it moves to stand whole inside the messages\' window', async () => {
          // From 600 px the messages end at the page frame's edge with no padding: the rings are drawn inside their boxes.
          const last = questions.getByRole('button', { name: LOOKING_BACK, exact: true });
          await field.focus();
          await page.keyboard.press('Shift+Tab');
          await expect(last).toBeFocused();
          // Read once the conversation has settled: the answer to the
          // decision may still be arriving as focus moves, and the ring is
          // judged where it comes to rest. The last reading is in the message.
          const ringStands = async (target: Locator, what: string) => {
            let read = await ringRoom(target);
            await expect.poll(async () => {
              read = await ringRoom(target);
              return read.ring === 'solid' && read.left >= -0.5 && read.right >= -0.5;
            }, { message: `${what}'s focus ring stands whole inside the messages' window`, timeout: 5_000 }).toBe(true)
              .catch((error: Error) => { throw new Error(`${error.message}\n${what}: ${JSON.stringify(read)}`); });
          };
          await ringStands(last, 'the question');
          await page.keyboard.press('Enter');
          await expect(log).toBeFocused();
          await ringStands(log, 'the conversation');
        });
      } finally {
        await context.close();
      }
    });
  }
}

test("the other colony's questions name its own leader and events, and a person who lived one turn gets that turn's question", async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, 1440, 900, 'dark');
  try {
    const chat = chatOf(page);
    await chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
    await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
    const underVoss = questionsOf(page, 'Erik').getByRole('button');
    await expect(underVoss.first()).toBeVisible();
    expect(await underVoss.count()).toBeGreaterThanOrEqual(2);
    await expect(questionsOf(page, 'Erik').getByRole('button', { name: /^Was Dietrich Voss right at turn \d\? / })).toHaveCount(1);
    for (const key of await underVoss.all()) await expect(key).not.toHaveAccessibleName(/Aria Chen/);
    // No question names a commander: each names the run's own leader and events.
    await expect(questionsOf(page, 'Erik')).not.toContainText(/commander/i);

    await chat.getByRole('tab', { name: "Aria Chen's colony, 53 people", exact: true }).click();
    await chat.getByRole('option', { name: /^Orion Yamamoto,/ }).click();
    const orion = questionsOf(page, 'Orion').getByRole('button');
    await expect(orion).toHaveCount(1);
    await expect(orion).toHaveAccessibleName('What was turn 6 like for you? Legacy Assessment');
  } finally {
    await context.close();
  }
});
