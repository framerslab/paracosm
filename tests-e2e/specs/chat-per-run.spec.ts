/**
 * Each run starts the Chat tab's threads empty.
 *
 * The Chat panel stays mounted across tab switches, and it kept its threads,
 * and the history it sends with each message, by leader and name and never
 * by run. A second run of the same scenario holds the same leaders and the
 * same people, so the first run's exchange showed under the second run's
 * person and went to /chat as that person's history (issue #212).
 *
 * The stream is served from here, as a pair run of Mars Genesis, and ends
 * after each replay, so the page reconnects and is handed the run again, as a
 * dropped connection is. The second run is the same scenario, the same
 * leaders and the same person under a new run key. A live run is asked by
 * its key. A run restored from the page's history is a run of its own too,
 * and the server holds it under no name: its people are listed, and a
 * question to them is kept and never sent, least of all to another run. A
 * saved session replay lists its own people, asks them by the saved run's
 * id and keeps conversations of its own. /chat is answered here, so no
 * model is called.
 *
 * The streams here hold a person's reactions and no snapshot, so the list
 * is the people who reacted, as it is for a run that captured none.
 */
import { test, expect, type Page, type Request } from '@playwright/test';
import { withoutBootAnswers } from '../support/boot-answers.js';
import { openTab } from '../support/frame.js';
import { keptRows, pressWatch } from '../support/library.js';
import { frameCount, openHeldFeed } from '../support/held-feed.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stream is served from the test against a local server.');
test.use({ baseURL: 'http://127.0.0.1:3458' });

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const leaders = [
  { name: 'Aria Chen', archetype: 'The Visionary' },
  { name: 'Dietrich Voss', archetype: 'The Engineer' },
];
const PERSON = 'Mira Okafor';
const MARS = { id: 'mars-genesis', name: 'Mars Genesis' };

/**
 * The events of one pair run whose turn has ended, with one person reacting
 * under each leader, as the page holds them: status frames as `status`
 * events with no leader, the rest as the stream's `sim` events.
 */
function runEvents(mood: string, turn = 1) {
  return [
    { type: 'status', leader: '', data: { phase: 'starting', maxTurns: 3, customEvents: [] } },
    { type: 'status', leader: '', data: { phase: 'parallel', actors: leaders } },
    ...leaders.flatMap(leader => [
      {
        type: 'turn_start',
        leader: leader.name,
        data: { turn, time: 2034 + turn, title: 'Dust storm over the landing site', category: 'environmental', crisis: '', births: 0, deaths: 0, metrics: {} },
      },
      {
        type: 'agent_reactions',
        leader: leader.name,
        data: {
          turn,
          time: 2034 + turn,
          reactions: [{
            name: PERSON, role: 'Engineer', department: 'engineering', mood, age: 34,
            marsborn: false, agentId: 'mira-okafor', memory: null,
          }],
        },
      },
    ]),
  ];
}

/**
 * The frames of one pair run as the stream sends them once the run starts:
 * its active_scenario event, the two status frames, then each colony's turn
 * start and reactions.
 */
function runFrames(runKey: string, mood: string, scenario = MARS): string[] {
  return [
    sse('active_scenario', { ...scenario, runKey, forkedFrom: null }),
    ...runEvents(mood).map(e => (e.type === 'status' ? sse('status', e.data) : sse('sim', e))),
  ];
}

/**
 * One pair run on the stream, opened by its active_scenario event.
 *
 * @param ended Whether the run has ended, as a saved run has: the stream then carries its `complete` frame.
 */
function runStream(runKey: string, mood: string, scenario = MARS, ended = false): string {
  return [
    sse('connected', {}),
    ...runFrames(runKey, mood, scenario),
    ...(ended ? [sse('complete', { timestamp: '2026-12-01T10:00:00.000Z' })] : []),
    sse('replay_done', {}),
  ].join('');
}

