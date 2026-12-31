/**
 * Stored data, at the foot of Settings: a row for the runs this browser
 * keeps, one for the run on screen and, on a server that takes admin writes,
 * one for its admin token and, with a token saved, one for the server's own
 * data (admin-token-field.spec.ts holds what the token and the deletion do
 * against a real admin server).
 *
 * What it holds the rows to:
 * - Each says how much there is, and what it says when there is nothing, when
 *   the browser is out of room and when it keeps nothing for the site.
 * - A Clear asks in its own row, never in a dialog: the focus stands on the
 *   answer that keeps, Escape gives that answer, and the button that asked
 *   has the focus again. Nothing is sent or cleared before the answer.
 * - Clearing the kept runs leaves the run on screen, and clearing the run on
 *   screen leaves the kept ones. The latter asks the server once, says when it
 *   did not answer, and asks again on Try again or once the browser is online.
 * - At 320, 390, 600, 768, 1,100 and 1,440 px in both looks every word is
 *   15 px or more at 7 to 1 or better, each target is 44 px tall, nothing
 *   scrolls sideways, and the automated WCAG 2.2 A and AA check finds nothing.
 *
 * Runs on the hosted demo's server (port 3470), whose answer on admin writes
 * a test lays over. The run on screen is a feed the spec writes, and /clear is
 * answered here; no request reaches a model.
 */
import { expect, test, type Page } from '@playwright/test';
import { withoutBootAnswers } from '../support/boot-answers.js';
import { axeFindings, measureReadability, rowsOnOneRow } from '../support/first-screen-measure.js';
import { openTab, SERVERS } from '../support/frame.js';
import { frameCount, openHeldFeed } from '../support/held-feed.js';
import { keptRows } from '../support/library.js';
import { measureTargets, settle } from '../support/readability.js';
import { frame, sim } from '../support/run-frames.js';
import {
  answerConsent, clearKeptButton, clearRunButton, clearRunOnScreen, deleteServerButton, keyGroup, modelGroup, openTokenButton, searchGroup, SETTINGS_SCREEN,
  storedGroup, storedLine, storedNote, storedRow,
} from '../support/settings.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the fixture servers.');
test.use({ baseURL: SERVERS.demo, locale: 'en-US' });

const LOOKS = ['light', 'dark'] as const;
type Look = (typeof LOOKS)[number];
const WIDTHS = [320, 390, 600, 768, 1100, 1440] as const;
const sizeAt = (width: number) => ({ width, height: width < 1100 ? 844 : 900 });
const RING = 'paracosm-local-history-v2';
const GROUP = '[data-testid="settings-stored-data"]';
const NONE_KEPT = 'None yet. The last 5 runs you finish are kept here.';
const NOTHING_ON_SCREEN = 'Nothing on screen. Clear also lets go of a run our server holds for you.';
const OUT_OF_ROOM = 'This browser is out of room, so your last run was not kept.';
const OLDEST_GOES = 'The oldest goes when you finish another.';

const LEADERS = ['Aria Chen', 'Dietrich Voss'];
/** A pair in its third turn of six, or played to its end, as the feed plays it back. */
function runFrames({ ended }: { ended: boolean }): string[] {
  return [
    frame('connected', {}),
    frame('active_scenario', { id: 'mars-genesis', name: 'Mars Genesis', runKey: 'stored-data-run', forkedFrom: null, payer: 'own', leaders: 2, turns: 6, seed: 950 }),
    frame('status', { phase: 'parallel', maxTurns: 6, actors: LEADERS.map(name => ({ name, archetype: 'The Engineer' })) }),
    ...Array.from({ length: ended ? 6 : 3 }, (_, at) => at + 1).flatMap(turn => LEADERS.flatMap(name => [
      sim(name, 'turn_start', { turn, time: 2035 + turn, title: 'Landfall' }),
      ...(ended || turn < 3 ? [sim(name, 'turn_done', { turn, time: 2035 + turn, metrics: { population: 30, morale: 0.8 } })] : []),
    ])),
    ...(ended ? [frame('complete', { timestamp: '2026-12-24T12:00:00.000Z' })] : []),
    frame('replay_done', {}),
  ];
}

