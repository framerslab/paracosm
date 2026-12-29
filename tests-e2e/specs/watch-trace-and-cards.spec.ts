/**
 * Watch shows a run at work: the two colonies' Game of Life fields, a trace of
 * every source, forged tool and decision, and a card on everything a person
 * points at (issue #594, "Done when" 2 to 6).
 *
 * The page talks to the real server over HTTP
 * (tests-e2e/support/run-view-server.ts). Its first run is the hosted demo's
 * example: Mars Genesis, Aria Chen against Dietrich Voss, six turns and 21
 * forged tools, as its public replay streams it. Its second is the same run
 * with one tool the judge turned down. Each is opened by its own address,
 * which plays it through the server's replay route.
 *
 * - At 1440 px in both looks both fields stand wholly above the fold, inside
 *   the header's edges, with nothing over them, and their tiles differ between
 *   two readings a second apart while the run plays.
 * - Turn 2's trace lists its tools with the judge's verdict and its sources
 *   with a link, newest first, with no press. The lines come one by one
 *   through the turn's hold.
 * - A line lights its mark on the field, and a mark lights its line.
 * - Hover and focus open a compact card beside a person, a tile, a tool's mark
 *   and a source's. A press pins the card at the trace's head; Escape, a press
 *   outside and its close key close it, and the address opens it again.
 * - A rejected tool says so, with the judge's reason, in the trace and on its
 *   card.
 * - References, the forged toolbox and Run again keep their keys.
 * - At 390 px the same works by touch, and the pinned card is a sheet.
 * - On a phone the playing run's trace is a strip of one line at a time. Each
 *   line is timed on the page and stands 1.5 s or more at 1x, a turn shows at
 *   most three, and the strip's key pauses the run and opens them all.
 * - At 390 px one line stands between the header and a saved run's field, and
 *   it names the result; the whole sentence opens from it in place.
 * - At 24 and 300 leaders every colony has a small neutral field that shows one
 *   figure, the grid sorts by it and draws only the fields in view, and the
 *   chosen leader's field, trace and cards work as a pair's do, with a second
 *   leader set beside it.
 * - Under reduced motion no tile, person or line moves and the trace fills.
 * - Beside an open conversation (#728) the trace gives its column up, each
 *   field keeps its width, a pinned card stands over the fields' end, and the
 *   verdict is laid out in the room that is left.
 * - The focus view (#615): the play bar's Focus key, F or the address open it,
 *   and the fields fill the screen with the bar alone at their foot; the bar
 *   fades with no move and comes back at one; 2x and 4x hold a turn for a half
 *   and a quarter of 1x; Escape and F leave it at the same turn and speed.
 *
 * No timer is faked: the clock is the browser's own. Each journey saves its
 * pictures into test-pictures/watch-trace-and-cards/, which CI uploads.
 */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { test, expect, type Browser, type Locator, type Page } from '@playwright/test';
import { FIELD_CHANGED, changedShare, greysOf, intoTurn } from '../support/field-change.js';
import { REJECTED_REASON, REJECTED_TOOL, RUN_LABELS } from '../support/run-view.js';
import { savedRunLine } from '../support/saved-run-line.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on a local server of their own.');
test.skip(process.env.RUN_VIEW_FIXTURE !== '1', "Set RUN_VIEW_FIXTURE=1 to start the stored runs' server (playwright.config.ts).");

const SERVER = 'http://127.0.0.1:3507';
const PICTURES = 'test-pictures/watch-trace-and-cards';
const TURNS = 6;
/** How long a turn holds at 1x (TURN_STEP_MS in useRunPlayhead.ts). */
const TURN_HOLD_MS = 6_000;
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];

test.use({ baseURL: SERVER });
test.beforeAll(() => { mkdirSync(PICTURES, { recursive: true }); });

interface Opened {
  run?: keyof typeof RUN_LABELS;
  size?: { width: number; height: number };
  look?: Look;
  reduced?: boolean;
  touch?: boolean;
  /** The rest of the address: the turn it opens on, and whether it plays from it. */
  at?: string;
}

async function openRun(browser: Browser, { run = 'example', size = WIDE, look = 'dark', reduced = false, touch = false, at = 'watchTurn=2&watchPlay=1' }: Opened = {}): Promise<Page> {
  const context = await browser.newContext({
    baseURL: SERVER, viewport: size, deviceScaleFactor: 2, locale: 'en-US', timezoneId: 'UTC',
    reducedMotion: reduced ? 'reduce' : 'no-preference', hasTouch: touch, isMobile: touch,
  });
  await context.addInitScript(theme => { window.localStorage.setItem('paracosm-theme', theme); }, look);
  const page = await context.newPage();
  const answer = await page.request.get('/sessions');
  expect(answer.ok()).toBe(true);
  const { sessions } = await answer.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const stored = sessions.find(session => session.scenarioName === RUN_LABELS[run]);
  expect(stored, `the server stores "${RUN_LABELS[run]}"`).toBeDefined();
  await page.goto(`/sim?replay=${encodeURIComponent(stored!.id)}&tab=sim${at ? `&${at}` : ''}`);
  // A run of one leader has no run line: it plays no turns of its own.
  if (run !== 'single') await expect(page.getByRole('slider', { name: 'Run line' })).toBeVisible({ timeout: 30_000 });
  return page;
}

const line = (page: Page) => page.getByRole('slider', { name: 'Run line' });
const onTurn = (page: Page, turn: number) => expect(line(page)).toHaveAttribute('aria-valuetext', `Turn ${turn} of ${TURNS} on screen`, { timeout: 20_000 });
const field = (page: Page, place: 1 | 2): Locator => page.locator(`#tabpanel-sim [data-testid="watch-grid-panel"][data-place="${place}"] [data-testid^="living-colony-field-"]`);
const trace = (page: Page): Locator => page.locator('#tabpanel-sim').getByRole('region', { name: 'Trace', exact: true });
const lines = (page: Page): Locator => trace(page).locator('[data-trace-line]');
const marks = (page: Page, place: 1 | 2): Locator => field(page, place).locator('button[data-trace-mark]');
const toolLine = (page: Page, name: string): Locator => lines(page).filter({ has: page.getByText(name, { exact: true }) });
const pinned = (page: Page): Locator => page.locator('#tabpanel-sim').getByRole('dialog').filter({ visible: true });
const card = (page: Page): Locator => page.getByTestId('field-card');
/** Where each living person's ring stands on a field, by their id. */
const ringsOf = (page: Page, place: 1 | 2): Promise<Record<string, { x: number; y: number }>> => field(page, place).locator('[data-person]')
  .evaluateAll(people => Object.fromEntries(people.map(person => [(person as HTMLElement).dataset.person!,
    { x: Number((person as HTMLElement).dataset.ringX), y: Number((person as HTMLElement).dataset.ringY) }])));
/** A capture once a card or the verdict has finished coming in. */
const picture = async (page: Page, name: string) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${PICTURES}/${name}.png` });
};

/**
 * What each shown field's tiles look like now: the colour drawn near each
 * tile's corner, where no ring, mark or name of a person usually stands. The
 * tiles are near 36 px, laid over the whole field (tileGridFor in golAges.ts).
 */
const tilesOf = (page: Page): Promise<string[]> => page.locator('#tabpanel-sim [data-testid="watch-grid-panel"] canvas').filter({ visible: true })
  .evaluateAll(canvases => canvases.map(node => {
    const canvas = node as HTMLCanvasElement;
    const [cols, rows] = [Math.max(6, Math.round(canvas.clientWidth / 36)), Math.max(4, Math.round(canvas.clientHeight / 36))];
    const [cw, ch] = [canvas.width / cols, canvas.height / rows];
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    const colours: string[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const at = 4 * (Math.floor((row + 0.14) * ch) * canvas.width + Math.floor((col + 0.14) * cw));
        colours.push(`${pixels[at]},${pixels[at + 1]},${pixels[at + 2]}`);
      }
    }
    return colours.join(' ');
  }));

/** The points of a field that something outside its own panel covers, out of a grid of 12 by 12. */
const coveredPoints = (target: Locator): Promise<string[]> => target.evaluate(element => {
  const box = element.getBoundingClientRect();
  const panel = element.closest('[data-testid="watch-grid-panel"]');
  const covered: string[] = [];
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 12; j++) {
      const x = box.left + box.width * (i + 0.5) / 12;
      const y = box.top + box.height * (j + 0.5) / 12;
      const top = document.elementFromPoint(x, y);
      if (!panel?.contains(top)) covered.push(`${Math.round(x)},${Math.round(y)}: ${top?.tagName ?? 'nothing'} ${top?.getAttribute('class') ?? ''}`);
    }
  }
  return covered;
});

/** Waits, to the frame, for playback to start, and answers the page's clock then: the turn on screen starts its hold. */
async function playStarts(page: Page): Promise<number> {
  const started = await page.waitForFunction(() => {
    const keys = document.querySelectorAll('[data-watch-play-keys] button');
    const playing = [...keys].some(key => key.getAttribute('aria-label') === 'Pause' || key.textContent?.trim() === 'Pause');
    return playing ? performance.now() : null;
  }, undefined, { polling: 'raf', timeout: 30_000 });
  return await started.jsonValue() as number;
}
/** Each field shown, as a visitor sees it: its tiles, its people, its marks and its names. */
const shownFields = (page: Page): Locator => page.locator('#tabpanel-sim [data-testid="watch-grid-panel"] [data-testid^="living-colony-field-"]').filter({ visible: true });

/**
 * The fields through a playing turn. At 0.5, 2 and 4 s into it every field
 * differs from the moment before by more than FIELD_CHANGED, the home page's
 * own check (support/field-change.ts), and its tiles differ between 1 and
 * 2 s. Pictures of the three moments, and the shares that changed, are kept
 * beside the other pictures; the one at 2 s is also the turn's picture while
 * it plays (`playing`).
 */
async function expectFieldMoves(page: Page, start: number, name: string, playing: string): Promise<void> {
  const readings: number[][][] = [];
  const tiles: string[][] = [];
  for (const at of [500, 1_000, 2_000, 4_000]) {
    await intoTurn(page, start, at);
    tiles.push(await tilesOf(page));
    if (at === 1_000) continue;
    const fields = shownFields(page);
    const greys: number[][] = [];
    for (let field = 0; field < await fields.count(); field += 1) greys.push(await greysOf(page, fields.nth(field)));
    readings.push(greys);
    const shot = `${PICTURES}/${name}-at-${at / 1000}s.png`;
    await page.screenshot({ path: shot });
    if (at === 2_000) copyFileSync(shot, `${PICTURES}/${playing}.png`);
  }
  const shares = readings[0].map((_, field) => [0, 1].map(step => changedShare(readings[step][field], readings[step + 1][field])));
  writeFileSync(`${PICTURES}/${name}-changes.json`, JSON.stringify({ intervals: ['0.5 to 2 s', '2 to 4 s'], tolerance: 'a grey level moved by more than 20 of 255', shares }, null, 2));
  expect(readings[0].length, 'every field shown is read').toBeGreaterThan(0);
  for (const [field, [early, late]] of shares.entries()) {
    expect(early, `field ${field + 1} changes from 0.5 s to 2 s into the turn`).toBeGreaterThan(FIELD_CHANGED);
    expect(late, `field ${field + 1} changes from 2 s to 4 s into the turn`).toBeGreaterThan(FIELD_CHANGED);
    expect(tiles[1][field], `field ${field + 1}'s tiles change within a second, from 1 s to 2 s`).not.toBe(tiles[2][field]);
  }
}

