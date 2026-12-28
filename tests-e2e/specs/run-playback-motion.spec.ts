/**
 * A saved run on Watch plays as motion, turn by turn, at a pace a person can
 * follow (issue #581).
 *
 * The page talks to the real server over HTTP
 * (tests-e2e/support/playback-run-server.ts): one finished Mars Genesis pair
 * run of six turns is stored there as an example run every visitor may open.
 * Between its turns people change departments, one person in each colony dies
 * and one child is born, and every figure changes, so each turn has places to
 * move to and figures to count.
 *
 * - From the Library, the example run's Watch key opens Watch on turn 1 and
 *   plays it: still on turn 1 at 3 s, on turn 2 by 8 s, at 1440 px in the
 *   light look and at 390 px in the dark one (and the other two pairings for
 *   the pictures).
 * - One second into turn 2 the people whose place changed stand between
 *   their place at turn 1 and their place at turn 2. The page records, on
 *   every frame from the document's start, the run line and the place each
 *   person's ring is drawn at (the key over the field that names the person
 *   stands at its ring), so the test reads what the canvas drew frame by
 *   frame.
 * - Pressing a turn's mark jumps there with no motion replayed; at 4x the
 *   last turns play to the verdict, which offers Watch it again from turn 1.
 * - Pause in the middle of a move ends it: after Play nobody is drawn between
 *   two places again. On a phone, the other colony chosen after Pause while
 *   the turn's figures still count shows its figures at their values at once.
 * - A run stopped at turn 3 and kept in this browser plays from turn 1 when
 *   the Library's Watch key opens it, plays its last turn's hold as it
 *   played the others, and stops on that turn.
 * - Under reduced motion no person is ever drawn between two places, and the
 *   turns advance at the same pace.
 * - No figure in the figure column wraps inside a word at 390 or 1440 px.
 * - On a phone a key of the saved-run line that has focus keeps it, and its
 *   action, as the line changes; a saved run played in place of a run says so
 *   on the one-row line; a dialog the trace's keys opened hands focus back to
 *   its key; a colony that could not be drawn keeps its head and no tall field.
 * - On a phone the run gets the screen while it plays: at 390 px in both
 *   looks, one second into turn 2, the colony map is at least 420 px tall on
 *   screen, the trace's References and toolbox keys are folded away, and the
 *   saved-run line is one line whose full sentence opens from it. Paused on
 *   turn 3 and at the verdict the keys and the sentence are back. At 1440 px
 *   they show while the run plays. Run again stands in the header's run
 *   actions menu, and no band covers the foot of the screen.
 *
 * No timer is faked: the clock is the browser's own, so the pace the tests
 * read is the pace a visitor gets. Each journey saves its pictures into
 * test-pictures/run-playback-motion/, which CI uploads.
 */
import { mkdirSync } from 'node:fs';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { keptRows, pressWatch } from '../support/library.js';
import { watchPairReplay } from '../support/watch-pair-frames.js';
import { DIETRICH } from '../support/pair-run.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored run lives on a local server of its own.');
test.skip(process.env.PLAYBACK_RUN_FIXTURE !== '1', 'Set PLAYBACK_RUN_FIXTURE=1 to start the stored run\'s server (playwright.config.ts).');

const SERVER = 'http://127.0.0.1:3501';
const PICTURES = 'test-pictures/run-playback-motion';
const TURNS = 6;
/** A person whose ring moved less than this between two turns did not change place. */
const MOVED_PX = 8;

test.use({ baseURL: SERVER });

/** What Run again does, as the header's run actions menu says it. */
const RERUN_WORDS = 'Spin up a new run with the same leaders + scenario, seed bumped by one.';

/** Run again stands in the run actions menu with its words, and nowhere else on the page. */
async function expectRunAgainInMenu(page: Page): Promise<void> {
  const words = page.getByText(RERUN_WORDS, { exact: true });
  await expect(words).toHaveCount(0);
  await page.getByRole('button', { name: 'Open run actions menu' }).click();
  await expect(page.getByRole('menuitem', { name: /^Run again with seed\+1/ })).toBeVisible();
  await expect(words).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(words).toHaveCount(0);
}

/** What the run line reads on a turn. */
const lineAt = (turn: number): string => `Turn ${turn} of ${TURNS} on screen`;

interface Sample {
  /** Milliseconds since the document started. */
  at: number;
  /** The run line's value text. */
  line: string;
  /** Where each person's ring is drawn, by colony place and person: [x, y] in the field's pixels. */
  places: Record<string, [number, number]>;
}

