/**
 * The Visualization tab (issue #449): the fields take the screen.
 *
 * Two servers hold the runs. The first (tests-e2e/support/viz-replay-server.ts,
 * port 3466) stores one finished Mars Genesis pair run, with a second that
 * adds a third commander to the same colonies; the spec reads the same stored
 * stream from the server's replay route to know each turn's deaths, their
 * causes and the morale changes of each commander's outcomes. The second
 * (tests-e2e/support/run-view-server.ts, port 3507, started with
 * RUN_VIEW_FIXTURE=1) stores the hosted demo's example run, the same run with
 * a tool the judge turned down, and runs of 24 and 300 leaders made from it.
 * /sim?replay=<id>&tab=viz plays a run through the server's own replay route.
 *
 * The decided screen (docs/design/visualization-2026-12-14/DECISIONS.md):
 * - The fields take at least 60% of the tab's own height, wholly inside it, in
 *   all five views, at 2, 24 and 300 leaders, in both looks, at 390 and
 *   1440 px; one row holds the views, Find and the events menu.
 * - Above each field its leader's number, name and archetype, the turn, the
 *   year and how many are alive; under it morale, food, deaths and population,
 *   each with its change. Mood mix, ages and departments open from the field's
 *   own key, which Escape and a press outside close.
 * - The timeline marks the current turn and the events of each turn. Speed,
 *   Diff, Help, full size, the keyboard list, Latest and the saved-run line
 *   stay.
 * - Forge marks approved and rejected tools by shape and colour, joins a tool
 *   to the department that used it again by a line, and the key says both.
 *   Mood rings each person in the colour of their mood and the key names the
 *   moods. Divergence says how many people are alive in one colony only.
 * - More than two leaders: a ranked list with a figure each, sorted by it, and
 *   two chosen leaders' fields side by side; it holds at 300 and scrolls
 *   inside itself. On a phone the same list picks the one field shown.
 *
 * The stored pair run:
 * - The fields draw the run's Game of Life tiles, which change with the turn
 *   and while the turn plays.
 * - On a phone, where one leader shows at a time, the other leader's field
 *   draws its tiles when shown, and so does a field shown again after the turn
 *   changed.
 * - With three commanders, choosing another leader in the list draws that
 *   leader's colony in the field.
 * - The turn story says what each commander chose, and a turn with deaths or a
 *   morale crack says so: the deaths with their cause, and with the largest
 *   cause's own count when the turn has several.
 * - The turn story's sentence names each side's losses that turn: no negative
 *   count, and each count with its own noun.
 * - Ecology names the replay's food, water, power and volume it tints by, and
 *   the tiles draw under its quadrants.
 * - The grid settings offer only switches that change something.
 *
 * Each width and look saves pictures into test-pictures/viz-living-grid/,
 * which CI uploads.
 */
import { mkdirSync } from 'node:fs';
import { test, expect, type Browser, type Locator, type Page, type APIRequestContext } from '@playwright/test';
import { boxesOf, holdReads } from '../support/waiting-screens.js';
import { GREY_MOVED, changedShare, greysOf } from '../support/field-change.js';
import { REJECTED_TOOL, RUN_LABELS } from '../support/run-view.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on local servers of their own.');

const SERVER = 'http://127.0.0.1:3466';
const DECIDED = 'http://127.0.0.1:3507';
const PICTURES = 'test-pictures/viz-living-grid';
const ARIA = 'Aria Chen';
const DIETRICH = 'Dietrich Voss';
const YUKI = 'Yuki Tanaka';

// A press that cannot land fails with its reason instead of holding the test to its end.
test.use({ baseURL: SERVER, deviceScaleFactor: 2, actionTimeout: 20_000 });
test.beforeAll(() => { mkdirSync(PICTURES, { recursive: true }); });

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const WIDTHS = [PHONE, WIDE] as const;
const LOOKS = ['light', 'dark'] as const;
type Look = typeof LOOKS[number];
const VIEWS = ['living', 'mood', 'forge', 'ecology', 'divergence'] as const;
type View = typeof VIEWS[number];

interface SimFrame {
  type: string;
  leader: string;
  data: Record<string, unknown>;
}

interface StoredRun {
  id: string;
  frames: SimFrame[];
  turns: number;
}

/** The sim frames a stored run's replay route sends. */
async function framesOf(request: APIRequestContext, server: string, id: string): Promise<SimFrame[]> {
  const replay = await request.get(`${server}/sessions/${encodeURIComponent(id)}/replay`);
  expect(replay.ok()).toBe(true);
  const frames: SimFrame[] = [];
  for (const chunk of (await replay.text()).split('\n\n')) {
    const event = /^event: (.+)$/m.exec(chunk)?.[1];
    const data = /^data: (.+)$/m.exec(chunk)?.[1];
    if (event === 'sim' && data) frames.push(JSON.parse(data) as SimFrame);
  }
  return frames;
}

/**
 * A stored run's id and the frames its replay route sends. The server stores
 * two: the pair run, and the same colonies with a third commander.
 */
async function storedRun(request: APIRequestContext, commanders = 2): Promise<StoredRun> {
  const res = await request.get(`${SERVER}/sessions`);
  expect(res.ok()).toBe(true);
  const { sessions } = await res.json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(2);
  for (const { id } of sessions) {
    const frames = await framesOf(request, SERVER, id);
    if (new Set(frames.map(f => f.leader)).size !== commanders) continue;
    const turns = Math.max(...frames.filter(f => f.type === 'systems_snapshot').map(f => Number(f.data.turn)));
    return { id, frames, turns };
  }
  throw new Error(`The server stores no run with ${commanders} commanders.`);
}

interface TurnFacts {
  /** Deaths the turn's systems_snapshot counts. */
  deaths: number;
  /** The turn_done frame's causes of those deaths, when it names any. */
  causes?: Record<string, number>;
  /** The morale changes of the commander's outcomes this turn, added up. */
  morale: number;
  /** True when the commander made a decision this turn. */
  decided: boolean;
}

