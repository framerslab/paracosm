/**
 * A forged tool's code, its tests and the judge's words, on a run that keeps
 * each forge's trace.
 *
 * The page talks to the real server over HTTP. The run is written by hand in
 * tests-e2e/support/traced-pair-run.ts, one tool for each way a forge ends,
 * and stored on tests-e2e/support/cohort-run-server.ts. A link names a tool
 * by its number, so each test opens the one it reads. forged-tool-view.spec.ts
 * covers the same view on runs saved before traces.
 *
 * Each picture is saved into test-pictures/forged-tool-view/, which CI uploads.
 */
import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { COHORT_SERVER, LOOKS, PICTURES, WIDTHS, replayUrl, sessionIdByName, useLook, type Look } from '../support/forge-view-pages.js';
import { HABITAT, LANDING, MORALE, RADIATION, RATION, ROVER, SHELTER, WATER } from '../support/pair-run.js';
import {
  LANDING_CODE, LANDING_JUDGE, LANDING_WHY, MORALE_TRACE_BYTES, RADIATION_CODE, RATION_JUDGE, SHELTER_CODE, TRACED_PAIR,
} from '../support/traced-pair-run.js';
import { FIGURES, failures, measureGlyphs, measureTargets, measureText, saidOf, settle, targetFailures } from '../support/readability.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The stored run lives on a local server of its own.');
test.use({ deviceScaleFactor: 2 });

/** The run's tools by their numbers: each actor's in the order it forged them. */
const NUMBERS: Record<string, number> = { [LANDING]: 1, [RATION]: 2, [SHELTER]: 3, [WATER]: 4, [RADIATION]: 5, [ROVER]: 6, [MORALE]: 7, [HABITAT]: 8 };

type Size = (typeof WIDTHS)[number];
const WALKS: Array<{ size: Size; look: Look }> = WIDTHS.flatMap(size => LOOKS.map(look => ({ size, look })));

/** Opens the run with one tool's trace on it, as its link does, with no station kept open from the tool before. */
async function openTool(page: Page, request: APIRequestContext, tool: string, size: { width: number; height: number }, look: Look, more: Record<string, string> = {}): Promise<Locator> {
  if (page.url().startsWith(COHORT_SERVER)) await page.evaluate(() => window.localStorage.removeItem('paracosm:forgeOpenStations'));
  await page.setViewportSize(size);
  await useLook(page, look);
  const url = new URL(replayUrl(COHORT_SERVER, await sessionIdByName(request, COHORT_SERVER, TRACED_PAIR), 'sim'));
  for (const [name, value] of Object.entries({ tool: String(NUMBERS[tool]), ...more })) url.searchParams.set(name, value);
  await page.goto(url.href);
  const trace = page.getByRole('dialog', { name: `${tool}, forged tool ${NUMBERS[tool]}`, exact: true });
  await expect(trace).toBeVisible({ timeout: 60_000 });
  return trace;
}

const keyOf = (trace: Locator, station: string): Locator => trace.locator(`[data-station="${station}"] > button`);
const stationOf = (trace: Locator, station: string): Locator => trace.locator(`[data-station="${station}"]`);

/** Presses a station's key and answers what it opened. */
async function press(trace: Locator, station: string): Promise<Locator> {
  const key = keyOf(trace, station);
  await expect(key).toHaveAttribute('aria-expanded', 'false');
  await key.click();
  await expect(key).toHaveAttribute('aria-expanded', 'true');
  return stationOf(trace, station).getByRole('region').first();
}

/** Every station's state, in the line's order. */
const line = (trace: Locator): Promise<Array<string | null>> =>
  trace.locator('[data-forge-line="trace"] > [data-station]').evaluateAll(all => all.map(one => one.getAttribute('data-state')));

const outcome = (trace: Locator): Locator => trace.locator('[data-forge-outcome]');

const picture = (page: Page, size: { width: number }, look: Look, name: string) =>
  page.screenshot({ path: `${PICTURES}/${size.width}-${look}-parts-${name}.png`, animations: 'disabled' });

/** Nothing but a box of its own scrolls sideways. */
async function expectNoSideways(page: Page, trace: Locator): Promise<void> {
  expect(await trace.evaluate(el => el.scrollWidth - el.clientWidth), 'the trace does not scroll sideways').toBeLessThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'nor does the page').toBeLessThanOrEqual(0);
}