/** Records, from the document's start, on every frame, the run line and each person's drawn place on Watch. */
function recordPlayback(): void {
  const samples: Sample[] = [];
  (window as unknown as { __playback: Sample[] }).__playback = samples;
  let last = '';
  const read = () => {
    const line = document.querySelector('[role="slider"][aria-label="Run line"]')?.getAttribute('aria-valuetext') ?? '';
    const places: Record<string, [number, number]> = {};
    document.querySelectorAll<HTMLElement>('#tabpanel-sim [data-testid="watch-grid-panel"] [data-person]').forEach(person => {
      const colony = person.closest('[data-testid="watch-grid-panel"]')?.getAttribute('data-place') ?? '';
      places[`${colony}:${person.dataset.person}`] = [Number(person.dataset.ringX), Number(person.dataset.ringY)];
    });
    const key = `${line}|${JSON.stringify(places)}`;
    if (key !== last) {
      last = key;
      samples.push({ at: Math.round(performance.now()), line, places });
    }
    requestAnimationFrame(read);
  };
  requestAnimationFrame(read);
}

function samplesOf(page: Page): Promise<Sample[]> {
  return page.evaluate(() => (window as unknown as { __playback?: Sample[] }).__playback ?? []);
}

/** The page's own clock, in the samples' terms. */
function nowOf(page: Page): Promise<number> {
  return page.evaluate(() => Math.round(performance.now()));
}

/** The runs of the run line, in order: each value it read and when it first read it. */
function lineRuns(samples: Sample[]): Array<{ line: string; at: number }> {
  const runs: Array<{ line: string; at: number }> = [];
  for (const sample of samples) if (runs.at(-1)?.line !== sample.line) runs.push({ line: sample.line, at: sample.at });
  return runs;
}

function said(samples: Sample[]): string {
  return lineRuns(samples).map(run => `${run.at} ms: "${run.line}"`).join('\n');
}

/** When the run line first read `line`, or undefined. */
function firstAt(samples: Sample[], line: string): number | undefined {
  return samples.find(sample => sample.line === line)?.at;
}

const distance = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/**
 * The people drawn at a place between `from` and `to` in `sample`: more than a
 * pixel from either end and near the straight way between them. Only people
 * whose place changed by more than MOVED_PX between the two count.
 */
function between(sample: Sample, from: Sample, to: Sample): string[] {
  const moving: string[] = [];
  for (const [person, end] of Object.entries(to.places)) {
    const start = from.places[person];
    const now = sample.places[person];
    if (!start || !now || distance(start, end) <= MOVED_PX) continue;
    const fromStart = distance(start, now);
    const toEnd = distance(now, end);
    if (fromStart > 1 && toEnd > 1 && fromStart + toEnd <= 1.25 * distance(start, end)) moving.push(person);
  }
  return moving;
}

/** The people whose place changed by more than MOVED_PX between two samples. */
function moved(from: Sample, to: Sample): string[] {
  return Object.entries(to.places).filter(([person, end]) => from.places[person] && distance(from.places[person], end) > MOVED_PX)
    .map(([person]) => person);
}

/** Each word of a figure in Watch's figure column that the page laid out on more than one line. */
function wrappedFigures(page: Page): Promise<string[]> {
  return page.getByTestId('pair-figures').first().evaluate(root => {
    const broken: string[] = [];
    const figures = root.querySelectorAll('[data-type-role="figure"]');
    if (figures.length === 0) broken.push('no figure is drawn');
    figures.forEach(figure => {
      const walker = document.createTreeWalker(figure, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        for (const word of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          const from = word.index ?? 0;
          range.setStart(node, from);
          range.setEnd(node, from + word[0].length);
          const lines = new Set([...range.getClientRects()].filter(box => box.width > 0).map(box => Math.round(box.top)));
          if (lines.size > 1) broken.push(`"${word[0]}" of "${figure.textContent}" on ${lines.size} lines`);
        }
      }
    });
    return broken;
  });
}

/**
 * How much of the shown colony's map is on screen, in pixels down its middle:
 * each row of the field whose middle point the page hit-tests to the field's
 * own panel (not a band drawn over it, nor anything scrolled out of view).
 */
function mapOnScreen(page: Page): Promise<number> {
  return page.locator('#tabpanel-sim [data-testid="watch-grid-panel"]').filter({ visible: true }).first().evaluate(panel => {
    const field = panel.querySelector('canvas')?.parentElement;
    if (!field) return 0;
    const box = field.getBoundingClientRect();
    const x = box.left + box.width / 2;
    let rows = 0;
    for (let y = Math.max(0, Math.ceil(box.top)); y < Math.min(window.innerHeight, box.bottom); y++) {
      if (panel.contains(document.elementFromPoint(x, y))) rows++;
    }
    return rows;
  });
}