function turnFacts(run: StoredRun, leader: string, turn: number): TurnFacts {
  const mine = run.frames.filter(f => f.leader === leader && Number(f.data.turn) === turn);
  const causes = mine.find(f => f.type === 'turn_done')?.data.deathCauses as Record<string, number> | undefined;
  const snapshot = mine.find(f => f.type === 'systems_snapshot');
  const morale = mine
    .filter(f => f.type === 'outcome')
    .reduce((sum, f) => sum + Number((f.data.systemDeltas as Record<string, number> | undefined)?.morale ?? 0), 0);
  return {
    deaths: Number(snapshot?.data.deaths ?? 0),
    causes,
    morale,
    decided: mine.some(f => f.type === 'decision_made' && String(f.data.decision ?? '').length > 0),
  };
}

/** The cause with the most deaths, the first named on a tie. */
function dominantCause(causes: Record<string, number>): string {
  let best = '';
  let most = 0;
  for (const [cause, n] of Object.entries(causes)) {
    if (n > most) { best = cause; most = n; }
  }
  return best;
}

async function useLook(page: Page, look: Look): Promise<void> {
  await page.addInitScript((t) => { window.localStorage.setItem('paracosm-theme', t); }, look);
}

const replayUrl = (id: string) => `/sim?replay=${encodeURIComponent(id)}&tab=viz`;
const tab = (page: Page) => page.locator('#tabpanel-viz');
/** A leader's field: the first chosen leader's is side a, the second's side b. */
const fieldOf = (page: Page, side: 'a' | 'b') => page.getByTestId(`living-colony-field-${side}`);
const shows = (page: Page, name: string, turn: number | RegExp = /\d+/) =>
  page.getByRole('img', { name: new RegExp(`^${name} colony, turn ${typeof turn === 'number' ? turn : turn.source}\\.`) });

/** Opens the replay on the Viz tab and waits until the first leader's field shows its last turn. */
async function openReplay(page: Page, run: StoredRun): Promise<void> {
  await page.goto(replayUrl(run.id));
  await expect(shows(page, ARIA, run.turns)).toBeAttached({ timeout: 30_000 });
}

/** Steps the replay from turn `from` to turn `to` with the Previous and Next keys. */
async function stepTurns(page: Page, from: number, to: number): Promise<void> {
  const key = page.getByRole('button', { name: to < from ? 'Previous turn' : 'Next turn', exact: true });
  for (let t = from; t !== to; t += to < from ? -1 : 1) await key.click();
  await expect(shows(page, ARIA, to)).toBeAttached();
}

/**
 * The share of a field's points that a tile, a person or a mark covers: those
 * whose grey level stands apart from the field's ground, its most common grey,
 * by more than GREY_MOVED. A field with no tiles is its ground alone.
 */
async function drawnShare(page: Page, field: Locator): Promise<number> {
  const greys = await greysOf(page, field);
  const counts = new Map<number, number>();
  for (const grey of greys) counts.set(grey, (counts.get(grey) ?? 0) + 1);
  const ground = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  return greys.filter(grey => Math.abs(grey - ground) > GREY_MOVED).length / Math.max(1, greys.length);
}

/** Chooses a view: a tab of the row from 600 px, the views menu on a phone. */
async function chooseView(page: Page, view: View): Promise<void> {
  const menu = tab(page).getByRole('combobox', { name: 'Grid viz mode' });
  if (await menu.isVisible()) {
    await menu.selectOption(view);
    await expect(menu).toHaveValue(view);
    return;
  }
  const key = tab(page).locator(`[data-grid-mode="${view}"]`);
  await key.click();
  await expect(key).toHaveAttribute('aria-selected', 'true');
}

/** Opens the Turn story panel under the row. */
async function openTurnStory(page: Page): Promise<void> {
  const key = tab(page).getByRole('button', { name: 'Turn story', exact: true });
  if (!await key.isVisible()) await tab(page).getByRole('button', { name: /^Show (more|advanced) tools/ }).click();
  await tab(page).getByRole('button', { name: 'Turn story', exact: true }).click();
  await expect(tab(page).getByRole('region', { name: 'Turn story' })).toBeVisible();
}

// ── The decided screen, on the run view's stored runs ─────────────────────

const RUNS = [
  { run: 'example' as const, leaders: 2, turns: 6 },
  { run: 'leaders24' as const, leaders: 24, turns: 3 },
  { run: 'leaders300' as const, leaders: 300, turns: 2 },
];

/** Each stored run's leaders and turns (tests-e2e/support/run-view-server.ts). */
const SHAPES: Record<keyof typeof RUN_LABELS, { leaders: number; turns: number }> = {
  example: { leaders: 2, turns: 6 },
  rejected: { leaders: 2, turns: 6 },
  leaders24: { leaders: 24, turns: 3 },
  leaders300: { leaders: 300, turns: 2 },
  single: { leaders: 1, turns: 3 },
  ordersAndModels: { leaders: 2, turns: 6 },
  noOrders: { leaders: 2, turns: 6 },
};

/** Opens one of the run view server's stored runs on the Viz tab, in a context of its own. */
async function openDecided(browser: Browser, run: keyof typeof RUN_LABELS, size: { width: number; height: number }, look: Look, touch = false): Promise<Page> {
  const context = await browser.newContext({
    baseURL: DECIDED, viewport: size, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC', hasTouch: touch, isMobile: touch,
  });
  await context.addInitScript(theme => {
    window.localStorage.setItem('paracosm-theme', theme);
    // Each open starts from the Living view.
    window.localStorage.removeItem('paracosm:gridMode');
  }, look);
  const page = await context.newPage();
  const answer = await page.request.get('/sessions');
  expect(answer.ok()).toBe(true);
  const { sessions } = await answer.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const stored = sessions.find(session => session.scenarioName === RUN_LABELS[run]);
  expect(stored, `the server stores "${RUN_LABELS[run]}"`).toBeDefined();
  await page.goto(`/sim?replay=${encodeURIComponent(stored!.id)}&tab=viz`);
  const { leaders, turns } = SHAPES[run];
  // A run of 300 leaders plays its 6,904 events in on a runner another test may share.
  const wait = leaders > 100 ? 300_000 : 60_000;
  if (leaders > 2) await expect(leaderRows(page)).toHaveCount(leaders, { timeout: wait });
  await expect(shows(page, ARIA, turns)).toBeAttached({ timeout: wait });
  return page;
}

