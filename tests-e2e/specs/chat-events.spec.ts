/**
 * The Chat tab's named events (issue #449;
 * docs/design/chat-redesign-2026-12-06, feature 11 and research/analytics.md).
 *
 * Chat showing, as its tab or beside the run on Watch and Visualization, a
 * person chosen, a message sent, an answer ending and a turn opened on Watch
 * each send one named event with fixed values: no name, no id and no typed
 * word. A visitor who refused the count sends none.
 *
 * The server is the first-visit spec's (tests-e2e/support/chat-example-server.ts).
 * It is no hosted demo, so the page carries no consent bar: each test gives
 * the page the answer a visitor gave the bar, and reads the events the
 * page posts to the count route.
 */
import { test, expect, type Browser, type Page, type TestInfo } from '@playwright/test';
import { reportStage } from '../support/report-turn.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The events are read on a local server whose agent calls no model.');

const BASE = 'http://127.0.0.1:3490';
interface Sent { n: string; u: string; p: Record<string, string> }

let addresses = 0;
/** A page whose visitor allowed the purposes given, with the events it posts to the count route. */
async function open(browser: Browser, info: TestInfo, allowed: string[], path: string, width = 1440) {
  addresses += 1;
  const context = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `198.51.109.${1 + ((info.workerIndex * 40 + info.retry * 13 + addresses) % 250)}` },
  });
  await context.addInitScript(purposes => {
    (window as unknown as { paracosmConsent: unknown }).paracosmConsent = { allows: (purpose: string) => purposes.includes(purpose) };
  }, allowed);
  const page = await context.newPage();
  const posted: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/event') posted.push(request.postData() ?? '');
  });
  await page.goto(path);
  /** The Chat events posted so far, in order. */
  const chatEvents = (): Sent[] => posted.map(body => JSON.parse(body) as Sent).filter(event => event.n.startsWith('chat_'));
  return { context, page, posted, chatEvents };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const named = (events: Sent[], name: string) => events.filter(event => event.n === name).map(event => event.p);

async function savedRun(request: { get: (url: string) => Promise<{ json: () => Promise<unknown> }> }): Promise<string> {
  const { sessions } = await (await request.get(`${BASE}/sessions`)).json() as { sessions: Array<{ id: string }> };
  return sessions[0].id;
}

test('opening Chat, choosing a person, sending, an answer and a turn opened on Watch each send one event with fixed values', async ({ browser, request }, info) => {
  const saved = await savedRun(request);
  const { context, page, posted, chatEvents } = await open(browser, info, ['count'], `/sim?replay=${encodeURIComponent(saved)}&tab=chat`);
  try {
    const chat = chatOf(page);
    const log = chat.getByRole('log');
    await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
    const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });
    await field.fill('What happened at turn 2?');
    await field.press('Enter');
    await expect(log.getByText(/You asked: What happened at turn 2\?$/)).toBeVisible();
    await chat.getByRole('group', { name: "Questions from Erik's turns", exact: true }).getByRole('button').first().click();
    await expect(log.getByRole('button', { name: /^Drew on \d+ events?$/ })).toHaveCount(2);

    await expect.poll(() => named(chatEvents(), 'chat_answer').length).toBe(2);
    let events = chatEvents();
    // Chat was the open tab as the page loaded: counted once, by the address.
    expect(named(events, 'chat_open')).toEqual([{ from: 'address' }]);
    expect(named(events, 'chat_person_choose')).toEqual([{ from: 'list' }]);
    expect(named(events, 'chat_message_send')).toEqual([{ how: 'typed', turn: 'first' }, { how: 'question', turn: 'later' }]);
    expect(named(events, 'chat_answer')).toEqual([{ result: 'answered' }, { result: 'answered' }]);
    expect(named(events, 'chat_source_follow')).toEqual([]);

    // Folding an answer's events and opening them again measures nothing.
    const drew = log.getByRole('button', { name: /^Drew on \d+ events?$/ }).last();
    await drew.click();
    await drew.click();
    await expect(drew).toHaveAttribute('aria-expanded', 'true');
    expect(named(chatEvents(), 'chat_source_follow')).toEqual([]);

    // A turn's link to Watch on the person's line of turns.
    const link = chat.getByRole('list', { name: 'Turns Erik Lindqvist lived through', exact: true }).getByRole('link', { name: /^Open turn \d on Watch$/ }).first();
    await link.click();
    await expect(page).toHaveURL(/[?&]tab=sim(&|$)/);
    await expect.poll(() => named(chatEvents(), 'chat_source_follow')).toEqual([{ where: 'spine' }]);

    // Every Chat event is its name, the dashboard's public path and its fixed fields: no name, no id, no typed word.
    events = chatEvents();
    for (const event of events) {
      expect(Object.keys(event).sort()).toEqual(['n', 'p', 'u']);
      expect(event.u).toBe('/sim');
    }
    const everything = posted.join('\n');
    for (const never of ['Erik', 'Lindqvist', 'col-', 'What happened', 'turn 2?', saved]) expect(everything).not.toContain(never);
  } finally {
    await context.close();
  }
});