async function openFromLibrary(
  browser: Browser, size: { width: number; height: number }, look: 'light' | 'dark', reduced: boolean,
  prepare?: (page: Page) => Promise<void>,
): Promise<Page> {
  const context = await browser.newContext({ baseURL: SERVER, viewport: size, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC' });
  await context.addInitScript(theme => { window.localStorage.setItem('paracosm-theme', theme); }, look);
  const page = await context.newPage();
  if (prepare) await prepare(page);
  if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(recordPlayback);
  await page.goto('/sim?tab=library');
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  const example = page.locator('#tabpanel-library tbody tr[data-run-card]').filter({ hasText: 'Mars Genesis' }).first();
  await expect(example).toBeVisible({ timeout: 30_000 });
  // A first visit opens the example beside the list from 600 px; on a phone the row's press opens it.
  if (size.width < 600) await example.click();
  const watch = page.getByTestId('library-run-panel').getByRole('link', { name: 'Watch', exact: true });
  await expect(watch).toHaveAttribute('href', /[?&]replay=/);
  await watch.click();
  await expect(page).toHaveURL(/[?&]tab=sim/);
  return page;
}

for (const { size, look } of [
  { size: { width: 1440, height: 900 }, look: 'light' },
  { size: { width: 390, height: 844 }, look: 'dark' },
  { size: { width: 1440, height: 900 }, look: 'dark' },
  { size: { width: 390, height: 844 }, look: 'light' },
] as const) {
  test(`the Library's example run opens on turn 1 on Watch and plays as motion at ${size.width} px in ${look}`, async ({ browser }) => {
    test.setTimeout(150_000);
    mkdirSync(PICTURES, { recursive: true });
    const page = await openFromLibrary(browser, size, look, false);
    const picture = (name: string) => page.screenshot({ path: `${PICTURES}/${name}-${size.width}-${look}.png` });
    try {
      const watch = page.locator('#tabpanel-sim');
      const line = page.getByRole('slider', { name: 'Run line' });
      await expect(line).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1_500);
      await picture('opened');

      let turnOne = 0;
      await test.step('it opens on turn 1, and holds turn 1 for a reader', async () => {
        await expect.poll(async () => firstAt(await samplesOf(page), lineAt(1)), { message: 'Watch opens on turn 1', timeout: 30_000 }).toBeDefined();
        const samples = await samplesOf(page);
        turnOne = firstAt(samples, lineAt(1))!;
        const before = lineRuns(samples).filter(run => run.at < turnOne).map(run => run.line);
        expect(before.filter(value => value !== '' && value !== 'Waiting for turn 1'), `nothing comes before turn 1\n${said(samples)}`).toEqual([]);
        await page.waitForFunction(at => performance.now() >= at + 3_000, turnOne);
        await picture('turn-1-at-3s');
        // The run plays to its verdict by itself: nothing asks to press Latest for it.
        await expect(page.getByText(/^The verdict is in\. Press Latest/)).toHaveCount(0);
        const atThree = await samplesOf(page);
        expect(lineRuns(atThree).filter(run => run.at >= turnOne).map(run => run.line), `still on turn 1 at 3 s\n${said(atThree)}`)
          .toEqual([lineAt(1)]);
      });

      let turnTwo = 0;
      await test.step('turn 2 comes by 8 s, and one second into it the people move between their places', async () => {
        await expect.poll(async () => firstAt(await samplesOf(page), lineAt(2)), { message: 'turn 2 comes by 8 s', timeout: 10_000 }).toBeDefined();
        let samples = await samplesOf(page);
        turnTwo = firstAt(samples, lineAt(2))!;
        expect(turnTwo - turnOne, `turn 1 holds about 6 s, and turn 2 comes by 8 s\n${said(samples)}`).toBeLessThanOrEqual(8_000);
        expect(turnTwo - turnOne, `turn 1 holds about 6 s\n${said(samples)}`).toBeGreaterThanOrEqual(5_000);

        await page.waitForFunction(at => performance.now() >= at + 1_000, turnTwo);
        const capturedAt = await nowOf(page);
        await picture('turn-2-at-1s');
        await page.waitForFunction(at => performance.now() >= at + 3_500, turnTwo);
        await picture('turn-2-settled');

        samples = await samplesOf(page);
        const lastOfOne = samples.filter(sample => sample.line === lineAt(1) && Object.keys(sample.places).length > 0).at(-1);
        const settled = samples.filter(sample => sample.line === lineAt(2)).at(-1);
        expect(lastOfOne, 'the people of turn 1 were drawn').toBeDefined();
        expect(settled, 'the people of turn 2 were drawn').toBeDefined();
        const movers = moved(lastOfOne!, settled!);
        expect(movers.length, 'people changed place between turn 1 and turn 2').toBeGreaterThan(0);
        const during = samples.filter(sample => sample.line === lineAt(2) && sample.at > turnTwo && sample.at < turnTwo + 2_500);
        const inMotion = during.filter(sample => between(sample, lastOfOne!, settled!).length > 0);
        expect(inMotion.length, `frames draw people between their places\n${said(samples)}`).toBeGreaterThan(2);
        const atCapture = samples.filter(sample => sample.line === lineAt(2) && sample.at <= capturedAt).at(-1);
        expect(atCapture && between(atCapture, lastOfOne!, settled!).length, 'one second into turn 2 people stand between their places')
          .toBeGreaterThan(0);
        expect(inMotion.at(-1)!.at - turnTwo, 'the move ends well before the turn does').toBeLessThan(3_000);
        await expect(watch.getByRole('region', { name: `Turn 2 of ${TURNS}` })).toBeVisible();
      });

      await test.step('no figure in the figure column wraps inside a word', async () => {
        expect(await wrappedFigures(page)).toEqual([]);
      });

      if (size.width === 1440) {
        await test.step('at 1440 px Run again, the trace\'s keys and the saved-run sentence are there while the run plays', async () => {
          await expectRunAgainInMenu(page);
          await expect(page.getByRole('region', { name: 'Simulation evidence', exact: true })).toBeVisible();
          await expect(page.getByRole('region', { name: 'Run', exact: true }).getByText(/^Watching a saved run/)).toBeVisible();
        });
      }

      if (size.width === 1440 && look === 'light') {
        await test.step('a press on a turn\'s mark jumps there with no motion replayed', async () => {
          const fromMark = (await samplesOf(page)).length;
          await page.locator(`[data-run-mark="4"]`).click();
          await expect(line).toHaveAttribute('aria-valuetext', lineAt(4));
          await page.waitForTimeout(2_000);
          const jumped = (await samplesOf(page)).slice(fromMark - 1);
          const before = jumped[0];
          const after = jumped.at(-1)!;
          expect(after.line).toBe(lineAt(4));
          const drawnBetween = jumped.filter(sample => sample.line === lineAt(4) && between(sample, before, after).length > 0);
          expect(drawnBetween.length, 'nobody is drawn between places after a jump').toBe(0);
          await expect(page.locator('[data-watch-play-keys] button[aria-pressed]')).toHaveAttribute('aria-pressed', 'false');
        });

        await test.step('at 4x the last turns play to the verdict, which offers Watch it again from turn 1', async () => {
          const keys = page.locator('[data-watch-play-keys]');
          await keys.getByRole('button', { name: /^Speed,/ }).click();
          await page.getByRole('menu', { name: 'Pace of the turns that have arrived' }).getByRole('menuitemradio', { name: '4x', exact: true }).click();
          await keys.getByRole('button', { name: 'Play', exact: true }).click();
          await expect(line).toHaveAttribute('aria-valuetext', 'Verdict', { timeout: 20_000 });
          await expect(page.locator('#watch-verdict-outcome')).toBeVisible();
          const again = keys.getByRole('button', { name: 'Watch it again', exact: true });
          await expect(again).toBeVisible();
          await page.waitForTimeout(800);
          await picture('verdict');
          await again.click();
          await expect(line).toHaveAttribute('aria-valuetext', lineAt(1));
        });
      }
    } finally {
      await page.context().close();
    }
  });
}

for (const look of ['light', 'dark'] as const) {
  test(`on a phone the run gets the screen while it plays, at 390 px in ${look}`, async ({ browser }) => {
    test.setTimeout(150_000);
    mkdirSync(PICTURES, { recursive: true });
    const page = await openFromLibrary(browser, { width: 390, height: 844 }, look, false);
    const picture = (name: string) => page.screenshot({ path: `${PICTURES}/${name}-390-${look}.png` });
    try {
      const line = page.getByRole('slider', { name: 'Run line' });
      const runHead = page.getByRole('region', { name: 'Run', exact: true });
      const sentence = runHead.getByText(/^Watching a saved run/);
      const evidence = page.getByRole('region', { name: 'Simulation evidence', exact: true });

      await test.step('one second into turn 2 the map is at least 420 px tall on screen, with the trace\'s keys folded away', async () => {
        await expect.poll(async () => firstAt(await samplesOf(page), lineAt(2)), { message: 'turn 2 comes by 8 s', timeout: 30_000 }).toBeDefined();
        const turnTwo = firstAt(await samplesOf(page), lineAt(2))!;
        await page.waitForFunction(at => performance.now() >= at + 1_000, turnTwo);
        await picture('phone-turn-2-at-1s');
        expect(await mapOnScreen(page), 'the colony map is at least 420 px tall on screen').toBeGreaterThanOrEqual(420);
        await expect(evidence).toBeHidden();
      });

      await test.step('the saved-run line is one line, and its full sentence opens from it', async () => {
        const opener = runHead.getByRole('button', { name: /^Saved run/ });
        await expect(opener).toHaveAttribute('aria-expanded', 'false');
        await expect(sentence).toBeHidden();
        const rows = await runHead.evaluate(head => new Set([...head.querySelectorAll('button, [role="button"]')]
          .filter(key => key.getBoundingClientRect().width > 0).map(key => Math.round(key.getBoundingClientRect().top))).size);
        expect(rows, 'the line and its keys stand on one row').toBe(1);
        await expect(runHead.getByRole('button', { name: 'Leave the replay', exact: true })).toBeVisible();
        await opener.click();
        await expect(opener).toHaveAttribute('aria-expanded', 'true');
        await expect(sentence).toBeVisible();
        await opener.click();
        await expect(sentence).toBeHidden();
      });

      await test.step('paused on turn 3 the trace\'s keys are back, the saved-run line stays one row, and Run again is in the menu', async () => {
        await page.locator('[data-run-mark="3"]').click();
        await expect(line).toHaveAttribute('aria-valuetext', lineAt(3));
        await expect(evidence).toBeVisible();
        await expectRunAgainInMenu(page);
        const opener = runHead.getByRole('button', { name: /^Saved run of/ });
        await expect(opener).toBeVisible();
        await expect(sentence).toBeHidden();
        await opener.click();
        await expect(sentence).toBeVisible();
        await opener.click();
        await picture('phone-paused-turn-3');
      });

      await test.step('at the verdict the saved-run line names the winner, its full sentence opens from it, and the trace\'s keys show', async () => {
        await page.locator('[data-run-mark="end"]').click();
        await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
        const opener = runHead.getByRole('button', { name: /^Saved run: .+ wins$/ });
        await expect(opener).toBeVisible();
        await opener.click();
        await expect(sentence).toBeVisible();
        await expect(runHead.getByText(/^The verdict is in: .+ wins\.$/)).toBeVisible();
        await opener.click();
        await expect(evidence).toBeVisible();
        await picture('phone-verdict');
      });
    } finally {
      await page.context().close();
    }
  });
}

test("on a phone a key of the saved-run line that has focus keeps it, and its action, as the line changes while the run plays", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openFromLibrary(browser, { width: 390, height: 844 }, 'light', false);
  try {
    const runHead = page.getByRole('region', { name: 'Run', exact: true });
    const opener = runHead.getByRole('button', { name: /^Saved run/ });
    const closeKey = runHead.getByRole('button', { name: 'Close replay banner', exact: true });
    const minimize = runHead.getByRole('button', { name: 'Minimize replay banner', exact: true });
    const menuKey = page.getByRole('button', { name: 'Open run actions menu', exact: true });
    await expect(opener).toBeVisible({ timeout: 30_000 });

    await test.step('Close keeps focus, and stays Close, as the window widens past 600 px and narrows again', async () => {
      await closeKey.focus();
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(minimize).toBeVisible();
      await expect(opener).toHaveCount(0);
      await expect(closeKey).toBeFocused();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(opener).toBeVisible();
      await expect(closeKey).toBeFocused();
    });

    await test.step("the line's opener hands focus to Leave when the full line takes its place, and not to the page", async () => {
      await opener.focus();
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(minimize).toBeVisible();
      await expect(runHead.getByRole('button', { name: 'Leave the replay', exact: true })).toBeFocused();
    });

    await test.step("Minimize hands focus to the run actions key, and on a phone that menu's Show the replay line brings the one-row line back", async () => {
      await minimize.click();
      await expect(runHead).toHaveCount(0);
      await expect(menuKey).toBeFocused();
      await page.setViewportSize({ width: 390, height: 844 });
      await menuKey.click();
      await page.getByRole('menuitem', { name: 'Show the replay line', exact: true }).click();
      await expect(opener).toBeVisible();
      await expect(menuKey).toBeFocused();
    });

    await test.step('Close on the one-row line takes it away whole and puts focus on the run actions key', async () => {
      await expect(opener).toBeVisible();
      await closeKey.click();
      await expect(runHead).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Leave the replay', exact: true })).toHaveCount(0);
      await expect(menuKey).toBeFocused();
    });
  } finally {
    await page.context().close();
  }
});

