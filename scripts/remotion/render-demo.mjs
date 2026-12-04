/**
 * Edits the recording record-demo.mjs made into the two cuts of the demo:
 *
 *   paracosm-demo-full.mp4   the full demo, up to 60 seconds
 *   paracosm-demo-hero.mp4   the hero loop, up to 25 seconds
 *
 * For each cut: ffmpeg keeps the planned spans of the recording at their
 * speeds (demo-plan.mjs), Remotion adds the title card, the caption band
 * with its speed mark and the end card (src/DemoCut.tsx), and ffmpeg writes
 * the final H.264 file without audio, under the cut's size limit. Beside
 * each video: its WebVTT captions, a poster still, a contact sheet of
 * stills and the stills themselves. The hero also has a GIF, and the full
 * cut has a captioned MP4 per component in clips/.
 *
 * Usage:
 *   node render-demo.mjs [--in output/demo] [--out output/demo/dist]
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FPS, GIF_FPS, GIF_WIDTH, LIMITS, VIDEO_HEIGHT, WIDTH, chaptersVtt, planFitted, recordingOffset, webVtt } from './demo-plan.mjs';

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
const pixels = execFileSync('ffmpeg', [
  '-v', 'error', '-t', '5', '-i', raw,
  '-vf', `crop=2:2,scale=1:1,format=rgb24,fps=${FPS}`, '-an', '-f', 'rawvideo', 'pipe:1',
]);
const clockOffset = recordingOffset(pixels, record.syncMs);
log(`video clock offset: ${clockOffset.toFixed(3)}s`);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, 'stills'), { recursive: true });
rmSync(PUBLIC, { recursive: true, force: true });
mkdirSync(path.join(PUBLIC, 'fonts'), { recursive: true });
mkdirSync(path.join(PUBLIC, 'demo'), { recursive: true });
for (const font of ['inter-latin-wght-normal.woff2', 'jetbrains-mono-latin-wght-normal.woff2']) {
  copyFileSync(path.join(ROOT, 'assets', 'fonts', font), path.join(PUBLIC, 'fonts', font));
}

/** Resamples one continuous component, with frozen first and last frames. */
function cutComponent(component) {
  const { pieces, openFrames, holdFrames } = component;
  const start = pieces[0].srcStart;
  const chains = pieces.map((piece, i) => {
    const open = i === 0 ? openFrames : 0;
    const hold = i === pieces.length - 1 ? holdFrames : 0;
    return `[0:v]trim=start=${(piece.srcStart - start).toFixed(3)}:end=${(piece.srcEnd - start).toFixed(3)},`
      + `setpts=(PTS-STARTPTS)/${piece.speed},fps=${FPS}:eof_action=pass,`
      + `scale=${WIDTH}:${VIDEO_HEIGHT}:flags=lanczos,setsar=1,`
      + `tpad=start_mode=clone:start=${open}:stop_mode=clone:stop=${hold + 2},`
      + `trim=end_frame=${open + piece.frames + hold},setpts=PTS-STARTPTS[p${i}]`;
  });
  const joined = `${pieces.map((_, i) => `[p${i}]`).join('')}concat=n=${pieces.length}:v=1:a=0[body]`;
  const output = path.join(PUBLIC, `demo/${component.id}.mp4`);
  ffmpeg([
    '-ss', (start + clockOffset).toFixed(3), '-t', (pieces.at(-1).srcEnd - start + 0.1).toFixed(3), '-i', raw,
    '-filter_complex', `${chains.join(';')};${joined}`,
    '-map', '[body]', '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-an',
    output,
  ]);
  const frames = Number(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', output,
  ]).toString().trim());
  if (frames !== component.frames) {
    throw new Error(`${component.id}: encoded ${frames} frames, expected ${component.frames}`);
  }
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
  return plan.chapters.map((chapter, index) => {
    const { id } = plan.components[index];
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

// Both cuts reuse the same encoded component footage.
const plans = { full: planFitted(record, 'full'), hero: planFitted(record, 'hero') };
for (const component of plans.full.components) {
  log(`${component.id}: ${component.pieces.map((p) => `${p.id} ${(p.frames / FPS).toFixed(1)}s at ${p.speed.toFixed(1)}x`).join(', ')}`);
  cutComponent(component);
}

log(`bundling the compositions (mode ${record.mode ?? 'unknown'})`);
const [{ bundle }, { renderMedia, renderStill, selectComposition }] = await Promise.all([
  import('@remotion/bundler'),
  import('@remotion/renderer'),
]);
const serveUrl = await bundle({
  entryPoint: path.join(__dirname, 'src', 'index.tsx'),
  publicDir: PUBLIC,
  webpackOverride: (config) => config,
});

for (const cut of ['full', 'hero']) {
  const plan = plans[cut];
  const inputProps = {
    titleFrames: plan.titleFrames,
    bodyFrames: plan.bodyFrames,
    endFrames: plan.endFrames,
    components: plan.components,
    cues: plan.cues,
  };
  const composition = await selectComposition({ serveUrl, id: 'DemoCut', inputProps });
  if (cut === 'hero') {
    // Exercise the caption on frame zero, where there is no title card to warm the fonts.
    await renderStill({
      composition, serveUrl, inputProps, frame: 0, imageFormat: 'jpeg',
      output: path.join(OUT, 'stills', 'hero-opening.jpg'),
    });
  }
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

  // The poster uses the settled view of the living map.
  const watch = plan.components.find((component) => component.id === 'watch');
  const posterAt = (plan.titleFrames + watch.from + watch.frames - FPS) / FPS;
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
    components: plan.components,
    pieces: plan.components.flatMap(({ pieces }) => pieces),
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
writeFileSync(path.join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
log(`done: ${OUT}`);