test('Code opens the code as it ran, with its line numbers, Copy code and Wrap lines', async ({ page, request }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { (window as unknown as { copied?: string }).copied = text; } },
    });
  });
  for (const { size, look } of WALKS) {
    await test.step(`${size.width} in the ${look} look`, async () => {
      const trace = await openTool(page, request, LANDING, size, look);
      await expect(stationOf(trace, 'code')).toContainText('10 lines, ran isolated in QuickJS');
      const code = await press(trace, 'code');
      const box = code.getByRole('region', { name: `Code of ${LANDING}, 10 lines`, exact: true });
      await expect(box).toBeVisible();
      const lines = await box.locator('[data-code-line]').evaluateAll(all => all.map(one => (one.textContent === '\n' ? '' : one.textContent)));
      expect(lines.join('\n')).toBe(LANDING_CODE.trimEnd());
      await expect(code.locator('[data-forge-runner]')).toHaveText('Ran isolated in QuickJS. Granted to the code: nothing beyond its inputs.');
      await expectNoSideways(page, trace);
      await picture(page, size, look, 'code');

      // The copy holds the code byte for byte, under a line that says a model wrote it.
      await code.getByRole('button', { name: 'Copy code', exact: true }).click();
      await expect(code.getByRole('status')).toHaveText('Copied');
      // What the key said stands on one line at the narrowest phone too, under the two keys.
      if (size.width < FIGURES.desktopFrom) {
        await page.setViewportSize({ width: 320, height: size.height });
        expect(await code.getByRole('status').evaluate(el => el.getBoundingClientRect().height), 'Copied reads on one line at 320 px').toBeLessThan(30);
        await page.setViewportSize(size);
      }
      const copied = await page.evaluate(() => (window as unknown as { copied?: string }).copied ?? '');
      expect(copied).toBe(`// Written by an AI model during a Paracosm run; model asked for: gpt-5.4-mini. Reviewed by a model, not audited. Check before reuse.\n${LANDING_CODE}`);

      // Long lines scroll inside the box until Wrap lines folds them, and the choice stays on this device.
      const wrap = code.getByRole('switch', { name: 'Wrap lines', exact: true });
      await expect(wrap).toHaveAttribute('aria-checked', 'false');
      await wrap.click();
      await expect(wrap).toHaveAttribute('aria-checked', 'true');
      expect(await box.evaluate(el => el.scrollWidth - el.clientWidth), 'wrapped code does not scroll sideways').toBeLessThanOrEqual(0);
      await page.reload();
      const again = page.getByRole('dialog', { name: `${LANDING}, forged tool 1`, exact: true });
      await expect(again).toBeVisible({ timeout: 60_000 });
      await expect(again.getByRole('switch', { name: 'Wrap lines', exact: true })).toHaveAttribute('aria-checked', 'true');
      await page.evaluate(() => window.localStorage.clear());
    });
  }
});

test('Tests opens each test with its input, the answer the agent expected and the answer the code gave', async ({ page, request }) => {
  test.setTimeout(180_000);
  for (const { size, look } of WALKS) {
    await test.step(`${size.width} in the ${look} look`, async () => {
      const trace = await openTool(page, request, LANDING, size, look);
      const sentence = '2 of 3 tests gave the answer the agent expected.';
      await expect(stationOf(trace, 'tests')).toContainText(sentence);
      const tests = await press(trace, 'tests');
      await expect(tests.getByText(sentence, { exact: true })).toBeVisible();
      await expect(tests.getByText(/A different answer does not fail a tool/)).toBeVisible();
      const rows = tests.getByRole('table', { name: `The tests of ${LANDING}`, exact: true }).locator('[data-test]');
      await expect(rows).toHaveCount(3);
      // The test with another answer comes first, and only its differing field is marked.
      expect(await rows.evaluateAll(all => all.map(row => `${row.getAttribute('data-test')} ${row.getAttribute('data-result')}`)))
        .toEqual(['2 different', '1 matched', '3 matched']);
      const cells = rows.first().getByRole('cell');
      await expect(cells.nth(1)).toContainText('radiation_msv_per_day: 0.67');
      await expect(cells.nth(2)).toContainText('score: 35');
      await expect(cells.nth(3)).toContainText('score: 30.5');
      await expect(cells.nth(3).locator('mark')).toHaveText(['30.5']);
      await expect(cells.nth(4)).toHaveText('Different');
      await expect(rows.nth(1).getByRole('cell').nth(4)).toHaveText('Matched');
      await expectNoSideways(page, trace);
      await picture(page, size, look, 'tests');
    });
  }
});

