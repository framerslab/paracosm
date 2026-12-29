/**
 * A saved pair run plays back turn by turn on Watch, and Play and Pause
 * control that playback.
 *
 * The page talks to the real server over HTTP
 * (tests-e2e/support/six-turn-run-server.ts): one finished Mars Genesis pair
 * run of six turns is stored there as the server stores a finished run, so
 * /sim?replay=<id> plays it through the server's own replay route. That route
 * sends a stored run at once, so the page holds every turn before a key is
 * pressed. Opened on Watch with no turn in its address a saved run plays from
 * turn 1 (tests-e2e/specs/run-playback-motion.spec.ts); these journeys open
 * the address that names the run's end (`watchTurn=end`), which holds it.
 *
 * - Before Play, Watch shows the position the run line names: the run's end
 *   over its last turn. One turn's page, never every turn's.
 * - Watch it again shows turn 1 and then each next turn in order, the run
 *   line and the turn on screen moving together, one step of the chosen speed
 *   apart: 6 seconds a turn at 1x.
 * - Pause holds the turn on screen. Nothing moves until Play is pressed.
 * - Play in the all-turns view returns to one turn at a time and goes on from
 *   the turn the line names, with focus still on the key.
 * - 4x plays the remaining turns sooner, through the last turn to the end,
 *   where the key reads Watch it again.
 * - Visualization's Play key plays the same run on the same playhead.
 *
 * No timer is faked: the clock is the browser's own, so the pace the tests
 * read is the pace a visitor gets. Each journey saves its pictures into
 * test-pictures/watch-replay-playback/, which CI uploads.
 */
import { mkdirSync } from 'node:fs';
import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { SIX_TURNS } from '../support/six-turn-run.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored run lives on a local server of its own.');

const SERVER = 'http://127.0.0.1:3468';
const PICTURES = 'test-pictures/watch-replay-playback';
/** How long playback holds one turn at 1x (TURN_STEP_MS in src/dashboard/src/hooks/useRunPlayhead.ts). */
const STEP_MS = 6_000;
/** A step is late by the page's own work at most: far less than this, and far less than half a minute. */
const ADVANCE_TIMEOUT = 10_000;
/** How long a paused run is watched for a move: longer than a whole step at 1x, so a step Pause failed to stop would show. */
const PAUSE_HELD_MS = STEP_MS + 2_000;

test.use({ baseURL: SERVER });

/** What the run line reads on a turn. */
const lineAt = (turn: number): string => `Turn ${turn} of ${SIX_TURNS} on screen`;
/** The label of a turn's page on Watch. */
const pageOf = (turn: number): string => `Turn ${turn} of ${SIX_TURNS}`;
const LINE_AT_END = 'Verdict';

interface Shown {
  /** Milliseconds since the document started. */
  at: number;
  /** What the run line names: its value text. */
  line: string;
  /** The label of the one turn's page on Watch, or '' when Watch shows none. */
  turn: string;
  /** Whether the all-turns view is open. */
  all: boolean;
}

/** Records, from the document's start, each change in what the run line names and what Watch shows. */
function recordShown(): void {
  const shown: Shown[] = [];
  (window as unknown as { __shown: Shown[] }).__shown = shown;
  let last = '';
  const read = () => {
    const line = document.querySelector('[role="slider"][aria-label="Run line"]')?.getAttribute('aria-valuetext') ?? '';
    const turn = document.querySelector('#tabpanel-sim section[aria-label^="Turn "]')?.getAttribute('aria-label') ?? '';
    const all = document.getElementById('watch-back-to-one') !== null;
    const key = `${line}|${turn}|${all}`;
    if (key === last) return;
    last = key;
    shown.push({ at: Math.round(performance.now()), line, turn, all });
  };
  new MutationObserver(read).observe(document, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['aria-valuetext', 'aria-label'],
  });
}

function shownOf(page: Page): Promise<Shown[]> {
  return page.evaluate(() => (window as unknown as { __shown: Shown[] }).__shown ?? []);
}

/** The recorded states as lines a failure prints. */
function said(shown: Shown[]): string {
  return shown.map(state => `${state.at} ms: line "${state.line}", page "${state.turn}"${state.all ? ', all turns' : ''}`).join('\n');
}

/** Waits until the run line has named `line` at or after entry `from` of the record. */
async function untilShown(page: Page, line: string, from: number, why: string): Promise<void> {
  await expect.poll(async () => (await shownOf(page)).slice(from).some(state => state.line === line),
    { message: why, timeout: ADVANCE_TIMEOUT }).toBe(true);
}

/** The milliseconds between each recorded state and the next. */
function gapsOf(shown: Shown[]): number[] {
  return shown.slice(1).map((state, index) => state.at - shown[index].at);
}

async function storedSessionId(request: APIRequestContext): Promise<string> {
  const res = await request.get(`${SERVER}/sessions`);
  expect(res.ok()).toBe(true);
  const { sessions } = await res.json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  return sessions[0].id;
}

