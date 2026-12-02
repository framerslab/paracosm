/**
 * Records the end-to-end demo against a live Paracosm host, in the order the
 * captioned demo shows it:
 *
 *   1. the landing page: its claim, then "Bring your own what-if" with a
 *      what-if typed in and "Run this what-if" pressed
 *   2. the Run tab: the scenario dropdown, the brief, who leads, Start
 *   3. Watch while the run plays: turns, decisions and the run line
 *   4. Reports: the verdict and the comparison
 *   5. a fork from a turn
 *   6. the run's saved file (Save in the run actions menu) or its replay
 *
 * Every control is found by its role and accessible name (or the test id the
 * end-to-end specs use), never by layout. Each step marks its start and end
 * on the recording's clock, with a kind the edit reads:
 *
 *   show   played at 1x
 *   wait   a compile or a run's turns, sped up in the edit with a speed mark
 *   cut    a page load or a dismissed overlay, dropped from the edit
 *
 * When the host refuses a new run (the day's free runs are spent), the
 * recorder opens the team's saved run that the Run tab or the landing page
 * offers and records its replay instead. Steps that fail are logged and left
 * out; the edit's check fails when a step the demo needs is missing.
 *
 * Usage:
 *   node record-demo.mjs [--host https://paracosm.agentos.sh] [--out output/demo]
 *
 * Output (in --out):
 *   raw.webm        the recording, 1280 by 620 (the edit adds a 100 px caption band)
 *   segments.json   the marks, the run's mode (live or replay) and what was shown
 *   run.json        the run file Save downloaded, when Save was offered
 */

import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, renameSync, writeFileSync, existsSync, rmSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const HOST = arg('host', process.env.DEMO_HOST || 'https://paracosm.agentos.sh').replace(/\/+$/, '');
const OUT = path.resolve(arg('out', path.join(__dirname, 'output', 'demo')));
const VIEW = { width: 1280, height: 620 };
/** The longest a live run is watched before the recorder moves on. */
const RUN_CAP_MS = Number(process.env.DEMO_RUN_CAP_MS || 9 * 60_000);

/** The what-if typed into the landing page. Over 200 characters, the size the demo compiles. */
const WHAT_IF = 'What if a port city of 400,000 closes its harbour for a week after a chemical spill? '
  + 'The mayor must choose: close it fully, reopen one terminal for food and fuel, or send ships to a rival port.';

mkdirSync(OUT, { recursive: true });
const videoDir = path.join(OUT, 'video');
rmSync(videoDir, { recursive: true, force: true });
mkdirSync(videoDir, { recursive: true });

const log = (...words) => console.log('[demo]', ...words);

const browser = await chromium.launch({ headless: process.env.DEMO_HEADED !== '1' });
const ctx = await browser.newContext({
  viewport: VIEW,
  deviceScaleFactor: 1,
  colorScheme: 'dark',
  reducedMotion: 'no-preference',
  acceptDownloads: true,
  recordVideo: { dir: videoDir, size: VIEW },
});
// No onboarding tour and no state from an earlier visit on this browser.
await ctx.addInitScript(() => {
  try {
    const stale = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith('paracosm')) stale.push(key);
    }
    stale.forEach((key) => localStorage.removeItem(key));
    sessionStorage.clear();
    localStorage.setItem('paracosm:tourSeen', '1');
  } catch { /* storage can be blocked; the run still records */ }
});

const page = await ctx.newPage();
const t0 = Date.now();
const now = () => Date.now() - t0;
page.setDefaultTimeout(30_000);
page.on('pageerror', (error) => log('page error:', String(error).slice(0, 200)));

const segments = [];
const shown = { mode: null, startPressed: false, forkShown: false, saved: false, replayHref: null, scenario: null, problems: [] };

/** Runs one step of the demo, marking its span; a failure is logged and the step is left out. */
async function step(id, kind, fn) {
  const segment = { id, kind, start: now(), end: null, ok: false };
  try {
    const result = await fn(segment);
    segment.end = now();
    segment.ok = result !== false;
  } catch (error) {
    segment.end = now();
    segment.error = String(error?.message || error).split('\n')[0].slice(0, 240);
    shown.problems.push(`${id}: ${segment.error}`);
    log(`step ${id} failed: ${segment.error}`);
  }
  segments.push(segment);
  log(`${id} (${kind}) ${(segment.start / 1000).toFixed(1)}s to ${(segment.end / 1000).toFixed(1)}s ${segment.ok ? 'ok' : 'left out'}`);
  return segment.ok;
}

