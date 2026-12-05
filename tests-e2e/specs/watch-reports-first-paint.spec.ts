/**
 * Watch and Reports draw the current state from their first paint: the run
 * the page shows, the saved run it replays, or the empty state when it holds
 * none. No page of another run, and no empty state before a run, paints
 * first and is then replaced.
 *
 * The server is the real one over HTTP (tests-e2e/support/shared-run-server.ts):
 * one finished Mars Genesis pair run of Aria Chen and Dietrich Voss is stored
 * as a session, and no visitor holds a live run there.
 *
 * A MutationObserver the page runs before its own scripts records every state
 * the tab's panel takes from the document's start. Each state is sorted as the
 * tab's loading shapes (or a panel with nothing in it yet), the empty state,
 * or a run's page, and the test reads the list once the page has settled.
 *
 * - A fresh browser, a browser that has watched the saved run, and a browser
 *   that launched a run earlier (the leaders its last launch stored) open
 *   /sim?tab=sim and /sim?tab=reports: every state is the loading shapes or
 *   the empty state, and none names a leader of another run.
 * - The saved run's replay opened on Reports and on Watch, in a browser that
 *   also stored a launch's leaders: no state shows the empty state before
 *   the run or names the stored leaders.
 */
import { test, expect, type BrowserContext, type Page } from '@playwright/test';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored run lives on a local server of its own.');

const SERVER = 'http://127.0.0.1:3462';
const PICTURES = 'test-pictures/watch-first-paint';
/** The heading of each tab's empty state (src/dashboard/src/components/layout/frameWords.ts). */
const EMPTY = { sim: 'No run yet.', reports: 'No report yet.' } as const;
/** The saved run's leaders. */
const SAVED_LEADERS = /Aria Chen|Dietrich Voss/;
/** The leaders a browser stored at its last launch, of a run the server no longer holds. */
const LAUNCHED = [
  { name: 'Ines Okafor', archetype: 'The Engineer' },
  { name: 'Tomas Reyes', archetype: 'The Medic' },
];
/** The key the Run tab stores its last launch's leaders under (src/dashboard/src/hooks/useLastLaunchConfig.ts). */
const LAUNCHED_KEY = 'paracosm:activeRunActors';

test.use({ baseURL: SERVER });

interface Paint {
  /** Milliseconds since the document started. */
  at: number;
  loading: boolean;
  /** The empty state's heading, or null when the panel shows none. */
  empty: string | null;
  /** The panel's words, spaces collapsed. */
  text: string;
}
type Kind = 'loading' | 'empty' | 'run';

/** The loading shapes or a panel with nothing in it yet, the empty state, or a run's page. */
function kindOf(paint: Paint): Kind {
  if (paint.loading || paint.text === '') return 'loading';
  if (paint.empty !== null) return 'empty';
  return 'run';
}

/** Records every state of the open tab's panel from the document's start into window.__paints. */
function recordPaints(): void {
  const paints: Array<Record<string, unknown>> = [];
  (window as unknown as { __paints: typeof paints }).__paints = paints;
  let last = '';
  const record = () => {
    const panel = document.querySelector('#tabpanel-sim, #tabpanel-reports');
    if (!panel) return;
    const state = {
      loading: panel.querySelector('[data-testid="tab-loading"]') !== null,
      empty: panel.querySelector('h2[data-text="heading"]')?.textContent ?? null,
      text: (panel.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
    };
    const key = JSON.stringify(state);
    if (key === last) return;
    last = key;
    paints.push({ at: Math.round(performance.now()), ...state });
  };
  new MutationObserver(record).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
}

async function paintsOf(page: Page): Promise<Paint[]> {
  return page.evaluate(() => (window as unknown as { __paints: Paint[] }).__paints ?? []);
}

/** Waits until the panel has taken no new state for a second. */
async function settle(page: Page): Promise<Paint[]> {
  let seen = -1;
  await expect.poll(async () => {
    const count = (await paintsOf(page)).length;
    const still = count === seen;
    seen = count;
    return still;
  }, { timeout: 30_000, intervals: [1_000] }).toBe(true);
  return paintsOf(page);
}

/** Opens `path` in a new page of `context` that records its panel from the document's start. */
async function openRecorded(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript(recordPaints);
  await page.goto(path);
  return page;
}

/** The recorded states as lines a failure prints. */
function said(paints: Paint[]): string {
  return paints.map(paint => `${paint.at} ms ${kindOf(paint)}: ${paint.text.slice(0, 120)}`).join('\n');
}

/** Opens Watch and Reports in `context` and checks each paints its empty state and nothing of a run. */
async function expectEmptyFromFirstPaint(context: BrowserContext, leaders: RegExp | null, label: string): Promise<void> {
  for (const tab of ['sim', 'reports'] as const) {
    const page = await openRecorded(context, `/sim?tab=${tab}`);
    try {
      await expect(page.locator(`#tabpanel-${tab}`).getByRole('heading', { name: EMPTY[tab], exact: true })).toBeVisible({ timeout: 20_000 });
      const paints = await settle(page);
      expect(paints.length, `${label}, ${tab}: states recorded`).toBeGreaterThan(0);
      const final = paints.at(-1)!;
      expect(kindOf(final), `${label}, ${tab}: the settled state\n${said(paints)}`).toBe('empty');
      expect(paints.filter(paint => kindOf(paint) === 'run').map(paint => paint.text),
        `${label}, ${tab}: no state shows a run's page\n${said(paints)}`).toEqual([]);
      expect(paints.filter(paint => kindOf(paint) === 'empty' && paint.empty !== EMPTY[tab]).map(paint => paint.empty),
        `${label}, ${tab}: the empty state is the tab's own`).toEqual([]);
      if (leaders) {
        expect(paints.filter(paint => leaders.test(paint.text)).map(paint => paint.text),
          `${label}, ${tab}: no state names another run's leaders\n${said(paints)}`).toEqual([]);
      }
    } finally {
      await page.close();
    }
  }
}

async function savedRunId(page: Page): Promise<string> {
  const res = await page.request.get(`${SERVER}/sessions`);
  expect(res.ok()).toBe(true);
  const { sessions } = await res.json() as { sessions: Array<{ id: string }> };
  expect(sessions).toHaveLength(1);
  return sessions[0].id;
}

test('a fresh browser paints the empty Watch and Reports and nothing of a run', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER });
  try {
    await expectEmptyFromFirstPaint(context, null, 'fresh');
  } finally {
    await context.close();
  }
});

