/**
 * Talking with a run's people in place, on Watch and Visualization (issue
 * #728).
 *
 * The Talk key, in Watch's play bar and in Visualization's row of keys, opens
 * the Chat panel beside the colonies: the header's marked tab, the address and
 * the turn stay as they were, and the run plays on. A person's card opens it
 * on that person. Its x and Escape close it, with focus back on what opened
 * it; opened again it holds the same conversation, and so does the Chat page
 * that Open in Chat goes on to.
 *
 * The server is the Chat specs' own (tests-e2e/support/chat-example-server.ts):
 * its one saved run is a pair of six turns, and its agent calls no model. The
 * larger run is one of the stored cohorts (tests-e2e/support/cohort-replay-server.ts).
 *
 * Pictures go to test-pictures/chat-beside/.
 */
import { test, expect, type Browser, type Locator, type Page, type Request, type TestInfo } from '@playwright/test';
import { openTab } from '../support/frame.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The saved run is asked on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
const COHORTS = 'http://127.0.0.1:3471';
const PICTURES = 'test-pictures/chat-beside';
const TALK = 'Talk with the people of this run';
const LOOKS = ['dark', 'light'] as const;
type Look = (typeof LOOKS)[number];
interface Size { width: number; height: number }
const WIDE: Size = { width: 1440, height: 900 };
const PHONE: Size = { width: 390, height: 844 };
/** The panel's width beside the run from 1,100 px, and over it from 600 px. */
const BESIDE = 400;
const OVER = 380;
/** The inset the page frame gives the header's row at 1,440 px, where the run's rows start. */
const ROW_START = 120;

interface Opened { size?: Size; look?: Look; motion?: 'reduce' | 'no-preference'; touch?: boolean; base?: string }

let addresses = 0;
/** A page of its own at one size and look, with the requests it sends to /chat. */
async function open(browser: Browser, info: TestInfo, path: string, { size = WIDE, look = 'dark', motion = 'reduce', touch = false, base = BASE }: Opened = {}) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: base,
    viewport: size,
    reducedMotion: motion,
    hasTouch: touch,
    isMobile: touch,
    extraHTTPHeaders: { 'x-real-ip': `198.51.112.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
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

type Reader = { get: (url: string) => Promise<{ json: () => Promise<unknown> }> };
async function savedRun(request: Reader): Promise<string> {
  const { sessions } = await (await request.get(`${BASE}/sessions`)).json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  return encodeURIComponent(sessions[0].id);
}

const watch = (page: Page) => page.locator('#tabpanel-sim');
const viz = (page: Page) => page.locator('#tabpanel-viz');
/** The panel's place in the page, and the panel by its name. */
const place = (page: Page) => page.locator('#tabpanel-chat');
const chat = (page: Page) => page.getByRole('region', { name: TALK, exact: true });
const talkKey = (tab: Locator) => tab.getByRole('button', { name: TALK, exact: true });
const closeKey = (page: Page) => chat(page).getByRole('button', { name: 'Close the conversation', exact: true });
const people = (page: Page) => chat(page).getByRole('listbox', { name: "People of Aria Chen's colony", exact: true });
const person = (page: Page, name: string) => chat(page).getByRole('option', { name: new RegExp(`^${name},`) });
const messageTo = (page: Page, first: string) => chat(page).getByRole('textbox', { name: `Message to ${first}`, exact: true });
const runLine = (page: Page) => page.getByRole('slider', { name: 'Run line' });
const onTurn = (page: Page, turn: number) => expect(runLine(page)).toHaveAttribute('aria-valuetext', `Turn ${turn} of 6 on screen`, { timeout: 30_000 });
const field = (page: Page, colony: 1 | 2) => watch(page).locator(`[data-testid="watch-grid-panel"][data-place="${colony}"] [data-testid^="living-colony-field-"]`);
const card = (page: Page, name: string) => page.getByRole('dialog', { name: `${name} drilldown`, exact: true });
/** The stub's answer to a question: it says the question back. */
const answerTo = (page: Page, question: string) => chat(page).getByRole('log').getByText(`You asked: ${question}`);
/** A turn's link to Watch, under the latest answer. */
const turnLink = (page: Page) => chat(page).getByRole('link', { name: /^Open turn \d on Watch$/ }).last();

/** The tab the header marks, in its row and in its menu alike. */
const markedTab = (page: Page) => page.locator('#root').getByRole('banner').locator('[data-tab][aria-current="page"]')
  .evaluateAll(links => [...new Set(links.map(link => link.getAttribute('data-tab')))]);

const boxOf = async (part: Locator) => {
  const box = await part.boundingBox();
  expect(box, 'the part is drawn').not.toBeNull();
  return box!;
};

/** Nothing scrolls sideways: not the page, and not the panel, which scrolls up and down alone. */
async function expectNoSideways(page: Page, where: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${where}: the page`).toBeLessThanOrEqual(0);
  const wide = await place(page).evaluate(panel => [panel, ...panel.querySelectorAll<HTMLElement>('*')]
    .filter(part => part.scrollWidth > part.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(part).overflowX) && part.clientWidth > 0)
    .map(part => `${part.className}: ${part.scrollWidth} in ${part.clientWidth}`));
  expect(wide, `${where}: the panel's own scrollers`).toEqual([]);
}

/** Asks the chosen person a question by the keyboard, and waits for the stub's answer, which repeats it. */
async function ask(page: Page, first: string, question: string) {
  await messageTo(page, first).fill(question);
  await messageTo(page, first).press('Enter');
  await expect(answerTo(page, question)).toBeVisible();
}

