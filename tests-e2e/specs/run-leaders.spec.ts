/**
 * Run edits the leaders of its run, and takes three to eight the visitor writes.
 *
 * What it holds the Run tab to:
 * - Edit turns a leader's card into its form in place. Each part holds as it is
 *   typed, the card says it was changed, Start posts it, and it is there after
 *   a reload. Put back gives the scenario's leader.
 * - A run tells its leaders apart by name: an empty name and another leader's
 *   are refused.
 * - A free run counts the 400 characters of orders it reads.
 * - See the full prompt shows the edited leader's.
 * - From three leaders "Write them yourself" gives each a card, up to eight,
 *   with Edit and Remove; "Let Paracosm write them" goes back. A scenario that
 *   writes no leaders offers the same for its pair.
 * - At 320 to 1,440 px in both looks each word and edge meets the first
 *   screen's reading figures, nothing scrolls sideways, and the automated WCAG
 *   2.2 A and AA check finds nothing.
 *
 * Runs on the hosted demo's server (port 3470) with a made-up key. Each POST
 * /setup is answered here, so no run starts and no free run is spent.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { axeFindings, FIRST_SCREEN, measureReadability } from '../support/first-screen-measure.js';
import { routeScenario } from '../support/frame.js';
import { answerConsent } from '../support/settings.js';
import { pressStart } from '../support/start-run.js';

const HOSTED = 'http://127.0.0.1:3470';
interface Leader { name: string; archetype: string; unit?: string; instructions?: string; hexaco: Record<string, number> }

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'These checks need the fixture servers.');
test.use({ baseURL: HOSTED, locale: 'en-US', viewport: { width: 1440, height: 900 } });

const leaders = (page: Page): Locator => page.getByTestId('leaders');
const button = (page: Page, name: string): Locator => leaders(page).getByRole('button', { name, exact: true });
const form = (page: Page): Locator => leaders(page).getByTestId('leader-form');
const field = (page: Page, name: string): Locator => form(page).getByRole('textbox', { name, exact: true });
const cardNames = (page: Page): Promise<string[]> => leaders(page).getByRole('article').getByRole('heading', { level: 2 }).allTextContents();

async function openRun(page: Page, { key = true, path = '/sim' }: { key?: boolean; path?: string } = {}): Promise<void> {
  if (key) await page.addInitScript(() => sessionStorage.setItem('paracosm:keyOverrides', '{"openai":"fixture-openai"}'));
  await page.goto(path);
  await answerConsent(page);
  await expect(page.getByTestId('scenario-figures')).toBeVisible();
}

/** Answers every POST /setup without starting a run and keeps the leaders it names. */
async function holdRuns(page: Page): Promise<Leader[][]> {
  const posted: Leader[][] = [];
  await page.route('**/setup', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    posted.push((route.request().postDataJSON() as { actors: Leader[] }).actors);
    await route.fulfill({ status: 503, json: { error: 'The test holds this request.' } });
  });
  return posted;
}