interface Opened {
  look?: Look;
  width?: number;
  /** How many runs this browser keeps already. */
  kept?: number;
  /** The run the feed plays: in its third turn, or ended. */
  run?: 'playing' | 'ended';
  /** The server takes admin writes, and the token this browser holds for it. */
  admin?: boolean;
  token?: string;
  /** The browser refuses every write of the ring until the test lets it. */
  full?: boolean;
}

const feeds: Array<Awaited<ReturnType<typeof openHeldFeed>>> = [];
test.afterEach(() => { for (const feed of feeds.splice(0)) feed.close(); });

async function openStored(page: Page, { look = 'dark', width = 1440, kept = 0, run, admin = false, token, full = false }: Opened = {}): Promise<void> {
  await page.setViewportSize(sizeAt(width));
  await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
  await page.addInitScript(saved => {
    localStorage.setItem('paracosm-theme', saved.look);
    // Once a tab: what the test clears stays cleared through a reload.
    if (!sessionStorage.getItem('stored-fixture')) {
      sessionStorage.setItem('stored-fixture', '1');
      if (saved.token) localStorage.setItem('paracosm:adminToken', saved.token);
      if (saved.kept > 0) {
        localStorage.setItem(saved.ring, JSON.stringify(Array.from({ length: saved.kept }, (_, at) => ({
          id: at + 1, createdAt: '2026-12-20T12:00:00.000Z', scenarioShortName: 'mars', results: ['x'.repeat(300_000)], verdict: null, events: [],
          summary: { actorNames: ['Aria Chen', 'Dietrich Voss'], turnCount: 6, eventCount: 0 },
        }))));
      }
      if (saved.full) sessionStorage.setItem('stored-full', '1');
    }
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === saved.ring && sessionStorage.getItem('stored-full')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      setItem.call(this, key, value);
    };
  }, { look, kept, token, full, ring: RING });
  if (admin) {
    await withoutBootAnswers(page);
    await page.route('**/admin-config', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json() as object, adminWrite: true } });
    });
  }
  if (run) feeds.push(await openHeldFeed(page, runFrames({ ended: run === 'ended' })));
  await page.goto('/sim?tab=settings');
  await answerConsent(page);
  await expect(storedGroup(page)).toBeVisible();
  if (run) await expect.poll(() => frameCount(page, 'replay_done')).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** Answers every POST /clear here as `answer` says at the time, and lists the run each named, null for none. */
async function answerClears(page: Page, answer: () => 'let go' | 'nothing'): Promise<Array<string | null>> {
  const asked: Array<string | null> = [];
  await page.route('**/clear', route => {
    const body = route.request().postData();
    asked.push(body ? (JSON.parse(body) as { runKey: string }).runKey : null);
    return answer() === 'let go' ? route.fulfill({ status: 200, json: { cleared: true } }) : route.abort();
  });
  return asked;
}

/** The dialogs a page opened, each dismissed: none is ever expected. */
function watchDialogs(page: Page): string[] {
  const opened: string[] = [];
  page.on('dialog', dialog => { opened.push(dialog.message()); void dialog.dismiss(); });
  return opened;
}

const keptInStorage = (page: Page) => page.evaluate(ring => (JSON.parse(localStorage.getItem(ring) ?? '[]') as unknown[]).length, RING);

