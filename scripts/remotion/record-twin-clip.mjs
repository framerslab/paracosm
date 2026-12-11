/**
 * Records the digital twin API page's clip: the docs' worked example (Dana
 * Okafor and a three-step setup) run in the demo's Digital twin tab on a live
 * host, from the filled fields to the result.
 *
 * It opens the tab the page's Run a digital twin key opens
 * (/sim?tab=quickstart&make=twin&twin=product-first-week), holds on the filled
 * fields, presses Run digital twin, waits for the result and holds on it. The
 * edit keeps the fields and the result at normal speed and plays the wait for
 * the run faster, with one caption a part burned in. A run that does not reach
 * its result records nothing: the clip shows a real run or none.
 *
 * Usage:
 *   node record-twin-clip.mjs [--host https://paracosm.agentos.sh] [--out output/twin]
 *
 * The hosted demo runs one simulation a visitor a day on its own keys. With
 * TWIN_OPENAI_KEY set, the tab runs on that key instead, as a visitor's key
 * from Settings does, and the wait's caption leaves out the demo's keys.
 *
 * Output (in --out):
 *   digital-twin-first-week.mp4         the clip: 1280 by 720, silent, H.264, captions burned in
 *   digital-twin-first-week.webm        the same clip in VP9, for browsers with no H.264 decoder
 *   digital-twin-first-week-poster.jpg  the result as the run left it, 1280 by 720
 *   digital-twin-first-week.vtt         the same captions as a WebVTT track
 *   segments.json                       the marks, the speed of the wait and what the result showed
 *
 * The files are made in a folder of their own and moved into --out only once
 * all of them are made, so a run or an edit that fails leaves the last clip
 * whole; it writes last-failure.json instead.
 */

import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** An option's value; an option given with no value stops the script before anything runs. */
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const value = process.argv[i + 1];
  if (!value || value.startsWith('--')) {
    console.error(`[twin-clip] --${name} needs a value`);
    process.exit(2);
  }
  return value;
}

const HOST = arg('host', process.env.DEMO_HOST || 'https://paracosm.agentos.sh').replace(/\/+$/, '');
const OUT = path.resolve(arg('out', path.join(__dirname, 'output', 'twin')));
const NAME = 'digital-twin-first-week';
/** An OpenAI key of the recorder's own, or empty for the demo's keys. */
const OWN_KEY = process.env.TWIN_OPENAI_KEY || '';
/**
 * A recording kept from an earlier run, edited again with no new run:
 * --edit <file.webm> --cuts <fields start>,<wait start>,<wait end>,<end> in seconds.
 */
/** The run was on a key of the recorder's own (an --edit of such a run passes --own-key). */
const ON_OWN_KEY = Boolean(OWN_KEY) || process.argv.includes('--own-key');
const EDIT = arg('edit', '');
const CUTS = arg('cuts', '');
const VIEW = { width: 1280, height: 720 };
/** The tab the digital twin API page's run key opens, with the worked example chosen and filled. */
const TAB = '/sim?tab=quickstart&make=twin&twin=product-first-week';
/** The longest the run is waited for. */
const RUN_CAP_MS = 6 * 60_000;
/** The wait for the run plays in at most this many seconds of the clip. */
const WAIT_SECONDS = 10;
/** The turns the tab's twin run takes, as the wait's caption says. */
const TURNS = 2;

/** One caption a part, at most two lines each so they read at the page's column width. */
const CAPTIONS = {
  fields: ['The worked example, filled in:', 'Dana Okafor and a three-step setup'],
  wait: (speed) => ON_OWN_KEY
    ? [`Run digital twin: ${TURNS} turns,`, `shown at ${speed}× speed`]
    : [`Run digital twin: ${TURNS} turns on the`, `demo's keys, shown at ${speed}× speed`],
  result: ['The result: the turns, the decisions', "and the measures of Dana's first week"],
};

const log = (...words) => console.log('[twin-clip]', ...words);

mkdirSync(OUT, { recursive: true });
/** This run's own folders: the new files, and (on a live run) the raw recording. Only these are removed. */
const stage = mkdtempSync(path.join(OUT, '.stage-'));
let videoDir = null;
/** A run or an edit that fails leaves the last clip as it was and says why beside it. */
function giveUp(problem, extra = {}) {
  rmSync(stage, { recursive: true, force: true });
  writeFileSync(path.join(OUT, 'last-failure.json'), JSON.stringify({ at: new Date().toISOString(), problem, ...extra }, null, 2));
  console.error(`[twin-clip] no clip: ${problem}`);
  process.exit(1);
}

