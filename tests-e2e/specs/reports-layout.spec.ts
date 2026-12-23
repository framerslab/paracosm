import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { lookOf, SERVERS } from '../support/frame.js';

const before = process.env.REPORTS_CAPTURE === 'before';
const sizes = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const looks = ['light', 'dark'] as const;

test.use({ baseURL: SERVERS.replay, deviceScaleFactor: 2, reducedMotion: 'reduce', locale: 'en-US' });

for (const viewport of sizes) {
  for (const look of looks) {
    test.describe(`${viewport.width}px, ${look}`, () => {
      test.use({ viewport, colorScheme: look });

      test('a saved report fills the column and keeps its card text readable', async ({ page }, testInfo) => {
        const saved = await page.request.get('/sessions');
        expect(saved.ok()).toBe(true);
        const { sessions } = await saved.json() as { sessions: Array<{ id: string }> };
        expect(sessions).toHaveLength(1);

        await page.goto(`/sim?tab=reports&replay=${encodeURIComponent(sessions[0].id)}`);
        const reject = page.getByRole('button', { name: 'Reject all', exact: true });
        if (await reject.isVisible()) await reject.click();
        const report = page.getByRole('region', { name: 'Turn-by-turn report' });
        await expect(report.locator('#turn-2')).toBeAttached();
        await expect.poll(async () => (await lookOf(page)).light).toBe(look === 'light');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));

        if (before) await report.evaluate(node => node.scrollTo({ top: 0, behavior: 'instant' }));
        else await expect.poll(() => report.evaluate(node => node.scrollTop)).toBe(0);
        if (!before) {
          const head = report.locator('header').first();
          const picker = head.getByRole('button', { name: 'Run', exact: true });
          const download = head.getByRole('button', { name: 'Download the report' });
          await expect.soft(head).toBeVisible();
          const widths = await head.evaluate(node => ({ width: node.clientWidth, content: node.scrollWidth }));
          expect.soft(widths.content, 'the entire report head fits its column').toBe(widths.width);
          await expect(picker).toBeVisible();
          await picker.click();
          const savedRun = head.getByRole('link', { name: /Aria Chen and Dietrich Voss/ });
          await expect(savedRun).toBeVisible();
          const column = (await report.boundingBox())!;
          for (const control of [picker, download, savedRun]) {
            const box = (await control.boundingBox())!;
            expect.soft(box.x).toBeGreaterThanOrEqual(column.x - 1);
            expect.soft(box.x + box.width).toBeLessThanOrEqual(column.x + column.width + 1);
          }
          await savedRun.press('Escape');
          await expect(picker).toBeFocused();
        }

        await page.screenshot({
          path: `test-pictures/reports-layout/${viewport.width}-${look}.png`,
          animations: 'disabled',
        });

        const layout = await report.evaluate(node => {
          const rail = node.parentElement?.querySelector('nav[aria-label="Report sections"]');
          const box = node.getBoundingClientRect();
          const railBox = rail?.getBoundingClientRect();
          const style = getComputedStyle(node);
          const left = box.left + parseFloat(style.paddingLeft);
          const right = box.right - parseFloat(style.paddingRight);
          const desktopRail = railBox && railBox.left >= box.right;
          return {
            width: Math.round(right - left),
            railWidth: desktopRail ? Math.round(railBox.width) : 0,
            gap: desktopRail ? Math.round(railBox.left - right) : 0,
          };
        });

        const tools = report.locator('#toolbox details');
        await tools.locator('summary').click();
        await expect(tools.locator('[data-toolbox-list="page"]')).toBeVisible();
        const cardText = await report.evaluate(node => {
          const cards = node.querySelectorAll('#strip button, #sparklines [class*="card"], #toolbox [data-toolbox-list="page"]');
          const measured = new Set<HTMLElement>();
          for (const card of cards) {
            for (const text of card.querySelectorAll<HTMLElement>('*')) {
              if (text instanceof HTMLElement && text.clientWidth > 0 && text.textContent?.trim() &&
                  Array.from(text.childNodes).some(child => child.nodeType === Node.TEXT_NODE && child.textContent?.trim())) {
                measured.add(text);
              }
            }
          }
          return Array.from(measured, text => ({
            text: text.textContent?.trim(),
            width: text.clientWidth,
            scrollWidth: text.scrollWidth,
          }));
        });
        const clipped = cardText.filter(({ width, scrollWidth }) => width !== scrollWidth);
        await testInfo.attach('report measurements', {
          body: JSON.stringify({ ...layout, clipped }, null, 2),
          contentType: 'application/json',
        });
        console.log(`Reports ${viewport.width}px ${look}: ${JSON.stringify({ ...layout, clipped })}`);
        expect(cardText.length).toBeGreaterThan(0);
        if (before) return;

        // At 1,440 px the report and its contents rail stand in the page frame's
        // 1,200 px (assets/site-header.css): the report is what the rail and the
        // gap leave of it.
        expect.soft(layout).toEqual(viewport.width === 1440
          ? { width: 1028, railWidth: 160, gap: 12 }
          : { width: 358, railWidth: 0, gap: 0 });
        expect.soft(clipped).toEqual([]);
        await expect(report.getByRole('heading', { name: 'Mars Genesis', exact: true })).toBeVisible();
        await expect(report.getByRole('button', { name: 'Download the report' })).toBeAttached();
        const contents = page.getByRole('navigation', { name: 'Report sections', exact: true });
        await expect(contents.getByRole('link')).toHaveText(['Verdict', 'Turns', 'Leaders', 'Tools', 'Sources', 'Details']);
        await expect(report.getByRole('heading', { name: 'Colonies at the end', exact: true })).toBeAttached();
        await expect(report.getByRole('heading', { name: 'Details', exact: true })).toBeAttached();
        // The report fits its column, and a finished run waits for nothing.
        // Each element past the report's right edge that no scrolling parent holds, by its section, class and words.
        const pastTheEdge = () => report.evaluate(node => {
          const right = node.getBoundingClientRect().left + node.clientLeft + node.clientWidth;
          const held = (el: Element) => {
            for (let up = el.parentElement; up && up !== node; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible') return true;
            return false;
          };
          return Array.from(node.querySelectorAll('*'))
            .filter(el => el.getBoundingClientRect().right > right + 0.5 && !held(el))
            .map(el => `${el.closest('section')?.id} ${el.tagName}.${el.getAttribute('class')} +${Math.round(el.getBoundingClientRect().right - right)} ${el.textContent?.trim().slice(0, 40)}`);
        });
        expect.soft(await pastTheEdge(), 'the report').toEqual([]);
        await expect.soft(report.getByText('Awaiting data...')).toHaveCount(0);
        // A section's own line reads at the body size, never the phone base's 11 px.
        expect(await report.locator('#references > p').first().evaluate(node => parseFloat(getComputedStyle(node).fontSize)))
          .toBeGreaterThanOrEqual(15);
      });
    });
  }
}