/** A saved run's address on a tab; on Watch, the address that names the run's end, which holds it there. */
const replayOf = (id: string, tab: string) => `/sim?replay=${encodeURIComponent(id)}&tab=${tab}${tab === 'sim' ? '&watchTurn=end' : ''}`;
/** The footer's run status once the replay has played every turn in. */
const runComplete = (page: Page) => page.getByRole('status', { name: /^Simulation status: Complete\./ });

async function openReplay(browser: Browser, request: APIRequestContext, tab: string, size: { width: number; height: number }, look: 'light' | 'dark', reducedMotion: 'reduce' | 'no-preference'): Promise<Page> {
  const id = await storedSessionId(request);
  const context = await browser.newContext({
    baseURL: SERVER, viewport: size, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC', reducedMotion,
  });
  await context.addInitScript(theme => { window.localStorage.setItem('paracosm-theme', theme); }, look);
  const page = await context.newPage();
  await page.addInitScript(recordShown);
  await page.goto(replayOf(id, tab));
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  await expect(runComplete(page)).toBeVisible({ timeout: 30_000 });
  return page;
}

for (const { size, look, reducedMotion } of [
  { size: { width: 1440, height: 900 }, look: 'light', reducedMotion: 'no-preference' },
  { size: { width: 390, height: 844 }, look: 'dark', reducedMotion: 'reduce' },
] as const) {
  test(`Play and Pause play the saved run turn by turn at ${size.width} px in ${look}`, async ({ browser, request }) => {
    test.setTimeout(180_000);
    mkdirSync(PICTURES, { recursive: true });
    const page = await openReplay(browser, request, 'sim', size, look, reducedMotion);
    const picture = (name: string) => page.screenshot({ path: `${PICTURES}/${name}-${size.width}-${look}.png`, animations: 'disabled' });
    try {
      const watch = page.locator('#tabpanel-sim');
      const line = page.getByRole('slider', { name: 'Run line' });
      const keys = watch.locator('[data-watch-play-keys]');
      const key = (name: string | RegExp) => keys.getByRole('button', { name, exact: true });
      /** The Play, Pause or Watch it again key, whatever it reads. */
      const playKey = keys.locator('button[aria-pressed]');
      const turnPages = watch.getByRole('region', { name: /^Turn \d+ of \d+$/ });
      const allTurns = watch.getByRole('button', { name: 'Back to one turn at a time', exact: true });
      const onScreen = async () => Number(await line.getAttribute('aria-valuenow'));

      await test.step('before Play, Watch shows the run\'s end, which the run line names, and never every turn', async () => {
        await expect(line).toHaveAttribute('aria-valuetext', LINE_AT_END);
        await expect(key('Watch it again')).toBeEnabled();
        await expect(playKey).toHaveAttribute('aria-pressed', 'false');
        // The stored run sent no verdict, so its end says so over what the two came to.
        await expect(watch.getByRole('region', { name: 'Verdict', exact: true })
          .getByRole('heading', { name: 'No verdict came back for this run', exact: true })).toBeVisible();
        await expect(turnPages).toHaveCount(0);
        await expect(allTurns).toHaveCount(0);
        await expect(watch.locator('[id^="turn-row-"]')).toHaveCount(0);
        await picture('before-play');
      });

      const firstPlay = (await shownOf(page)).length;
      let held = 0;
      await test.step('Watch it again shows each next turn, a step of 1x apart, and Pause holds the turn on screen', async () => {
        await key('Watch it again').click();
        await untilShown(page, lineAt(1), firstPlay, 'Watch it again shows turn 1');
        await expect(key('Pause')).toBeVisible();
        await expect(playKey).toHaveAttribute('aria-pressed', 'true');
        await untilShown(page, lineAt(2), firstPlay, 'the run line names turn 2 one step after Play');
        await key('Pause').click();
        await expect(key('Play')).toBeVisible();
        await expect(playKey).toHaveAttribute('aria-pressed', 'false');
        held = await onScreen();

        const played = (await shownOf(page)).slice(firstPlay);
        expect(played.map(state => state.line), said(played))
          .toEqual(Array.from({ length: held }, (_, index) => lineAt(index + 1)));
        expect(played.map(state => state.turn), `the turn on screen is the turn the line names\n${said(played)}`)
          .toEqual(Array.from({ length: held }, (_, index) => pageOf(index + 1)));
        for (const gap of gapsOf(played)) {
          expect(gap, `a turn stays one step of 1x\n${said(played)}`).toBeGreaterThanOrEqual(STEP_MS - 100);
          expect(gap, `a turn stays one step of 1x\n${said(played)}`).toBeLessThan(ADVANCE_TIMEOUT);
        }

        // Paused: more than a whole step passes and nothing moves.
        const paused = (await shownOf(page)).length;
        await page.waitForTimeout(PAUSE_HELD_MS);
        await expect(line).toHaveAttribute('aria-valuetext', lineAt(held));
        await expect(turnPages).toHaveAccessibleName(pageOf(held));
        await expect(watch.locator('#watch-turn-heading')).toContainText(`${pageOf(held)}, Year ${2035 + (held - 1) * 8}`);
        expect((await shownOf(page)).slice(paused), 'nothing moves while paused').toEqual([]);
        expect(new URL(page.url()).searchParams.get('watchTurn')).toBe(String(held));
        await picture('paused');
      });

      await test.step('Play in the all-turns view returns to one turn at a time and goes on from the turn the line names', async () => {
        await watch.getByRole('button', { name: `Read all ${SIX_TURNS} turns at once`, exact: true }).click();
        await expect(allTurns).toBeVisible();
        await expect(watch.locator('#turn-row-1')).toBeVisible();
        await expect(watch.locator(`#turn-row-${SIX_TURNS}`)).toBeAttached();
        await expect(turnPages).toHaveCount(0);
        await picture('all-turns');

        const fromAll = (await shownOf(page)).length;
        await key('Play').focus();
        await page.keyboard.press('Enter');
        await expect(allTurns, 'Play leaves the all-turns view').toHaveCount(0);
        await expect(playKey, 'focus stays on the key, so the same key pauses').toBeFocused();
        await untilShown(page, lineAt(held + 1), fromAll, 'playback goes on from the turn the line named');
        await page.keyboard.press('Enter');
        await expect(key('Play')).toBeVisible();

        const resumed = (await shownOf(page)).slice(fromAll);
        expect(resumed[0], said(resumed)).toMatchObject({ line: lineAt(held), turn: pageOf(held), all: false });
        expect(resumed.filter(state => state.all), said(resumed)).toEqual([]);
        held = await onScreen();
        await picture('one-turn-again');
      });

      await test.step('4x plays the remaining turns sooner, to the end, where the key restarts from turn 1', async () => {
        await key(/^Speed,/).click();
        await watch.getByRole('menu', { name: 'Pace of the turns that have arrived' }).getByRole('menuitemradio', { name: '4x', exact: true }).click();
        await expect(key('Speed, 4x')).toBeVisible();

        const fast = (await shownOf(page)).length;
        await key('Play').click();
        await untilShown(page, LINE_AT_END, fast, 'playback reaches the end of the run');
        await expect(key('Watch it again')).toBeEnabled();
        await expect(playKey).toHaveAttribute('aria-pressed', 'false');
        await expect(watch.getByRole('region', { name: 'Verdict', exact: true })).toBeVisible();

        const rest = (await shownOf(page)).slice(fast);
        expect(rest.map(state => state.line), said(rest)).toEqual([
          ...Array.from({ length: SIX_TURNS - held }, (_, index) => lineAt(held + 1 + index)),
          LINE_AT_END,
        ]);
        const gaps = gapsOf(rest);
        expect(gaps.length, said(rest)).toBeGreaterThan(0);
        for (const gap of gaps) expect(gap, `a turn stays one step of 4x\n${said(rest)}`).toBeGreaterThanOrEqual(STEP_MS / 4 - 100);
        expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length, `4x steps sooner than 1x\n${said(rest)}`).toBeLessThan(0.75 * STEP_MS);
        await picture('end');
      });

      // From the first press to the end, playback named every turn once, in order.
      const whole = (await shownOf(page)).slice(firstPlay);
      const named = whole.map(state => state.line).filter((value, index, lines) => value !== lines[index - 1]);
      expect(named, said(whole)).toEqual([...Array.from({ length: SIX_TURNS }, (_, index) => lineAt(index + 1)), LINE_AT_END]);
    } finally {
      await page.context().close();
    }
  });
}