/**
 * One run of three colonies (or as many as asked) on the stream, two turns
 * long, with the person reacting in the first colony at both turns. The run
 * is live: it has no `complete` frame.
 */
function cohortStream(runKey: string, colonies = 3): string {
  const cohort = [
    ...leaders,
    { name: 'Kaya Mendes', archetype: 'The Steward' },
    ...Array.from({ length: Math.max(0, colonies - 3) }, (_, index) => ({ name: `Leader ${index + 4}`, archetype: 'The Steward' })),
  ];
  const titles = ['Dust storm over the landing site', 'The water ration is cut'];
  const events = [
    { type: 'status', leader: '', data: { phase: 'starting', maxTurns: 3, customEvents: [] } },
    { type: 'status', leader: '', data: { phase: 'parallel', actors: cohort } },
    ...[1, 2].flatMap(turn => cohort.flatMap(leader => [
      {
        type: 'turn_start',
        leader: leader.name,
        data: { turn, time: 2034 + turn, title: titles[turn - 1], category: 'environmental', crisis: '', births: 0, deaths: 0, metrics: {} },
      },
      ...(leader.name === cohort[0].name ? [{
        type: 'agent_reactions',
        leader: leader.name,
        data: {
          turn,
          time: 2034 + turn,
          reactions: [{
            name: PERSON, role: 'Engineer', department: 'engineering', mood: 'steady', age: 34,
            marsborn: false, agentId: 'mira-okafor', memory: null,
          }],
        },
      }] : []),
    ])),
  ];
  return [
    sse('connected', {}),
    sse('active_scenario', { ...MARS, runKey, forkedFrom: null }),
    ...events.map(e => (e.type === 'status' ? sse('status', e.data) : sse('sim', e))),
    sse('replay_done', {}),
  ].join('');
}

/** A feed that holds no run: the page connects, is handed nothing, and the stream ends. */
const NO_RUN_STREAM = [sse('connected', {}), sse('replay_done', {})].join('');

/** Answers each /chat POST here and keeps its request. */
async function answerChat(page: Page): Promise<Request[]> {
  const chatRequests: Request[] = [];
  await page.route('**/chat', route => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    chatRequests.push(request);
    return route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: `Reply ${chatRequests.length} from the colony.`, colonist: PERSON }),
    });
  });
  return chatRequests;
}

const chat = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const person = (page: Page) => chat(page).getByRole('option', { name: new RegExp(`^${PERSON}, Engineer`) });
const thread = (page: Page) => chat(page).getByRole('log', { name: new RegExp(`^Conversation with ${PERSON} in `) });
const input = (page: Page) => chat(page).getByRole('textbox', { name: 'Message to Mira', exact: true });
/** The line a person's conversation opens under: who they are, and under which leader they lived. */
const headLine = (page: Page, leader = leaders[0].name) =>
  chat(page).getByText(`Engineer, Engineering · ${leader}'s colony · Simulated person`, { exact: true });

/** The sentence over the people of the example run, which stands in while the page holds no run. */
const exampleLine = (page: Page) => chat(page).getByText(/^This is the example run, the one the home page plays\./);
/** One parameter of the page's address. */
const inAddress = (page: Page, name: string) => new URL(page.url()).searchParams.get(name);
/** Whether the page is a phone's width, where a chosen person's conversation is the whole screen. */
const onPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 600;
/**
 * Waits for the feed the test holds open to have answered the page: the
 * example run stands in before it does, so a frame sent earlier has no
 * connection to go to.
 */
const feedAnswered = (page: Page) => expect.poll(() => frameCount(page, 'replay_done')).toBe(1);
/** Two frames of the page, so what the feed just handed it is drawn. */
const drawn = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
const BEFORE_TURN_ONE = "Turn 1 is running. This run's people answer here when it ends.";

const FIRST_MESSAGE = 'What did the dust storm do to the habitat?';
const NO_SUCH_RUN = "The server has let this run go, so its people cannot answer. Start a new run, or talk with the example run's people.";

