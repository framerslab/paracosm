import { mkdir, readFile, readdir } from 'node:fs/promises';
import { test, expect, type Browser, type Locator, type Page } from '@playwright/test';
import { dropRunFile, openTab, scaleText, waitForRunConnection } from '../support/frame.js';
import { watchPairForkableResult, watchPairReplay, type WatchPhase } from '../support/watch-pair-frames.js';
import { pressStart } from '../support/start-run.js';
import { axeFindings, rowsOnOneRow } from '../support/first-screen-measure.js';
import { FIGURES, firstScreen, measureGlyphs, measureText, saidOf, settle } from '../support/readability.js';
import { keepOnlyInBrowser, keptRows, pressWatch } from '../support/library.js';
import { runAgainFrom } from '../support/report-turn.js';

const host = 'http://127.0.0.1:3476';
const base = 'http://127.0.0.1:3478';
const pictures = 'test-pictures/run-screen-a';
const published = 'docs/design/sim-first-screen/run-screen-a';
const captureDate = new Date('2026-01-01T12:00:00Z');
const looks = ['light', 'dark'] as const;
const widths = [320, 360, 390, 430, 480, 600, 768, 1100, 1440] as const;
const measuredWidths = new Set<number>([320, 390, 600, 768, 1100, 1440]);
const pictureWidths = [390, 1440] as const;
const pictureStates = ['playing', 'held', 'stop-menu', 'stop-confirm-own', 'stopped', 'finish'] as const;
const comparePictures = process.env.WATCH_COMPARE_PICTURES === '1';
const compareVerdictPictures = process.env.WATCH_COMPARE_VERDICT_PICTURES === '1';

function pictureHeight(width: number) {
  return width < 600 ? 844 : 900;
}

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The pair screen uses its own fixture server.');
// The fixture serves one active run at a time. Retry each journey independently
// so a regression in an earlier journey still leaves release picture evidence.
test.describe.configure({ mode: 'default' });

async function openPair(browser: Browser, origin: string, width: number, look: string, visitor: number, reducedMotion: 'reduce' | 'no-preference' = 'reduce', ownKey = false, releaseSweep = false, scenario?: string, pick?: string) {
  // Keep each case in its own range so the hosted quota is independent.
  const fixtureNetworks = ['192.0.2', '198.51.100', '203.0.113'];
  const address = `${fixtureNetworks[Math.floor(visitor / 256)]}.${visitor % 256}`;
  const context = await browser.newContext({
    baseURL: origin, viewport: { width, height: pictureHeight(width) },
    locale: 'en-US', timezoneId: 'UTC',
    deviceScaleFactor: 2, reducedMotion,
    extraHTTPHeaders: { 'x-real-ip': address },
  });
  await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
  if (ownKey) await context.addInitScript(() => {
    sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-fixture"}');
  });
  const page = await context.newPage();
  if (releaseSweep) {
    page.setDefaultTimeout(10_000);
    page.setDefaultNavigationTimeout(15_000);
    await page.clock.setFixedTime(captureDate);
    await page.addInitScript(() => {
      const fill = CanvasRenderingContext2D.prototype.fillText;
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      const texts = new WeakMap<HTMLCanvasElement, Array<{ text: string; font: string; color: string; alpha: number }>>();
      Object.assign(window, { watchCanvasWords: (canvas: HTMLCanvasElement) => texts.get(canvas) ?? [] });
      CanvasRenderingContext2D.prototype.clearRect = function (...args) {
        texts.delete(this.canvas);
        clear.apply(this, args);
      };
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        if (this.canvas.getAttribute('role') === 'img') {
          const words = texts.get(this.canvas) ?? [];
          words.push({ text: args[0], font: this.font, color: String(this.fillStyle), alpha: this.globalAlpha });
          texts.set(this.canvas, words);
        }
        fill.apply(this, args);
      };
    });
  }
  if (scenario) expect((await context.request.post('/scenario/switch', { data: { id: scenario } })).ok()).toBe(true);
  await page.goto('/sim?tab=quickstart');
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  if (pick) {
    const key = page.getByTestId('winner-pick').getByRole('button', { name: pick, exact: true });
    await key.click();
    await expect(key).toHaveAttribute('aria-pressed', 'true');
  }
  const accepted = page.waitForResponse(response => new URL(response.url()).pathname === '/setup');
  await pressStart(page);
  const response = await accepted;
  expect(response.ok()).toBe(true);
  await expect(page).toHaveURL(/[?&]tab=sim\b/);
  let runKey = '';
  await expect.poll(async () => {
    const current = await page.request.get('/results');
    if (!current.ok()) return false;
    const run = await current.json() as { runKey?: string };
    runKey = run.runKey ?? '';
    return Boolean(runKey);
  }).toBe(true);
  return { page, context, runKey };
}

async function release(page: Page, runKey: string, phase: WatchPhase, turn = 1) {
  const response = await page.request.post('/__watch_frames', { params: { runKey, phase, turn } });
  expect(response.status()).toBe(204);
}

async function releaseTurn(page: Page, runKey: string, turn: number) {
  for (const phase of ['crisis', 'departments', 'decisions'] as const) {
    await release(page, runKey, phase, turn);
  }
}

async function capture(page: Page, side: 'before' | 'after', name: string) {
  const dir = `${pictures}/${side}`;
  await mkdir(dir, { recursive: true });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const rendered = await page.screenshot({ path: `${dir}/${name}.png`, animations: 'disabled' });
  const viewport = page.viewportSize()!;
  expect([rendered.readUInt32BE(16), rendered.readUInt32BE(20)], name)
    .toEqual([viewport.width * 2, viewport.height * 2]);
}

// An element that never comes fails here in 10 s, not at the test's end with the run still going.
const tones = (element: Locator) => element.evaluate(node => {
  const { color, backgroundColor, borderBlockEndColor, borderBlockStartColor } = getComputedStyle(node);
  return { color, backgroundColor, borderBlockEndColor, borderBlockStartColor };
}, undefined, { timeout: 10_000 });

/** Nothing off the colonies' canvas is in the second leader's colour. At the verdict its marks, points and bars are, and only words must not be. */
async function expectInkOutsideCanvas(watch: Locator, words = false) {
  const offenders = await watch.evaluate((root, words) => {
    const swatch = document.createElement('span');
    swatch.style.color = 'var(--eng)';
    root.append(swatch);
    const teal = getComputedStyle(swatch).color;
    swatch.remove();
    return Array.from(root.querySelectorAll('*'))
      .filter(element => element.tagName !== 'CANVAS' && element.getClientRects().length > 0 && (!words || element.textContent?.trim()))
      .filter(element => {
        const style = getComputedStyle(element);
        return [style.color, style.backgroundColor, style.borderTopColor, style.borderRightColor, style.borderBottomColor, style.borderLeftColor].includes(teal);
      })
      .map(element => ({
        tag: element.tagName,
        class: element.getAttribute('class'),
        label: element.getAttribute('aria-label'),
        text: element.textContent?.trim().slice(0, 80),
      }));
  }, words);
  expect(offenders).toEqual([]);
}