/** The ranked list's rows, one a leader. */
const leaderRows = (page: Page) => page.getByTestId('leader-list').locator('li[data-leader]');

/** Every field the tab shows, as boxes, with the tab's own box. */
async function fieldBoxes(page: Page) {
  return page.evaluate(() => {
    const panel = document.getElementById('tabpanel-viz')!.getBoundingClientRect();
    const fields = Array.from(document.querySelectorAll('#tabpanel-viz [data-testid^="living-colony-field-"]'))
      .map(field => field.getBoundingClientRect())
      .filter(box => box.width > 0 && box.height > 0)
      .map(box => ({ top: box.top, bottom: box.bottom, left: box.left, right: box.right, height: box.height }));
    return { tab: { top: panel.top, bottom: panel.bottom, height: panel.height }, fields, pageScroll: document.documentElement.scrollHeight - window.innerHeight };
  });
}

const decided = process.env.RUN_VIEW_FIXTURE === '1';

test.describe('the decided screen', () => {
  test.skip(!decided, "Set RUN_VIEW_FIXTURE=1 to start the run view's stored runs (playwright.config.ts).");

  for (const { run, leaders } of RUNS) {
    for (const size of WIDTHS) {
      test(`at ${leaders} leaders and ${size.width} px the fields take 60% of the tab's height in all five views, under one row, in both looks`, async ({ browser }) => {
        test.setTimeout(leaders > 100 ? 900_000 : 240_000);
        for (const look of LOOKS) {
          const page = await openDecided(browser, run, size, look, size === PHONE);
          try {
            // One row: the views, Find and the events menu stand side by side.
            const row = [
              size === PHONE ? tab(page).getByRole('combobox', { name: 'Grid viz mode' }) : tab(page).getByRole('tablist', { name: 'Grid viz mode' }),
              tab(page).getByRole('button', { name: 'Find a person', exact: true }),
              tab(page).getByRole('combobox', { name: 'Events shown' }),
            ];
            const tops: number[] = [];
            for (const part of row) {
              await expect(part).toBeInViewport();
              const box = (await part.boundingBox())!;
              tops.push(box.y + box.height / 2);
            }
            expect(Math.max(...tops) - Math.min(...tops), 'the views, Find and the events menu are one row').toBeLessThanOrEqual(8);

            for (const view of VIEWS) {
              await chooseView(page, view);
              await page.waitForTimeout(700);
              await page.screenshot({ path: `${PICTURES}/decided-${leaders}-${size.width}-${look}-${view}.png` });
              const { tab: panel, fields } = await fieldBoxes(page);
              // Two fields side by side from 600 px, one on a phone.
              expect(fields, `${view}: the fields shown`).toHaveLength(size === PHONE ? 1 : 2);
              for (const box of fields) {
                expect(box.height / panel.height, `${view}: a field's share of the tab's height`).toBeGreaterThanOrEqual(0.6);
                expect(box.top, `${view}: the field starts inside the tab`).toBeGreaterThanOrEqual(panel.top - 1);
                expect(box.bottom, `${view}: the field ends inside the tab`).toBeLessThanOrEqual(panel.bottom + 1);
              }
            }
            expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs past the window').toBeLessThanOrEqual(size.width);

            // The rows round the fields stand in the tab with them: in Living, the
            // timeline's keys on a phone, and the timeline, key line and keyboard
            // list at 1440, before any scroll.
            await chooseView(page, 'living');
            await page.waitForTimeout(300);
            const panel = (await fieldBoxes(page)).tab;
            const inTab = async (part: Locator, what: string) => {
              const box = (await part.boundingBox())!;
              expect(box, `${what} is drawn`).not.toBeNull();
              expect(box.y + box.height, `${what} ends inside the tab`).toBeLessThanOrEqual(panel.bottom + 1);
            };
            await inTab(tab(page).getByRole('button', { name: /^(Play|Pause)$/ }), 'the play key');
            // No figure under a field is cut: each label, value and change stands whole in its box.
            const cut = await tab(page).getByTestId('viz-field-figures').locator('dt, dd').evaluateAll(parts => parts
              .filter(part => (part as HTMLElement).offsetParent !== null && part.scrollWidth > part.clientWidth + 1)
              .map(part => part.textContent ?? ''));
            expect(cut, 'no figure is cut').toEqual([]);
            if (size === PHONE) {
              // On a phone the key line and the keyboard list fold behind More's Key key and open under
              // the timeline, and the timeline carries no marks without their counts.
              await expect(tab(page).getByTestId('tile-key')).toHaveCount(0);
              await expect(tab(page).getByTestId('viz-timeline').locator('[data-event-kind]')).toHaveCount(0);
              await tab(page).getByRole('button', { name: /^Show more tools/ }).click();
              await tab(page).getByRole('button', { name: 'Key', exact: true }).click();
              const key = tab(page).getByRole('region', { name: 'Key', exact: true });
              await expect(key.getByTestId('tile-key')).toBeVisible();
              await expect(key.getByTestId('viz-keyboard-list')).toBeVisible();
              const timeline = (await tab(page).getByTestId('viz-timeline').boundingBox())!;
              expect((await key.boundingBox())!.y, 'the key opens under the timeline').toBeGreaterThanOrEqual(timeline.y + timeline.height - 1);
            }
            if (size === WIDE) {
              await inTab(tab(page).getByTestId('viz-timeline'), 'the timeline');
              await inTab(tab(page).getByTestId('tile-key'), 'the key line');
              await inTab(tab(page).getByTestId('viz-keyboard-list'), 'the keyboard list');
            }
          } finally {
            await page.context().close();
          }
        }
      });
    }
  }

  for (const look of LOOKS) {
    test(`above each field its leader, turn, year and people, under it four figures with their change, at 1440 in the ${look} look`, async ({ browser }) => {
      test.setTimeout(120_000);
      const page = await openDecided(browser, 'example', WIDE, look);
      try {
        const heads = tab(page).getByTestId('viz-field-head');
        await expect(heads).toHaveCount(2);
        for (const [index, [name, archetype]] of [[ARIA, 'The Visionary'], [DIETRICH, 'The Engineer']].entries()) {
          const head = heads.nth(index);
          await expect(head).toContainText(new RegExp(`^${index + 1}\\s*${name}`));
          await expect(head).toContainText(archetype);
          await expect(head).toContainText(/Turn 6 of 6, \d{4}/);
          await expect(head).toContainText(/\d+ alive/);
          const alive = Number(/(\d+) alive/.exec((await head.textContent()) ?? '')?.[1]);

          const figures = tab(page).getByTestId('viz-field-figures').nth(index);
          await expect(figures.locator('dt')).toHaveText(['Morale', 'Food', 'Deaths', 'Population']);
          for (const change of await figures.locator('[data-figure-change]').allTextContents()) {
            expect(change, 'each figure says its change').toMatch(/(up|down) \d|no change|not sent/);
          }
          // The population figure counts the people the head says are alive.
          const population = await figures.locator('[data-figure="population"] [data-figure-value]').textContent();
          expect(Number(population)).toBe(alive);
        }
        await page.screenshot({ path: `${PICTURES}/heads-and-figures-1440-${look}.png` });

        // The field's own key opens its mood mix, ages and departments; Escape and a press outside close it.
        const key = heads.nth(0).getByRole('button', { name: 'Mood, ages, departments', exact: true });
        await key.click();
        const details = tab(page).getByRole('dialog', { name: `${ARIA}: mood, ages, departments` });
        await expect(details).toBeVisible();
        await expect(details).toContainText(/Mood mix/i);
        await expect(details).toContainText(/age/i);
        await expect(details.getByLabel('Department breakdown', { exact: true })).toBeVisible();
        await page.screenshot({ path: `${PICTURES}/field-key-1440-${look}.png` });
        await page.keyboard.press('Escape');
        await expect(details).toBeHidden();
        await expect(key, 'Escape hands focus back to the key').toBeFocused();
        await key.click();
        await expect(details).toBeVisible();
        await tab(page).getByTestId('viz-timeline').click({ position: { x: 4, y: 4 } });
        await expect(details, 'a press outside closes it').toBeHidden();
      } finally {
        await page.context().close();
      }
    });
  }

  test('the timeline marks the current turn and each turn’s events, and speed, Diff, Help, full size, the keyboard list, Latest and the saved-run line stay', async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openDecided(browser, 'example', WIDE, 'dark');
    try {
      const turns = tab(page).getByRole('list', { name: 'Turns' }).getByRole('listitem');
      await expect(turns).toHaveCount(6);
      const current = tab(page).getByRole('list', { name: 'Turns' }).locator('[aria-current="step"]');
      await expect(current).toHaveCount(1);
      await expect(current).toContainText(/^6/);
      await tab(page).getByRole('button', { name: 'Previous turn', exact: true }).click();
      await expect(current).toContainText(/^5/);
      await expect(shows(page, ARIA, 5)).toBeAttached();
      // Each turn's events stand under it, and the key beside the line says what each mark is.
      await expect(turns.nth(1).locator('[data-event-kind]').first()).toBeVisible();
      for (const kind of ['Births', 'Deaths', 'Forges', 'Crises']) await expect(tab(page).getByTestId('viz-timeline')).toContainText(kind);

      await expect(tab(page).getByRole('combobox', { name: 'Playback speed' })).toBeVisible();
      await expect(tab(page).getByRole('button', { name: /diff overlay \(D\)$/ })).toBeVisible();
      await expect(tab(page).getByRole('button', { name: 'Open help overlay (shortcut: ?)' })).toBeVisible();
      await expect(fieldOf(page, 'a').getByRole('button', { name: 'Focus this panel' })).toBeVisible();
      await expect(tab(page).locator('kbd', { hasText: 'space' })).toBeVisible();
      await expect(tab(page).getByRole('button', { name: /^Jump to latest turn/ })).toBeVisible();
      // The saved-run line under the header is Watch's: the run, when it was saved, and that no model is called.
      const savedRun = page.getByRole('status').filter({ hasText: /^Watching a saved run/ });
      await expect(savedRun).toBeInViewport();
      await expect(savedRun).toContainText(/No model is called\.$/);
      const header = (await page.locator('#root').getByRole('banner').boundingBox())!;
      expect((await savedRun.boundingBox())!.y, 'the saved-run line stands under the header').toBeGreaterThanOrEqual(header.y + header.height - 1);
      await page.screenshot({ path: `${PICTURES}/timeline-turn-5-1440-dark.png` });
    } finally {
      await page.context().close();
    }
  });

  for (const look of LOOKS) {
    test(`Forge marks approved and rejected tools apart, joins a tool to its later use by a line, and the key says both, in the ${look} look`, async ({ browser, request }) => {
      test.setTimeout(120_000);
      const page = await openDecided(browser, 'rejected', WIDE, look);
      try {
        await chooseView(page, 'forge');
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${PICTURES}/forge-1440-${look}.png` });
        // Dietrich Voss's tools up to the last turn: the one the judge turned down among them.
        const marks = fieldOf(page, 'b').locator('button[data-trace-mark][data-kind="tool"]');
        const rejected = marks.and(page.locator('[data-verdict="rejected"]'));
        const approved = marks.and(page.locator('[data-verdict="approved"]'));
        await expect(rejected).toHaveCount(1);
        await expect(rejected).toHaveAccessibleName(new RegExp(REJECTED_TOOL));
        expect(await approved.count()).toBeGreaterThan(0);
        // Apart by shape (a cross against a filled core) and by colour.
        await expect(rejected.locator('svg [class*="cross"]')).toHaveCount(1);
        await expect(approved.first().locator('svg [class*="core"]')).toHaveCount(1);
        const colours = await Promise.all([rejected, approved.first()].map(mark => mark.locator('svg').evaluate(svg =>
          getComputedStyle(svg.querySelector('[class*="cross"], [class*="core"]')!).stroke + getComputedStyle(svg.querySelector('[class*="plate"]')!).stroke)));
        expect(colours[0], 'a rejected tool is drawn in another colour').not.toBe(colours[1]);

        // A line where a department used a tool again on a later turn, when the run did.
        const sessions = await (await request.get(`${DECIDED}/sessions`)).json() as { sessions: Array<{ id: string; scenarioName?: string }> };
        const id = sessions.sessions.find(one => one.scenarioName === RUN_LABELS.rejected)!.id;
        const reused = (await framesOf(request, DECIDED, id)).some(frame => frame.type === 'specialist_done' &&
          ((frame.data.forgedTools as Array<Record<string, unknown>> | undefined) ?? []).some(tool =>
            typeof tool.firstForgedTurn === 'number' && tool.firstForgedTurn < Number(frame.data.turn)));
        if (reused) expect(await tab(page).locator('[data-reuse-line]').count(), 'a line for each later use').toBeGreaterThan(0);

        const key = tab(page).getByTestId('tile-key');
        await expect(key).toContainText('Tool');
        await expect(key).toContainText('Rejected tool');
        await expect(key).toContainText(/Line: a tool used again/);
      } finally {
        await page.context().close();
      }
    });
  }

  test('Mood rings each person in their mood’s colour and the key names the moods; Divergence says how many are alive in one colony only', async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openDecided(browser, 'example', WIDE, 'dark');
    try {
      await chooseView(page, 'mood');
      await expect(tab(page).getByTestId('tile-key')).toContainText(/Outer ring: mood/);
      await expect(tab(page).getByTestId('tile-key')).toContainText(/anxious|positive|neutral|hopeful|negative|defiant|resigned/);
      await chooseView(page, 'divergence');
      const count = Number(/(\d+)/.exec((await tab(page).locator('[data-grid-mode="divergence"]').textContent()) ?? '')?.[1] ?? 0);
      await expect(tab(page).getByTestId('tile-key')).toContainText(
        count === 1 ? '1 person is alive in one colony and not in the other.' : `${count} people are alive in one colony and not in the other.`);
      await page.screenshot({ path: `${PICTURES}/divergence-1440-dark.png` });
    } finally {
      await page.context().close();
    }
  });

  for (const look of LOOKS) {
    test(`24 leaders: a ranked list with a figure each, sorted by it, and two chosen fields side by side, at 1440 in the ${look} look`, async ({ browser }) => {
      test.setTimeout(150_000);
      const page = await openDecided(browser, 'leaders24', WIDE, look);
      try {
        await page.screenshot({ path: `${PICTURES}/leaders-24-1440-${look}.png` });
        const figures = async () => (await leaderRows(page).locator('[data-figure-value]').allTextContents()).map(text => parseFloat(text));
        const high = await figures();
        expect(high).toHaveLength(24);
        expect(high, 'the highest figure stands first').toEqual([...high].sort((a, b) => b - a));
        await tab(page).getByRole('button', { name: /^Highest first/ }).click();
        const low = await figures();
        expect(low, 'the lowest figure stands first').toEqual([...low].sort((a, b) => a - b));

        // The chosen leader takes the first field and the amber, the one beside it the second and the teal.
        await expect(leaderRows(page).filter({ hasText: ARIA })).toHaveAttribute('data-tone', 'a');
        await expect(leaderRows(page).filter({ hasText: DIETRICH })).toHaveAttribute('data-tone', 'b');
        await expect(shows(page, ARIA)).toBeAttached();
        await expect(shows(page, DIETRICH)).toBeAttached();
        await leaderRows(page).filter({ hasText: /\bLeader 12\b/ }).getByRole('button', { name: /^Leader 12\b/ }).click();
        await expect(shows(page, 'Leader 12')).toBeAttached();
        await expect(leaderRows(page).filter({ hasText: /\bLeader 12\b/ })).toHaveAttribute('data-tone', 'a');
        await leaderRows(page).filter({ hasText: /\bLeader 7\b/ }).getByRole('button', { name: 'Set Leader 7 beside the chosen leader' }).click();
        await expect(shows(page, 'Leader 7')).toBeAttached();
        await page.screenshot({ path: `${PICTURES}/leaders-24-chosen-1440-${look}.png` });
      } finally {
        await page.context().close();
      }
    });
  }

  test('300 leaders each have a row in a list that scrolls inside itself, and one is found by name', async ({ browser }) => {
    test.setTimeout(600_000);
    const page = await openDecided(browser, 'leaders300', WIDE, 'dark');
    try {
      const list = page.getByTestId('leader-list');
      const sizes = await list.evaluate(element => ({ scroll: element.scrollHeight, client: element.clientHeight }));
      expect(sizes.scroll, 'the list scrolls inside itself').toBeGreaterThan(sizes.client);
      expect((await fieldBoxes(page)).pageScroll, 'the page itself does not scroll').toBeLessThanOrEqual(0);
      // The two leaders on screen stay in the list's view, framed in their colours with their rank, wherever it is scrolled.
      for (const at of ['start', 'middle', 'end'] as const) {
        await list.evaluate((element, where) => {
          element.scrollTop = where === 'start' ? 0 : where === 'middle' ? element.scrollHeight / 2 : element.scrollHeight;
        }, at);
        await page.waitForTimeout(200);
        const view = (await list.boundingBox())!;
        for (const tone of ['a', 'b'] as const) {
          const row = list.locator(`li[data-tone="${tone}"]`);
          await expect(row).toHaveCount(1);
          const box = (await row.boundingBox())!;
          expect(box.y >= view.y - 1 && box.y + box.height <= view.y + view.height + 1,
            `scrolled to its ${at}, the list shows the ${tone === 'a' ? 'first' : 'second'} chosen leader's row`).toBe(true);
          await expect(row).toContainText(/^\s*\d+/);
        }
      }
      await list.evaluate(element => { element.scrollTop = 0; });
      await page.screenshot({ path: `${PICTURES}/leaders-300-1440-dark.png` });
      await tab(page).getByRole('searchbox', { name: 'Find a leader' }).fill('Leader 217');
      await expect(leaderRows(page)).toHaveCount(1);
      await leaderRows(page).getByRole('button', { name: /^Leader 217\b/ }).click();
      await expect(shows(page, 'Leader 217')).toBeAttached();
    } finally {
      await page.context().close();
    }
  });

  test('on a phone the same list picks the one field shown', async ({ browser }) => {
    test.setTimeout(150_000);
    const page = await openDecided(browser, 'leaders24', PHONE, 'dark', true);
    try {
      const key = tab(page).getByRole('button', { name: /^Leaders/ });
      await expect(key).toHaveAttribute('aria-expanded', 'false');
      await key.tap();
      await expect(page.getByTestId('leader-list')).toBeVisible();
      await page.screenshot({ path: `${PICTURES}/leaders-24-list-390-dark.png` });
      await leaderRows(page).filter({ hasText: /\bLeader 12\b/ }).getByRole('button', { name: /^Leader 12\b/ }).tap();
      await expect(shows(page, 'Leader 12')).toBeVisible();
      await expect(page.getByTestId('leader-list'), 'the list folds once a leader is picked').toBeHidden();
      expect((await fieldBoxes(page)).fields).toHaveLength(1);
      await page.screenshot({ path: `${PICTURES}/leaders-24-picked-390-dark.png` });
    } finally {
      await page.context().close();
    }
  });
});