/** Opens the person's thread and sends the first message, which the test answers. */
async function chatOnce(page: Page, chatRequests: Request[]) {
  await person(page).click();
  await expect(headLine(page)).toBeVisible();
  await input(page).fill(FIRST_MESSAGE);
  await input(page).press('Enter');
  await expect(thread(page).getByText('Reply 1 from the colony.')).toBeVisible();
  expect(chatRequests).toHaveLength(1);
  expect(chatRequests[0].postDataJSON().history).toEqual([{ role: 'user', content: FIRST_MESSAGE }]);
}

/** Asks the person of a run the server holds under no name: the question is kept in the field and nothing is sent. */
async function askUnsent(page: Page, chatRequests: Request[], question: string) {
  await person(page).click();
  await expect(headLine(page)).toBeVisible();
  await expect(chat(page).getByText(NO_SUCH_RUN, { exact: true })).toHaveCount(0);
  await expect(input(page)).toHaveValue('');
  await input(page).fill(question);
  await input(page).press('Enter');
  await expect(chat(page).getByText(NO_SUCH_RUN, { exact: true })).toBeVisible();
  await expect(input(page)).toHaveValue(question);
  expect(chatRequests).toHaveLength(0);
}

/** The person's thread holds no message, and the next message goes to /chat with no earlier turn. */
async function expectFreshThread(page: Page, chatRequests: Request[]) {
  await person(page).click();
  await expect(headLine(page)).toBeVisible();
  await expect(thread(page).getByText(FIRST_MESSAGE)).toHaveCount(0);
  await expect(thread(page).getByText('Reply 1 from the colony.')).toHaveCount(0);

  await input(page).fill('How is the colony now?');
  await input(page).press('Enter');
  await expect(thread(page).getByText('Reply 2 from the colony.')).toBeVisible();
  expect(chatRequests).toHaveLength(2);
  expect(chatRequests[1].postDataJSON().history).toEqual([
    { role: 'user', content: 'How is the colony now?' },
  ]);
}

// Chat can open before the page knows of the visitor's live run: the feed has
// not answered yet, or the run starts later, from another tab, and arrives on
// the feed the page holds open. The example run's people stand in until then,
// and the address names them.
for (const { when, held } of [
  { when: "the page's feed answers after Chat has opened", held: true },
  { when: 'the run starts while Chat is open', held: false },
]) {
  test(`the visitor's live run takes the place of the example run that stood in: ${when}`, async ({ page }) => {
    let arrive = () => {};
    let close = () => {};
    if (held) {
      // The feed's first answer waits for the run, and holds it.
      const arrival = new Promise<void>(resolve => {
        arrive = () => resolve();
      });
      await page.route('**/events', async route => {
        await arrival;
        await route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: runStream('chat-run-late', 'steady') });
      });
    } else {
      // The feed answers at once with no run and stays open. The run starts on
      // that connection, and a page that connects after it, as a reload does,
      // is handed it first.
      const feed = await openHeldFeed(page, [NO_RUN_STREAM]);
      arrive = () => {
        feed.send(...runFrames('chat-run-late', 'steady'));
        feed.replay(runStream('chat-run-late', 'steady'));
      };
      close = () => feed.close();
    }
    try {
      await page.goto('/sim?tab=chat');
      await expect(exampleLine(page)).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => inAddress(page, 'run')).toBe('example');

      if (!held) await feedAnswered(page);
      arrive();
      await expect(person(page)).toBeVisible({ timeout: 20_000 });
      await expect(exampleLine(page)).toHaveCount(0);
      // The address follows the people on screen, so a reload opens them and not the stand-in.
      await expect.poll(() => inAddress(page, 'run')).toBe('live');
      // CI runs this spec in the desktop project and uploads its pictures: one
      // project takes them, so another's run never writes over the pair.
      if (held && test.info().project.name === 'chromium-desktop') {
        for (const [width, height] of [[390, 844], [1440, 900]]) {
          await page.setViewportSize({ width, height });
          await page.screenshot({ path: `test-pictures/chat-per-run/live-run-arrived-${width}-light.png`, animations: 'disabled' });
        }
      }
      await page.reload();
      await expect(person(page)).toBeVisible({ timeout: 30_000 });
      await expect(exampleLine(page)).toHaveCount(0);
    } finally {
      close();
    }
  });
}

