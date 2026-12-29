import { readFile } from 'node:fs/promises';
import { test, expect, type Locator, type Page } from '@playwright/test';
import { lookOf, SERVERS } from '../support/frame.js';

const before = process.env.REPORTS_CAPTURE === 'before';
const sizes = [{ width: 390, height: 844 }, { width: 1440, height: 900 }];
const looks = ['light', 'dark'] as const;

test.use({ baseURL: SERVERS.replay, deviceScaleFactor: 2, reducedMotion: 'reduce', locale: 'en-US' });

const wordsOver = (page: Page) => page.getByRole('navigation', { name: 'Report sections', exact: true });
const downloadKey = (report: Locator) => report.locator('#summary').getByRole('button', { name: 'Download', exact: true });
const stageOf = (report: Locator) => report.getByTestId('turn-stage');

for (const viewport of sizes) {
  for (const look of looks) {
    test.describe(`${viewport.width}px, ${look}`, () => {
      test.use({ viewport, colorScheme: look });

      test('a saved report fills the column and keeps its text whole', async ({ page }, testInfo) => {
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
        await page.screenshot({ path: `test-pictures/reports-layout/${viewport.width}-${look}.png`, animations: 'disabled' });
        if (before) return;

        // The run came back with no verdict, and the report says so as its one heading of the first level.
        await expect(report.getByRole('heading', { level: 1 })).toHaveText('No verdict came back for this run');
        await expect(wordsOver(page).getByRole('link')).toHaveText(['Result', 'Who led', 'Turns', 'People', 'Tools', 'Sources', 'Details']);
        for (const name of ['People', 'Tools', 'Sources', 'Details']) {
          await expect(report.getByRole('heading', { level: 2, name, exact: true })).toBeAttached();
        }
        await expect(downloadKey(report)).toBeAttached();

        const layout = await report.evaluate(node => {
          const style = getComputedStyle(node);
          const box = node.getBoundingClientRect();
          return Math.round(box.right - parseFloat(style.paddingRight) - box.left - parseFloat(style.paddingLeft) - (node.offsetWidth - node.clientWidth));
        });
        // The page frame (assets/site-header.css): 1,200 px on a wide window, the gutters' width less on a phone.
        expect.soft(layout).toBe(viewport.width === 1440 ? 1200 : 358);

        const tools = report.locator('#toolbox details');
        await tools.locator('summary').first().click();
        await expect(tools.locator('[data-toolbox-list="page"]')).toBeVisible();
        const cardText = await report.evaluate(node => Array.from(node.querySelectorAll<HTMLElement>('[data-testid="turn-stage"] *, #toolbox [data-toolbox-list="page"] *'))
          .filter(text => text instanceof HTMLElement && text.clientWidth > 0 && getComputedStyle(text).display !== 'inline' && !text.closest('.sr-only')
            // The first and the last station's names may run into the room at their row's ends (ToolboxList.module.scss).
            && !text.closest('[data-toolbox-stations]') && getComputedStyle(text).clipPath === 'none'
            && Array.from(text.childNodes).some(child => child.nodeType === Node.TEXT_NODE && child.textContent?.trim()))
          .map(text => ({ text: text.textContent?.trim(), width: text.clientWidth, scrollWidth: text.scrollWidth })));
        const clipped = cardText.filter(({ width, scrollWidth }) => scrollWidth > width);
        await testInfo.attach('report measurements', { body: JSON.stringify({ layout, clipped }, null, 2), contentType: 'application/json' });
        expect(cardText.length).toBeGreaterThan(0);
        expect.soft(clipped).toEqual([]);

        // Each element past the report's right edge that no scrolling parent holds, by its section, class and words.
        const pastTheEdge = () => report.evaluate(node => {
          const right = node.getBoundingClientRect().left + node.clientLeft + node.clientWidth;
          const held = (el: Element) => {
            for (let up = el.parentElement; up && up !== node; up = up.parentElement) if (getComputedStyle(up).overflowX !== 'visible') return true;
            return false;
          };
          // What a closed fold or a closed panel holds is laid out and not drawn.
          return Array.from(node.querySelectorAll('*'))
            .filter(el => el.getBoundingClientRect().right > right + 0.5 && !held(el) && !el.closest('details:not([open]) > :not(summary)'))
            .map(el => `${el.closest('section')?.id} ${el.tagName}.${el.getAttribute('class')} +${Math.round(el.getBoundingClientRect().right - right)} ${el.textContent?.trim().slice(0, 40)}`);
        });
        expect.soft(await pastTheEdge(), 'the report').toEqual([]);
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
  await expect(stageOf(report)).toBeAttached({ timeout: 60_000 });
  return report;
}

test.describe('the report at 1,440 px', () => {
  test.use({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  // The capture job runs this spec on the base too, which has none of what these check.
  test.skip(before, 'the base build has none of these parts');

  test('the downloads hold every part, turn, name, tool and source of the run, with its marks', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    await expect(report.locator('#turn-2')).toBeAttached();
    await downloadKey(report).click();
    const [htmlFile] = await Promise.all([
      page.waitForEvent('download'),
      report.getByRole('button', { name: 'HTML, the whole run' }).click(),
    ]);
    const html = await readFile((await htmlFile.path())!, 'utf8');
    // The file's own title, then the report's parts in the page's order, every turn whole though the page shows one.
    expect(html).toContain('<h1>Mars Genesis</h1>');
    const headings = Array.from(html.matchAll(/<h2>([^<]*)<\/h2>/g), match => match[1]);
    expect(headings.map(heading => heading.replace(/^(Turn \d+).*/, '$1'))).toEqual([
      'No verdict came back for this run', 'Who led, turn by turn', 'Turn 1', 'Turn 2', 'People', 'Tools', 'Sources', 'Details',
    ]);
    expect(html).toMatch(/<h2>Turn 1, \d{4}: [^<]+<\/h2>/);
    // Each leader's side of a turn under the leader's name.
    expect(html).toMatch(/<p[^>]*>Aria Chen\. /);
    expect(html).toMatch(/<p[^>]*>Dietrich Voss\. /);
    // Every tool of the run, though the page draws its list a window at a time
    // inside a closed fold: the last of the list among them, with its leader.
    for (const tool of ['mars_landing_site_score', 'perchlorate_water_response_score', 'crew_morale_index', 'rover_route_planner']) {
      expect(html, tool).toContain(tool);
    }
    expect(html).toMatch(/rover_route_planner, Dietrich Voss, governance, turn 2\./);
    expect(html).toContain('The reports cite no sources.');
    expect(html).toContain('<p>Scenario: Mars Genesis</p>');
    // A model-written passage keeps its mark, and the file says so once under its title.
    expect(html).toContain('<p data-ai-generated="true">The choice: Build on the plains.</p>');
    expect(html.split('Written by AI models in a Paracosm simulation.')).toHaveLength(2);

    const [pdfFile] = await Promise.all([
      page.waitForEvent('download'),
      report.getByRole('button', { name: 'PDF, for printing' }).click(),
    ]);
    const pdf = await readFile((await pdfFile.path())!);
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  test('the words over the report mark the part a reader goes to', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    await expect(report.locator('#turn-2')).toBeAttached();
    const words = wordsOver(page);
    for (const name of ['Sources', 'Tools', 'Details']) {
      await report.evaluate(node => node.scrollTo({ top: 0, behavior: 'instant' }));
      await expect(words.getByRole('link', { name: 'Result', exact: true })).toHaveAttribute('aria-current', 'location');
      await words.getByRole('link', { name, exact: true }).click();
      // The jump scrolls the report; its scroll events have run once two frames have drawn.
      await expect.poll(() => report.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(words.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'location');
      await expect(words.locator('[aria-current="location"]')).toHaveCount(1);
    }
  });

  test('the download and saved-run menus close by Escape, a press outside and Close', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    const menus = [
      [downloadKey(report), report.getByRole('button', { name: 'HTML, the whole run' }), report.getByRole('heading', { level: 1 })],
      [report.getByRole('button', { name: 'Read another run', exact: true }), report.getByRole('link', { name: /Aria Chen and Dietrich Voss/ }), report.getByRole('heading', { name: 'Details', exact: true })],
    ] as const;
    for (const [key, item, outside] of menus) {
      await key.click();
      await expect(item).toBeVisible();
      await outside.click();
      await expect(item).toBeHidden();
      await key.click();
      await expect(item).toBeVisible();
      await key.locator('xpath=..').getByRole('button', { name: 'Close', exact: true }).click();
      await expect(item).toBeHidden();
      await expect(key).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(item).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(item).toBeHidden();
      await expect(key).toBeFocused();
    }
  });

  test('Back and Forward move between the turns a reader opened', async ({ page }) => {
    const report = await openReport(page, SERVERS.replay);
    const stage = stageOf(report);
    await stage.getByRole('button', { name: /^Turn [12]/ }).first().click();
    const first = await stage.getAttribute('data-turn');
    await expect(page).toHaveURL(new RegExp(`#turn-${first}$`));
    await stage.getByRole('button', { name: /^Turn [12]/ }).first().click();
    const second = await stage.getAttribute('data-turn');
    expect(second).not.toBe(first);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`#turn-${first}$`));
    await expect(stage).toHaveAttribute('data-turn', first!);
    await expect(stage.getByRole('heading', { level: 2 })).toBeFocused();
    await page.goForward();
    await expect(stage).toHaveAttribute('data-turn', second!);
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
    await expect(table.getByRole('columnheader')).toHaveText([/^Actor/, 'Leader', 'Colonists', 'Morale', 'Food Reserve', 'Power', 'Modules', 'Science']);
    // A column's head sorts by it, the best first, and turns the order round at a second press.
    const morale = table.getByRole('columnheader', { name: 'Morale' });
    const shownMorale = async () => (await table.locator('tbody tr').evaluateAll(rows => rows.map(row => Number.parseInt(row.children[3].textContent!, 10))));
    await morale.getByRole('button').click();
    await expect(morale).toHaveAttribute('aria-sort', 'descending');
    await expect(pager.getByText('Page 1 of 12', { exact: true })).toBeVisible();
    expect(await shownMorale()).toEqual((await shownMorale()).sort((a, b) => b - a));
    await morale.getByRole('button').click();
    await expect(morale).toHaveAttribute('aria-sort', 'ascending');
    expect(await shownMorale()).toEqual((await shownMorale()).sort((a, b) => a - b));
    await table.getByRole('columnheader', { name: 'Actor' }).getByRole('button').click();
    await field.fill('7');
    await field.press('Enter');
    await expect(table.locator('tbody tr').first().locator('td').first()).toHaveText('A151');
    await expect(page).toHaveURL(/[?&]leaders-page=7\b/);
    await page.reload();
    await expect(report.getByRole('form', { name: 'Pages of the end table' }).getByText('Page 7 of 12', { exact: true }))
      .toBeVisible({ timeout: 60_000 });
    await field.fill('40');
    await pager.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(pager.getByText('Page 12 of 12', { exact: true })).toBeVisible();
    await expect(report.getByText('There is no page 40. This is page 12.', { exact: true })).toBeVisible();
  });

  test('Read another run opens the saved run a reader picks', async ({ page }) => {
    const listed = await page.request.get(`${COHORTS}/sessions`);
    const { sessions } = await listed.json() as { sessions: Array<{ id: string; scenarioName?: string }> };
    const target = sessions.find(row => row.scenarioName === 'Mars Genesis · 24 leaders');
    expect(target).toBeDefined();
    const report = await openReport(page, COHORTS, 'Mars Genesis · 3 leaders');
    const details = report.locator('#report-details');
    await expect(details.getByRole('definition').filter({ hasText: /^3$/ })).toBeAttached();
    await report.getByRole('button', { name: 'Read another run', exact: true }).click();
    await details.locator(`a[href*="replay=${encodeURIComponent(target!.id)}"]`).click();
    await expect(page).toHaveURL(new RegExp(`[?&]replay=${encodeURIComponent(target!.id)}`));
    await expect(page.getByRole('region', { name: 'Turn-by-turn report' }).locator('#report-details').getByRole('definition').filter({ hasText: /^24$/ }))
      .toBeAttached({ timeout: 60_000 });
  });

  test('a cohort verdict ranks the leaders it judged, and the charts draw the whole cohort', async ({ page }) => {
    const report = await openReport(page, COHORTS, 'Mars Genesis · 4 leaders, 3 ranked');
    await expect(report.getByRole('heading', { level: 1, name: 'Aria Chen ranks first of 3', exact: true })).toBeVisible();
    // The judge's own summary is the reason, and its ranking says why each leader stands where it does.
    await expect(report.getByTestId('cohort-result').getByTestId('result-reason')).toContainText('Three of the four leaders finished and were ranked.');
    const ranking = report.getByTestId('cohort-ranking').getByRole('table');
    await expect(ranking.getByRole('rowheader')).toHaveText(['Aria Chen', 'Dietrich Voss', 'Yuki Tanaka']);
    await expect(ranking.getByRole('row').nth(1).getByRole('cell')).toHaveText(['1', '8.0', '7.0', '6.0', '5.0', 'Recorded reserve at the last turn.']);
    await page.screenshot({ path: 'test-pictures/reports-layout/ranked-1440-light.png', animations: 'disabled' });
    // Pressed, the judge's reasons open in place with what the page has not said yet, and copy as text with the ranking.
    await report.getByTestId('result-reason').getByRole('button', { name: /^The judge’s reasons/ }).click();
    const reasons = report.getByTestId('judge-reasons');
    await expect(reasons.getByText('The steadiest reserve led the cohort.', { exact: true })).toBeVisible();
    await expect(reasons).toContainText('Where they split: How much water each colony kept.');
    await expect(reasons).not.toContainText('Three of the four leaders finished');
    await expect(reasons.getByText('Judged by test-verdict', { exact: true })).toBeVisible();
    await expect(report.locator('#led').getByText('Middle of 4 leaders', { exact: false }).first()).toBeAttached();
    await expect(report.locator('#led [data-cohort-band]').first()).toBeAttached();
    // One turn has no length to draw a line over, and the leaders' middle still shows.
    expect(await report.locator('#led [data-cohort-band] polyline').first().evaluate(line => (line as SVGPolylineElement).getBBox().width)).toBeGreaterThan(4);
    // The run ends on its ranking, and its one turn is one time.
    await expect(page.getByRole('slider', { name: 'Run line' })).toHaveAttribute('aria-valuetext', 'Verdict');
    await expect(report.locator('#report-details').getByRole('definition').filter({ hasText: /^1, \S+ \d+$/ })).toBeAttached();
  });

  test('Watch ends a larger run on the same ranking, with the keys that go on from it', async ({ page }) => {
    const listed = await (await page.request.get(`${COHORTS}/sessions`)).json() as { sessions: Array<{ id: string; scenarioName?: string }> };
    const run = listed.sessions.find(row => row.scenarioName === 'Mars Genesis · 4 leaders, 3 ranked')!;
    for (const size of sizes) {
      await page.setViewportSize(size);
      await page.goto(`${COHORTS}/sim?tab=sim&replay=${encodeURIComponent(run.id)}`);
      const verdict = page.locator('#tabpanel-sim').getByRole('region', { name: 'Verdict', exact: true });
      await expect(verdict.getByRole('heading', { level: 2, name: 'Aria Chen ranks first of 3', exact: true })).toBeVisible({ timeout: 60_000 });
      await expect(verdict.getByTestId('cohort-ranking').getByRole('rowheader')).toHaveText(['Aria Chen', 'Dietrich Voss', 'Yuki Tanaka']);
      const keys = page.locator('#tabpanel-sim');
      for (const name of ['Read the report', 'Talk with the people', 'Change one thing and run it again']) await expect(keys.getByRole('button', { name, exact: true })).toBeAttached();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await verdict.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `test-pictures/reports-layout/ranked-watch-${size.width}-light.png`, animations: 'disabled' });
      await keys.getByRole('button', { name: 'Read the report', exact: true }).click();
      await expect(page.getByRole('region', { name: 'Turn-by-turn report' }).getByRole('heading', { level: 1, name: 'Aria Chen ranks first of 3', exact: true })).toBeVisible();
    }
  });

  test('a run that plays shows its newest colonies, never as the end', async ({ page }) => {
    const report = await openReport(page, COHORTS, 'Mars Genesis · 3 leaders, playing');
    await expect(report.getByRole('heading', { level: 1, name: '3 leaders, turn 1 of 2', exact: true })).toBeVisible();
    await expect(stageOf(report)).toHaveAttribute('data-turn', '1');
    await expect(report.locator('#summary [data-testid="watch-grid"]')).toHaveAttribute('data-final', 'false');
    // Nothing in it speaks of an end that has not come.
    await expect(report.getByTestId('cohort-result').getByTestId('result-reason')).toContainText(/^So far a typical colony has \d+ colonists/);
    expect(await report.innerText()).not.toMatch(/the run ends|ended with|ends with|finished ahead|ended level/);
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
  await expect(fold.locator('summary')).toHaveText('12 sources the reports cite');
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
  // The turn's reports name the same sources, each a link.
  await stageOf(report).getByRole('tab', { name: 'Reports', exact: true }).click();
  await expect(stageOf(report).getByRole('list', { name: 'Sources it cites' }).first().getByRole('listitem')).toHaveCount(12);
  expect(await report.evaluate(node => node.scrollWidth - node.clientWidth), 'a turn’s reports with their sources').toBeLessThanOrEqual(0);
});

test('a leader who met two crises in a turn has both on their side of it, and the other their one', async ({ page }) => {
  test.skip(before, 'the base build lays each event in a row of its own');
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
  await page.evaluate(() => { window.location.hash = 'turn-2'; });
  await expect(stageOf(report)).toHaveAttribute('data-turn', '2');
  expect(given).toBe(true);
  await expect(stageOf(report).getByRole('region', { name: 'Dietrich Voss', exact: true })).toContainText('A second event');
  await expect(stageOf(report).getByRole('region', { name: 'Aria Chen', exact: true })).not.toContainText('A second event');
});
