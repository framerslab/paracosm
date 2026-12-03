/**
 * Edits the recording record-demo.mjs made into the two cuts of the demo:
 *
 *   paracosm-demo-full.mp4   the full demo, two to three minutes
 *   paracosm-demo-hero.mp4   the hero loop, 30 to 45 seconds
 *
 * For each cut: ffmpeg keeps the planned spans of the recording at their
 * speeds (demo-plan.mjs), Remotion adds the title card, the caption band
 * with its speed mark and the end card (src/DemoCut.tsx), and ffmpeg writes
 * the final H.264 file without audio, under the cut's size limit. Beside
 * each video: its WebVTT captions, a poster still, a contact sheet of
 * stills and the stills themselves. The hero also has a GIF, and the full
 * cut has a captioned MP4 per recorded segment in clips/.
 *
 * Usage:
 *   node render-demo.mjs [--in output/demo] [--out output/demo/dist]
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FPS, GIF_FPS, GIF_WIDTH, LIMITS, VIDEO_HEIGHT, WIDTH, chaptersVtt, planFitted, webVtt } from './demo-plan.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const IN = path.resolve(arg('in', path.join(__dirname, 'output', 'demo')));
const OUT = path.resolve(arg('out', path.join(IN, 'dist')));
const PUBLIC = path.join(IN, 'public');

/** Seconds between the stills of each cut's contact sheet. */
const STILL_EVERY = { full: 4, hero: 2 };

const log = (...words) => console.log('[render]', ...words);
const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
const probeSeconds = (file) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim());

const raw = path.join(IN, 'raw.webm');
if (!existsSync(raw)) throw new Error(`no recording at ${raw}`);
if (existsSync(OUT)) {
  if (!statSync(OUT).isDirectory()) throw new Error(`output path is not a directory: ${OUT}`);
  const relative = path.relative(realpathSync(OUT), realpathSync(IN));
  const inputIsOutsideOutput = relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (!inputIsOutsideOutput) {
    throw new Error('output directory must be separate from or inside the recording directory');
  }
}
const record = JSON.parse(readFileSync(path.join(IN, 'segments.json'), 'utf8'));
const [{ bundle }, { renderMedia, selectComposition }] = await Promise.all([
  import('@remotion/bundler'),
  import('@remotion/renderer'),
]);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, 'stills'), { recursive: true });
rmSync(PUBLIC, { recursive: true, force: true });
mkdirSync(path.join(PUBLIC, 'fonts'), { recursive: true });
mkdirSync(path.join(PUBLIC, 'demo'), { recursive: true });
for (const font of ['inter-latin-wght-normal.woff2', 'jetbrains-mono-latin-wght-normal.woff2']) {
  copyFileSync(path.join(ROOT, 'assets', 'fonts', font), path.join(PUBLIC, 'fonts', font));
}

/** Keeps the plan's spans of the recording at their speeds, as one 30 fps file the size of the video area. */
function cutBody(plan, file) {
  if (!plan.pieces.length) throw new Error(`the ${plan.cut} cut has no recorded step to show`);
  const chains = plan.pieces.map((piece, i) => (
    `[0:v]trim=start=${piece.srcStart.toFixed(3)}:end=${piece.srcEnd.toFixed(3)},`
    + `setpts=(PTS-STARTPTS)/${piece.speed},fps=${FPS},`
    + `scale=${WIDTH}:${VIDEO_HEIGHT}:flags=lanczos,setsar=1,`
    + `tpad=stop_mode=clone:stop_duration=2,trim=end_frame=${piece.frames},setpts=PTS-STARTPTS[p${i}]`
  ));
  const joined = `${plan.pieces.map((_, i) => `[p${i}]`).join('')}concat=n=${plan.pieces.length}:v=1:a=0[body]`;
  ffmpeg([
    '-i', raw,
    '-filter_complex', `${chains.join(';')};${joined}`,
    '-map', '[body]', '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-an',
    file,
  ]);
}

/** Writes the final file: H.264, no audio, moov first, re-encoded harder until it is under its limit. */
function finish(source, file, limit, span) {
  for (const crf of [21, 24, 27, 30, 33]) {
    // Limited-range BT.709, the range every browser and player reads the same way.
    ffmpeg([
      ...(span ? ['-ss', span.at.toFixed(6)] : []),
      '-i', source,
      ...(span ? ['-frames:v', String(span.frames)] : []),
      '-vf', 'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p',
      '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-movflags', '+faststart', '-an', file,
    ]);
    const size = statSync(file).size;
    log(`${path.basename(file)} at crf ${crf}: ${(size / 1e6).toFixed(2)} MB`);
    if (size <= limit) return crf;
  }
  throw new Error(`${path.basename(file)} stays over ${limit} bytes`);
}

function renderClips(video, plan) {
  mkdirSync(path.join(OUT, 'clips'), { recursive: true });
  return plan.chapters.map((chapter) => {
    const { component: id } = plan.pieces.find((piece) => plan.titleFrames + piece.from === chapter.start);
    const file = `clips/paracosm-demo-${id}.mp4`;
    const at = Math.floor(chapter.start * 1e6 / FPS) / 1e6;
    finish(video, path.join(OUT, file), LIMITS.clip, { at, frames: chapter.end - chapter.start });
    return { id, file };
  });
}

