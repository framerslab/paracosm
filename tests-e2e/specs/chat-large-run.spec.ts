/**
 * Chat at the largest runs: 3 to 300 colonies, and up to 2,000 people in
 * one colony (issue #449; docs/design/chat-redesign-2026-12-06, features 1
 * and 8, "at a limit").
 *
 * From 3 colonies a picker chooses the colony: a key that shows the chosen
 * one ("Aria Chen's colony, 1 of 24") and a popover with a search and the
 * list of colonies, 40 rows drawn at a time. From 200 people a colony,
 * Living and Died switch the list, its departments stand folded, each with
 * its count, and the open department draws 40 rows at a time inside a
 * scroller of its own. Ask the same… opens the same picker for another
 * leader, and on a phone the conversation's head carries it.
 *
 * Each run is served from here as a saved run's replay, which the page
 * reads once (`/sim?replay=<id>&tab=chat`). /chat is answered here, so no
 * model is called.
 *
 * Pictures go to test-pictures/chat-large-run/.
 */
import { test, expect, type Browser, type Locator, type Page, type Request } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The saved runs are served from the test against a local server.');

const BASE = 'http://127.0.0.1:3458';
const PICTURES = 'test-pictures/chat-large-run';
const QUESTION = 'What did the dust storm do to the habitat?';
type Look = 'light' | 'dark';
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }] as const;
const LOOKS = ['dark', 'light'] as const;

const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const sim = (leader: string, type: string, data: Record<string, unknown>) => sse('sim', { type, leader, data });

const GIVEN = ['Mara', 'Jonas', 'Ines', 'Tariq', 'Yuki', 'Leona', 'Pavel', 'Imani', 'Soren', 'Lucia', 'Kofi', 'Hana', 'Mateo', 'Freya', 'Omar', 'Nadia', 'Elias', 'Priya', 'Anton', 'Zofia'];
const FAMILY = ['Okonkwo', 'Lindgren', 'Castillo', 'Nakamura', 'Haddad', 'Petrov', 'Moreau', 'Abara', 'Keller', 'Santos', 'Ivers', 'Tanaka', 'Rahman', 'Dubois', 'Marsh', 'Novak', 'Eze', 'Larsen', 'Quint', 'Brandt'];
const ARCHETYPES = ['The Visionary', 'The Engineer', 'The Steward', 'The Diplomat', 'The Pragmatist'];

interface Leader { name: string; archetype: string }
interface Agent { agentId: string; name: string; department: string; role: string; alive: boolean; marsborn: boolean; age: number }

/** The leaders of a run: Aria Chen, Dietrich Voss, then as many others as asked for, no two of one name. */
function leadersOf(count: number): Leader[] {
  return Array.from({ length: count }, (_, at) => {
    if (at === 0) return { name: 'Aria Chen', archetype: 'The Visionary' };
    if (at === 1) return { name: 'Dietrich Voss', archetype: 'The Engineer' };
    const n = at - 2;
    return { name: `${GIVEN[n % GIVEN.length]} ${FAMILY[Math.floor(n / GIVEN.length) % FAMILY.length]}`, archetype: ARCHETYPES[at % ARCHETYPES.length] };
  });
}

const ROLES: Record<string, string> = { engineering: 'Engineer', medical: 'Physician', agriculture: 'Agronomist', science: 'Researcher', administration: 'Administrator' };
const person = (agentId: string, name: string, department: string, alive = true): Agent =>
  ({ agentId, name, department, role: ROLES[department], alive, marsborn: false, age: 34 });
/** The three people every colony starts from. */
const SHARED: Agent[] = [
  person('mira-okafor', 'Mira Okafor', 'engineering'),
  person('tomas-reyes', 'Tomas Reyes', 'medical'),
  person('ana-lima', 'Ana Lima', 'agriculture'),
];

/** A colony of 2,000: the three everyone starts from and 1,997 more, in five departments, 360 of them dead by turn 2. */
function twoThousand(): Agent[] {
  const departmentAt = (at: number) => (at < 700 ? 'engineering' : at < 1100 ? 'medical' : at < 1500 ? 'agriculture' : at < 1800 ? 'science' : 'administration');
  return Array.from({ length: 2000 }, (_, at) => {
    if (at < SHARED.length) return SHARED[at];
    const name = `${GIVEN[at % 20]} ${'ABCDE'[Math.floor(at / 20) % 5]}. ${FAMILY[Math.floor(at / 100) % 20]}`;
    return person(`person-${at}`, name, departmentAt(at), at % 50 < 41);
  });
}

/** One colony's two turns: everyone alive as turn 1 ends, and the roster as given as turn 2 ends. */
function colonyFrames(leader: string, roster: Agent[]): string {
  const totals = (agents: Agent[]) => ({ population: agents.filter(agent => agent.alive).length, morale: 0.7, births: 0, deaths: 0 });
  const first = roster.map(agent => ({ ...agent, alive: true }));
  return [
    sim(leader, 'turn_start', { turn: 1, time: 2035, title: 'Dust storm over the landing site', category: 'environmental', crisis: '', births: 0, deaths: 0, metrics: {} }),
    sim(leader, 'systems_snapshot', { turn: 1, time: 2035, agents: first, ...totals(first) }),
    sim(leader, 'turn_start', { turn: 2, time: 2043, title: 'The reactor is rationed', category: 'infrastructure', crisis: '', births: 0, deaths: 0, metrics: {} }),
    sim(leader, 'systems_snapshot', { turn: 2, time: 2043, agents: roster, ...totals(roster) }),
  ].join('');
}