/** Holds turn 2: Pause, and the turn's own mark where the turn changed while the field was read. */
async function holdTurnTwo(page: Page): Promise<void> {
  await pause(page);
  if (await line(page).getAttribute('aria-valuetext') !== `Turn 2 of ${TURNS} on screen`) await line(page).locator('[data-run-mark="2"]').click();
  await onTurn(page, 2);
}

async function pause(page: Page): Promise<void> {
  await page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Play', exact: true })).toBeVisible();
}

for (const look of LOOKS) {
  test(`both fields stand above the fold and their tiles change while the example run plays, at 1440 px in ${look}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await openRun(browser, { look });
    try {
      const start = await playStarts(page);
      await onTurn(page, 2);
      await expect(page.locator('#tabpanel-sim [data-testid="watch-grid-panel"] canvas')).toHaveCount(2);
      await test.step('both fields change through the turn: at 0.5, 2 and 4 s each differs from the last, and the tiles within a second', async () => {
        await expectFieldMoves(page, start, `field-turn-2-1440-${look}`, `playing-turn-2-1440-${look}`);
      });
      await holdTurnTwo(page);

      await test.step('both fields are wholly above the fold, inside the header, with nothing over them', async () => {
        const [a, b, header, foot] = await Promise.all([
          field(page, 1).boundingBox(), field(page, 2).boundingBox(),
          page.locator('.sh-row, .sh-bar > *').first().boundingBox(),
          page.getByRole('status', { name: /^Simulation status/ }).boundingBox(),
        ]);
        const fold = Math.min(WIDE.height, foot?.y ?? WIDE.height);
        for (const [name, box] of [['first', a!], ['second', b!]] as const) {
          expect(box.y, `the ${name} field starts on screen`).toBeGreaterThanOrEqual(header!.y + header!.height);
          expect(box.y + box.height, `the ${name} field ends above the fold`).toBeLessThanOrEqual(fold);
          expect(box.height, `the ${name} field takes the screen's height`).toBeGreaterThanOrEqual(340);
          expect(box.width, `the ${name} field keeps its width`).toBeGreaterThanOrEqual(400);
        }
        expect(Math.abs(a!.y - b!.y), 'the fields stand side by side').toBeLessThanOrEqual(1);
        expect(a!.x, 'the first field starts at the header row').toBeGreaterThanOrEqual(120 - 1);
        const column = (await trace(page).boundingBox())!;
        expect(column.x + column.width, 'the trace ends at the header row').toBeLessThanOrEqual(1320 + 1);
        expect(column.y + column.height, 'the trace ends above the fold').toBeLessThanOrEqual(fold);
        expect(await coveredPoints(field(page, 1)), 'nothing stands over the first field').toEqual([]);
        expect(await coveredPoints(field(page, 2)), 'nothing stands over the second field').toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(WIDE.width);
      });

      await test.step('each colony shows its crisis, four figures with their change and its decision', async () => {
        const stage = page.getByTestId('watch-grid');
        const colony = (place: number) => stage.locator(`[data-testid="watch-grid-panel"][data-place="${place}"]`);
        await expect(colony(1).getByText('Perchlorate in the Water Loop: Quiet Poison, Slow Fallout', { exact: true })).toBeInViewport();
        await expect(colony(2).getByText('Perchlorate Spike Suspected in Stored Water', { exact: true })).toBeInViewport();
        // The field's own decision line; the trace beside it lists the decision too, after it.
        await expect(stage.getByText('Run the full cycle and re-calibrate on the fly.', { exact: true }).first()).toBeInViewport();
        for (const [place, morale, change] of [[1, '83%', 'down 15.25'], [2, '88%', 'down 9.33']] as const) {
          const figures = page.getByTestId('watch-stage-figures').nth(place - 1);
          await expect(figures.locator('[data-stage-figure]')).toHaveCount(4);
          await expect(figures.locator('[data-stage-figure="morale"]')).toContainText(morale);
          await expect(figures.locator('[data-stage-figure="morale"]')).toContainText(change);
          await expect(figures).toBeInViewport({ ratio: 0.99 });
        }
      });

      await test.step('a line under the fields says what a tile is', async () => {
        await expect(page.getByTestId('tile-key')).toBeInViewport();
        for (const words of ['Game of Life tiles grow from moods, strongest when new', 'Person', 'Featured', 'Tool', 'Source', 'Higher figure']) {
          await expect(page.getByTestId('tile-key')).toContainText(words);
        }
        await expect(page.getByTestId('tile-key'), 'no tool of this run was rejected').not.toContainText('Rejected tool');
      });

      await test.step('everyone has a place of their own, the same in both colonies, and only named people are ringed twice', async () => {
        const places = await Promise.all([ringsOf(page, 1), ringsOf(page, 2)]);
        for (const rings of places) {
          const at = Object.values(rings);
          for (const [i, one] of at.entries()) {
            for (const other of at.slice(i + 1)) expect(Math.hypot(one.x - other.x, one.y - other.y)).toBeGreaterThanOrEqual(20);
          }
        }
        for (const id of ['col-dr-yuki-tanaka', 'col-erik-lindqvist', 'col-amara-osei']) expect(places[0][id]).toEqual(places[1][id]);
        for (const place of [1, 2] as const) {
          await expect(field(page, place).locator('[data-person][data-featured="true"]')).toHaveText(['Dr. Yuki Tanaka', 'Erik Lindqvist', 'Amara Osei']);
          await expect(field(page, place).locator('[data-person][data-standing="true"]')).toHaveText(['Dr. Yuki Tanaka', 'Erik Lindqvist', 'Amara Osei']);
        }
      });

      await test.step('a saved run says nothing of a verdict that was there from the start, and the turn in full repeats no title or figure', async () => {
        await expect(page.getByText(/^The verdict is in/)).toHaveCount(0);
        const repeated = page.getByRole('article').getByRole('heading', { name: 'Perchlorate Spike Suspected in Stored Water', exact: true });
        expect((await repeated.boundingBox())!.width).toBeLessThanOrEqual(1);
        const rows = page.getByRole('list', { name: 'Aria Chen’s figures at turn 2' }).getByRole('listitem');
        expect((await rows.nth(0).boundingBox())!.width).toBeLessThanOrEqual(1);
        expect((await rows.nth(4).boundingBox())!.width).toBeGreaterThan(100);
      });
    } finally {
      await page.context().close();
    }
  });
}