for (const [width, look] of [[390, 'light'], [1440, 'dark']] as const) {
  test(`the runs kept are counted, asked about by keyboard and cleared, and the run on screen stays, ${width} px, ${look}`, async ({ page }) => {
    const dialogs = watchDialogs(page);
    await openStored(page, { width, look, kept: 5, run: 'playing' });
    const cleared = await answerClears(page, () => 'let go');
    const row = storedRow(page, 'runs');
    await expect(storedLine(page, 'runs')).toHaveText('5 of 5 · 1.4 MB');
    await expect(row.getByText(OLDEST_GOES, { exact: true })).toBeVisible();
    await expect(row).toHaveAccessibleDescription('5 of 5 · 1.4 MB');

    const question = row.getByRole('group', { name: 'Clear the 5 runs kept in this browser? Runs saved on our server stay in Library.', exact: true });
    await clearKeptButton(page).focus();
    for (const keep of ['Escape', 'Enter']) {
      await page.keyboard.press('Enter');
      await expect(question).toBeVisible();
      await expect(row.getByRole('button', { name: 'Keep them', exact: true })).toBeFocused();
      await page.keyboard.press(keep);
      await expect(question).toHaveCount(0);
      await expect(clearKeptButton(page)).toBeFocused();
    }
    expect(await keptInStorage(page), 'nothing goes before the answer').toBe(5);

    await page.keyboard.press('Enter');
    await expect(row.getByRole('button', { name: 'Keep them', exact: true })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(row.getByRole('button', { name: 'Clear 5 runs', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(storedLine(page, 'runs')).toHaveText(NONE_KEPT);
    await expect(storedNote(page, 'runs')).toHaveText('Cleared.');
    await expect(row.getByRole('button')).toHaveCount(0);
    await expect(row.getByRole('heading')).toBeFocused();
    expect(await keptInStorage(page)).toBe(0);
    // The run on screen plays on, and the server was asked nothing.
    await expect(storedLine(page, 'run-on-screen')).toHaveText('Mars Genesis, turn 3 of 6');
    expect(cleared).toEqual([]);
    expect(dialogs).toEqual([]);

    await openTab(page, 'library');
    await expect(page.locator('#tabpanel-library')).toBeVisible();
    await expect(keptRows(page)).toHaveCount(0);
  });
}

test('a run that ended is kept and counted, and one run is asked about as one', async ({ page }) => {
  await openStored(page, { run: 'ended' });
  await expect(storedLine(page, 'runs')).toHaveText(/^1 of 5 · \d+ (?:B|KB)$/);
  await expect(storedLine(page, 'run-on-screen')).toHaveText('Mars Genesis, turn 6 of 6');
  await expect(storedRow(page, 'runs').getByText(OLDEST_GOES)).toHaveCount(0);
  await clearKeptButton(page).click();
  const row = storedRow(page, 'runs');
  await expect(row.getByRole('group', { name: 'Clear the run kept in this browser? Runs saved on our server stay in Library.', exact: true })).toBeVisible();
  await expect(row.getByRole('button')).toHaveText(['Clear 1 run', 'Keep it']);
  await row.getByRole('button', { name: 'Keep it', exact: true }).click();

  await row.getByRole('link', { name: 'Open Library', exact: true }).click();
  await expect(page).toHaveURL(/[?&]tab=library/);
  await expect(keptRows(page)).toHaveCount(1);
});

test('Clear on the run on screen asks first, empties the page, and asks the server once', async ({ page }) => {
  const dialogs = watchDialogs(page);
  await openStored(page, { kept: 2, run: 'playing' });
  const cleared = await answerClears(page, () => 'let go');
  const row = storedRow(page, 'run-on-screen');
  await expect(storedLine(page, 'run-on-screen')).toHaveText('Mars Genesis, turn 3 of 6');
  const question = row.getByRole('group', { name: 'Clear the run on screen? A run that is playing stops. A finished run stays in Library.', exact: true });
  for (const keep of [() => page.keyboard.press('Escape'), () => row.getByRole('button', { name: 'Keep it', exact: true }).click()]) {
    await clearRunButton(page).click();
    await expect(question).toBeVisible();
    await expect(row.getByRole('button', { name: 'Keep it', exact: true })).toBeFocused();
    await keep();
    await expect(clearRunButton(page)).toBeFocused();
  }
  await expect(storedLine(page, 'run-on-screen')).toHaveText('Mars Genesis, turn 3 of 6');
  expect(cleared).toEqual([]);

  feeds.at(-1)!.replay(frame('connected', {}), frame('replay_done', {}));
  await clearRunOnScreen(page);
  await expect(storedLine(page, 'run-on-screen')).toHaveText(NOTHING_ON_SCREEN);
  await expect(storedNote(page, 'run-on-screen')).toHaveText('Cleared.');
  await expect(clearRunButton(page)).toBeFocused();
  expect(cleared).toEqual(['stored-data-run']);
  // The tab stays where it was, and the runs kept stay kept.
  await expect(page).toHaveURL(/[?&]tab=settings/);
  await expect(storedLine(page, 'runs')).toHaveText(/^2 of 5 · /);
  expect(dialogs).toEqual([]);
});

test('a server that does not answer a Clear is said so, and is asked again on Try again and once the browser is online', async ({ page, context }) => {
  await openStored(page, { run: 'playing' });
  let answer: 'let go' | 'nothing' = 'nothing';
  const cleared = await answerClears(page, () => answer);
  feeds.at(-1)!.replay(frame('connected', {}), frame('replay_done', {}));
  const note = storedNote(page, 'run-on-screen');
  await clearRunOnScreen(page);
  await expect(note).toContainText('Cleared here. The server did not answer.');
  await expect(storedLine(page, 'run-on-screen')).toHaveText(NOTHING_ON_SCREEN);
  answer = 'let go';
  await note.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(note).toHaveText('Cleared.');
  await expect(clearRunButton(page)).toBeFocused();
  expect(cleared, 'the same run is named again').toEqual(['stored-data-run', 'stored-data-run']);

  answer = 'nothing';
  await context.setOffline(true);
  await clearRunOnScreen(page);
  await expect(note).toHaveText('Cleared here. The server lets go of it when you are back online.');
  answer = 'let go';
  await context.setOffline(false);
  await expect(note).toHaveText('Cleared.');
  // Nothing was on screen, so the last two named no run: the server lets go of the one it holds for this visitor.
  expect(cleared.slice(2)).toEqual([null, null]);
});

test('a browser out of room says the last run was not kept, through a reload too, until Clear makes room', async ({ page }) => {
  await openStored(page, { look: 'light', kept: 5, run: 'ended', full: true });
  const row = storedRow(page, 'runs');
  const said = row.getByText(OUT_OF_ROOM, { exact: true });
  await expect(said).toBeVisible();
  // The five the storage holds are counted, not the one it refused.
  await expect(storedLine(page, 'runs')).toHaveText('5 of 5 · 1.4 MB');
  await expect(row.getByText(OLDEST_GOES)).toHaveCount(0);
  await page.reload();
  await expect(said).toBeVisible();

  // Clear makes the room a write is refused for.
  await clearKeptButton(page).click();
  await row.getByRole('button', { name: 'Clear 5 runs', exact: true }).click();
  await expect(storedLine(page, 'runs')).toHaveText(NONE_KEPT);
  await expect(said).toHaveCount(0);
});

test('a browser that blocks storage says it keeps nothing, and the run on screen clears all the same', async ({ page }) => {
  await page.setViewportSize(sizeAt(390));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
    });
  });
  await page.goto('/sim?tab=settings');
  await answerConsent(page);
  await expect(storedLine(page, 'runs')).toHaveText('This browser keeps nothing for this site.');
  await expect(clearKeptButton(page)).toHaveCount(0);
  const cleared = await answerClears(page, () => 'let go');
  await clearRunOnScreen(page);
  await expect(storedNote(page, 'run-on-screen')).toHaveText('Cleared.');
  expect(cleared).toHaveLength(1);
});