/** Presses a person where their ring stands on a colony's field. */
async function pressPerson(page: Page, colony: 1 | 2, id: string, touch = false) {
  const ring = field(page, colony).locator(`[data-person="${id}"]`);
  await expect(ring).toBeAttached();
  await field(page, colony).evaluate((box, y) => {
    const scroller = box.closest<HTMLElement>('[data-watch-body]');
    const top = box.getBoundingClientRect().top + y;
    if (scroller && (top < 160 || top > window.innerHeight - 160)) scroller.scrollTop += top - window.innerHeight / 2;
  }, Number(await ring.getAttribute('data-ring-y')));
  const box = await boxOf(field(page, colony));
  const at = { x: box.x + Number(await ring.getAttribute('data-ring-x')), y: box.y + Number(await ring.getAttribute('data-ring-y')) };
  if (touch) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
}

const picture = (page: Page, name: string) => page.screenshot({ path: `${PICTURES}/${name}.png`, animations: 'disabled' });

for (const look of LOOKS) {
  for (const size of [WIDE, PHONE]) {
    const phone = size.width < 600;
    test(`on Watch, Talk opens the conversation in place, and it is there when it opens again, ${size.width} px, ${look}`, async ({ browser, request }, info) => {
      test.setTimeout(90_000);
      const { context, page, chats } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`, { size, look });
      try {
        await onTurn(page, 3);
        const talk = talkKey(watch(page));
        await expect(talk).toHaveAttribute('aria-expanded', 'false');
        await expect(talk).toHaveAttribute('aria-controls', 'tabpanel-chat');
        if (!phone) await expect(watch(page).getByRole('region', { name: 'Trace', exact: true })).toBeVisible();
        const [address, title] = [page.url(), await page.title()];
        const wideField = phone ? null : await boxOf(field(page, 1));
        await expect.poll(() => markedTab(page)).toEqual(['sim']);

        /** The run as it was before the press: its tab, its address, its title and its turn. */
        const asItWas = async (when: string) => {
          expect(page.url(), `${when}: the address`).toBe(address);
          expect(await page.title(), `${when}: the title`).toBe(title);
          expect(await markedTab(page), `${when}: the marked tab`).toEqual(['sim']);
          await onTurn(page, 3);
        };

        await test.step('the panel stands beside the colonies, on its people, with the run as it was', async () => {
          await talk.click();
          await expect(chat(page)).toBeVisible();
          await expect(place(page)).toHaveAttribute('data-chat-place', 'beside');
          await expect(people(page)).toBeFocused();
          // It opens at its head, with the title, the two keys and the people to start with in view.
          await expect(chat(page).getByRole('heading', { name: TALK, exact: true })).toBeInViewport({ ratio: 0.99 });
          await expect(chat(page).getByRole('button', { name: 'Open in Chat', exact: true })).toBeInViewport({ ratio: 0.99 });
          await expect(closeKey(page)).toBeInViewport({ ratio: 0.99 });
          await expect(chat(page).getByRole('button', { name: /^Ask / })).toHaveCount(3);
          await expect(chat(page).getByRole('tab', { name: "Aria Chen's colony, 53 people", exact: true })).toHaveAttribute('aria-selected', 'true');
          await asItWas('open');
          await expectNoSideways(page, 'open');

          const panel = await boxOf(place(page));
          const main = await boxOf(page.locator('#main-content'));
          expect(Math.abs(panel.y - main.y), 'it starts with the run').toBeLessThanOrEqual(1);
          expect(Math.abs(panel.y + panel.height - main.y - main.height), 'it ends with the run').toBeLessThanOrEqual(1);
          // The header and the run's status line stay in view round it.
          await expect(page.locator('#root').getByRole('banner')).toBeInViewport();
          await expect(page.getByRole('status', { name: /^Simulation status/ })).toBeInViewport();
          if (phone) {
            expect([panel.x, panel.width], 'it covers the run whole').toEqual([0, size.width]);
            await expect(watch(page), 'no key reaches the run under it').toHaveAttribute('inert', '');
          } else {
            await expect(talk).toHaveAttribute('aria-expanded', 'true');
            expect([panel.x, panel.width], 'it stands at the window\'s side').toEqual([size.width - BESIDE, BESIDE]);
            // The trace gives its column up: each field is as wide as it was, and nothing stands over it.
            await expect(watch(page).getByRole('region', { name: 'Trace', exact: true })).toBeHidden();
            const [first, second, bar] = [await boxOf(field(page, 1)), await boxOf(field(page, 2)), await boxOf(watch(page).locator('[data-run-bar]'))];
            expect(Math.abs(first.x - ROW_START), 'the first field starts at the header row').toBeLessThanOrEqual(1);
            expect(first.width, 'the fields keep their width').toBeGreaterThanOrEqual(wideField!.width - 1);
            expect(Math.abs(first.width - second.width)).toBeLessThanOrEqual(1);
            expect(second.x + second.width, 'the second field ends before the panel').toBeLessThanOrEqual(panel.x - 16);
            expect(Math.abs(bar.x + bar.width - second.x - second.width), 'the play bar ends with the fields').toBeLessThanOrEqual(1);
            await expect(page.getByRole('heading', { name: 'Turn 3 of 6, Year 2051' }).first()).toBeInViewport();
          }
        });
        await picture(page, `watch-people-${size.width}-${look}`);

        await test.step('a person is chosen and answers in the panel', async () => {
          await person(page, 'Erik Lindqvist').click();
          await expect(messageTo(page, 'Erik')).toBeFocused();
          await expect(chat(page).getByText(/ · Aria Chen's colony · Simulated person$/)).toBeVisible();
          await ask(page, 'Erik', 'What happened at turn 2?');
          expect(chats).toHaveLength(1);
          // The events it drew on open under the answer, and its words stay in view over them.
          await expect(chat(page).getByRole('button', { name: /^Drew on \d+ events?$/ })).toHaveAttribute('aria-expanded', 'true');
          await expect(chat(page).getByRole('log').getByText('What happened at turn 2?', { exact: true })).toBeInViewport({ ratio: 0.99 });
          await expect(answerTo(page, 'What happened at turn 2?')).toBeInViewport();
          await asItWas('after a question');
          await expectNoSideways(page, 'in a conversation');
          // The head is one row: the way back to the people, the name, More and the x.
          const row = [
            chat(page).getByRole('button', { name: 'People', exact: true }), chat(page).getByRole('heading', { name: 'Erik Lindqvist', exact: true }),
            chat(page).getByRole('button', { name: 'More', exact: true }), closeKey(page),
          ];
          const middles = await Promise.all(row.map(async part => { const box = await boxOf(part); return box.y + box.height / 2; }));
          expect(Math.max(...middles) - Math.min(...middles), 'the conversation\'s head is one row').toBeLessThanOrEqual(3);
        });
        await picture(page, `watch-conversation-${size.width}-${look}`);

        await test.step('Escape closes it, and focus is back on the key', async () => {
          await page.keyboard.press('Escape');
          await expect(chat(page)).toBeHidden();
          await expect(talk).toBeFocused();
          await expect(talk).toHaveAttribute('aria-expanded', 'false');
          await asItWas('closed');
          if (!phone) {
            await expect(watch(page).getByRole('region', { name: 'Trace', exact: true })).toBeVisible();
            const back = await boxOf(field(page, 1));
            expect(Math.abs(back.x - wideField!.x) + Math.abs(back.width - wideField!.width), 'the field stands as it stood').toBeLessThanOrEqual(1);
          }
        });

        await test.step('it opens again on the same conversation, and its x closes it', async () => {
          await talk.click();
          await expect(chat(page).getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
          await expect(answerTo(page, 'What happened at turn 2?'), 'the newest answer is in view').toBeInViewport();
          await expect(messageTo(page, 'Erik')).toBeFocused();
          expect(chats).toHaveLength(1);
          await closeKey(page).click();
          await expect(chat(page)).toBeHidden();
          await expect(talk).toBeFocused();
          await asItWas('closed again');
        });
      } finally {
        await context.close();
      }
    });
  }
}

for (const size of [WIDE, PHONE]) {
  const phone = size.width < 600;
  test(`Open in Chat goes on to the Chat page with the same person and the same conversation, ${size.width} px`, async ({ browser, request }, info) => {
    const { context, page, chats } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`, { size });
    try {
      await onTurn(page, 3);
      await talkKey(watch(page)).click();
      await person(page, 'Erik Lindqvist').click();
      await ask(page, 'Erik', 'What happened at turn 2?');

      await chat(page).getByRole('button', { name: 'More', exact: true }).click();
      const sheet = chat(page).getByRole('dialog', { name: 'The conversation with Erik Lindqvist', exact: true });
      await expect(sheet.getByRole('button').first()).toHaveText('Open in Chat');
      await picture(page, `watch-more-${size.width}-dark`);
      await sheet.getByRole('button', { name: 'Open in Chat', exact: true }).click();

      await expect(place(page)).toHaveAttribute('data-chat-place', 'page');
      const at = new URL(page.url()).searchParams;
      expect([at.get('tab'), at.get('colony'), at.get('agent')]).toEqual(['chat', '1', 'col-erik-lindqvist']);
      await expect(page).toHaveTitle('Erik Lindqvist, Chat, Paracosm');
      await expect(answerTo(page, 'What happened at turn 2?')).toBeVisible();
      await expect(messageTo(page, 'Erik')).toBeFocused();
      expect(chats, 'the question was sent once').toHaveLength(1);
      await expect(closeKey(page)).toHaveCount(0);
      if (!phone) {
        // The page is the page: the people column and the person's turns stand beside the messages.
        expect((await boxOf(chat(page).getByRole('region', { name: 'People', exact: true }))).width).toBe(340);
        await expect(chat(page).getByRole('complementary', { name: 'What Erik lived through', exact: true })).toBeVisible();
      }
      await ask(page, 'Erik', 'And at turn 4?');

      // Back on Watch by its tab, the panel is there again with what was said since.
      await openTab(page, 'sim');
      await expect(place(page)).toHaveAttribute('data-chat-place', 'beside');
      await expect(answerTo(page, 'And at turn 4?')).toBeVisible();
      await onTurn(page, 3);
    } finally {
      await context.close();
    }
  });
}