test('turn 2 fills the trace by itself, one line after another, newest first', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openRun(browser);
  try {
    await onTurn(page, 2);
    const ofTurn = trace(page).locator('[data-trace-line][data-trace-turn="2"]');
    // The count read every 200 ms through the turn's hold of six seconds.
    const counts: number[] = [];
    // What a screen reader hears as the lines come: the polite log beside the trace, read at each count.
    const spoken = trace(page).getByRole('log');
    await expect(spoken).toHaveAttribute('aria-live', 'polite');
    const heard: string[] = [];
    const started = Date.now();
    while (Date.now() - started < 5_000) {
      counts.push(await ofTurn.count());
      const words = (await spoken.textContent() ?? '').trim();
      if (words && words !== heard.at(-1)) heard.push(words);
      await page.waitForTimeout(200);
    }
    const steps = counts.filter((count, i) => i > 0 && count > counts[i - 1]).length;
    expect(counts[0], `the turn opens with few of its lines: ${counts.join(', ')}`).toBeLessThan(6);
    expect(steps, `its lines come over the hold: ${counts.join(', ')}`).toBeGreaterThanOrEqual(5);
    expect(counts.every((count, i) => i === 0 || count >= counts[i - 1]), `no line leaves: ${counts.join(', ')}`).toBe(true);
    expect(heard.length, `each arrival is said as it comes: ${heard.join(' | ')}`).toBeGreaterThanOrEqual(4);
    const tool = 'Tool, Aria Chen, Medical: perchlorate_water_risk_score. Judge approved 0.98.';
    expect(heard.filter(words => words.includes(tool)).length, 'a line is said once').toBeLessThanOrEqual(1);

    await pause(page);
    const toolRow = toolLine(page, 'perchlorate_water_risk_score').and(page.locator('[data-trace-leader="1"]'));
    await expect(toolRow).toBeVisible();
    await expect(toolRow).toContainText('Judge approved');
    await expect(toolRow).toContainText('0.98');
    await expect(toolRow).toContainText('Turn 2');
    const source = ofTurn.and(page.locator('[data-trace-kind="source"]')).first();
    await expect(source.getByRole('link')).toHaveAttribute('href', /^https:\/\//);
    await expect(source.getByRole('link')).toHaveAttribute('target', '_blank');
    await expect(ofTurn.and(page.locator('[data-trace-kind="decision"]'))).toHaveCount(2);
    // Six tools, seven sources (each leader's once a turn) and two decisions.
    await expect(ofTurn).toHaveCount(15);
    const turns = await lines(page).evaluateAll(all => all.map(one => Number(one.getAttribute('data-trace-turn'))));
    expect(turns, 'the newest turn stands first').toEqual([...turns].sort((a, b) => b - a));
    const order = await ofTurn.evaluateAll(all => all.map(one => Number(one.getAttribute('data-trace-order'))));
    expect(order, 'newest first, in the order the run recorded them').toEqual([...order].sort((a, b) => b - a));
    await picture(page, 'trace-turn-2-1440-dark');
  } finally {
    await page.context().close();
  }
});

for (const width of [390, 1100, 1280, 1440]) {
  test(`every line of the trace says its kind, leader and turn in whole words at ${width} px`, async ({ browser }) => {
    const page = await openRun(browser, { size: width < 600 ? PHONE : { width, height: 720 }, reduced: true, at: 'watchTurn=2' });
    try {
      await onTurn(page, 2);
      await expect(trace(page).locator('[data-trace-line][data-trace-turn="2"][data-trace-kind="decision"]')).toHaveCount(2);
      // A word broken over two lines has a box on each.
      const broken = await lines(page).evaluateAll(all => all.flatMap(line => {
        const head = line.querySelector('[data-trace-key] > span')!;
        const walker = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
        const found: string[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            if (new Set([...range.getClientRects()].map(box => Math.round(box.top))).size > 1) found.push(word[0]);
          }
        }
        return found;
      }));
      expect(broken, 'words broken in the middle').toEqual([]);
      const spill = await lines(page).evaluateAll(all => all.filter(line => line.scrollWidth > line.clientWidth + 1).length);
      expect(spill, 'lines wider than the trace').toBe(0);
      await picture(page, `trace-words-${width}-dark`);
    } finally {
      await page.context().close();
    }
  });
}

test('a line lights its mark on the field, and a mark lights its line', async ({ browser }) => {
  const page = await openRun(browser, { at: 'watchTurn=2' });
  try {
    await onTurn(page, 2);
    const tool = toolLine(page, 'perchlorate_water_risk_score').and(page.locator('[data-trace-leader="1"]'));
    const id = await tool.getAttribute('data-trace-line');
    const mark = field(page, 1).locator(`button[data-trace-mark="${id}"]`);
    await expect(mark).toBeVisible();
    await expect(mark).not.toHaveAttribute('data-lit', 'true');
    await tool.hover();
    await expect(mark).toHaveAttribute('data-lit', 'true');
    await picture(page, 'line-lights-mark-1440-dark');
    await mark.hover();
    await expect(tool).toHaveAttribute('data-lit', 'true');
    await expect(tool).toBeInViewport();
    await page.mouse.move(2, 2);
    await expect(mark).not.toHaveAttribute('data-lit', 'true');
    // Six marks of tools for the turn, and one for each source: a mark for every such line of the turn.
    const marked = await marks(page, 1).count() + await marks(page, 2).count();
    expect(marked).toBe(await trace(page).locator('[data-trace-turn="2"]:not([data-trace-kind="decision"])').count());
  } finally {
    await page.context().close();
  }
});