/** Erik's row in the list of the example run's people. */
const erikRow = (page: Page) => chat(page).getByRole('option', { name: /^Erik Lindqvist,/ });

/**
 * Erik is the one chosen: his conversation is open, and where the people
 * stand beside it, from 600 px, his row is the chosen one. On a phone the
 * conversation is the whole screen and the list is hidden, so it is read once
 * People leads back to it.
 */
async function expectErikChosen(page: Page) {
  await expect(chat(page).getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
  if (!onPhone(page)) await expect(erikRow(page)).toHaveAttribute('aria-selected', 'true');
}

/**
 * Erik, chosen in the example run, is still chosen now that the run's own
 * people are here, and the key over the list leads to them: the address names
 * the example run and Erik until the key is pressed, and the run's own after.
 */
async function expectExampleKept(page: Page) {
  await expectErikChosen(page);
  // On a phone the conversation is the whole screen: the people, and the key over them, are one press back.
  if (onPhone(page)) await chat(page).getByRole('button', { name: 'People', exact: true }).click();
  await expect(erikRow(page)).toHaveAttribute('aria-selected', 'true');
  const toRun = chat(page).getByRole('button', { name: 'Talk with the people of the run on screen', exact: true });
  await expect(toRun).toBeVisible();
  await expect(person(page)).toHaveCount(0);
  expect(inAddress(page, 'run')).toBe('example');
  expect(inAddress(page, 'agent')).toBe('col-erik-lindqvist');
  await toRun.click();
  await expect(person(page)).toBeVisible();
  await expect(exampleLine(page)).toHaveCount(0);
  await expect.poll(() => inAddress(page, 'run')).toBe('live');
}

test("a person chosen in the example run stays chosen when the visitor's live run arrives, with a key to that run's people", async ({ page }) => {
  const feed = await openHeldFeed(page, [NO_RUN_STREAM]);
  try {
    await page.goto('/sim?tab=chat');
    await expect(exampleLine(page)).toBeVisible({ timeout: 30_000 });
    await erikRow(page).click();
    await expectErikChosen(page);
    await expect.poll(() => inAddress(page, 'agent')).toBe('col-erik-lindqvist');

    await feedAnswered(page);
    feed.send(...runFrames('chat-run-meanwhile', 'steady'));
    await expect.poll(() => frameCount(page, 'sim')).toBe(4);
    await drawn(page);
    await expectExampleKept(page);
  } finally {
    feed.close();
  }
});

// The choice holds the example run whenever it is made: also once the page
// has heard of the visitor's run and before that run's people arrive, in the
// panel those people then arrive in. The run is named alone or with its
// colonies while turn 1 runs, after Chat has opened on the example run or
// before Chat opens; nobody of it is listed until turn 1 ends.
for (const { when, named } of [
  { when: 'while the example run still stands in for it', named: 'alone' },
  { when: "while its turn 1 runs, from the example run's people meanwhile", named: 'with its colonies' },
  { when: "on Chat opened while its turn 1 runs, from the example run's people meanwhile", named: 'before Chat' },
] as const) {
  test(`a person chosen in the example run once the visitor's live run is named stays chosen when its people arrive: ${when}`, async ({ page }) => {
    const [opening, starting, parallel, ...turns] = runFrames('chat-run-named', 'steady');
    const feed = await openHeldFeed(page, [named === 'before Chat'
      ? [sse('connected', {}), opening, starting, parallel, sse('replay_done', {})].join('')
      : NO_RUN_STREAM]);
    try {
      if (named === 'before Chat') {
        await page.goto('/sim?tab=sim');
        await expect.poll(() => frameCount(page, 'active_scenario')).toBe(1);
        await drawn(page);
        await openTab(page, 'chat');
      } else {
        await page.goto('/sim?tab=chat');
        await expect(exampleLine(page)).toBeVisible({ timeout: 30_000 });
        await expect.poll(() => inAddress(page, 'run')).toBe('example');
        await feedAnswered(page);
        feed.send(opening, ...(named === 'with its colonies' ? [starting, parallel] : []));
        await expect.poll(() => frameCount(page, 'active_scenario')).toBe(1);
        await drawn(page);
      }
      if (named !== 'alone') {
        await expect(chat(page).getByText(BEFORE_TURN_ONE, { exact: true })).toBeVisible();
        await chat(page).getByRole('button', { name: "Talk with the example run's people meanwhile", exact: true }).click();
      }
      await expect(exampleLine(page)).toBeVisible();
      await erikRow(page).click();
      await expectErikChosen(page);
      await expect.poll(() => inAddress(page, 'agent')).toBe('col-erik-lindqvist');

      // Turn 1 runs: the colonies are named, and nobody of the run is listed yet.
      feed.send(...(named === 'alone' ? [starting, parallel] : []), turns[0]);
      await expect.poll(() => frameCount(page, 'sim')).toBe(1);
      await drawn(page);
      await expectErikChosen(page);
      await expect(chat(page).getByText(BEFORE_TURN_ONE, { exact: true })).toHaveCount(0);

      // Turn 1 ends: the run's people arrive on the same connection.
      feed.send(...turns.slice(1));
      await expect.poll(() => frameCount(page, 'sim')).toBe(4);
      await drawn(page);
      if (named === 'before Chat' && test.info().project.name === 'chromium-desktop') {
        const size = page.viewportSize();
        for (const [width, height] of [[390, 844], [1440, 900]]) {
          await page.setViewportSize({ width, height });
          await drawn(page);
          await page.screenshot({ path: `test-pictures/chat-per-run/example-choice-kept-${width}-light.png`, animations: 'disabled' });
        }
        if (size) await page.setViewportSize(size);
        await drawn(page);
      }
      await expectExampleKept(page);
    } finally {
      feed.close();
    }
  });
}

test('a turn of a run of three colonies opens on Watch at that turn\'s row', async ({ page }) => {
  const body = cohortStream('chat-run-cohort');
  await page.route('**/events', route => route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body }));
  await page.goto('/sim?tab=sim');
  await openTab(page, 'chat');
  await person(page).click();
  const turns = chat(page).getByRole('list', { name: `Turns ${PERSON} lived through`, exact: true });
  await turns.getByRole('button', { name: /^Turn 1, / }).click();
  // Watch's address names a pair's place and turn alone: such a run's turn opens by a key.
  await turns.getByRole('button', { name: 'Open turn 1 on Watch', exact: true }).click();
  await expect(page).toHaveURL(/[?&]tab=sim(&|$)/);
  await expect(chat(page)).toBeHidden();
  // Such a run has no playhead: Watch's grid shows every turn, and the one asked for is brought into view with focus on its heading.
  await expect(page.locator('#turn-row-1-h')).toBeFocused();
  await expect(page.locator('#turn-row-1')).toBeInViewport();
});