const hold = (ms) => page.waitForTimeout(ms);
/** Whether a control shows within `timeout` ms (isVisible alone does not wait). */
const visible = (locator, timeout = 1500) => locator.first()
  .waitFor({ state: 'visible', timeout })
  .then(() => true, () => false);

/** Scrolls whatever scroller sits under the pointer, in small steps, so the scroll reads on video. */
async function wheel(dy, x = VIEW.width / 2, y = VIEW.height / 2) {
  await page.mouse.move(x, y);
  const stepPx = 90 * Math.sign(dy);
  for (let moved = 0; Math.abs(moved) < Math.abs(dy); moved += stepPx) {
    await page.mouse.wheel(0, stepPx);
    await hold(45);
  }
}

/** Puts a control in the middle of the view with a smooth scroll. */
async function bringIntoView(locator) {
  await locator.first().evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await hold(900);
}

/** Moves the pointer onto a control first, so the press reads on video. */
async function press(locator) {
  const target = locator.first();
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
    await hold(350);
  }
  await target.click();
}

async function dismissConsent() {
  for (const name of ['Reject all', 'Decline']) {
    const key = page.getByRole('button', { name, exact: true });
    if (await visible(key, 800)) {
      await key.first().click().catch(() => {});
      await hold(300);
      return;
    }
  }
}

/** Puts the page and every scrolled panel back at its top, so a tab opens where it starts. */
async function toTop() {
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.querySelectorAll('*').forEach((el) => { if (el.scrollTop > 0) el.scrollTop = 0; });
  });
  await hold(300);
}

/** The header's key for a tab, by its accessible name, else the same row in MORE's menu. */
async function openTab(label) {
  const nav = page.getByRole('navigation', { name: 'Sections', exact: true });
  const link = nav.getByRole('link', { name: label, exact: true });
  if (await visible(link, 2500)) {
    await press(link);
    return;
  }
  const more = nav.getByRole('button').filter({ has: page.locator('[data-more-label]') });
  await press(more);
  await press(page.getByRole('menu', { name: 'Sections', exact: true }).getByRole('menuitem').filter({ hasText: label }));
}