// ── The stored pair run ────────────────────────────────────────────────────

for (const size of WIDTHS) {
  for (const look of LOOKS) {
    test(`a replay draws the run's tiles, which change with the turn and as it plays, at ${size.width} in the ${look} look`, async ({ page, request }) => {
      test.setTimeout(90_000);
      const run = await storedRun(request);
      await page.setViewportSize(size);
      await useLook(page, look);
      await openReplay(page, run);
      await page.waitForTimeout(1_000);
      await page.screenshot({ path: `${PICTURES}/replay-${size.width}-${look}.png` });

      const sides: Array<'a' | 'b'> = size === WIDE ? ['a', 'b'] : ['a'];
      for (const side of sides) expect(await drawnShare(page, fieldOf(page, side)), `field ${side} draws its tiles`).toBeGreaterThan(0.05);

      // One turn back, the tiles change.
      const atLast = await Promise.all(sides.map(side => greysOf(page, fieldOf(page, side))));
      await stepTurns(page, run.turns, run.turns - 1);
      await page.waitForTimeout(800);
      const oneBack = await Promise.all(sides.map(side => greysOf(page, fieldOf(page, side))));
      // Each field shown draws its own turn's tiles.
      for (const i of sides.keys()) expect(changedShare(atLast[i], oneBack[i]), `field ${i + 1}: the tiles change with the turn`).toBeGreaterThan(0.01);

      // A jump to turn 1 draws turn 1.
      await tab(page).getByRole('slider', { name: 'Scrub timeline' }).press('Home');
      await expect(shows(page, ARIA, 1)).toBeAttached();
      await page.waitForTimeout(800);
      expect(await drawnShare(page, fieldOf(page, 'a'))).toBeGreaterThan(0.02);

      // Played, the turn's tiles step: two readings a second apart differ.
      await tab(page).getByRole('button', { name: 'Play', exact: true }).click();
      await page.waitForTimeout(500);
      const playing = await greysOf(page, fieldOf(page, 'a'));
      await page.waitForTimeout(1_000);
      expect(changedShare(playing, await greysOf(page, fieldOf(page, 'a'))), 'the field moves while the run plays').toBeGreaterThan(0.005);
      await page.screenshot({ path: `${PICTURES}/replay-playing-${size.width}-${look}.png` });
    });
  }
}