test('a turn of a run of more than 50 colonies opens on Watch at that turn\'s row, not on the constellation', async ({ page }) => {
  const body = cohortStream('chat-run-cohort-51', 51);
  await page.route('**/events', route => route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body }));
  await page.goto('/sim?tab=sim');
  await openTab(page, 'chat');
  await person(page).click();
  const turns = chat(page).getByRole('list', { name: `Turns ${PERSON} lived through`, exact: true });
  await turns.getByRole('button', { name: /^Turn 2, / }).click();
  // Watch's address names a pair's place and turn alone: such a run's turn opens by a key.
  await turns.getByRole('button', { name: 'Open turn 2 on Watch', exact: true }).click();
  await expect(page).toHaveURL(/[?&]tab=sim(&|$)/);
  // Such a run opens Watch on the constellation, which has no turn rows: a turn asked for from Chat opens the layout that has them.
  await expect(page.locator('#turn-row-2-h')).toBeFocused();
  await expect(page.locator('#turn-row-2')).toBeInViewport();
});

test("a live run on the host's key: the answer that spends the hour's last free message turns Send off at once, with no refusal first", async ({ page }) => {
  const body = runStream('chat-run-spent', 'steady');
  await page.route('**/events', route => route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body }));
  const resetAt = Date.now() + 30 * 60 * 1000;
  // The hour as the page reads it when Chat opens: one free message left.
  await withoutBootAnswers(page);
  await page.route('**/rate-limit', route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat: { limit: 30, remaining: 1, resetAt, scope: 'address' } }),
  }));
  // The server counts the answer against the hour, so it carries the hour's figures: none left.
  const chatRequests: Request[] = [];
  await page.route('**/chat', route => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    chatRequests.push(request);
    return route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: 'The storm took the east array.', colonist: PERSON, limit: 30, remaining: 0, resetAt }),
    });
  });
  await page.goto('/sim?tab=sim');
  await openTab(page, 'chat');
  await person(page).click();
  await input(page).fill(FIRST_MESSAGE);
  await input(page).press('Enter');
  await expect(thread(page).getByText('The storm took the east array.', { exact: true })).toBeVisible();
  await expect(chat(page).getByText(/^You have used this hour's 30 free messages, which everyone on your network shares\./)).toBeVisible();
  // What is typed now waits in the field: nothing more is sent to be refused.
  await input(page).fill('And after the storm?');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('And after the storm?');
  expect(chatRequests).toHaveLength(1);
});

