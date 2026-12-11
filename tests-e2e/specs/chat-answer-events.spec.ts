/**
 * The events an answer drew on (issue #449;
 * docs/design/chat-redesign-2026-12-06, feature 7).
 *
 * Under each finished answer stands one row of keys whose first says what
 * the answer drew on: the records the model named among the ones the
 * server gave it for the question. From 1,100 px the turns it names are
 * lit on the person's line of turns, opened there with their records, and
 * tied to the answer's row by hairlines; below that they stand under the
 * answer as a short line of their own. The opened events end on a line
 * that counts what the model was given and what it named.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts).
 * Its agent calls no model: as a model is asked to, it ends its reply on a
 * line naming the first and the last record the route gave it and one id
 * it was never given, which the route must drop; a question that holds
 * "name no record" names none.
 *
 * Pictures go to test-pictures/chat-answer-events/.
 */
import { test, expect, type Browser, type Page, type TestInfo } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-answer-events';
const QUESTION = 'What happened at turn 2 and turn 5?';
const GIVEN_LINE = "The model was given 5 of Erik's records for this question and named 2 of them. Open a turn on Watch to check the answer against it.";
type Look = 'light' | 'dark';

let addresses = 0;
async function openChat(browser: Browser, info: TestInfo, width: number, height: number, look: Look) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write'],
    extraHTTPHeaders: { 'x-real-ip': `198.51.102.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  await page.goto('/sim?tab=chat');
  return { context, page };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const turnsOf = (page: Page) => chatOf(page).getByRole('list', { name: 'Turns Erik Lindqvist lived through', exact: true });

/** Chooses Erik Lindqvist and asks him one typed question. */
async function askErik(page: Page, question: string) {
  const chat = chatOf(page);
  await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
  const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });
  await field.fill(question);
  await field.press('Enter');
  await expect(chat.getByRole('log').getByText(new RegExp(`You asked: ${question.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))).toBeVisible();
}