/** The server of stored runs of 3 or more leaders (tests-e2e/support/cohort-replay-server.ts). */
const COHORTS = 'http://127.0.0.1:3471';

/** Opens a stored run's report from the server that holds it, by its label or as its one run. */
async function openReport(page: Page, server: string, label?: string) {
  const listed = await page.request.get(`${server}/sessions`);
  expect(listed.ok()).toBe(true);
  const { sessions } = await listed.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
  const run = label ? sessions.find(row => row.scenarioName === label) : sessions[0];
  expect(run, label ?? 'the stored run').toBeDefined();
  await page.goto(`${server}/sim?tab=reports&replay=${encodeURIComponent(run!.id)}`);
  const reject = page.getByRole('button', { name: 'Reject all', exact: true });
  if (await reject.isVisible()) await reject.click();
  const report = page.getByRole('region', { name: 'Turn-by-turn report' });
  // A run of 300 leaders takes a while to play in.
  await expect(report.locator('#turn-1')).toBeAttached({ timeout: 60_000 });
  return report;
}

test.describe('the report at 1,440 px', () => {
  test.use({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  // The capture job runs this spec on the base too, which has none of what these check.
  test.skip(before, 'the base build has none of these parts');

  test('the downloads hold every section, name, tool and source the report shows, with its marks', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    await expect(report.locator('#turn-2')).toBeAttached();
    const head = report.locator('header').first();
    await head.getByRole('button', { name: 'Download the report' }).click();
    const [htmlFile] = await Promise.all([
      page.waitForEvent('download'),
      head.getByRole('button', { name: 'HTML, the whole run' }).click(),
    ]);
    const html = await readFile((await htmlFile.path())!, 'utf8');
    // The head's outcome and run line, under the file's own title.
    expect(html).toContain('<p>No verdict came back for this run.</p>');
    expect(html).toMatch(/<p>Aria Chen and Dietrich Voss 2 turns\./);
    expect(html).not.toContain('<h2>Mars Genesis</h2>');
    for (const heading of ['Verdict', 'Turns', 'Leaders', 'Tools', 'Sources', 'Details']) {
      expect(html, `the ${heading} section`).toContain(`<h2>${heading}</h2>`);
    }
    // Each turn under its own heading, each leader's decisions under the leader's name.
    expect(html).toMatch(/<h2>Turn 1 \u2014 Y(?:ear )?\d+/);
    expect(html).toMatch(/<h2>Turn 2 \u2014 Y(?:ear )?\d+/);
    expect(html).toMatch(/<h2>Aria Chen[ <]/);
    expect(html).toMatch(/<h2>Dietrich Voss[ <]/);
    // Every tool of the run, though the page draws its list a window at a time
    // inside a closed fold: the last of the list among them, with its leader.
    for (const tool of ['mars_landing_site_score', 'perchlorate_water_response_score', 'crew_morale_index', 'rover_route_planner']) {
      expect(html, tool).toContain(tool);
    }
    expect(html).toMatch(/rover_route_planner, Dietrich Voss, governance, turn 2\./);
    expect(html).toContain('The reports cite no sources.');
    // A model-written passage keeps its mark, and the file says so once under its title.
    expect(html).toContain('<p data-ai-generated="true">Build on the plains.</p>');
    expect(html.split('Written by AI models in a Paracosm simulation.')).toHaveLength(2);

    const [pdfFile] = await Promise.all([
      page.waitForEvent('download'),
      head.getByRole('button', { name: 'PDF, for printing' }).click(),
    ]);
    const pdf = await readFile((await pdfFile.path())!);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  test('the contents mark Tools and Sources when a reader goes to them, though they share a row', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    await expect(report.locator('#turn-2')).toBeAttached();
    const rail = page.getByRole('navigation', { name: 'Report sections', exact: true });
    for (const name of ['Sources', 'Tools', 'Details']) {
      await report.evaluate(node => node.scrollTo({ top: 0, behavior: 'instant' }));
      await expect(rail.getByRole('link', { name: 'Verdict', exact: true })).toHaveAttribute('aria-current', 'location');
      await rail.getByRole('link', { name, exact: true }).click();
      // The jump scrolls the report; its scroll events have run once two frames have drawn.
      await expect.poll(() => report.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(rail.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'location');
      await expect(rail.locator('[aria-current="location"]')).toHaveCount(1);
    }
  });

  test('the saved-run and download menus share a row and close by Escape, a press outside and Close', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    const head = report.locator('header').first();
    const download = head.getByRole('button', { name: 'Download the report' });
    const picker = head.getByRole('button', { name: 'Run', exact: true });
    await expect(picker).toBeVisible();
    const [downloadBox, pickerBox] = [(await download.boundingBox())!, (await picker.boundingBox())!];
    expect(Math.abs(downloadBox.y - pickerBox.y), 'Download the report and Run share a row').toBeLessThan(2);
    const menus = [
      [download, head.getByRole('button', { name: 'HTML, the whole run' })],
      [picker, head.getByRole('link', { name: /Aria Chen and Dietrich Voss/ })],
    ] as const;
    const outside = report.getByRole('heading', { name: 'Mars Genesis', exact: true });
    for (const [key, item] of menus) {
      await key.click();
      await expect(item).toBeVisible();
      await outside.click();
      await expect(item).toBeHidden();
      await key.click();
      await expect(item).toBeVisible();
      await head.getByRole('button', { name: 'Close', exact: true }).click();
      await expect(item).toBeHidden();
      await expect(key).toBeFocused();
      await key.click();
      await expect(item).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(item).toBeHidden();
      await expect(key).toBeFocused();
    }
    // Opened from the keyboard, one menu closes the other.
    await download.focus();
    await page.keyboard.press('Enter');
    await expect(menus[0][1]).toBeVisible();
    await picker.focus();
    await page.keyboard.press('Enter');
    await expect(menus[1][1]).toBeVisible();
    await expect(menus[0][1]).toBeHidden();
  });

  test('Back and Forward move the turn picker with the address', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    await expect(report.locator('#turn-2')).toBeAttached();
    const turn = report.locator('#turns select').first();
    await turn.selectOption('1');
    await expect(page).toHaveURL(/#turn-1$/);
    await turn.selectOption('2');
    await expect(page).toHaveURL(/#turn-2$/);
    await page.goBack();
    await expect(page).toHaveURL(/#turn-1$/);
    await expect(turn).toHaveValue('1');
    await expect(report.locator('#turn-1')).toBeFocused();
    await page.goForward();
    await expect(turn).toHaveValue('2');
  });

  test('the end table opens a typed page, keeps it in the address and clamps one past its end', async ({ page }) => {
    test.setTimeout(180_000);
    const report = await openReport(page, COHORTS, 'Mars Genesis · 300 leaders');
    const table = report.getByRole('table', { name: 'Final leader figures' });
    await expect(table).toBeVisible({ timeout: 60_000 });
    const pager = report.getByRole('form', { name: 'Pages of the end table' });
    await expect(pager.getByText('Page 1 of 12', { exact: true })).toBeVisible();
    const field = pager.getByRole('spinbutton', { name: 'Page' });
    await field.fill('7');
    await field.press('Enter');
    await expect(pager.getByText('Page 7 of 12', { exact: true })).toBeVisible();
    await expect(table.locator('tbody tr').first().locator('td').first()).toHaveText('A151');
    // The first column is the leader's actor number in the run, never a rank the verdict could contradict.
    await expect(table.getByRole('columnheader').first()).toHaveText('Actor');
    await expect(page).toHaveURL(/[?&]leaders-page=7\b/);
    await page.reload();
    await expect(report.getByRole('form', { name: 'Pages of the end table' }).getByText('Page 7 of 12', { exact: true }))
      .toBeVisible({ timeout: 60_000 });
    await field.fill('40');
    await pager.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(pager.getByText('Page 12 of 12', { exact: true })).toBeVisible();
    await expect(report.getByText('There is no page 40. This is page 12.', { exact: true })).toBeVisible();
  });

  test('Run opens the saved run a reader picks', async ({ page }) => {
    const listed = await page.request.get(`${COHORTS}/sessions`);
    const { sessions } = await listed.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
    const target = sessions.find(row => row.scenarioName === 'Mars Genesis · 24 leaders');
    expect(target).toBeDefined();
    const report = await openReport(page, COHORTS, 'Mars Genesis · 3 leaders');
    await expect(report.getByText('3 leaders 1 turn.', { exact: true })).toBeVisible();
    const head = report.locator('header').first();
    await head.getByRole('button', { name: 'Run', exact: true }).click();
    await head.locator(`a[href*="replay=${encodeURIComponent(target!.id)}"]`).click();
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${encodeURIComponent(target!.id)}`));
    await expect(page.getByRole('region', { name: 'Turn-by-turn report' }).getByText('24 leaders 1 turn.', { exact: true }))
      .toBeVisible({ timeout: 60_000 });
  });

  test('a cohort verdict ranks the leaders it judged, and the charts draw the whole cohort', async ({ page }) => {
    const report = await openReport(page, COHORTS, 'Mars Genesis · 4 leaders, 3 ranked');
    await expect(report.getByText('Aria Chen ranks first of 3.', { exact: true })).toBeVisible();
    await expect(report.locator('#sparklines').getByText('Median of 4 leaders', { exact: false }).first()).toBeAttached();
    await expect(report.locator('#sparklines [data-cohort-band]').first()).toBeAttached();
  });

  test('a run that plays shows its newest colonies, never as the end', async ({ page }) => {
    const report = await openReport(page, COHORTS, 'Mars Genesis · 3 leaders, playing');
    await expect(report.getByText('Turn 1 of 2 so far.', { exact: false })).toBeVisible();
    await expect(report.getByRole('heading', { name: 'Colonies at turn 1', exact: true })).toBeAttached();
    await expect(report.getByRole('heading', { name: 'Colonies at the end', exact: true })).toHaveCount(0);
    await expect(report.locator('#leaders [data-testid="watch-grid"]')).toHaveAttribute('data-final', 'false');
  });
});

test('with Sources open the report fits a phone, long addresses and all', async ({ page }) => {
  test.skip(before, 'the base build lets Sources run past the report');
  await page.setViewportSize({ width: 390, height: 844 });
  // The stored run cites no source, so its reports are given twelve, one of them an address with no place to break.
  await page.route('**/sessions/*/replay', async route => {
    const answer = await route.fetch();
    const body = (await answer.text()).split('\n').map(line => {
      if (!line.startsWith('data:')) return line;
      const frame = JSON.parse(line.slice(5));
      if (frame?.type !== 'specialist_done') return line;
      frame.data.citationList = [
        ...Array.from({ length: 10 }, (_, n) => ({ text: `Source ${n + 1}`, url: `https://example.org/source-${n + 1}` })),
        { text: 'Mars Express MARSIS detected subsurface ice deposits across Arcadia Planitia', url: 'https://example.org/marsis' },
        { text: '', url: `https://example.org/${'subsurface'.repeat(12)}` },
      ];
      return `data: ${JSON.stringify(frame)}`;
    }).join('\n');
    await route.fulfill({ response: answer, body });
  });
  const report = await openReport(page, SERVERS.replay);
  await expect(report.locator('#turn-2')).toBeAttached();
  const fold = report.locator('#references details').first();
  await expect(fold).toBeAttached();
  await fold.evaluate(node => { (node as HTMLDetailsElement).open = true; });
  await expect(fold.locator('li')).toHaveCount(12);
  await expect(fold.locator('li').first()).toBeVisible();
  expect(await report.evaluate(node => node.scrollWidth - node.clientWidth), 'the report with Sources open').toBeLessThanOrEqual(0);
  // A two-digit number stands on one line, as a one-digit one does.
  const numberHeight = (at: number) => fold.locator('li').nth(at).locator('span').first().evaluate(node => {
    const range = document.createRange(); range.selectNodeContents(node);
    return Math.round(range.getBoundingClientRect().height);
  });
  expect(await numberHeight(11), 'the height of [12]').toBe(await numberHeight(0));
});

test('on a finished run, a leader with fewer events in a turn is said to have had no further one', async ({ page }) => {
  test.skip(before, 'the base build says it awaits data');
  // The stored run gives each leader one event a turn, so Dietrich Voss is given a second on turn 2.
  const second = { type: 'event_start', leader: 'Dietrich Voss', data: { turn: 2, eventIndex: 1, totalEvents: 2, title: 'A second event', description: 'Only one colony met this.' } };
  let given = false;
  await page.route('**/sessions/*/replay', async route => {
    const answer = await route.fetch();
    given = false;
    const body = (await answer.text()).split('\n').map(line => {
      if (given || !line.startsWith('data:')) return line;
      const frame = JSON.parse(line.slice(5));
      if (frame?.type !== 'outcome' || frame.leader !== second.leader || frame.data?.turn !== 2) return line;
      given = true;
      return `${line}\n\nevent: sim\ndata: ${JSON.stringify(second)}`;
    }).join('\n');
    await route.fulfill({ response: answer, body });
  });
  const report = await openReport(page, SERVERS.replay);
  const turn = report.locator('#turn-2');
  await expect(turn.getByText('A second event', { exact: true })).toBeAttached();
  expect(given).toBe(true);
  await expect(turn.getByText('No further event this turn.', { exact: true })).toHaveCount(1);
  await expect(report.getByText('Awaiting data...')).toHaveCount(0);
});