test('a saved run played in place of a run says so on the one-row line of a phone while it plays', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openFromLibrary(browser, { width: 390, height: 844 }, 'light', false);
  try {
    // The same saved run, opened as a run key opens it when no free run is left.
    const replay = new URL(page.url()).searchParams.get('replay');
    expect(replay, 'Watch opened a saved run').toBeTruthy();
    await page.goto(`/sim?tab=sim&replay=${encodeURIComponent(replay!)}&watchTurn=1&watchPlay=1&instead=no_free_run`);
    const runHead = page.getByRole('region', { name: 'Run', exact: true });
    const opener = runHead.getByRole('button', { name: /^No free run left: a saved run of Mars Genesis/ });
    await expect(opener).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', /^Turn \d of 6 on screen$/);
    await opener.click();
    await expect(runHead.getByTestId('saved-run-instead')).toBeVisible();
    await expect(runHead.getByTestId('saved-run-instead')).toContainText('No free run is left today');
  } finally {
    await page.context().close();
  }
});

test('a dialog the trace opened hands focus back to its key when the window narrows to a phone while the run plays', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openFromLibrary(browser, { width: 1440, height: 900 }, 'light', false);
  try {
    const evidence = page.getByRole('region', { name: 'Simulation evidence', exact: true });
    const toolboxKey = evidence.getByRole('button', { name: /^Open Forged Toolbox/ });
    const toolbox = page.getByRole('dialog', { name: /^Forged toolbox, [\d,]+ tools?$/ });
    const keys = page.locator('[data-watch-play-keys]');
    await expect(toolboxKey).toBeVisible({ timeout: 30_000 });
    await toolboxKey.click();
    await expect(toolbox).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    await expect(toolbox).toHaveCount(0);
    await expect(toolboxKey).toBeFocused();
    await expect(toolboxKey).toBeVisible();
    // The run still plays, so on a phone the trace's keys fold away once focus has left them.
    await expect(keys.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await page.getByRole('slider', { name: 'Run line' }).focus();
    await expect(evidence).toBeHidden();
  } finally {
    await page.context().close();
  }
});