test('a leader edited on Run is said, posted and kept, and Put back gives the scenario’s', async ({ page }) => {
  const posted = await holdRuns(page);
  await openRun(page);
  await button(page, 'Edit Aria Chen').click();
  await expect(field(page, 'Name')).toBeFocused();
  await expect(field(page, 'Colony')).toHaveValue('Colony Alpha');
  await field(page, 'Name').fill('Noor Haddad');
  await field(page, 'Title').fill('The Surveyor');
  await field(page, 'Colony').fill('Base One');
  await field(page, 'Orders').fill('Map the ground before you build on it.');
  await field(page, 'Openness, Noor Haddad').fill('0.4');
  await field(page, 'Emotionality, Noor Haddad').press('ArrowUp');
  await expect(field(page, 'Emotionality, Noor Haddad')).toHaveValue('0.35');
  await button(page, 'Done with Noor Haddad').click();

  await expect(button(page, 'Edit Noor Haddad')).toBeFocused();
  const card = leaders(page).getByRole('article', { name: 'Noor Haddad', exact: true });
  await expect(card.getByTestId('leader-changed')).toHaveText('Changed for your runs');
  await expect(card.getByTestId('leader-orders')).toHaveText('Map the ground before you build on it.');
  await expect(leaders(page).getByTestId('leader-changed')).toHaveCount(1);
  // The question over Start asks about the leaders the cards show.
  await expect(page.getByTestId('winner-pick').getByRole('button')).toHaveText(['Noor Haddad', 'Dietrich Voss']);
  await pressStart(page);
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0]).toMatchObject([
    { name: 'Noor Haddad', archetype: 'The Surveyor', unit: 'Base One', instructions: 'Map the ground before you build on it.', hexaco: { openness: 0.4, emotionality: 0.35, extraversion: 0.85 } },
    { name: 'Dietrich Voss' },
  ]);
  expect(posted[0][1]).not.toHaveProperty('unit');

  await page.reload();
  await button(page, 'Edit Noor Haddad').click();
  // A profile sets the six scores and leaves the rest.
  await form(page).getByRole('combobox', { name: 'Start from', exact: true }).selectOption('guardian');
  await expect(field(page, 'Conscientiousness, Noor Haddad')).toHaveValue('0.85');
  await expect(field(page, 'Title')).toHaveValue('The Surveyor');
  await button(page, 'Put back Noor Haddad').click();
  await expect(field(page, 'Name')).toHaveValue('Aria Chen');
  await expect(field(page, 'Name')).toBeFocused();
  await expect(button(page, 'Put back Aria Chen')).toHaveCount(0);
  await button(page, 'Done with Aria Chen').click();
  await expect(leaders(page).getByTestId('leader-changed')).toHaveCount(0);
  await expect.poll(() => cardNames(page)).toEqual(['Aria Chen', 'Dietrich Voss']);
});

test('an empty name, another leader’s name and a score over 1 are refused and the last good one stays', async ({ page }) => {
  await openRun(page);
  await button(page, 'Edit Aria Chen').click();
  for (const [text, words] of [['', 'A leader needs a name.'], ['dietrich voss', 'That name belongs to another leader of this run.']] as const) {
    await field(page, 'Name').fill(text);
    await expect(field(page, 'Name')).toHaveAccessibleDescription(words);
    await field(page, 'Name').blur();
    await expect(field(page, 'Name')).toHaveValue('Aria Chen');
  }
  await field(page, 'Openness, Aria Chen').fill('1.2');
  await expect(field(page, 'Openness, Aria Chen')).toHaveAccessibleDescription('Openness: choose 0 to 1.');
});

test('a free run counts the orders it reads', async ({ page }) => {
  const posted = await holdRuns(page);
  await openRun(page, { key: false });
  await button(page, 'Edit Aria Chen').click();
  await field(page, 'Orders').fill('Hold the reserve.');
  await expect(field(page, 'Orders')).toHaveAccessibleDescription(/^17 of 400 characters on a free\srun$/);
  await field(page, 'Orders').fill('');
  await field(page, 'Orders').pressSequentially('a');
  await expect(field(page, 'Orders')).toHaveAttribute('maxlength', '400');
  await pressStart(page);
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0][0]).toMatchObject({ name: 'Aria Chen', instructions: 'a' });
});

test('See the full prompt shows an edited leader’s own', async ({ page }) => {
  await openRun(page);
  await button(page, 'Edit Aria Chen').click();
  await field(page, 'Name').fill('Noor Haddad');
  await field(page, 'Orders').fill('Map the ground before you build on it.');
  await button(page, 'Done with Noor Haddad').click();
  await leaders(page).locator('[data-prompt-place="1"]').click();
  const dialog = page.getByRole('dialog', { name: 'Noor Haddad\'s full prompt' });
  await expect(dialog).toContainText('Map the ground before you build on it.');
});