for (const look of LOOKS) {
  test(`on a phone, a leader's field that was hidden draws its tiles when shown, at 390 in the ${look} look`, async ({ page, request }) => {
    const run = await storedRun(request);
    await page.setViewportSize(PHONE);
    await useLook(page, look);
    await openReplay(page, run);
    const leaderTab = (name: string) => page.getByRole('tablist', { name: 'Leader panel selector' }).getByRole('tab', { name });

    await stepTurns(page, run.turns, run.turns - 1);
    await page.waitForTimeout(800);
    expect(await drawnShare(page, fieldOf(page, 'a'))).toBeGreaterThan(0.02);
    await stepTurns(page, run.turns - 1, run.turns);

    // A phone shows one leader at a time. The other's field draws its tiles when first shown.
    await leaderTab(DIETRICH).click();
    await expect(shows(page, DIETRICH, run.turns)).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${PICTURES}/second-leader-390-${look}.png` });
    expect(await drawnShare(page, fieldOf(page, 'b')), 'the second leader’s field draws its tiles when first shown').toBeGreaterThan(0.02);

    // The turn changes while Aria Chen's field is hidden; shown again, it draws that turn.
    await page.getByRole('button', { name: 'Previous turn', exact: true }).click();
    await expect(shows(page, DIETRICH, run.turns - 1)).toBeVisible();
    await leaderTab(ARIA).click();
    await expect(shows(page, ARIA, run.turns - 1)).toBeVisible();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${PICTURES}/shown-again-390-${look}.png` });
    expect(await drawnShare(page, fieldOf(page, 'a')), 'a field hidden while the turn changed draws its tiles when shown again').toBeGreaterThan(0.02);
  });
}

