/**
 * Records the five demo components in order. Page setup between them is left
 * out of the edit. Each component keeps consecutive show and wait spans so its
 * actions can play at normal speed while compile and turn waits are compressed.
 * If a new run is unavailable, the recorder opens the saved Mars run.
 *
 * Usage:
 *   node record-demo.mjs [--host https://paracosm.agentos.sh] [--out output/demo]
 *
 * Output (in --out):
 *   raw.webm        the recording, 1280 by 620 (the edit adds a 100 px caption band)
 *   segments.json   the marks, the run's mode (live or replay) and what was shown
 */

import { chromium } from 'playwright';
import { openDemoReplay, waitForRunCompletion } from './demo-controls.mjs';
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
if (!Number.isFinite(RUN_CAP_MS) || RUN_CAP_MS < 0) {
  throw new Error('DEMO_RUN_CAP_MS must be a finite, nonnegative number');
}

/** The what-if typed into the landing page. Over 200 characters, the size the demo compiles. */
const DRAFT = 'What if a port city of 400,000 closes its harbour for a week after a chemical spill? '
  + 'The mayor must choose: close it fully, reopen one terminal for food and fuel, or send ships to a rival port. '
  + 'The port authority has to keep food and fuel moving';
const FINISH_BRIEF = ' while protecting dock workers and nearby residents.';
const WHAT_IF = DRAFT + FINISH_BRIEF;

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
// Skip onboarding in the fresh context without clearing the selected scenario on reload.
await ctx.addInitScript(() => {
  try { localStorage.setItem('paracosm:tourSeen', '1'); } catch { /* storage is optional */ }
});

const page = await ctx.newPage();
const t0 = Date.now();
const now = () => Date.now() - t0;
page.setDefaultTimeout(30_000);
page.on('pageerror', (error) => log('page error:', String(error).slice(0, 200)));

const segments = [];
const shown = { mode: null, startPressed: false, forkLeaderSelected: false, compileRefused: false, replayHref: null, scenario: null, problems: [] };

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
const holdUntil = (at) => hold(Math.max(0, at - now()));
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
async function press(locator, beforeClick) {
  const target = locator.first();
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
    await hold(350);
  }
  beforeClick?.();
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
  const otherTabs = ['More', 'Run', 'Watch', 'Reports', 'Studio', 'Visualization', 'Chat', 'Library', 'Settings', 'About', 'FAQ', 'Contact'];
  const more = nav.getByRole('button', { name: new RegExp(`^(${otherTabs.join('|')})$`, 'i') });
  await press(more);
  await press(page.getByRole('menu', { name: 'Sections', exact: true }).getByRole('menuitem', { name: new RegExp(`^${label}\\b`, 'i') }));
}

// Anchor the edit marks to a frame in Playwright's video, whose clock starts at its first paint.
await page.setContent('<body style="background: #000"></body>');
await hold(600);
const syncMs = now();
await page.evaluate(() => { document.body.style.background = '#ff00ff'; });
await hold(500);

