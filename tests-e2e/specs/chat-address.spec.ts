/**
 * The address of a conversation in Chat (issue #449;
 * docs/design/chat-redesign-2026-12-06, feature 11).
 *
 * The run, the colony and the person live in the address (run, colony and
 * agent), so a reload, the back key and a shared link reopen the same
 * person. An address that names a person the run does not hold says so
 * above the list. The page's title names the person.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts).
 *
 * Pictures go to test-pictures/chat-address/.
 */
import { test, expect, type Browser, type Page, type TestInfo } from '@playwright/test';
import { openTab } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The example run is read on a local server.');

const BASE = 'http://127.0.0.1:3490';
const PICTURES = 'test-pictures/chat-address';
const ERIK = 'col-erik-lindqvist';
type Look = 'light' | 'dark';

let addresses = 0;
async function open(browser: Browser, info: TestInfo, width: number, height: number, look: Look, path = '/sim?tab=chat') {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.106.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  await page.goto(path);
  return { context, page };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const person = (page: Page, name: RegExp) => chatOf(page).getByRole('option', { name });
const heading = (page: Page, name: string) => chatOf(page).getByRole('heading', { name, exact: true });
/** The address's query, as its parameters. */
const query = (page: Page) => new URL(page.url()).searchParams;

for (const look of ['dark', 'light'] as const) {
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    test(`choosing a person writes run, colony and agent to the address, and a reload reopens them, ${width} px, ${look}`, async ({ browser }, info) => {
      const { context, page } = await open(browser, info, width, height, look);
      try {
        const chat = chatOf(page);
        // The first screen's address names the run and the colony, and nobody.
        await expect(chat.getByRole('button', { name: /^Ask / })).toHaveCount(3);
        await expect.poll(() => query(page).get('run')).toBe('example');
        expect(query(page).get('colony')).toBe('1');
        expect(query(page).get('agent')).toBeNull();

        await person(page, /^Erik Lindqvist,/).click();
        await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
        await expect.poll(() => query(page).get('agent')).toBe(ERIK);
        expect(Object.fromEntries(query(page))).toMatchObject({ tab: 'chat', run: 'example', colony: '1', agent: ERIK });
        await expect(page).toHaveTitle('Erik Lindqvist, Chat, Paracosm');

        await page.reload();
        await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
        await expect(chat.getByRole('textbox', { name: 'Message to Erik', exact: true })).toBeVisible();
        expect(query(page).get('agent')).toBe(ERIK);
        if (width >= 600) {
          await expect(person(page, /^Erik Lindqvist,/)).toHaveAttribute('aria-selected', 'true');
          await expect(person(page, /^Erik Lindqvist,/)).toBeInViewport();
        }
        await expect(page).toHaveTitle('Erik Lindqvist, Chat, Paracosm');
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.screenshot({ path: `${PICTURES}/reopened-${width}-${look}.png`, animations: 'disabled' });
      } finally {
        await context.close();
      }
    });
  }
}

test('a shared address opens the same person for another visitor, with a conversation of their own', async ({ browser }, info) => {
  const first = await open(browser, info, 1440, 900, 'dark');
  try {
    await chatOf(first.page).getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
    await person(first.page, /^Erik Lindqvist,/).click();
    const field = chatOf(first.page).getByRole('textbox', { name: 'Message to Erik', exact: true });
    await field.fill('Remember the word harbour.');
    await field.press('Enter');
    await expect(chatOf(first.page).getByRole('log').getByText(/You asked: Remember the word harbour\.$/)).toBeVisible();
    await expect.poll(() => query(first.page).get('colony')).toBe('2');
    const shared = first.page.url();
    expect(Object.fromEntries(new URL(shared).searchParams)).toMatchObject({ tab: 'chat', run: 'example', colony: '2', agent: ERIK });

    const second = await open(browser, info, 1440, 900, 'dark', shared.replace(BASE, ''));
    try {
      const chat = chatOf(second.page);
      await expect(heading(second.page, 'Erik Lindqvist')).toBeVisible();
      await expect(chat.getByText("Senior Structural Engineer, Engineering · Dietrich Voss's colony · Simulated person", { exact: true })).toBeVisible();
      await expect(chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true })).toHaveAttribute('aria-selected', 'true');
      // The conversation is that visitor's own: nothing of the first visitor's is in it.
      await expect(chat.getByRole('log')).not.toContainText('harbour');
      await expect(chat.getByRole('textbox', { name: 'Message to Erik', exact: true })).toBeFocused();
    } finally {
      await second.context.close();
    }
  } finally {
    await first.context.close();
  }
});