test("on a phone a colony that could not be drawn keeps its leader's head and no tall blank field while the run plays", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openFromLibrary(browser, { width: 390, height: 844 }, 'light', false, async opened => {
    // The second colony's maps are taken out of the stored run's replay: its turns arrive, and it cannot be drawn.
    await opened.route('**/sessions/*/replay*', async route => {
      const response = await route.fetch();
      const body = (await response.text()).split('\n\n')
        .filter(chunk => !(chunk.includes('"type":"systems_snapshot"') && chunk.includes(`"leader":"${DIETRICH.name}"`)))
        .join('\n\n');
      await route.fulfill({ response, body });
    });
  });
  try {
    const sim = page.locator('#tabpanel-sim');
    const evidence = page.getByRole('region', { name: 'Simulation evidence', exact: true });
    const other = sim.getByRole('tablist', { name: 'Shown colony' }).getByRole('tab').nth(1);
    await expect(other).toBeVisible({ timeout: 30_000 });
    await other.click();
    const panel = sim.locator('[data-testid="watch-grid-panel"][data-place="2"]');
    await expect(sim.getByText('This colony could not be drawn.', { exact: true })).toBeVisible();
    // The run plays, and has the screen: the trace's keys are folded away.
    await expect(evidence).toBeHidden();
    await expect(panel.getByRole('button', { name: DIETRICH.name })).toBeVisible();
    expect(await panel.locator('[data-testid^="living-colony-field-"]').evaluate(field => getComputedStyle(field).minHeight),
      'the blank field is not held at 420 px').not.toBe('420px');
  } finally {
    await page.context().close();
  }
});