test('a person chosen from a starting row, the map, Find, the other colony\'s tab and a name in Reports says where', async ({ browser, request }, info) => {
  const first = await open(browser, info, ['count'], '/sim?tab=chat');
  try {
    const chat = chatOf(first.page);
    // A starting row chooses the person and sends their question.
    await chat.getByRole('button', { name: /^Ask / }).first().click();
    await expect.poll(() => named(first.chatEvents(), 'chat_answer')).toEqual([{ result: 'answered' }]);
    expect(named(first.chatEvents(), 'chat_person_choose')).toEqual([{ from: 'start' }]);
    expect(named(first.chatEvents(), 'chat_message_send')).toEqual([{ how: 'question', turn: 'first' }]);

    // A ring of the map.
    await chat.getByRole('listbox', { name: "Aria Chen's colony at turn 6, 37 people alive", exact: true })
      .locator('[data-person="col-erik-lindqvist"]').dispatchEvent('click');
    await expect(chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
    // A row while Find holds words.
    await chat.getByRole('searchbox', { name: 'Find a person…', exact: true }).fill('Carlos Fernandez');
    await chat.getByRole('option', { name: /^Carlos Fernandez,/ }).click();
    await expect(chat.getByRole('heading', { name: 'Carlos Fernandez', exact: true })).toBeVisible();
    // The other colony's tab keeps the person.
    await chat.getByRole('tab', { name: "Dietrich Voss's colony, 55 people", exact: true }).click();
    await expect(chat.getByText(/ · Dietrich Voss's colony · Simulated person$/)).toBeVisible();
    await expect.poll(() => named(first.chatEvents(), 'chat_person_choose')).toEqual([
      { from: 'start' }, { from: 'grid' }, { from: 'find' }, { from: 'colony' },
    ]);
    // The back key chooses nobody anew.
    await first.page.goBack();
    await expect(chat.getByRole('heading', { name: 'Erik Lindqvist', exact: true })).toBeVisible();
    expect(named(first.chatEvents(), 'chat_person_choose')).toHaveLength(4);
    expect(named(first.chatEvents(), 'chat_open')).toEqual([{ from: 'address' }]);
  } finally {
    await first.context.close();
  }

  // A name in Reports: Chat shows for the first time by a link, and the choice says the tab it was made on.
  const saved = await savedRun(request);
  const second = await open(browser, info, ['count'], `/sim?replay=${encodeURIComponent(saved)}&tab=reports`);
  try {
    await reportStage(second.page).getByRole('tab', { name: 'People', exact: true }).click({ timeout: 30_000 });
    const link = reportStage(second.page).getByRole('link', { name: /^Talk with .+ in Aria Chen's colony$/ }).first();
    await expect(link).toBeVisible({ timeout: 30_000 });
    expect(second.chatEvents()).toEqual([]);
    await link.click();
    await expect(chatOf(second.page).getByRole('textbox', { name: /^Message to / })).toBeFocused();
    await expect.poll(() => second.chatEvents().map(event => [event.n, event.p])).toEqual([
      ['chat_open', { from: 'link' }],
      ['chat_person_choose', { from: 'reports' }],
    ]);
  } finally {
    await second.context.close();
  }
});

test('beside the run, Chat is counted once as shown there, and a choice says the list or the tab its card is on', async ({ browser, request }, info) => {
  const saved = await savedRun(request);
  const { context, page, posted, chatEvents } = await open(browser, info, ['count'], `/sim?replay=${encodeURIComponent(saved)}&tab=viz`);
  try {
    const talk = page.locator('#tabpanel-viz').getByRole('button', { name: 'Talk with the people of this run', exact: true });
    await talk.click({ timeout: 30_000 });
    const chat = chatOf(page);
    await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
    const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });
    await field.fill('What happened at turn 2?');
    await field.press('Enter');
    await expect.poll(() => named(chatEvents(), 'chat_answer')).toEqual([{ result: 'answered' }]);
    // The Chat page after it is no second showing, and chooses nobody anew.
    await chat.getByRole('button', { name: 'More', exact: true }).click();
    await chat.getByRole('button', { name: 'Open in Chat', exact: true }).click();
    await expect(page.locator('#tabpanel-chat')).toHaveAttribute('data-chat-place', 'page');
    expect(chatEvents().map(event => [event.n, event.p])).toEqual([
      ['chat_open', { from: 'beside' }],
      ['chat_person_choose', { from: 'list' }],
      ['chat_message_send', { how: 'typed', turn: 'first' }],
      ['chat_answer', { result: 'answered' }],
    ]);
    const everything = posted.join('\n');
    for (const never of ['Erik', 'Lindqvist', 'col-', 'What happened', saved]) expect(everything).not.toContain(never);
  } finally {
    await context.close();
  }

  // A person's card on Visualization names the tab it was pressed on.
  const second = await open(browser, info, ['count'], `/sim?replay=${encodeURIComponent(saved)}&tab=viz`);
  try {
    await second.page.getByRole('button', { name: 'Open roster', exact: true }).first().click({ timeout: 30_000 });
    await second.page.getByRole('dialog', { name: / roster$/ }).locator('button[title^="Erik Lindqvist · "]').first().press('Enter');
    await second.page.getByRole('dialog', { name: 'Erik Lindqvist drilldown', exact: true }).getByRole('link', { name: /^Talk with Erik Lindqvist\b/ }).click();
    await expect(chatOf(second.page).getByRole('textbox', { name: 'Message to Erik', exact: true })).toBeFocused();
    await expect.poll(() => second.chatEvents().map(event => [event.n, event.p])).toEqual([
      ['chat_open', { from: 'beside' }],
      ['chat_person_choose', { from: 'viz' }],
    ]);
  } finally {
    await second.context.close();
  }
});

test('a stopped answer and a failed one each say how the answer ended', async ({ browser }, info) => {
  const { context, page, chatEvents } = await open(browser, info, ['count'], '/sim?tab=chat');
  try {
    const chat = chatOf(page);
    await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
    const field = chat.getByRole('textbox', { name: 'Message to Erik', exact: true });
    await field.fill('Tell me slowly what happened at turn 2.');
    await field.press('Enter');
    await chat.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => named(chatEvents(), 'chat_answer')).toEqual([{ result: 'stopped' }]);

    await page.route('**/chat', route => (route.request().method() === 'POST'
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"upstream failed"}' })
      : route.fallback()));
    await field.fill('And turn 3?');
    await field.press('Enter');
    await expect(chat.getByText('Erik could not answer. Your question is kept.', { exact: true })).toBeVisible();
    await expect.poll(() => named(chatEvents(), 'chat_answer')).toEqual([{ result: 'stopped' }, { result: 'failed' }]);
    expect(named(chatEvents(), 'chat_message_send').map(fields => fields.how)).toEqual(['typed', 'typed']);
  } finally {
    await context.close();
  }
});

test('a visitor who refused the count sends no event from Chat', async ({ browser }, info) => {
  const { context, page, posted } = await open(browser, info, [], '/sim?tab=chat');
  try {
    const chat = chatOf(page);
    await chat.getByRole('button', { name: /^Ask / }).first().click();
    await expect(chat.getByRole('log').locator('[data-ai-generated="true"]').first()).toBeVisible();
    await chat.getByRole('option', { name: /^Erik Lindqvist,/ }).click();
    await page.waitForTimeout(500);
    expect(posted).toEqual([]);
  } finally {
    await context.close();
  }
});