test('Judge and Request open the judge\'s own words, its four checks and why the agent made the tool', async ({ page, request }) => {
  test.setTimeout(180_000);
  for (const { size, look } of WALKS) {
    await test.step(`${size.width} in the ${look} look`, async () => {
      const trace = await openTool(page, request, LANDING, size, look);
      await expect(outcome(trace)).toHaveText('Passed. The judge approved it.');
      const judge = stationOf(trace, 'judge');
      await expect(judge.getByRole('blockquote')).toHaveText(LANDING_JUDGE);
      await expect(judge.getByText('Reviewed by the judge · model asked for: gpt-5.4-nano', { exact: true })).toBeVisible();
      await expect(judge.getByText('The judge\'s confidence: 0.98 out of 1', { exact: true })).toBeVisible();
      expect(await judge.locator('[data-check]').evaluateAll(all => all.map(one => [...one.children].slice(0, 2).map(part => part.textContent?.trim()).join(': '))))
        .toEqual(['Safe: Yes', 'Correct: Yes', 'Repeatable: Likely', 'Finishes: Likely']);
      await expect(judge.getByText('The judge\'s words were not recorded for this run.')).toHaveCount(0);
      const made = await press(trace, 'request');
      await expect(made.getByRole('heading', { name: 'Why it was made', exact: true })).toBeVisible();
      await expect(made.getByText(LANDING_WHY, { exact: true })).toBeVisible();
      // The forge's own schema gives each field its type, where the run's record names the field alone.
      await expect(made.getByRole('table', { name: 'Input fields', exact: true }).getByRole('cell').filter({ hasText: /^number$/ })).toHaveCount(2);
      await picture(page, size, look, 'judge');
    });
  }
});

test('a rejected tool opens on the judge\'s reasons, and its next attempt leaves the line there', async ({ page, request }) => {
  const trace = await openTool(page, request, RATION, WIDTHS[1], 'dark', { attempt: '1' });
  await expect(outcome(trace)).toHaveText('Rejected by the judge.');
  expect(await line(trace)).toEqual(['reached', 'reached', 'reached', 'stopped', 'notReached']);
  await expect(keyOf(trace, 'judge')).toHaveAttribute('aria-expanded', 'true');
  await expect(stationOf(trace, 'judge').getByRole('blockquote')).toHaveText(RATION_JUDGE);
  await expect(stationOf(trace, 'judge').getByText('Tests the judge marked failed: 2 (its own numbering)', { exact: true })).toBeVisible();
  await expect(stationOf(trace, 'judge').getByRole('link', { name: 'Attempt 2 · Passed', exact: true })).toBeVisible();
  const tests = await press(trace, 'tests');
  await expect(tests.getByText('1 of 2 tests ended with an error.', { exact: true })).toBeVisible();
  const first = tests.locator('[data-test]').first();
  await expect(first).toHaveAttribute('data-result', 'threw');
  await expect(first).toContainText("TypeError: cannot read property 'value' of undefined");
  await picture(page, WIDTHS[1], 'dark', 'rejected');

  // Its second attempt passed: the first one's row stands where it stopped.
  await stationOf(trace, 'judge').getByRole('link', { name: 'Attempt 2 · Passed', exact: true }).click();
  await expect(outcome(trace)).toHaveText('Passed. The judge approved it.');
  await expect(stationOf(trace, 'judge').getByRole('link', { name: 'Attempt 1 · Rejected by the judge', exact: true })).toBeVisible();
});

test('a refused forge stops at Code, with the reason over the code that never ran', async ({ page, request }) => {
  for (const { size, look } of [WALKS[1], WALKS[2]]) {
    await test.step(`${size.width} in the ${look} look`, async () => {
      const trace = await openTool(page, request, SHELTER, size, look);
      await expect(outcome(trace)).toHaveText('Refused. Paracosm runs synchronous code only, and refuses any code that holds the word async or import.');
      expect(await line(trace)).toEqual(['reached', 'stopped', 'notReached', 'notReached', 'notReached']);
      const code = stationOf(trace, 'code');
      await expect(keyOf(trace, 'code')).toHaveAttribute('aria-expanded', 'true');
      await expect(code.getByRole('heading', { name: 'Why it was refused', exact: true })).toBeVisible();
      await expect(code.locator('[data-forge-code]')).toContainText(SHELTER_CODE.split('\n')[0]);
      await expect(code.getByText('This code never ran. The forge stopped before the tests.', { exact: true })).toBeVisible();
      for (const station of ['judge', 'added']) {
        await expect(keyOf(trace, station)).toHaveAttribute('aria-disabled', 'true');
        await expect(stationOf(trace, station)).toContainText('Not reached');
      }
      // The tests never ran, and they open as the agent wrote them.
      await expect(stationOf(trace, 'tests')).toContainText('Not reached');
      const tests = await press(trace, 'tests');
      await expect(tests.getByText('The test did not run.', { exact: true })).toBeVisible();
      await expect(tests.locator('[data-test]')).toHaveAttribute('data-result', 'notRun');
      await picture(page, size, look, 'refused');
    });
  }
});