test('three to eight leaders the visitor writes', async ({ page }) => {
  const posted = await holdRuns(page);
  await openRun(page, { path: '/sim?size=4' });
  await expect(leaders(page).getByTestId('writes-all')).toBeVisible();
  // The two on the screen are not in a run Paracosm writes, so neither is edited here.
  await expect(leaders(page).getByRole('button', { name: /^Edit / })).toHaveCount(0);
  await button(page, 'Write them yourself').click();
  await expect(leaders(page).getByTestId('own-leaders')).toHaveText('This run takes these 4 leaders.');
  await expect(button(page, 'Edit Aria Chen')).toBeFocused();
  expect(await cardNames(page)).toEqual(['Aria Chen', 'Dietrich Voss', 'Leader 3', 'Leader 4']);

  await button(page, 'Edit Leader 4').click();
  await field(page, 'Name').fill('Noor Haddad');
  await button(page, 'Done with Noor Haddad').click();
  await button(page, 'Remove Leader 3').click();
  await expect.poll(() => cardNames(page)).toEqual(['Aria Chen', 'Dietrich Voss', 'Noor Haddad']);
  await expect(page).toHaveURL(/[?&]size=3(&|$)/);
  await expect(button(page, 'Edit Noor Haddad')).toBeFocused();
  await pressStart(page);
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0].map(leader => leader.name)).toEqual(['Aria Chen', 'Dietrich Voss', 'Noor Haddad']);

  // Eight is the most; a ninth is Paracosm's to write, and the eight are kept.
  const size = page.getByRole('spinbutton', { name: 'Number of leaders', exact: true });
  await size.fill('8');
  await expect.poll(async () => (await cardNames(page)).length).toBe(8);
  await size.fill('9');
  await expect(leaders(page).getByTestId('writes-all')).toBeVisible();
  await expect(button(page, 'Write them yourself')).toHaveCount(0);
  await size.fill('3');
  await button(page, 'Let Paracosm write them').click();
  await expect(leaders(page).getByTestId('writes-all')).toBeVisible();
});

test('a scenario that writes no leaders offers its pair to the visitor', async ({ page }) => {
  const posted = await holdRuns(page);
  await routeScenario(page, scenario => ({ ...scenario, presets: scenario.presets.map(preset => ({ ...preset, leaders: [] })) }));
  await openRun(page);
  await expect(leaders(page).getByTestId('no-written-leaders').first()).toBeVisible();
  await button(page, 'Write them yourself').click();
  await expect.poll(() => cardNames(page)).toEqual(['Leader 1', 'Leader 2']);
  await pressStart(page);
  await expect.poll(() => posted.length).toBe(1);
  expect(posted[0].map(({ name, archetype }) => [name, archetype])).toEqual([['Leader 1', 'The Visionary'], ['Leader 2', 'The Engineer']]);
});

for (const look of ['light', 'dark'] as const) {
  test(`a leader’s form and a list of four at six widths in the ${look} look`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: look, reducedMotion: 'reduce' });
    await page.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
    await openRun(page);
    const check = async (name: string) => {
      for (const width of [320, 390, 600, 768, 1100, 1440]) {
        await test.step(`${name}, ${width} px`, async () => {
          await page.setViewportSize({ width, height: width < 1100 ? 844 : 900 });
          expect.soft(await measureReadability(page, '[data-testid="leaders"]')).toEqual([]);
          expect.soft(await page.locator(FIRST_SCREEN).evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
          for (const control of await leaders(page).locator('button:visible, input:visible, select:visible, textarea:visible').all()) {
            expect.soft((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          }
          if (width === 390 || width === 1440) {
            await leaders(page).evaluate(el => el.scrollIntoView({ block: 'start' }));
            await page.screenshot({ path: `test-pictures/run-leaders/${name}-${width}-${look}.png`, animations: 'disabled' });
          }
        });
      }
      expect.soft(await axeFindings(page, '[data-testid="leaders"]')).toEqual([]);
    };
    await button(page, 'Edit Aria Chen').click();
    await field(page, 'Title').fill('The Surveyor');
    await check('form');
    await button(page, 'Done with Aria Chen').click();
    await page.getByRole('button', { name: 'More leaders', exact: true }).click();
    await page.getByRole('button', { name: 'More leaders', exact: true }).click();
    await button(page, 'Write them yourself').click();
    await check('four');
  });
}