for (const look of ['dark', 'light'] as const) {
  test(`an answer's row of keys, its lit turns and its hairlines, 1440 px, ${look}`, async ({ browser }, info) => {
    const { context, page } = await openChat(browser, info, 1440, 900, look);
    try {
      const chat = chatOf(page);
      const log = chat.getByRole('log');
      await askErik(page, QUESTION);

      await test.step('the row of keys and the line with the model, the seconds and the tokens', async () => {
        // The reply's last line names records; it is read by the server and is no part of the answer.
        await expect(log).not.toContainText('Drew on:');
        const drew = log.getByRole('button', { name: 'Drew on 2 events', exact: true });
        await expect(drew).toHaveAttribute('aria-expanded', 'true');
        const copy = log.getByRole('button', { name: 'Copy answer', exact: true });
        const [a, b] = await Promise.all([drew.boundingBox(), copy.boundingBox()]);
        expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
        await expect(log.getByText(/^Answered by stub-chat-model in \d+\.\d s, 120 tokens\.$/)).toBeVisible();
        await expect(log.getByText(GIVEN_LINE, { exact: true })).toBeVisible();
      });

      await test.step('the turns it named are lit on the line, opened with their records, and tied to the row by hairlines', async () => {
        const turns = turnsOf(page);
        await expect(turns.locator('li[data-lit]')).toHaveCount(2);
        await expect(turns.getByText('In the answer in view', { exact: true })).toHaveCount(2);
        await expect(turns.getByRole('button', { name: 'Turn 2, 2043, Perchlorate in the Water Loop: Quiet Poison, Slow Fallout, in the last answer', exact: true })).toHaveAttribute('aria-expanded', 'true');
        await expect(turns.getByRole('button', { name: /^Turn 5, 2067, .*, in the last answer$/ })).toHaveAttribute('aria-expanded', 'true');
        await expect(turns.getByRole('button', { name: /^Turn 3, / })).toHaveAttribute('aria-expanded', 'false');
        await expect(turns.getByText('Aria Chen decided: Run the full cycle and re-calibrate on the fly. It failed: 1 died, 9 were born.', { exact: true })).toBeVisible();
        await expect(turns.getByText("Erik's words that turn", { exact: true })).toBeVisible();
        // A lit mark is flat, in the accent, with no halo.
        const mark = turns.locator('li[data-lit] [data-turn-mark]').first();
        const paint = await mark.evaluate(el => ({ ground: getComputedStyle(el).backgroundColor, shadow: getComputedStyle(el).boxShadow }));
        expect(paint.shadow).toBe('none');
        expect(paint.ground).toBe(look === 'dark' ? 'rgb(232, 180, 74)' : 'rgb(107, 71, 0)');
        // One hairline a lit turn, 1 px, from the turn to the answer's row.
        const lines = chat.getByTestId('chat-hairlines').locator('path');
        await expect(lines).toHaveCount(2);
        expect(await lines.first().evaluate(el => getComputedStyle(el).strokeWidth)).toBe('1px');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: `${PICTURES}/answer-1440-${look}.png`, animations: 'disabled' });
      });

      await test.step('the key folds the events and opens them again; the rest the model was given opens under the line', async () => {
        const drew = log.getByRole('button', { name: 'Drew on 2 events', exact: true });
        await drew.click();
        await expect(drew).toHaveAttribute('aria-expanded', 'false');
        await expect(drew).toBeFocused();
        await expect(log.getByText(GIVEN_LINE, { exact: true })).toHaveCount(0);
        await expect(turnsOf(page).getByRole('button', { name: /^Turn 2, / })).toHaveAttribute('aria-expanded', 'false');
        await page.keyboard.press('Enter');
        await expect(drew).toHaveAttribute('aria-expanded', 'true');
        await expect(log.getByText(GIVEN_LINE, { exact: true })).toBeVisible();

        const more = log.getByRole('button', { name: '3 more it was given', exact: true });
        await expect(more).toHaveAttribute('aria-expanded', 'false');
        await more.click();
        await expect(more).toHaveAttribute('aria-expanded', 'true');
        const events = log.getByRole('group', { name: 'Events this answer drew on', exact: true });
        // t2-decision-1, t5-crisis-1 and t5-decision-1: two turns, none lit.
        await expect(events.getByRole('listitem')).toHaveCount(2);
        await expect(events.locator('li[data-unlit]')).toHaveCount(2);
        // A record the model did not name is its turn, its title and no word of the record.
        await expect(events).toContainText('T2 · 2043');
        await expect(events).toContainText('Perchlorate in the Water Loop: Quiet Poison, Slow Fallout');
        await expect(events).not.toContainText('Run the full cycle and re-calibrate on the fly.');
        // The id the model was never given is nowhere on the screen.
        await expect(chat).not.toContainText('t99');
      });

      await test.step('Copy answer copies the answer under the line that says whose it is', async () => {
        await log.getByRole('button', { name: 'Copy answer', exact: true }).click();
        await expect(log.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        expect(copied.split('\n')[0]).toBe("A simulated person's answer, from Paracosm: Erik Lindqvist under Aria Chen, Mars Genesis.");
        expect(copied).toContain(`Question: ${QUESTION}`);
        expect(copied).toContain('Drew on 2 events:');
        expect(copied).toContain('- Turn 2, 2043: Perchlorate in the Water Loop: Quiet Poison, Slow Fallout');
        expect(copied).not.toContain('Drew on: [');
      });

      await test.step('an answer that named no record says so, and the next answer takes the hairlines', async () => {
        const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });
        await field.fill('What happened in 2043? Please name no record.');
        await field.press('Enter');
        await expect(log.getByText('Drew on no event of this run', { exact: true })).toBeVisible();
        const given = log.getByRole('button', { name: '5 records it was given', exact: true });
        await expect(given).toBeVisible();
        await expect(log.getByText("The model was given 5 of Erik's records for this question and named none of them.", { exact: true })).toBeVisible();
        // The answer in view named nothing: no turn is lit and no hairline is drawn.
        await expect(turnsOf(page).locator('li[data-lit]')).toHaveCount(0);
        await expect(chat.getByTestId('chat-hairlines')).toHaveCount(0);
        // The first answer's events stay as the visitor left them: opened by its own key.
        await expect(log.getByRole('button', { name: 'Drew on 2 events', exact: true })).toHaveAttribute('aria-expanded', 'true');
      });

      await test.step('a lit turn closed under one answer opens again under the next answer that names it', async () => {
        const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });
        const drew = log.getByRole('button', { name: 'Drew on 2 events', exact: true });
        const turn2 = turnsOf(page).getByRole('button', { name: /^Turn 2, 2043, .*, in the last answer$/ });
        await field.fill(QUESTION);
        await field.press('Enter');
        await expect(drew).toHaveCount(2);
        await expect(turn2).toHaveAttribute('aria-expanded', 'true');
        await turn2.click();
        await expect(turn2).toHaveAttribute('aria-expanded', 'false');
        // The same question again: its answer names the same two turns, and is another answer.
        await field.fill(QUESTION);
        await field.press('Enter');
        await expect(drew).toHaveCount(3);
        await expect(turn2).toHaveAttribute('aria-expanded', 'true');
      });
    } finally {
      await context.close();
    }
  });

  test(`below 1,100 px the turns an answer drew on stand under it, 390 px, ${look}`, async ({ browser }, info) => {
    const { context, page } = await openChat(browser, info, 390, 844, look);
    try {
      const chat = chatOf(page);
      const log = chat.getByRole('log');
      await askErik(page, QUESTION);
      const drew = log.getByRole('button', { name: 'Drew on 2 events', exact: true });
      await expect(drew).toHaveAttribute('aria-expanded', 'true');
      expect((await drew.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const [a, b] = await Promise.all([drew.boundingBox(), log.getByRole('button', { name: 'Copy answer', exact: true }).boundingBox()]);
      expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);

      const events = log.getByRole('group', { name: 'Events this answer drew on', exact: true });
      await expect(events.getByRole('listitem')).toHaveCount(2);
      await expect(events.getByRole('listitem').nth(0)).toContainText('T2 · 2043');
      await expect(events.getByRole('listitem').nth(0)).toContainText("From the colony's record of this turn");
      // The colony's record of a turn is what the leader decided and how it ended, as the line of turns says it.
      await expect(events.getByRole('listitem').nth(0)).toContainText('Aria Chen decided: Run the full cycle and re-calibrate on the fly. It failed: 1 died, 9 were born.');
      await expect(events.getByRole('listitem').nth(0)).not.toContainText("Erik's words that turn");
      // The turns stand whole under the answer: no scroller of their own for two turns.
      expect(await events.getByRole('list').evaluate(el => getComputedStyle(el).overflowY)).toBe('visible');
      await expect(events.getByRole('listitem').nth(1)).toContainText('T5 · 2067');
      await expect(events.getByRole('listitem').nth(1)).toContainText("Erik's words that turn");
      await expect(events.getByRole('listitem').nth(1)).toContainText('My body doesn’t care about morale');
      await expect(log.getByText(GIVEN_LINE, { exact: true })).toBeVisible();
      await expect(chat.getByTestId('chat-hairlines')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${PICTURES}/answer-390-${look}.png`, animations: 'disabled' });

      await drew.click();
      await expect(drew).toHaveAttribute('aria-expanded', 'false');
      await expect(events).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
}

test('an answer that arrives without its events says so, and the answer stands', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, 768, 1024, 'dark');
  try {
    // The answer's words reach the page, and the event that ends the answer with its records does not:
    // the connection dropped after the last word.
    await page.route('**/chat', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      const response = await route.fetch();
      const words = (await response.text()).split('\n\n').filter(frame => frame.startsWith('event: words'));
      expect(words.length).toBeGreaterThan(0);
      await route.fulfill({ response, body: words.map(frame => `${frame}\n\n`).join('') });
    });
    const chat = chatOf(page);
    const log = chat.getByRole('log');
    await askErik(page, QUESTION);
    await expect(log.getByText("This answer's events could not be read.", { exact: true })).toBeVisible();
    await expect(log.getByRole('button', { name: /^Drew on/ })).toHaveCount(0);
    await expect(log.getByText('Drew on no event of this run', { exact: true })).toHaveCount(0);
    // The answer is never hidden by it, and it can still be copied.
    await expect(log.getByText(/^Erik Lindqvist, Senior Structural Engineer, under Aria Chen: /)).toBeVisible();
    await expect(log.getByRole('button', { name: 'Copy answer', exact: true })).toBeVisible();
    // The model, the seconds and the tokens came with the event that did not arrive: no line says a part of them.
    await expect(log.getByText(/^Answered/)).toHaveCount(0);
  } finally {
    await context.close();
  }
});