test('Visualization’s Play key plays the same saved run turn by turn', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const page = await openReplay(browser, request, 'viz', { width: 1440, height: 900 }, 'light', 'reduce');
  try {
    const viz = page.locator('#tabpanel-viz');
    const scrub = viz.getByRole('slider', { name: 'Scrub timeline' });
    const at = (turn: number) => `Turn ${turn} of ${SIX_TURNS}`;
    await expect(scrub).toHaveAttribute('aria-valuetext', at(SIX_TURNS));

    await viz.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(scrub).toHaveAttribute('aria-valuetext', at(1));
    await expect(viz.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await expect(scrub, 'the turn moves on one step after Play').toHaveAttribute('aria-valuetext', at(2), { timeout: ADVANCE_TIMEOUT });

    await viz.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(viz.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    const held = await scrub.getAttribute('aria-valuetext');
    await page.waitForTimeout(PAUSE_HELD_MS);
    await expect(scrub, 'nothing moves while paused').toHaveAttribute('aria-valuetext', held!);

    // The playhead is the pair's own: Watch stands on the turn Visualization paused on.
    expect(new URL(page.url()).searchParams.get('watchTurn')).toBe(String(Number(/Turn (\d+)/.exec(held!)![1])));
  } finally {
    await page.context().close();
  }
});
