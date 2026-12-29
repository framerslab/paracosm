import { mkdir } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SERVERS, lookOf, routeScenario } from '../support/frame.js';

/**
 * The line over a saved run: on a phone one row, "Saved run ...", whose
 * sentence opens from it; from 600 px the whole sentence. Kept in this file:
 * the pictures workflow runs this spec on the base commit as well.
 */
function savedRunLine(page: Page): Locator {
  const phone = (page.viewportSize()?.width ?? 1440) < 600;
  return page.getByRole('region', { name: 'Run', exact: true })
    .getByRole(phone ? 'button' : 'status').filter({ hasText: phone ? /^Saved run/ : /^Watching a saved run/ });
}

const library = 'http://127.0.0.1:3460';
const viz = 'http://127.0.0.1:3466';
const phase = process.env.SIM_POLISH_CAPTURE;
test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'Uses the dashboard and saved run fixtures.');

async function dismissEachWay(page: Page, opener: Locator, dialog: Locator, closeName: string | RegExp, keyboardOpen = false) {
  for (const way of ['Escape', 'outside', 'close']) {
    await test.step(`dismiss ${closeName} with ${way}`, async () => {
      if (keyboardOpen && way === 'Escape') await opener.press('Enter');
      else await opener.click();
      await expect(dialog).toBeVisible();
      const close = dialog.getByRole('button', { name: closeName, exact: typeof closeName === 'string' });
      await expect(close).toBeVisible();
      if (way === 'Escape') await page.keyboard.press('Escape');
      if (way === 'outside') await page.mouse.click(3, 3);
      if (way === 'close') await close.click();
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();
    });
  }
}

async function measureRule(field: Locator) {
  return field.evaluate(element => {
    const css = getComputedStyle(element);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const paint = (color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const channels = ctx.getImageData(0, 0, 1, 1).data;
      return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
        const value = channels[index] / 255;
        return sum + weight * (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      }, 0);
    };
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const colors = css.backgroundImage.match(/(?:rgba?|color)\([^)]*\)/g);
    paint(css.backgroundColor);
    const ground = luminance();
    if (colors) paint(colors[colors.length - 1]);
    const rule = ratio(ground, luminance());
    paint(css.backgroundColor);
    paint(css.color);
    return {
      rule,
      text: ratio(ground, luminance()),
      line: parseFloat(css.lineHeight),
      period: parseFloat(css.backgroundSize.split(' ')[1]),
      origin: css.backgroundOrigin,
    };
  });
}

async function replays(page: Page) {
  const response = await page.request.get(viz + '/sessions');
  expect(response.ok()).toBe(true);
  const { sessions } = await response.json() as { sessions: { id: string }[] };
  expect(sessions.length).toBeGreaterThan(1);
  // On Watch, the address that names the run's end: it opens on the verdict and holds it.
  return sessions.map(session => viz + '/sim?tab=sim&watchTurn=end&replay=' + encodeURIComponent(session.id));
}

async function labelsBeforeHeadings(page: Page, tab: string) {
  const main = page.getByRole('main', { name: tab, exact: true });
  await expect(main).toBeVisible();
  return main.evaluate(root => {
    const section = 'main, section, article, [role="region"], [role="tabpanel"]';
    return Array.from(root.querySelectorAll<HTMLElement>('h1, h2, h3')).flatMap(heading => {
      if (!heading.checkVisibility({ visibilityProperty: true })) return [];
      // A heading can be nested in several layout wrappers. Look for the
      // preceding visible sibling without crossing into another section.
      for (let node: Element = heading; !node.matches(section); node = node.parentElement!) {
        let previous = node.previousElementSibling;
        while (previous && !previous.checkVisibility({ visibilityProperty: true })) {
          previous = previous.previousElementSibling;
        }
        if (!previous) continue;
        if (!(previous instanceof HTMLElement) || previous.matches(
          `${section}, h1, h2, h3, label, th, button, nav, [role="status"], [role="tablist"]`,
        )) break;
        const text = previous.innerText.trim();
        if (!text) continue;
        const uppercase = [previous, ...previous.querySelectorAll<HTMLElement>('*')].some(label =>
          label.innerText?.trim() === text && getComputedStyle(label).textTransform === 'uppercase');
        // innerText applies text-transform, so the letters as written come
        // from textContent: a short label typed in capitals counts whatever
        // its CSS does to it.
        const written = (previous.textContent ?? '').trim();
        const capitals = written.length <= 40 && /\p{Lu}.*\p{Lu}/su.test(written) && !/\p{Ll}/u.test(written);
        if (uppercase || capitals || text.startsWith('▸')) return [{ label: text, heading: heading.innerText.trim() }];
        break;
      }
      return [];
    });
  });
}