// ── 1. Landing page ──────────────────────────────────────────────────────
await step('load-landing', 'cut', async () => {
  await page.goto(`${HOST}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.getByRole('heading', { level: 1 }).first().waitFor({ state: 'visible', timeout: 30_000 });
  await dismissConsent();
  const open = page.locator('a.lp-open').first();
  if (await visible(open, 4000)) {
    const href = await open.getAttribute('href');
    if (href && !href.includes('__')) shown.replayHref = new URL(href, HOST).toString();
  }
  await hold(600);
});

await step('landing', 'show', async () => {
  await hold(3200);
});

await step('whatif', 'show', async () => {
  const field = page.getByRole('textbox', { name: 'Your what-if' });
  await bringIntoView(field);
  await press(field);
  await page.keyboard.type(WHAT_IF, { delay: 14 });
  await hold(1400);
  await press(page.getByRole('button', { name: 'Run this what-if', exact: true }));
  await hold(500);
});

// ── 2. Run ───────────────────────────────────────────────────────────────
await step('load-run', 'cut', async () => {
  await page.waitForURL(/\/sim/, { timeout: 30_000 });
  await page.getByRole('tablist', { name: 'Run sections', exact: true }).waitFor({ state: 'visible', timeout: 45_000 });
  await dismissConsent();
  await hold(800);
});

await step('brief', 'show', async () => {
  // The what-if lands in Run's own-scenario draft; show it where the page holds it.
  const own = page.getByTestId('write-your-own');
  const heading = page.getByRole('heading', { name: 'Write your own scenario', exact: true });
  if (await visible(own, 6000)) await bringIntoView(own);
  else if (await visible(heading, 1500)) await bringIntoView(heading);
  else return false;
  await hold(3000);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await hold(900);
});

await step('run', 'show', async () => {
  const picker = page.getByRole('button', { name: /^Scenario: / });
  if (await visible(picker, 8000)) {
    shown.scenario = ((await picker.first().getAttribute('aria-label')) || '').replace(/^Scenario: /, '');
    await press(picker);
    const list = page.getByRole('listbox', { name: 'Scenarios', exact: true });
    if (await visible(list, 3000)) {
      const options = list.getByRole('option');
      const count = await options.count();
      for (let i = 0; i < Math.min(count, 4); i += 1) {
        const box = await options.nth(i).boundingBox();
        if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
        await hold(420);
      }
      await hold(600);
    }
    await page.keyboard.press('Escape');
    await hold(700);
  } else {
    const select = page.getByRole('combobox', { name: 'Scenario', exact: true });
    if (await visible(select, 2000)) {
      shown.scenario = await select.first().evaluate((el) => el.selectedOptions?.[0]?.textContent || null);
      await select.first().focus();
      await hold(1500);
    }
  }
  // The brief and who leads: the first screen holds both under the scenario.
  const leaders = page.getByRole('region', { name: 'Leaders', exact: true });
  if (await visible(leaders, 4000)) {
    await bringIntoView(leaders);
    await hold(1800);
    const tabs = leaders.getByRole('tab');
    if (await tabs.count() > 1 && await visible(tabs.nth(1), 800)) {
      await press(tabs.nth(1));
      await hold(1800);
      await press(tabs.nth(0));
      await hold(900);
    }
  }
  await hold(1200);
});

await step('start', 'show', async () => {
  const start = page.getByTestId('start-key');
  await start.first().waitFor({ state: 'visible', timeout: 20_000 });
  await bringIntoView(start);
  const held = await start.first().getAttribute('aria-disabled');
  if (held === 'true') {
    log('Start is held on this host; the team run is recorded instead');
    await hold(1500);
    return false;
  }
  await hold(700);
  await press(start);
  shown.startPressed = true;
  await hold(1200);
});

// A new run when the host takes one, else the saved run it offers.
await step('run-begins', 'wait', async () => {
  if (!shown.startPressed) return false;
  const status = page.getByRole('status', { name: /^Simulation status: (Running|Complete)\b/ });
  const refused = page.getByText(/did not start|is in use|busy|free runs left today: 0|no free runs/i);
  const outcome = await Promise.race([
    status.first().waitFor({ state: 'visible', timeout: 120_000 }).then(() => 'live'),
    refused.first().waitFor({ state: 'visible', timeout: 120_000 }).then(() => 'refused'),
  ]).catch(() => 'timeout');
  log(`after Start: ${outcome}`);
  if (outcome !== 'live') return false;
  shown.mode = 'live';
});

await step('open-replay', 'cut', async () => {
  if (shown.mode === 'live') return false;
  const replayKey = page.getByTestId('replay-key');
  if (await visible(replayKey, 4000)) {
    await press(replayKey);
  } else if (shown.replayHref) {
    await page.goto(shown.replayHref, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  } else {
    throw new Error('no new run and no saved run to replay');
  }
  shown.mode = 'replay';
  await dismissConsent();
  await page.getByRole('slider', { name: 'Run line' }).first().waitFor({ state: 'visible', timeout: 60_000 });
  await hold(800);
});

// ── 3. Watch ─────────────────────────────────────────────────────────────
await step('watch-live', 'wait', async () => {
  if (shown.mode !== 'live') return false;
  // RunStatusBar names the end of a run Complete, or Interrupted when it stopped.
  const done = page.getByRole('status', { name: /^Simulation status: (Complete|Interrupted)\b/ });
  const deadline = Date.now() + RUN_CAP_MS;
  while (Date.now() < deadline) {
    if (await visible(done, 500)) break;
    await hold(4000);
  }
  if (!(await visible(done, 500))) log(`the run was still going after ${RUN_CAP_MS / 1000} s; recording it as it stands`);
  await hold(1500);
});

await step('watch', 'show', async () => {
  const line = page.getByRole('slider', { name: 'Run line' });
  if (!(await visible(line, 15_000))) {
    await hold(6000);
    return;
  }
  await hold(2000);
  const slider = line.first();
  const max = Number(await slider.getAttribute('aria-valuemax')) || 6;
  // A live run was watched as it played; a replay is read turn by turn here.
  const perTurn = shown.mode === 'replay' ? 4200 : 1500;
  await slider.focus();
  await page.keyboard.press('Home');
  await hold(1800);
  for (let turn = 1; turn <= Math.min(max, 8); turn += 1) {
    await page.keyboard.press('ArrowRight');
    await hold(perTurn);
  }
  await page.keyboard.press('End');
  await hold(2200);
});

// Everyone in the run, drawn as a living map: the Visualization tab.
await step('grid', 'show', async () => {
  await openTab('Visualization');
  await hold(1500);
  // The run's summary heads the tab; the living grid of everyone in the run sits under it.
  await wheel(360, VIEW.width / 2, VIEW.height * 0.7);
  await hold(8000);
});

// ── 4. Reports ───────────────────────────────────────────────────────────
await step('reports', 'show', async () => {
  await openTab('Reports');
  const sections = page.getByRole('navigation', { name: 'Report sections', exact: true });
  await sections.first().waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
  await toTop();
  // The top of the report: the leaders side by side, turn by turn.
  await hold(4500);
  await wheel(420);
  await hold(3500);
  const verdict = sections.getByRole('link', { name: /^(Verdict|Summary)$/ }).filter({ visible: true });
  if (await visible(verdict, 3000)) {
    await press(verdict);
    await hold(5000);
  } else {
    await wheel(900);
    await hold(4000);
  }
});

// ── 5. Fork from a turn ──────────────────────────────────────────────────
await step('fork', 'show', async () => {
  const fork = page.getByRole('button', { name: /^Fork at / });
  if (!(await visible(fork, 4000)) || !(await fork.first().isEnabled())) {
    log('no Fork key on this run');
    return false;
  }
  await bringIntoView(fork);
  await press(fork);
  const dialog = page.getByRole('dialog', { name: /^Fork at / });
  await dialog.first().waitFor({ state: 'visible', timeout: 5000 });
  shown.forkShown = true;
  await hold(1200);
  const leader = dialog.getByLabel('Override leader');
  if (await visible(leader, 800)) {
    await leader.first().focus();
    await hold(1600);
  }
  await hold(1400);
  await press(dialog.getByRole('button', { name: 'Close fork modal', exact: true }));
  await hold(800);
});

// ── 6. The run's saved file, or its replay ───────────────────────────────
await step('save', 'show', async () => {
  const actions = page.getByRole('button', { name: 'Open run actions menu', exact: true });
  if (await visible(actions, 3000)) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await hold(600);
    await press(actions);
    const save = page.getByRole('menuitem', { name: 'Save', exact: true });
    if (await visible(save, 2500)) {
      await hold(1400);
      const download = page.waitForEvent('download', { timeout: 15_000 }).catch(() => null);
      await press(save);
      const file = await download;
      if (file) {
        await file.saveAs(path.join(OUT, 'run.json'));
        shown.saved = true;
      }
      await hold(2200);
      return;
    }
    await page.keyboard.press('Escape');
  }
  // No Save on this host: show the replay's own banner, the saved run playing back.
  const banner = page.getByRole('status').filter({ hasText: /^Watching a saved run/i });
  if (await visible(banner, 3000)) {
    await bringIntoView(banner);
    await hold(3500);
    return;
  }
  return false;
});

const video = page.video();
await ctx.close();
await browser.close();
const source = await video?.path();
if (!source || !existsSync(source)) {
  console.error('[demo] the browser wrote no video');
  process.exit(1);
}
renameSync(source, path.join(OUT, 'raw.webm'));
rmSync(videoDir, { recursive: true, force: true });

const record = { host: HOST, view: VIEW, whatIf: WHAT_IF, recordedAt: new Date().toISOString(), ...shown, segments };
writeFileSync(path.join(OUT, 'segments.json'), `${JSON.stringify(record, null, 2)}\n`);
log(`mode ${shown.mode}; ${segments.filter((s) => s.ok).length} of ${segments.length} steps recorded`);
log(`wrote ${path.join(OUT, 'raw.webm')} and segments.json`);