test('with three commanders, choosing another leader in the list draws that leader’s colony in the first field', async ({ page, request }) => {
  const run = await storedRun(request, 3);
  await page.setViewportSize(WIDE);
  await useLook(page, 'dark');
  await page.goto(replayUrl(run.id));
  await expect(leaderRows(page)).toHaveCount(3, { timeout: 30_000 });
  await expect(shows(page, ARIA, run.turns)).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(1_000);
  const before = await greysOf(page, fieldOf(page, 'a'));
  await leaderRows(page).filter({ hasText: YUKI }).getByRole('button', { name: new RegExp(`^${YUKI}`) }).click();
  await expect(shows(page, YUKI, run.turns)).toBeAttached();
  await page.waitForTimeout(1_000);
  await page.screenshot({ path: `${PICTURES}/leader-change-1440-dark.png` });
  expect(changedShare(before, await greysOf(page, fieldOf(page, 'a'))), 'the new colony is drawn').toBeGreaterThan(0.01);
  expect(await drawnShare(page, fieldOf(page, 'a'))).toBeGreaterThan(0.02);
});

for (const look of LOOKS) {
  test(`the turn story says what each commander chose, the deaths and a morale crack, in the ${look} look`, async ({ page, request }) => {
    const run = await storedRun(request);
    await page.setViewportSize(WIDE);
    await useLook(page, look);
    await openReplay(page, run);
    await openTurnStory(page);
    const banner = page.getByRole('status', { name: 'Current turn narrative' });
    const line = (label: 'A' | 'B', name: string) => banner.locator('div').filter({ hasText: new RegExp(`^${label}: ${name}`) });

    // The stored run holds the inputs this test reads: a turn after the
    // first where Aria Chen's colony loses people to a named cause, and a
    // turn whose outcomes cost her colony 0.08 of morale or more.
    const lossTurn = Array.from({ length: run.turns }, (_, i) => i + 1).find(t => t > 1 && turnFacts(run, ARIA, t).causes);
    const crackTurn = Array.from({ length: run.turns }, (_, i) => i + 1).find(t => turnFacts(run, ARIA, t).morale <= -0.08);
    expect(lossTurn, 'the stored run has a turn with deaths and their causes').toBeDefined();
    expect(crackTurn, 'the stored run has a turn whose outcomes crack morale').toBeDefined();
    const severalCausesTurn = Array.from({ length: run.turns }, (_, i) => i + 1)
      .find(t => [ARIA, DIETRICH].some(name => Object.keys(turnFacts(run, name, t).causes ?? {}).length > 1));
    expect(severalCausesTurn, 'the stored run has a turn whose deaths have more than one cause').toBeDefined();

    let at = run.turns;
    for (const turn of [...new Set([crackTurn!, lossTurn!])].sort((x, y) => x - y)) {
      await stepTurns(page, at, turn);
      at = turn;
      await page.screenshot({ path: `${PICTURES}/story-turn-${turn}-1440-${look}.png` });
    }

    await stepTurns(page, at, 1);
    for (let turn = 1; turn <= run.turns; turn++) {
      if (turn > 1) await stepTurns(page, turn - 1, turn);
      for (const [label, name] of [['A', ARIA], ['B', DIETRICH]] as const) {
        const facts = turnFacts(run, name, turn);
        const text = (await line(label, name).first().textContent()) ?? '';
        if (facts.decided) expect(text, `T${turn} ${name}`).not.toContain('held position');
        if (facts.causes) {
          const counts = Object.values(facts.causes);
          const lost = counts.reduce((s, n) => s + n, 0);
          const most = Math.max(...counts);
          const cause = dominantCause(facts.causes);
          expect(text, `T${turn} ${name}`).toContain(most === lost ? `${lost} lost to ${cause}` : `${lost} lost, ${most} to ${cause}`);
        } else if (facts.deaths > 0) {
          expect(text, `T${turn} ${name}`).toContain(`${facts.deaths} lost`);
        } else {
          expect(text, `T${turn} ${name}`).not.toContain(' lost');
        }
        if (facts.morale <= -0.08) expect(text, `T${turn} ${name}`).toContain('morale cracked');
        else if (facts.morale >= 0.08) expect(text, `T${turn} ${name}`).toContain('morale steadied');
        else expect(text, `T${turn} ${name}`).not.toContain('morale');
      }
    }
  });
}