/**
 * A saved run as its replay hands it over: the run's frames, its end, and the end of the replay.
 *
 * @param runKey The run's key.
 * @param leaders The run's leaders.
 * @param rosterOf The people of the colony at a place; none for a colony that holds no record.
 */
function runBody(runKey: string, leaders: Leader[], rosterOf: (place: number) => Agent[]): string {
  return [
    sse('connected', {}),
    sse('active_scenario', { id: 'mars-genesis', name: 'Mars Genesis', runKey, forkedFrom: null }),
    sse('status', { phase: 'starting', maxTurns: 3, customEvents: [] }),
    sse('status', { phase: 'parallel', actors: leaders }),
    ...leaders.map((leader, place) => {
      const roster = rosterOf(place);
      return roster.length > 0 ? colonyFrames(leader.name, roster) : '';
    }),
    sse('complete', { timestamp: '2026-12-01T10:00:00.000Z' }),
    sse('replay_done', {}),
  ].join('');
}

/** 24 colonies of the same three people; the third holds one of them alone, and the fourth nobody yet. */
const LEADERS_24 = leadersOf(24);
const RUN_24 = 'chat-large-24';
const run24 = () => runBody(RUN_24, LEADERS_24, place => (place === 2 ? [SHARED[0]] : place === 3 ? [] : SHARED));
/** 300 colonies; Aria Chen's holds 2,000 people and the others the same three. */
const LEADERS_300 = leadersOf(300);
const BIG = twoThousand();
const RUN_300 = 'chat-large-300';
const run300 = () => runBody(RUN_300, LEADERS_300, place => (place === 0 ? BIG : SHARED));

/** An archetype longer than a row of the picker is wide. */
const LONG_ARCHETYPE = 'The Steward of the Reactor, the Water and Every Hard Bargain Between Them';
/** 3 colonies, the second and third under that archetype; the third holds nobody yet. */
const LEADERS_LONG: Leader[] = [
  { name: 'Aria Chen', archetype: 'The Visionary' },
  { name: 'Dietrich Voss', archetype: LONG_ARCHETYPE },
  { name: 'Mara Okonkwo', archetype: LONG_ARCHETYPE },
];
const RUN_LONG = 'chat-large-long';
const runLong = () => runBody(RUN_LONG, LEADERS_LONG, place => (place === 2 ? [] : SHARED));

/**
 * Counts how often the chat panel is drawn, from before the page's first
 * script: a stand-in for React's developer tools hook, which React calls
 * after each commit. It finds the component that draws the panel's
 * region and counts each new list of its hooks: a component drawn again
 * gets a new one, a component React skips keeps its own.
 */
function countPanelRenders(heading: string) {
  type Fiber = { tag: number; return: Fiber | null; alternate: Fiber | null; memoizedState: unknown };
  const holder = window as unknown as { __chatPanelRenders: number; __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown };
  holder.__chatPanelRenders = 0;
  const seen = new WeakSet<object>();
  holder.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    isDisabled: false,
    supportsFiber: true,
    renderers: new Map(),
    inject: () => 1,
    checkDCE: () => {},
    onScheduleFiberRoot: () => {},
    onCommitFiberUnmount: () => {},
    onPostCommitFiberRoot: () => {},
    onCommitFiberRoot: () => {
      const panel = document.querySelector(`[role="region"][aria-label="${heading}"]`);
      if (!panel) return;
      const key = Object.keys(panel).find(name => name.startsWith('__reactFiber$'));
      let fiber: Fiber | null = key ? (panel as unknown as Record<string, Fiber>)[key] : null;
      // From the region's element up to the component that draws it: a function component (0), forwardRef (11) or memo (14, 15).
      while (fiber && ![0, 11, 14, 15].includes(fiber.tag)) fiber = fiber.return;
      for (const version of [fiber, fiber?.alternate]) {
        const hooks = version?.memoizedState;
        if (hooks && typeof hooks === 'object' && !seen.has(hooks)) {
          seen.add(hooks);
          holder.__chatPanelRenders += 1;
        }
      }
    },
  };
}

/**
 * A field's fill by the look's build rules (rule 3), resolved where `scope`
 * stands off a probe, independent of Chat's own alias: the card's tone in
 * the light look, the input tone in the dark.
 */
const fieldToneOf = (scope: Locator, look: Look) => scope.evaluate((element, token) => {
  const probe = document.createElement('span');
  probe.style.backgroundColor = `var(${token})`;
  element.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
}, look === 'light' ? '--bg-card' : '--bg-input');

/** An element's background colour as the browser computed it. */
const groundOf = (locator: Locator) => locator.evaluate(element => getComputedStyle(element).backgroundColor);