test('Pause in the middle of a move ends it: after Play nobody is drawn between places again', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openFromLibrary(browser, { width: 1440, height: 900 }, 'light', false);
  try {
    const keys = page.locator('[data-watch-play-keys]');
    await expect.poll(async () => firstAt(await samplesOf(page), lineAt(2)),
      { message: 'turn 2 comes by 8 s', timeout: 30_000, intervals: [50] }).toBeDefined();
    await keys.getByRole('button', { name: 'Pause', exact: true }).click();
    const pausedAt = await nowOf(page);
    await keys.getByRole('button', { name: 'Play', exact: true }).click();
    const playedAt = await nowOf(page);
    await page.waitForFunction(at => performance.now() >= at + 2_000, playedAt);

    const samples = await samplesOf(page);
    const lastOfOne = samples.filter(sample => sample.line === lineAt(1) && Object.keys(sample.places).length > 0).at(-1)!;
    const settled = samples.filter(sample => sample.line === lineAt(2)).at(-1)!;
    const drawnBetween = (sample: Sample) => sample.line === lineAt(2) && between(sample, lastOfOne, settled).length > 0;
    expect(samples.some(sample => sample.at < pausedAt && drawnBetween(sample)), `Pause came while people moved\n${said(samples)}`).toBe(true);
    // A frame already on its way when Pause landed may still draw the move.
    expect(samples.filter(sample => sample.at > pausedAt + 150 && drawnBetween(sample)).map(sample => sample.at),
      'nobody is drawn between places after Pause, nor after Play').toEqual([]);
  } finally {
    await page.context().close();
  }
});