test('a tool refused at Code and forged again: the next attempt leaves the line under the code, never across it', async ({ page, request }) => {
  for (const width of [768, 1100, 1440]) {
    await test.step(`${width}`, async () => {
      const trace = await openTool(page, request, HABITAT, { width, height: 900 }, 'dark', { attempt: '1' });
      await expect(outcome(trace)).toContainText('Refused.');
      const code = stationOf(trace, 'code');
      await expect(keyOf(trace, 'code')).toHaveAttribute('aria-expanded', 'true');
      const next = code.getByRole('link', { name: 'Attempt 2 · Passed', exact: true });
      await expect(next).toBeVisible();
      const [key, evidence, row] = await Promise.all(
        [keyOf(trace, 'code'), code.getByRole('region').first(), next].map(one => one.boundingBox()));
      expect(evidence!.y, 'the code stands under its station').toBeGreaterThanOrEqual(key!.y + key!.height - 1);
      expect(row!.y, "and the next attempt's row under the code").toBeGreaterThanOrEqual(evidence!.y + evidence!.height - 1);
      await picture(page, { width }, 'dark', 'forged-again');
      await next.click();
      await expect(outcome(trace)).toHaveText('Passed. The judge approved it.');
      await expect(code.getByRole('link', { name: 'Attempt 1 · Refused', exact: true })).toBeVisible();
    });
  }
});

test('a judge that gave no verdict, a tool of tools, cut code and a trace the run did not keep each say so', async ({ page, request }) => {
  test.setTimeout(120_000);
  const notJudged = await openTool(page, request, RADIATION, WIDTHS[1], 'light');
  await expect(outcome(notJudged)).toHaveText("Not judged. The judge's reply could not be read, so the tool was not used.");
  await expect(notJudged.locator('[data-forge-outcome] svg')).toHaveAttribute('data-glyph', 'notJudged');
  await expect(stationOf(notJudged, 'judge')).toContainText("The judge's reply could not be read, so nothing is known of what it said about the code.");
  await expect(stationOf(notJudged, 'judge').locator('[data-check]')).toHaveCount(0);
  // Its code came on one line: it is laid out to read, no line past the box on a desktop, and says so.
  await expect(stationOf(notJudged, 'code')).toContainText('10 lines, ran isolated in QuickJS');
  const laid = await press(notJudged, 'code');
  await expect(laid.locator('[data-code-line]')).toHaveCount(10);
  const text = await laid.locator('[data-code-line]').allInnerTexts();
  expect(text.join('').replace(/\s+/g, '')).toBe(RADIATION_CODE.replace(/\s+/g, ''));
  await expect(laid.locator('[data-code-laid-out]')).toBeVisible();
  expect(await laid.locator('[data-forge-code]').evaluate(el => el.scrollWidth - el.clientWidth), 'the code fits its box').toBeLessThanOrEqual(0);
  await picture(page, WIDTHS[1], 'light', 'laid-out');

  const rover = await openTool(page, request, ROVER, WIDTHS[1], 'light');
  await expect(stationOf(rover, 'code')).toContainText('A chain of 2 steps');
  const chain = await press(rover, 'code');
  await expect(chain.getByText('This tool chains other tools. It has no code of its own.', { exact: true })).toBeVisible();
  await expect(chain.getByRole('listitem')).toHaveText([/terrain.*mars_landing_site_score/, /route.*web_search/]);
  const chainTests = await press(rover, 'tests');
  await expect(chainTests.getByText('The same agent chose the steps, and wrote the tests and the expected answers.', { exact: true })).toBeVisible();

  const water = await openTool(page, request, WATER, WIDTHS[0], 'dark');
  const cut = await press(water, 'code');
  await expect(cut.getByText(/^The first [\d,]+ characters were kept\. The whole is 80 KB\.$/)).toBeVisible();
  await expect(stationOf(water, 'judge')).toContainText('The judge gave no words of its own.');
  await expectNoSideways(page, water);

  // The run kept how this forge ended and where, and none of its parts.
  const morale = await openTool(page, request, MORALE, WIDTHS[1], 'dark');
  await expect(outcome(morale)).toHaveText('Rejected by the judge.');
  expect(await line(morale)).toEqual(['reached', 'reached', 'reached', 'stopped', 'notReached']);
  await expect(morale.getByText('The judge did not approve it.', { exact: true })).toBeVisible();
  const large = await press(morale, 'code');
  await expect(large).toContainText(`This run kept only this forge's outcome and its reason. Its whole record was ${Math.ceil(MORALE_TRACE_BYTES / 1024)} KB.`);
});