test('the admin token is one quiet row, drawn only where the server takes admin writes, and its deletion waits for a connection', async ({ page, context }) => {
  await openStored(page, { width: 390 });
  await expect(storedLine(page, 'run-on-screen')).toHaveText(NOTHING_ON_SCREEN);
  await expect(storedRow(page, 'admin-token')).toHaveCount(0);

  await openStored(page, { width: 390, admin: true });
  await expect(storedLine(page, 'admin-token')).toHaveText('None saved. For the person who runs this server.');
  await expect(storedGroup(page).getByRole('heading', { level: 3 })).toHaveText(['Runs kept in this browser', 'The run on screen', 'Admin token']);
  await expect(openTokenButton(page)).toHaveText('Add admin token');
  await expect(storedGroup(page)).not.toContainText('ADMIN_TOKEN');

  await page.evaluate(() => localStorage.setItem('paracosm:adminToken', 'a-made-up-token'));
  await page.reload();
  await expect(storedLine(page, 'admin-token')).toHaveText('Saved in this browser. It is not shown back.');
  await expect(deleteServerButton(page)).toBeVisible();
  await context.setOffline(true);
  await expect(storedLine(page, 'server-data')).toHaveText('You are offline.');
  await expect(deleteServerButton(page)).toHaveAttribute('aria-disabled', 'true');
  await deleteServerButton(page).click({ force: true });
  await expect(storedRow(page, 'server-data').getByRole('button', { name: 'Keep it all', exact: true })).toHaveCount(0);
  await context.setOffline(false);
  await expect(storedLine(page, 'server-data')).toHaveText('Every visitor’s runs, saved replays and files.');
});