test('a tab in between hides the panel and coming back shows it, Visualization keeps it, and another run closes it', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`);
  try {
    await onTurn(page, 3);
    await talkKey(watch(page)).click();
    await person(page, 'Erik Lindqvist').click();
    await ask(page, 'Erik', 'What happened at turn 2?');
    const said = answerTo(page, 'What happened at turn 2?');

    await openTab(page, 'viz');
    await expect(talkKey(viz(page))).toHaveAttribute('aria-expanded', 'true');
    await expect(said).toBeVisible();
    await expect(place(page)).toHaveAttribute('data-chat-place', 'beside');

    await openTab(page, 'reports');
    await expect(chat(page)).toBeHidden();
    await openTab(page, 'sim');
    await expect(said).toBeVisible();
    // The press was on the tab: the panel shows again and takes no focus.
    await expect(messageTo(page, 'Erik')).not.toBeFocused();
    await onTurn(page, 3);

    // The run leaves the page, and with it the panel; the same run opened again is another run on screen.
    await page.getByRole('button', { name: 'Leave the replay', exact: true }).click();
    await expect(chat(page)).toBeHidden();
    await expect(page.locator('[data-talk-key]')).toHaveCount(0);
    await page.goBack();
    await expect(talkKey(watch(page))).toHaveAttribute('aria-expanded', 'false', { timeout: 30_000 });
    await expect(chat(page)).toBeHidden();
  } finally {
    await context.close();
  }
});

for (const { size, look } of [{ size: WIDE, look: 'dark' }, { size: WIDE, look: 'light' }, { size: PHONE, look: 'dark' }] as const) {
  const phone = size.width < 600;
  test(`a person's card on the grid opens the conversation on that person, ${size.width} px, ${look}`, async ({ browser, request }, info) => {
    test.setTimeout(90_000);
    const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`, { size, look, touch: phone });
    try {
      await onTurn(page, 3);
      const erik = card(page, 'Erik Lindqvist');
      const link = erik.getByRole('link', { name: /^Talk with Erik Lindqvist\b/ });

      await test.step('Talk with Erik opens it with him chosen, and his card gives its place up', async () => {
        await pressPerson(page, 1, 'col-erik-lindqvist', phone);
        await expect(erik).toBeVisible();
        // The link's address is the Chat page's, for a new tab.
        await expect(link).toHaveAttribute('href', /[?&]tab=chat(&|$)/);
        await expect(link).toHaveAttribute('href', /[?&]agent=col-erik-lindqvist(&|$)/);
        const address = page.url();
        if (phone) await link.tap();
        else await link.click();
        await expect(chat(page).getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
        await expect(chat(page).getByText(/ · Aria Chen's colony · Simulated person$/)).toBeVisible();
        await expect(messageTo(page, 'Erik')).toBeFocused();
        expect(page.url(), 'the address stays the run\'s').toBe(address);
        expect(await markedTab(page)).toEqual(['sim']);
        await onTurn(page, 3);
        await expect(erik, 'his card stands aside').toBeHidden();
        await expectNoSideways(page, 'on a person');
        await picture(page, `watch-from-card-${size.width}-${look}`);
      });

      await test.step('Escape brings his card back, with focus on its key', async () => {
        await page.keyboard.press('Escape');
        await expect(chat(page)).toBeHidden();
        await expect(erik).toBeVisible();
        await expect(link).toBeFocused();
      });

      // A phone's card lies over the play keys, the Talk key among them: its own key is the way in there.
      if (!phone) {
        await test.step('a press on the Talk key puts his card away too, and it is back as the panel closes', async () => {
          await talkKey(watch(page)).click();
          await expect(chat(page)).toBeVisible();
          await expect(erik).toBeHidden();
          await page.keyboard.press('Escape');
          await expect(chat(page)).toBeHidden();
          await expect(erik).toBeVisible();
        });

        await test.step('while it is open a person pressed on the grid shows their card over the fields, and is a key press from the panel', async () => {
          await link.press('Enter');
          await expect(messageTo(page, 'Erik')).toBeFocused();
          await pressPerson(page, 1, 'col-dr-yuki-tanaka');
          const yuki = card(page, 'Dr. Yuki Tanaka');
          await expect(yuki).toBeVisible();
          const [cardBox, panel, second] = [await boxOf(yuki), await boxOf(place(page)), await boxOf(field(page, 2))];
          expect(cardBox.x + cardBox.width, 'the card ends before the panel').toBeLessThanOrEqual(panel.x);
          expect(cardBox.x, 'it stands over the second colony, not the first').toBeGreaterThanOrEqual(second.x - 1);
          await picture(page, `watch-card-beside-${size.width}-${look}`);
          // A press in the conversation is no press outside the card, and moves no focus to the grid.
          await chat(page).getByRole('heading', { name: 'Erik Lindqvist', exact: true }).click();
          await expect(yuki).toBeVisible();
          expect(await page.evaluate(() => document.activeElement?.closest('#tabpanel-sim') === null)).toBe(true);
          await yuki.getByRole('link', { name: /^Talk with Dr\. Yuki Tanaka\b/ }).click();
          await expect(chat(page).getByRole('heading', { name: 'Dr. Yuki Tanaka', exact: true })).toBeVisible();
          await expect(messageTo(page, 'Yuki')).toBeFocused();
          await expect(yuki).toBeHidden();
        });
      }
    } finally {
      await context.close();
    }
  });
}

for (const look of LOOKS) {
  for (const size of [WIDE, PHONE]) {
    const phone = size.width < 600;
    test(`on Visualization, Talk opens the conversation in place, ${size.width} px, ${look}`, async ({ browser, request }, info) => {
      test.setTimeout(90_000);
      const { context, page, chats } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=viz&watchTurn=3`, { size, look });
      try {
        const talk = talkKey(viz(page));
        await expect(talk).toBeVisible({ timeout: 30_000 });
        await expect(viz(page).getByText(/Turn 3 of 6/).first()).toBeVisible();
        const address = page.url();
        await talk.click();
        await expect(people(page)).toBeFocused();
        if (!phone) await expect(talk).toHaveAttribute('aria-expanded', 'true');
        expect(page.url()).toBe(address);
        expect(await markedTab(page)).toEqual(['viz']);
        await expectNoSideways(page, 'open');
        const panel = await boxOf(place(page));
        expect([panel.x, panel.width]).toEqual(phone ? [0, size.width] : [size.width - BESIDE, BESIDE]);
        if (!phone) {
          const fields = viz(page).locator('[data-testid^="living-colony-field-"]');
          const [first, second] = [await boxOf(fields.nth(0)), await boxOf(fields.nth(1))];
          expect(Math.abs(first.x - ROW_START), 'the first field starts at the header row').toBeLessThanOrEqual(1);
          expect(Math.abs(first.width - second.width)).toBeLessThanOrEqual(1);
          expect(first.width, 'each field keeps a field\'s width').toBeGreaterThanOrEqual(420);
          expect(second.x + second.width).toBeLessThanOrEqual(panel.x - 16);
        }
        await picture(page, `viz-people-${size.width}-${look}`);

        await person(page, 'Erik Lindqvist').click();
        await ask(page, 'Erik', 'What happened at turn 2?');
        expect(chats).toHaveLength(1);
        expect(page.url()).toBe(address);
        await picture(page, `viz-conversation-${size.width}-${look}`);
        await page.keyboard.press('Escape');
        await expect(chat(page)).toBeHidden();
        await expect(talk).toBeFocused();
        await expect(viz(page).getByText(/Turn 3 of 6/).first()).toBeVisible();
        await talk.click();
        await expect(answerTo(page, 'What happened at turn 2?')).toBeVisible();
      } finally {
        await context.close();
      }
    });
  }
}