for (const look of LOOKS) {
  test(`hover and focus open a compact card, and a press pins it at the head of the trace, at 1440 px in ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openRun(browser, { look, at: 'watchTurn=2' });
    try {
      await onTurn(page, 2);
      const yuki = field(page, 1).locator('[data-person="col-dr-yuki-tanaka"]');
      const ring = async () => {
        const box = (await field(page, 1).boundingBox())!;
        return { x: box.x + Number(await yuki.getAttribute('data-ring-x')), y: box.y + Number(await yuki.getAttribute('data-ring-y')) };
      };

      await test.step('hovering Dr. Yuki Tanaka shows the department, mood and words', async () => {
        const at = await ring();
        await page.mouse.move(at.x, at.y);
        await expect(card(page)).toBeVisible();
        await expect(card(page)).toContainText('Dr. Yuki Tanaka');
        await expect(card(page)).toContainText(/medical/i);
        await expect(card(page)).toContainText(/anxious/i);
        await expect(card(page)).toContainText('Perchlorate in the water loop is a slow-burn risk, not a headline.');
        await picture(page, `person-card-1440-${look}`);
        await page.mouse.move(2, 2);
        await expect(card(page)).toHaveCount(0);
      });

      await test.step('a press pins the card at the head of the trace, and Escape closes it', async () => {
        const at = await ring();
        await page.mouse.click(at.x, at.y);
        await expect(pinned(page)).toHaveAccessibleName('Dr. Yuki Tanaka drilldown');
        await expect(pinned(page)).toContainText('slow-burn risk');
        const [box, column] = [(await pinned(page).boundingBox())!, (await trace(page).boundingBox())!];
        expect(box.x, 'the card stands in the trace column').toBeGreaterThanOrEqual(column.x - 1);
        expect(box.y - column.y, 'the card stands at the head of the trace').toBeLessThan(120);
        expect(new URL(page.url()).searchParams.get('watchPin')).toBe('person:1:col-dr-yuki-tanaka');
        await page.keyboard.press('Escape');
        await expect(pinned(page)).toHaveCount(0);
        expect(new URL(page.url()).searchParams.get('watchPin')).toBeNull();
      });

      const tool = toolLine(page, 'perchlorate_water_risk_score').and(page.locator('[data-trace-leader="1"]'));
      const id = (await tool.getAttribute('data-trace-line'))!;
      const mark = field(page, 1).locator(`button[data-trace-mark="${id}"]`);

      await test.step("focus on a tool's mark opens its card, the arrow keys move between marks, and Enter pins", async () => {
        const group = field(page, 1).getByRole('group', { name: /sources and tools/i });
        await group.locator('button[tabindex="0"]').focus();
        await expect(card(page)).toBeVisible();
        const before = await page.evaluate(() => document.activeElement?.getAttribute('data-trace-mark'));
        await page.keyboard.press('ArrowRight');
        expect(await page.evaluate(() => document.activeElement?.getAttribute('data-trace-mark'))).not.toBe(before);
        await mark.focus();
        await expect(card(page)).toContainText('perchlorate_water_risk_score');
        await expect(card(page)).toContainText('0.98');
        await page.keyboard.press('Enter');
        await expect(pinned(page)).toHaveAccessibleName('perchlorate_water_risk_score, forged tool');
      });

      await test.step('the pinned tool shows its inputs, outputs, verdict, confidence and its report’s sources', async () => {
        for (const words of ['perchlorate_mg_per_l', 'daily_water_liters', 'exposure_days', 'sensitive_population_fraction', 'risk_score', 'tier', 'Judge approved', '0.98']) {
          await expect(pinned(page)).toContainText(words);
        }
        await expect(pinned(page).getByRole('link').first()).toHaveAttribute('href', /^https:\/\//);
        await expect(mark, 'a pinned mark stays lit').toHaveAttribute('data-lit', 'true');
        await picture(page, `tool-pinned-1440-${look}`);
        await page.keyboard.press('Escape');
        await expect(pinned(page)).toHaveCount(0);
        await expect(mark, 'Escape gives focus back to the mark').toBeFocused();
      });

      await test.step('a press outside and the close key close a pinned card too', async () => {
        await mark.click();
        await expect(pinned(page)).toBeVisible();
        await page.getByTestId('tile-key').click({ position: { x: 2, y: 2 } });
        await expect(pinned(page)).toHaveCount(0);
        await mark.click();
        await pinned(page).getByRole('button', { name: /^Close/ }).click();
        await expect(pinned(page)).toHaveCount(0);
      });

      await test.step('a tile names the person and the department it grew from', async () => {
        const box = (await field(page, 2).boundingBox())!;
        let named = false;
        // The tiles of a held turn stand still: read across the field until one answers.
        for (let i = 0; i < 60 && !named; i++) {
          await page.mouse.move(box.x + box.width * ((i % 12) + 0.5) / 12, box.y + box.height * (Math.floor(i / 12) * 2 + 1.2) / 11);
          named = await card(page).filter({ hasText: /grew from/i }).count() > 0;
        }
        expect(named, 'some tile says whom it grew from').toBe(true);
        await expect(card(page)).toContainText(/turn/i);
        await picture(page, `tile-card-1440-${look}`);
        await page.mouse.move(2, 2);
        await expect(card(page)).toHaveCount(0);
      });

      await test.step("a source's mark and line open the source", async () => {
        const source = trace(page).locator('[data-trace-turn="2"][data-trace-kind="source"][data-trace-leader="1"]').first();
        const sourceId = await source.getAttribute('data-trace-line');
        await field(page, 1).locator(`button[data-trace-mark="${sourceId}"]`).hover();
        await expect(card(page)).toContainText('Source');
        await source.getByRole('button').first().click();
        await expect(pinned(page)).toHaveAccessibleName(/source$/);
        await expect(pinned(page).getByRole('link').first()).toHaveAttribute('href', /^https:\/\//);
        await picture(page, `source-pinned-1440-${look}`);
        expect(await page.evaluate(() => document.scrollingElement!.scrollHeight - document.scrollingElement!.clientHeight),
          'the page itself has nothing past its foot to scroll to').toBe(0);
      });
    } finally {
      await page.context().close();
    }
  });
}

test("a pinned card's address opens on it, and its turn can be played again", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openRun(browser, { at: 'watchTurn=2' });
  try {
    await onTurn(page, 2);
    await toolLine(page, 'perchlorate_water_risk_score').and(page.locator('[data-trace-leader="1"]')).getByRole('button').first().click();
    await expect(pinned(page)).toBeVisible();
    const address = page.url();
    expect(new URL(address).searchParams.get('watchPin')).toMatch(/^tool:1:2:/);
    await page.goto(address);
    await onTurn(page, 2);
    await expect(pinned(page)).toHaveAccessibleName('perchlorate_water_risk_score, forged tool');
    await page.keyboard.press('Escape');

    // After the verdict the trace stays, and a tool leads back to its turn.
    await page.locator('[data-run-mark="end"]').click();
    await expect(line(page)).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(trace(page)).toBeVisible();
    await picture(page, 'verdict-trace-1440-dark');
    const again = trace(page).locator('[data-trace-turn="5"][data-trace-kind="tool"]').first();
    await again.scrollIntoViewIfNeeded();
    await again.getByRole('button').first().click();
    await pinned(page).getByRole('button', { name: 'Play turn 5', exact: true }).click();
    await onTurn(page, 5);
    await expect(page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

test("a rejected tool says so with the judge's reason, in the trace and on its card", async ({ browser }) => {
  const page = await openRun(browser, { run: 'rejected', at: 'watchTurn=2' });
  try {
    await onTurn(page, 2);
    const rejected = toolLine(page, REJECTED_TOOL);
    await expect(rejected).toHaveAttribute('data-trace-verdict', 'rejected');
    await expect(rejected).toContainText('Rejected');
    await expect(rejected).toContainText('0.41');
    await expect(rejected).toContainText(REJECTED_REASON.slice(0, 40));
    const id = await rejected.getAttribute('data-trace-line');
    const mark = field(page, 2).locator(`button[data-trace-mark="${id}"]`);
    await expect(mark).toHaveAttribute('data-verdict', 'rejected');
    await rejected.scrollIntoViewIfNeeded();
    await mark.click();
    await expect(pinned(page)).toContainText('Rejected');
    await expect(pinned(page)).toContainText(REJECTED_REASON);
    await picture(page, 'rejected-tool-1440-dark');
  } finally {
    await page.context().close();
  }
});

test('a pinned decision says what came of it and why the leader took it', async ({ browser }) => {
  const page = await openRun(browser, { at: 'watchTurn=2' });
  try {
    await onTurn(page, 2);
    const decision = lines(page).and(page.locator('[data-trace-turn="2"][data-trace-kind="decision"]')).filter({ hasText: 'Aria Chen' });
    await decision.getByRole('button').first().click();
    await expect(pinned(page)).toContainText('Run the full cycle and re-calibrate on the fly.');
    await expect(pinned(page)).toContainText('Risky choice, it failed.');
    await expect(pinned(page)).toContainText('I’m choosing the bold option');
    await picture(page, 'decision-pinned-1440-dark');
  } finally {
    await page.context().close();
  }
});

test('under the stage each decision says what came of it in the home page’s sentence, and no tag in capitals stands for it', async ({ browser }) => {
  const page = await openRun(browser, { at: 'watchTurn=2' });
  try {
    await onTurn(page, 2);
    const watch = page.locator('#tabpanel-sim');
    // Aria Chen's turn 2: the bold option, and it did not pay off.
    const outcome = watch.locator('[data-watch-outcome]').filter({ hasText: 'Risky choice, it failed.' }).first();
    await expect(outcome).toHaveText('Risky choice, it failed.');
    await expect(watch.getByText(/^(RISKY|SAFE) (WIN|LOSS)$/)).toHaveCount(0);
    await outcome.evaluate(element => element.scrollIntoView({ block: 'center' }));
    await expect(outcome).toBeInViewport();
    await picture(page, 'decision-outcome-1440-dark');
  } finally {
    await page.context().close();
  }
});

test("a run of one leader, as a fork is, keeps its colony's field and the keys to its references and tools", async ({ browser }) => {
  const page = await openRun(browser, { run: 'single', at: '' });
  try {
    const watch = page.locator('#tabpanel-sim');
    await expect(watch.locator('[data-testid^="living-colony-field-"]').filter({ visible: true })).toHaveCount(1, { timeout: 30_000 });
    const evidence = watch.getByRole('region', { name: 'Simulation evidence' });
    await evidence.getByRole('button', { name: /^Open References list \(\d+ sources\)$/ }).click();
    await expect(page.getByRole('dialog', { name: /^References/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(evidence.getByRole('button', { name: /^Open Forged Toolbox \(\d+ tools\)$/ })).toBeVisible();
    await picture(page, 'one-leader-1440-dark');
  } finally {
    await page.context().close();
  }
});

test('the references, the forged toolbox and Run again keep their keys', async ({ browser }) => {
  const page = await openRun(browser, { at: 'watchTurn=2' });
  try {
    await onTurn(page, 2);
    const evidence = trace(page).getByRole('region', { name: 'Simulation evidence' });
    await evidence.getByRole('button', { name: /^Open References list \(\d+ sources\)$/ }).click();
    await expect(page.getByRole('dialog', { name: /^References/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await evidence.getByRole('button', { name: /^Open Forged Toolbox \(\d+ tools\)$/ }).click();
    await expect(page.getByRole('dialog', { name: /^Forged toolbox/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Open run actions menu' }).click();
    await expect(page.getByRole('menuitem', { name: /^Run again with seed\+1/ })).toBeVisible();
  } finally {
    await page.context().close();
  }
});

for (const look of LOOKS) {
  test(`at 390 px the field, the newest line and a pinned sheet work by touch, in ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openRun(browser, { size: PHONE, look, touch: true });
    try {
      const start = await playStarts(page);
      await onTurn(page, 2);
      await test.step('the field changes through the turn: at 0.5, 2 and 4 s each differs from the last, and the tiles within a second', async () => {
        await expectFieldMoves(page, start, `field-turn-2-390-${look}`, `playing-turn-2-390-${look}`);
      });
      await expect(trace(page).locator('[data-trace-line]').filter({ visible: true }).first(), 'the newest line stands over the play bar').toBeInViewport();
      await holdTurnTwo(page);

      const yuki = field(page, 1).locator('[data-person="col-dr-yuki-tanaka"]');
      const box = (await field(page, 1).boundingBox())!;
      await page.touchscreen.tap(box.x + Number(await yuki.getAttribute('data-ring-x')), box.y + Number(await yuki.getAttribute('data-ring-y')));
      await expect(pinned(page)).toContainText('Dr. Yuki Tanaka');
      await expect(pinned(page)).toContainText(/anxious/i);
      const sheet = (await pinned(page).boundingBox())!;
      expect(sheet.width, 'the sheet takes the width').toBeGreaterThanOrEqual(PHONE.width - 2);
      expect(sheet.y + sheet.height, 'the sheet stands at the foot').toBeGreaterThanOrEqual(PHONE.height - 2);
      await picture(page, `person-sheet-390-${look}`);
      await pinned(page).getByRole('button', { name: /^Close/ }).tap();
      await expect(pinned(page)).toHaveCount(0);

      const mark = marks(page, 1).and(page.locator('[data-kind="tool"]')).first();
      await mark.tap();
      await expect(pinned(page)).toContainText('Judge approved');
      await expect(pinned(page)).toContainText('Inputs');
      await picture(page, `tool-sheet-390-${look}`);
      await page.touchscreen.tap(PHONE.width / 2, 120);
      await expect(pinned(page)).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
    } finally {
      await page.context().close();
    }
  });
}