test('a link opens a tool with Code and Tests open, and the toolbox names each outcome', async ({ page, request }) => {
  const trace = await openTool(page, request, LANDING, WIDTHS[1], 'dark', { open: 'code,tests' });
  await expect(keyOf(trace, 'code')).toHaveAttribute('aria-expanded', 'true');
  await expect(keyOf(trace, 'tests')).toHaveAttribute('aria-expanded', 'true');
  await expect(trace.locator('[data-forge-code]')).toBeVisible();
  await expect(trace.locator('[data-test]')).toHaveCount(3);
  await trace.getByRole('button', { name: 'Close the trace' }).click();
  await page.getByRole('button', { name: /^Open Forged Toolbox/ }).click();
  const toolbox = page.getByRole('dialog', { name: 'Forged toolbox, 8 tools', exact: true });
  const words = await toolbox.locator('[data-tool-row]').evaluateAll(all =>
    all.map(row => `${row.getAttribute('data-tool-name')}: ${row.querySelector('[data-row-outcome]')?.textContent}`));
  expect(words).toEqual([
    `${LANDING}: Passed`, `${RATION}: Passed`, `${SHELTER}: Refused`, `${WATER}: Passed`, `${RADIATION}: Not judged`, `${ROVER}: Passed`, `${MORALE}: Rejected by the judge`,
    `${HABITAT}: Passed`,
  ]);
  // The longest outcome keeps to its own column, clear of what the tool does and inside its row.
  for (const width of [768, 1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await settle(toolbox);
    const rejected = toolbox.locator(`[data-tool-name="${MORALE}"]`);
    const [row, word, does] = await Promise.all(
      [rejected.getByRole('button'), rejected.locator('[data-row-outcome] > span'), rejected.locator('[data-row-does]')].map(one => one.boundingBox()));
    expect(word!.x + word!.width, `${width}: the outcome ends inside its row`).toBeLessThanOrEqual(row!.x + row!.width + 0.5);
    const beside = word!.y < does!.y + does!.height && does!.y < word!.y + word!.height && does!.x > word!.x;
    if (beside) expect(word!.x + word!.width, `${width}: and before what the tool does`).toBeLessThanOrEqual(does!.x);
    await picture(page, { width }, 'dark', 'toolbox');
  }
});

test('every word, glyph and key of each trace reads at its size and contrast, with every station open', async ({ page, request }) => {
  test.setTimeout(420_000);
  for (const look of LOOKS) {
    for (const tool of [LANDING, RATION, HABITAT, WATER, RADIATION, ROVER, MORALE]) {
      // The first attempt of a tool forged again: rejected by the judge, and refused at Code.
      const more = tool === RATION || tool === HABITAT ? { attempt: '1' } : undefined;
      const trace = await openTool(page, request, tool, WIDTHS[0], look, more);
      const all = trace.getByRole('button', { name: 'Open all stations', exact: true });
      if (await all.count()) await all.click();
      for (const width of [320, 390, 768, 1100, 1440]) {
        await test.step(`${tool} at ${width} in the ${look} look`, async () => {
          await page.setViewportSize({ width, height: width < FIGURES.desktopFrom ? 844 : 900 });
          await page.mouse.move(1, 1);
          await settle(trace);
          const where = `${tool}, ${width}, ${look}`;
          expect.soft(failures(await measureText(page, trace)).map(saidOf), `${where}: every word meets its contrast and size`).toEqual([]);
          expect.soft((await measureGlyphs(page, trace)).filter(g => g.ratio < FIGURES.glyphRatio).map(g => `${g.ratio}:1 ${g.selector}`), `${where}: every glyph and edge reads 4.5:1`).toEqual([]);
          expect.soft(targetFailures(await measureTargets(page, trace), width), `${where}: every control's size`).toEqual([]);
          await expectNoSideways(page, trace);
          if (width === 390 || width === 1440) {
            await trace.evaluate(el => { el.scrollTop = 0; });
            await picture(page, { width }, look, `all-${tool}`);
          }
        });
      }
    }
  }
});