test('keys pressed in the panel move nothing on Visualization, and the panel closes after what is open in it', async ({ browser, request }, info) => {
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=viz&watchTurn=3`);
  try {
    await expect(talkKey(viz(page))).toBeVisible({ timeout: 30_000 });
    await talkKey(viz(page)).click();
    await expect(people(page)).toBeFocused();
    const living = viz(page).getByRole('tab', { name: 'Living', exact: true });
    for (const key of ['3', 'ArrowLeft', 'd']) await page.keyboard.press(key);
    await expect(living, 'the view stays').toHaveAttribute('aria-selected', 'true');
    await expect(viz(page).getByText(/Turn 3 of 6/).first(), 'the turn stays').toBeVisible();
    await expect(viz(page).getByRole('button', { name: 'Show A-vs-B diff overlay (D)', exact: true })).toBeVisible();

    await person(page, 'Erik Lindqvist').click();
    await ask(page, 'Erik', 'What happened at turn 2?');
    // More's sheet, Clear's question, the menu under an answer and the choice of someone else each take their own Escape.
    await chat(page).getByRole('button', { name: 'More', exact: true }).click();
    const sheet = chat(page).getByRole('dialog', { name: 'The conversation with Erik Lindqvist', exact: true });
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await chat(page).getByRole('button', { name: 'More', exact: true }).click();
    await sheet.getByRole('button', { name: 'Clear', exact: true }).click();
    const clear = chat(page).getByRole('group', { name: 'Clear this conversation with Erik?', exact: true });
    await expect(clear).toBeVisible();
    await expect(closeKey(page)).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(clear).toBeHidden();
    await chat(page).getByRole('button', { name: 'Ask the same…', exact: true }).click();
    await expect(chat(page).getByRole('menu', { name: 'Ask the same…' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(chat(page).getByRole('menu', { name: 'Ask the same…' })).toBeHidden();
    await chat(page).getByRole('button', { name: 'Ask the same…', exact: true }).click();
    await chat(page).getByRole('menuitem', { name: 'Of someone else', exact: true }).click();
    await expect(chat(page).getByText('Choose who else to ask', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(chat(page).getByText('Choose who else to ask', { exact: true })).toBeHidden();
    await expect(chat(page), 'the panel stands through each of them').toBeVisible();
    await page.keyboard.press('Escape');
    await expect(chat(page)).toBeHidden();
  } finally {
    await context.close();
  }
});

test('the run plays on while an answer writes itself out beside it', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=1&watchPlay=1`, { motion: 'no-preference' });
  try {
    await onTurn(page, 1);
    await talkKey(watch(page)).click();
    await person(page, 'Erik Lindqvist').click();
    await messageTo(page, 'Erik').fill('Tell me slowly what happened at turn 2.');
    await messageTo(page, 'Erik').press('Enter');
    // Its words arrive under his name, and the turn changes beside them.
    await expect(chat(page).getByRole('log').locator('[data-answer-writing]')).toContainText('Erik Lindqvist');
    const playing = watch(page).locator('[data-watch-play-keys]').getByRole('button', { name: 'Pause', exact: true });
    await expect(playing).toBeVisible();
    await onTurn(page, 2);
    await expect(answerTo(page, 'Tell me slowly what happened at turn 2.')).toBeVisible({ timeout: 20_000 });
    await onTurn(page, 3);
    await expect(messageTo(page, 'Erik'), 'a new turn takes no focus from the field').toBeFocused();
    await expect(playing).toBeVisible();
    await picture(page, 'watch-playing-1440-dark');
    // The panel's own link to a turn moves the run beside it.
    const turn = Number((await turnLink(page).innerText()).match(/\d/)![0]);
    await turnLink(page).click();
    await onTurn(page, turn);
    await expect(chat(page)).toBeVisible();
  } finally {
    await context.close();
  }
});