let marks = { fields: 0, pressed: 0, result: 0, end: 0 };
const shown = { host: HOST, tab: TAB, subject: null, intervention: null, example: null, resultHeading: null, problem: null };
let webm;
if (EDIT) {
  const [fieldsAt, waitAt, waitEnd, endAt] = CUTS.split(',').map((v) => Math.round(Number(v) * 1000));
  if (![fieldsAt, waitAt, waitEnd, endAt].every(Number.isFinite)) throw new Error('--cuts takes four times in seconds');
  // The marks the edit below cuts at these times.
  marks = { fields: fieldsAt + 300, pressed: waitAt - 900, result: waitEnd + 300, end: endAt };
  // The recording is read and never moved or removed.
  webm = path.resolve(EDIT);
  if (!existsSync(webm)) giveUp(`--edit ${EDIT}: no such file`);
  // The new files replace the old ones in --out at the end, so a source among them would be lost.
  const outputs = [`${NAME}.mp4`, `${NAME}.webm`, `${NAME}-poster.jpg`, `${NAME}.vtt`, 'segments.json'].map((file) => path.join(OUT, file));
  if (outputs.includes(webm)) giveUp(`--edit ${EDIT} is one of the files the edit writes; copy it elsewhere first`);
} else {
  videoDir = mkdtempSync(path.join(OUT, '.recording-'));
  const browser = await chromium.launch({ headless: process.env.DEMO_HEADED !== '1' });
  const ctx = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
    recordVideo: { dir: videoDir, size: VIEW },
  });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('paracosm:tourSeen', '1'); } catch { /* storage is optional */ }
  });
  // A run on an OpenAI key of the recorder's own (TWIN_OPENAI_KEY), held in
  // the tab as Settings holds a visitor's key: the hosted demo's daily run
  // limit does not apply to it. The key is never drawn on screen.
  if (OWN_KEY) {
    await ctx.addInitScript((key) => {
      try { window.sessionStorage.setItem('paracosm:keyOverrides', JSON.stringify({ openai: key })); } catch { /* storage off: the demo's keys */ }
    }, OWN_KEY);
  }
  const page = await ctx.newPage();
  const t0 = Date.now();
  const now = () => Date.now() - t0;
  page.on('pageerror', (error) => log('page error:', String(error).slice(0, 200)));

  const hold = (ms) => page.waitForTimeout(ms);
  const visible = (locator, timeout = 1500) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);

  async function dismissConsent() {
    for (const name of ['Reject all', 'Decline']) {
      const key = page.getByRole('button', { name, exact: true });
      if (await visible(key, 2500)) {
        await key.first().click().catch(() => {});
        await hold(300);
        return;
      }
    }
  }

  let ok = false;

  try {
    log(`open ${HOST}${TAB}`);
    for (let attempt = 0; ; attempt += 1) {
      try {
        await page.goto(HOST + TAB, { waitUntil: 'domcontentloaded', timeout: 45_000 });
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await hold(5000);
      }
    }
    await dismissConsent();
    const run = page.getByRole('button', { name: 'Run digital twin', exact: true });
    await run.first().waitFor({ state: 'visible', timeout: 30_000 });
    const subject = page.getByRole('group', { name: 'Subject', exact: true });
    const change = page.getByRole('group', { name: 'Intervention', exact: true });
    shown.subject = await subject.getByLabel('Name', { exact: true }).inputValue();
    shown.intervention = await change.getByLabel('Name', { exact: true }).inputValue();
    shown.example = await page.getByTestId('twin-example-blurb').textContent().catch(() => null);
    if (shown.subject !== 'Dana Okafor' || shown.intervention !== 'Three-step setup') {
      throw new Error(`the tab did not open on the worked example: subject "${shown.subject}", intervention "${shown.intervention}"`);
    }
    // The card's heading at the top of the view, so the fields and the key are in frame.
    await page.getByRole('heading', { name: 'Run a digital twin', exact: true }).first()
      .evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await hold(600);
    marks.fields = now();
    await hold(3500);

    const box = await run.first().boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 14 });
      await hold(400);
    }
    // The run's own answer decides: the server's error as it gave it, or an
    // artifact that finished all its turns. A stopped run shows the same
    // result heading, so the heading is only the sign the view is ready.
    const answered = page.waitForResponse(
      (res) => res.url().includes('/api/quickstart/simulate-intervention') && res.request().method() === 'POST',
      { timeout: RUN_CAP_MS },
    );
    await run.first().click();
    marks.pressed = now();
    log('pressed Run digital twin');

    const response = await answered.catch(() => null);
    if (!response) {
      shown.problem = `no answer in ${RUN_CAP_MS / 1000} s`;
      throw new Error(shown.problem);
    }
    const body = await response.json().catch(() => null);
    if (!response.ok()) {
      shown.problem = typeof body?.error === 'string' && body.error.trim() ? body.error.trim() : `HTTP ${response.status()}`;
      throw new Error(`the run failed: ${shown.problem}`);
    }
    const artifact = body?.artifact;
    if (!artifact) shown.problem = 'the answer held no run';
    else if (artifact.providerError) shown.problem = `the run ended with a provider error: ${artifact.providerError.message || artifact.providerError.kind}`;
    else if (artifact.aborted) shown.problem = 'the run was stopped before it finished';
    else {
      const turns = (artifact.trajectory?.timepoints ?? artifact.trajectory?.points ?? []).length;
      if (turns !== TURNS) shown.problem = `the run took ${turns} turns, not ${TURNS}`;
    }
    if (shown.problem) throw new Error(shown.problem);

    const result = page.getByRole('heading', { name: 'Digital Twin · Intervention Result' });
    await result.first().waitFor({ state: 'visible', timeout: 30_000 });
    marks.result = now();
    shown.resultHeading = await result.first().textContent();
    log(`result after ${((marks.result - marks.pressed) / 1000).toFixed(1)} s`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await hold(1200);
    await page.screenshot({ path: path.join(stage, `${NAME}-poster.jpg`), type: 'jpeg', quality: 85 });
    await hold(3000);
    await page.mouse.move(VIEW.width / 2, VIEW.height / 2);
    for (let moved = 0; moved < 540; moved += 90) {
      await page.mouse.wheel(0, 90);
      await hold(60);
    }
    await hold(3500);
    marks.end = now();
    ok = true;
  } catch (error) {
    shown.problem ??= String(error?.message || error).split('\n')[0].slice(0, 240);
    log('failed:', shown.problem);
  }

  const video = page.video();
  await ctx.close();
  await browser.close();
  webm = await video?.path();

  if (!ok || !webm || !existsSync(webm)) {
    // The raw recording stays in its folder for an --edit.
    giveUp(shown.problem ?? 'no recording', { marks, shown, recording: webm ?? null });
  }
}