for (const width of [320, 390]) {
  test(`at ${width} px the strip's kind word stands clear of its line's words, for a source, a tool and a decision`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openRun(browser, { size: { width, height: PHONE.height }, touch: true });
    try {
      await playStarts(page);
      // The strip shows the newest line alone while the run plays: read it as the lines come, until each kind has stood there.
      const newest = trace(page).locator('[data-trace-line]').filter({ visible: true }).first();
      const gaps = new Map<string, { gap: number; words: string }>();
      const until = Date.now() + 90_000;
      while (gaps.size < 3 && Date.now() < until) {
        const read = await newest.evaluate(line => {
          // Only a line on the page and on the strip as it is measured is a reading: each new line takes the last one's place,
          // the verdict takes the whole strip away with its turn (a line gone with it still has the strip above it, and no
          // boxes), and once the run is over the whole list stands in the strip's place.
          if (!line.isConnected || !line.closest('[data-compact]')) return null;
          const key = line.querySelector('[data-trace-key]');
          const word = key?.firstElementChild?.firstElementChild;
          // The line's words: the first part after the head that shows (a source's text, a tool's name, a decision).
          const words = Array.from(key?.children ?? []).slice(1).find(part => getComputedStyle(part).display !== 'none');
          if (!word || !words) return null;
          // The kind word's letters, wherever they stand, not its box: a squeezed box lets them run on.
          const range = document.createRange();
          range.selectNodeContents(word);
          return { kind: line.getAttribute('data-trace-kind') ?? '', gap: words.getBoundingClientRect().left - range.getBoundingClientRect().right,
            words: (words.textContent ?? '').slice(0, 40) };
        }, undefined, { timeout: 2_000 }).catch(() => null);
        if (read) {
          const worst = gaps.get(read.kind);
          if (!worst || read.gap < worst.gap) gaps.set(read.kind, { gap: read.gap, words: read.words });
        }
        await page.waitForTimeout(150);
      }
      expect([...gaps.keys()].sort(), 'a source, a tool and a decision each stood on the strip').toEqual(['decision', 'source', 'tool']);
      for (const [kind, { gap, words }] of gaps) {
        expect(gap, `at ${width} px the ${kind} word ends before "${words}" begins`).toBeGreaterThan(0);
      }
    } finally {
      await page.context().close();
    }
  });
}

/** One line's stand on the strip, timed by the page's own frames, with the turn that was on screen. */
interface Stood { id: string; kind: string; ofTurn: number; onScreen: number; from: number }
/** What the trace's log said, each time its words changed, with the turn that was on screen. */
interface Heard { onScreen: number; words: string }

/** Reads the strip at every frame from now on: which line stands on it and since when, and what its log says meanwhile. */
async function timeStrip(page: Page): Promise<() => Promise<{ stood: Array<Stood & { ms: number }>; heard: Heard[] }>> {
  await page.evaluate(() => {
    const stood: Stood[] = [];
    const heard: Heard[] = [];
    (window as unknown as { strip: unknown }).strip = { stood, heard };
    const read = () => {
      const strip = document.querySelector('#watch-trace[data-compact]');
      const line = strip?.querySelector('[data-trace-line]');
      const onScreen = Number(/^Turn (\d+)/.exec(document.querySelector('#tabpanel-sim [role="slider"]')?.getAttribute('aria-valuetext') ?? '')?.[1] ?? 0);
      const id = line?.getAttribute('data-trace-line') ?? '';
      const last = stood.at(-1);
      if (!last || last.id !== id || last.onScreen !== onScreen) {
        stood.push({ id, kind: line?.getAttribute('data-trace-kind') ?? '', ofTurn: Number(line?.getAttribute('data-trace-turn') ?? 0), onScreen, from: performance.now() });
      }
      const words = strip?.querySelector('[role="log"]')?.textContent?.trim();
      if (words && words !== heard.at(-1)?.words) heard.push({ onScreen, words });
      requestAnimationFrame(read);
    };
    read();
  });
  return async () => {
    const { stood, heard } = await page.evaluate(() => (window as unknown as { strip: { stood: Stood[]; heard: Heard[] } }).strip);
    // The last reading still stands: it has no end yet.
    return { stood: stood.slice(0, -1).map((one, i) => ({ ...one, ms: Math.round(stood[i + 1].from - one.from) })), heard };
  };
}

for (const [name, speed, reduced, least] of [
  ['1x', '1x', false, 1_500], ['1x under reduced motion', '1x', true, 1_500], ['2x', '2x', false, 750],
] as const) {
  test(`on a phone every line on the strip stands long enough to read, a turn's decisions and one tool first, at ${name}`, async ({ browser }) => {
    test.setTimeout(120_000);
    // At 1x it plays from turn 2 by itself; another pace is chosen on turn 1, held, and then played.
    const page = await openRun(browser, { size: PHONE, touch: true, reduced, at: speed === '1x' ? 'watchTurn=2&watchPlay=1' : 'watchTurn=1' });
    try {
      const stripSoFar = await timeStrip(page);
      if (speed !== '1x') {
        const keys = page.locator('[data-watch-play-keys]');
        await keys.getByRole('button', { name: /^Speed,/ }).click();
        await page.getByRole('menu', { name: 'Pace of the turns that have arrived' }).getByRole('menuitemradio', { name: speed, exact: true }).click();
        await expect(keys.getByRole('button', { name: `Speed, ${speed}`, exact: true })).toBeVisible();
        await keys.getByRole('button', { name: 'Play', exact: true }).click();
      }
      await playStarts(page);
      await onTurn(page, 5);
      const { stood, heard } = await stripSoFar();
      const said = stood.map(one => `turn ${one.onScreen}: ${one.kind || 'no strip'} of turn ${one.ofTurn} for ${one.ms} ms`).join('\n');
      for (const turn of [2, 3, 4]) {
        const lines = stood.filter(one => one.onScreen === turn && one.id !== '');
        // Each of these turns has two decisions and two tools or more: one tool and both decisions fill the strip.
        expect(lines.map(one => one.kind).sort(), `turn ${turn}'s lines\n${said}`).toEqual(['decision', 'decision', 'tool']);
        expect(lines.map(one => one.ofTurn), `only turn ${turn}'s own lines stand while it plays\n${said}`).toEqual([turn, turn, turn]);
        for (const one of lines) expect(one.ms, `a ${one.kind} of turn ${turn} stands long enough\n${said}`).toBeGreaterThanOrEqual(least);
        // The log is the whole trace's: it says the turn's lines as they come, the ones the strip leaves out too, each once.
        const words = heard.filter(one => one.onScreen === turn).map(one => one.words);
        expect(words.filter(one => one.includes('Source, ')).length, `sources are said in turn ${turn}: ${words.join(' | ')}`).toBeGreaterThan(0);
        expect(words.length, `more lines are said than the strip shows in turn ${turn}: ${words.join(' | ')}`).toBeGreaterThan(3);
        expect(new Set(words).size, `nothing is said twice in turn ${turn}: ${words.join(' | ')}`).toBe(words.length);
      }
    } finally {
      await page.context().close();
    }
  });
}