test('on a phone, the other colony chosen after Pause while the turn\'s figures still count shows its figures at once', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openFromLibrary(browser, { width: 390, height: 844 }, 'light', false);
  try {
    const keys = page.locator('[data-watch-play-keys]');
    const other = page.locator('#tabpanel-sim').getByRole('tablist', { name: 'Shown colony' }).getByRole('tab').nth(1);
    await expect(other).toBeVisible({ timeout: 30_000 });
    // From here, on every frame: when, which colony is shown, and the figure column's figures.
    await page.evaluate(() => {
      const frames: Array<{ at: number; place: number; figures: string[] }> = [];
      (window as unknown as { __figures: typeof frames }).__figures = frames;
      let last = '';
      const read = () => {
        const tabs = [...document.querySelectorAll('#tabpanel-sim [role="tablist"][aria-label="Shown colony"] [role="tab"]')];
        const place = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
        const figures = [...document.querySelectorAll('#tabpanel-sim [data-testid="pair-figures"] [data-type-role="figure"]')]
          .map(figure => figure.textContent ?? '');
        const key = `${place}|${figures.join('|')}`;
        if (key !== last) {
          last = key;
          frames.push({ at: Math.round(performance.now()), place, figures });
        }
        requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    });
    await expect.poll(async () => firstAt(await samplesOf(page), lineAt(2)),
      { message: 'turn 2 comes by 8 s', timeout: 30_000, intervals: [50] }).toBeDefined();
    const turnTwo = firstAt(await samplesOf(page), lineAt(2))!;
    await keys.getByRole('button', { name: 'Pause', exact: true }).click();
    await other.click();
    await expect(other).toHaveAttribute('aria-selected', 'true');
    const framesOf = () => page.evaluate(() =>
      (window as unknown as { __figures?: Array<{ at: number; place: number; figures: string[] }> }).__figures ?? []);
    // The frame that first shows the other colony can still be on its way as its tab reads as chosen.
    const switched = async () => (await framesOf()).find(frame => frame.at >= turnTwo && frame.place === 1 && frame.figures.length > 0)?.at;
    await expect.poll(switched, { message: 'the other colony\'s figures were drawn', intervals: [50] }).toBeDefined();
    const switchedAt = (await switched())!;
    // Turn 2's figures count for 0.9 s from when the turn came on screen.
    expect(switchedAt - turnTwo, 'the other colony came on screen while turn 2\'s figures still counted').toBeLessThan(900);
    await page.waitForFunction(at => performance.now() >= at + 1_500, switchedAt);
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', lineAt(2));
    const shown = (await framesOf()).filter(frame => frame.at >= switchedAt && frame.place === 1 && frame.figures.length > 0);
    const settled = shown.at(-1)!.figures;
    expect(shown.filter(frame => frame.figures.join('|') !== settled.join('|')).map(frame => `${frame.at} ms: ${frame.figures.join(', ')}`),
      `every frame of the other colony shows its turn 2 figures: ${settled.join(', ')}`).toEqual([]);
  } finally {
    await page.context().close();
  }
});

