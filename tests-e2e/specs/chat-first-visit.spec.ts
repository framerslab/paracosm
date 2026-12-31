/**
 * Chat on a first visit: someone to talk with, and a first answer one press
 * away (issue #449; docs/design/chat-redesign-2026-12-06, features 1, 2, 3,
 * 5 and 10).
 *
 * Before this, Chat with no run was a dead end: "No agents available yet.",
 * "Run a simulation from the Settings tab." and an inactive field beside an
 * inactive Send. On a saved run it was one sentence in place of the tab.
 *
 * The server is the real one (tests-e2e/support/chat-example-server.ts)
 * with no run live on it and an agent factory that calls no model: it
 * serves the example run's record the build ships, counts the hour's free
 * messages, and answers POST /chat from that record. Its answer says who
 * the route built and repeats the question, so the page shows what the
 * route did with the id, the leader and the run the panel sent. Each test
 * sends an address of its own, so no two share an hour's count.
 *
 * Each walk is at 390 and 1,440 px in both looks, and saves its pictures to
 * test-pictures/chat-first-visit/.
 */
import { test, expect, type Browser, type Locator, type Page, type Request, type TestInfo } from '@playwright/test';
import { boxesOf, holdReads, withoutBootAnswers } from '../support/boot-answers.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-first-visit';
const NOTICE = "You are talking with simulated people. An AI model writes each answer from this person's record in the run.";
const EXAMPLE_LINE = 'This is the example run, the one the home page plays. Start a run of your own and its people answer here.';
const FREE_LINE = '30 free messages an hour. No key needed.';
const FIRST_QUESTION = 'What happened to you at turn 2, “Perchlorate in the Water Loop”?';

type Look = 'light' | 'dark';
interface Size { width: number; height: number }
const PHONE: Size = { width: 390, height: 844 };
const WIDE: Size = { width: 1440, height: 900 };

let addresses = 0;
/** A browser at one size and look, with a client address of its own, on Chat. */
async function openChat(browser: Browser, info: TestInfo, size: Size, look: Look, path = '/sim?tab=chat') {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: size,
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.100.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  const chats: Request[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/chat') chats.push(request);
  });
  await page.goto(path);
  return { context, page, chats };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const people = (page: Page, colony = "Aria Chen's colony") => chatOf(page).getByRole('listbox', { name: `People of ${colony}`, exact: true });
const person = (page: Page, name: string | RegExp) => chatOf(page).getByRole('option', { name });
const starters = (page: Page) => chatOf(page).getByRole('button', { name: /^Ask / });
const field = (page: Page, firstName: string) => chatOf(page).getByRole('textbox', { name: `Message to ${firstName}`, exact: true });
const pxOf = (locator: Locator) => locator.evaluate(element => parseFloat(getComputedStyle(element).fontSize));

/** No part of the page is wider than the window. */
async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