for (const look of LOOKS) {
  test(`on a phone the strip's key pauses the run and opens the whole trace, at 390 px in ${look}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await openRun(browser, { size: PHONE, look, touch: true });
    try {
      await playStarts(page);
      await onTurn(page, 2);
      const all = trace(page).getByRole('button', { name: 'All 15 lines of turn 2. Pauses the run.', exact: true });
      await expect(all).toHaveText('All 15');
      await expect(all).toBeInViewport({ ratio: 0.99 });
      await expect(lines(page)).toHaveCount(1);
      await picture(page, `strip-390-${look}`);
      const bar = page.getByRole('slider', { name: 'Run line' });
      const barAt = (await bar.boundingBox())!.y;
      await all.tap();
      await expect(page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Play', exact: true })).toBeVisible();
      await onTurn(page, 2);
      await expect(all).toHaveCount(0);
      await expect(trace(page)).toBeFocused();
      const ofTurn = trace(page).locator('[data-trace-line][data-trace-turn="2"]');
      await expect(ofTurn).toHaveCount(15);
      for (const [kind, count] of [['tool', 6], ['source', 7], ['decision', 2]] as const) await expect(ofTurn.and(page.locator(`[data-trace-kind="${kind}"]`))).toHaveCount(count);
      await expect(ofTurn.first(), 'the trace comes on screen').toBeInViewport({ ratio: 0.99 });
      expect(Math.abs((await bar.boundingBox())!.y - barAt), 'the play bar keeps its place at the foot of the screen').toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
      await picture(page, `strip-all-390-${look}`);
    } finally {
      await page.context().close();
    }
  });

  test(`at 390 px one line stands between the header and a saved run's field, and names the result, in ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openRun(browser, { size: PHONE, look, touch: true, at: 'watchTurn=3' });
    try {
      const run = page.getByRole('region', { name: 'Run', exact: true });
      const sentence = run.getByText(/^Watching a saved run: Aria Chen and Dietrich Voss on Mars Genesis, saved .+\. No model is called\.$/);
      const verdictLine = page.getByRole('status', { name: 'Simulation verdict' });
      const header = async () => { const box = (await page.locator('#root').getByRole('banner').boundingBox())!; return box.y + box.height; };
      const oneRow = async (where: string) => {
        const box = (await run.boundingBox())!;
        expect(Math.abs(box.y - await header()), `${where}: the line stands right under the header`).toBeLessThanOrEqual(1);
        expect(box.height, `${where}: the line is one row`).toBeLessThanOrEqual(56);
        await expect(verdictLine, `${where}: no second line`).toHaveCount(0);
      };
      /** How far down the screen a box starts, of the screen's height. */
      const startsAt = async (target: Locator) => (await target.boundingBox())!.y / PHONE.height;
      const colony = page.locator('#tabpanel-sim [data-testid="watch-grid-panel"][data-place="1"]');

      await test.step('on Watch, held on a turn before the end, the line names the run and not its result', async () => {
        await onTurn(page, 3);
        await expect(savedRunLine(page)).toHaveText('Saved run of Mars Genesis');
        await expect(sentence).toBeHidden();
        await oneRow('Watch on turn 3');
        await picture(page, `one-line-watch-turn-3-390-${look}`);
        // The colony's panel: its head (the leader's name and how many people it holds) stands over its map.
        expect(await startsAt(colony), 'the colony starts in the first 30% of the screen').toBeLessThanOrEqual(0.3);
      });

      await test.step('on Watch at the verdict the line names the result', async () => {
        await line(page).locator('[data-run-mark="end"]').click();
        await expect(savedRunLine(page)).toHaveText('Saved run: Dietrich Voss wins');
        await oneRow('Watch at the verdict');
        await picture(page, `one-line-watch-verdict-390-${look}`);
      });

      await test.step('on Visualization the one line names the result, uncut, and the field starts in the first 30%', async () => {
        const address = new URL(page.url());
        address.searchParams.set('tab', 'viz');
        await page.goto(address.href);
        const viz = page.locator('#tabpanel-viz [data-testid^="living-colony-grid-"]').filter({ visible: true }).first();
        await expect(viz).toBeVisible({ timeout: 30_000 });
        await expect(savedRunLine(page)).toHaveText('Saved run: Dietrich Voss wins', { timeout: 30_000 });
        expect(await savedRunLine(page).evaluate(key => key.scrollWidth - key.clientWidth), 'the result is not cut').toBeLessThanOrEqual(0);
        await oneRow('Visualization');
        await picture(page, `one-line-viz-390-${look}`);
        expect(await startsAt(viz), 'the field starts in the first 30% of the screen').toBeLessThanOrEqual(0.3);
      });

      await test.step('a press, or Enter, opens the whole sentence and the result in place, and a screen reader hears both with the line', async () => {
        const row = savedRunLine(page);
        await expect(row).toHaveAccessibleDescription(/^Watching a saved run: .+ No model is called\.\s*The verdict is in: Dietrich Voss wins\.\s*See it on Watch\s*\.$/);
        await row.tap();
        await expect(row).toHaveAttribute('aria-expanded', 'true');
        await expect(sentence).toBeVisible();
        // The visible words; a status region says the same once for a screen reader.
        await expect(run.locator('p').filter({ hasText: 'The verdict is in: Dietrich Voss wins.' })).toBeVisible();
        await expect(run.getByRole('status').filter({ hasText: /^The verdict is in: Dietrich Voss wins\.$/ })).toBeAttached();
        await picture(page, `one-line-viz-open-390-${look}`);
        await row.press('Enter');
        await expect(sentence).toBeHidden();
        await row.press('Enter');
        await run.getByRole('button', { name: 'See it on Watch', exact: true }).tap();
        await expect(page.locator('#watch-verdict-outcome')).toBeVisible();
        expect(new URL(page.url()).searchParams.get('tab')).toBe('sim');
      });

      await test.step('closed on Visualization, the saved-run line leaves nothing in its place, and the run actions menu brings it back with its result', async () => {
        const address = new URL(page.url());
        address.searchParams.set('tab', 'viz');
        await page.goto(address.href);
        await expect(savedRunLine(page)).toHaveText('Saved run: Dietrich Voss wins', { timeout: 30_000 });
        await run.getByRole('button', { name: 'Close replay banner', exact: true }).tap();
        await expect(run).toHaveCount(0);
        await expect(page.locator('#root p').filter({ hasText: 'The verdict is in: Dietrich Voss wins.' })).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Leave the replay', exact: true })).toHaveCount(0);
        await page.getByRole('button', { name: 'Open run actions menu', exact: true }).tap();
        await page.getByRole('menuitem', { name: 'Show the replay line', exact: true }).tap();
        await expect(savedRunLine(page)).toHaveText('Saved run: Dietrich Voss wins');
        await savedRunLine(page).tap();
        await run.getByRole('button', { name: 'See it on Watch', exact: true }).tap();
        await expect(page.locator('#watch-verdict-outcome')).toBeVisible();
      });
    } finally {
      await page.context().close();
    }
  });
}

for (const look of LOOKS) {
  test(`beside an open conversation the fields keep their width, a card stands over their end and the verdict fits, at 1440 and 1100 px in ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openRun(browser, { look, at: 'watchTurn=2', reduced: true });
    try {
      await onTurn(page, 2);
      const talk = page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Talk with the people of this run', exact: true });
      const conversation = page.locator('#tabpanel-chat');
      const widths: number[] = [];
      for (const place of [1, 2] as const) widths.push((await field(page, place).boundingBox())!.width);
      await talk.click();
      await expect(conversation).toHaveAttribute('data-chat-place', 'beside');
      for (const width of [1440, 1100]) {
        await page.setViewportSize({ width, height: 900 });
        const edge = (await conversation.boundingBox())!.x;
        await expect(page.locator('#watch-trace'), `${width} px: the trace gives its column up`).toBeHidden();
        for (const place of [1, 2] as const) {
          const box = (await field(page, place).boundingBox())!;
          if (width === 1440) expect(box.width, `field ${place} keeps its width`).toBeGreaterThanOrEqual(widths[place - 1] - 1);
          expect(box.x + box.width, `${width} px: field ${place} ends before the conversation`).toBeLessThanOrEqual(edge - 16);
          // Each colony's four figures stand whole in its width.
          const figures = page.getByTestId('watch-stage-figures').nth(place - 1);
          expect(await figures.evaluate(row => row.scrollWidth - row.clientWidth), `${width} px: colony ${place}'s figures`).toBeLessThanOrEqual(1);
        }
        await picture(page, `beside-talk-turn-2-${width}-${look}`);

        // A tool pressed on the field: its card, which the trace holds when it is on screen, stands over the fields' end.
        await marks(page, 1).first().click();
        const box = (await pinned(page).boundingBox())!;
        const second = (await field(page, 2).boundingBox())!;
        expect(box.x, `${width} px: the card stands over the second colony`).toBeGreaterThanOrEqual(second.x - 1);
        expect(box.x + box.width).toBeLessThanOrEqual(edge);
        await picture(page, `beside-talk-card-${width}-${look}`);
        await pinned(page).getByRole('button', { name: /^Close/ }).click();
        await expect(pinned(page)).toHaveCount(0);
      }

      await line(page).locator('[data-run-mark="end"]').click();
      await expect(page.locator('#watch-verdict-outcome')).toBeVisible();
      for (const width of [1100, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const edge = (await conversation.boundingBox())!.x;
        const past = await page.locator('#tabpanel-sim').getByRole('region', { name: 'Verdict', exact: true }).evaluate((verdict, x) => Array.from(verdict.querySelectorAll('*'))
          .filter(part => { const at = part.getBoundingClientRect(); return at.width > 1 && at.height > 1 && !part.closest('[data-fade-start]') && at.right > x; })
          .map(part => `${part.tagName} ${(part.textContent ?? '').slice(0, 40)}`), edge);
        expect(past, `${width} px: nothing of the verdict stands under the conversation`).toEqual([]);
        await picture(page, `beside-talk-verdict-${width}-${look}`);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(WIDE.width);
    } finally {
      await page.context().close();
    }
  });
}

const playKeys = (page: Page): Locator => page.locator('[data-watch-play-keys]');
const header = (page: Page): Locator => page.locator('#root').getByRole('banner');

/** What the focus view sets aside, each hidden. */
async function frameAside(page: Page): Promise<void> {
  await expect(header(page), 'the header stands aside').toBeHidden();
  await expect(page.getByRole('region', { name: 'Run', exact: true }), 'the saved-run line stands aside').toBeHidden();
  await expect(trace(page), 'the trace stands aside').toHaveCount(0);
  await expect(page.getByRole('contentinfo'), 'the foot stands aside').toBeHidden();
  await expect(page.getByRole('status', { name: /^Simulation status/ }), 'the run status line stands aside').toBeHidden();
  await expect(page.getByTestId('watch-stage-figures'), 'the figures stand aside').toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('watchFocus'), 'the address keeps the view').toBe('1');
}

/** The play bar's keys, each on the same row. */
async function keysOnOneRow(page: Page, names: readonly (string | RegExp)[]): Promise<void> {
  const tops: number[] = [];
  for (const name of names) {
    const key = playKeys(page).getByRole('button', { name, exact: typeof name === 'string' });
    await expect(key).toBeInViewport({ ratio: 0.99 });
    const box = (await key.boundingBox())!;
    tops.push(box.y + box.height / 2);
  }
  expect(Math.max(...tops) - Math.min(...tops), 'the keys stand on one row').toBeLessThanOrEqual(2);
}