/** Opens Chat on a saved run served from here under `session`, and keeps the questions it sends. */
async function open(
  browser: Browser,
  size: { width: number; height: number },
  look: Look,
  session: string,
  body: string,
  { countRenders = false }: { countRenders?: boolean } = {},
) {
  const context = await browser.newContext({ baseURL: BASE, viewport: size, reducedMotion: 'reduce' });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  if (countRenders) await context.addInitScript(countPanelRenders, 'Talk with the people of this run');
  const page = await context.newPage();
  await page.route(url => url.pathname === `/sessions/${session}`, route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }));
  await page.route(url => url.pathname === `/sessions/${session}/replay`, route => route.fulfill({
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
    body,
  }));
  const chats: Request[] = [];
  await page.route('**/chat', route => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    chats.push(request);
    return route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reply: `Reply ${chats.length} from the colony.`, colonist: 'Mira Okafor' }),
    });
  });
  await page.goto(`/sim?replay=${session}&tab=chat`);
  return { context, page, chats };
}

const chatOf = (page: Page) => page.getByRole('region', { name: 'Talk with the people of this run', exact: true });
const pickerOf = (page: Page) => chatOf(page).locator('[data-colony-picker]');
const pageScrolls = (page: Page) => page.evaluate(() => {
  const root = document.scrollingElement ?? document.documentElement;
  return root.scrollHeight > window.innerHeight + 1;
});
/**
 * Whether a row of a list stands whole in view: inside its list's own
 * scroller and inside the window. A row drawn among the rows above or
 * below the view is not in view, though it is visible to Playwright.
 */
const standsInView = (row: Locator) => row.evaluate(node => {
  const box = node.getBoundingClientRect();
  const view = node.closest('[role="listbox"]')!.parentElement!.getBoundingClientRect();
  return box.top >= view.top - 1 && box.bottom <= view.bottom + 1 && box.top >= -1 && box.bottom <= window.innerHeight + 1;
});