function renderGif(video) {
  const file = 'paracosm-demo-hero.gif';
  const output = path.join(OUT, file);
  for (const colors of [128, 96, 64, 48, 32, 16]) {
    const filter = `fps=${GIF_FPS},scale=${GIF_WIDTH}:-2:flags=lanczos,split[frames][source];`
      + `[source]palettegen=max_colors=${colors}:stats_mode=diff[palette];`
      + '[frames][palette]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle';
    ffmpeg(['-i', video, '-filter_complex', filter, '-loop', '0', '-an', output]);
    const size = statSync(output).size;
    log(`${file} with ${colors} colours: ${(size / 1e6).toFixed(2)} MB`);
    if (size <= LIMITS.gif) return file;
  }
  throw new Error(`${file} stays over ${LIMITS.gif} bytes`);
}

const manifest = { host: record.host, mode: record.mode, recordedAt: record.recordedAt, problems: record.problems ?? [], cuts: {} };

// The bodies go into the public folder first: the bundler copies that folder when it bundles.
const plans = {};
for (const cut of ['full', 'hero']) {
  const plan = planFitted(record, cut);
  log(`${cut}: ${plan.pieces.map((p) => `${p.id} ${(p.frames / FPS).toFixed(1)}s at ${p.speed}x`).join(', ')}`);
  if (plan.dropped.length) log(`${cut}: left out ${plan.dropped.join(', ')}`);
  cutBody(plan, path.join(PUBLIC, `demo/body-${cut}.mp4`));
  plans[cut] = plan;
}

log(`bundling the compositions (mode ${record.mode ?? 'unknown'})`);
const serveUrl = await bundle({
  entryPoint: path.join(__dirname, 'src', 'index.tsx'),
  publicDir: PUBLIC,
  webpackOverride: (config) => config,
});

for (const cut of ['full', 'hero']) {
  const plan = plans[cut];
  const body = `demo/body-${cut}.mp4`;

  const inputProps = {
    body,
    titleFrames: plan.titleFrames,
    bodyFrames: plan.bodyFrames,
    endFrames: plan.endFrames,
    pieces: plan.pieces.map(({ id, label, from, frames, speed }) => ({ id, label, from, frames, speed })),
    cues: plan.cues,
  };
  const composition = await selectComposition({ serveUrl, id: 'DemoCut', inputProps });
  const rendered = path.join(IN, `rendered-${cut}.mp4`);
  log(`${cut}: rendering ${composition.durationInFrames} frames`);
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    inputProps,
    outputLocation: rendered,
    crf: 14,
    pixelFormat: 'yuv420p',
    imageFormat: 'jpeg',
    jpegQuality: 95,
    colorSpace: 'bt709',
    muted: true,
  });

  const name = `paracosm-demo-${cut}`;
  const video = path.join(OUT, `${name}.mp4`);
  const crf = finish(rendered, video, LIMITS[cut]);
  writeFileSync(path.join(OUT, `${name}.vtt`), webVtt(plan));
  writeFileSync(path.join(OUT, `${name}-chapters.vtt`), chaptersVtt(plan));

  // The poster: the living map when the cut holds it, else Watch.
  const posterPiece = plan.pieces.find((p) => p.id === 'grid') || plan.pieces.find((p) => p.id === 'watch') || plan.pieces[0];
  const posterAt = (plan.titleFrames + posterPiece.from + posterPiece.frames * 0.6) / FPS;
  ffmpeg(['-ss', posterAt.toFixed(3), '-i', video, '-frames:v', '1', '-q:v', '2', path.join(OUT, `${name}-poster.jpg`)]);

  const seconds = probeSeconds(video);
  const every = STILL_EVERY[cut];
  const count = Math.max(1, Math.floor(seconds / every));
  // fps=1/n can hand the tile one frame more than count; leave a slot for it.
  const rows = Math.ceil((count + 1) / 4);
  ffmpeg(['-i', video, '-vf', `fps=1/${every},scale=320:180:flags=lanczos,tile=4x${rows}:padding=6:margin=6:color=0x0a0806`, '-frames:v', '1', path.join(OUT, `${name}-contact.png`)]);
  for (let i = 0; i < count; i += 1) {
    const at = i * every + every / 2;
    ffmpeg(['-ss', at.toFixed(3), '-i', video, '-frames:v', '1', '-q:v', '3', path.join(OUT, 'stills', `${cut}-${String(Math.round(at)).padStart(3, '0')}s.jpg`)]);
  }

  manifest.cuts[cut] = {
    file: `${name}.mp4`,
    seconds,
    bytes: statSync(video).size,
    crf,
    poster: `${name}-poster.jpg`,
    posterAt,
    captions: `${name}.vtt`,
    chapters: `${name}-chapters.vtt`,
    contact: `${name}-contact.png`,
    stillEvery: every,
    dropped: plan.dropped,
    pieces: plan.pieces.map(({ id, component, label, speed, frames, from, caption }) => ({
      id, component, label, speed, seconds: frames / FPS, at: (plan.titleFrames + from) / FPS, caption,
    })),
    cues: plan.cues.map((c) => ({ start: c.start / FPS, end: c.end / FPS, text: c.text })),
    chapterCues: plan.chapters.map((c) => ({ start: c.start / FPS, end: c.end / FPS, text: c.text })),
    titleSeconds: plan.titleFrames / FPS,
    endSeconds: plan.endFrames / FPS,
  };
  if (cut === 'full') manifest.clips = renderClips(video, plan);
  else manifest.gif = renderGif(video);
  rmSync(rendered, { force: true });
}

copyFileSync(path.join(IN, 'segments.json'), path.join(OUT, 'segments.json'));
if (existsSync(path.join(IN, 'run.json'))) copyFileSync(path.join(IN, 'run.json'), path.join(OUT, 'run.json'));
writeFileSync(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
log(`done: ${OUT}`);