for (const look of LOOKS) {
  test(`Focus fills the screen with the two fields and the play bar alone, at 1440 px in ${look}`, async ({ browser }) => {
    test.setTimeout(90_000);
    const page = await openRun(browser, { look });
    try {
      await playStarts(page);
      await playKeys(page).getByRole('button', { name: 'Focus', exact: true }).click();
      await frameAside(page);
      for (const place of [1, 2] as const) {
        const box = (await field(page, place).boundingBox())!;
        expect(box.height / WIDE.height, `field ${place} takes at least 85% of the window's height`).toBeGreaterThanOrEqual(0.85);
        expect(box.y, `field ${place} starts on screen`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `field ${place} ends above the bar`).toBeLessThanOrEqual((await line(page).boundingBox())!.y);
      }
      await keysOnOneRow(page, ['Back', 'Pause', 'Forward', /^Speed,/, 'Exit focus']);
      await expect(line(page)).toBeInViewport();
      await expect(page.getByRole('status').filter({ hasText: 'Focus view. Press Escape to leave.' })).toBeAttached();
      await page.mouse.move(700, 400);
      await picture(page, `focus-1440-${look}`);

      await page.keyboard.press('f');
      await expect(header(page), 'F brings the header back').toBeVisible();
      await expect(trace(page)).toBeVisible();
      await expect(playKeys(page).getByRole('button', { name: 'Focus', exact: true })).toBeVisible();
      expect(new URL(page.url()).searchParams.has('watchFocus')).toBe(false);
    } finally {
      await page.context().close();
    }
  });
}

test('Focus on a phone gives the chosen colony the screen, with the switch over it and the keys on one row, at 390 px', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openRun(browser, { size: PHONE, touch: true });
  try {
    await playStarts(page);
    await playKeys(page).getByRole('button', { name: 'Focus', exact: true }).tap();
    await frameAside(page);
    const box = (await field(page, 1).boundingBox())!;
    expect(box.height / PHONE.height, 'the field takes at least 75% of the window\'s height').toBeGreaterThanOrEqual(0.75);
    await expect(page.locator('#tabpanel-sim').getByRole('tablist', { name: 'Shown colony' })).toBeInViewport();
    await keysOnOneRow(page, ['Back', 'Pause', 'Forward', /^Speed,/, 'Exit focus']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
    await picture(page, 'focus-390-dark');
    await playKeys(page).getByRole('button', { name: 'Exit focus', exact: true }).tap();
    await expect(header(page)).toBeVisible();
  } finally {
    await page.context().close();
  }
});

for (const [size, name] of [[PHONE, '390 px'], [WIDE, '1440 px in focus']] as const) {
  test(`the speed menu stands over the fields, and a press on 2x sets the pace, at ${name}`, async ({ browser }) => {
    test.setTimeout(60_000);
    const page = await openRun(browser, { size, touch: size === PHONE });
    try {
      await playStarts(page);
      if (size === WIDE) await playKeys(page).getByRole('button', { name: 'Focus', exact: true }).click();
      await playKeys(page).getByRole('button', { name: /^Speed,/ }).click();
      const two = page.getByRole('menu', { name: 'Pace of the turns that have arrived' }).getByRole('menuitemradio', { name: '2x', exact: true });
      await expect(two).toBeInViewport({ ratio: 0.99 });
      // What a press at the middle of 2x reaches: the item itself, never a person or a mark on the field under the menu.
      expect(await two.evaluate(item => {
        const box = item.getBoundingClientRect();
        return item.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      }), 'nothing on the field stands over the menu').toBe(true);
      await two.click({ timeout: 10_000 });
      await expect(playKeys(page).getByRole('button', { name: 'Speed, 2x', exact: true })).toBeVisible();
    } finally {
      await page.context().close();
    }
  });
}

test('at the verdict the focus view keeps both fields whole, side by side, at 1440 px', async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openRun(browser, { at: 'watchTurn=end' });
  try {
    await expect(page.locator('#watch-verdict-outcome')).toBeVisible();
    await page.keyboard.press('f');
    await frameAside(page);
    const [a, b] = [(await field(page, 1).boundingBox())!, (await field(page, 2).boundingBox())!];
    expect(Math.abs(a.y - b.y), 'the fields stand side by side').toBeLessThanOrEqual(1);
    expect(b.x, 'the second field stands beside the first').toBeGreaterThanOrEqual(a.x + a.width);
    for (const box of [a, b]) {
      expect(box.height / WIDE.height, 'each takes at least 85% of the window\'s height').toBeGreaterThanOrEqual(0.85);
      expect(box.y + box.height, 'each ends above the bar').toBeLessThanOrEqual((await line(page).boundingBox())!.y);
    }
    await page.keyboard.press('Escape');
    await expect(page.locator('#watch-verdict-outcome'), 'the verdict is back').toBeVisible();
  } finally {
    await page.context().close();
  }
});

test('leaving focus brings the reader back to where they were reading, and F from a key that stood aside lands on Exit focus', async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openRun(browser, { at: 'watchTurn=2' });
  try {
    const body = page.locator('#tabpanel-sim [data-watch-body]');
    await body.evaluate(element => { element.scrollTop = element.scrollHeight; });
    const place = await body.evaluate(element => element.scrollTop);
    expect(place, 'Watch scrolls at 1440 px').toBeGreaterThan(50);
    const look = header(page).getByRole('button', { name: /^Switch to the (light|dark) look$/ });
    await look.focus();
    await page.keyboard.press('f');
    await frameAside(page);
    await expect(playKeys(page).getByRole('button', { name: 'Exit focus', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(header(page)).toBeVisible();
    await expect.poll(() => body.evaluate(element => element.scrollTop), { message: 'the same place on the page' }).toBe(place);
  } finally {
    await page.context().close();
  }
});

test('in focus 2x and 4x hold a turn for a half and a quarter of 1x, and Escape leaves at the same turn and speed', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openRun(browser, { at: 'watchTurn=1' });
  try {
    await playKeys(page).getByRole('button', { name: 'Focus', exact: true }).click();
    await frameAside(page);
    // The page's own clock at each change of the turn on screen.
    await page.evaluate(() => {
      const changes: Array<{ at: number; text: string }> = [];
      (window as unknown as { turnChanges: typeof changes }).turnChanges = changes;
      const slider = document.querySelector('#tabpanel-sim [role="slider"]')!;
      new MutationObserver(() => changes.push({ at: performance.now(), text: slider.getAttribute('aria-valuetext') ?? '' }))
        .observe(slider, { attributes: true, attributeFilter: ['aria-valuetext'] });
    });
    const changes = () => page.evaluate(() => (window as unknown as { turnChanges: Array<{ at: number; text: string }> }).turnChanges);
    const choose = async (speed: string) => {
      await playKeys(page).getByRole('button', { name: /^Speed,/ }).click();
      await page.getByRole('menu', { name: 'Pace of the turns that have arrived' }).getByRole('menuitemradio', { name: speed, exact: true }).click({ timeout: 10_000 });
      await expect(playKeys(page).getByRole('button', { name: `Speed, ${speed}`, exact: true })).toBeVisible();
    };
    await choose('2x');
    await playKeys(page).getByRole('button', { name: 'Play', exact: true }).click();
    await onTurn(page, 3);
    const atTwo = await changes();
    const half = atTwo.at(-1)!.at - atTwo.find(one => one.text.startsWith('Turn 2 '))!.at;
    expect(half, `at 2x turn 2 holds half of 1x's ${TURN_HOLD_MS} ms`).toBeGreaterThan(TURN_HOLD_MS / 2 * 0.8);
    expect(half).toBeLessThan(TURN_HOLD_MS / 2 * 1.25);
    await choose('4x');
    await onTurn(page, 5);
    const atFour = await changes();
    const quarter = atFour.at(-1)!.at - atFour.find(one => one.text.startsWith('Turn 4 '))!.at;
    expect(quarter, `at 4x turn 4 holds a quarter of 1x's ${TURN_HOLD_MS} ms`).toBeGreaterThan(TURN_HOLD_MS / 4 * 0.8);
    expect(quarter).toBeLessThan(TURN_HOLD_MS / 4 * 1.3);
    await playKeys(page).getByRole('button', { name: 'Pause', exact: true }).click();
    const held = await line(page).getAttribute('aria-valuetext');
    await page.keyboard.press('Escape');
    await expect(header(page), 'Escape brings the header back').toBeVisible();
    await expect(line(page)).toHaveAttribute('aria-valuetext', held!);
    await expect(playKeys(page).getByRole('button', { name: 'Speed, 4x', exact: true })).toBeVisible();
    expect(new URL(page.url()).searchParams.has('watchFocus')).toBe(false);
  } finally {
    await page.context().close();
  }
});

test('a tap where the faded bar stands brings it back and presses none of its keys, and the next tap does', async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openRun(browser, { size: PHONE, touch: true, at: 'watchTurn=2&watchFocus=1' });
  try {
    await frameAside(page);
    const bar = page.locator('[data-run-bar]');
    const opacity = () => bar.evaluate(element => Number(getComputedStyle(element).opacity));
    const exit = playKeys(page).getByRole('button', { name: 'Exit focus', exact: true });
    const key = (await exit.boundingBox())!;
    const tap = () => page.touchscreen.tap(key.x + key.width / 2, key.y + key.height / 2);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect.poll(opacity, { message: 'the bar fades after 3 s with no touch', timeout: 10_000 }).toBe(0);
    await tap();
    await expect.poll(opacity, { message: 'the tap brings the bar back' }).toBe(1);
    await page.waitForTimeout(700);
    await expect(header(page), 'the tap that woke the bar left nothing').toBeHidden();
    await onTurn(page, 2);
    await tap();
    await expect(header(page), 'the next tap presses Exit focus').toBeVisible();
  } finally {
    await page.context().close();
  }
});