for (const look of LOOKS) {
  test(`the turn story's sentence names each side's losses that turn, in the ${look} look`, async ({ page, request }) => {
    const run = await storedRun(request);
    await page.setViewportSize(WIDE);
    await useLook(page, look);
    await openReplay(page, run);
    await openTurnStory(page);
    const strip = page.locator('div[role="status"][data-turn]');

    const deathsOf = (name: string, turn: number) => turnFacts(run, name, turn).deaths;
    const fallTurn = Array.from({ length: run.turns }, (_, i) => i + 1).find(t => {
      if (t < 2) return false;
      const changeA = deathsOf(ARIA, t) - deathsOf(ARIA, t - 1);
      const changeB = deathsOf(DIETRICH, t) - deathsOf(DIETRICH, t - 1);
      return changeA !== changeB && Math.min(changeA, changeB) < 0;
    });
    expect(fallTurn, 'the stored run has a turn whose deaths fall on one side').toBeDefined();

    const count = (n: number) => (n === 0 ? 'none' : `${n} ${n === 1 ? 'colonist' : 'colonists'}`);
    await stepTurns(page, run.turns, fallTurn!);
    await page.screenshot({ path: `${PICTURES}/sentence-turn-${fallTurn}-1440-${look}.png` });

    await stepTurns(page, fallTurn!, 1);
    for (let turn = 1; turn <= run.turns; turn++) {
      if (turn > 1) await stepTurns(page, turn - 1, turn);
      const text = (await strip.textContent()) ?? '';
      expect(text, `T${turn}`).not.toMatch(/-\d/);
      const a = deathsOf(ARIA, turn);
      const b = deathsOf(DIETRICH, turn);
      if (a !== b) {
        const [heavy, light] = a > b ? [[ARIA, a], [DIETRICH, b]] as const : [[DIETRICH, b], [ARIA, a]] as const;
        expect(text, `T${turn}`).toContain(`${heavy[0]} lost ${count(heavy[1])}; ${light[0]} lost ${count(light[1])}.`);
      }
    }
  });
}