test.describe('Chat at the largest runs @chat', () => {
  test.describe.configure({ timeout: 120_000 });

  for (const size of SIZES) {
    for (const look of LOOKS) {
      test(`24 colonies: the picker shows the colony, finds one, says when none matches and closes three ways, ${size.width} px, ${look}`, async ({ browser }) => {
        const { context, page } = await open(browser, size, look, RUN_24, run24());
        try {
          const chat = chatOf(page);
          const key = chat.getByRole('button', { name: "Aria Chen's colony, 1 of 24", exact: true });
          const picker = pickerOf(page);
          const search = picker.getByRole('combobox', { name: 'Find a colony…', exact: true });
          const rows = picker.getByRole('option');
          const heading = chat.getByRole('heading', { name: 'Talk with the people of this run', exact: true });

          await test.step('the key shows the chosen colony and its place, and opens a popover of its own width with a search', async () => {
            await expect(key).toBeVisible({ timeout: 30_000 });
            await expect(key).toHaveAttribute('aria-expanded', 'false');
            await expect(chat.getByRole('combobox')).toHaveCount(0);
            // The key and the search take the field's tone at rest, never pure white in the light look.
            const fieldTone = await fieldToneOf(chat, look);
            if (look === 'light') expect(fieldTone).not.toBe('rgb(255, 255, 255)');
            expect(await groundOf(key)).toBe(fieldTone);
            // Under the pointer the key takes a tone of its own in either look, never pure white. Reduced motion
            // still moves the fill over 0.01 ms, so the tone is read once it has moved.
            await key.hover();
            await expect.poll(() => groundOf(key)).not.toBe(fieldTone);
            if (look === 'light') expect(await groundOf(key)).not.toBe('rgb(255, 255, 255)');
            await key.click();
            await expect(key).toHaveAttribute('aria-expanded', 'true');
            await expect(search).toBeFocused();
            expect(await groundOf(search)).toBe(fieldTone);
            await expect(rows).toHaveCount(24);
            await expect(rows.first()).toHaveAccessibleName('Aria Chen, 1 of 24, The Visionary, 3 people');
            await expect(rows.first()).toHaveAttribute('aria-selected', 'true');
            const [keyBox, pickerBox] = await Promise.all([key.boundingBox(), picker.boundingBox()]);
            expect(Math.abs(pickerBox!.width - keyBox!.width)).toBeLessThan(2);
            expect(pickerBox!.y).toBeGreaterThanOrEqual(keyBox!.y + keyBox!.height);
            // The list scrolls up and down only.
            expect(await picker.getByRole('listbox').evaluate(list => list.parentElement!.scrollWidth <= list.parentElement!.clientWidth)).toBe(true);
            await page.screenshot({ path: `${PICTURES}/picker-24-${size.width}-${look}.png`, animations: 'disabled' });
          });

          await test.step('typing a leader finds the colony; a search that matches none says so, with Clear the search', async () => {
            // The status that says so stands, empty, from the moment the popover opens, so its words are heard as they come.
            const status = picker.getByRole('status');
            await expect(status).toHaveCount(1);
            await expect(status).toHaveText('');
            const listId = await picker.getByRole('listbox').getAttribute('id');
            expect(listId).toBeTruthy();
            await expect(search).toHaveAttribute('aria-controls', listId!);
            await expect(search).toHaveAttribute('aria-expanded', 'true');
            await search.fill('Voss');
            await expect(rows).toHaveCount(1);
            await expect(rows.first()).toHaveAccessibleName('Dietrich Voss, 2 of 24, The Engineer, 3 people');
            await search.fill('zzz');
            await expect(rows).toHaveCount(0);
            await expect(picker.getByText('No colony matches', { exact: true })).toBeVisible();
            await expect(status).toContainText('No colony matches');
            // No list stands for the search to point at.
            await expect(picker.getByRole('listbox')).toHaveCount(0);
            expect(await search.getAttribute('aria-controls')).toBeNull();
            await expect(search).toHaveAttribute('aria-expanded', 'false');
            await picker.getByRole('button', { name: 'Clear the search', exact: true }).click();
            await expect(search).toHaveValue('');
            await expect(search).toBeFocused();
            await expect(rows).toHaveCount(24);
            await expect(status).toHaveText('');
            await expect(search).toHaveAttribute('aria-controls', listId!);
            await expect(search).toHaveAttribute('aria-expanded', 'true');
          });

          await test.step('Escape, a press outside and the close key each close it, with focus back on the key', async () => {
            await page.keyboard.press('Escape');
            await expect(picker).toHaveCount(0);
            await expect(key).toBeFocused();
            await key.click();
            await expect(picker).toBeVisible();
            await heading.click();
            await expect(picker).toHaveCount(0);
            await expect(key).toBeFocused();
            await key.click();
            await picker.getByRole('button', { name: 'Close', exact: true }).click();
            await expect(picker).toHaveCount(0);
            await expect(key).toBeFocused();
          });

          await test.step('the key names the popover it opens, and Escape closes it with focus on the key', async () => {
            expect(await key.getAttribute('aria-controls')).toBeNull();
            await key.click();
            await expect(search).toBeFocused();
            const controls = await key.getAttribute('aria-controls');
            expect(controls).toBeTruthy();
            await expect(page.locator(`[id="${controls}"]`).getByRole('listbox')).toBeVisible();
            // Shift+Tab from the search reaches the key, which stands before the popover; Escape there closes it too.
            await page.keyboard.press('Shift+Tab');
            await expect(key).toBeFocused();
            await expect(picker).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(picker).toHaveCount(0);
            await expect(key).toBeFocused();
            await expect(key).toHaveAttribute('aria-expanded', 'false');
            expect(await key.getAttribute('aria-controls')).toBeNull();
          });

          await test.step('a colony with nobody yet says so and is not chosen', async () => {
            await key.click();
            const empty = rows.nth(3);
            await expect(empty).toHaveAccessibleName(`${LEADERS_24[3].name}, 4 of 24, ${LEADERS_24[3].archetype}, nobody until turn 1 ends`);
            await expect(empty).toHaveAttribute('aria-disabled', 'true');
            // An inactive row takes no press: the press is made all the same, and nothing is chosen.
            await empty.click({ force: true });
            await expect(picker).toBeVisible();
            await expect(key).toBeVisible();
          });

          await test.step('Enter on a found colony chooses it: the key names it and its people are listed', async () => {
            await search.fill('Voss');
            await page.keyboard.press('Enter');
            await expect(picker).toHaveCount(0);
            const voss = chat.getByRole('button', { name: "Dietrich Voss's colony, 2 of 24", exact: true });
            await expect(voss).toBeFocused();
            await expect(chat.getByRole('listbox', { name: "People of Dietrich Voss's colony", exact: true }).getByRole('option')).toHaveCount(3);
          });

          await test.step('a colony of one person lists one row', async () => {
            await chat.getByRole('button', { name: "Dietrich Voss's colony, 2 of 24", exact: true }).click();
            await rows.nth(2).click();
            await expect(chat.getByRole('button', { name: `${LEADERS_24[2].name}'s colony, 3 of 24`, exact: true })).toBeFocused();
            await expect(chat.getByRole('listbox', { name: `People of ${LEADERS_24[2].name}'s colony`, exact: true }).getByRole('option')).toHaveCount(1);
            await expect(chat.getByText('Turn 2: 1 alive. A tile is a department, a ring a person.', { exact: true })).toBeVisible();
          });

          expect(await pageScrolls(page)).toBe(false);
        } finally {
          await context.close();
        }
      });

      test(`300 colonies and a colony of 2,000: 40 rows drawn at a time, folded departments, Living and Died, ${size.width} px, ${look}`, async ({ browser }) => {
        const { context, page } = await open(browser, size, look, RUN_300, run300());
        try {
          const chat = chatOf(page);
          const key = chat.getByRole('button', { name: "Aria Chen's colony, 1 of 300", exact: true });
          const picker = pickerOf(page);
          const living = BIG.filter(agent => agent.alive);
          const dead = BIG.filter(agent => !agent.alive);
          const inDepartment = (agents: Agent[], department: string) => agents.filter(agent => agent.department === department);
          const fold = (name: string, count: number) =>
            chat.getByRole('button', { name: `${name}, ${count.toLocaleString('en-US')} people`, exact: true });
          // The rows of the list, not the rings of the map, which are options of a list box of their own from 600 px.
          const rosters = chat.getByRole('listbox', { name: /[Pp]eople of / });
          const people = rosters.getByRole('option');
          const lives = chat.getByRole('tablist', { name: 'Living or died', exact: true });
          const find = chat.getByRole('searchbox', { name: 'Find a person…', exact: true });

          await test.step('the picker draws 40 of the 300 rows, whichever part of the list is in view', async () => {
            await expect(key).toBeVisible({ timeout: 60_000 });
            await key.click();
            const rows = picker.getByRole('option');
            await expect(rows).toHaveCount(40);
            await expect(rows.first()).toHaveAccessibleName('Aria Chen, 1 of 300, The Visionary, 2,000 people');
            await page.screenshot({ path: `${PICTURES}/picker-300-${size.width}-${look}.png`, animations: 'disabled' });
            await picker.getByRole('listbox').evaluate(list => {
              list.parentElement!.scrollTop = list.parentElement!.scrollHeight;
            });
            const last = LEADERS_300[299];
            await expect(picker.getByRole('option', { name: `${last.name}, 300 of 300, ${last.archetype}, 3 people`, exact: true })).toBeVisible();
            await expect(rows).toHaveCount(40);
            // The search finds a colony that was not drawn.
            await picker.getByRole('combobox', { name: 'Find a colony…', exact: true }).fill(LEADERS_300[150].name);
            await expect(rows).toHaveCount(1);
            await expect(rows.first()).toHaveAccessibleName(`${LEADERS_300[150].name}, 151 of 300, ${LEADERS_300[150].archetype}, 3 people`);
            await page.keyboard.press('Escape');
            await expect(picker).toHaveCount(0);
          });

          await test.step('Living and Died stand over the list with their counts, and the departments stand folded with theirs', async () => {
            expect(living).toHaveLength(1640);
            expect(dead).toHaveLength(360);
            await expect(lives.getByRole('tab')).toHaveText(['Living 1,640', 'Died 360']);
            await expect(lives.getByRole('tab', { name: 'Living 1,640', exact: true })).toHaveAttribute('aria-selected', 'true');
            for (const [id, name] of [['administration', 'Administration'], ['agriculture', 'Agriculture'], ['engineering', 'Engineering'], ['medical', 'Medical'], ['science', 'Science']]) {
              await expect(fold(name, inDepartment(living, id).length)).toHaveAttribute('aria-expanded', 'false');
            }
            await expect(people).toHaveCount(0);
            await expect(chat.getByText('Turn 2: 1,640 alive. Rings show who you chose or found.', { exact: true })).toBeVisible();
            await page.screenshot({ path: `${PICTURES}/folded-${size.width}-${look}.png`, animations: 'disabled' });
          });

          const engineers = inDepartment(living, 'engineering');
          const list = chat.getByRole('listbox', { name: "Engineering, people of Aria Chen's colony", exact: true });
          await test.step('an open department draws 40 rows at a time inside a scroller of its own, each row 56 px high', async () => {
            await fold('Engineering', engineers.length).click();
            await expect(fold('Engineering', engineers.length)).toHaveAttribute('aria-expanded', 'true');
            await expect(people).toHaveCount(40);
            await expect(people.first()).toHaveAccessibleName(/^Mira Okafor, Engineer, Engineering, joined turn 1$/);
            expect((await people.first().boundingBox())!.height).toBe(56);
            const scroller = await list.evaluate(node => {
              const panel = node.parentElement!;
              return { view: panel.clientHeight, whole: panel.scrollHeight, sideways: panel.scrollWidth > panel.clientWidth };
            });
            expect(scroller.view).toBeLessThanOrEqual(336);
            expect(scroller.whole).toBe(engineers.length * 56);
            expect(scroller.sideways).toBe(false);
            await page.screenshot({ path: `${PICTURES}/department-open-${size.width}-${look}.png`, animations: 'disabled' });
          });

          await test.step("Tab reaches the open department's list, whose focus ring stands inside its scroller while no row is active or chosen", async () => {
            await fold('Engineering', engineers.length).focus();
            await page.keyboard.press('Tab');
            await expect(list).toBeFocused();
            expect(await list.getAttribute('aria-activedescendant')).toBeNull();
            await expect(list.locator('[aria-selected="true"]')).toHaveCount(0);
            const readRing = () => list.evaluate(node => {
              const style = getComputedStyle(node);
              return { shown: node.matches(':focus-visible'), line: style.outlineStyle, width: parseFloat(style.outlineWidth), offset: parseFloat(style.outlineOffset) };
            });
            // Under reduced motion every property still moves, over 0.01 ms: the ring's width and offset are read
            // once that move has ended, not in the frame focus arrived (where they still read 3 px and 0).
            await expect.poll(async () => {
              const settled = await readRing();
              return settled.width > 0 && settled.offset <= -settled.width;
            }).toBe(true);
            const ring = await readRing();
            expect(ring.shown).toBe(true);
            expect(ring.line).toBe('solid');
            expect(ring.width).toBeGreaterThan(0);
            // The scroller cuts what stands outside its edge: the ring is drawn inward.
            expect(ring.offset).toBeLessThanOrEqual(-ring.width);
          });

          await test.step('the arrow keys reach the last person of the department, and still 40 rows are drawn', async () => {
            await list.focus();
            await page.keyboard.press('End');
            const lastEngineer = engineers[engineers.length - 1];
            const active = rosters.locator(`[role="option"][data-person="${lastEngineer.agentId}"]`);
            await expect(active).toBeVisible();
            await expect(active).toHaveAttribute('aria-posinset', String(engineers.length));
            await expect(active).toHaveAttribute('aria-setsize', String(engineers.length));
            expect(await list.getAttribute('aria-activedescendant')).toBe(await active.getAttribute('id'));
            await expect(people).toHaveCount(40);
            await page.keyboard.press('Home');
            await expect(people.first()).toHaveAccessibleName(/^Mira Okafor,/);
          });

          await test.step('Died switches the list to the dead, each row with the turn they died', async () => {
            await lives.getByRole('tab', { name: 'Died 360', exact: true }).click();
            await expect(lives.getByRole('tab', { name: 'Died 360', exact: true })).toHaveAttribute('aria-selected', 'true');
            const deadEngineers = inDepartment(dead, 'engineering');
            await expect(fold('Engineering', deadEngineers.length)).toHaveAttribute('aria-expanded', 'true');
            await expect(people).toHaveCount(Math.min(40, deadEngineers.length));
            await expect(people.first()).toHaveAccessibleName(`${deadEngineers[0].name}, Engineer, Engineering, joined turn 1, died turn 2`);
            await expect(people.first().getByText('Died turn 2', { exact: true })).toBeVisible();
            expect((await people.first().boundingBox())!.height).toBe(76);
          });

          const found = living[777];
          const lost = dead[41];
          /** The people Find matches: every word typed stands in the name, the role or the department. */
          const matching = (query: string) => BIG.filter(agent => query.toLowerCase().split(/\s+/)
            .every(word => `${agent.name} ${agent.role} ${agent.department}`.toLowerCase().includes(word)));
          expect(matching(found.name)).toEqual([found]);
          expect(matching(lost.name)).toEqual([lost]);
          await test.step('Find shows its matches unfolded, on the side that has them', async () => {
            await find.fill(found.name);
            await expect(chat.getByText('1 person matches', { exact: true })).toBeVisible();
            await expect(lives.getByRole('tab', { name: 'Living 1', exact: true })).toHaveAttribute('aria-selected', 'true');
            await expect(lives.getByRole('tab', { name: 'Died 0', exact: true })).toBeDisabled();
            await expect(people).toHaveCount(1);
            // 40 rows or fewer stand open under their departments, as in a small colony: no department is a key.
            await expect(chat.getByRole('button', { name: /^(Administration|Agriculture|Engineering|Medical|Science), [\d,]+ (person|people)$/ })).toHaveCount(0);
            await find.fill(lost.name);
            await expect(lives.getByRole('tab', { name: 'Died 1', exact: true })).toHaveAttribute('aria-selected', 'true');
            await expect(people).toHaveCount(1);
            await expect(people.first()).toHaveAttribute('data-person', lost.agentId);
          });

          await test.step('a person chosen from Find stands in view in their own department once Find is emptied', async () => {
            await find.fill(found.name);
            await expect(people.first()).toHaveAttribute('data-person', found.agentId);
            await people.first().click();
            await expect(chat.getByRole('heading', { name: found.name, exact: true })).toBeVisible();
            if (size.width < 600) await chat.getByRole('button', { name: 'People', exact: true }).click();
            await find.fill('');
            await expect(lives.getByRole('tab', { name: 'Living 1,640', exact: true })).toHaveAttribute('aria-selected', 'true');
            const row = rosters.locator(`[role="option"][data-person="${found.agentId}"]`);
            await expect(row).toBeVisible();
            await expect.poll(() => standsInView(row)).toBe(true);
            await expect(row).toHaveAttribute('aria-selected', 'true');
            await expect(people).toHaveCount(40);
            const department = found.department.charAt(0).toUpperCase() + found.department.slice(1);
            await expect(fold(department, inDepartment(living, found.department).length)).toHaveAttribute('aria-expanded', 'true');
          });

          await test.step('a search that finds only the dead shows Died while it stands, and emptying Find shows the chosen person again', async () => {
            // The person chosen is among the living; the search finds one of the dead.
            await find.fill(lost.name);
            await expect(lives.getByRole('tab', { name: 'Died 1', exact: true })).toHaveAttribute('aria-selected', 'true');
            await expect(people.first()).toHaveAttribute('data-person', lost.agentId);
            await find.fill('');
            await expect(lives.getByRole('tab', { name: 'Living 1,640', exact: true })).toHaveAttribute('aria-selected', 'true');
            // Their department's scroller opens anew as the list folds again, and opens on them.
            const row = rosters.locator(`[role="option"][data-person="${found.agentId}"]`);
            await expect(row).toBeVisible();
            await expect.poll(() => standsInView(row)).toBe(true);
            await expect(row).toHaveAttribute('aria-selected', 'true');
          });

          await test.step("a search that leaves out the chosen person's department, and keeps the list folded, shows them again once emptied", async () => {
            // "Engineer" finds the 572 living engineers alone: still folded, with no Medical in it.
            const engineersFound = matching('Engineer');
            expect(engineersFound.every(agent => agent.department === 'engineering')).toBe(true);
            expect(found.department).not.toBe('engineering');
            await find.fill('Engineer');
            await expect(fold('Engineering', engineersFound.filter(agent => agent.alive).length)).toBeVisible();
            await expect(chat.getByRole('button', { name: /^Medical, / })).toHaveCount(0);
            await find.fill('');
            const department = found.department.charAt(0).toUpperCase() + found.department.slice(1);
            await expect(fold(department, inDepartment(living, found.department).length)).toHaveAttribute('aria-expanded', 'true');
            const row = rosters.locator(`[role="option"][data-person="${found.agentId}"]`);
            await expect(row).toBeVisible();
            await expect.poll(() => standsInView(row)).toBe(true);
            await expect(row).toHaveAttribute('aria-selected', 'true');
          });

          expect(await pageScrolls(page)).toBe(false);
        } finally {
          await context.close();
        }
      });
    }
  }

  for (const size of SIZES) {
    for (const look of LOOKS) {
      test(`a long archetype is cut before a row's count of people, which stands whole, ${size.width} px, ${look}`, async ({ browser }) => {
        const { context, page } = await open(browser, size, look, RUN_LONG, runLong());
        try {
          const chat = chatOf(page);
          const key = chat.getByRole('button', { name: "Aria Chen's colony, 1 of 3", exact: true });
          await expect(key).toBeVisible({ timeout: 30_000 });
          await key.click();
          const rows = pickerOf(page).getByRole('option');
          await expect(rows).toHaveCount(3);
          await page.screenshot({ path: `${PICTURES}/long-archetype-${size.width}-${look}.png`, animations: 'disabled' });
          for (const [at, count] of [[1, '3 people'], [2, 'Nobody until turn 1 ends']] as const) {
            const row = rows.nth(at);
            // The count is words of their own, in view inside the row and cut by no ellipsis.
            const words = row.getByText(count, { exact: true });
            await expect(words).toBeVisible();
            const [rowBox, box] = await Promise.all([row.boundingBox(), words.boundingBox()]);
            expect(box!.x + box!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width + 0.5);
            // Whole: no wider than its box (a pixel for the rounding of a fractional width).
            expect(await words.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
            // The archetype is what gives way.
            expect(await row.getByText(LONG_ARCHETYPE, { exact: true }).evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
          }
        } finally {
          await context.close();
        }
      });
    }
  }

  test("at 320 px with WCAG text spacing, a count too wide for its row is cut with an ellipsis inside the row", async ({ browser }) => {
    const { context, page } = await open(browser, { width: 320, height: 700 }, 'dark', RUN_LONG, runLong());
    try {
      const chat = chatOf(page);
      const key = chat.getByRole('button', { name: "Aria Chen's colony, 1 of 3", exact: true });
      await expect(key).toBeVisible({ timeout: 30_000 });
      // The letter and word spacing a reader may set (WCAG 2.2, 1.4.12) makes the words wider than the row allows.
      await page.addStyleTag({ content: '* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }' });
      await key.click();
      const rows = pickerOf(page).getByRole('option');
      await expect(rows).toHaveCount(3);
      await page.screenshot({ path: `${PICTURES}/count-spaced-320-dark.png`, animations: 'disabled' });
      const row = rows.nth(2);
      const words = row.getByText('Nobody until turn 1 ends', { exact: true });
      const fit = await words.evaluate(node => {
        const box = node.getBoundingClientRect();
        const line = node.parentElement!.getBoundingClientRect();
        return { cut: node.scrollWidth > node.clientWidth, overflow: getComputedStyle(node).textOverflow, right: box.right, lineRight: line.right };
      });
      // The archetype has given all its room: the count is still too wide, so it is cut, and the cut is shown.
      expect(fit.cut).toBe(true);
      expect(fit.overflow).toBe('ellipsis');
      expect(fit.right).toBeLessThanOrEqual(fit.lineRight + 0.5);
      const rowBox = (await row.boundingBox())!;
      expect(fit.right).toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5);
      // The row still names it whole.
      await expect(row).toHaveAccessibleName(`Mara Okonkwo, 3 of 3, ${LONG_ARCHETYPE}, nobody until turn 1 ends`);
    } finally {
      await context.close();
    }
  });

  test('scrolling an open department draws its rows again, and not the rest of the chat, 1440 px', async ({ browser }) => {
    const { context, page } = await open(browser, SIZES[0], 'dark', RUN_300, run300(), { countRenders: true });
    try {
      const chat = chatOf(page);
      const engineers = BIG.filter(agent => agent.alive && agent.department === 'engineering');
      const fold = chat.getByRole('button', { name: `Engineering, ${engineers.length.toLocaleString('en-US')} people`, exact: true });
      await expect(fold).toBeVisible({ timeout: 60_000 });
      const renders = () => page.evaluate(() => (window as unknown as { __chatPanelRenders: number }).__chatPanelRenders);
      const before = await renders();
      await fold.click();
      const list = chat.getByRole('listbox', { name: "Engineering, people of Aria Chen's colony", exact: true });
      const rows = list.getByRole('option');
      await expect(rows).toHaveCount(40);
      // Opening a department is a change of the chat's own: the count sees the panel drawn again.
      const opened = await renders();
      expect(opened).toBeGreaterThan(before);
      // Twelve scrolls of 20 rows each, each waited on until the rows drawn have moved with it.
      for (let step = 1; step <= 12; step += 1) {
        await list.evaluate((node, top) => {
          node.parentElement!.scrollTop = top;
        }, step * 20 * 56);
        // The window of 40 rows keeps the 6 rows in view in its middle: 17 rows above them.
        const first = Math.min(engineers.length - 40, step * 20 - 17);
        await expect(rows.first()).toHaveAttribute('aria-posinset', String(first + 1));
        await expect(rows).toHaveCount(40);
      }
      // The rows were drawn again twelve times; the panel around them was not (one draw is allowed for anything else).
      expect((await renders()) - opened).toBeLessThanOrEqual(1);
    } finally {
      await context.close();
    }
  });

  test('Ask the same… under another leader opens the picker, and the question goes to the leader chosen, 1440 px', async ({ browser }) => {
    const { context, page, chats } = await open(browser, SIZES[0], 'dark', RUN_24, run24());
    try {
      const chat = chatOf(page);
      const log = chat.getByRole('log');
      await chat.getByRole('option', { name: /^Mira Okafor,/ }).click({ timeout: 30_000 });
      const field = chat.getByRole('textbox', { name: 'Message to Mira', exact: true });
      await field.fill(QUESTION);
      await field.press('Enter');
      await expect(log.getByText('Reply 1 from the colony.')).toBeVisible();
      expect(chats[0].postDataJSON()).toMatchObject({ run: RUN_24, agentId: 'mira-okafor', leader: 'Aria Chen', message: QUESTION });

      const key = log.getByRole('button', { name: 'Ask the same…', exact: true });
      await key.click();
      const menu = log.getByRole('menu', { name: 'Ask the same…', exact: true });
      await expect(menu.getByRole('menuitem')).toHaveText(['Under another leader', 'Of someone else', 'Close']);
      // The log says each message once as it is added; the menu that opens in it is no message.
      const liveness = (node: Element) => node.closest('[aria-live]')?.getAttribute('aria-live') ?? null;
      await expect(log).toHaveAttribute('aria-live', 'polite');
      expect(await menu.getByRole('menuitem').first().evaluate(liveness)).toBe('off');
      await menu.getByRole('menuitem', { name: 'Under another leader', exact: true }).click();
      await expect(menu).toHaveCount(0);

      const picker = pickerOf(page);
      const search = picker.getByRole('combobox', { name: 'Find a colony…', exact: true });
      await expect(search).toBeFocused();
      // Nor is the picker, whose rows change as its list scrolls; its rows stand inside the log all the same.
      expect(await picker.evaluate(node => node.closest('[role="log"]') !== null)).toBe(true);
      expect(await picker.getByRole('option').first().evaluate(liveness)).toBe('off');
      expect(await search.evaluate(liveness)).toBe('off');
      // Every other colony Mira lives in: all but the one on screen and the one with nobody yet.
      await expect(picker.getByRole('option')).toHaveCount(22);
      await expect(picker.getByRole('option').first()).toHaveAccessibleName('Dietrich Voss, 2 of 24, The Engineer, 3 people');
      await page.screenshot({ path: `${PICTURES}/another-leader-1440-dark.png`, animations: 'disabled' });
      await page.keyboard.press('Escape');
      await expect(picker).toHaveCount(0);
      await expect(key).toBeFocused();

      await key.click();
      await menu.getByRole('menuitem', { name: 'Under another leader', exact: true }).click();
      await search.fill('Voss');
      await page.keyboard.press('Enter');
      await expect(picker).toHaveCount(0);
      await expect(log.getByText('Reply 2 from the colony.', { exact: true })).toBeVisible();
      expect(chats).toHaveLength(2);
      expect(chats[1].postDataJSON()).toMatchObject({ run: RUN_24, agentId: 'mira-okafor', leader: 'Dietrich Voss', message: QUESTION });
      // From 720 px of messages the two answers stand side by side, each under its own title, and
      // the switch between them is not drawn: the title is read in the second answer's own region.
      await expect(log.getByRole('region', { name: 'Mira under Dietrich Voss', exact: true }).getByText('Under Dietrich Voss', { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });

  test("on a phone the conversation's head carries the picker of the leaders the person lived under", async ({ browser }) => {
    const { context, page } = await open(browser, SIZES[1], 'light', RUN_24, run24());
    try {
      const chat = chatOf(page);
      await chat.getByRole('option', { name: /^Mira Okafor,/ }).click({ timeout: 30_000 });
      const key = chat.getByRole('button', { name: 'Under Aria Chen, 1 of 24', exact: true });
      await expect(key).toBeVisible();
      await key.click();
      const picker = pickerOf(page);
      // The colonies Mira lives in: every one but the colony with nobody yet.
      await expect(picker.getByRole('option')).toHaveCount(23);
      await page.screenshot({ path: `${PICTURES}/head-picker-390-light.png`, animations: 'disabled' });
      // Shift+Tab from the search reaches the head's key, and Escape there closes the picker with focus on the key.
      await expect(picker.getByRole('combobox', { name: 'Find a colony…', exact: true })).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(key).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(picker).toHaveCount(0);
      await expect(key).toBeFocused();
      await expect(key).toHaveAttribute('aria-expanded', 'false');
      await key.click();
      await picker.getByRole('combobox', { name: 'Find a colony…', exact: true }).fill('Voss');
      await page.keyboard.press('Enter');
      await expect(chat.getByRole('button', { name: 'Under Dietrich Voss, 2 of 24', exact: true })).toBeFocused();
      // The conversation there is Mira's own in that colony, with nothing asked yet.
      await expect(chat.getByRole('log', { name: "Conversation with Mira Okafor in Dietrich Voss's colony", exact: true })).toBeAttached();
      await expect(chat.getByText(/ · Dietrich Voss's colony · Simulated person$/)).toBeVisible();
      expect(await pageScrolls(page)).toBe(false);

      // Tomas Reyes does not live in the colony of one: its picker lists one colony fewer.
      await chat.getByRole('button', { name: 'People', exact: true }).click();
      await chat.getByRole('option', { name: /^Tomas Reyes,/ }).click();
      await chat.getByRole('button', { name: 'Under Dietrich Voss, 2 of 24', exact: true }).click();
      await expect(picker.getByRole('option')).toHaveCount(22);
    } finally {
      await context.close();
    }
  });
});