test('a long answer is read from its question, while it is written and once it is whole, and follows on where the reader is at its end', async ({ browser, request }, info) => {
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`);
  try {
    await onTurn(page, 3);
    await talkKey(watch(page)).click();
    await person(page, 'Erik Lindqvist').click();
    const log = chat(page).getByRole('log');
    /** The question once its answer is in, brought to the head of the messages with the answer's first words under it. */
    const readFrom = async (question: string) => {
      const asked = log.getByText(question, { exact: true }).last();
      await expect(asked).toBeInViewport({ ratio: 0.99 });
      await expect(answerTo(page, question).last()).toBeInViewport();
      const [top, messages] = [await boxOf(asked), await boxOf(log.locator('xpath=..'))];
      expect(top.y - messages.y, 'it stands at the head of the messages').toBeLessThanOrEqual(48);
    };
    // Every place the question stands in from the moment its answer outgrows the view.
    await log.evaluate(messages => {
      const scroller = messages.parentElement!;
      const seen: number[] = [];
      Object.assign(window, { questionTops: seen });
      new MutationObserver(() => {
        const asked = [...messages.children].filter(message => /at length/.test(message.textContent ?? ''))[0];
        if (asked && scroller.scrollHeight > scroller.clientHeight) seen.push(Math.round(asked.getBoundingClientRect().top - scroller.getBoundingClientRect().top));
      }).observe(messages, { childList: true, subtree: true, characterData: true });
    });
    const first = 'Tell me at length what happened at turn 2.';
    await ask(page, 'Erik', first);
    await expect(answerTo(page, first)).toContainText('This is line 40 of a long account.');
    await expect(chat(page).getByRole('button', { name: /^Drew on \d+ events?$/ })).toHaveAttribute('aria-expanded', 'true');
    await readFrom(first);
    const tops = await page.evaluate(() => (window as unknown as { questionTops: number[] }).questionTops);
    const head = tops.findIndex(top => top <= 48);
    expect(tops.slice(Math.max(0, head)).filter(top => top < -1), 'the question never leaves the view above it').toEqual([]);

    await test.step('the next answer is read from its own question, and so is the first one after a clear', async () => {
      const second = 'And at length, what of turn 4?';
      await ask(page, 'Erik', second);
      await expect(answerTo(page, second)).toContainText('This is line 40 of a long account.');
      await readFrom(second);
      await chat(page).getByRole('button', { name: 'More', exact: true }).click();
      await chat(page).getByRole('dialog').getByRole('button', { name: 'Clear', exact: true }).click();
      await chat(page).getByRole('group', { name: 'Clear this conversation with Erik?', exact: true }).getByRole('button', { name: 'Clear it', exact: true }).click();
      await expect(answerTo(page, second)).toHaveCount(0);
      await ask(page, 'Erik', first);
      await expect(answerTo(page, first)).toContainText('This is line 40 of a long account.');
      await readFrom(first);
    });
  } finally {
    await context.close();
  }
});

test('a phone turned upright keeps the panel over the run: no card stands over it, focus is in it, and Escape closes it', async ({ browser, request }, info) => {
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`, { size: { width: 844, height: 900 } });
  try {
    await onTurn(page, 3);
    await talkKey(watch(page)).click();
    await expect(people(page)).toBeFocused();
    // A person is read beside the panel, on the side of the run it leaves in view.
    await pressPerson(page, 1, 'col-erik-lindqvist');
    const erik = card(page, 'Erik Lindqvist');
    await expect(erik).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await place(page).evaluate(panel => panel.contains(document.activeElement)), 'focus is with the run').toBe(false);

    await page.setViewportSize(PHONE);
    await expect(watch(page)).toHaveAttribute('inert', '');
    await expect(chat(page)).toBeVisible();
    await expect(erik, 'his card waits under the panel').toBeHidden();
    await expect.poll(() => place(page).evaluate(panel => panel.contains(document.activeElement)), { message: 'focus came into the panel' }).toBe(true);
    await picture(page, 'watch-turned-upright-390-dark');
    await page.keyboard.press('Escape');
    await expect(chat(page)).toBeHidden();
    await expect(erik, 'his card is back').toBeVisible();
  } finally {
    await context.close();
  }
});