test('one turn compares the two decisions while they arrive', async ({ browser }, info) => {
  test.setTimeout(240_000);
  let visitor = 1 + 5 * info.retry;
  for (const look of ['light', 'dark']) {
    for (const width of [390, 1440]) {
      const { page, context, runKey } = await openPair(browser, host, width, look, visitor++);
      try {
        const watch = page.locator('#tabpanel-sim');
        await release(page, runKey, 'crisis');
        await expect(watch.getByRole('region', { name: 'Turn 1 of 6', exact: true })).toBeVisible();
        const turnHeadings = watch.getByRole('region', { name: 'Turn 1 of 6', exact: true }).getByRole('heading');
        await expect(turnHeadings.first()).toHaveText(/Turn 1 of 6/);
        await expect(watch.getByText('Crisis 3 of 3', { exact: true })).toBeVisible();
        await expect(watch.getByText('Deciding…', { exact: true }).first()).toBeVisible();
        await release(page, runKey, 'departments');
        await expect(watch.getByText('Medical is reporting.', { exact: true }).first()).toBeVisible();
        await release(page, runKey, 'decisions');

        const grid = watch.getByTestId('watch-grid');
        await expect(grid.getByTestId('watch-grid-panel').first()).toBeVisible();
        const pick = (place: string) => watch.getByRole('tab', { name: place });
        if (width === 390) {
          await expect(grid.getByTestId('watch-grid-panel').nth(1)).toBeHidden();
          await pick('1 Aria Chen').focus();
          const selected = await tones(pick('1 Aria Chen'));
          await pick('2 Dietrich Voss').focus();
          await pick('2 Dietrich Voss').press('Enter');
          await expect(pick('2 Dietrich Voss')).toHaveAttribute('aria-selected', 'true');
          await expect(grid.getByTestId('watch-grid-panel').nth(1)).toBeVisible();
          await expect.poll(() => tones(pick('2 Dietrich Voss'))).toEqual(selected);
          await expect(watch.getByText('Balanced leader.', { exact: false }).first()).toBeVisible();
          await pick('1 Aria Chen').click();
        } else {
          await expect(grid.getByTestId('watch-grid-panel').nth(1)).toBeVisible();
          const decisions = watch.getByRole('article', { name: /’s decision$/ });
          for (const ci of [0, 2]) {
            expect(await tones(decisions.nth(ci))).toEqual(await tones(decisions.nth(ci + 1)));
            // What came of each decision, said in its sentence, reads in the same tones on both sides.
            expect(await tones(decisions.nth(ci).locator('[data-watch-outcome]'))).toEqual(await tones(decisions.nth(ci + 1).locator('[data-watch-outcome]')));
          }
        }
        await page.mouse.move(0, 0);
        if (width >= 768) {
          const featured = grid.getByTestId('watch-grid-panel').nth(1).locator('[data-standing=true]').first();
          await expect(featured).toBeVisible();
          expect((await tones(featured)).color).toBe(await featured.evaluate(element => {
            const swatch = document.createElement('span');
            swatch.style.color = 'var(--text-1)';
            document.body.append(swatch);
            const color = getComputedStyle(swatch).color;
            swatch.remove();
            return color;
          }));
        }
        await expectInkOutsideCanvas(watch);
        // Each decision says what came of it in a sentence, as the home page does, and no tag in capitals stands for it.
        for (const text of ['Risky choice, it worked.', 'Cautious choice, it worked.', 'Risky choice, it failed.', 'Cautious choice, it failed.']) {
          await expect(watch.getByText(text, { exact: false }).filter({ visible: true }).first()).toBeVisible();
        }
        await expect(watch.getByText(/^(RISKY|SAFE) (WIN|LOSS)$/)).toHaveCount(0);
        for (const text of ['Bold leader.', 'Careful leader.', 'the water reserve was empty']) {
          await expect(watch.getByText(text, { exact: false }).first()).toBeVisible();
        }
        const choice = watch.getByText('Ration the water for the greenhouse.', { exact: true }).first();
        await expect(choice).toHaveAttribute('data-ai-generated', 'true');
        // The sentence needs no key to read it; the bar's is shown once.
        await expect(watch.getByText('RISKY: took the bold option.', { exact: false })).toHaveCount(0);
        await expect(watch.getByText('The bar comes from the leader’s traits', { exact: false }).filter({ visible: true })).toHaveCount(1);
        const reason = watch.getByRole('button', { name: 'Full reasoning and policies' }).first();
        await reason.click();
        await expect(watch.getByText('Retain a reserve', { exact: true }).filter({ visible: true })).toHaveAttribute('data-ai-generated', 'true');
        await reason.click();
        const crisis = watch.getByRole('button', { name: 'Read the whole crisis' }).first();
        await crisis.click();
        await expect(crisis).toHaveAttribute('aria-expanded', 'true');

        if (width === 390) await pick('2 Dietrich Voss').click();
        await expect(watch.getByText('No decision came back for this crisis.', { exact: true })).toBeVisible();
        const log = watch.getByRole('link', { name: 'See the run’s log in Reports' });
        await log.focus();
        await log.press('Enter');
        await expect(page).toHaveURL(/[?&]tab=reports\b.*#turn-1$/);
        await expect(page.locator('#turn-1 [data-turn-heading]')).toBeFocused();
        await expect(page.getByText('AI-written', { exact: true })).toHaveCount(0);
        await openTab(page, 'sim');
        if (width === 390) await pick('1 Aria Chen').click();

        await release(page, runKey, 'result-first');
        await expect(watch.getByText('Bar 36', { exact: false }).first()).toBeVisible();
        await expect(watch.getByText('Bar 44', { exact: false })).toHaveCount(0);
        for (const phase of ['crisis', 'departments', 'decisions'] as const) await release(page, runKey, phase, 2);
        await expect(watch.getByText('Different crises this turn', { exact: true }).filter({ visible: true })).toHaveCount(2);
        await expect(watch.getByText('Bar 44', { exact: false }).first()).toBeVisible();
        await release(page, runKey, 'result-second');
        if (width === 390) await pick('2 Dietrich Voss').click();
        await expect(watch.getByText('Bar 44', { exact: false }).filter({ visible: true }).first()).toBeVisible();
        await expect(watch.getByRole('button', { name: 'What the bar means' }).first()).toBeVisible();

        await watch.getByRole('button', { name: 'Read all 2 turns at once' }).click();
        await expect(watch.locator('#turn-row-1')).toBeVisible();
        const history = watch.locator('.sim-columns');
        expect((await history.boundingBox())?.height).toBeGreaterThan(0);
        await expectInkOutsideCanvas(watch);
        await watch.getByRole('button', { name: 'Back to one turn at a time' }).click();
        await expect(watch.locator('#watch-turn-heading')).toBeFocused();
        await release(page, runKey, 'verdict');
        await expect((await openReasons(verdictRegion(page))).getByText('Stored water protected the colony.', { exact: true })).toBeVisible();
        await expect(watch.getByRole('status', { name: 'Simulation verdict' })).toHaveCount(0);
        await expectInkOutsideCanvas(watch, true);
      } finally {
        await page.request.post('/clear');
        await context.close();
      }
    }
  }
});

const loadPairRecording = (page: Page, recording: ReturnType<typeof watchPairReplay> & { results?: unknown[] }) => dropRunFile(page, recording);

test('one playhead follows the pair from Watch into Viz', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const visitor = 40 + info.retry;
  const { page, context, runKey } = await openPair(browser, host, 1440, 'dark', visitor, 'no-preference');
  const watch = page.locator('#tabpanel-sim');
  const line = page.getByRole('slider', { name: 'Run line' });
  const turn = (value: number) => expect(line).toHaveAttribute('aria-valuenow', String(value));
  const key = (name: string | RegExp) => watch.getByRole('button', { name });
  const mark = (value: number) => line.locator(`[data-run-mark="${value}"]`);
  const fields = (root: Locator, value: number) => root.getByRole('img', { name: new RegExp(`colony(?:,| at) turn ${value}\\b`, 'i') });
  const sendTurn = (turn: number) => releaseTurn(page, runKey, turn);
  const pace = async (speed: string) => {
    await key(/^Speed,/).click();
    await expect(watch.getByRole('menu', { name: 'Pace of the turns that have arrived' })).toBeVisible();
    await watch.getByRole('menuitemradio', { name: speed, exact: true }).click();
    await expect(key(`Speed, ${speed}`)).toBeFocused();
  };
  try {
    await expect(line).toHaveAttribute('aria-valuenow', '0');
    await expect(mark(1)).toHaveAttribute('data-pending', 'true');
    await expect(key('Back')).toBeDisabled();
    await sendTurn(1);
    await turn(1);
    await expect(mark(1)).toHaveAttribute('data-selected', 'true');
    for (const n of [2, 3]) await sendTurn(n);
    await turn(3);
    await expect(mark(4)).toHaveAttribute('data-pending', 'true');
    await expect(mark(3)).toHaveAttribute('data-selected', 'true');
    await expect(mark(3)).toHaveAttribute('title', 'Turn 3, 2051: Dust Season');
    await expect(mark(3)).toHaveAttribute('data-ai-generated', 'true');
    await expect(fields(watch, 3)).toHaveCount(2);
    await expect(watch.getByRole('list', { name: 'Aria Chen’s figures at turn 3' }).getByText('430 kW', { exact: true })).toBeVisible();

    await key('Pause').click();
    await expect(key('Play')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const canvas = fields(watch, 3).first();
    const frame = () => canvas.evaluate(element => (element as HTMLCanvasElement).toDataURL());
    const pausedFrame = await frame();
    await sendTurn(4);
    await turn(3);
    await expect(key('Turn 4 is in')).toBeEnabled();
    expect(await frame()).toBe(pausedFrame);
    await expect.poll(() => line.evaluate(slider => {
      const track = slider.querySelector(':scope > div[data-arrived]')!;
      const fill = getComputedStyle(track, '::after');
      const arrived = slider.querySelector('[data-run-mark="4"]')!.getBoundingClientRect();
      const fillEnd = track.getBoundingClientRect().left + Number.parseFloat(fill.left) + Number.parseFloat(fill.width);
      return Math.abs(fillEnd - (arrived.left + arrived.width / 2));
    })).toBeLessThanOrEqual(1);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(watch.getByText('Turn 3: Ration the water for the greenhouse.', { exact: true }).first()).toBeVisible();
    await expect(fields(watch, 3)).toHaveCount(2);
    await expect(watch.getByRole('list', { name: 'Aria Chen’s figures at turn 3' }).getByText('430 kW', { exact: true })).toBeVisible();

    await openTab(page, 'viz');
    await expect(fields(page.locator('#tabpanel-viz'), 3)).toHaveCount(2);
    // Turn 4 brought the first colony's snapshot alone. Stepped to it in Viz,
    // the grids draw turn 4 and turn 3, and the highlight compares turn 3,
    // the newest turn both colonies have: never an empty colony, and never
    // the lagging colony's turn 3 told as turn 4's. The highlight stands in
    // the turn story, which its key opens (in More where the row is narrow).
    const viz = page.locator('#tabpanel-viz');
    if (!await viz.getByRole('button', { name: 'Turn story', exact: true }).isVisible()) {
      await viz.getByRole('button', { name: /^Show (more|advanced) tools/ }).click();
    }
    await viz.getByRole('button', { name: 'Turn story', exact: true }).click();
    const highlight = page.locator('#tabpanel-viz [data-turn]');
    await expect(highlight).toHaveAttribute('data-turn', '3');
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await expect(fields(page.locator('#tabpanel-viz'), 4)).toHaveCount(1);
    await expect(fields(page.locator('#tabpanel-viz'), 3)).toHaveCount(1);
    await expect(highlight).toHaveAttribute('data-turn', '3');
    await expect(highlight).toContainText('Turn 3, year');
    await expect(highlight).not.toContainText('Awaiting first turn snapshot');
    await page.keyboard.press('ArrowLeft');
    await expect(highlight).toHaveAttribute('data-turn', '3');
    await openTab(page, 'sim');
    await turn(3);
    await expect(mark(3)).toHaveAttribute('data-selected', 'true');
    await page.reload();
    await turn(3);
    await expect(page).toHaveURL(/[?&]watchTurn=3\b/);
    await expect(fields(watch, 3)).toHaveCount(2);

    await context.setOffline(true);
    await line.focus();
    await line.press('Home');
    await turn(1);
    await expect(key('Back')).toBeDisabled();
    await line.press('ArrowRight');
    await turn(2);
    await context.setOffline(false);
    await expect(page.getByRole('main')).toHaveAttribute('data-run-connection', 'connected');
    await turn(2);

    await mark(1).click();
    await expect(watch.locator('#watch-turn-heading')).toBeFocused();
    const disclosure = key('Read the whole crisis').first();
    await disclosure.focus();
    await disclosure.press('Space');
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    await expect(key('Play')).toBeVisible();
    await line.focus();
    await line.press('End');
    await turn(4);
    await expect(fields(watch, 4)).toHaveCount(1);
    await expect(fields(watch, 3)).toHaveCount(1);
    const missingPower = watch.getByRole('list', { name: 'Dietrich Voss’s figures at turn 4' }).locator('[data-figure="powerKw"]');
    await expect(missingPower.getByText('n/a', { exact: true })).toBeVisible();
    await expect(missingPower.getByText('This run did not send Power.', { exact: true })).toBeVisible();
    await expect(key('Forward')).toBeDisabled();

    // Playback holds a turn 6 seconds at 1x: 12 seconds at 0.5x. The page's
    // clock keeps running between the jumps below, so each wait that must not
    // advance leaves a few seconds of the step unspent.
    for (const speed of ['4x', '2x', '1x', '0.5x']) await pace(speed);
    await page.clock.install();
    await line.press('Home');
    await turn(1);
    await key('Play').click();
    await page.clock.fastForward(9_000);
    await turn(1);
    await page.clock.fastForward(3_000);
    await turn(2);
    await key('Pause').click();
    await pace('1x');
    await key('Play').click();
    await page.clock.fastForward(3_000);
    await turn(2);
    await page.clock.fastForward(3_000);
    await turn(3);
    await key('Pause').click();
    await key('Turn 4 is in').click();
    await turn(4);
    await expect(key('Latest')).toBeDisabled();

    for (const width of [320, 360, 390, 430, 480, 600, 768, 1100, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const keys = await watch.locator('[data-watch-play-keys] button').evaluateAll(buttons =>
        buttons.map(button => button.getBoundingClientRect().toJSON() as DOMRect),
      );
      if (width < 768) {
        // Back, Pause or Play, Forward, Latest, the speed, Talk and Focus, on one row from 320 px.
        expect(keys).toHaveLength(7);
        expect(new Set(keys.map(box => box.y)).size).toBe(1);
        for (const box of keys) {
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }

    await sendTurn(5);
    await sendTurn(6);
    await turn(6);
    await key('Pause').click();
    await release(page, runKey, 'verdict');
    await expect(watch.getByText('The verdict is in. Press Latest to see it, or keep going and it follows turn 6.')).toBeVisible();
    await expect(verdictRegion(page)).toHaveCount(0);
    await key('Latest').click();
    await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(key('Back')).toHaveCount(0);
    await expect(key('Forward')).toHaveCount(0);
    await expect(key('Latest')).toHaveCount(0);
    await expect(verdictRegion(page).getByTestId('run-result')).toBeVisible();
    await key('Watch it again').click();
    await turn(1);
    await expect(key('Latest')).toHaveCount(0);
    await page.clock.fastForward(6_000);
    await turn(2);
    await key('Back').click();
    await turn(1);
    // Forward from the last turn opens the verdict, which removes the turn's
    // heading and the Forward key: a key that opens the verdict moves focus
    // to its outcome.
    await mark(6).click();
    await turn(6);
    await key('Forward').click();
    await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(watch.locator('#watch-verdict-outcome')).toBeFocused();
  } finally {
    await page.request.post('/clear');
    await context.close();
  }

  const saved = await browser.newContext({ baseURL: host, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const page = await saved.newPage();
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    const line = page.getByRole('slider', { name: 'Run line' });
    for (const total of [12, 100]) {
      await loadPairRecording(page, watchPairReplay(total));
      await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
      await expect(line.locator('[data-run-mark]:not([data-run-mark="end"])')).toHaveCount(total);
      await expect(line.locator('[data-run-number]:visible')).toHaveCount(total === 100 ? 10 : total);
      await line.press('Home');
      await line.press('ArrowRight');
      await expect(line).toHaveAttribute('aria-valuenow', '2');
      await page.setViewportSize({ width: 390, height: 844 });
      await line.press('ArrowRight');
      await expect(line).toHaveAttribute('aria-valuetext', `Turn 3 of ${total} on screen`);
      await expect(line.locator('[data-run-number]:visible')).toHaveCount(0);
      await page.setViewportSize({ width: 1440, height: 900 });
      if (total === 12) {
        // The log link of a turn opens Reports at that turn; the report's
        // follow of its newest turn must not carry it away to turn 12.
        await line.press('Home');
        await page.getByRole('link', { name: 'See the run’s log in Reports' }).first().click();
        await expect(page).toHaveURL(/[?&]tab=reports\b.*#turn-1$/);
        await expect(page.locator('#turn-1 [data-turn-heading]')).toBeFocused();
        await page.waitForTimeout(1_500);
        await expect(page.locator('#turn-1')).toBeInViewport();
        await openTab(page, 'sim');
      }
    }
    await loadPairRecording(page, watchPairReplay(3, true));
    await expect(line.locator('[data-run-mark="3"]')).toHaveAttribute('data-interrupted', 'true');
    await expect(line.locator('[data-run-mark]')).toHaveCount(3);
    // A recording of a reader's Stop says so, not that the server interrupted it.
    await expect(page.getByText('You stopped the run at turn 3.', { exact: true })).toBeVisible();
    await expect(page.getByText(/the server interrupted it/)).toHaveCount(0);
    await expect(line).toHaveAttribute('aria-valuenow', '3');
    await line.press('ArrowLeft');
    await expect(line).toHaveAttribute('aria-valuenow', '2');
    await line.press('ArrowRight');
    await expect(line).toHaveAttribute('aria-valuenow', '3');

    const { schemaVersion, events } = watchPairReplay(3);
    await loadPairRecording(page, {
      schemaVersion,
      events: events.filter(event => event.type !== 'systems_snapshot'),
    });
    await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(page.getByRole('heading', { name: 'No verdict came back for this run', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Verdict', exact: true }).getByRole('button', { name: 'Read the report' })).toBeVisible();
    // Its last turn is one press back on the line.
    await line.press('ArrowLeft');
    await expect(page.getByText('Turn 3: Ration the water for the greenhouse.', { exact: true }).first()).toBeVisible();
    await openTab(page, 'viz');
    await expect(page.getByRole('status', { name: 'Simulation verdict' })).toHaveCount(0);
  } finally {
    await saved.close();
  }
});

test('the run identifies its payer and stops only its own run', async ({ browser }, info) => {
  test.setTimeout(180_000);
  let visitor = 100 + info.retry * 12;
  for (const [origin, width, look, payer, own] of [
    [host, 390, 'dark', 'today’s free run', false],
    [host, 390, 'light', 'today’s free run', false],
    [host, 1440, 'dark', 'today’s free run', false],
    [host, 1440, 'light', 'today’s free run', false],
    ['http://127.0.0.1:3477', 1440, 'dark', 'on this server’s API keys', false],
    [host, 390, 'light', 'on your own API key', true],
    [host, 390, 'dark', 'on your own API key', true],
    [host, 1440, 'light', 'on your own API key', true],
    [host, 1440, 'dark', 'on your own API key', true],
  ] as const) {
    const { context, page, runKey } = await openPair(browser, origin, width, look, visitor++, 'reduce', own);
    try {
      const run = page.getByRole('region', { name: 'Run', exact: true });
      await expect(run).toContainText(payer);
      await expect(run.getByRole('status')).toHaveText('Starting the run. Turn 1 is on its way.');
      await release(page, runKey, 'usage', 1);
      if (own) {
        await expect(run).toContainText(/0\.40\sUSD of about 1\.30\sUSD/);
        await expect(run).toContainText('Your provider’s bill can differ.');
      }
      for (const turn of [1, 2, 3]) {
        await release(page, runKey, 'crisis', turn);
        // A turn runs from its crisis until each colony's decisions are in.
        await expect(run.getByRole('status')).toHaveText(`Turn ${turn} is running.`);
        await release(page, runKey, 'decisions', turn);
      }
      await release(page, runKey, 'usage', 3);
      await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '3');
      await expect(run.getByRole('status')).toHaveText('Turn 4 is running.');
      await page.evaluate(save => {
        if (save) sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"sk-fixture"}');
        else sessionStorage.removeItem('paracosm:keyOverrides');
      }, !own);
      if (own) await expect(run).toContainText(/1\.70\sUSD, more than the 1\.30\sUSD/);
      else {
        await expect(page.getByText(/(?:USD|\d+k tokens|\d+ calls)/)).toHaveCount(0);
        await expect(page.locator('[title*=" tokens"][title*=" calls"]')).toHaveCount(0);
      }
      const menu = page.getByRole('button', { name: 'Open run actions menu' });
      const stop = page.getByRole('button', { name: 'Stop the run', exact: true });
      const ask = async () => {
        if (width < 600 && !own) {
          await expect(stop).toHaveCount(0);
          await menu.click();
          await page.getByRole('menuitem', { name: 'Stop the run', exact: true }).click();
        } else await stop.click();
        const keep = page.getByRole('button', { name: 'Keep watching', exact: true });
        await expect(keep).toBeFocused();
        return keep;
      };
      await menu.click();
      await page.getByRole('menuitem', { name: 'Run details', exact: true }).click();
      const details = page.getByRole('region', { name: 'Run details' });
      await expect(details).toContainText('Seed');
      await expect(details).toContainText('Started');
      await expect(details.getByRole('button', { name: 'Close' })).toBeFocused();
      await details.getByRole('button', { name: 'Close' }).click();
      const stopOpener = width < 600 && !own ? menu : stop;
      await (await ask()).click();
      await expect(stopOpener).toBeFocused();
      await (await ask()).press('Escape');
      await expect(stopOpener).toBeFocused();
      await ask();
      if (payer === 'today’s free run') await expect(page.getByText('Stopping keeps this free run used.')).toBeVisible();
      const second = await context.newPage();
      await second.goto('/sim?tab=sim');
      await expect(second.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '3');
      let posts = 0;
      await page.route('**/clear', async route => {
        posts++;
        expect(route.request().postDataJSON()).toEqual({ runKey, stop: true });
        if (width === 390 && !own) {
          const reply = await route.fetch();
          await expect(second.getByRole('heading', { name: 'No run yet.' })).toBeVisible();
          await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '3');
          await route.fulfill({ response: reply });
        } else await route.continue();
      });
      await stop.click();
      await expect(page.getByText('You stopped the run at turn 3.', { exact: true })).toBeVisible();
      await expect(page.getByText('Simulation ended early', { exact: true })).toHaveCount(0);
      await expect(page.getByText(/Reload to resume/)).toHaveCount(0);
      await expect(stop).toHaveCount(0);
      expect(posts).toBe(1);
      await expect(second.getByRole('heading', { name: 'No run yet.' })).toBeVisible();
      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '2');
      await page.unroute('**/clear');
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  }

  const { page, context, runKey } = await openPair(browser, host, 1440, 'dark', visitor++);
  try {
    const stop = page.getByRole('button', { name: 'Stop the run', exact: true });
    await release(page, runKey, 'crisis', 1);
    await release(page, runKey, 'decisions', 1);
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '1');
    await context.setOffline(true);
    await expect(page.getByText('You are offline. Turns that arrive while you are away show when you are back.')).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '1');
    await context.setOffline(false);
    await expect(page.getByText('Turn 2 is running.')).toBeVisible();
    for (const [status, body, message] of [
      [403, {}, 'Stop did not reach the server.'],
      [200, { cleared: true, runKey: 'wrong-run' }, 'Stop did not reach the server.'],
      [200, { cleared: false, reason: 'not_current' }, 'Another run replaced this one.'],
      [200, { cleared: false, reason: 'no_run' }, 'The run has already ended.'],
    ] as const) {
      await page.route('**/clear', route => route.fulfill({ status, json: body }), { times: 1 });
      await stop.click();
      await stop.click();
      await expect(page.getByText(message, { exact: true })).toBeVisible();
    }
    await page.route('**/clear', route => route.abort(), { times: 1 });
    await stop.click();
    await stop.click();
    await expect(page.getByText('Stop did not reach the server.', { exact: true })).toBeVisible();

    await release(page, runKey, 'crisis', 5);
    await release(page, runKey, 'decisions', 5);
    await stop.click();
    await release(page, runKey, 'crisis', 6);
    await release(page, runKey, 'decisions', 6);
    await release(page, runKey, 'verdict', 6);
    await expect(page.getByText('The run is over.', { exact: true })).toBeVisible();
    const response = page.waitForResponse(res => res.url().endsWith('/clear'));
    await stop.click();
    expect(await (await response).json()).toEqual({ cleared: false, reason: 'ended' });
    await expect(page.getByText('The run has already ended.', { exact: true })).toBeVisible();
    const current = await page.request.get('/results');
    expect((await current.json()).runKey).toBe(runKey);
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

test('a stopped turn says what never came, and a phone heads the shown colony’s crisis', async ({ browser }, info) => {
  const { page, context, runKey } = await openPair(browser, host, 390, 'dark', 60 + info.retry * 2, 'reduce', true);
  try {
    const watch = page.locator('#tabpanel-sim');
    const line = page.getByRole('slider', { name: 'Run line' });
    await release(page, runKey, 'crisis', 1);
    await release(page, runKey, 'decisions', 1);
    await release(page, runKey, 'crisis', 2);
    await expect(line).toHaveAttribute('aria-valuenow', '2');
    // Turn 2 gives the two colonies different crises: the phone's heading
    // names the one of the colony it shows.
    const heading = watch.locator('#watch-turn-heading');
    await expect(heading).toContainText('Dust Season');
    await watch.getByRole('tab', { name: '2 Dietrich Voss' }).click();
    await expect(heading).toContainText('Water Shortage');
    await expect(heading).not.toContainText('Dust Season');
    await expect(watch.getByText('Deciding…', { exact: true }).filter({ visible: true }).first()).toBeVisible();

    const stop = page.getByRole('button', { name: 'Stop the run', exact: true });
    await stop.click();
    await expect(page.getByRole('button', { name: 'Keep watching', exact: true })).toBeFocused();
    await stop.click();
    await expect(page.getByText('You stopped the run at turn 2.', { exact: true })).toBeVisible();
    await expect(line).toHaveAttribute('aria-valuenow', '2');
    await expect(watch.getByText('Deciding…', { exact: true })).toHaveCount(0);
    await expect(watch.getByText('The run stopped before this decision.', { exact: true }).filter({ visible: true }).first()).toBeVisible();

    // The saved file keeps the Stop: reopened, the run reads as stopped at
    // its last turn, with no verdict mark at the end of its line.
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Save', exact: true }).click(),
    ]);
    const recording = JSON.parse(await readFile(await download.path(), 'utf8')) as ReturnType<typeof watchPairReplay>;
    await loadPairRecording(page, recording);
    await expect(line.locator('[data-run-mark="end"]')).toHaveCount(0);
    await expect(line.locator('[data-run-mark="2"]')).toHaveAttribute('data-interrupted', 'true');
    await expect(page.getByText('You stopped the run at turn 2.', { exact: true })).toBeVisible();
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

test('a pair that ends without a verdict reaches the end of its line', async ({ browser }, info) => {
  const { page, context, runKey } = await openPair(browser, host, 1440, 'light', 70 + info.retry * 2);
  try {
    const watch = page.locator('#tabpanel-sim');
    const line = page.getByRole('slider', { name: 'Run line' });
    await release(page, runKey, 'crisis', 1);
    await release(page, runKey, 'decisions', 1);
    await expect(line).toHaveAttribute('aria-valuenow', '1');
    // A reader holding turn 1 when the run ends is told the run is over,
    // never that a verdict is in.
    await watch.getByRole('button', { name: 'Pause', exact: true }).click();
    await release(page, runKey, 'crisis', 6);
    await release(page, runKey, 'decisions', 6);
    await release(page, runKey, 'verdict-skipped', 6);
    await expect(page.getByText('The run is over.', { exact: true })).toBeVisible();
    await expect(watch.getByText('The run is over. Press Latest to see its end, or keep going and it follows turn 6.', { exact: true })).toBeVisible();
    await expect(watch.getByText(/The verdict is in/)).toHaveCount(0);
    await expect(line).toHaveAttribute('aria-valuenow', '1');
    await expect(line.locator('[data-run-mark="end"]')).toHaveAttribute('data-arrived', 'true');
    await watch.getByRole('button', { name: 'Latest', exact: true }).click();
    await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(verdictRegion(page).getByRole('heading', { name: 'No verdict came back for this run', exact: true })).toBeVisible();
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

test('a fork shown over its parent pair does not end on the parent’s verdict', async ({ browser }, info) => {
  const { page, context, runKey } = await openPair(browser, host, 1440, 'dark', 76 + info.retry * 2);
  try {
    const line = page.getByRole('slider', { name: 'Run line' });
    for (const turn of [1, 6]) {
      await release(page, runKey, 'crisis', turn);
      await release(page, runKey, 'decisions', turn);
    }
    await expect(line).toHaveAttribute('aria-valuenow', '6');
    // A fork ends with no verdict of its own: its end frame never opens the
    // pair's end, where a parent's verdict would read as the fork's.
    await release(page, runKey, 'fork-complete', 6);
    await expect(page.getByText('The run is over.', { exact: true })).toBeVisible();
    await expect(line.locator('[data-run-mark="end"]')).toHaveAttribute('data-arrived', 'false');
    await expect(line).toHaveAttribute('aria-valuetext', /^Turn 6 of \d+ on screen$/);
    await expect(page.locator('#tabpanel-sim').getByText('No verdict came back for this run.', { exact: true })).toHaveCount(0);
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

/**
 * A pair stopped at turn 3, by its reader or by a provider error, saved with
 * a result Reports can fork from: Aria Chen's run with a real kernel
 * snapshot at the end of each turn.
 */
function stoppedForkableRecording(stop: 'reader' | 'provider') {
  const leader = 'Aria Chen';
  const { schemaVersion, events } = watchPairReplay(3);
  return {
    schemaVersion,
    events: stop === 'reader'
      ? watchPairReplay(3, true).events
      : [...events,
          { type: 'provider_error', leader, data: { turn: 3, kind: 'quota', message: 'Fixture quota exhausted' } },
          { type: 'sim_aborted', data: { reason: 'provider_error', completedTurns: 3 } }],
    results: [watchPairForkableResult(leader, 3)],
  };
}

for (const [stop, said, visitor] of [
  ['reader', 'You stopped the run at turn 3.', 82],
  ['provider', 'The run stopped at turn 3: the model provider returned an error.', 88],
] as const) test(`a fork of a recording stopped by its ${stop} runs as its own run, and its file keeps no stop of its parent`, async ({ browser }, info) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({
    baseURL: host, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce',
    extraHTTPHeaders: { 'x-real-ip': `192.0.2.${visitor + info.retry * 2}` },
  });
  const page = await context.newPage();
  try {
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    const line = page.getByRole('slider', { name: 'Run line' });
    const interrupted = line.locator('[data-run-mark][data-interrupted="true"]');
    const banner = page.getByRole('alert').filter({ hasText: 'Fixture quota exhausted' });
    // The run's state line. A stop the reader did not make carries a warning
    // glyph before its words, so the line is matched by the words it holds.
    const stopLine = page.locator('#tabpanel-sim').getByRole('status').filter({ hasText: said });
    await loadPairRecording(page, stoppedForkableRecording(stop));
    await expect(stopLine.first()).toBeVisible();
    await expect(interrupted).toHaveCount(1);
    await expect(banner).toHaveCount(stop === 'provider' ? 1 : 0);

    // Fork Aria Chen's run at turn 1. The fork keeps the pair as its history.
    await openTab(page, 'reports');
    await runAgainFrom(page, 1);
    const dialog = page.getByRole('dialog', { name: 'Run again from turn 1' });
    const posted = page.waitForRequest(request => new URL(request.url()).pathname === '/setup' && request.method() === 'POST');
    const accepted = page.waitForResponse(response => new URL(response.url()).pathname === '/setup');
    await dialog.getByRole('button', { name: 'Fork', exact: true }).click();
    const body = (await posted).postDataJSON() as { actors: Array<{ name: string }>; forkFrom?: { atTurn: number } };
    expect(body.actors.map(actor => actor.name)).toEqual(['Aria Chen']);
    expect(body.forkFrom?.atTurn).toBe(1);
    expect((await accepted).ok()).toBe(true);
    let runKey = '';
    await expect.poll(async () => {
      const current = await page.request.get('/results');
      runKey = current.ok() ? (await current.json() as { runKey?: string }).runKey ?? '' : '';
      return runKey;
    }).not.toBe('');

    // The fork runs: Stop is offered, and the parent's stop marks no turn of
    // it, nor does the parent's provider error stand over it.
    await openTab(page, 'sim');
    await expect(page.getByRole('button', { name: 'Stop the run', exact: true })).toBeVisible();
    await expect(line.locator('[data-run-mark="3"]')).toBeVisible();
    await expect(interrupted).toHaveCount(0);
    await expect(stopLine).toHaveCount(0);
    await expect(banner).toHaveCount(0);
    // The run status bar reads the fork's own state: Running, never the
    // parent's end carried over as Complete.
    await expect(page.getByRole('status', { name: /^Simulation status: Running\./ })).toHaveCount(1);
    await expect(page.getByRole('status', { name: /^Simulation status: Complete\./ })).toHaveCount(0);
    // A run file dropped while the fork runs waits for the fork's end: the
    // fork stays on screen.
    await loadPairRecording(page, watchPairReplay(2));
    await expect(page.getByText('A run file opens once the run on screen ends.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Stop the run', exact: true })).toBeVisible();

    await release(page, runKey, 'fork-complete', 3);
    await expect(page.getByText('The run is over.', { exact: true })).toBeVisible();
    await expect(interrupted).toHaveCount(0);

    // Saved, the fork's file holds no stop: the parent's stays in the parent's file.
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Save', exact: true }).click(),
    ]);
    const saved = JSON.parse(await readFile(await download.path(), 'utf8')) as ReturnType<typeof watchPairReplay>;
    expect(saved.events.filter(event => event.type === 'sim_aborted')).toEqual([]);
    await loadPairRecording(page, saved);
    await expect(line.locator('[data-run-mark="3"]')).toBeVisible();
    await expect(interrupted).toHaveCount(0);
    await expect(stopLine).toHaveCount(0);
    await expect(banner).toHaveCount(0);
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

test('a fork of a run another tab started keeps its own provider error', async ({ browser }, info) => {
  test.setTimeout(180_000);
  // Another tab of the same visitor starts the pair on its own key, so this
  // page watches a run it did not start, and the fork it opens is the
  // visitor's run of the day.
  const { context, runKey: parentKey } = await openPair(browser, host, 1440, 'dark', 94 + info.retry, 'reduce', true);
  const page = await context.newPage();
  try {
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    const banner = page.getByRole('alert').filter({ hasText: 'Fixture quota exhausted' });
    for (const turn of [1, 2, 3]) await releaseTurn(page, parentKey, turn);
    // The first leader returns a result Reports can fork from, then a
    // provider error at turn 3 ends the pair.
    await release(page, parentKey, 'result-forkable', 3);
    await release(page, parentKey, 'provider-error', 3);
    await expect(banner).toHaveCount(1);

    await openTab(page, 'reports');
    await runAgainFrom(page, 1);
    const dialog = page.getByRole('dialog', { name: 'Run again from turn 1' });
    const accepted = page.waitForResponse(response => new URL(response.url()).pathname === '/setup');
    await dialog.getByRole('button', { name: 'Fork', exact: true }).click();
    expect((await accepted).ok()).toBe(true);
    let runKey = '';
    await expect.poll(async () => {
      const current = await page.request.get('/results');
      runKey = current.ok() ? (await current.json() as { runKey?: string }).runKey ?? '' : '';
      return runKey === parentKey ? '' : runKey;
    }).not.toBe('');
    await openTab(page, 'sim');
    await expect(page.getByRole('button', { name: 'Stop the run', exact: true })).toBeVisible();
    await expect(banner).toHaveCount(0);

    // The fork's own provider error, at the turn and under the leader of the
    // parent's, is the fork's: it shows, never taken for a repeat of the
    // parent's frame.
    await release(page, runKey, 'provider-error', 3);
    await expect(banner).toHaveCount(1);

    // Saved, the fork's file holds the fork's own stop, after its first
    // frame, and reopens as a run the provider stopped.
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: 'Save', exact: true }).click(),
    ]);
    const saved = JSON.parse(await readFile(await download.path(), 'utf8')) as ReturnType<typeof watchPairReplay>;
    const savedEvents = saved.events as unknown as Array<{ type: string; data?: { fork?: boolean; reason?: string } }>;
    const forkStart = savedEvents.findIndex(event => event.type === 'status' && event.data?.fork === true);
    expect(forkStart).toBeGreaterThanOrEqual(0);
    expect(savedEvents.slice(forkStart).filter(event => event.type === 'sim_aborted').map(event => event.data?.reason))
      .toEqual(['provider_error']);
    await loadPairRecording(page, saved);
    await expect(page.locator('#tabpanel-sim').getByRole('status')
      .filter({ hasText: /The run stopped at turn \d+: the model provider returned an error\./ })).toHaveCount(1);
    await expect(banner).toHaveCount(1);
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

test('Watch announces a missing replay and returns to Run without it', async ({ page }) => {
  await page.goto(`${host}/sim?tab=sim&replay=00000000-0000-0000-0000-000000000000`);
  const watch = page.locator('#tabpanel-sim');
  const alert = watch.getByRole('alert').filter({ hasText: 'Check the replay link' });
  await expect(alert.getByRole('heading', { name: 'This saved run could not be found.' })).toBeVisible();
  await expect(watch.getByRole('slider', { name: 'Run line' })).toHaveCount(0);
  await watch.getByRole('link', { name: 'Go to Run', exact: true }).click();
  await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'quickstart' && !url.searchParams.has('replay'));
});

async function expectReleaseLayout(page: Page, width: number) {
  // Resize and text zoom change which rows are visible and trigger new
  // measurements in the scrollers. Let the new layout paint before testing it.
  await settle(page.locator('body'));
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), 'document width').toBeLessThanOrEqual(width);
  expect.soft(await rowsOnOneRow(page)).toEqual([]);
  const rows = page.locator('[data-fade-start]:visible, [data-watch-play-keys]:visible, [data-watch-run-keys]:visible');
  const rowIds = await rows.evaluateAll(nodes => {
    for (const old of document.querySelectorAll('[data-watch-layout-check]')) {
      old.removeAttribute('data-watch-layout-check');
    }
    return nodes.map((node, i) => {
      const id = String(i);
      node.setAttribute('data-watch-layout-check', id);
      return id;
    });
  });
  for (const id of rowIds) {
    // Keep measuring the same row while focus and scrolling affect the layout.
    const row = page.locator(`[data-watch-layout-check="${id}"]`);
    const { name, centres, overflow } = await row.evaluate(node => ({
      name: node.getAttribute('aria-label') ?? node.className,
      centres: Array.from(node.children)
        .map(child => child.getBoundingClientRect())
        .filter(box => box.width > 0 && box.height > 0)
        .map(box => box.top + box.height / 2),
      overflow: node.scrollWidth > node.clientWidth + 1,
    }));
    if (centres.length > 1) expect.soft(Math.max(...centres) - Math.min(...centres), String(name)).toBeLessThanOrEqual(1);
    if (overflow) {
      await row.evaluate(node => { node.scrollLeft = 0; });
      const scroller = row.locator('..');
      const previous = scroller.getByRole('button', { name: /^(Show previous|Previous sections)/ });
      const next = scroller.getByRole('button', { name: /^(Show next|Next sections)/ });
      await expect(previous).toBeDisabled();
      await expect(next).toBeEnabled();
      if (name === 'Leader statistics') await expect.soft(row).toHaveAttribute('tabindex', '0');
      await next.focus();
      await expect(next).toBeFocused();
      const travel = await row.evaluate(node => Math.ceil(node.scrollWidth / (node.clientWidth * 0.8)));
      for (let step = 0; step <= travel && await next.isEnabled(); step++) {
        const left = await row.evaluate(node => node.scrollLeft);
        await next.press('Enter');
        await expect.poll(async () => {
          const { offset, end } = await row.evaluate(node => ({
            offset: node.scrollLeft,
            end: node.scrollWidth - node.clientWidth,
          }));
          if (end - offset <= 1) return next.isDisabled();
          return offset > left;
        }, { message: `${name} advances and updates its arrow at the end` }).toBe(true);
      }
      await expect(next).toBeDisabled();
      await expect(previous).toBeFocused();
      await previous.press('Enter');
      await expect(next).toBeEnabled();
      await row.evaluate(node => { node.scrollLeft = 0; });
    }
  }
  if (width < 768) {
    const keys = page.locator('[data-watch-play-keys] button:visible');
    for (const key of await keys.all()) {
      const box = await key.boundingBox();
      expect.soft(box?.width, 'play key width').toBeGreaterThanOrEqual(FIGURES.phoneTarget);
      expect.soft(box?.height, 'play key height').toBeGreaterThanOrEqual(FIGURES.phoneTarget);
    }
  }
}

async function expectReleaseWords(page: Page, state: string, body = page.locator('body')) {
  await settle(body);
  const words = await measureText(page, body, { unroundedContrast: true });
  const faults = words.filter(word => {
    if (!/[\p{L}\p{N}]/u.test(word.text) || word.selector.includes('[data-read-exception="wordmark"]')) return false;
    const prose = word.role === 'body' || word.role === 'heading';
    const primary = word.selector.includes('[data-read-exception="primary-key-label"]');
    const minRatio = primary ? FIGURES.glyphRatio : prose ? FIGURES.bodyRatio : FIGURES.otherRatio;
    return word.px < (prose ? FIGURES.bodyPx : FIGURES.otherPx) || word.ratio < minRatio;
  });
  expect.soft(faults.map(saidOf), state).toEqual([]);
  const glyphs = await measureGlyphs(page, body);
  expect.soft(glyphs.filter(glyph => glyph.ratio < FIGURES.glyphRatio), state).toEqual([]);
}

async function expectReleaseGrid(page: Page) {
  const panels = page.getByTestId('watch-grid-panel').filter({ visible: true });
  for (const panel of await panels.all()) {
    const standing = panel.locator('[data-standing=true]');
    expect.soft(await standing.count()).toBeLessThanOrEqual(3);
    for (const label of await standing.all()) {
      expect.soft(await label.evaluate(node => parseFloat(getComputedStyle(node).fontSize)))
        .toBeGreaterThanOrEqual(FIGURES.otherPx);
    }
  }
}

async function paintTurn3(page: Page, runKey: string, prior = false) {
  await releaseTurn(page, runKey, 1);
  if (!prior) {
    const watch = page.getByRole('main', { name: 'Watch', exact: true });
    // Let the visitor see the first decision's outcome and the bar's explanation before sending the next turn.
    // Otherwise the first explanation can land on turn 3 in some captures.
    await expect(watch.getByText(/^(Risky|Cautious) choice, it (worked|failed)\.$/).filter({ visible: true }).first()).toBeVisible();
  }
  await releaseTurn(page, runKey, 2);
  await releaseTurn(page, runKey, 3);
}

async function readPictureMatrix(page: Page, runKey: string, width: number, look: string, side: 'before' | 'after') {
  const prior = side === 'before';
  const menu = page.getByRole('button', { name: 'Open run actions menu' });
  const line = page.getByRole('slider', { name: 'Run line' });
  const snap = async (state: typeof pictureStates[number]) => {
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await settle(page.locator('body'));
    await expect(page.getByRole('button', { name: /^Spotlight:/ })).toHaveCount(0, { timeout: 8_000 });
    await capture(page, side, `${state}-${width}-${look}`);
  };

  await paintTurn3(page, runKey, prior);
  if (prior) await expect(page.locator('#turn-row-3')).toBeVisible();
  else {
    await expect(line).toHaveAttribute('aria-valuenow', '3');
    await expect(page.getByRole('img', { name: /Aria Chen.s colony at turn 3: 11 people/i })).toBeVisible();
    if (width >= 768) await expect(page.getByRole('img', { name: /Dietrich Voss.s colony at turn 3: 12 people/i })).toBeVisible();
  }
  await snap('playing');
  await menu.click();
  if (prior) await expect(page.getByRole('menuitem', { name: 'Clear local data' })).toBeVisible();
  else if (width < 600) await expect(page.getByRole('menuitem', { name: 'Stop the run' })).toBeVisible();
  await snap('stop-menu');
  await page.keyboard.press('Escape');
  await expect(menu).toHaveAttribute('aria-expanded', 'false');

  if (prior) {
    await releaseTurn(page, runKey, 4);
    await page.goto('/sim?tab=viz');
    await waitForRunConnection(page);
    const scrubber = page.getByRole('slider', { name: 'Scrub timeline' });
    await expect(scrubber).toHaveAttribute('aria-valuetext', 'Turn 4 of 4');
    await scrubber.press('ArrowLeft');
    await expect(scrubber).toHaveAttribute('aria-valuetext', 'Turn 3 of 4');
  } else {
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await releaseTurn(page, runKey, 4);
    await expect(page.getByRole('button', { name: 'Turn 4 is in' })).toBeEnabled();
    await expect(line).toHaveAttribute('aria-valuenow', '3');
  }
  await snap('held');

  if (prior) {
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
  }
  for (const turn of [5, 6]) await releaseTurn(page, runKey, turn);
  const notifications = page.getByRole('status', { name: 'Notifications' });
  await release(page, runKey, 'verdict');
  await expect(notifications.getByRole('button', { name: 'Dismiss' })).toHaveCount(0, { timeout: 16_000 });
  if (!prior) {
    await expect(page.getByText(/The verdict is in\. Press Latest/)).toBeVisible();
    await page.getByRole('button', { name: 'Latest', exact: true }).click();
    await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(page.getByRole('button', { name: 'Watch it again' })).toBeVisible();
  }
  const headline = 'Stored water protected the colony.';
  // The judge's own words stand one press under the result.
  if (!prior) await page.getByRole('button', { name: /^The judge’s reasons/ }).click();
  const verdict = page.getByRole('main', { name: 'Watch', exact: true }).getByText(headline, { exact: true });
  await expect(verdict).toBeVisible();
  if (!prior) {
    // Share comes in once the server has kept the run: each box is read after the keys before it.
    const keys = ['Copy the verdict', 'Read the report', 'Change one thing and run it again', 'Share', 'Read all 6 turns at once'];
    const boxes = [];
    for (const name of keys) {
      const key = page.getByRole('button', { name, exact: true });
      await expect(key).toBeVisible();
      boxes.push((await key.boundingBox())!);
    }
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        const overlapWidth = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const overlapHeight = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        expect(overlapWidth <= 0 || overlapHeight <= 0, 'the end keys have separate targets').toBe(true);
      }
    }
  }
  await settle(page.locator('body'));
  if (prior) {
    await verdict.scrollIntoViewIfNeeded();
    await capture(page, side, `finish-${width}-${look}`);
  } else {
    await snap('finish');
    if (width === 1440) {
      for (const viewport of widths) {
        await page.setViewportSize({ width: viewport, height: pictureHeight(viewport) });
        const body = page.locator('body');
        await settle(body);
        await expectReleaseLayout(page, viewport);
        if (measuredWidths.has(viewport)) await expectReleaseWords(page, `${look}, ${viewport}px, finished`);
      }
      expect.soft(await axeFindings(page, 'body')).toEqual([]);
    }
  }
}

for (const [lookIndex, look] of looks.entries()) {
  for (const [widthIndex, width] of pictureWidths.entries()) {
    test(`captures the pair at ${width}px in ${look}`, async ({ browser }, info) => {
      test.setTimeout(120_000);
      let visitor = 190 + lookIndex * 24 + widthIndex * 12 + info.retry * 4;
      const sides = process.env.WATCH_BASE_DIST && !process.env.WATCH_PAIR_B_PICTURES ? ['before', 'after'] as const : ['after'] as const;
      for (const side of sides) {
        const prior = side === 'before';
        const origin = prior ? base : host;
        const live = await openPair(browser, origin, width, look, visitor++, 'reduce', false, true);
        try {
          await test.step(`${side}: playing, run actions, held and finished`, () =>
            readPictureMatrix(live.page, live.runKey, width, look, side));
        } finally {
          await live.page.request.post('/clear');
          await live.context.close();
        }

        const { page, context, runKey } = await openPair(browser, origin, width, look, visitor++, 'reduce', true, true);
        try {
          await paintTurn3(page, runKey, prior);
          await release(page, runKey, 'usage', 3);
          if (prior) await expect(page.locator('#turn-row-3')).toBeVisible();
          else await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '3');
          const stop = page.getByRole('button', { name: 'Stop the run', exact: true });
          const menu = page.getByRole('button', { name: 'Open run actions menu' });
          if (prior) {
            await menu.click();
            await expect(page.getByRole('menuitem', { name: 'Clear local data' })).toBeVisible();
          } else {
            await stop.click();
            await expect(page.getByRole('button', { name: 'Keep watching' })).toBeFocused();
          }
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await settle(page.locator('body'));
          await capture(page, side, `stop-confirm-own-${width}-${look}`);
          if (prior) {
            page.once('dialog', dialog => dialog.accept());
            await page.getByRole('menuitem', { name: 'Clear local data' }).click();
            await expect(page).toHaveURL(/[?&]tab=settings\b/);
            await openTab(page, 'sim');
            await expect(page.getByRole('heading', { name: 'No run yet.', exact: true })).toBeVisible();
          } else {
            await stop.click();
            await expect(page.getByText('You stopped the run at turn 3.', { exact: true })).toBeVisible();
          }
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
          await settle(page.locator('body'));
          await capture(page, side, `stopped-${width}-${look}`);
        } finally {
          await page.request.post('/clear');
          await context.close();
        }
      }
    });
  }
}

for (const [index, look] of looks.entries()) {
  test(`the released pair holds its rows, words and controls in ${look}`, async ({ browser }, info) => {
    test.setTimeout(180_000);
    const playing = await openPair(browser, host, 390, look, 180 + index * 4 + info.retry, 'reduce', false, true);
    const { page, context, runKey } = playing;
    try {
      await paintTurn3(page, runKey);
      const line = page.getByRole('slider', { name: 'Run line' });
      await expect(line).toHaveAttribute('aria-valuenow', '3');
      const measure = async (state: string) => {
        for (const width of widths) {
          await page.setViewportSize({ width, height: pictureHeight(width) });
          await settle(page.locator('body'));
          await expectReleaseLayout(page, width);
          if (measuredWidths.has(width)) await expectReleaseWords(page, `${look}, ${width}px, ${state}`);
        }
      };
      await info.attach(`playing-390-${look}-composition`, {
        contentType: 'application/json',
        body: JSON.stringify(await firstScreen(page, page.locator('body')), null, 2),
      });
      await measure('playing');
      await expectReleaseGrid(page);
      await expectInkOutsideCanvas(page.locator('#tabpanel-sim'));
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await releaseTurn(page, runKey, 4);
      await expect(line).toHaveAttribute('aria-valuenow', '3');
      await measure('held');
      await page.setViewportSize({ width: 320, height: 844 });
      const more = page.locator('#root .sh-more');
      const openActions = async () => {
        await more.click();
        await page.getByRole('menuitem', { name: 'Run actions', exact: true }).click();
      };
      await openActions();
      await expectReleaseWords(page, `${look}, run actions`);
      await page.getByRole('menuitem', { name: 'Stop the run' }).press('Enter');
      const keep = page.getByRole('button', { name: 'Keep watching', exact: true });
      await expect(keep).toBeFocused();
      await expectReleaseWords(page, `${look}, Stop confirmation`);
      expect.soft(await axeFindings(page, 'body')).toEqual([]);
      await scaleText(page, 2);
      await page.addStyleTag({ content: '#tabpanel-sim, #tabpanel-sim * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }' });
      await expectReleaseLayout(page, 320);
      await keep.press('Escape');
      await expect(more).toBeFocused();
      // Remove the browser-only spacing pass before measuring the stopped and empty states.
      await page.reload();
      await expect(line).toHaveAttribute('aria-valuenow', '3');
      await openActions();
      await page.getByRole('menuitem', { name: 'Stop the run' }).click();
      await page.getByRole('button', { name: 'Stop the run', exact: true }).click();
      await expect(page.getByText('You stopped the run at turn 4.', { exact: true })).toBeVisible();
      await measure('stopped');
      await page.reload();
      await expect(page.getByRole('heading', { name: 'No run yet.', exact: true })).toBeVisible();
      await measure('empty');
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  });
}

async function comparePublishedPictures(page: Page, captured: string, committed: string, before: string[], after: string[]) {
  for (const [side, expected] of [['before', before], ['after', after]] as const) {
    for (const dir of [captured, committed]) {
      const files = await readdir(`${dir}/${side}`).catch(error => {
        if (error.code !== 'ENOENT') throw error;
        return [];
      });
      expect(files.sort(), `${dir}/${side}`).toEqual([...expected].sort());
    }
  }
  for (const side of ['before', 'after'] as const) {
    for (const file of side === 'before' ? before : after) {
      const [actual, expected] = await Promise.all([
        readFile(`${captured}/${side}/${file}`),
        readFile(`${committed}/${side}/${file}`),
      ]);
      const width = Number(file.match(/-(\d+)\.png$|-(\d+)-(?:light|dark)\.png$/)?.slice(1).find(Boolean));
      const size = [width * 2, pictureHeight(width) * 2];
      expect.soft([actual.readUInt32BE(16), actual.readUInt32BE(20)], `${side}/${file}`).toEqual(size);
      expect.soft([expected.readUInt32BE(16), expected.readUInt32BE(20)], `published ${side}/${file}`).toEqual(size);
      if (side === 'before' || actual.equals(expected)) continue;
      const comparison = await page.evaluate(async sources => {
        const decode = async (png: string) => {
          const bytes = Uint8Array.from(atob(png), byte => byte.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        };
        const [actual, expected] = await Promise.all(sources.map(decode));
        return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
      }, [actual.toString('base64'), expected.toString('base64')]);
      expect.soft(comparison, `after/${file} matches the published pixels`).toBe(true);
    }
  }
}

test('compares the published pair pictures', async ({ page }) => {
  test.skip(!comparePictures, 'The published picture comparison runs after the capture upload.');
  test.setTimeout(120_000);
  const files = pictureStates.flatMap(state => pictureWidths.flatMap(width => looks.map(look => `${state}-${width}-${look}.png`)));
  await comparePublishedPictures(page, pictures, published, files, files);
});

const pairNames = ['Aria Chen', 'Dietrich Voss'] as const;
const winScores = {
  a: { survival: 8, prosperity: 7, morale: 6, innovation: 9 },
  b: { survival: 6, prosperity: 7, morale: 8, innovation: 5 },
};
const judgeReasoning = '1. Survival: Aria Chen kept two more colonists alive.\n2. The reserve decided the dust season.';
const verdictPictures = 'test-pictures/run-screen-b';
const verdictRegion = (page: Page) => page.locator('#tabpanel-sim').getByRole('region', { name: 'Verdict', exact: true });

async function releaseVerdict(page: Page, runKey: string, verdict: Record<string, unknown> = {}, omit: string[] = []) {
  const response = await page.request.post('/__watch_frames', {
    params: { runKey, phase: 'verdict', turn: 1, verdict: JSON.stringify(verdict), omit: omit.join(',') },
  });
  expect(response.status()).toBe(204);
}

/** The run whose end the page has told, and whether its save was answered. */
const endTold = (page: Page) => page.evaluate(() => [
  sessionStorage.getItem('paracosm:terminalToastFingerprint'),
  sessionStorage.getItem('paracosm:simSavedToastFingerprint') !== null,
]);

/** A run that ends on Watch raises no notice over it: Watch shows the end itself. */
async function expectNoEndNotice(page: Page, runKey: string) {
  const notices = page.getByRole('status', { name: 'Notifications' });
  // The verdict can render before the page has handled the finish and the save: read the stack after both.
  await expect.poll(() => endTold(page), { timeout: 30_000 }).toEqual([runKey, true]);
  await expect(notices).toBeEmpty();
}

test('compares the published verdict and colony pictures', async ({ page }) => {
  test.skip(!compareVerdictPictures, 'The published picture comparison runs after the capture upload.');
  test.setTimeout(120_000);
  const matched = looks.flatMap(look => [
    ...pictureWidths.flatMap(width => ['watch-playing', 'watch-figures', 'watch-verdict'].map(state => `${state}-${look}-${width}.png`)),
    `watch-playing-place-2-${look}-390.png`,
  ]);
  const added = [
    ...looks.flatMap(look => [
      `colonies-final-${look}-1440.png`, `colonies-final-place-2-${look}-390.png`,
      `starting-colony-${look}-1440.png`, `starting-colony-${look}-390.png`,
      `starting-colony-place-2-${look}-390.png`,
    ]),
    'reports-return-dark-1440.png', 'verdict-corporate-quarterly-dark-1440.png',
    'verdict-failed-light-1440.png', 'verdict-held-dark-390.png', 'verdict-long-headline-light-320.png',
    'verdict-pending-dark-1440.png', 'verdict-reasoning-dark-1440.png', 'verdict-skipped-dark-390.png',
    'verdict-t2d-glp1-protocol-dark-1440.png', 'verdict-tie-light-390.png',
    'verdict-win-dark-1440.png', 'verdict-win-dark-390.png',
  ];
  await comparePublishedPictures(page, verdictPictures, 'docs/design/sim-first-screen/run-screen-b', matched, [...matched, ...added]);
});

/** This release's working pictures, beside P11a's. */
async function captureVerdict(page: Page, name: string, side: 'before' | 'after' = 'after', subject?: Locator) {
  const dir = `${verdictPictures}/${side}`;
  await expect(page.getByRole('status', { name: 'Notifications' }).getByRole('button', { name: 'Dismiss' }))
    .toHaveCount(0, { timeout: 16_000 });
  if (subject) await subject.scrollIntoViewIfNeeded();
  await mkdir(dir, { recursive: true });
  await page.mouse.move(0, 0);
  await settle(page.locator('body'));
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const viewport = page.viewportSize()!;
  const rendered = await page.screenshot({ path: `${dir}/${name}-${viewport.width}.png`, animations: 'disabled' });
  expect([rendered.readUInt32BE(16), rendered.readUInt32BE(20)], name).toEqual([viewport.width * 2, viewport.height * 2]);
}

/** A clipboard that keeps what it is given, or refuses every write. */
async function answerClipboard(page: Page, answer: 'ok' | 'refused') {
  await page.evaluate(result => {
    const copies: string[] = [];
    Object.assign(window, { watchCopies: copies });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          if (result === 'refused') return Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
          copies.push(text);
          return Promise.resolve();
        },
        readText: () => Promise.resolve(''),
      },
    });
  }, answer);
}

/** The scores: both leaders named over them, then two bars a score out of 10, one a leader, each with its figure; a score both came to is said to be level. */
async function expectScores(verdict: Locator, names: readonly [string, string], scores: typeof winScores) {
  const part = verdict.getByRole('region', { name: 'The judge’s scores, out of 10' });
  const axes = [['Survival', 'survival'], ['Prosperity', 'prosperity'], ['Morale', 'morale'], ['Innovation', 'innovation']] as const;
  await expect(part.getByRole('term')).toHaveText(axes.map(([label, axis]) => (Math.abs(scores.a[axis] - scores.b[axis]) < 0.5 ? `${label} level` : label)));
  await expect(part.getByRole('definition')).toHaveText(axes.flatMap(([, axis]) => [`${names[0]} ${scores.a[axis].toFixed(1)}`, `${names[1]} ${scores.b[axis].toFixed(1)}`]));
}

/** Opens the judge's own words under the result, and gives them back. */
async function openReasons(verdict: Locator): Promise<Locator> {
  const key = verdict.getByRole('button', { name: /^The judge’s reasons/ });
  if (await key.getAttribute('aria-expanded') === 'false') await key.click();
  await expect(key).toHaveAttribute('aria-expanded', 'true');
  return verdict.getByTestId('judge-reasons');
}

/** What the page says of this fixture's pair: the figure its judged winner ended furthest ahead on. */
const WINS = 'Aria Chen wins, 50% ahead on science';

test('the pair verdict stays with its run and opens Reports', async ({ browser }, info) => {
  test.setTimeout(480_000);
  let visitor = 300 + info.retry * 24;
  const outcome = (page: Page) => page.locator('#watch-verdict-outcome');

  {
    // Followed to its verdict on a wide screen (QA 9.1, 9.2, 9.3, 9.7, 9.8, 9.9, 9.11, 9.14, 9.16, 9.17).
    const { page, context, runKey } = await openPair(browser, host, 1440, 'dark', visitor++);
    try {
      const watch = page.locator('#tabpanel-sim');
      const line = page.getByRole('slider', { name: 'Run line' });
      const verdict = verdictRegion(page);
      for (let turn = 1; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
      await expect(line).toHaveAttribute('aria-valuenow', '6');
      await expect(verdict.getByText('The verdict is on its way.', { exact: true })).toBeInViewport();
      await captureVerdict(page, 'verdict-pending-dark');
      // Read the last decision while offline, before the fixture sends the verdict.
      await context.setOffline(true);
      await expect(watch.getByText('You are offline. Turns that arrive while you are away show when you are back.')).toBeVisible();
      await expect(watch.getByText('Turn 6: Ration the water for the greenhouse.', { exact: true }).first()).toBeAttached();
      await releaseVerdict(page, runKey, {
        winner: 'A', winnerName: pairNames[0], scores: winScores, verdictModel: 'gpt-4o-mini', decidingTurn: 3, reasoning: judgeReasoning,
      });
      await context.setOffline(false);
      await expectNoEndNotice(page, runKey);
      await expect(verdict.getByRole('heading', { name: WINS, exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
      // A verdict that arrives on its own never takes focus.
      await expect(outcome(page)).not.toBeFocused();
      await expect(verdict.getByText(/^Fiction\./)).toHaveCount(0);
      await expectScores(verdict, pairNames, winScores);
      const reasoningKey = verdict.getByRole('button', { name: /^The judge’s reasons/ });
      await expect(reasoningKey).toHaveAttribute('aria-expanded', 'false');
      await expect(verdict.getByText(/kept two more colonists alive/)).toHaveCount(0);
      await captureVerdict(page, 'verdict-win-dark');
      const reasons = await openReasons(verdict);
      await expect(reasons.getByText('Judged by gpt-4o-mini', { exact: true })).toBeVisible();
      await expect(reasons).toContainText('Where they split, turn 3: The reserve supplied the wells through the dust season.');
      await expect(reasons.getByText('Stored water protected the colony.', { exact: true })).toBeVisible();
      await expect(reasons.getByText('The second colony kept more water available.', { exact: true })).toBeVisible();
      const reasoning = verdict.getByText(/kept two more colonists alive/);
      await expect(reasoning).toBeVisible();
      await expect(reasoning.locator('xpath=ancestor-or-self::*[@data-ai-generated="true"][1]')).toHaveCount(1);
      await captureVerdict(page, 'verdict-reasoning-dark');
      // The end's keys, one of them filled, and no line about a pick nobody made.
      for (const name of ['Read the report', 'Change one thing and run it again', 'Share', 'Copy the verdict']) {
        await expect(verdict.getByRole('button', { name, exact: true })).toBeVisible();
      }
      await expect(watch.getByRole('button', { name: 'Read all 6 turns at once', exact: true })).toBeVisible();
      await expect(verdict.getByTestId('pick-line')).toHaveCount(0);
      await expect(watch.locator('[data-read-exception="primary-key-label"]')).toHaveCount(1);
      await expect(watch.getByRole('button', { name: /Run again with seed/ })).toHaveCount(0);
      await expect(page.getByRole('status', { name: 'Simulation verdict' })).toHaveCount(0);
      expect(await watch.innerText()).not.toContain('AI-written');

      await answerClipboard(page, 'ok');
      await verdict.getByRole('button', { name: 'Copy the verdict', exact: true }).click();
      const copyResult = verdict.getByRole('status', { name: 'Verdict copy result' });
      await expect(copyResult).toHaveText('The verdict was copied as text.');
      expect(await page.evaluate(() => (window as unknown as { watchCopies: string[] }).watchCopies)).toEqual([[
        `${WINS}.`,
        'Stored water protected the colony.',
        'The second colony kept more water available.',
        'Where they split, turn 3: The reserve supplied the wells through the dust season.',
        judgeReasoning,
        'The judge’s scores out of 10, Aria Chen then Dietrich Voss:',
        'Survival: 8.0, 6.0',
        'Prosperity: 7.0, 7.0',
        'Morale: 6.0, 8.0',
        'Innovation: 9.0, 5.0',
      ].join('\n')]);
      await answerClipboard(page, 'refused');
      await verdict.getByRole('button', { name: 'Copy the verdict', exact: true }).click();
      await expect(copyResult).toHaveText('The browser refused to copy the verdict.');

      await verdict.getByRole('button', { name: 'Read the report', exact: true }).click();
      await expect(page).toHaveURL(/[?&]tab=reports\b/);
      const report = page.getByRole('region', { name: 'Turn-by-turn report' });
      // The report opens on the same words, as its own heading.
      await expect(report.getByRole('heading', { level: 1, name: WINS, exact: true })).toBeVisible();
      await expect(report.getByTestId('turn-stage')).toBeAttached();
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expect.poll(() => report.evaluate(node => node.scrollTop)).toBe(0);
      await expect(page.getByRole('navigation', { name: 'Report sections' })
        .getByRole('link', { name: 'Result', exact: true })).toHaveAttribute('aria-current', 'location');
      await captureVerdict(page, 'reports-return-dark');
      expect(await report.evaluate(node => node.scrollTop), 'Reports capture starts at the top').toBe(0);
      await report.getByRole('button', { name: 'See it on Watch', exact: true }).click();
      await expect(page).toHaveURL(/[?&]tab=sim\b/);
      await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
      await expect(outcome(page)).toBeFocused();
      await watch.getByRole('button', { name: 'Read all 6 turns at once', exact: true }).click();
      const back = watch.getByRole('button', { name: 'Back to one turn at a time', exact: true });
      await expect(back).toBeVisible();
      await back.click();
      await expect(outcome(page)).toBeFocused();
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  }

  {
    // A phone reader holds turn 3 while the verdict arrives (QA 9.4, 9.15).
    const { page, context, runKey } = await openPair(browser, host, 390, 'dark', visitor++);
    try {
      const watch = page.locator('#tabpanel-sim');
      const line = page.getByRole('slider', { name: 'Run line' });
      const verdict = verdictRegion(page);
      for (let turn = 1; turn <= 3; turn++) await releaseTurn(page, runKey, turn);
      await expect(line).toHaveAttribute('aria-valuenow', '3');
      await line.locator('[data-run-mark="3"]').click();
      const heading = watch.locator('#watch-turn-heading');
      await expect(heading).toBeFocused();
      for (let turn = 4; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
      await releaseVerdict(page, runKey, { winner: 'A', winnerName: pairNames[0], scores: winScores, verdictModel: 'gpt-4o-mini', reasoning: judgeReasoning });
      await expect(watch.getByText('The verdict is in. Press Latest to see it, or keep going and it follows turn 6.', { exact: true })).toBeVisible();
      await expect(line).toHaveAttribute('aria-valuenow', '3');
      await expect(heading).toBeFocused();
      await expect(verdict).toHaveCount(0);
      await expectNoEndNotice(page, runKey);
      await captureVerdict(page, 'verdict-held-dark');
      await watch.getByRole('button', { name: 'Latest', exact: true }).click();
      await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
      await expect(outcome(page)).toBeFocused();
      await expect(verdict.getByRole('heading', { name: WINS, exact: true })).toBeVisible();
      // On a phone the keys stand under the result in one row that scrolls sideways, the filled one first.
      const keys = ['Read the report', 'Talk with the people', 'Change one thing and run it again', 'Share']
        .map(name => verdict.getByRole('button', { name, exact: true }));
      for (const key of keys) await expect(key).toBeVisible();
      const [scored, ...row] = await Promise.all([verdict.getByTestId('judge-scores'), ...keys].map(async part => (await part.boundingBox())!));
      expect(row[0].y).toBeGreaterThan(scored.y + scored.height - 1);
      const middles = row.map(key => key.y + key.height / 2);
      expect(Math.max(...middles) - Math.min(...middles), 'the keys stand on one row').toBeLessThanOrEqual(1);
      for (const [index, key] of row.entries()) {
        expect(key.height).toBeGreaterThanOrEqual(44);
        if (index > 0) expect(key.x, `key ${index} stands after key ${index - 1}`).toBeGreaterThanOrEqual(row[index - 1].x + row[index - 1].width);
      }
      await captureVerdict(page, 'verdict-win-dark');
      // The arrow at the row's end brings the last key in.
      const forward = verdict.getByRole('button', { name: 'Show next verdict actions', exact: true });
      await expect(forward).toBeEnabled();
      for (let press = 0; press < 6 && await forward.isEnabled(); press++) {
        const before = (await keys[3].boundingBox())!.x;
        await forward.click();
        await expect.poll(async () => (await keys[3].boundingBox())!.x).toBeLessThan(before);
        await settle(verdict);
      }
      await expect(keys[3]).toBeInViewport({ ratio: 0.9 });
      // The replay goes back to turn 1, and the end mark returns to the verdict.
      await watch.getByRole('button', { name: 'Watch it again', exact: true }).click();
      await expect(line).toHaveAttribute('aria-valuenow', '1');
      await line.locator('[data-run-mark="end"]').click();
      await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
      await expect(outcome(page)).toBeFocused();
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  }

  {
    // A tie reads both columns of scores with no higher mark on an even row (QA 9.1 at a tie).
    const { page, context, runKey } = await openPair(browser, host, 390, 'light', visitor++);
    try {
      const verdict = verdictRegion(page);
      const tied = { a: { survival: 7, prosperity: 7, morale: 6, innovation: 8 }, b: { survival: 7, prosperity: 7, morale: 7, innovation: 7 } };
      for (let turn = 1; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
      await releaseVerdict(page, runKey, { winner: 'tie', winnerName: 'Tie', scores: tied });
      await expect(verdict.getByRole('heading', { name: 'Aria Chen and Dietrich Voss tie', exact: true })).toBeVisible();
      await expectScores(verdict, pairNames, tied);
      await expect((await openReasons(verdict)).getByText(/^Judged by/)).toHaveText('Judged by fixture-judge');
      await captureVerdict(page, 'verdict-tie-light');
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  }

  for (const [phase, width, look] of [['verdict-failed', 1440, 'light'], ['verdict-skipped', 390, 'dark']] as const) {
    // A failed judgment and a pair with judging turned off each end without a winner (QA 9.5).
    const { page, context, runKey } = await openPair(browser, host, width, look, visitor++);
    try {
      const verdict = verdictRegion(page);
      for (let turn = 1; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
      await release(page, runKey, phase);
      await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', 'Verdict');
      await expect(verdict.getByRole('heading', { name: 'No verdict came back for this run', exact: true })).toBeVisible();
      // The figure the two ended furthest apart on is drawn all the same, with what both came to, and no scores beside it.
      const chart = verdict.locator('[data-figure="scienceOutput"]');
      await expect(chart.locator('[data-chart-value="0"]:visible')).toHaveText('18');
      await expect(chart.locator('[data-chart-value="1"]:visible')).toHaveText('12');
      await expect(verdict.getByTestId('judge-scores')).toHaveCount(0);
      await expect(verdict.getByRole('button', { name: 'Read the report', exact: true })).toBeVisible();
      await expect(verdict.getByRole('button', { name: /^The judge’s reasons/ })).toHaveCount(0);
      await expect(verdict.getByText(/ wins\b/)).toHaveCount(0);
      await captureVerdict(page, `${phase}-${look}`);
      await openTab(page, 'reports');
      const report = page.getByRole('region', { name: 'Turn-by-turn report' });
      await expect(report.getByRole('heading', { level: 1, name: 'No verdict came back for this run', exact: true })).toBeVisible();
      await expect(page.getByText('Verdict LLM call failed', { exact: false })).toHaveCount(0);
      // Off Watch the bar tells a verdict that failed from one the run's profile turned off.
      await openTab(page, 'settings');
      await expect(page.getByRole('status', { name: 'Simulation verdict' }).locator('p')).toContainText(
        phase === 'verdict-skipped' ? 'This run’s economics profile skips the verdict.' : 'No verdict came back for this run.');
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  }
});

const CHANGE_ONE_THING = 'Change one thing and run it again';
const SHARE_THIS_RUN = 'Share';

test('a pick made on Run is answered at that run’s verdict, and the verdict goes on to Run and to a link', async ({ browser }, info) => {
  test.setTimeout(480_000);
  let visitor = 640 + info.retry * 12;
  const tied = { a: { survival: 7, prosperity: 7, morale: 6, innovation: 8 }, b: { survival: 7, prosperity: 7, morale: 7, innovation: 7 } };
  for (const [look, width, pick, fields, line] of [
    ['dark', 1440, pairNames[0], { winner: 'B', winnerName: pairNames[1], scores: winScores }, 'You picked Aria Chen. The judge chose Dietrich Voss.'],
    ['light', 1440, pairNames[0], { winner: 'A', winnerName: pairNames[0], scores: winScores }, 'You picked Aria Chen. The judge chose Aria Chen too.'],
    ['light', 390, pairNames[1], { winner: 'A', winnerName: pairNames[0], scores: winScores }, 'You picked Dietrich Voss. The judge chose Aria Chen.'],
    ['dark', 390, pairNames[1], { winner: 'tie', winnerName: 'Tie', scores: tied }, 'You picked Dietrich Voss. The judge called it a tie.'],
  ] as const) {
    await test.step(`${width} in the ${look} look`, async () => {
      const { page, context, runKey } = await openPair(browser, host, width, look, visitor++, 'reduce', false, false, undefined, pick);
      try {
        const verdict = verdictRegion(page);
        const said = verdict.getByTestId('pick-line');
        const position = page.getByRole('slider', { name: 'Run line' });
        for (let turn = 1; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
        await expect(position).toHaveAttribute('aria-valuenow', '6');
        // The verdict on its way says nothing of the pick.
        await expect(verdict.getByText('The verdict is on its way.', { exact: true })).toBeVisible();
        await expect(said).toHaveCount(0);
        await releaseVerdict(page, runKey, fields);
        await expect(said).toHaveText(line);
        const change = verdict.getByRole('button', { name: CHANGE_ONE_THING, exact: true });
        const share = verdict.getByRole('button', { name: SHARE_THIS_RUN, exact: true });
        await expect(share).toBeVisible({ timeout: 30_000 });
        await captureVerdict(page, `verdict-pick-${look}`, 'after', said);
        await captureVerdict(page, `verdict-keys-${look}`, 'after', verdict.getByRole('button', { name: 'Read the report', exact: true }));
        if (width === 1440 && look === 'light') return;

        // A reload at the verdict keeps the line: it belongs to this tab's run.
        await page.reload();
        await expect(position).toHaveAttribute('aria-valuetext', 'Verdict', { timeout: 30_000 });
        await expect(said).toHaveText(line);

        const id = await page.evaluate(async () => {
          const { sessions } = await (await fetch('/sessions')).json() as { sessions: Array<{ id: string }> };
          return sessions[0]?.id ?? '';
        });
        const address = `${host}/sim?replay=${encodeURIComponent(id)}&tab=sim`;
        await answerClipboard(page, 'ok');
        await share.click();
        const note = verdict.getByRole('status', { name: 'Share link' });
        await expect(note.getByText('Link copied.', { exact: true })).toBeVisible();
        await expect(note.getByRole('textbox', { name: 'Link to this run' })).toHaveValue(address);
        expect(await page.evaluate(() => (window as unknown as { watchCopies: string[] }).watchCopies)).toEqual([address]);
        await captureVerdict(page, `verdict-shared-${look}`, 'after', note);
        await note.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(note).toHaveCount(0);
        await expect(share).toBeFocused();
        // A browser that refuses the clipboard leaves the link in the field.
        await answerClipboard(page, 'refused');
        await share.click();
        await expect(note.getByText('The browser refused to copy the link. Select the link and copy it.', { exact: true })).toBeVisible();
        await expect(note.getByRole('textbox', { name: 'Link to this run' })).toHaveValue(address);

        // Anyone who opens the link watches the run, and reads nothing of a pick that was not theirs.
        const other = await browser.newContext({ baseURL: host, viewport: { width, height: pictureHeight(width) }, reducedMotion: 'reduce' });
        try {
          const guest = await other.newPage();
          await guest.goto(address);
          await expect(guest.locator('#watch-turn-heading')).toContainText(/Turn \d of 6, Year \d{4}/, { useInnerText: true, timeout: 30_000 });
          await guest.goto(`${address}&watchTurn=end`);
          const theirs = verdictRegion(guest);
          await expect(theirs.getByRole('button', { name: SHARE_THIS_RUN, exact: true })).toBeVisible({ timeout: 30_000 });
          await expect(theirs.getByRole('button', { name: CHANGE_ONE_THING, exact: true })).toBeVisible();
          await expect(theirs.getByTestId('pick-line')).toHaveCount(0);
        } finally {
          await other.close();
        }

        // Run opens on this run's leaders with the focus on them, with no run started.
        const launches: string[] = [];
        page.on('request', request => {
          if (request.method() === 'POST' && new URL(request.url()).pathname === '/setup') launches.push(request.url());
        });
        await change.click();
        await expect(page).toHaveURL(/[?&]tab=quickstart\b/);
        const leaders = page.getByTestId('leaders');
        await expect(leaders).toBeFocused();
        await expect(leaders).toBeInViewport();
        await expect(leaders.getByText(pairNames[0], { exact: true }).first()).toBeVisible();
        // The day's one free run is spent: Run says so, and asks nobody to pick for a run that cannot start.
        await expect(page.getByTestId('at-limit')).toBeVisible();
        await expect(page.getByTestId('winner-pick')).toHaveCount(0);
        expect(launches).toEqual([]);

        // The same run opened as a saved one has no pick, in the tab that made it too.
        await page.goto(`${address}&watchTurn=end`);
        await expect(share).toBeVisible({ timeout: 30_000 });
        await expect(said).toHaveCount(0);
      } finally {
        await page.request.post('/clear');
        await context.close();
      }
    });
  }
});

test('Change one thing puts the leaders Paracosm wrote back in place, and says so where the scenario cannot be run', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ baseURL: host, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    const launches: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/setup') launches.push(request.url());
    });
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    const verdict = verdictRegion(page);
    const change = verdict.getByRole('button', { name: CHANGE_ONE_THING, exact: true });
    const hexaco = { openness: 0.8, conscientiousness: 0.4, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.6 };
    const recorded = (scenario: string) => {
      const recording = watchPairReplay(3);
      const roster = { type: 'status', data: { phase: 'parallel', actors: pairNames.map((name, index) => ({
        name, archetype: index ? 'The Ledger Keeper' : 'The Tide Reader', unit: 'Base One', hexaco, instructions: `${name} keeps the sea out.`,
      })) } };
      return { ...recording, events: [roster, ...recording.events], scenario: { id: scenario, shortName: scenario, version: '1.0.0' } } as unknown as ReturnType<typeof watchPairReplay>;
    };

    // A what-if another visitor compiled for themselves: this server answers 404 for it, and the page stays on the run.
    await loadPairRecording(page, recorded('another-visitors-what-if'));
    await change.click();
    const said = verdict.getByRole('status', { name: 'Open Run result' });
    await expect(said).toHaveText('Run cannot open this run’s scenario. It is another visitor’s own, or the server has not kept it.');
    await expect(page).toHaveURL(url => url.pathname === '/sim' && url.searchParams.get('tab') === 'sim');
    await expect(verdict).toBeVisible();

    // A scenario with no written leaders: Run holds the two of the run watched, each with an Edit key, and Start would post them.
    await loadPairRecording(page, recorded('watch-unwritten-leaders'));
    await change.click();
    const leaders = page.getByTestId('leaders');
    await expect(leaders).toBeFocused({ timeout: 30_000 });
    await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'quickstart' && !url.searchParams.has('focus'));
    for (const [index, name] of pairNames.entries()) {
      const card = leaders.getByRole('article', { name, exact: true });
      await expect(card.getByTestId('leader-title')).toHaveText(index ? 'The Ledger Keeper' : 'The Tide Reader');
      await expect(card.getByRole('button', { name: `Edit ${name}`, exact: true })).toBeVisible();
    }
    await expect(leaders.getByTestId('own-leaders')).toHaveText('This run takes these 2 leaders.');
    await expect(page.getByTestId('winner-pick').getByRole('button')).toHaveText([...pairNames]);
    // They are kept as the visitor's for that scenario: a reload has them, and takes no focus.
    await page.reload();
    await expect(leaders.getByRole('article', { name: pairNames[0], exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('winner-pick')).toBeVisible();
    await expect(leaders).not.toBeFocused();
    expect(launches).toEqual([]);
  } finally {
    await context.close();
  }
});

test('a run’s end is told once: by Watch where it shows, by one notice on another tab', async ({ browser }, info) => {
  test.setTimeout(180_000);
  let visitor = 740 + info.retry * 4;
  for (const width of [390, 1440]) {
    for (const tab of ['sim', 'reports'] as const) {
      const { page, context, runKey } = await openPair(browser, host, width, 'dark', visitor++);
      try {
        const notices = page.getByRole('status', { name: 'Notifications' });
        await releaseTurn(page, runKey, 1);
        // Mars Genesis counts in years: the heading keeps the turn's year beside its number.
        await expect(page.locator('#watch-turn-heading')).toContainText(/Turn 1 of 6, Year \d{4}/, { useInnerText: true });
        for (let turn = 2; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
        if (tab === 'reports') await openTab(page, 'reports');
        await releaseVerdict(page, runKey, { winner: 'A', winnerName: pairNames[0], scores: winScores });
        if (tab === 'sim') {
          await expect(verdictRegion(page).getByRole('heading', { name: WINS, exact: true })).toBeVisible();
          // The figure's line ends at the last turn, under the year the run counts it as.
          if (width >= 600) await expect(verdictRegion(page).locator('[data-figure]')).toContainText('62075');
          // Its lines and the scores' bars draw themselves as the verdict the page waited for comes in.
          await expect(verdictRegion(page).locator('[data-draws]')).toHaveCount(2);
          await expectNoEndNotice(page, runKey);
          // An end seen on Watch is not told again on the way to another tab.
          await openTab(page, 'reports');
          await expect(page.getByRole('region', { name: 'Turn-by-turn report' })).toBeVisible();
          await expect(notices).toBeEmpty();
          continue;
        }
        await expect(notices.getByText('Simulation complete', { exact: true })).toBeVisible();
        await expect.poll(() => endTold(page)).toEqual([runKey, true]);
        await expect(notices.getByRole('button', { name: 'Dismiss' })).toHaveCount(1);
      } finally {
        await page.request.post('/clear');
        await context.close();
      }
    }
  }
});

test('the verdict keeps its run’s fiction note and reads each recorded field on its own', async ({ browser }, info) => {
  test.setTimeout(360_000);
  let visitor = 340 + info.retry * 12;
  for (const [scenario, note, winner, turns] of [
    ['t2d-glp1-protocol', 'Fiction. Not medical advice.', 'Dr. Marcus Reinhardt', 6],
    ['corporate-quarterly', 'Fiction. Not financial advice.', 'Priya Kapoor', 12],
  ] as const) {
    // QA 9.6: the note stands under the outcome, and stays with the run once the visitor switches scenarios.
    const { page, context, runKey } = await openPair(browser, host, 1440, 'dark', visitor++, 'reduce', true, false, scenario);
    try {
      const verdict = verdictRegion(page);
      for (let turn = 1; turn <= turns; turn++) await releaseTurn(page, runKey, turn);
      await releaseVerdict(page, runKey, { winner: 'A', winnerName: winner });
      const heading = verdict.getByRole('heading', { name: new RegExp(`^${winner} wins`) });
      await expect(heading).toBeVisible();
      const fiction = verdict.getByText(note, { exact: true });
      await expect(fiction).toBeVisible();
      expect((await fiction.boundingBox())!.y).toBeGreaterThan((await heading.boundingBox())!.y);
      await captureVerdict(page, `verdict-${scenario}-dark`);
      if (scenario !== 't2d-glp1-protocol') continue;
      let id = '';
      await expect.poll(async () => {
        const { sessions } = await (await page.request.get('/sessions')).json() as { sessions: Array<{ id: string; leaderA?: string }> };
        id = sessions.find(session => session.leaderA === winner)?.id ?? '';
        return id;
      }, { timeout: 30_000 }).not.toBe('');
      expect((await context.request.post('/scenario/switch', { data: { id: 'mars-genesis' } })).ok()).toBe(true);
      await page.goto(`/sim?replay=${encodeURIComponent(id)}&tab=sim&watchTurn=end`);
      await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', 'Verdict', { timeout: 30_000 });
      await expect(verdict.getByRole('heading', { name: new RegExp(`^${winner} wins`) })).toBeVisible();
      await expect(verdict.getByText(note, { exact: true })).toBeVisible();
      // The page's pick is Mars Genesis, in years; the run's own scenario counts weeks.
      await page.getByRole('slider', { name: 'Run line' }).press('Home');
      await expect(page.locator('#watch-turn-heading')).toContainText(/Turn \d of 6, Week \d+/, { useInnerText: true });
      // Change one thing and run it again leaves the saved run for Run, on the run's own scenario and its leaders.
      await page.getByRole('slider', { name: 'Run line' }).locator('[data-run-mark="end"]').click();
      await verdict.getByRole('button', { name: 'Change one thing and run it again', exact: true }).click();
      await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'quickstart' && !url.searchParams.has('replay'));
      const leaders = page.getByTestId('leaders');
      await expect(leaders).toBeFocused({ timeout: 30_000 });
      // The address keeps no ask for the leaders, so a reload stays where the reader is.
      await expect(page).toHaveURL(url => !url.searchParams.has('focus'));
      await expect(leaders.getByText(winner, { exact: true }).first()).toBeVisible();
      // The question stands unanswered for the next pair.
      await expect(page.getByTestId('winner-pick').getByRole('button')).toHaveCount(2);
      await expect(page.getByTestId('winner-pick').getByRole('button', { pressed: true })).toHaveCount(0);
      expect((await (await page.request.get('/scenario')).json() as { id: string }).id).toBe(scenario);
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  }

  // Saved pairs: each optional field stands or falls on its own.
  const saved = await browser.newContext({ baseURL: host, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 2 });
  try {
    const page = await saved.newPage();
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    const verdict = verdictRegion(page);
    const recorded = (fields: Record<string, unknown>, omit: string[] = []) => {
      const recording = watchPairReplay(3);
      const next: Record<string, unknown> = { ...recording.verdict, ...fields };
      for (const field of omit) delete next[field];
      return { ...recording, verdict: next };
    };
    for (const [decidingTurn, shown] of [[0, null], [1, 'turn 1'], [3, 'turn 3'], [4, null], [1.5, null]] as const) {
      await loadPairRecording(page, recorded({ decidingTurn, reasoning: judgeReasoning }));
      await expect(await openReasons(verdict), `deciding turn ${decidingTurn} in a three-turn recording`)
        .toContainText(`Where they split${shown ? `, ${shown}` : ''}: The reserve supplied the wells through the dust season.`);
    }
    const olderMedicalFile = {
      ...recorded({}), scenario: { id: 't2d-glp1-protocol', shortName: 't2d-care', version: '1.0.0' },
    };
    await loadPairRecording(page, olderMedicalFile);
    await expect(verdict.getByText('Fiction. Not medical advice.', { exact: true })).toBeVisible();

    // No reasoning, blank reasoning and no model each leave only their own part out.
    await loadPairRecording(page, recorded({ verdictModel: 'gpt-4o-mini' }, ['reasoning']));
    await expect((await openReasons(verdict)).getByText('Judged by gpt-4o-mini', { exact: true })).toBeVisible();
    await expect(verdict.getByText(/kept two more colonists alive/)).toHaveCount(0);
    await loadPairRecording(page, recorded({ reasoning: '   ' }));
    await openReasons(verdict);
    await expect(verdict.getByText(/kept two more colonists alive/)).toHaveCount(0);
    await loadPairRecording(page, recorded({ reasoning: judgeReasoning }, ['verdictModel']));
    await openReasons(verdict);
    await expect(verdict.getByText(/^Judged by/)).toHaveCount(0);
    await expect(verdict.getByText(/kept two more colonists alive/)).toBeVisible();
    // Another saved run with the same winner starts with nothing copied.
    await answerClipboard(page, 'ok');
    await verdict.getByRole('button', { name: 'Copy the verdict', exact: true }).click();
    await expect(verdict.getByRole('status', { name: 'Verdict copy result' })).toHaveText('The verdict was copied as text.');
    await loadPairRecording(page, recorded({ reasoning: judgeReasoning }, ['verdictModel']));
    await expect(verdict.getByRole('heading', { name: /^Dietrich Voss wins/ })).toBeVisible();
    await openReasons(verdict);
    await expect(verdict.getByRole('status', { name: 'Verdict copy result' })).toHaveText('');
    // A run opened from a file is none the server is known to hold: it has no link to share, and goes on to Run.
    await expect(verdict.getByRole('button', { name: 'Change one thing and run it again', exact: true })).toBeVisible();
    await expect(verdict.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);

    // QA 9.10: the longest headline the schema takes wraps whole at 320 px; 200% text keeps both leaders' scores.
    const headline = 'Warming winds and widespread wildfires overwhelmed Mars while reserves dwindled.';
    expect(headline).toHaveLength(80);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.evaluate(() => localStorage.setItem('paracosm-theme', 'light'));
    await page.reload();
    await waitForRunConnection(page);
    await loadPairRecording(page, recorded({ headline }));
    const title = (await openReasons(verdict)).getByText(headline, { exact: true });
    await expect(title).toBeVisible();
    const box = (await title.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(box.height, 'the headline wraps').toBeGreaterThan(40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await title.scrollIntoViewIfNeeded();
    await captureVerdict(page, 'verdict-long-headline-light');
    await scaleText(page, 2);
    await settle(page.locator('body'));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await expect(verdict.getByTestId('judge-scores').getByRole('definition')).toHaveCount(8);
    expect(await verdict.evaluate(node => {
      const edge = node.getBoundingClientRect().left + node.clientWidth + 1;
      const held = (part: Element) => {
        for (let up = part.parentElement; up && up !== node; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible') return true;
        return false;
      };
      const past = [...node.querySelectorAll('*')].filter(part => part.getBoundingClientRect().right > edge && !held(part))
        .map(part => `${part.tagName.toLowerCase()}.${part.getAttribute('class') ?? ''} "${(part.textContent ?? '').slice(0, 30)}"`);
      return node.scrollWidth > node.clientWidth + 1 ? past : [];
    }), 'nothing of the verdict runs past its edge').toEqual([]);
  } finally {
    await saved.close();
  }
});

test('the turn and the verdict set each type role in one face, size and weight', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const { page, context, runKey } = await openPair(browser, host, 1440, 'dark', 380 + info.retry * 4);
  try {
    const watch = page.locator('#tabpanel-sim');
    const line = page.getByRole('slider', { name: 'Run line' });
    const seen = new Map<string, Set<string>>();
    const read = async (state: string) => {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: pictureHeight(width) });
        await settle(page.locator('body'));
        const found = await watch.locator('[data-type-role]').evaluateAll(nodes => nodes
          .filter(node => node.getClientRects().length > 0)
          .map(node => {
            const style = getComputedStyle(node);
            return { role: node.getAttribute('data-type-role')!, type: `${style.fontFamily} | ${style.fontSize} | ${style.fontWeight}` };
          }));
        expect(found.length, `${state} at ${width}px`).toBeGreaterThan(0);
        for (const { role, type } of found) seen.set(role, (seen.get(role) ?? new Set()).add(type));
        // One hierarchy: the run's heading, then the turn or the outcome, then their sections.
        const levels = await watch.evaluate(root => Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6'))
          .filter(heading => heading.getClientRects().length > 0)
          .map(heading => Number(heading.tagName[1])));
        expect(levels[0], `${state} at ${width}px`).toBe(2);
        for (let i = 1; i < levels.length; i++) {
          expect(levels[i] - Math.max(...levels.slice(0, i)), `${state} at ${width}px skips no heading level`).toBeLessThanOrEqual(1);
        }
      }
    };
    for (let turn = 1; turn <= 3; turn++) await releaseTurn(page, runKey, turn);
    await expect(line).toHaveAttribute('aria-valuenow', '3');
    await read('turn 3');
    await line.locator('[data-run-mark="1"]').click();
    await expect(line).toHaveAttribute('aria-valuenow', '1');
    await read('turn 1, three crises');
    for (let turn = 4; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
    await releaseVerdict(page, runKey, { winner: 'A', winnerName: pairNames[0], scores: winScores, verdictModel: 'gpt-4o-mini', decidingTurn: 3, reasoning: judgeReasoning });
    await watch.getByRole('button', { name: 'Latest', exact: true }).click();
    await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
    await read('verdict');
    const roles = [...seen.keys()].sort();
    expect(roles).toEqual(expect.arrayContaining([
      'body', 'event-title', 'figure', 'label', 'leader-name', 'quiet', 'turn-title',
    ]));
    for (const role of roles) {
      const types = [...seen.get(role)!];
      expect(types, `${role} has one face, size and weight`).toHaveLength(1);
      const mono = role === 'label' || role === 'figure';
      expect(types[0], `${role} face`).toMatch(mono ? /^"?JetBrains Mono/ : /^"?Inter/);
    }
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

test('the two colonies show their own people at the selected turn', async ({ browser }, info) => {
  test.setTimeout(120_000);
  let visitor = 420 + info.retry * 4;
  for (const look of looks) {
    const context = await browser.newContext({
      baseURL: host,
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      locale: 'en-US',
      timezoneId: 'UTC',
      reducedMotion: 'reduce',
      extraHTTPHeaders: { 'x-real-ip': `198.51.100.${visitor++ - 256}` },
    });
    try {
      await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
      const page = await context.newPage();
      await page.clock.setFixedTime(captureDate);
      await page.goto('/sim?tab=quickstart');
      const reject = page.getByRole('button', { name: 'Reject all', exact: true });
      if (await reject.isVisible()) await reject.click();
      const people = page.getByTestId('shared-colony').locator('[data-person]');
      await expect(people.first()).toBeAttached();
      const previewNames = await people.allTextContents();

      await pressStart(page);
      await expect(page).toHaveURL(/[?&]tab=sim\b/);
      const opening = await page.evaluate(() => new Promise<{
        startingColony?: {
          agents: Array<{ agentId: string; name: string; department: string; mood: string }>;
          population: number;
          morale: number;
          rosterDepartments: string[];
          activeDepartments: string[];
        };
      }>((resolve, reject) => {
        const stream = new EventSource('/events');
        stream.addEventListener('active_scenario', (event: MessageEvent<string>) => {
          stream.close();
          resolve(JSON.parse(event.data));
        }, { once: true });
        stream.onerror = () => {
          stream.close();
          reject(new Error('Could not read the accepted pair’s opening frame'));
        };
      }));
      const start = opening.startingColony;
      expect(start).toBeDefined();
      expect(start!.population).toBe(30);
      expect(start!.rosterDepartments.length).toBeGreaterThan(start!.activeDepartments.length);

      const watch = page.locator('#tabpanel-sim');
      const panels = watch.getByTestId('watch-grid-panel');
      const expectColony = async (place: number, leader: string) => {
        const panel = panels.nth(place);
        const spoken = `${leader}'s colony at turn 0: 30 people in ${start!.rosterDepartments.length} departments`;
        await expect(panel.getByRole('img', { name: new RegExp(spoken) })).toBeVisible();
        const roster = panel.locator('[data-person]');
        await expect(roster).toHaveText(start!.agents.map(person => person.name));
        expect(await roster.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-person'))))
          .toEqual(start!.agents.map(person => person.agentId));
        for (const name of previewNames) {
          const person = start!.agents.find(agent => agent.name === name);
          expect(person?.mood).toBe('neutral');
          await expect(panel.getByRole('button', { name: `${person!.name}, ${person!.department}, ${person!.mood}` })).toBeAttached();
        }
        await expect(panel.getByText(/30 people in \d+ departments/)).toBeVisible();
      };
      await expectColony(0, 'Aria Chen');
      await expectColony(1, 'Dietrich Voss');
      await captureVerdict(page, `starting-colony-${look}`);
      await page.reload();
      await expectColony(0, 'Aria Chen');
      await expectColony(1, 'Dietrich Voss');
      await page.setViewportSize({ width: 390, height: 844 });
      await expectColony(0, 'Aria Chen');
      const phonePanel = panels.first();
      const [header, field] = await Promise.all([
        phonePanel.getByRole('button', { name: 'Aria Chen', exact: true }).boundingBox(),
        phonePanel.getByRole('img').boundingBox(),
      ]);
      expect(header!.y + header!.height, 'the colony strip precedes its field').toBeLessThanOrEqual(field!.y);
      await captureVerdict(page, `starting-colony-${look}`);
      await watch.getByRole('tab', { name: '2 Dietrich Voss' }).click();
      await expectColony(1, 'Dietrich Voss');
      await captureVerdict(page, `starting-colony-place-2-${look}`);
    } finally {
      await context.request.post('/clear');
      await context.close();
    }
  }

  // The older file has no starting frame. Its recorded turn 1 remains
  // available without a request for the current scenario’s starting colony.
  const context = await browser.newContext({ baseURL: host, viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    let reads = 0;
    await page.route('**/scenario/turn-zero**', async route => {
      reads++;
      await route.abort();
    });
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    await loadPairRecording(page, watchPairReplay(6));
    await page.getByRole('slider', { name: 'Run line' }).press('Home');
    await expect(page.getByTestId('watch-grid-panel').first().getByRole('img', { name: /Aria Chen.s colony at turn 1/i })).toBeVisible();
    await expect(page.getByText('The starting colony was not recorded.', { exact: true }).first()).toBeVisible();
    expect(reads).toBe(0);
  } finally {
    await context.close();
  }
});

test('the living colonies keep their own frames through replay and Visualization', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const look of looks) {
    const context = await browser.newContext({
      baseURL: host,
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
    });
    try {
      await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
      const page = await context.newPage();
      await page.clock.setFixedTime(captureDate);
      await page.goto('/sim?tab=sim');
      await waitForRunConnection(page);
      const reject = page.getByRole('button', { name: 'Reject all', exact: true });
      if (await reject.isVisible()) await reject.click();
      await loadPairRecording(page, watchPairReplay(6, false, 400));
      const watch = page.locator('#tabpanel-sim');
      const panels = watch.getByTestId('watch-grid-panel');
      const line = watch.getByRole('slider', { name: 'Run line' });
      const a = panels.nth(0);
      const b = panels.nth(1);
      const colony = (panel: Locator, turn: number) =>
        panel.getByRole('img', { name: new RegExp(`colony at turn ${turn}:`) });
      await expect(colony(a, 6)).toBeVisible();
      await expect(colony(b, 6)).toBeVisible();
      // At the run's end the two stand side by side, one height, five rows of squares or more.
      const [aEnd, bEnd] = await Promise.all([a.boundingBox(), b.boundingBox()]);
      expect(aEnd!.height).toBeGreaterThanOrEqual(190);
      expect(bEnd!.height).toBeCloseTo(aEnd!.height, 0);
      expect(bEnd!.y).toBeCloseTo(aEnd!.y, 0);
      expect(bEnd!.x).toBeGreaterThanOrEqual(aEnd!.x + aEnd!.width);
      await captureVerdict(page, `colonies-final-${look}`);

      await line.press('Home');
      await line.press('ArrowRight');
      await line.press('ArrowRight');
      await expect(colony(a, 3)).toBeVisible();
      await expect(colony(b, 3)).toBeVisible();
      expect(await a.locator('[data-standing=true]').count()).toBeLessThanOrEqual(3);
      expect(await b.locator('[data-standing=true]').count()).toBeLessThanOrEqual(3);
      await expect(a.locator('[data-person]').first()).toContainText('North');
      await expect(b.locator('[data-person]').first()).toContainText('South');
      const first = b.locator('[data-person][tabindex="0"]');
      await first.focus();
      await first.press('ArrowRight');
      const focusedRing = b.locator('[data-person]:focus');
      await expect(focusedRing).toHaveCount(1);
      const id = await focusedRing.getAttribute('data-person');
      await focusedRing.press('Enter');
      await page.keyboard.press('Escape');
      await expect(b.locator(`[data-person="${id}"]`)).toBeFocused();

      await page.setViewportSize({ width: 390, height: 844 });
      const switcher = watch.getByRole('tablist', { name: 'Shown colony' });
      await switcher.getByRole('tab', { name: '2 Dietrich Voss' }).click();
      await expect(colony(b, 3)).toBeVisible();
      await expect(a).toBeHidden();
      const image = colony(b, 3);
      await image.scrollIntoViewIfNeeded();
      const point = (await image.boundingBox())!;
      await page.mouse.click(point.x + 120, point.y + 90);
      const nearby = b.getByRole('group', { name: '8 people near here' });
      await expect(nearby.getByRole('button')).toHaveCount(8);
      await nearby.getByRole('button').first().click();
      await page.keyboard.press('Escape');

      const link = watch.getByRole('link', { name: 'See this colony in Viz' });
      await expect(link).toHaveCSS('font-size', '15px');
      await link.click();
      await expect(page).toHaveURL(/[?&]tab=viz\b/);
      await expect(page.locator('#tabpanel-viz').getByRole('img', { name: /^Dietrich Voss colony, turn 3/ })).toBeVisible();
      await openTab(page, 'sim');
      await expect(colony(b, 3)).toBeVisible();
      await expect(page).toHaveURL(/[?&]watchPlace=2\b/);
      await line.press('End');
      await expect(colony(b, 6)).toBeVisible();
      await captureVerdict(page, `colonies-final-place-2-${look}`);
    } finally {
      await context.close();
    }
  }
});

test('a person who leaves the colony does not take the nearby list focus with them', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ baseURL: host, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const page = await context.newPage();
    await page.goto('/sim?tab=sim');
    await waitForRunConnection(page);
    const reject = page.getByRole('button', { name: 'Reject all', exact: true });
    if (await reject.isVisible()) await reject.click();
    // One person of the second colony is in the turn 1 snapshot and gone from the later ones.
    const leaving = 'dietrich-voss-crew-300';
    const recording = watchPairReplay(3, false, 400);
    type Snapshot = { type?: string; leader?: string; data?: { turn?: number; agents?: Array<{ agentId: string }> } };
    for (const event of recording.events as unknown as Snapshot[]) {
      if (event.type === 'systems_snapshot' && event.leader === 'Dietrich Voss' && (event.data?.turn ?? 0) >= 2 && event.data?.agents) {
        event.data.agents = event.data.agents.filter(agent => agent.agentId !== leaving);
      }
    }
    await loadPairRecording(page, recording);
    const watch = page.locator('#tabpanel-sim');
    const line = watch.getByRole('slider', { name: 'Run line' });
    const b = watch.getByTestId('watch-grid-panel').nth(1);
    const colony = (turn: number) => b.getByRole('img', { name: new RegExp(`colony at turn ${turn}:`) });
    await line.press('Home');
    await expect(colony(1)).toBeVisible();
    const person = b.locator(`[data-person="${leaving}"]`);
    await expect(person).toHaveCount(1);
    // Pressing the name opens the people near it, then one of them.
    await person.dispatchEvent('click', { detail: 1 });
    const nearby = b.getByRole('group', { name: /people near here$/ });
    await expect(nearby).toBeVisible();
    await nearby.getByRole('button').first().click();
    await expect(page.getByRole('dialog', { name: / drilldown$/ })).toBeVisible();
    await line.press('ArrowRight');
    await expect(colony(2)).toBeVisible();
    await expect(person).toHaveCount(0);
    // A press on the field opens the people near it; Escape returns focus to the colony's people.
    const field = colony(2);
    const box = (await field.boundingBox())!;
    await field.dispatchEvent('click', { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, detail: 1 });
    await expect(nearby).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(nearby).toBeHidden();
    await expect(b.locator('[data-person]:focus')).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test('one colony retries its missing roster and keeps the other colony readable', async ({ browser }, info) => {
  test.setTimeout(120_000);
  let visitor = 460 + 4 * info.retry;
  for (const look of looks) {
    for (const width of [390, 1440]) {
      const { page, context, runKey } = await openPair(browser, host, width, look, visitor++);
      try {
        const watch = page.locator('#tabpanel-sim');
        const [first, second] = [0, 1].map(index => watch.getByTestId('watch-grid-panel').nth(index));
        const firstTurn = first.getByRole('img', { name: /Aria Chen.s colony at turn 1/i });
        const secondTurn = second.getByRole('img', { name: /Dietrich Voss.s colony at turn 1/i });
        await expect(first.getByRole('img', { name: /at turn 0/ })).toBeVisible();
        if (width === 1440) {
          await first.locator('..').getByRole('link', { name: 'See this colony in Viz' }).click();
          const viz = page.locator('#tabpanel-viz');
          await expect(viz.getByRole('img', { name: /Aria Chen colony, turn 0/ })).toBeVisible();
          await expect(viz.getByText('Awaiting first turn snapshot.', { exact: true })).toBeVisible();
          await openTab(page, 'sim');
        }
        await release(page, runKey, 'crisis');
        await release(page, runKey, 'departments');
        await release(page, runKey, 'decisions-hold-second-colony');
        await expect(firstTurn).toBeVisible();
        if (width < 600) await watch.getByRole('tab', { name: '2 Dietrich Voss' }).click();
        const failure = watch.getByText('This colony could not be drawn.', { exact: true });
        await expect(failure).toBeVisible();
        await expect(failure.locator('..').locator('[data-mark="broken-link"]')).toBeVisible();
        await watch.getByRole('button', { name: 'Try again', exact: true }).click();
        await expect(secondTurn).toBeVisible();
        await expect(failure).toHaveCount(0);
        await context.setOffline(true);
        await expect(secondTurn).toBeVisible();
        if (width < 600) await watch.getByRole('tab', { name: '1 Aria Chen' }).click();
        await expect(firstTurn).toBeVisible();
      } finally {
        await context.setOffline(false);
        await page.request.post('/clear');
        await context.close();
      }
    }
  }
});

async function releaseFigureReadings(
  page: Page, runKey: string, turn: number, readings: Array<Record<string, number> | null>,
) {
  const response = await page.request.post('/__watch_frames', {
    params: { runKey, phase: 'figures', turn, readings: JSON.stringify(readings) },
  });
  expect(response.status()).toBe(204);
}

test('the scenario figures compare both recorded histories', async ({ browser }, info) => {
  test.setTimeout(180_000);
  for (const [index, look] of looks.entries()) {
    const { page, context, runKey } = await openPair(browser, host, 390, look, 480 + index + info.retry * 2, 'reduce', false, true);
    const line = page.getByRole('slider', { name: 'Run line' });
    const first = (turn: number) => page.getByRole('list', { name: `Aria Chen’s figures at turn ${turn}` });
    const figure = (turn: number, id: string) => first(turn).locator(`[data-figure="${id}"]`);
    try {
      await expect(figure(0, 'population')).toContainText('at the start');
      const readings = (population: number, morale: number, power?: number) => ({
        population, morale, foodMonthsReserve: 24.9, infrastructureModules: 7, scienceOutput: 0,
        ...(power === undefined ? {} : { powerKw: power }),
      });
      await releaseFigureReadings(page, runKey, 1, [readings(30, .70, 400), readings(30, .70, 400)]);
      await releaseFigureReadings(page, runKey, 2, [readings(31, .72), readings(31, .69, 410)]);
      await releaseFigureReadings(page, runKey, 3, [readings(29, .71), null]);
      await expect(line).toHaveAttribute('aria-valuenow', '3');
      await expect(figure(3, 'population')).toContainText('29');
      // Dietrich Voss's turn 3 has not come: his turn 2 reading stands,
      // marked with its turn, and nothing says the run left the figure out.
      await expect(figure(3, 'population')).toContainText('Dietrich Voss: 31 at turn 2');
      await expect(figure(3, 'population')).not.toContainText('This run did not send');
      await page.getByRole('tab', { name: /Dietrich Voss/ }).click();
      const lagging = page.getByRole('list', { name: 'Dietrich Voss’s figures at turn 3' }).locator('[data-figure="population"]');
      await expect(lagging).toContainText('31');
      await expect(lagging).toContainText('at turn 2');
      await expect(lagging).toContainText('Aria Chen: 29');
      await page.getByRole('tab', { name: /Aria Chen/ }).click();
      await expect(figure(3, 'population')).toBeVisible();
      await releaseFigureReadings(page, runKey, 3, [null, readings(31, .69)]);
      await releaseFigureReadings(page, runKey, 4, [readings(28, .75, 410), readings(31, .68, 410)]);
      await expect(first(4).getByRole('listitem')).toHaveCount(6);
      await expect(figure(4, 'population')).toContainText('28');
      await expect(figure(4, 'population')).toContainText('down 1');
      await expect(figure(4, 'morale')).toContainText('75%');
      await expect(figure(4, 'morale')).toContainText('up 4\u00a0points');
      await expect(figure(4, 'foodMonthsReserve')).toContainText('24.9\u00a0months');
      await expect(figure(4, 'scienceOutput')).toContainText('0');
      await expect(figure(4, 'scienceOutput').getByText('higher', { exact: true })).toHaveCount(0);
      await expect(figure(4, 'powerKw')).toContainText('up 10');
      await expect(figure(4, 'powerKw').locator('[data-chart-line="1"]')).toHaveAttribute('data-turns', '0 1 | 4');
      const morale = figure(4, 'morale').getByRole('img', {
        name: /Morale by turn: 1 Aria Chen .*70, 72, 71, 75; 2 Dietrich Voss .*70, 69, 69, 68/,
      });
      await expect(morale).toBeVisible();
      await expect(morale.locator('[data-chart-line="1"]')).toHaveAttribute('data-pattern', 'solid');
      await expect(morale.locator('[data-chart-line="2"]')).toHaveAttribute('data-pattern', 'dashed');
      await page.getByRole('tab', { name: /Dietrich Voss/ }).click();
      const other = page.getByRole('list', { name: 'Dietrich Voss’s figures at turn 4' });
      await expect(other.locator('[data-figure="morale"]')).toContainText('Aria Chen: 75%');
      await expect(other.locator('[data-chart-line="2"]').first()).toHaveAttribute('data-pattern', 'solid');
      await expect(other.locator('[data-chart-line="1"]').first()).toHaveAttribute('data-pattern', 'dashed');
      await context.setOffline(true);
      await line.locator('[data-run-mark="3"]').click();
      await expect(other).toHaveCount(0);
      await expect(page.getByText('This run did not send Power.', { exact: true })).toBeVisible();
      await context.setOffline(false);

      const tabs = page.getByRole('tablist', { name: 'Chart a figure' });
      for (const width of [320, 600, 1100, 1440]) {
        await page.setViewportSize({ width, height: pictureHeight(width) });
        await expect(tabs).toHaveCount(width < 600 ? 0 : 1);
        await expectReleaseLayout(page, width);
      }
      const moraleTab = tabs.getByRole('tab', { name: /^Morale,/ });
      const chart = page.getByRole('img', { name: /by turn:/ });
      const endpoint = chart.getByText('Dietrich Voss', { exact: true });
      expect(await endpoint.evaluate(node => {
        const name = node.firstChild!;
        const firstName = document.createRange();
        firstName.setStart(name, 0);
        firstName.setEnd(name, 'Dietrich'.length);
        return firstName.getClientRects().length;
      })).toBe(1);
      const pairedRows = page.getByTestId('pair-figures').getByRole('listitem');
      await expect(pairedRows).toHaveCount(12);
      const position = (row: Locator) => row.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        return { y: bounds.y, height: bounds.height };
      });
      for (let row = 0; row < 6; row++) {
        expect(await position(pairedRows.nth(row))).toEqual(await position(pairedRows.nth(row + 6)));
      }
      expect((await position(pairedRows.nth(0))).height).toBeLessThan((await position(pairedRows.nth(3))).height);
      await expect(tabs).toHaveAccessibleName('Chart a figure');
      await moraleTab.press('End');
      const scienceTab = tabs.getByRole('tab', { name: /^Science,/ });
      await expect(scienceTab).toBeFocused();
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(tabs).toHaveCount(0);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(scienceTab).toHaveAttribute('aria-selected', 'true');
      await expect.poll(() => scienceTab.evaluate(tab => {
        const bounds = tab.getBoundingClientRect();
        const row = tab.parentElement!.getBoundingClientRect();
        return bounds.left >= row.left && bounds.right <= row.right;
      })).toBe(true);
      const scrollKeys = page.getByTestId('pair-figures').getByRole('button', { name: /^Show (previous|next) figures$/ });
      await expect(scrollKeys).toHaveCount(2);
      const scrollEdges = (await measureGlyphs(page, page.getByTestId('pair-figures')))
        .filter(glyph => glyph.selector.startsWith('edge ') && /Show (previous|next) figures/.test(glyph.selector));
      expect(scrollEdges).toHaveLength(2);
      for (const edge of scrollEdges) expect(edge.ratio).toBeGreaterThanOrEqual(FIGURES.glyphRatio);
      await moraleTab.click();
      await expect(moraleTab).toHaveAttribute('aria-selected', 'true');
      await moraleTab.press('ArrowRight');
      await expect(tabs.getByRole('tab', { name: /^Food Reserve,/ })).toBeFocused();
      await expect(page.getByRole('img', { name: /^Food Reserve by turn:/ })).toBeVisible();
      await line.locator('[data-run-mark="1"]').click();
      await expect(page.getByRole('img', { name: /^Food Reserve by turn:/ })).toBeVisible();
      await expect(figure(1, 'population')).toContainText('30');
      await page.setViewportSize({ width: 320, height: 844 });
      await expect(tabs).toHaveCount(0);
      if (look === 'light') await scaleText(page, 2);
      await expectReleaseLayout(page, 320);
    } finally {
      await context.setOffline(false);
      await page.request.post('/clear');
      await context.close();
    }
  }
});

test('a pair restored from this browser keeps its starting colony, fiction note and figures', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const note = 'Fiction. Not medical advice.';
  const { page, context, runKey } = await openPair(browser, host, 1440, 'light', 700 + info.retry, 'reduce', true, false, 't2d-glp1-protocol');
  const line = page.getByRole('slider', { name: 'Run line' });
  const verdict = verdictRegion(page);
  const colony = page.locator('#tabpanel-sim').getByTestId('watch-grid-panel').first()
    .getByRole('img', { name: /colony at turn 1/ });
  const firstFigures = page.getByTestId('pair-figures').getByRole('list').first();
  const chartLine = page.getByTestId('pair-figures').locator('[data-chart-line="1"]').first();
  // Watch at the verdict and at turn 1, as the run ended and as it comes back:
  // turn 1 stands on the starting colony, and each figure's line starts at turn 0.
  const watchOfRun = async () => {
    await line.press('End');
    await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(verdict.getByText(note, { exact: true })).toBeVisible();
    await line.press('Home');
    await expect(line).toHaveAttribute('aria-valuenow', '1');
    await expect(colony).toBeVisible();
    await expect(page.getByText('The starting colony was not recorded.', { exact: true })).toHaveCount(0);
    await expect(chartLine).toHaveAttribute('data-turns', /^0\b/);
    return { colony: await colony.getAttribute('aria-label'), figures: await firstFigures.innerText() };
  };
  try {
    for (let turn = 1; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
    await releaseVerdict(page, runKey, { winner: 'A', winnerName: 'Dr. Marcus Reinhardt' });
    await expect(verdict.getByRole('heading', { name: /^Dr\. Marcus Reinhardt wins/ })).toBeVisible();
    await expect.poll(() => page.evaluate(() =>
      (JSON.parse(localStorage.getItem('paracosm-local-history-v2') ?? '[]') as unknown[]).length)).toBeGreaterThan(0);
    const ended = await watchOfRun();
    // The server forgets the run: the copy kept in this browser is all that is left.
    await page.request.post('/clear');
    await keepOnlyInBrowser(page);
    await page.goto('/sim?tab=library');
    await keptRows(page).first().click();
    await pressWatch(page);
    await expect(page).toHaveURL(/[?&]tab=sim\b/);
    expect(await watchOfRun()).toEqual(ended);
  } finally {
    await page.request.post('/clear');
    await context.close();
  }
});

test('Watch uses its run’s bundled, compiled and extended scenario headers', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const cases = [
    ['mars-genesis', 'mars'], ['lunar-outpost', 'lunar'], ['deep-ocean-station', 'submarine'],
    ['corporate-quarterly', 'corporate-quarterly'], ['atlas-lab', 'atlas-lab'],
    ['dual-superintelligence-council', 'dual-superintelligence-council'], ['t2d-glp1-protocol', 't2d-glp1-protocol'],
    ['watch-compiled-figures', ''], ['watch-eight-figures', ''],
  ] as const;
  for (const [index, [id, file]] of cases.entries()) {
    const { page, context, runKey } = await openPair(browser, host, 1440, 'dark', 430 + index + info.retry * 12, 'reduce', true, false, id);
    try {
      const payload = await (await page.request.get('/scenario')).json();
      const headers = payload.ui.headerMetrics as Array<{ id: string; format: string; max?: number; initial?: number; label?: string; unit?: string }>;
      expect(headers).toHaveLength(id === 'watch-compiled-figures' ? 4 : id === 'watch-eight-figures' ? 8 : 6);
      if (file) {
        const source = JSON.parse(await readFile(new URL(`../../scenarios/${file}.json`, import.meta.url), 'utf8'));
        expect(headers.map(({ id: metricId, label, unit }) => [metricId, label, unit]))
          .toEqual(source.ui.headerMetrics.map(({ id: metricId }: { id: string }) =>
            [metricId, source.world.metrics[metricId]?.label, source.world.metrics[metricId]?.unit]));
      }
      const values = Object.fromEntries(headers.map((metric, index) => [
        metric.id, metric.format !== 'percent' ? index + 1 : (metric.max ?? metric.initial ?? 1) <= 1 ? .75 : 72,
      ]));
      await releaseFigureReadings(page, runKey, 1, [values, values]);
      const lists = page.getByRole('list', { name: /figures at turn 1/ });
      const rows = lists.first().getByRole('listitem');
      await expect(rows).toHaveCount(Math.min(headers.length, 6));
      for (const [i, metric] of headers.slice(0, 6).entries()) {
        const value = values[metric.id];
        const text = metric.format === 'percent'
          ? `${value === .75 ? 75 : 72}%`
          : `${value}${metric.unit === '%' ? '%' : metric.unit ? `\u00a0${metric.unit}` : ''}`;
        await expect(rows.nth(i)).toHaveAttribute('data-figure', metric.id);
        await expect(rows.nth(i).getByText(text, { exact: true })).toBeVisible();
      }
      if (id === 'watch-eight-figures') {
        const reports = page.getByRole('link', { name: '2 more in Reports' });
        await expect(reports).toBeVisible();
        await reports.click();
        await expect(page).toHaveURL(/[?&]tab=reports\b/);
      }
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  }
});

for (const [lookIndex, look] of looks.entries()) {
  for (const [widthIndex, width] of pictureWidths.entries()) {
    test(`captures paired figures at ${width}px in ${look}`, async ({ browser }, info) => {
      test.skip(!process.env.WATCH_PAIR_B_PICTURES, 'The matched pair figures are captured on the pair comparison branch.');
      test.setTimeout(140_000);
      let visitor = 513 + lookIndex * 16 + widthIndex * 8 + info.retry * 2;
      for (const side of ['before', 'after'] as const) {
        const before = side === 'before';
        const { page, context, runKey } = await openPair(browser, before ? base : host, width, look, visitor++, 'reduce', false, true);
        try {
          await paintTurn3(page, runKey, before);
          await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuenow', '3');
          const figures = before ? page.getByRole('region', { name: 'Leader statistics' }) : page.getByTestId('pair-figures');
          await expect(figures).toBeVisible();
          const watching = page.locator('#tabpanel-sim');
          await captureVerdict(page, `watch-playing-${look}`, side);
          if (width === 390) {
            const colonyKey = before
              ? page.getByRole('group', { name: 'Shown colony' }).getByRole('button', { name: /Dietrich Voss/ })
              : page.getByRole('tablist', { name: 'Shown colony' }).getByRole('tab', { name: /Dietrich Voss/ });
            await colonyKey.click();
            const colony = watching.getByTestId('watch-grid-panel').filter({ visible: true });
            await expect(colony).toHaveAttribute('data-place', '2');
            await captureVerdict(page, `watch-playing-place-2-${look}`, side, colony);
          }
          const subject = !before && width >= 600
            ? figures.getByRole('img', { name: /by turn:/ })
            : figures;
          await expect(subject).toBeVisible();
          await captureVerdict(page, `watch-figures-${look}`, side, subject);
          for (let turn = 4; turn <= 6; turn++) await releaseTurn(page, runKey, turn);
          await releaseVerdict(page, runKey, {
            winner: 'A', winnerName: pairNames[0], scores: winScores, decidingTurn: 3, reasoning: judgeReasoning,
          });
          if (!before) await expectNoEndNotice(page, runKey);
          const outcome = before
            ? watching.getByText('Stored water protected the colony.', { exact: true }).first()
            : watching.locator('#watch-verdict-outcome');
          await expect(outcome).toBeVisible();
          await captureVerdict(page, `watch-verdict-${look}`, side, outcome);
        } finally {
          await page.request.post('/clear');
          await context.close();
        }
      }
    });
  }
}

for (const [index, look] of looks.entries()) {
  test(`the pair release keeps the verdict, figures and Reports return readable in ${look}`, async ({ browser }, info) => {
    test.setTimeout(240_000);
    const { page, context, runKey } = await openPair(browser, host, 390, look, 610 + index * 8 + info.retry, 'reduce', false, true);
    try {
      const watch = page.locator('#tabpanel-sim');
      const line = page.getByRole('slider', { name: 'Run line' });
      const tabs = watch.getByRole('tablist', { name: 'Chart a figure' });
      const verdict = verdictRegion(page);
      const reason = verdict.getByRole('button', { name: /^The judge’s reasons/ });
      const report = verdict.getByRole('button', { name: 'Read the report' });
      const reportResult = page.getByRole('region', { name: 'Turn-by-turn report' });
      const measure = async (state: string, root = page.locator('body')) => {
        for (const width of widths) {
          await page.setViewportSize({ width, height: pictureHeight(width) });
          // The figures a turn charts stand in the report's table once the run is over.
          if (state === 'turn 3' || state === 'last turn') await expect(tabs).toHaveCount(width < 600 ? 0 : 1);
          await settle(root);
          await expectReleaseLayout(page, width);
          if (measuredWidths.has(width)) await expectReleaseWords(page, `${look}, ${width}px, ${state}`, root);
        }
      };
      const countComposition = async (state: string) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await settle(page.locator('body'));
        const composition = await firstScreen(page, page.locator('body'));
        await info.attach(`${state}-390-${look}-composition`, {
          contentType: 'application/json',
          body: JSON.stringify(composition, null, 2),
        });
      };

      await expect(watch.getByRole('img', { name: /colony at turn 0:/ }).filter({ visible: true })).toHaveCount(1);
      await measure('starting colony');
      await paintTurn3(page, runKey);
      await expect(line).toHaveAttribute('aria-valuenow', '3');
      await countComposition('playing');
      await measure('turn 3');
      await tabs.getByRole('tab', { name: /^Morale,/ }).press('Enter');
      await expect(watch.getByRole('img', { name: /^Morale by turn:/ })).toBeVisible();
      for (const turn of [4, 5, 6]) await releaseTurn(page, runKey, turn);
      await expect(line).toHaveAttribute('aria-valuenow', '6');
      await measure('last turn');
      await releaseVerdict(page, runKey, {
        winner: 'A', winnerName: pairNames[0], scores: winScores, verdictModel: 'gpt-4o-mini',
        decidingTurn: 3, reasoning: judgeReasoning,
      });
      await expectNoEndNotice(page, runKey);
      await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
      await expect(reason).toHaveAttribute('aria-expanded', 'false');
      await countComposition('verdict');
      // A phone shows both colonies at the run's end, side by side.
      await expect(verdict.getByTestId('watch-grid-panel').filter({ visible: true })).toHaveCount(2);
      await expectReleaseGrid(page);
      await reason.press('Enter');
      await expect(reason).toBeFocused();
      await expect(reason).toHaveAttribute('aria-expanded', 'true');
      await measure('verdict with reasoning');
      expect.soft(await axeFindings(page, 'body')).toEqual([]);

      await report.press('Enter');
      await expect(page).toHaveURL(/[?&]tab=reports\b/);
      await expect(reportResult.getByRole('heading', { level: 1 })).toBeVisible();
      const returnKey = reportResult.getByRole('button', { name: 'See it on Watch', exact: true });
      await measure('Reports', returnKey);
      await returnKey.press('Enter');
      await expect(page.locator('#watch-verdict-outcome')).toBeFocused();
      await expect(line).toHaveAttribute('aria-valuetext', 'Verdict');
      await page.setViewportSize({ width: 320, height: 844 });
      await expect(tabs).toHaveCount(0);
      await scaleText(page, 2);
      await page.addStyleTag({ content: '#tabpanel-sim, #tabpanel-sim * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }' });
      await expectReleaseLayout(page, 320);
      await expect(report).toBeVisible();
    } finally {
      await page.request.post('/clear');
      await context.close();
    }
  });
}