test.describe('Chat threads per run @chat', () => {
  test('a second run of the same scenario starts the same person\'s thread empty and sends no earlier turn', async ({ page }) => {
    let body = runStream('chat-run-first', 'anxious');
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    const chatRequests = await answerChat(page);

    await page.goto('/sim?tab=sim');
    await openTab(page, 'chat');

    // The first run: the person's thread opens under their name, then a message and its reply.
    await expect(person(page)).toBeVisible();
    await chatOnce(page, chatRequests);
    // A live run is asked by its key, and by no run's name.
    expect(chatRequests[0].postDataJSON()).toMatchObject({ runKey: 'chat-run-first', agentId: 'mira-okafor', leader: leaders[0].name });
    expect(chatRequests[0].postDataJSON().run).toBeUndefined();

    // The same run handed to the page again after a dropped connection keeps the thread.
    const seen = served;
    await expect.poll(() => served).toBeGreaterThan(seen + 2);
    await expect(thread(page).getByText(FIRST_MESSAGE)).toBeVisible();
    await expect(thread(page).getByText('Reply 1 from the colony.')).toBeVisible();

    // The second run of the same scenario: the same leaders and the same person under a new run key.
    body = runStream('chat-run-second', 'hopeful');
    // The new run mounts a fresh panel: nobody is chosen, and the person's thread is gone.
    await expect(chat(page).getByRole('heading', { name: 'Who do you want to ask?', exact: true })).toBeVisible();
    await expect(thread(page)).toHaveCount(0);
    await expectFreshThread(page, chatRequests);
  });

  test('a run the visitor starts in another scenario leaves the shown run\'s threads as they were', async ({ page }) => {
    // The visitor starts a run in another scenario from another tab. This
    // page skips that run and goes on showing its own, ended as interrupted,
    // so the threads with that run's people stay.
    let body = runStream('chat-run-shown', 'anxious');
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body });
    });
    const chatRequests = await answerChat(page);

    await page.goto('/sim?tab=sim');
    await openTab(page, 'chat');
    await expect(person(page)).toBeVisible();
    await chatOnce(page, chatRequests);

    body = runStream('chat-run-elsewhere', 'hopeful', { id: 'atlas-lab', name: 'Atlas Lab' });
    await expect(page.getByRole('status', { name: /^Simulation status: Interrupted\. Run interrupted: you started another run/ }).first()).toBeVisible();
    const seen = served;
    await expect.poll(() => served).toBeGreaterThan(seen + 1);

    await expect(person(page)).toHaveAttribute('aria-selected', 'true');
    await person(page).click();
    await expect(thread(page).getByText(FIRST_MESSAGE)).toBeVisible();
    await expect(thread(page).getByText('Reply 1 from the colony.')).toBeVisible();
  });

  test("a run restored from the page's history lists its people, keeps a question to them and sends it nowhere; the next restored run starts afresh", async ({ page }) => {
    // Two runs of Mars Genesis kept in the browser's history, with the same
    // leaders and the same person, restored one after the other from Library. Neither has a run key, so each load is a run of its own, and
    // the server holds neither. The stream holds no run.
    const entry = (id: number, mood: string, turn: number) => {
      const events = runEvents(mood, turn);
      return {
        id,
        createdAt: new Date(id).toISOString(),
        events,
        results: [],
        verdict: null,
        scenarioShortName: 'mars',
        summary: { actorNames: leaders.map(l => l.name), turnCount: turn, eventCount: events.length },
      };
    };
    const ring = [entry(Date.now() - 60_000, 'anxious', 1), entry(Date.now() - 120_000, 'hopeful', 2)];
    await page.addInitScript(value => {
      window.localStorage.setItem('paracosm-local-history-v2', value);
    }, JSON.stringify(ring));
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: sse('connected', {}) + sse('replay_done', {}) });
    });
    page.on('dialog', dialog => dialog.accept());
    const chatRequests = await answerChat(page);
    const restore = async (turns: RegExp) => {
      await openTab(page, 'library');
      await keptRows(page).and(page.getByRole('row', { name: turns })).first().click();
      await pressWatch(page);
      await openTab(page, 'chat');
    };

    await page.goto('/sim?tab=sim');
    await expect.poll(() => served).toBeGreaterThan(1);
    await openTab(page, 'chat');

    await restore(/1 turn/);
    await expect(chat(page).getByText('Mars Genesis. 1 turn, 2035.', { exact: true })).toBeVisible();
    await askUnsent(page, chatRequests, FIRST_MESSAGE);

    // The second restored run mounts a fresh panel: no question and no sentence of the first.
    await restore(/2 turns/);
    await expect(chat(page).getByText('Mars Genesis. 1 turn, 2036.', { exact: true })).toBeVisible();
    await askUnsent(page, chatRequests, 'How is the colony now?');
  });

  test("a saved session replay lists its own people, asks them by the saved run's id, and keeps conversations of its own", async ({ page }) => {
    // A Mars Genesis run restored from the RUN menu, then a saved session of
    // Mars Genesis with the same leaders and person, which the page switches
    // to without a reload, as the browser's Back and Forward buttons do.
    const events = runEvents('anxious', 1);
    const ring = [{
      id: Date.now() - 60_000,
      createdAt: new Date(Date.now() - 60_000).toISOString(),
      events,
      results: [],
      verdict: null,
      scenarioShortName: 'mars',
      summary: { actorNames: leaders.map(l => l.name), turnCount: 1, eventCount: events.length },
    }];
    await page.addInitScript(value => {
      window.localStorage.setItem('paracosm-local-history-v2', value);
    }, JSON.stringify(ring));
    let served = 0;
    await page.route('**/events', route => {
      served += 1;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: sse('connected', {}) + sse('replay_done', {}) });
    });
    const SESSION = 'chat-saved-session';
    await page.route(url => url.pathname === `/sessions/${SESSION}`, route => route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }));
    await page.route(url => url.pathname === `/sessions/${SESSION}/replay`, route => route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
      // A saved run is a run that ended: Library restores another run over it without waiting.
      body: runStream('chat-run-saved-session', 'hopeful', MARS, true),
    }));
    page.on('dialog', dialog => dialog.accept());
    const chatRequests = await answerChat(page);

    await page.goto('/sim?tab=sim');
    await expect.poll(() => served).toBeGreaterThan(1);
    await openTab(page, 'chat');

    await openTab(page, 'library');
    await keptRows(page).and(page.getByRole('row', { name: /1 turn/ })).first().click();
    await pressWatch(page);
    await openTab(page, 'chat');
    await expect(person(page)).toBeVisible();
    // A run restored from this browser is on no server: its question is kept and never sent.
    await askUnsent(page, chatRequests, FIRST_MESSAGE);

    await page.evaluate(session => {
      const url = new URL(window.location.href);
      url.searchParams.set('replay', session);
      // The saved session's own address names no person of the run that was on screen.
      for (const name of ['run', 'colony', 'agent']) url.searchParams.delete(name);
      window.history.pushState({}, '', url.toString());
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, SESSION);
    // The saved run's people are listed, and nothing says to start a run first.
    await expect(person(page)).toBeVisible();
    await expect(page.getByText('Start your own run to chat with its characters.', { exact: true })).toHaveCount(0);
    await expect(thread(page)).toHaveCount(0);
    await person(page).click();
    await expect(headLine(page)).toBeVisible();
    await expect(thread(page).getByText(FIRST_MESSAGE)).toHaveCount(0);
    await expect(input(page)).toHaveValue('');
    await input(page).fill('How is the colony now?');
    await input(page).press('Enter');
    await expect(thread(page).getByText('Reply 1 from the colony.')).toBeVisible();
    expect(chatRequests).toHaveLength(1);
    expect(chatRequests[0].postDataJSON()).toMatchObject({
      run: SESSION,
      agentId: 'mira-okafor',
      leader: leaders[0].name,
      history: [{ role: 'user', content: 'How is the colony now?' }],
    });
    expect(chatRequests[0].postDataJSON().runKey).toBeUndefined();

    // A run restored from this browser over the replay is the run on screen
    // now. The address still names the saved session, and its people are not
    // that session's: a question to them is kept and sent to no run.
    await openTab(page, 'library');
    await keptRows(page).and(page.getByRole('row', { name: /1 turn/ })).first().click();
    await pressWatch(page);
    await openTab(page, 'chat');
    await expect(person(page)).toBeVisible();
    await person(page).click();
    await expect(headLine(page)).toBeVisible();
    await expect(thread(page).getByText('Reply 1 from the colony.')).toHaveCount(0);
    await input(page).fill('And the restored run?');
    await input(page).press('Enter');
    await expect(chat(page).getByText(NO_SUCH_RUN, { exact: true })).toBeVisible();
    await expect(input(page)).toHaveValue('And the restored run?');
    expect(chatRequests).toHaveLength(1);

    // Its turns open on Watch inside the page, by a key: the address names
    // the saved session, not this run, so no link carries that address.
    const turns = chat(page).getByRole('list', { name: `Turns ${PERSON} lived through`, exact: true });
    await turns.getByRole('button', { name: /^Turn 1, / }).click();
    await expect(turns.getByRole('link', { name: 'Open turn 1 on Watch', exact: true })).toHaveCount(0);
    await turns.getByRole('button', { name: 'Open turn 1 on Watch', exact: true }).click();
    await expect(page).toHaveURL(/[?&]tab=sim(&|$)/);
    await expect(chat(page)).toBeHidden();
  });
});