for (const look of ['dark', 'light'] as const) {
  for (const size of [WIDE, PHONE]) {
    test(`a first visit lists the example run's people, and one press reaches a first answer, ${size.width} px, ${look}`, async ({ browser }, info) => {
      const { context, page, chats } = await openChat(browser, info, size, look);
      const phone = size.width < 600;
      try {
        const chat = chatOf(page);
        await test.step("the example run's people, by colony and department", async () => {
          const heading = chat.getByRole('heading', { name: 'Talk with the people of this run', exact: true });
          await expect(heading).toBeVisible();
          // This screen's headings are Inter at 24 px, never the mono face the dashboard gives its headings.
          await expect(heading).toHaveCSS('font-family', /^"?Inter/);
          await expect(heading).toHaveCSS('font-size', '24px');
          await expect(chat.getByText('Mars Genesis, the example run. 6 turns, 2035 to 2075.', { exact: true })).toBeVisible();
          await expect(chat.getByText(EXAMPLE_LINE, { exact: true })).toBeVisible();
          const aria = chat.getByRole('tab', { name: "Aria Chen's colony, 53 people", exact: true });
          const voss = chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true });
          await expect(aria).toHaveAttribute('aria-selected', 'true');
          await expect(aria).toContainText('Aria Chen');
          await expect(aria).toContainText('53 people');
          await expect(voss).toHaveAttribute('aria-selected', 'false');
          // Both tabs stand in one row.
          const [a, v] = await Promise.all([aria.boundingBox(), voss.boundingBox()]);
          expect(Math.abs(a!.y - v!.y)).toBeLessThan(1);
          expect(a!.height).toBeGreaterThanOrEqual(56);
          await expect(chat.getByText('Turn 6: 37 alive. A tile is a department, a ring a person.', { exact: true })).toBeVisible();
          await expect(people(page).getByRole('option')).toHaveCount(53);
          await expect(people(page).getByRole('group', { name: 'Engineering', exact: true }).getByRole('option')).toHaveCount(10);
          await expect(people(page).getByRole('group', { name: 'Medical', exact: true }).getByRole('option')).toHaveCount(7);
        });

        await test.step('rows say the role, the turn joined or born, and the turn died', async () => {
          const erik = person(page, 'Erik Lindqvist, Senior Structural Engineer, Engineering, joined turn 1');
          await expect(erik).toContainText('Senior Structural Engineer · Joined turn 1');
          await expect(person(page, /^Sol Tanaka, Junior Research Specialist, Agriculture, born turn 2$/)).toContainText('Born turn 2');
          const carlos = person(page, 'Carlos Fernandez, Senior Geologist, Engineering, joined turn 1, died turn 5');
          await expect(carlos).toContainText('Died turn 5');
          await expect(carlos.locator('svg circle')).toHaveCount(1);
          expect(await pxOf(erik.getByText('Erik Lindqvist', { exact: true }))).toBe(18);
          expect(await pxOf(erik.getByText('Senior Structural Engineer · Joined turn 1', { exact: true }))).toBe(15);
          expect((await erik.boundingBox())!.height).toBeGreaterThanOrEqual(56);
        });

        await test.step('the notice, the free messages and three people to start with, and nothing that cannot act', async () => {
          const whoToAsk = chat.getByRole('heading', { name: 'Who do you want to ask?', exact: true });
          await expect(whoToAsk).toBeVisible();
          await expect(whoToAsk).toHaveCSS('font-family', /^\"?Inter/);
          await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(1);
          await expect(chat.getByText(NOTICE, { exact: true })).toBeVisible();
          // The figure is the server's, read from GET /rate-limit before any question is sent.
          await expect(chat.getByText(FREE_LINE, { exact: true })).toBeVisible();
          expect(chats).toHaveLength(0);
          await expect(starters(page)).toHaveCount(3);
          await expect(starters(page).nth(0)).toHaveAccessibleName('Ask Dr. Yuki Tanaka, senior Physician, Radiation Medicine since turn 1: What happened to you at turn 2?');
          await expect(starters(page).nth(0)).toContainText('Perchlorate in the Water Loop');
          await expect(starters(page).nth(1)).toContainText('Mei Okafor');
          await expect(starters(page).nth(1)).toContainText('Was Aria Chen right at turn 2?');
          await expect(starters(page).nth(1)).toContainText('Run the full cycle and re-calibrate on the fly.');
          await expect(starters(page).nth(2)).toContainText('Zan Ito');
          await expect(starters(page).nth(2)).toContainText('Born at turn 2');
          await expect(starters(page).nth(2)).toContainText('Looking back from 2075, what would you change?');
          // A starting row is words and a chevron: no circle that reads as a radio.
          await expect(starters(page).locator('circle')).toHaveCount(0);
          for (const row of await starters(page).all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(64);
          await expect(chat.locator('button:disabled, input:disabled, textarea:disabled, select:disabled, [aria-disabled="true"]')).toHaveCount(0);
          await expect(chat.getByRole('textbox', { name: /^Message to/ })).toHaveCount(0);
          await expect(chat.getByRole('button', { name: 'Send', exact: true })).toHaveCount(0);
          const said = await chat.innerText();
          for (const gone of ['Settings tab', 'No agents available', 'authentic', 'Select a colonist']) expect(said).not.toContain(gone);
        });

        await test.step("the run's turns", async () => {
          const turns = chat.getByRole('list').filter({ hasText: 'T1 · 2035' });
          if (phone) {
            const fold = chat.getByRole('button', { name: 'What happened in this run', exact: true });
            await expect(fold).toHaveAttribute('aria-expanded', 'false');
            await expect(turns).toBeHidden();
            await fold.click();
            await expect(fold).toHaveAttribute('aria-expanded', 'true');
          } else {
            await expect(chat.getByRole('heading', { name: 'What happened in this run', exact: true })).toBeVisible();
          }
          await expect(turns.getByRole('listitem')).toHaveCount(6);
          await expect(turns.getByRole('listitem').nth(1)).toContainText('T2 · 2043');
          await expect(turns.getByRole('listitem').nth(1)).toContainText('Perchlorate in the Water Loop: Quiet Poison, Slow Fallout');
          await expect(turns.getByRole('listitem').nth(5)).toContainText('Legacy Assessment');
          if (phone) await chat.getByRole('button', { name: 'What happened in this run', exact: true }).click();
        });

        await test.step('the layout', async () => {
          await expectNoSidewaysScroll(page);
          const column = (await chat.getByRole('region', { name: 'People', exact: true }).boundingBox())!;
          if (phone) {
            expect(column.width).toBeGreaterThanOrEqual(size.width - 1);
            // The map is a picture on a phone: it takes no press and no screen reader.
            await expect(chat.getByTestId('chat-colony-map')).toHaveAttribute('aria-hidden', 'true');
            expect((await chat.getByTestId('chat-colony-map').boundingBox())!.height).toBe(72);
          } else {
            expect(column.width).toBe(340);
            await expect(chat.getByRole('listbox', { name: "Aria Chen's colony at turn 6, 37 people alive", exact: true })).toBeVisible();
            expect((await chat.getByTestId('chat-colony-map').boundingBox())!.height).toBe(96);
            // The run's turns stand at the left of the three people.
            const turnsLeft = (await chat.getByRole('heading', { name: 'What happened in this run', exact: true }).boundingBox())!.x;
            const askLeft = (await chat.getByRole('heading', { name: 'Who do you want to ask?', exact: true }).boundingBox())!.x;
            expect(turnsLeft).toBeLessThan(askLeft);
          }
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          // The picture is the screen as a visitor meets it: every scroller back at its top.
          await page.evaluate(() => {
            for (const element of document.querySelectorAll('*')) if (element.scrollTop > 0) element.scrollTop = 0;
          });
          await page.screenshot({ path: `${PICTURES}/first-visit-${size.width}-${look}.png`, animations: 'disabled' });
        });

        await test.step('one press chooses the person, sends their question and shows the answer', async () => {
          await starters(page).nth(0).click();
          const name = chat.getByRole('heading', { name: 'Dr. Yuki Tanaka', exact: true });
          await expect(name).toBeVisible();
          await expect(name).toHaveCSS('font-family', /^\"?Inter/);
          await expect(chat.getByText("Senior Physician, Radiation Medicine, Medical · Aria Chen's colony · Simulated person", { exact: true })).toBeVisible();
          await expect(chat.getByText('Joined at turn 1. Lived through all 6 turns, from Landfall in 2035 to Legacy Assessment in 2075.', { exact: true })).toBeVisible();
          const log = chat.getByRole('log', { name: "Conversation with Dr. Yuki Tanaka in Aria Chen's colony", exact: true });
          await expect(log.getByText(FIRST_QUESTION, { exact: true })).toBeVisible();
          const answer = log.getByText(/^Dr\. Yuki Tanaka, Senior Physician, Radiation Medicine, under Aria Chen: \d+ records of chat:example\. You asked: What happened to you at turn 2/);
          await expect(answer).toBeVisible();
          // An answer carries its mark for machines and the model the server names, and no visible label.
          await expect(answer).toHaveAttribute('data-ai-generated', 'true');
          await expect(log.locator('[data-ai-model="stub-chat-model"]')).toHaveCount(1);
          expect(await pxOf(answer)).toBe(18);
          await expect(chat.getByText(NOTICE, { exact: true })).toHaveCount(1);

          expect(chats).toHaveLength(1);
          const sent = chats[0].postDataJSON() as Record<string, unknown>;
          expect(sent).toMatchObject({
            agentId: 'col-dr-yuki-tanaka',
            leader: 'Aria Chen',
            run: 'example',
            message: FIRST_QUESTION,
            history: [{ role: 'user', content: FIRST_QUESTION }],
          });
          expect(String(sent.conversation)).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
        });

        await test.step('the field and Send share one row, and a typed question goes on in the same conversation', async () => {
          const message = field(page, 'Yuki');
          await expect(message).toHaveAttribute('placeholder', 'Ask Yuki…');
          await expect(message).toHaveAccessibleDescription(NOTICE);
          // With nothing typed Send is inactive, and its name says why.
          const send = chat.getByRole('button', { name: 'Send, nothing typed yet', exact: true });
          await expect(send).toBeDisabled();
          const [box, key] = await Promise.all([message.boundingBox(), send.boundingBox()]);
          expect(Math.abs((box!.y + box!.height / 2) - (key!.y + key!.height / 2))).toBeLessThan(2);
          expect(box!.height).toBeGreaterThanOrEqual(48);
          expect(key!.height).toBeGreaterThanOrEqual(44);
          await expect(chat.getByText(FREE_LINE, { exact: true })).toBeVisible();

          await message.fill('And who was with you?');
          await message.press('Enter');
          const log = chat.getByRole('log', { name: "Conversation with Dr. Yuki Tanaka in Aria Chen's colony", exact: true });
          await expect(log.getByText(/You asked: And who was with you\?$/)).toBeVisible();
          await expect(message).toHaveValue('');
          expect(chats).toHaveLength(2);
          const first = chats[0].postDataJSON() as { conversation: string };
          const second = chats[1].postDataJSON() as { conversation: string; history: Array<{ role: string; content: string }> };
          expect(second.conversation).toBe(first.conversation);
          expect(second.history.map(entry => entry.role)).toEqual(['user', 'assistant', 'user']);
          expect(second.history[2].content).toBe('And who was with you?');
          await expectNoSidewaysScroll(page);
          await page.screenshot({ path: `${PICTURES}/conversation-${size.width}-${look}.png`, animations: 'disabled' });
        });

        if (phone) {
          await test.step('People leads back to the list, with the person marked', async () => {
            await expect(people(page)).toBeHidden();
            await chat.getByRole('button', { name: 'People', exact: true }).click();
            await expect(people(page)).toBeVisible();
            await expect(person(page, /^Dr\. Yuki Tanaka,/)).toHaveAttribute('aria-selected', 'true');
            await expect(chat.getByRole('textbox', { name: /^Message to/ })).toBeHidden();
          });
        } else {
          await test.step('the chosen person is marked in the list', async () => {
            await expect(person(page, /^Dr\. Yuki Tanaka,/)).toHaveAttribute('aria-selected', 'true');
            await expect(person(page, /^Dr\. Yuki Tanaka,/)).toBeInViewport();
          });
        }
      } finally {
        await context.close();
      }
    });
  }
}

test('the list finds people by name, tells two who share a name apart, and each colony keeps its own people', async ({ browser }, info) => {
  const { context, page, chats } = await openChat(browser, info, WIDE, 'dark');
  try {
    const chat = chatOf(page);
    const find = chat.getByRole('searchbox', { name: 'Find a person…', exact: true });
    await expect(people(page).getByRole('option')).toHaveCount(53);

    await test.step('two people named Sol Tanaka are two conversations', async () => {
      await find.fill('Sol Tanaka');
      await expect(chat.getByText('2 people match', { exact: true })).toBeVisible();
      await expect(people(page).getByRole('option')).toHaveCount(2);
      await expect(people(page).getByRole('group', { name: 'Agriculture', exact: true }).getByRole('option')).toHaveCount(1);
      await expect(people(page).getByRole('group', { name: 'Science', exact: true }).getByRole('option')).toHaveCount(1);
      for (const [department, role] of [['Agriculture', 'Junior Research Specialist'], ['Science', 'Child']] as const) {
        await people(page).getByRole('group', { name: department, exact: true }).getByRole('option').click();
        await expect(chat.getByText(`${role}, ${department} · Aria Chen's colony · Simulated person`, { exact: true })).toBeVisible();
        const message = field(page, 'Sol');
        await expect(message).toBeFocused();
        await message.fill(`Hello from ${department}.`);
        await message.press('Enter');
        await expect(chat.getByRole('log').getByText(new RegExp(`You asked: Hello from ${department}\\.$`))).toBeVisible();
      }
      const [first, second] = chats.map(request => request.postDataJSON() as { agentId: string; conversation: string });
      expect(first.agentId).toBe('col-born-2037-1263');
      expect(second.agentId).toBe('col-born-2066-8807');
      expect(second.conversation).not.toBe(first.conversation);
      // Each conversation holds its own question alone.
      await expect(chat.getByRole('log').getByText('Hello from Agriculture.', { exact: true })).toHaveCount(0);
    });

    await test.step('a find that matches nobody says so and offers the whole list back', async () => {
      await find.fill('zzz');
      await expect(chat.getByText('Nobody matches "zzz". Try a name, a role or a department.', { exact: true })).toBeVisible();
      await expect(people(page)).toHaveCount(0);
      await chat.getByRole('button', { name: 'Clear the search', exact: true }).click();
      await expect(find).toHaveValue('');
      await expect(find).toBeFocused();
      await expect(people(page).getByRole('option')).toHaveCount(53);
    });

    await test.step("the other tab lists the other colony's people", async () => {
      await chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
      await expect(people(page, "Dietrich Voss's colony").getByRole('option')).toHaveCount(55);
      await expect(chat.getByText('Turn 6: 43 alive. A tile is a department, a ring a person.', { exact: true })).toBeVisible();
      await chat.getByRole('tab', { name: "Aria Chen's colony, 53 people", exact: true }).click();
      await expect(people(page).getByRole('option')).toHaveCount(53);
    });

    await test.step('a person with no words of their own in the run is named, given their role, and answers', async () => {
      await person(page, /^Carlos Fernandez,/).click();
      await expect(chat.getByRole('heading', { name: 'Carlos Fernandez', exact: true })).toBeVisible();
      await expect(chat.getByText("Senior Geologist, Engineering · Aria Chen's colony · Simulated person", { exact: true })).toBeVisible();
      await expect(chat.getByText('Carlos Fernandez died at turn 5 and answers from turns 1 to 4.', { exact: true })).toBeVisible();
      await field(page, 'Carlos').fill('What was turn 6 like?');
      await chat.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(chat.getByRole('log').getByText(/^Carlos Fernandez, Senior Geologist, under Aria Chen: \d+ records of chat:example\./)).toBeVisible();
      await expect(chat.getByRole('log')).not.toContainText('col-carlos-fernandez');
    });

    await test.step('the keyboard walks the list and Enter opens a conversation', async () => {
      await people(page).focus();
      await page.keyboard.press('Home');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      // Administration holds one person, so the second row is Agriculture's first.
      await expect(chat.getByRole('heading', { name: 'Amara Osei', exact: true })).toBeVisible();
      await expect(field(page, 'Amara')).toBeFocused();
    });

    await test.step('a ring on the map chooses its person', async () => {
      const map = chat.getByRole('listbox', { name: "Aria Chen's colony at turn 6, 37 people alive", exact: true });
      await expect(map.getByRole('option')).toHaveCount(37);
      await map.locator('[data-person="col-erik-lindqvist"]').dispatchEvent('click');
      await expect(chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
      await expect(map.getByRole('option', { name: 'Erik Lindqvist', exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(person(page, /^Erik Lindqvist,/)).toHaveAttribute('aria-selected', 'true');
      await expect(person(page, /^Erik Lindqvist,/)).toBeInViewport();
    });

    await test.step('a press on a ring chooses the ring whose centre is nearest, also where two stand within one press area', async () => {
      const map = chat.getByRole('listbox', { name: "Aria Chen's colony at turn 6, 37 people alive", exact: true });
      const rings = await map.getByRole('option').evaluateAll(groups => groups.map(group => {
        const circles = group.querySelectorAll('circle');
        const mark = circles[circles.length - 1];
        return {
          id: group.getAttribute('data-person')!,
          name: group.getAttribute('aria-label')!,
          x: Number(mark.getAttribute('cx')),
          y: Number(mark.getAttribute('cy')),
        };
      }));
      // The two rings that stand closest together without sharing a centre: each is inside the other's 24 px press area.
      let closest = { a: rings[0], b: rings[1], gap: Number.POSITIVE_INFINITY };
      for (let i = 0; i < rings.length; i++) {
        for (let j = i + 1; j < rings.length; j++) {
          const gap = Math.hypot(rings[i].x - rings[j].x, rings[i].y - rings[j].y);
          if (gap >= 1 && gap < closest.gap) closest = { a: rings[i], b: rings[j], gap };
        }
      }
      expect(closest.gap).toBeLessThan(24);
      for (const ring of [closest.a, closest.b, closest.a]) {
        // Choosing a person scrolls their row into view, which moves the map: it is brought back and measured for each press.
        await map.scrollIntoViewIfNeeded();
        const frame = (await map.locator('svg').boundingBox())!;
        await page.mouse.click(frame.x + ring.x, frame.y + ring.y);
        // By id: two people of the colony share a name, and the ring pressed is one of them.
        await expect(map.locator(`[role="option"][data-person="${ring.id}"]`)).toHaveAttribute('aria-selected', 'true');
        await expect(map.locator('[role="option"][aria-selected="true"]')).toHaveCount(1);
        await expect(chat.getByRole('heading', { name: ring.name, exact: true })).toBeVisible();
      }
    });

    await test.step('the field takes no more than 4,096 bytes, and cuts a paste at a whole character', async () => {
      await person(page, /^Erik Lindqvist,/).click();
      const message = field(page, 'Erik');
      await message.fill('a'.repeat(5_000));
      expect((await message.inputValue()).length).toBe(4_096);
      // A character of four bytes that would pass the limit is left out whole.
      await message.fill(`${'a'.repeat(4_094)}𝄞`);
      expect(await message.inputValue()).toBe('a'.repeat(4_094));
      await message.fill('');
    });

    await test.step('Start a run opens the Run tab', async () => {
      await chat.getByRole('link', { name: 'Start a run', exact: true }).click();
      await expect(page).toHaveURL(/[?&]tab=quickstart(&|$)/);
      await expect(chat).toBeHidden();
    });
  } finally {
    await context.close();
  }
});

test("a saved run lists its own people, and a question is answered from that run", async ({ browser, request }, info) => {
  const listed = await request.get(`${BASE}/sessions`);
  expect(listed.ok()).toBe(true);
  const { sessions } = await listed.json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  const saved = sessions[0].id;

  const { context, page, chats } = await openChat(browser, info, WIDE, 'light', `/sim?replay=${encodeURIComponent(saved)}&tab=chat`);
  try {
    const chat = chatOf(page);
    await expect(people(page).getByRole('option')).toHaveCount(53);
    // The run on screen is the visitor's to read: it is not called the example run.
    await expect(chat.getByText('Mars Genesis. 6 turns, 2035 to 2075.', { exact: true })).toBeVisible();
    await expect(chat.getByText(EXAMPLE_LINE, { exact: true })).toHaveCount(0);
    await expect(page.getByText('Start your own run to chat with its characters.', { exact: true })).toHaveCount(0);

    await chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
    await person(page, /^Erik Lindqvist,/).click();
    await expect(chat.getByText("Senior Structural Engineer, Engineering · Dietrich Voss's colony · Simulated person", { exact: true })).toBeVisible();
    await field(page, 'Erik').fill('How did it go?');
    await field(page, 'Erik').press('Enter');
    await expect(chat.getByRole('log').getByText(new RegExp(`^Erik Lindqvist, Senior Structural Engineer, under Dietrich Voss: \\d+ records of chat:saved:${saved}\\.`))).toBeVisible();
    expect(chats).toHaveLength(1);
    expect(chats[0].postDataJSON()).toMatchObject({ agentId: 'col-erik-lindqvist', leader: 'Dietrich Voss', run: saved, message: 'How did it go?' });
  } finally {
    await context.close();
  }
});

test('on a phone, People leads back to the chosen person\'s row also where Find was hiding it', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, PHONE, 'dark');
  try {
    const chat = chatOf(page);
    const find = chat.getByRole('searchbox', { name: 'Find a person…', exact: true });
    await find.fill('Sol Tanaka');
    await expect(people(page).getByRole('option')).toHaveCount(2);
    // One of the three people to start with is not among Find's matches.
    await starters(page).nth(0).click();
    await expect(chat.getByRole('heading', { name: 'Dr. Yuki Tanaka', exact: true })).toBeVisible();
    await chat.getByRole('button', { name: 'People', exact: true }).click();
    // Find is emptied, so the row the focus returns to is on the list.
    await expect(find).toHaveValue('');
    await expect(people(page).getByRole('option')).toHaveCount(53);
    const row = person(page, /^Dr\. Yuki Tanaka,/);
    await expect(row).toHaveAttribute('aria-selected', 'true');
    await expect(people(page)).toBeFocused();
    expect(await people(page).getAttribute('aria-activedescendant')).toBe(await row.getAttribute('id'));
  } finally {
    await context.close();
  }
});

test("a saved run whose people cannot be read says so, and Try again reads them", async ({ browser, request }, info) => {
  const listed = await request.get(`${BASE}/sessions`);
  const { sessions } = await listed.json() as { sessions: Array<{ id: string }> };
  const saved = sessions[0].id;
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: WIDE,
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.100.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  try {
    const page = await context.newPage();
    // The server cannot read the saved run: its probe and its replay both fail.
    const unreadable = (url: URL) => url.pathname.startsWith(`/sessions/${saved}`);
    await page.route(unreadable, route => route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"store unavailable"}' }));
    await page.goto(`/sim?replay=${encodeURIComponent(saved)}&tab=chat`);
    const chat = chatOf(page);
    const sentence = chat.getByText("This run's people could not be loaded.", { exact: true });
    await expect(sentence).toBeVisible({ timeout: 30_000 });
    await expect(sentence.locator('svg')).toHaveCount(1);
    await expect(chat.getByRole('option')).toHaveCount(0);
    // The example run's people do not stand in for a run that failed to load.
    await expect(chat.getByText(EXAMPLE_LINE, { exact: true })).toHaveCount(0);

    await page.unroute(unreadable);
    await chat.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(people(page).getByRole('option')).toHaveCount(53, { timeout: 30_000 });
    await expect(sentence).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('a server that ships no example run says so and offers the way on', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, PHONE, 'dark', '/sim?tab=library');
  try {
    await page.route('**/chat-example-run.json', route => route.fulfill({ status: 404, contentType: 'text/plain', body: 'No example run ships with this copy.' }));
    await page.goto('/sim?tab=chat');
    const chat = chatOf(page);
    await expect(chat.getByText('The example run could not be loaded.', { exact: true })).toBeVisible();
    await expect(chat.getByRole('link', { name: 'Start a run', exact: true })).toBeVisible();
    await page.unroute('**/chat-example-run.json');
    await chat.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(people(page).getByRole('option')).toHaveCount(53);
    await expect(chat.getByText('The example run could not be loaded.', { exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});

/** Where the parts of the first screen stand while the people are on their way, and once they are here. */
const WAITING_PARTS = {
  tabs: '[data-placeholder-box="chat-colonies"]',
  find: '[data-placeholder="chat-find"]',
  map: '[data-placeholder-box="chat-map"]',
  list: '[data-placeholder-box="chat-people"]',
  ask: '[data-placeholder-box="chat-starters"]',
  starters: '[data-placeholder-box="chat-starters"] ul',
  turns: '[data-placeholder-box="chat-turns"] ol',
} as const;
const PARTS: Readonly<Record<keyof typeof WAITING_PARTS, string>> = {
  tabs: '#tabpanel-chat section [role="tablist"]',
  find: '#tabpanel-chat section [role="searchbox"]',
  map: '#tabpanel-chat [data-testid="chat-colony-map"]',
  list: '#tabpanel-chat [role="listbox"][aria-label^="People of"]',
  ask: '#tabpanel-chat div:has(> ul > li > button[aria-label^="Ask "])',
  starters: '#tabpanel-chat ul:has(> li > button[aria-label^="Ask "])',
  turns: '#tabpanel-chat ol[data-open]',
};

for (const size of [WIDE, PHONE]) {
  test(`the example run's people land in the boxes that waited for them, ${size.width} px`, async ({ browser }, info) => {
    const { context, page } = await openChat(browser, info, size, 'dark', '/sim?tab=library');
    const phone = size.width < 600;
    try {
      await withoutBootAnswers(page);
      const release = await holdReads(page, '/chat-example-run.json', '/rate-limit');
      await page.goto('/sim?tab=chat');
      const chat = chatOf(page);
      await expect(chat.locator('[data-loading-phase="placeholder"]').first()).toBeVisible();
      // The columns stand with their headings, and no row is an empty outline.
      await expect(chat.getByText('Talk with the people of this run', { exact: true })).toBeVisible();
      await expect(chat.getByText('Who do you want to ask?', { exact: true })).toBeVisible();
      await expect(chat.getByText(NOTICE, { exact: true })).toBeVisible();
      await expect(chat).not.toContainText('free messages');
      await expect(chat).not.toContainText('Aria Chen');
      await expect(chat.getByRole('option')).toHaveCount(0);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const before = await boxesOf(page, WAITING_PARTS);
      await page.screenshot({ path: `${PICTURES}/waiting-${size.width}.png`, animations: 'disabled' });

      release();
      await expect(people(page).getByRole('option').first()).toBeVisible();
      await expect(chat.getByText(FREE_LINE, { exact: true })).toBeVisible();
      await expect(chat.locator('[data-loading-phase]')).toHaveCount(0);
      const after = await boxesOf(page, PARTS);
      // The words of a run differ, so a part that follows others down the page may stand a line apart; its place and width hold.
      for (const name of ['tabs', 'find', 'map', 'ask', 'starters', ...(phone ? [] : ['list', 'turns'] as const)] as const) {
        for (const side of [0, 1, 2] as const) {
          expect(Math.abs(after[name]![side] - before[name]![side]), `${name}: ${JSON.stringify(before[name])} became ${JSON.stringify(after[name])}`).toBeLessThanOrEqual(2);
        }
      }
    } finally {
      await context.close();
    }
  });
}

test('a count of the free messages that comes late takes the place its line kept', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, WIDE, 'dark', '/sim?tab=library');
  try {
    await withoutBootAnswers(page);
    const release = await holdReads(page, '/rate-limit');
    await page.goto('/sim?tab=chat');
    // The people wait a moment for the count, and then no longer.
    await expect(starters(page)).toHaveCount(3);
    await expect(chatOf(page)).not.toContainText('free messages');
    const before = await boxesOf(page, { starters: PARTS.starters });
    release();
    await expect(chatOf(page).getByText(FREE_LINE, { exact: true })).toBeVisible();
    expect(await boxesOf(page, { starters: PARTS.starters })).toEqual(before);
  } finally {
    await context.close();
  }
});

test('an address that names a person opens on their conversation, never on the people to start with', async ({ browser }, info) => {
  const { context, page } = await openChat(browser, info, WIDE, 'dark');
  try {
    await person(page, /^Erik Lindqvist,/).click();
    await expect(field(page, 'Erik')).toBeVisible();
    const release = await holdReads(page, '/chat-example-run.json');
    // Whether the people to start with were ever drawn, from the page's first frame.
    await page.addInitScript(() => {
      const seen = window as unknown as { startersDrawn: boolean };
      seen.startersDrawn = false;
      new MutationObserver(() => {
        if (document.querySelector('#tabpanel-chat')?.textContent?.includes('Who do you want to ask?')) seen.startersDrawn = true;
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.reload();
    await expect(chatOf(page).locator('[data-placeholder-box="chat-person"]')).toBeVisible();
    release();
    await expect(field(page, 'Erik')).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { startersDrawn: boolean }).startersDrawn)).toBe(false);
  } finally {
    await context.close();
  }
});