test("a turn's link leaves a phone's conversation for that turn", async ({ browser, request }, info) => {
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=5`, { size: PHONE });
  try {
    await onTurn(page, 5);
    await talkKey(watch(page)).click();
    await person(page, 'Erik Lindqvist').click();
    await ask(page, 'Erik', 'What happened at turn 2?');
    const turn = Number((await turnLink(page).innerText()).match(/\d/)![0]);
    await turnLink(page).click();
    await expect(chat(page)).toBeHidden();
    await onTurn(page, turn);
    await expect(page.locator('#watch-turn-heading')).toBeFocused();
    await talkKey(watch(page)).click();
    await expect(answerTo(page, 'What happened at turn 2?')).toBeVisible();
    // So does the link on the Chat page, where the panel was left open on Watch: the turn is in view, not the panel.
    await chat(page).getByRole('button', { name: 'More', exact: true }).click();
    await chat(page).getByRole('dialog').getByRole('button', { name: 'Open in Chat', exact: true }).click();
    await expect(place(page)).toHaveAttribute('data-chat-place', 'page');
    await turnLink(page).click();
    await expect(chat(page)).toBeHidden();
    await onTurn(page, turn);
    await expect(page.locator('#watch-turn-heading')).toBeInViewport();
  } finally {
    await context.close();
  }
});

test("Watch's focus view and the conversation give way to each other", async ({ browser, request }, info) => {
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`);
  const header = page.locator('#root').getByRole('banner');
  const keys = watch(page).locator('[data-watch-play-keys]');
  const focused = () => new URL(page.url()).searchParams.get('watchFocus');
  try {
    await onTurn(page, 3);
    await talkKey(watch(page)).click();
    await person(page, 'Erik Lindqvist').click();
    // F typed in the field is a letter, and on a key of the panel it is the panel's.
    await messageTo(page, 'Erik').press('f');
    await expect(messageTo(page, 'Erik')).toHaveValue('f');
    await closeKey(page).focus();
    await page.keyboard.press('f');
    expect(focused()).toBeNull();

    await keys.getByRole('button', { name: 'Focus', exact: true }).click();
    await expect(chat(page), 'the focus view shows the run alone').toBeHidden();
    await expect(header).toBeHidden();
    expect(focused()).toBe('1');

    await talkKey(watch(page)).click();
    await expect(chat(page)).toBeVisible();
    await expect(header, 'the conversation brings the page back').toBeVisible();
    expect(focused()).toBeNull();
    await expect(messageTo(page, 'Erik')).toHaveValue('f');
    await onTurn(page, 3);
  } finally {
    await context.close();
  }
});