async function expectHeadingsWithoutLabels(page: Page, tab: string) {
  expect(await labelsBeforeHeadings(page, tab), `labels before headings on ${tab}`).toEqual([]);
}

test('the label check flags labels uppercased as written or by CSS, and passes sentences', async ({ page }) => {
  test.skip(!!phase);
  await page.setContent(`
    <main aria-label="Fixture">
      <section><p>CREW</p><h2>Crew roster</h2></section>
      <section><div><span>TURN LOG</span></div><div><h2>Turn log</h2></div></section>
      <section><p style="text-transform: lowercase">FORECAST</p><h2>Forecast</h2></section>
      <section><p style="text-transform: uppercase">Supplies</p><h2>Supplies</h2></section>
      <section><p>The council met at dawn.</p><h2>Council</h2></section>
      <section><p>NASA and ESA sent the same report on the storm.</p><h2>Reports</h2></section>
      <section><h2>Weather</h2></section>
    </main>`);
  expect(await labelsBeforeHeadings(page, 'Fixture')).toEqual([
    { label: 'CREW', heading: 'Crew roster' },
    { label: 'TURN LOG', heading: 'Turn log' },
    { label: 'forecast', heading: 'Forecast' },
    { label: 'SUPPLIES', heading: 'Supplies' },
  ]);
});

