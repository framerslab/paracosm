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
 * Output (in --out):
 *   digital-twin-first-week.mp4         the clip: 1280 by 720, silent, H.264, captions burned in
 *   digital-twin-first-week.webm        the same clip in VP9, for browsers with no H.264 decoder
 *   digital-twin-first-week-poster.jpg  the result as the run left it, 1280 by 720
 *   digital-twin-first-week.vtt         the same captions as a WebVTT track
 *   segments.json                       the marks, the speed of the wait and what the result showed
 */

import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const HOST = arg('host', process.env.DEMO_HOST || 'https://paracosm.agentos.sh').replace(/\/+$/, '');
const OUT = path.resolve(arg('out', path.join(__dirname, 'output', 'twin')));
const NAME = 'digital-twin-first-week';
const VIEW = { width: 1280, height: 720 };
/** The tab the digital twin API page's run key opens, with the worked example chosen and filled. */
const TAB = '/sim?tab=quickstart&make=twin&twin=product-first-week';
/** The longest the run is waited for. */
const RUN_CAP_MS = 6 * 60_000;
/** The wait for the run plays in at most this many seconds of the clip. */
const WAIT_SECONDS = 10;

/** One caption a part, at most two lines each so they read at the page's column width. */
const CAPTIONS = {
  fields: ['The worked example, filled in:', 'Dana Okafor and a three-step setup'],
  wait: (speed) => ['Run digital twin: 2 turns on the', `demo's keys, shown at ${speed}× speed`],
  result: ['The result: the turns, the decisions', "and the measures of Dana's first week"],
};

const log = (...words) => console.log('[twin-clip]', ...words);

mkdirSync(OUT, { recursive: true });
const videoDir = path.join(OUT, 'video');
rmSync(videoDir, { recursive: true, force: true });
mkdirSync(videoDir, { recursive: true });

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

const marks = { fields: 0, pressed: 0, result: 0, end: 0 };
const shown = { host: HOST, tab: TAB, subject: null, intervention: null, example: null, resultHeading: null, problem: null };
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
  await run.first().click();
  marks.pressed = now();
  log('pressed Run digital twin');

  const result = page.getByRole('heading', { name: 'Digital Twin · Intervention Result' });
  const problem = page.getByText(/Rate limit exceeded|The run failed|could not reach the server|no OpenAI key/i);
  const outcome = await Promise.race([
    result.first().waitFor({ state: 'visible', timeout: RUN_CAP_MS }).then(() => 'result'),
    problem.first().waitFor({ state: 'visible', timeout: RUN_CAP_MS }).then(() => 'problem'),
  ]).catch(() => 'timeout');
  if (outcome !== 'result') {
    shown.problem = outcome === 'problem' ? (await problem.first().textContent())?.trim() ?? 'refused' : `no result in ${RUN_CAP_MS / 1000} s`;
    throw new Error(`the run did not reach its result: ${shown.problem}`);
  }
  marks.result = now();
  shown.resultHeading = await result.first().textContent();
  log(`result after ${((marks.result - marks.pressed) / 1000).toFixed(1)} s`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await hold(1200);
  await page.screenshot({ path: path.join(OUT, `${NAME}-poster.jpg`), type: 'jpeg', quality: 85 });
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
const webm = await video?.path();

if (!ok || !webm || !existsSync(webm)) {
  writeFileSync(path.join(OUT, 'segments.json'), JSON.stringify({ ok: false, marks, shown }, null, 2));
  console.error(`[twin-clip] no clip: ${shown.problem ?? 'no recording'}`);
  process.exit(1);
}

// The edit: the fields at 1×, the wait faster, the result at 1×, each with its caption.
const s = (ms) => (ms / 1000).toFixed(3);
const aStart = Math.max(0, marks.fields - 300);
const aEnd = marks.pressed + 900;
const bEnd = Math.max(aEnd + 1000, marks.result - 300);
const speed = Math.max(4, Math.ceil((bEnd - aEnd) / 1000 / WAIT_SECONDS));
const cEnd = marks.end;

const fontFile = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/System/Library/Fonts/Supplemental/Arial Bold.ttf']
  .find((file) => existsSync(file));
const captionFiles = {
  fields: path.join(OUT, 'caption-fields.txt'),
  wait: path.join(OUT, 'caption-wait.txt'),
  result: path.join(OUT, 'caption-result.txt'),
};
const lines = { fields: CAPTIONS.fields, wait: CAPTIONS.wait(speed), result: CAPTIONS.result };
for (const [part, file] of Object.entries(captionFiles)) writeFileSync(file, lines[part].join('\n'));
const caption = (file) => [
  `drawtext=textfile='${file}'`,
  fontFile ? `fontfile='${fontFile}'` : "font='Sans'",
  'fontsize=46', 'line_spacing=12', 'fontcolor=white',
  'box=1', 'boxcolor=black@0.82', 'boxborderw=22',
  'x=(w-text_w)/2', 'y=h-text_h-56',
].join(':');

const graph = [
  `[0:v]trim=start=${s(aStart)}:end=${s(aEnd)},setpts=PTS-STARTPTS,${caption(captionFiles.fields)}[a]`,
  `[0:v]trim=start=${s(aEnd)}:end=${s(bEnd)},setpts=(PTS-STARTPTS)/${speed},${caption(captionFiles.wait)}[b]`,
  `[0:v]trim=start=${s(bEnd)}:end=${s(cEnd)},setpts=PTS-STARTPTS,${caption(captionFiles.result)}[c]`,
  '[a][b][c]concat=n=3:v=1[out]',
].join(';');
const mp4 = path.join(OUT, `${NAME}.mp4`);
execFileSync('ffmpeg', [
  '-y', '-i', webm, '-filter_complex', graph, '-map', '[out]',
  '-r', '30', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4,
], { stdio: ['ignore', 'inherit', 'inherit'] });

// The same clip in VP9, for a browser with no H.264 decoder (Chromium as Playwright ships it).
const webmOut = path.join(OUT, `${NAME}.webm`);
execFileSync('ffmpeg', [
  '-y', '-i', mp4, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '36', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4', '-an', webmOut,
], { stdio: ['ignore', 'inherit', 'inherit'] });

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
writeFileSync(path.join(OUT, `${NAME}.vtt`), `WEBVTT\n\n${cues.map(([from, to, text], i) => `${i + 1}\n${stamp(from)} --> ${stamp(to)}\n${text.join(' ')}\n`).join('\n')}`);

const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', mp4]).toString().trim());
writeFileSync(path.join(OUT, 'segments.json'), JSON.stringify({
  ok: true,
  recordedAt: new Date().toISOString(),
  marks,
  speed,
  seconds,
  captions: cues.map(([from, to, text]) => ({ from, to, text: text.join(' ') })),
  shown,
}, null, 2));
for (const file of Object.values(captionFiles)) rmSync(file, { force: true });
rmSync(videoDir, { recursive: true, force: true });
log(`clip ${mp4}, ${seconds.toFixed(1)} s, wait at ${speed}×; ${readdirSync(OUT).join(', ')}`);