/** One row: the middles of all its keys on one line. Answers where each key stands. */
async function expectOneRow(keys: Locator, where: string) {
  const boxes = await keys.evaluateAll(all => all.map(key => key.getBoundingClientRect()).filter(box => box.width > 0)
    .map(box => ({ left: box.left, right: box.right, middle: box.top + box.height / 2, width: box.width, height: box.height })));
  expect(boxes.length, `${where}: keys`).toBeGreaterThan(1);
  const middles = boxes.map(box => box.middle);
  expect(Math.max(...middles) - Math.min(...middles), `${where}: one row`).toBeLessThanOrEqual(2);
  return boxes;
}

test("the play bar and Visualization's row stay one row with the Talk key, at 320 to 1440 px, open and closed", async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const saved = await savedRun(request);
  const { context, page } = await open(browser, info, `/sim?replay=${saved}&tab=sim&watchTurn=3`);
  try {
    for (const tab of ['sim', 'viz'] as const) {
      await page.setViewportSize(WIDE);
      await page.goto(`/sim?replay=${saved}&tab=${tab}&watchTurn=3`);
      const panel = tab === 'sim' ? watch(page) : viz(page);
      const talk = talkKey(panel);
      await expect(talk).toBeVisible({ timeout: 30_000 });
      const bar = tab === 'sim' ? panel.locator('[data-watch-play-keys] button')
        : panel.getByRole('button', { name: /^(Show|Hide) (advanced|more) tools/ }).locator('xpath=..').locator('> *');
      for (const width of [320, 360, 390, 768, 1100, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(talk).toBeInViewport({ ratio: 0.99 });
        const where = `${tab} at ${width}`;
        const closed = await expectOneRow(bar, where);
        if (tab === 'sim') {
          // Back, Play, Forward, Latest, the speed, Talk and Focus.
          expect(closed, `${where}: seven keys`).toHaveLength(7);
          for (const key of closed) {
            expect(key.left, `${where}: inside the window`).toBeGreaterThanOrEqual(0);
            expect(key.right, `${where}: inside the window`).toBeLessThanOrEqual(width);
            expect(Math.min(key.width, key.height), `${where}: a key's target`).toBeGreaterThanOrEqual(44);
          }
        }
        // A phone's row has the mark alone, 44 px square; a wider one the word beside it where there is room.
        if (width < 600) expect((await boxOf(talk)).width, where).toBe(44);
        if (tab === 'viz' && width === 390) await expect(panel.getByRole('button', { name: 'Show next toolbar keys' }), 'a phone\'s keys all stand in view').toHaveCount(0);
        await expectNoSideways(page, where);
        if (width === 320 || width === 1100) await picture(page, `${tab}-row-${width}-dark`);
        if (width >= 1100) {
          await talk.click();
          await expect(chat(page)).toBeVisible();
          await expectOneRow(bar, `${where}, open`);
          if (tab === 'viz') {
            // The timeline has room for its turns, and ends with the fields.
            const timeline = panel.getByTestId('viz-timeline');
            expect((await boxOf(timeline.getByRole('list', { name: 'Turns', exact: true }))).width, `${where}, open: the turns`).toBeGreaterThanOrEqual(180);
            expect(await timeline.evaluate(row => row.scrollWidth - row.clientWidth), `${where}, open: the timeline`).toBeLessThanOrEqual(0);
          }
          await expect(talk, `${where}, open`).toBeInViewport({ ratio: 0.99 });
          await expectNoSideways(page, `${where}, open`);
          await picture(page, `${tab}-open-${width}-dark`);
          await talk.click();
          await expect(chat(page)).toBeHidden();
          await expect(talk, 'the key that closes it keeps the focus').toBeFocused();
        }
      }
    }
  } finally {
    await context.close();
  }
});