// The edit: the fields at 1×, the wait faster, the result at 1×, each with its caption.
const s = (ms) => (ms / 1000).toFixed(3);
const aStart = Math.max(0, marks.fields - 300);
const aEnd = marks.pressed + 900;
const bEnd = Math.max(aEnd + 1000, marks.result - 300);
const speed = Math.max(4, Math.ceil((bEnd - aEnd) / 1000 / WAIT_SECONDS));
const cEnd = marks.end;
// Each part must last: cuts too close together would play a part backwards.
if (!(aStart < aEnd && aEnd < bEnd && bEnd < cEnd)) {
  giveUp(`the cuts leave a part with no length: fields ${s(aStart)} to ${s(aEnd)}, wait to ${s(bEnd)}, result to ${s(cEnd)}`);
}

const lines = { fields: CAPTIONS.fields, wait: CAPTIONS.wait(speed), result: CAPTIONS.result };
// Each caption drawn by the browser as a picture the size of the clip, its
// box at the foot, and laid over its part: the edit needs no font support
// in ffmpeg.
const captionFiles = {
  fields: path.join(stage, 'caption-fields.png'),
  wait: path.join(stage, 'caption-wait.png'),
  result: path.join(stage, 'caption-result.png'),
};
let seconds = 0;
try {
{
  const drawer = await chromium.launch();
  const card = await drawer.newPage({ viewport: VIEW, deviceScaleFactor: 1 });
  for (const [part, file] of Object.entries(captionFiles)) {
    await card.setContent(`<!doctype html><html><body style="margin:0;background:transparent;width:${VIEW.width}px;height:${VIEW.height}px;position:relative">
      <div style="position:absolute;left:50%;bottom:56px;transform:translateX(-50%);background:rgba(0,0,0,0.82);color:#fff;
        font:700 46px/1.26 -apple-system,'Helvetica Neue',Arial,sans-serif;padding:22px 30px;text-align:center;white-space:nowrap"></div></body></html>`);
    await card.locator('div').evaluate((el, text) => { el.innerText = text; }, lines[part].join('\n'));
    await card.screenshot({ path: file, omitBackground: true });
  }
  await drawer.close();
}

const graph = [
  `[0:v]trim=start=${s(aStart)}:end=${s(aEnd)},setpts=PTS-STARTPTS[a0];[a0][1:v]overlay=0:0:shortest=1[a]`,
  `[0:v]trim=start=${s(aEnd)}:end=${s(bEnd)},setpts=(PTS-STARTPTS)/${speed}[b0];[b0][2:v]overlay=0:0:shortest=1[b]`,
  `[0:v]trim=start=${s(bEnd)}:end=${s(cEnd)},setpts=PTS-STARTPTS[c0];[c0][3:v]overlay=0:0:shortest=1[c]`,
  '[a][b][c]concat=n=3:v=1[out]',
].join(';');
const mp4 = path.join(stage, `${NAME}.mp4`);
execFileSync('ffmpeg', [
  '-y', '-i', webm,
  '-loop', '1', '-i', captionFiles.fields, '-loop', '1', '-i', captionFiles.wait, '-loop', '1', '-i', captionFiles.result,
  '-filter_complex', graph, '-map', '[out]',
  '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4,
], { stdio: ['ignore', 'inherit', 'inherit'] });

// The same clip in VP9, for a browser with no H.264 decoder (Chromium as Playwright ships it).
const webmOut = path.join(stage, `${NAME}.webm`);
execFileSync('ffmpeg', [
  '-y', '-i', mp4, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '36', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-an', webmOut,
], { stdio: ['ignore', 'inherit', 'inherit'] });

// An edit has no screenshot of the result: its poster is the result's first
// frames as the edit shows them, once the view has settled.
if (!existsSync(path.join(stage, `${NAME}-poster.jpg`))) {
  execFileSync('ffmpeg', [
    '-y', '-ss', s(Math.min(bEnd + 1200, cEnd - 100)), '-i', webm, '-frames:v', '1', '-vf', `scale=${VIEW.width}:${VIEW.height}`, '-q:v', '3',
    path.join(stage, `${NAME}-poster.jpg`),
  ], { stdio: ['ignore', 'inherit', 'inherit'] });
}

// The same lines as a captions track, at the times the edit shows them.
const aSeconds = (aEnd - aStart) / 1000;
const bSeconds = (bEnd - aEnd) / 1000 / speed;
const cSeconds = (cEnd - bEnd) / 1000;
const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  const hh = String(Math.floor(ms / 3_600_000)).padStart(2, '0');
  const mm = String(Math.floor(ms / 60_000) % 60).padStart(2, '0');
  const ss = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}.${String(ms % 1000).padStart(3, '0')}`;
};
const cues = [
  [0, aSeconds, lines.fields],
  [aSeconds, aSeconds + bSeconds, lines.wait],
  [aSeconds + bSeconds, aSeconds + bSeconds + cSeconds, lines.result],
];
writeFileSync(path.join(stage, `${NAME}.vtt`), `WEBVTT\n\n${cues.map(([from, to, text], i) => `${i + 1}\n${stamp(from)} --> ${stamp(to)}\n${text.join(' ')}\n`).join('\n')}`);

seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', mp4]).toString().trim());
writeFileSync(path.join(stage, 'segments.json'), JSON.stringify({
  ok: true,
  recordedAt: new Date().toISOString(),
  marks,
  speed,
  seconds,
  captions: cues.map(([from, to, text]) => ({ from, to, text: text.join(' ') })),
  shown,
}, null, 2));
if (!(seconds > 0)) throw new Error(`the clip came out with no length (${seconds} s)`);
} catch (error) {
  giveUp(String(error?.message || error).split('\n')[0].slice(0, 240), { recording: webm });
}

// Every file is made: move them in together, then remove this run's own folders.
const made = [`${NAME}.mp4`, `${NAME}.webm`, `${NAME}-poster.jpg`, `${NAME}.vtt`, 'segments.json'];
for (const file of made) renameSync(path.join(stage, file), path.join(OUT, file));
rmSync(stage, { recursive: true, force: true });
if (videoDir) rmSync(videoDir, { recursive: true, force: true });
rmSync(path.join(OUT, 'last-failure.json'), { force: true });
log(`clip ${path.join(OUT, `${NAME}.mp4`)}, ${seconds.toFixed(1)} s, wait at ${speed}×; ${readdirSync(OUT).join(', ')}`);