for (const look of LOOKS) {
  test(`Ecology names the replay's food, water, power and volume and draws the tiles under its quadrants, in the ${look} look`, async ({ page, request }) => {
    const run = await storedRun(request);
    await page.setViewportSize(WIDE);
    await useLook(page, look);
    await openReplay(page, run);
    await chooseView(page, 'ecology');
    await page.waitForTimeout(1_000);
    await page.screenshot({ path: `${PICTURES}/ecology-1440-${look}.png` });

    const metrics = run.frames.find(f => f.leader === ARIA && f.type === 'turn_done' && Number(f.data.turn) === run.turns)?.data.metrics as Record<string, number>;
    for (const key of ['foodMonthsReserve', 'waterLitersPerDay', 'powerKw', 'pressurizedVolumeM3']) expect(typeof metrics[key], key).toBe('number');

    const name = (await fieldOf(page, 'a').locator('canvas').getAttribute('aria-label')) ?? '';
    expect(name).toContain(`food reserve ${metrics.foodMonthsReserve.toFixed(1)} months`);
    expect(name).toContain(`water ${Math.round(metrics.waterLitersPerDay)} litres a day`);
    expect(name).toContain(`power ${Math.round(metrics.powerKw)} kW`);
    expect(name).toContain(`pressurized volume ${Math.round(metrics.pressurizedVolumeM3)} cubic metres`);
    expect(await drawnShare(page, fieldOf(page, 'a')), 'Ecology draws the tiles under its quadrants').toBeGreaterThan(0.05);
  });
}

for (const look of LOOKS) {
  test(`the grid settings offer only switches that change something, in the ${look} look`, async ({ page, request }) => {
    const run = await storedRun(request);
    await page.setViewportSize(WIDE);
    await useLook(page, look);
    await openReplay(page, run);
    await tab(page).getByRole('button', { name: 'Show advanced tools (stats, export, settings)' }).click();
    await tab(page).getByRole('button', { name: 'Open grid settings' }).click();
    const drawer = page.getByRole('dialog', { name: 'Grid viz settings' });
    await expect(drawer).toBeVisible();
    await page.screenshot({ path: `${PICTURES}/settings-1440-${look}.png` });

    // The crosshair gave way to the field's cards, and the palette to one colour a leader.
    await expect(drawer.locator('[class*="rowLabel"]')).toHaveText(['Dept labels', 'Alert toasts', 'Sound cues']);

    // Dept labels changes the field.
    await page.waitForTimeout(1_500);
    const before = await greysOf(page, fieldOf(page, 'a'));
    await drawer.getByText('Dept labels', { exact: true }).locator('..').getByRole('button', { name: 'on', exact: true }).click();
    await page.waitForTimeout(600);
    expect(changedShare(before, await greysOf(page, fieldOf(page, 'a'))), 'the department names are drawn').toBeGreaterThan(0.002);
  });
}

for (const size of WIDTHS) {
  test(`with no run the tab says so in the page's column, ${size.width} px`, async ({ page }) => {
    await page.setViewportSize(size);
    await useLook(page, 'dark');
    await page.goto('/sim?tab=viz');
    const words = tab(page).getByText('Run a simulation to see the colony visualization.', { exact: true });
    await expect(words).toBeVisible();
    await expect(tab(page).locator('[data-placeholder-box]')).toHaveCount(0);
    // The words start where the header's row starts, under it, as the other tabs' empty pages do.
    const [left, top] = (await boxesOf(page, { words: '#tabpanel-viz [data-viz-empty] p' })).words!;
    const panel = (await boxesOf(page, { panel: '#tabpanel-viz' })).panel!;
    const home = (await page.getByRole('banner').getByRole('link').first().boundingBox())!;
    expect(Math.abs(left - home.x)).toBeLessThanOrEqual(8);
    expect(top - panel[1]).toBeLessThanOrEqual(48);
    await page.screenshot({ path: `${PICTURES}/no-run-${size.width}.png` });
  });
}

test('a saved run on its way holds its fields and its timeline in their boxes', async ({ page, request }) => {
  const run = await storedRun(request);
  await page.setViewportSize(WIDE);
  await useLook(page, 'dark');
  const release = await holdReads(page, `/sessions/${run.id}`, `/sessions/${run.id}/replay`);
  await page.goto(replayUrl(run.id));
  const waiting = { first: '[data-placeholder-box="viz-field-1"]', second: '[data-placeholder-box="viz-field-2"]', timeline: '[data-placeholder-box="viz-timeline"]' };
  await expect(tab(page).locator(waiting.first)).toBeVisible();
  await expect(tab(page)).not.toContainText('Run a simulation');
  const before = await boxesOf(page, waiting);
  await page.screenshot({ path: `${PICTURES}/on-its-way-1440.png` });
  release();
  await expect(shows(page, ARIA)).toBeAttached({ timeout: 30_000 });
  await expect(tab(page).locator(waiting.first)).toHaveCount(0);
  const after = await boxesOf(page, {
    first: '[data-testid="viz-field"][data-side="a"] [data-testid^="living-colony-grid-"]',
    second: '[data-testid="viz-field"][data-side="b"] [data-testid^="living-colony-grid-"]',
    timeline: '[data-testid="viz-timeline"]',
  });
  for (const name of ['first', 'second', 'timeline'] as const) {
    for (const side of [0, 1, 2, 3] as const) {
      expect(Math.abs(after[name]![side] - before[name]![side]), `${name}: ${JSON.stringify(before[name])} became ${JSON.stringify(after[name])}`).toBeLessThanOrEqual(8);
    }
  }
});
