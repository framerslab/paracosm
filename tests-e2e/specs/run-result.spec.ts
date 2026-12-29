/**
 * What a run came to, at its end on Watch and at the head of its report
 * (issue #729).
 *
 * The runs are the hosted demo's example (Mars Genesis, Aria Chen against
 * Dietrich Voss, six turns) and runs made from it, as their replays stream
 * them (tests-e2e/support/run-view-server.ts).
 *
 * Pictures go to test-pictures/run-result/.
 */
import { mkdirSync } from 'node:fs';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { RUN_LABELS } from '../support/run-view.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored runs live on a local server of their own.');
test.skip(process.env.RUN_VIEW_FIXTURE !== '1', "Set RUN_VIEW_FIXTURE=1 to start the stored runs' server (playwright.config.ts).");

const SERVER = 'http://127.0.0.1:3507';
const PICTURES = 'test-pictures/run-result';
const LOOKS = ['dark', 'light'] as const;
type Look = typeof LOOKS[number];
interface Size { width: number; height: number }
const WIDE: Size = { width: 1440, height: 900 };
const PHONE: Size = { width: 390, height: 844 };
const SIZES: Size[] = [WIDE, { width: 1100, height: 800 }, { width: 768, height: 1024 }, PHONE, { width: 320, height: 640 }];

test.use({ baseURL: SERVER });
test.beforeAll(() => { mkdirSync(PICTURES, { recursive: true }); });

async function open(browser: Browser, { run = 'example', size = WIDE, look = 'dark', motion = 'reduce', at = '' }: {
  run?: keyof typeof RUN_LABELS; size?: Size; look?: Look; motion?: 'reduce' | 'no-preference'; at?: string;
} = {}) {
  const context = await browser.newContext({ baseURL: SERVER, viewport: size, reducedMotion: motion, hasTouch: size.width < 600, isMobile: size.width < 600 });
  await context.addInitScript(chosen => window.localStorage.setItem('paracosm-theme', chosen), look);
  const page = await context.newPage();
  const { sessions } = await (await context.request.get('/sessions')).json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const stored = sessions.find(session => session.scenarioName === RUN_LABELS[run]);
  expect(stored, `the server stores ${RUN_LABELS[run]}`).toBeDefined();
  await page.goto(`/sim?replay=${encodeURIComponent(stored!.id)}${at}`);
  return { context, page };
}

const picture = (page: Page, name: string) => page.screenshot({ path: `${PICTURES}/${name}.png`, animations: 'disabled' });
const nothingSideways = async (page: Page, where: string) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBeLessThanOrEqual(0);

for (const look of LOOKS) {
  for (const size of SIZES) {
    test(`a run ends on its result on Watch, ${size.width} px, ${look}`, async ({ browser }) => {
      const { context, page } = await open(browser, { size, look, at: '&tab=sim&watchTurn=end' });
      try {
        const result = page.getByRole('region', { name: 'Verdict', exact: true });
        await expect(result.getByRole('heading', { name: 'Dietrich Voss wins with more than twice the food', exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(page.getByTestId('result-reason')).toContainText('At turn 2 a risky plan failed and cost Aria Chen’s colony 7 months of food.');
        await expect(result.getByTestId('watch-grid-panel')).toHaveCount(2);
        await expect(result.locator('[data-person]').first()).toBeAttached();
        await nothingSideways(page, `${size.width} px`);
        await picture(page, `watch-${size.width}-${look}`);
        const body = page.locator('[data-watch-body]');
        await body.evaluate(part => { part.scrollTop = part.clientHeight * 0.86; });
        await picture(page, `watch-${size.width}-${look}-next`);
      } finally {
        await context.close();
      }
    });
  }
}

for (const look of LOOKS) {
  for (const size of SIZES) {
    test(`a report opens on the run's result, ${size.width} px, ${look}`, async ({ browser }) => {
      test.setTimeout(90_000);
      const { context, page } = await open(browser, { size, look, at: '&tab=reports' });
      try {
        const report = page.getByRole('region', { name: 'Turn-by-turn report', exact: true });
        await expect(report.getByRole('heading', { level: 1, name: 'Dietrich Voss wins with more than twice the food', exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(report.locator('[data-person]').first()).toBeAttached();
        await nothingSideways(page, `${size.width} px`);
        await picture(page, `report-${size.width}-${look}`);
        for (const [i, id] of ['led', 'turns', 'people', 'report-details'].entries()) {
          await report.evaluate((root, section) => root.querySelector(`#${section}`)!.scrollIntoView({ block: 'start' }), id);
          await picture(page, `report-${size.width}-${look}-${i + 2}-${id}`);
        }
      } finally {
        await context.close();
      }
    });
  }
}