test('a browser that watched the saved run paints none of it on the next Watch and Reports', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER });
  try {
    const watching = await context.newPage();
    const id = await savedRunId(watching);
    await watching.goto(`/sim?replay=${encodeURIComponent(id)}&tab=sim`);
    await expect(watching.getByRole('status').filter({ hasText: /^Watching a saved run/i })).toBeVisible();
    await expect(watching.locator('#tabpanel-sim').getByText(SAVED_LEADERS).first()).toBeVisible({ timeout: 20_000 });
    await watching.close();

    await expectEmptyFromFirstPaint(context, SAVED_LEADERS, 'after a replay');
  } finally {
    await context.close();
  }
});

test('a browser whose last launch the server no longer holds paints none of its leaders', async ({ browser }) => {
  const context = await browser.newContext({ baseURL: SERVER });
  try {
    await context.addInitScript(([key, value]) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
    }, [LAUNCHED_KEY, JSON.stringify(LAUNCHED)] as const);
    await expectEmptyFromFirstPaint(context, /Ines Okafor|Tomas Reyes/, 'after a launch');
  } finally {
    await context.close();
  }
});

for (const tab of ['reports', 'sim'] as const) {
  test(`the saved run's replay on ${tab === 'sim' ? 'Watch' : 'Reports'} never paints the empty state or another run first`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: SERVER });
    try {
      // The browser also holds the leaders of a launch the server does not
      // hold, which the page drew before the stream answered: a run's page
      // that names them is another run's.
      await context.addInitScript(([key, value]) => {
        if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
      }, [LAUNCHED_KEY, JSON.stringify(LAUNCHED)] as const);
      const probe = await context.newPage();
      const id = await savedRunId(probe);
      await probe.close();
      const page = await openRecorded(context, `/sim?replay=${encodeURIComponent(id)}&tab=${tab}`);
      await expect(page.locator(`#tabpanel-${tab}`).getByText(SAVED_LEADERS).first()).toBeVisible({ timeout: 20_000 });
      const paints = await settle(page);
      expect(kindOf(paints.at(-1)!), `replay, ${tab}: the settled state\n${said(paints)}`).toBe('run');
      expect(paints.filter(paint => kindOf(paint) === 'empty').map(paint => paint.text),
        `replay, ${tab}: no state shows the empty state before the run\n${said(paints)}`).toEqual([]);
      expect(paints.filter(paint => /Ines Okafor|Tomas Reyes/.test(paint.text)).map(paint => paint.text),
        `replay, ${tab}: no state names another run's leaders\n${said(paints)}`).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test('pictures of the first three seconds of Watch and Reports', async ({ browser }) => {
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    for (const tab of ['sim', 'reports'] as const) {
      const context = await browser.newContext({ baseURL: SERVER, viewport: size, deviceScaleFactor: 2, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        const started = Date.now();
        void page.goto(`/sim?tab=${tab}`);
        for (let frame = 0; Date.now() - started < 3_000; frame++) {
          await page.waitForTimeout(100);
          const at = String(Date.now() - started).padStart(4, '0');
          await page.screenshot({ path: `${PICTURES}/${tab}-${size.width}-${at}ms.png` }).catch(() => undefined);
        }
        await expect(page.locator(`#tabpanel-${tab}`).getByRole('heading', { name: EMPTY[tab], exact: true })).toBeVisible({ timeout: 20_000 });
        await page.screenshot({ path: `${PICTURES}/${tab}-${size.width}-settled.png` });
      } finally {
        await context.close();
      }
    }
  }
});