for (const width of [390, 1440]) {
  for (const look of ['light', 'dark'] as const) {
    test.describe(`${width}px in ${look}`, () => {
      test.beforeEach(async ({ page, context }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
      });

      test('each dashboard tab opens its sections with headings', async ({ page }) => {
        test.skip(!!phase);
        test.setTimeout(90_000);

        await page.goto(SERVERS.dashboard + '/sim');
        await expect(page.getByRole('heading', { level: 1, name: 'Mars Genesis', exact: true })).toBeVisible();
        await expectHeadingsWithoutLabels(page, 'Run');

        for (const [tab, name] of [
          ['settings', 'Settings'], ['studio', 'Studio'], ['chat', 'Chat'], ['library', 'Library'],
        ]) {
          await test.step(name, async () => {
            await page.goto(SERVERS.dashboard + '/sim?tab=' + tab);
            await expectHeadingsWithoutLabels(page, name);
          });
        }

        const [watch] = await replays(page);
        await page.goto(watch);
        await expect(savedRunLine(page)).toBeVisible();
        await expectHeadingsWithoutLabels(page, 'Watch');

        await page.goto(watch.replace('tab=sim', 'tab=viz'));
        const visualization = page.getByRole('region', { name: 'Visualization', exact: true });
        await expect(visualization.getByTestId(/^living-colony-grid-/).first()).toBeVisible();
        await expectHeadingsWithoutLabels(page, 'Visualization');

        const response = await page.request.get(SERVERS.replay + '/sessions');
        expect(response.ok()).toBe(true);
        const { sessions } = await response.json() as { sessions: { id: string }[] };
        await page.goto(SERVERS.replay + '/sim?tab=reports&replay=' + encodeURIComponent(sessions[0].id));
        await expect(page.locator('#turn-2')).toBeAttached();
        await expectHeadingsWithoutLabels(page, 'Reports');
      });

      test('Brief rules follow the writing lines and stay faint', async ({ page }) => {
        test.skip(!!phase);
        await page.goto(SERVERS.dashboard + '/sim');
        const field = page.getByRole('textbox', { name: 'Brief', exact: true });
        await expect(field).toBeVisible();
        expect((await lookOf(page)).light).toBe(look === 'light');
        for (const value of ['', 'The ferry stops.\nThe council meets.']) {
          await field.fill(value);
          const ink = await measureRule(field);
          expect(ink.origin).toBe('content-box');
          expect(ink.period).toBeCloseTo(ink.line, 1);
          expect(ink.rule).toBeGreaterThan(1);
          expect(ink.rule).toBeLessThan(1.16);
          expect(ink.text).toBeGreaterThanOrEqual(12);
        }
      });

      test('replay details minimize, reopen and close for just one replay', async ({ page }) => {
        test.skip(!!phase);
        const [first, second] = await replays(page);
        await page.goto(first);
        const banner = savedRunLine(page);
        const line = page.getByRole('region', { name: 'Run', exact: true });
        const menuKey = page.getByRole('button', { name: 'Open run actions menu', exact: true });
        const show = page.getByRole('menuitem', { name: 'Show the replay line', exact: true });
        await expect(banner).toBeVisible();
        // The run itself is in: until then the row under the line is a placeholder, which the run takes away.
        await expect(page.getByRole('slider', { name: 'Run line' })).toBeVisible();
        // The row under the line, and where the line starts: a line taken away leaves nothing in its place, so
        // that row moves up to where the line stood.
        const top = await line.evaluate(section => {
          let next = section.nextElementSibling;
          while (next && next.getBoundingClientRect().height === 0) next = next.nextElementSibling;
          next?.setAttribute('data-under-run-line', '');
          return section.getBoundingClientRect().top + window.scrollY;
        });
        const under = page.locator('[data-under-run-line]');
        await expect(under).toHaveCount(1);
        const goneWhole = async (how: string) => {
          await expect(line, `${how}: the line's row is gone`).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Leave the replay', exact: true }), `${how}: no Leave left on the page`).toHaveCount(0);
          await expect(page.getByRole('button', { name: 'Show replay banner' }), `${how}: no Replay chip`).toHaveCount(0);
          await expect.poll(() => under.evaluate(row => row.getBoundingClientRect().top + window.scrollY),
            { message: `${how}: the next row moves up` }).toBeLessThanOrEqual(top + 1);
          await expect(menuKey, `${how}: focus goes to the run actions key`).toBeFocused();
        };
        const showAgain = async () => {
          await menuKey.click();
          await show.click();
          await expect(banner).toBeVisible();
          await expect(menuKey).toBeFocused();
        };
        if (width === 390) {
          // One row already on a phone: its sentence folds in place, and it has no Minimize.
          await expect(page.getByRole('button', { name: 'Minimize replay banner' })).toHaveCount(0);
          const sentence = page.getByRole('status').filter({ hasText: /^Watching a saved run/ });
          await banner.click();
          await expect(sentence).toBeVisible();
          await banner.click();
          await expect(sentence).toBeHidden();
        } else {
          await page.getByRole('button', { name: 'Minimize replay banner' }).click();
          await goneWhole('Minimize');
          await showAgain();
        }
        await page.getByRole('button', { name: 'Close replay banner' }).press('Enter');
        await goneWhole('Close');
        await expect(page).toHaveURL(first);
        await showAgain();
        await page.getByRole('button', { name: 'Close replay banner' }).click();
        await expect(line).toHaveCount(0);
        const replayRequested = page.waitForResponse(response => response.url().endsWith('/replay') && response.ok());
        await page.reload();
        await replayRequested;
        // Closed stays closed for this replay, and the menu leaves it.
        await expect(menuKey).toBeVisible();
        await expect(line).toHaveCount(0);
        await menuKey.click();
        await page.getByRole('menuitem', { name: 'Leave the replay', exact: true }).click();
        await expect(page).toHaveURL(url => !url.searchParams.has('replay'));
        await page.goto(second);
        await expect(banner).toBeVisible();
      });

      test('Run overlays dismiss three ways and return focus', async ({ page }) => {
        test.skip(!!phase);
        await page.goto(SERVERS.dashboard + '/sim');
        const prompt = page.getByRole('button', { name: 'See the full prompt', exact: true }).first();
        await dismissEachWay(page, prompt, page.getByRole('dialog', { name: /full prompt$/ }), 'Close');
        await prompt.focus();
        const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
        for (const way of ['Escape', 'outside', 'close']) {
          await page.keyboard.press('?');
          await expect(shortcuts).toBeVisible();
          if (way === 'Escape') await page.keyboard.press('Escape');
          if (way === 'outside') await page.mouse.click(3, 3);
          if (way === 'close') await shortcuts.getByRole('button', { name: 'Close shortcuts' }).click();
          await expect(shortcuts).toBeHidden();
          await expect(prompt).toBeFocused();
        }
      });

      test('Library overlays dismiss three ways and return focus', async ({ page }) => {
        test.skip(!!phase);
        // The date range's popover, and on a phone the Filters sheet.
        await page.goto(library + '/sim?tab=library');
        const filter = width < 600
          ? page.getByRole('button', { name: /^Filters/ })
          : page.getByRole('button', { name: /^Date range/ });
        await dismissEachWay(page, filter, page.getByRole('dialog', { name: width < 600 ? 'Filters' : 'Date range' }), 'Close');
        // A run opens in a panel beside the list, not an overlay: Escape and
        // its Close key close it, and a press outside leaves it open.
        const row = page.locator('#tabpanel-library tbody tr[data-run-card]').first();
        await page.goto(library + '/sim?tab=library');
        await row.click();
        const panel = page.getByTestId('library-run-panel');
        await expect(panel).toBeVisible();
        await panel.getByRole('heading', { level: 3 }).press('Escape');
        await expect(panel).toHaveCount(0);
        await expect(row).toBeFocused();
        await row.press('Enter');
        // On a phone the run takes the tab's width, and its back key, Runs, closes it.
        await panel.getByRole('button', { name: width === 390 ? 'Runs' : 'Close', exact: true }).click();
        await expect(panel).toHaveCount(0);
        await expect(row).toBeFocused();
      });

      test('Viz overlays dismiss three ways and return focus', async ({ page }) => {
        test.skip(!!phase);
        test.setTimeout(100_000);
        const [first] = await replays(page);
        await page.goto(first.replace('tab=sim', 'tab=viz'));
        // The key line under the timeline says what every mark is; the Help dialog lists them all.
        await page.getByRole('button', { name: /^Show (advanced|more) tools/ }).click();
        for (const [key, title, close] of [
          [/^Open help overlay/, 'Grid viz help', 'Close help'],
          ['Open grid settings', 'Grid viz settings', 'Close settings'],
          ['Open run summary', 'Run summary', 'Close run summary'],
        ] as const) {
          await dismissEachWay(page, page.getByRole('button', { name: key }), page.getByRole('dialog', { name: title }), close);
        }
        const roster = page.getByRole('dialog', { name: / roster$/ });
        const rosterKey = page.getByRole('button', { name: 'Open roster' }).first();
        await dismissEachWay(page, rosterKey, roster, 'Close roster');
        if (width === 390) {
          await rosterKey.click();
          await expect(roster.getByRole('button', { name: 'Close roster' })).toBeInViewport({ ratio: 1 });
          await roster.getByRole('button', { name: 'Close roster' }).click({ timeout: 5_000 });
          await expect(roster).toBeHidden();
          await expect(rosterKey).toBeFocused();
        }
      });

      test('scenario details and load confirmation dismiss three ways', async ({ page }) => {
        test.skip(!!phase);
        await routeScenario(page, scenario => {
          delete scenario.labels.tagline;
          delete scenario.labels.summary;
          return scenario;
        });
        await page.route('**/scenarios', async route => {
          const response = await route.fetch();
          const body = await response.json();
          await route.fulfill({ response, json: { ...body, scenarios: body.scenarios.map((scenario: { id: string }) =>
            scenario.id === 'mars-genesis' ? { ...scenario, source: 'compiled', seedText: null, summary: undefined } : scenario) } });
        });
        await page.goto(SERVERS.dashboard + '/sim');
        const details = page.getByTestId('scenario-details');
        await dismissEachWay(page, details, page.getByRole('dialog', { name: 'Scenario detail: Mars Genesis' }),
          'Close scenario detail');

        // A direct load link has no opener in the document.
        const confirmation = page.getByRole('dialog', { name: 'Load a run from another site?' });
        const link = SERVERS.dashboard + '/sim?load=' + encodeURIComponent('https://runs.example.test/recording.json');
        for (const way of ['Escape', 'outside', 'close']) {
          await page.goto(link);
          await expect(confirmation).toBeVisible();
          if (way === 'Escape') await page.keyboard.press('Escape');
          if (way === 'outside') await page.mouse.click(3, 3);
          if (way === 'close') await confirmation.getByRole('button', { name: 'Close load confirmation' }).click();
          await expect(confirmation).toBeHidden();
        }
        // The last load's read of the scenario may still be on its way when
        // the test ends: its patch is no longer needed.
        await page.unrouteAll({ behavior: 'ignoreErrors' });
      });

      test('the recorded run cost breakdown dismisses three ways', async ({ page }) => {
        test.skip(!!phase);
        // The hosted replay fixture includes a recorded visitor-funded run.
        const origin = 'http://127.0.0.1:3473';
        const response = await page.request.get(origin + '/sessions');
        expect(response.ok()).toBe(true);
        const { sessions } = await response.json() as { sessions: { id: string }[] };
        let recordedRun: string | undefined;
        for (const { id } of sessions) {
          const replay = await page.request.get(origin + '/sessions/' + encodeURIComponent(id) + '/replay');
          expect(replay.ok()).toBe(true);
          const opening = (await replay.text()).split('\n\n').find(frame => /^event: active_scenario$/m.test(frame));
          const data = opening && /^data: (.+)$/m.exec(opening)?.[1];
          if (data && JSON.parse(data).payer === 'own') {
            recordedRun = id;
            break;
          }
        }
        expect(recordedRun, 'the replay fixture contains a run with recorded usage').toBeDefined();
        await page.goto(origin + '/sim?tab=reports&replay=' + encodeURIComponent(recordedRun!));
        await dismissEachWay(page, page.getByRole('button', { name: 'Cost breakdown', exact: true }),
          page.getByRole('dialog', { name: 'Cost breakdown' }), 'Close cost breakdown');
      });

      test('toolbox and actor picker dismiss three ways and return focus', async ({ page }) => {
        test.skip(!!phase);
        const response = await page.request.get(SERVERS.replay + '/sessions');
        expect(response.ok()).toBe(true);
        const { sessions } = await response.json() as { sessions: { id: string }[] };
        await page.goto(SERVERS.replay + '/sim?tab=sim&watchTurn=end&replay=' + encodeURIComponent(sessions[0].id));
        const key = page.getByRole('button', { name: /^Open Forged Toolbox/ });
        const toolbox = page.getByRole('dialog', { name: /^Forged toolbox, \d+ tools?$/ });
        await dismissEachWay(page, key, toolbox, 'Close the toolbox');
        await key.click();
        await dismissEachWay(page, toolbox.getByRole('button', { name: /^Actors: / }),
          page.getByRole('dialog', { name: 'Choose actors' }), 'Close');
        await expect(toolbox).toBeVisible();
        const openGroups = toolbox.getByRole('button', { name: 'Open all groups', exact: true });
        if (await openGroups.isVisible() && await openGroups.isEnabled()) await openGroups.click();
        const row = toolbox.locator('[data-tool-row]').first().getByRole('button');
        await dismissEachWay(page, row, page.getByRole('dialog', { name: /forged tool \d+$/ }), 'Close the trace');
      });

      test('a text selection released outside the full prompt keeps it open', async ({ page }) => {
        test.skip(!!phase || look === 'dark');
        await page.goto(SERVERS.dashboard + '/sim');
        const prompt = page.getByRole('button', { name: 'See the full prompt', exact: true }).first();
        await prompt.click();
        const dialog = page.getByRole('dialog', { name: /full prompt$/ });
        await expect(dialog).toBeVisible();
        // The press starts on the prompt's words and the release lands on the backdrop.
        const words = (await dialog.locator('p[data-text="body"]').first().boundingBox())!;
        await page.mouse.move(words.x + 4, words.y + words.height / 2);
        await page.mouse.down();
        await page.mouse.move(3, 3, { steps: 5 });
        await page.mouse.up();
        await expect(dialog).toBeVisible();
        await page.mouse.click(3, 3);
        await expect(dialog).toBeHidden();
        await expect(prompt).toBeFocused();
      });

      test('controls pressed outside How it works keep the focus', async ({ page }) => {
        test.skip(!!phase || width !== 1440 || look === 'dark');
        await page.goto(library + '/sim?tab=library&view=table');
        const field = page.getByRole('searchbox', { name: /^Search runs/ });
        const table = page.getByRole('region', { name: 'Runs table' });
        await expect(table).toBeVisible();
        const more = page.getByRole('navigation', { name: 'Sections' }).getByRole('button')
          .filter({ has: page.locator('[data-more-label]') });
        const menuItem = page.getByRole('menu', { name: 'Sections', exact: true })
          .getByRole('menuitem', { name: /^How it works / });
        const card = page.getByTestId('how-it-works-card');

        // Both targets extend left of the card. Press there, including on a
        // table header, whose sort key takes the focus.
        const header = table.getByRole('button', { name: 'Scenario' });
        for (const [target, focus] of [[header, header], [field, field]]) {
          await more.click();
          await menuItem.click();
          await expect(card).toBeVisible();
          await target.click({ position: { x: 12, y: 8 } });
          await expect(card).toBeHidden();
          await expect(focus).toBeFocused();
        }
        await page.keyboard.type('Mars');
        await expect(field).toHaveValue('Mars');
      });

      test('the filter popover lets Tab move on to the library', async ({ page }) => {
        test.skip(!!phase || look === 'dark');
        await page.goto(library + '/sim?tab=library');
        test.skip(width < 600, 'A phone has the Filters sheet, which holds focus.');
        await page.getByRole('button', { name: /^Date range/ }).click();
        const popover = page.getByRole('dialog', { name: 'Date range' });
        await expect(popover).toBeVisible();
        // Not modal: Tab from its last option leaves it instead of wrapping to Close.
        await popover.getByRole('radio').last().focus();
        await page.keyboard.press('Tab');
        await expect(popover.getByRole('button', { name: 'Close', exact: true })).not.toBeFocused();
        expect(await popover.evaluate(node => node.contains(document.activeElement))).toBe(false);
      });

      test('viz overlays keep focus right after a press elsewhere', async ({ page }) => {
        test.skip(!!phase || look === 'dark');
        test.setTimeout(100_000);
        const [first] = await replays(page);
        await page.goto(first.replace('tab=sim', 'tab=viz'));
        // Find opens its field with the focus in it, and a second press puts it away.
        const find = page.getByRole('button', { name: 'Find a person', exact: true });
        await find.click();
        await expect(page.getByRole('textbox', { name: /by name, department, role, or mood$/ })).toBeFocused();
        await find.click();
        await expect(page.getByRole('textbox', { name: /by name, department, role, or mood$/ })).toBeHidden();

        // A browser that does not focus a button on a mouse press leaves focus where it was.
        await page.getByRole('button', { name: /^Show (advanced|more) tools/ }).click();
        const stats = page.getByRole('button', { name: 'Open run summary' });
        const summary = page.getByRole('dialog', { name: 'Run summary' });
        await stats.dispatchEvent('click');
        await expect(summary).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(summary).toBeHidden();
        await expect(stats).toBeFocused();

        // A roster row opens the drilldown: the roster gives way and the drilldown takes the focus.
        const rosterKey = page.getByRole('button', { name: 'Open roster' }).first();
        await rosterKey.click();
        const roster = page.getByRole('dialog', { name: / roster$/ });
        await expect(roster).toBeVisible();
        await roster.locator('button[title*=" · "]').first().press('Enter');
        const drilldown = page.getByRole('dialog', { name: / drilldown$/ });
        await expect(drilldown).toBeVisible();
        await expect(roster).toBeHidden();
        await expect(drilldown.getByRole('button', { name: 'Close drilldown' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(drilldown).toBeHidden();
        await expect(rosterKey).toBeFocused();

        if (width === 1440) {
          await rosterKey.click();
          await roster.locator('button[title*=" · "]').first().press('Enter');
          await expect(drilldown).toBeVisible();
          // A press on Find puts the pinned card away and opens Find with the focus in its field.
          await page.getByRole('button', { name: 'Find a person', exact: true }).click();
          const search = page.getByRole('textbox', { name: /by name, department, role, or mood$/ }).first();
          await expect(drilldown).toBeHidden();
          await expect(search).toBeFocused();
          await page.keyboard.type('Aria');
          await expect(search).toHaveValue('Aria');
        }
      });

      test('capture Brief, scenario and replay', async ({ page }) => {
        test.skip(!phase);
        const output = 'test-pictures/sim-polish';
        await mkdir(output, { recursive: true });
        await page.goto(SERVERS.dashboard + '/sim');
        const heading = page.getByRole('heading', { level: 1, name: 'Mars Genesis', exact: true });
        await expect(heading).toBeVisible();
        await page.screenshot({ path: `${output}/${phase}-${width}-${look}-run.png` });
        const field = page.getByRole('textbox', { name: 'Brief', exact: true });
        await field.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${output}/${phase}-${width}-${look}-brief.png` });
        await page.getByTestId('scenario-read-all').click();
        await expect(page.getByTestId('scenario-reader')).toBeVisible();
        await page.getByTestId('scenario-reader').scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${output}/${phase}-${width}-${look}-scenario.png` });
        const [first] = await replays(page);
        await page.goto(first);
        await expect(page.getByRole('region', { name: 'Run', exact: true })).toBeVisible();
        await page.screenshot({ path: `${output}/${phase}-${width}-${look}-replay.png` });
      });
    });
  }
}