// ── 1. Landing page ──────────────────────────────────────────────────────
await step('load-landing', 'cut', async () => {
  await page.goto(`${HOST}/`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.getByRole('heading', { level: 1 }).first().waitFor({ state: 'visible', timeout: 30_000 });
  await dismissConsent();
  const open = page.getByRole('link', { name: 'Open this run in the demo', exact: true });
  if (await visible(open, 4000)) {
    const href = await open.getAttribute('href');
    if (href && !href.includes('__')) shown.replayHref = new URL(href, HOST).toString();
  }
  await hold(600);
});

await step('carry-brief', 'cut', async () => {
  const field = page.getByRole('textbox', { name: 'Your what-if' });
  await bringIntoView(field);
  await field.fill(DRAFT);
  await press(page.getByRole('button', { name: 'Run this what-if', exact: true }));
});

// ── 2. Run ───────────────────────────────────────────────────────────────
await step('load-run', 'cut', async () => {
  await page.waitForURL(/\/sim/, { timeout: 30_000 });
  await page.getByRole('tablist', { name: 'Run sections', exact: true }).waitFor({ state: 'visible', timeout: 45_000 });
  await dismissConsent();
  await page.getByRole('button', { name: 'Write your own', exact: true }).waitFor({ state: 'visible', timeout: 45_000 });
  await hold(800);
});

const builder = page.getByRole('region', { name: 'Make or choose a scenario', exact: true });
const brief = builder.getByRole('textbox', { name: 'Brief', exact: true });
const compiled = builder.getByRole('region', { name: 'Compiled scenario', exact: true });
const compile = builder.getByRole('button', { name: 'Compile', exact: true });
const heading = (name) => page.getByRole('heading', { level: 1, name, exact: true });
const start = page.getByRole('button', { name: /^Start(?: |$)/ });

await step('open-write', 'cut', async () => {
  if (!(await visible(brief))) await press(page.getByRole('button', { name: 'Write your own', exact: true }));
  await brief.waitFor({ state: 'visible' });
  await bringIntoView(brief);
});

const writeAt = now();
await step('write', 'show', async () => {
  if ((await brief.inputValue()).trim() !== DRAFT) throw new Error('the landing brief did not carry over to Run');
  await brief.press('Control+End');
  await page.keyboard.type(FINISH_BRIEF, { delay: 15 });
  await hold(400);
  await press(compile);
});

const compiledOk = await step('compile', 'wait', async () => {
  const progress = builder.getByRole('region', { name: 'Compile progress', exact: true });
  const result = compiled.getByRole('heading', { name: /^Compiled: / });
  const timeout = 315_000;
  await Promise.race([
    result.waitFor({ state: 'visible', timeout }).catch(() => {}),
    builder.getByRole('alert').waitFor({ state: 'visible', timeout }).catch(() => {}),
  ]);
  await hold(250);
  shown.compileRefused = !(await result.isVisible());
  // Keep a readable result or an honest view of the brief when compilation is unavailable.
  return shown.compileRefused ? await progress.isVisible() || await brief.isVisible() : true;
});

await step('read', 'show', async () => {
  if (!compiledOk) return false;
  if (!shown.compileRefused) await bringIntoView(compiled.getByRole('heading', { name: /^Compiled: / }));
  await hold(2550);
  await holdUntil(writeAt + 6850);
});

await hold(400);

await step('ready-run', 'cut', async () => {
  const clear = page.getByRole('button', { name: 'Clear your draft', exact: true });
  if (await visible(clear)) await press(clear);
  const picker = page.getByRole('button', { name: /^Scenario: / });
  await press(picker);
  const mars = page.getByRole('listbox', { name: 'Scenarios', exact: true }).getByRole('option', { name: 'Mars Genesis', exact: true });
  await press(mars);
  await heading('Mars Genesis').waitFor({ state: 'visible', timeout: 45_000 });
  shown.scenario = 'Mars Genesis';
  await toTop();
  await bringIntoView(page.getByRole('region', { name: 'Leaders', exact: true }));
});

await hold(300);
const runAt = now();
await step('leaders', 'show', async () => {
  const leaders = page.getByRole('region', { name: 'Leaders', exact: true });
  await leaders.waitFor({ state: 'visible' });
  await hold(2450);
  const other = leaders.getByRole('tab', { name: /^Show /, selected: false });
  if (await other.first().isVisible()) await press(other);
  await hold(1150);
});

await step('start', 'show', async () => {
  await bringIntoView(start);
  if ((await start.first().getAttribute('aria-disabled')) !== 'true' && await start.first().isEnabled()) {
    await press(start);
    shown.startPressed = true;
  }
  await holdUntil(runAt + 6850);
});

await hold(400);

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

async function loadReplay() {
  await openDemoReplay(page, shown.replayHref);
  await dismissConsent();
  shown.mode = 'replay';
  await hold(800);
}

await step('open-replay', 'cut', async () => {
  if (shown.mode === 'live') return false;
  await loadReplay();
});

// ── 3. Watch ─────────────────────────────────────────────────────────────
const watchAt = now();
await step('watch-live', 'wait', async () => {
  if (shown.mode !== 'live') return false;
  await waitForRunCompletion(page, RUN_CAP_MS);
  await hold(250);
});

async function recordWatch(started = now()) {
  await step('watch', 'show', async () => {
    const line = page.getByRole('slider', { name: 'Run line', exact: true }).first();
    await line.waitFor({ state: 'visible', timeout: 15_000 });
    const pause = page.getByRole('button', { name: 'Pause', exact: true });
    if (await pause.first().isVisible()) await press(pause);
    await line.focus();
    await page.keyboard.press('Home');
    await hold(1100);
    await page.keyboard.press('ArrowRight');
    await hold(1100);
    await page.keyboard.press('ArrowRight');
    await hold(1100);
  });

  await step('grid', 'show', async () => {
    const colonies = page.getByRole('img', { name: /'s colony at turn \d+:/i });
    await colonies.nth(1).waitFor({ state: 'visible' });
    await bringIntoView(colonies);
    await hold(700);
    await holdUntil(started + 6850);
  });

  await hold(400);
}

await recordWatch(watchAt);

// ── 4. Reports ───────────────────────────────────────────────────────────
const sections = page.getByRole('navigation', { name: 'Report sections', exact: true });
const fork = page.getByRole('button', { name: /^Fork at / }).and(page.locator(':enabled'));
async function openReports() {
  await openTab('Reports');
  await sections.first().waitFor({ state: 'visible', timeout: 20_000 });
  await toTop();
}

await step('open-reports', 'cut', async () => {
  await openReports();
  return visible(fork, 10_000);
});
if (!segments.at(-1).ok && shown.mode === 'live') {
  // Some runs do not return a forkable snapshot. Record Watch again on the
  // saved run so its turns, report and fork all come from the same run.
  log('no enabled Fork control on the new run; opening the saved replay');
  if (await step('open-forkable-replay', 'cut', loadReplay)) {
    for (const span of segments.filter(({ id }) => ['watch-live', 'watch', 'grid'].includes(id))) {
      span.kind = 'cut';
      span.ok = false;
    }
    await recordWatch();
    await step('open-replay-reports', 'cut', openReports);
  }
}

await step('reports', 'show', async () => {
  const at = now();
  await hold(2400);
  const summary = sections.getByRole('link', { name: /^(Verdict|Summary)$/ }).filter({ visible: true });
  if (await summary.first().isVisible()) {
    const hash = await summary.first().getAttribute('href');
    const target = hash?.startsWith('#') ? page.locator(hash) : null;
    if (target && await target.count()) await bringIntoView(target);
    else await press(summary);
  } else {
    await wheel(420);
  }
  await holdUntil(at + 6850);
});

await hold(400);

// ── 5. Replay a turn and open its fork ────────────────────────────────────
const line = page.getByRole('slider', { name: 'Run line', exact: true }).first();
await step('return-to-watch', 'cut', async () => {
  await openTab('Watch');
  await line.waitFor({ state: 'visible' });
  await toTop();
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  if (await pause.first().isVisible()) await press(pause);
});

const forkAt = now();
await step('replay', 'show', async () => {
  await line.focus();
  await page.keyboard.press('Home');
  await hold(1100);
  await page.keyboard.press('ArrowRight');
  await hold(1100);
});

await step('fork', 'show', async () => {
  await openTab('Reports');
  if (!(await visible(fork, 3500))) throw new Error('the report has no enabled Fork control');
  await bringIntoView(fork);
  await press(fork);
  const dialog = page.getByRole('dialog', { name: /^Fork at / });
  const leader = dialog.getByRole('combobox', { name: 'Override leader', exact: true });
  const option = leader.getByRole('option', { name: /^Dietrich Voss\b/ });
  await leader.focus();
  await hold(600);
  await leader.selectOption({ label: (await option.innerText()).trim() });
  if (!(await dialog.getByRole('button', { name: 'Fork', exact: true }).isEnabled())) {
    throw new Error('the fork with the selected leader is held');
  }
  shown.forkLeaderSelected = true;
  await holdUntil(forkAt + 6850);
});

// Keep the closing screen in the recording past the final edit mark.
await hold(500);

const video = page.video();
await ctx.close();
await browser.close();
const rawVideo = await video?.path();
if (!rawVideo || !existsSync(rawVideo)) {
  console.error('[demo] the browser wrote no video');
  process.exit(1);
}
renameSync(rawVideo, path.join(OUT, 'raw.webm'));
rmSync(videoDir, { recursive: true, force: true });

const record = { host: HOST, view: VIEW, syncMs, whatIf: WHAT_IF, recordedAt: new Date().toISOString(), ...shown, segments };
writeFileSync(path.join(OUT, 'segments.json'), `${JSON.stringify(record, null, 2)}\n`);
log(`mode ${shown.mode}; ${segments.filter((s) => s.ok).length} of ${segments.length} steps recorded`);
log(`wrote ${path.join(OUT, 'raw.webm')} and segments.json`);