test('the back key returns to the person chosen before, then to the first screen, and forward comes back', async ({ browser }, info) => {
  const { context, page } = await open(browser, info, 1280, 800, 'light');
  try {
    const chat = chatOf(page);
    await person(page, /^Erik Lindqvist,/).click();
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
    await person(page, /^Dr\. Yuki Tanaka,/).click();
    await expect(heading(page, 'Dr. Yuki Tanaka')).toBeVisible();
    await expect.poll(() => query(page).get('agent')).toBe('col-dr-yuki-tanaka');

    await page.goBack();
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
    expect(query(page).get('agent')).toBe(ERIK);
    await expect(person(page, /^Erik Lindqvist,/)).toHaveAttribute('aria-selected', 'true');

    await page.goBack();
    await expect(chat.getByRole('heading', { name: 'Who do you want to ask?', exact: true })).toBeVisible();
    await expect(chat.getByRole('textbox', { name: /^Message to/ })).toHaveCount(0);
    expect(query(page).get('agent')).toBeNull();
    expect(query(page).get('tab')).toBe('chat');

    await page.goForward();
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();

    // The other colony's tab keeps the person and changes the address in place.
    await chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
    await expect.poll(() => query(page).get('colony')).toBe('2');
    expect(query(page).get('agent')).toBe(ERIK);
    await page.goBack();
    await expect(chat.getByRole('heading', { name: 'Who do you want to ask?', exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('the back key from another tab to a Chat address opens Chat on that person', async ({ browser }, info) => {
  const { context, page } = await open(browser, info, 1280, 800, 'dark');
  try {
    await person(page, /^Erik Lindqvist,/).click();
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
    await person(page, /^Dr\. Yuki Tanaka,/).click();
    await expect(heading(page, 'Dr. Yuki Tanaka')).toBeVisible();
    await expect.poll(() => query(page).get('agent')).toBe('col-dr-yuki-tanaka');

    // Watch takes the address in place; the step back reaches Erik's Chat address, and the page turns to Chat.
    await openTab(page, 'sim');
    await expect(chatOf(page)).toBeHidden();
    await page.goBack();
    expect(query(page).get('tab')).toBe('chat');
    await expect(chatOf(page)).toBeVisible();
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
    await expect(person(page, /^Erik Lindqvist,/)).toHaveAttribute('aria-selected', 'true');
  } finally {
    await context.close();
  }
});

test('an address names its colony, and one that names a person the run does not hold says so above the list', async ({ browser }, info) => {
  const { context, page } = await open(browser, info, 1440, 900, 'dark', `/sim?tab=chat&run=example&colony=2&agent=${ERIK}`);
  try {
    const chat = chatOf(page);
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
    await expect(chat.getByText("Senior Structural Engineer, Engineering · Dietrich Voss's colony · Simulated person", { exact: true })).toBeVisible();

    await test.step('a person who is not in the run', async () => {
      await page.goto('/sim?tab=chat&run=example&colony=1&agent=col-nobody');
      const sentence = chat.getByText('That person is not in this run.', { exact: true });
      await expect(sentence).toBeVisible();
      await expect(sentence.locator('svg')).toHaveCount(1);
      await expect(chat.getByRole('textbox', { name: /^Message to/ })).toHaveCount(0);
      await expect(chat.getByRole('listbox', { name: "People of Aria Chen's colony", exact: true }).getByRole('option')).toHaveCount(53);
      // It stands above the list.
      const [said, list] = await Promise.all([sentence.boundingBox(), chat.getByRole('listbox', { name: "People of Aria Chen's colony", exact: true }).boundingBox()]);
      expect(said!.y).toBeLessThan(list!.y);
      await page.screenshot({ path: `${PICTURES}/not-in-run-1440-dark.png`, animations: 'disabled' });
      // Choosing someone from the list takes the sentence away.
      await person(page, /^Erik Lindqvist,/).click();
      await expect(sentence).toHaveCount(0);
      await expect.poll(() => query(page).get('agent')).toBe(ERIK);
    });

    await test.step("a person of the other colony alone is not in the colony the address names", async () => {
      // Nova Ito was born in Aria Chen's colony alone.
      await page.goto('/sim?tab=chat&run=example&colony=2&agent=col-born-2065-2189');
      await expect(chat.getByText('That person is not in this run.', { exact: true })).toBeVisible();
      await expect(chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true })).toHaveAttribute('aria-selected', 'true');
    });

    await test.step('a run and no person is the first screen', async () => {
      await page.goto('/sim?tab=chat&run=example');
      await expect(chat.getByRole('button', { name: /^Ask / })).toHaveCount(3);
      await expect(chat.getByRole('textbox', { name: /^Message to/ })).toHaveCount(0);
      await expect(chat.getByText('That person is not in this run.', { exact: true })).toHaveCount(0);
    });
  } finally {
    await context.close();
  }
});

test("a link to a run that was another browser's own says so over the example run's people, and the old name link still opens its person", async ({ browser }, info) => {
  const { context, page } = await open(browser, info, 390, 844, 'dark', `/sim?tab=chat&run=live&colony=1&agent=${ERIK}`);
  try {
    const chat = chatOf(page);
    await expect(chat.getByText('That run was live in another browser and was not saved. This is the example run.', { exact: true })).toBeVisible();
    await expect(chat.getByText('Mars Genesis, the example run. 6 turns, 2035 to 2075.', { exact: true })).toBeVisible();
    // Nobody is chosen: a person of that run is not taken for one of this run who has the same id.
    await expect(chat.getByRole('textbox', { name: /^Message to/ })).toHaveCount(0);
    await expect(chat.getByRole('button', { name: /^Ask / })).toHaveCount(3);
    await expect.poll(() => query(page).get('run')).toBe('example');
    expect(query(page).get('agent')).toBeNull();
    await page.screenshot({ path: `${PICTURES}/other-browser-390-dark.png`, animations: 'disabled' });

    // The link Visualization's person card wrote before people had ids in the address.
    await page.goto('/sim?tab=chat#chat=Erik%20Lindqvist');
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
    await expect.poll(() => query(page).get('agent')).toBe(ERIK);
    expect(new URL(page.url()).hash).toBe('');
  } finally {
    await context.close();
  }
});

test("a saved run's address keeps the run's own name, and leaving Chat takes the three values out", async ({ browser, request }, info) => {
  const listed = await request.get(`${BASE}/sessions`);
  const { sessions } = await listed.json() as { sessions: Array<{ id: string }> };
  const saved = sessions[0].id;
  const { context, page } = await open(browser, info, 1440, 900, 'light', `/sim?replay=${encodeURIComponent(saved)}&tab=chat`);
  try {
    const chat = chatOf(page);
    await person(page, /^Erik Lindqvist,/).click();
    await expect.poll(() => query(page).get('agent')).toBe(ERIK);
    expect(query(page).get('replay')).toBe(saved);
    expect(query(page).get('colony')).toBe('1');
    // A saved run is named by the address it was opened from, never as the example.
    expect(query(page).get('run')).toBeNull();

    await page.reload();
    await expect(heading(page, 'Erik Lindqvist')).toBeVisible();
    await expect(chat.getByText('Mars Genesis. 6 turns, 2035 to 2075.', { exact: true })).toBeVisible();

    await test.step('the example run, asked for by its address, is shown over the run on screen, with the way back', async () => {
      await page.goto(`/sim?replay=${encodeURIComponent(saved)}&tab=chat&run=example&colony=1&agent=col-dr-yuki-tanaka`);
      await expect(heading(page, 'Dr. Yuki Tanaka')).toBeVisible();
      await expect(chat.getByText('Mars Genesis, the example run. 6 turns, 2035 to 2075.', { exact: true })).toBeVisible();
      await chat.getByRole('button', { name: 'Talk with the people of the run on screen', exact: true }).click();
      await expect(chat.getByText('Mars Genesis. 6 turns, 2035 to 2075.', { exact: true })).toBeVisible();
      await expect(chat.getByRole('button', { name: 'Talk with the people of the run on screen', exact: true })).toHaveCount(0);
      await expect.poll(() => query(page).get('run')).toBeNull();
      expect(query(page).get('agent')).toBeNull();
    });

    await person(page, /^Erik Lindqvist,/).click();
    await expect.poll(() => query(page).get('agent')).toBe(ERIK);
    // Leaving for Watch through a turn's link takes the person out of the address.
    await chat.getByRole('button', { name: /^Turn 2, / }).click();
    await chat.getByRole('link', { name: 'Open turn 2 on Watch', exact: true }).click();
    await expect(page).toHaveURL(/[?&]tab=sim(&|$)/);
    expect(query(page).get('agent')).toBeNull();
    expect(query(page).get('colony')).toBeNull();
    expect(query(page).get('replay')).toBe(saved);
  } finally {
    await context.close();
  }
});