for (const reduced of [false, true]) {
  test(`in focus the bar ${reduced ? 'stays under reduced motion' : 'fades after 3 s with no move, and a move brings it back'}`, async ({ browser }) => {
    test.setTimeout(60_000);
    const page = await openRun(browser, { reduced });
    try {
      await playKeys(page).getByRole('button', { name: 'Focus', exact: true }).click();
      await frameAside(page);
      // Focus held in the bar keeps it: the reader here has moved on.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      const bar = page.locator('[data-run-bar]');
      const opacity = () => bar.evaluate(element => Number(getComputedStyle(element).opacity));
      expect(await opacity()).toBe(1);
      await page.waitForTimeout(3_600);
      if (reduced) {
        expect(await opacity(), 'under reduced motion the bar stays').toBe(1);
      } else {
        await expect.poll(opacity, { message: 'the bar fades after 3 s with no move' }).toBe(0);
        await page.screenshot({ path: `${PICTURES}/focus-faded-1440-dark.png` });
        await page.mouse.move(600, 300);
        await page.mouse.move(640, 320);
        await expect.poll(opacity, { message: 'a move brings the bar back' }).toBe(1);
      }
    } finally {
      await page.context().close();
    }
  });
}

test('an address with watchFocus=1 opens Watch in focus, and Escape leaves it', async ({ browser }) => {
  test.setTimeout(60_000);
  const page = await openRun(browser, { at: 'watchTurn=2&watchFocus=1' });
  try {
    await expect(playKeys(page).getByRole('button', { name: 'Exit focus', exact: true })).toBeVisible();
    await frameAside(page);
    await onTurn(page, 2);
    await page.keyboard.press('Escape');
    await expect(header(page)).toBeVisible();
    await expect(trace(page)).toBeVisible();
    await onTurn(page, 2);
  } finally {
    await page.context().close();
  }
});

test('under reduced motion nothing moves and the trace still fills', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openRun(browser, { reduced: true });
  try {
    await onTurn(page, 2);
    const ofTurn = trace(page).locator('[data-trace-line][data-trace-turn="2"]');
    await page.waitForTimeout(1_000);
    const [tiles, few] = [await tilesOf(page), await ofTurn.count()];
    const moving = () => page.locator('#tabpanel-sim').evaluate(root => root.getAnimations({ subtree: true })
      .filter(animation => animation.playState === 'running').length);
    expect(await moving(), 'no animation runs on Watch').toBe(0);
    await page.waitForTimeout(2_500);
    expect(await tilesOf(page), 'the tiles stand still through the turn').toEqual(tiles);
    expect(await ofTurn.count(), 'lines keep coming').toBeGreaterThan(few);
    expect(await moving(), 'no line slides in').toBe(0);
    await picture(page, 'reduced-motion-1440-dark');
    await onTurn(page, 3);
    await page.waitForTimeout(500);
    expect((await tilesOf(page))[0], 'the next turn draws its own tiles').not.toBe(tiles[0]);
  } finally {
    await page.context().close();
  }
});

/** The small fields of a larger run, each colony's own place in the grid. */
const smallFields = (page: Page): Locator => page.getByTestId('watch-grid-track').locator('[aria-label^="Living swarm grid for actor "]');
/** The figures the small fields show, in the grid's order. */
const shownFigures = (page: Page): Promise<number[]> => page.getByTestId('watch-grid-track').locator('[data-cohort-key]')
  .evaluateAll(keys => keys.map(key => Number(/([\d.]+)%?$/.exec(key.textContent ?? '')?.[1])));

for (const look of LOOKS) {
  test(`24 leaders stand as small neutral fields beside the chosen one, at 1440 px in ${look}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await openRun(browser, { run: 'leaders24', look, at: '' });
    try {
      await expect(smallFields(page)).toHaveCount(24, { timeout: 30_000 });
      await expect(line(page)).toHaveAttribute('aria-valuetext', 'Turn 3 of 3 on screen');
      await page.waitForTimeout(1_500);
      await picture(page, `leaders-24-1440-${look}`);

      await test.step('the grid, the chosen field and the trace end above the fold, inside the header', async () => {
        for (const part of [page.getByTestId('watch-grid-track'), field(page, 1), trace(page)]) {
          const box = (await part.boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(WIDE.height);
          expect(box.x).toBeGreaterThanOrEqual(120 - 1);
          expect(box.x + box.width).toBeLessThanOrEqual(1320 + 1);
        }
      });

      await test.step('the chosen field changes within a second, and each small one shows a figure the grid sorts by', async () => {
        const before = await tilesOf(page);
        await page.waitForTimeout(1_000);
        expect((await tilesOf(page))[0]).not.toBe(before[0]);
        const high = await shownFigures(page);
        expect(high).toHaveLength(24);
        expect(high, 'the highest morale stands first').toEqual([...high].sort((a, b) => b - a));
        await page.getByRole('button', { name: /^Highest first/ }).click();
        const low = await shownFigures(page);
        expect(low, 'the lowest morale stands first').toEqual([...low].sort((a, b) => a - b));
        await page.getByLabel('Show', { exact: true }).selectOption({ label: 'Population' });
        const people = await shownFigures(page);
        expect(people).toEqual([...people].sort((a, b) => a - b));
      });

      await test.step('a press on a small field opens that leader, with its own trace and cards', async () => {
        await page.getByTestId('watch-grid-track').getByRole('button', { name: /^Leader 12\b/ }).click();
        const panel = page.locator('#tabpanel-sim [data-testid="watch-grid-panel"][data-place="1"]');
        await expect(panel.getByRole('button', { name: 'Leader 12', exact: true })).toBeVisible();
        await expect(lines(page).first()).toContainText('Leader 12');
        await expect(lines(page).filter({ hasText: 'Aria Chen' })).toHaveCount(0);
        const mark = marks(page, 1).and(page.locator('[data-kind="tool"]')).first();
        await mark.hover();
        await expect(card(page)).toContainText(/Judge approved/);
        await mark.click();
        await expect(pinned(page)).toContainText('Inputs');
        expect(new URL(page.url()).searchParams.get('watchPin')).toMatch(/^tool:12:/);
        await page.keyboard.press('Escape');
      });

      await test.step('a second leader stands beside the first, in the teal', async () => {
        const cell = smallFields(page).filter({ hasText: 'Dietrich Voss' });
        await cell.hover();
        await cell.getByRole('button', { name: 'Set Dietrich Voss beside the chosen leader' }).click();
        await expect(page.locator('#tabpanel-sim [data-testid="watch-grid-panel"]')).toHaveCount(2);
        await expect(cell).toHaveAttribute('data-tone', 'b');
        await expect(lines(page).filter({ hasText: 'Dietrich Voss' }).first()).toBeAttached();
        await page.mouse.move(2, 2);
        await page.locator('#tabpanel-sim [data-watch-body]').evaluate(body => { body.scrollTop = 0; });
        await picture(page, `leaders-24-beside-1440-${look}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(WIDE.width);
      });

      await test.step('the run plays from its first turn', async () => {
        await page.locator('[data-watch-play-keys]').getByRole('button', { name: 'Play', exact: true }).click();
        await expect(line(page)).toHaveAttribute('aria-valuetext', 'Turn 1 of 3 on screen');
        await expect(line(page)).toHaveAttribute('aria-valuetext', 'Turn 2 of 3 on screen', { timeout: 10_000 });
        await expect(page).not.toHaveURL(/[?&]watch(Turn|Play)=/);
      });
    } finally {
      await page.context().close();
    }
  });
}

test('at 390 px the 24 fields are a strip over the chosen one, and a touch chooses another', async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openRun(browser, { run: 'leaders24', size: PHONE, touch: true, at: '' });
  try {
    await expect(smallFields(page)).toHaveCount(24, { timeout: 30_000 });
    await page.waitForTimeout(1_000);
    await picture(page, 'leaders-24-390-dark');
    await page.getByTestId('watch-grid-track').locator('[data-cohort-key]').nth(1).tap();
    await expect(page.getByTestId('watch-grid-track').locator('[data-cohort-key]').nth(1)).toHaveAttribute('aria-pressed', 'true');
    const mark = marks(page, 1).first();
    await mark.scrollIntoViewIfNeeded();
    await mark.tap();
    await expect(pinned(page)).toBeVisible();
    await pinned(page).getByRole('button', { name: /^Close/ }).tap();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  } finally {
    await page.context().close();
  }
});

test('300 leaders each have a place, only the fields in view are drawn, and one is found by name', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await openRun(browser, { run: 'leaders300', at: '' });
  try {
    await expect(smallFields(page)).toHaveCount(300, { timeout: 120_000 });
    await page.waitForTimeout(2_000);
    const drawn = () => page.getByTestId('watch-grid-track').locator('canvas').count();
    expect(await drawn(), 'a window of the 300 fields is drawn').toBeLessThan(60);
    await picture(page, 'leaders-300-1440-dark');
    await smallFields(page).last().scrollIntoViewIfNeeded();
    await expect.poll(() => smallFields(page).last().locator('canvas').count()).toBe(1);
    expect(await drawn(), 'the fields left behind are put away').toBeLessThan(60);
    await page.getByRole('searchbox', { name: 'Find a leader' }).fill('Leader 217');
    await expect(smallFields(page)).toHaveCount(1);
    await page.getByTestId('watch-grid-track').getByRole('button', { name: /^Leader 217\b/ }).click();
    await expect(lines(page).first()).toContainText('Leader 217');
  } finally {
    await page.context().close();
  }
});