test('a run stopped at turn 3 and kept in this browser plays from turn 1 from the Library\'s Watch key, and stops on its last turn', async ({ browser }) => {
  test.setTimeout(90_000);
  // The pair stopped by its reader after three turns, kept in this browser's history only.
  const { events } = watchPairReplay(3, true);
  const createdAt = Date.now() - 60_000;
  const ring = [{
    id: createdAt,
    createdAt: new Date(createdAt).toISOString(),
    events,
    results: [],
    verdict: null,
    scenarioShortName: 'mars',
    summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 3, eventCount: events.length },
  }];
  const context = await browser.newContext({ baseURL: SERVER, viewport: { width: 1440, height: 900 }, locale: 'en-US', timezoneId: 'UTC' });
  await context.addInitScript(value => { window.localStorage.setItem('paracosm-local-history-v2', value); }, JSON.stringify(ring));
  const page = await context.newPage();
  await page.addInitScript(recordPlayback);
  try {
    await page.goto('/sim?tab=library');
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    await expect(keptRows(page)).toHaveCount(1, { timeout: 30_000 });
    await keptRows(page).first().click();
    await pressWatch(page);
    await expect(page).toHaveURL(/[?&]tab=sim/);
    const line = page.getByRole('slider', { name: 'Run line' });
    const turnLine = (turn: number) => new RegExp(`^Turn ${turn} of \\d+ on screen(\\. The run stopped here\\.)?$`);
    await expect(line).toHaveAttribute('aria-valuetext', turnLine(1), { timeout: 30_000 });
    await expect(page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    // The last turn it played is where it stopped.
    await expect(line).toHaveAttribute('aria-valuetext', /^Turn 3 of \d+ on screen\. The run stopped here\.$/, { timeout: 20_000 });
    const atThree = firstAt(await samplesOf(page), (await line.getAttribute('aria-valuetext'))!)!;
    // Its last turn plays its own hold as the turns before it did: a second in, the run still plays it
    // (Pause stands), so its people and figures move in before playback parks on it.
    await page.waitForFunction(at => performance.now() >= at + 1_000, atThree);
    await expect(page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await page.waitForFunction(at => performance.now() >= at + 7_000, atThree);
    const runs = lineRuns(await samplesOf(page)).map(run => run.line).filter(value => /^Turn \d+ of/.test(value));
    expect(runs.map(value => Number(/^Turn (\d+)/.exec(value)![1])), 'turns 1, 2 and 3 in order, and it stays on turn 3').toEqual([1, 2, 3]);
    const samples = await samplesOf(page);
    const one = samples.find(sample => turnLine(1).test(sample.line))!.at;
    const two = samples.find(sample => turnLine(2).test(sample.line))!.at;
    expect(two - one, `turn 1 holds about 6 s\n${said(samples)}`).toBeGreaterThanOrEqual(5_000);
  } finally {
    await context.close();
  }
});

test('under reduced motion no person moves between places, and the turns keep the same pace', async ({ browser }) => {
  test.setTimeout(120_000);
  mkdirSync(PICTURES, { recursive: true });
  const page = await openFromLibrary(browser, { width: 1440, height: 900 }, 'light', true);
  try {
    await expect.poll(async () => firstAt(await samplesOf(page), lineAt(1)), { message: 'Watch opens on turn 1', timeout: 30_000 }).toBeDefined();
    const turnOne = firstAt(await samplesOf(page), lineAt(1))!;
    await page.waitForFunction(at => performance.now() >= at + 3_000, turnOne);
    expect(lineRuns(await samplesOf(page)).filter(run => run.at >= turnOne).map(run => run.line)).toEqual([lineAt(1)]);

    await expect.poll(async () => firstAt(await samplesOf(page), lineAt(2)), { message: 'turn 2 comes by 8 s', timeout: 10_000 }).toBeDefined();
    const turnTwo = firstAt(await samplesOf(page), lineAt(2))!;
    expect(turnTwo - turnOne).toBeGreaterThanOrEqual(5_000);
    expect(turnTwo - turnOne).toBeLessThanOrEqual(8_000);
    await page.waitForFunction(at => performance.now() >= at + 1_000, turnTwo);
    await page.screenshot({ path: `${PICTURES}/turn-2-at-1s-reduced-1440-light.png` });
    await page.waitForFunction(at => performance.now() >= at + 3_000, turnTwo);

    const samples = await samplesOf(page);
    const lastOfOne = samples.filter(sample => sample.line === lineAt(1) && Object.keys(sample.places).length > 0).at(-1)!;
    const settled = samples.filter(sample => sample.line === lineAt(2)).at(-1)!;
    expect(moved(lastOfOne, settled).length, 'people changed place between turn 1 and turn 2').toBeGreaterThan(0);
    const drawnBetween = samples.filter(sample => sample.line === lineAt(2) && between(sample, lastOfOne, settled).length > 0);
    expect(drawnBetween.map(sample => sample.at), 'no frame draws anyone between places').toEqual([]);
    expect(await wrappedFigures(page)).toEqual([]);
  } finally {
    await page.context().close();
  }
});