/* The rows at each width, in both looks. */

const STATES: ReadonlyArray<{ name: string; open: Opened; then?: (page: Page) => Promise<void> }> = [
  { name: 'visitor', open: { kept: 5, run: 'playing', admin: true } },
  { name: 'operator', open: { kept: 5, run: 'ended', admin: true, token: 'a-made-up-token', full: true } },
  { name: 'asking', open: { kept: 5, run: 'playing', admin: true, token: 'a-made-up-token' }, then: async page => {
    await clearKeptButton(page).click();
    await clearRunButton(page).click();
    await openTokenButton(page).click();
    await deleteServerButton(page).click();
  } },
];

for (const look of LOOKS) {
  for (const { name, open, then } of STATES) {
    test(`Stored data reads at every width in the ${look} look, ${name}`, async ({ page }) => {
      test.setTimeout(120_000);
      await openStored(page, { ...open, look });
      if (open.token) await expect(deleteServerButton(page)).toBeVisible();
      await then?.(page);
      const group = storedGroup(page);
      for (const width of WIDTHS) {
        await test.step(`${width} px`, async () => {
          await page.setViewportSize(sizeAt(width));
          await settle(group);
          expect.soft(await measureReadability(page, GROUP), `${width} px: words, glyphs and edges`).toEqual([]);
          expect.soft(await rowsOnOneRow(page), `${width} px: rows of keys`).toEqual([]);
          const sideways = await page.locator(SETTINGS_SCREEN).evaluate(el => Math.max(
            el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ));
          expect.soft(sideways, `${width} px: no sideways scroll`).toBeLessThanOrEqual(1);
          const small = (await measureTargets(page, group)).filter(target => target.height < 44);
          expect.soft(small.map(target => `${target.label}: ${target.height}`), `${width} px: 44 px targets`).toEqual([]);

          // On a desktop the rows stand under the keys, beside the models; on one column they are the last part.
          const [at, keys, models, search] = (await Promise.all([group, keyGroup(page), modelGroup(page), searchGroup(page)].map(part => part.boundingBox()))).map(box => box!);
          expect.soft(Math.abs(at.x - keys.x), `${width} px: at the keys' edge`).toBeLessThanOrEqual(1);
          expect.soft(at.y, `${width} px: under the keys`).toBeGreaterThanOrEqual(keys.y + keys.height);
          if (width >= 1100) expect.soft(models.x, `${width} px: beside the models`).toBeGreaterThan(at.x + at.width);
          else expect.soft(at.y, `${width} px: under Web search`).toBeGreaterThanOrEqual(search.y + search.height);
          if (name === 'visitor') {
            const row = storedRow(page, 'runs');
            const [line, link, clear] = (await Promise.all([storedLine(page, 'runs'), row.getByRole('link'), clearKeptButton(page)].map(part => part.boundingBox()))).map(box => box!);
            expect.soft(clear.x, `${width} px: Clear at the row's end`).toBeGreaterThan(line.x);
            if (width === 1440) expect.soft(Math.abs(link.y + link.height / 2 - clear.y - clear.height / 2), 'Open Library beside Clear').toBeLessThanOrEqual(1);
            if (width < 1100) expect.soft(link.y, `${width} px: Open Library under the amount`).toBeGreaterThanOrEqual(line.y + line.height - 1);
          }
          if (width === 390 || width === 1440) {
            expect.soft(await axeFindings(page, GROUP), `${width} px: WCAG 2.2 A and AA`).toEqual([]);
            await group.evaluate(el => el.scrollIntoView({ block: 'center' }));
            await page.screenshot({ path: `test-pictures/settings-screen/stored-${name}-${width}-${look}.png`, animations: 'disabled' });
          }
        });
      }
    });
  }
}