test('from 600 to 1099 px it stands over the run\'s right side, which keeps its own room', async ({ browser, request }, info) => {
  for (const { size, tab } of [{ size: { width: 768, height: 1024 }, tab: 'sim' }, { size: { width: 768, height: 1024 }, tab: 'viz' }, { size: { width: 844, height: 390 }, tab: 'viz' }, { size: { width: 320, height: 640 }, tab: 'sim' }] as const) {
    const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=${tab}&watchTurn=3`, { size });
    try {
      const where = `${tab} at ${size.width} x ${size.height}`;
      const panel = tab === 'sim' ? watch(page) : viz(page);
      await expect(talkKey(panel)).toBeVisible({ timeout: 30_000 });
      const first = panel.locator('[data-testid^="living-colony-field-"]').first();
      const before = await boxOf(first);
      await talkKey(panel).click();
      await expect(chat(page)).toBeVisible();
      const [box, header] = [await boxOf(place(page)), await boxOf(page.locator('#root').getByRole('banner'))];
      expect([box.x, box.width], where).toEqual(size.width < 600 ? [0, size.width] : [size.width - OVER, OVER]);
      expect(box.y, `${where}: under the header`).toBeGreaterThanOrEqual(header.y + header.height - 1);
      expect(box.y + box.height, `${where}: inside the window`).toBeLessThanOrEqual(size.height);
      expect((await boxOf(first)).width, `${where}: the run is laid out as it was`).toBe(before.width);
      await expectNoSideways(page, where);
      await picture(page, `${tab}-over-${size.width}x${size.height}-dark`);
      await person(page, 'Erik Lindqvist').click();
      // In a short window too the field, the x and the head of the conversation, the notice, are in view together.
      await expect(messageTo(page, 'Erik')).toBeInViewport({ ratio: 0.99 });
      await expect(closeKey(page)).toBeInViewport({ ratio: 0.99 });
      await expect(chat(page).getByRole('region', { name: 'People', exact: true })).toBeHidden();
      await expect(chat(page).getByText(/^You are talking with simulated people\./).last()).toBeInViewport({ ratio: 0.99 });
      await picture(page, `${tab}-over-conversation-${size.width}x${size.height}-dark`);
      // Scrolled to its end, a panel taller than the window keeps the way back to the people and the x.
      await chat(page).evaluate(scroller => { scroller.scrollTop = scroller.scrollHeight; });
      for (const key of [chat(page).getByRole('button', { name: 'People', exact: true }), closeKey(page)]) {
        await expect(key, `${where}: at the panel's end`).toBeInViewport({ ratio: 0.99 });
      }
      await expect(messageTo(page, 'Erik')).toBeInViewport({ ratio: 0.99 });
    } finally {
      await context.close();
    }
  }
});

test('the question field stands clear of the consent bar, as the play bar does', async ({ browser, request }, info) => {
  const { context, page } = await open(browser, info, `/sim?replay=${await savedRun(request)}&tab=sim&watchTurn=3`, { size: PHONE });
  try {
    await onTurn(page, 3);
    // This server carries no consent bar: one of its shape, by the id the page looks for.
    await page.evaluate(() => {
      const bar = document.createElement('div');
      bar.id = 'pcc';
      bar.style.cssText = 'position: fixed; inset: auto 0 0; height: 220px; z-index: 2147483000; background: #333';
      document.body.append(bar);
    });
    await talkKey(watch(page)).click();
    await person(page, 'Erik Lindqvist').click();
    await expect.poll(async () => { const box = await boxOf(messageTo(page, 'Erik')); return box.y + box.height; }).toBeLessThanOrEqual(PHONE.height - 220);
    await page.evaluate(() => document.getElementById('pcc')!.remove());
    await expect.poll(async () => { const box = await boxOf(messageTo(page, 'Erik')); return box.y + box.height; }).toBeGreaterThan(PHONE.height - 220);
  } finally {
    await context.close();
  }
});

test('a larger run has its Talk key on Watch and on Visualization, with every colony to choose from', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const { sessions } = await (await request.get(`${COHORTS}/sessions`)).json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const stored = sessions.find(session => session.scenarioName?.endsWith(' · 24 leaders'));
  expect(stored, 'the server stores a run of 24 leaders').toBeDefined();
  const { context, page } = await open(browser, info, `/sim?replay=${encodeURIComponent(stored!.id)}&tab=sim`, { base: COHORTS });
  try {
    for (const tab of ['sim', 'viz'] as const) {
      if (tab === 'viz') await page.goto(`/sim?replay=${encodeURIComponent(stored!.id)}&tab=viz`);
      const panel = tab === 'sim' ? watch(page) : viz(page);
      await talkKey(panel).click({ timeout: 30_000 });
      const picker = chat(page).getByRole('button', { name: "Aria Chen's colony, 1 of 24", exact: true });
      await expect(picker).toBeVisible();
      await expect(people(page)).toBeFocused();
      await expectNoSideways(page, `${tab}, 24 leaders`);
      await picture(page, `${tab}-24-leaders-1440-dark`);
      await picker.click();
      await chat(page).getByRole('combobox', { name: 'Find a colony…', exact: true }).fill('Dietrich');
      await page.keyboard.press('Enter');
      await expect(chat(page).getByRole('button', { name: "Dietrich Voss's colony, 2 of 24", exact: true })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(chat(page)).toBeHidden();
    }
  } finally {
    await context.close();
  }
});
