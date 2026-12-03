/**
 * Checks the two cuts render-demo.mjs wrote, from the files themselves:
 * H.264 at 1280 by 720 with no audio track, each cut's length and size,
 * a poster, a contact sheet, a WebVTT file whose cues are the burned-in
 * captions, the hero GIF, and one captioned clip per full-cut segment.
 * Exits 1 on any failure.
 *
 * A cut recorded from the team's saved run (the host took no new run) has
 * no live run's turns to show, so it may fall short of its length: that is
 * reported as a warning down to a floor, and fails below it.
 *
 * Usage: node check-demo.mjs [--dist output/demo/dist]
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILDER_REQUIRED, CAPTION_MAX, FPS, GIF_FPS, GIF_WIDTH, HEIGHT, LENGTHS, LIMITS, REQUIRED, WIDTH } from './demo-plan.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf('--dist');
const DIST = path.resolve(i > -1 ? process.argv[i + 1] : path.join(__dirname, 'output', 'demo', 'dist'));
/** The shortest a cut from a saved run may be. */
const REPLAY_FLOOR = { full: 95, hero: 25 };

const failures = [];
const warnings = [];
const fail = (line) => { failures.push(line); console.log(`FAIL ${line}`); };
const warn = (line) => { warnings.push(line); console.log(`WARN ${line}`); };
const pass = (line) => console.log(`ok   ${line}`);

const manifest = JSON.parse(readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
console.log(`host ${manifest.host}, mode ${manifest.mode}, recorded ${manifest.recordedAt}`);
for (const problem of manifest.problems) console.log(`note ${problem}`);

function vttCues(file) {
  const text = readFileSync(file, 'utf8').replace(/\r/g, '');
  if (!text.startsWith('WEBVTT')) return null;
  return text.split('\n\n').slice(1).filter(Boolean).map((block) => {
    const lines = block.split('\n').filter((line) => line.trim() !== '');
    const timing = lines.find((line) => line.includes('-->'));
    const [start, end] = timing.split('-->').map((t) => {
      const [h, m, s] = t.trim().split(':');
      return Number(h) * 3600 + Number(m) * 60 + Number(s);
    });
    return { start, end, text: lines.slice(lines.indexOf(timing) + 1).join(' ').trim() };
  });
}

function inspect(name, relativeFile, limit, countFrames = false) {
  if (typeof relativeFile !== 'string') { fail(`${name}: no file in the manifest`); return null; }
  const file = path.join(DIST, relativeFile);
  if (!existsSync(file)) { fail(`${name}: ${relativeFile} is missing`); return null; }

  const bytes = statSync(file).size;
  const size = `${(bytes / 1e6).toFixed(2)} MB`;
  if (bytes > 0 && bytes <= limit) pass(`${name}: ${size}, at most ${limit / 1e6} MB`);
  else fail(`${name}: ${size}, expected a nonempty file of at most ${limit / 1e6} MB`);

  const probe = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', ...(countFrames ? ['-count_frames'] : []),
    '-show_entries', 'stream=codec_type,codec_name,width,height,pix_fmt,nb_frames,nb_read_frames:format=duration', '-of', 'json', file,
  ]).toString());
  const [video] = probe.streams;
  if (probe.streams.length !== 1 || video?.codec_type !== 'video') {
    fail(`${name}: expected one video stream and no other streams`);
    return null;
  }
  return { video, seconds: Number(probe.format.duration) };
}

function checkMp4(name, media) {
  const { video } = media;
  if (video.codec_name === 'h264' && video.width === WIDTH && video.height === HEIGHT && video.pix_fmt === 'yuv420p') {
    pass(`${name}: H.264 ${WIDTH} by ${HEIGHT}, yuv420p, no audio`);
  } else fail(`${name}: expected H.264 yuv420p at ${WIDTH} by ${HEIGHT}, got ${JSON.stringify(video)}`);
}

for (const cut of ['full', 'hero']) {
  const entry = manifest.cuts[cut];
  if (!entry) { fail(`${cut}: no cut in the manifest`); continue; }
  const media = inspect(cut, entry.file, LIMITS[cut]);
  if (!media) continue;
  checkMp4(cut, media);
  const { seconds } = media;
  const [low, high] = LENGTHS[cut];
  if (seconds >= low && seconds <= high) pass(`${cut}: ${seconds.toFixed(1)} s, inside ${low} to ${high} s`);
  else if (manifest.mode === 'replay' && seconds >= REPLAY_FLOOR[cut] && seconds <= high) warn(`${cut}: ${seconds.toFixed(1)} s from the saved run, under ${low} s`);
  else fail(`${cut}: ${seconds.toFixed(1)} s, outside ${low} to ${high} s`);

  for (const extra of [entry.poster, entry.contact]) {
    if (existsSync(path.join(DIST, extra)) && statSync(path.join(DIST, extra)).size > 0) pass(`${cut}: ${extra}`);
    else fail(`${cut}: ${extra} is missing`);
  }

  const vttFile = path.join(DIST, entry.captions);
  const cues = existsSync(vttFile) ? vttCues(vttFile) : null;
  if (!cues) fail(`${cut}: ${entry.captions} is missing or not WebVTT`);
  else {
    const same = cues.length === entry.cues.length && cues.every((cue, n) => cue.text === entry.cues[n].text
      && Math.abs(cue.start - entry.cues[n].start) < 0.05 && Math.abs(cue.end - entry.cues[n].end) < 0.05);
    if (same) pass(`${cut}: ${cues.length} WebVTT cues match the burned-in captions`);
    else fail(`${cut}: the WebVTT cues differ from the burned-in captions`);
    const long = cues.filter((cue) => cue.text.length > CAPTION_MAX);
    if (long.length) fail(`${cut}: caption over ${CAPTION_MAX} characters: ${long.map((c) => c.text).join(' | ')}`);
    const late = cues.filter((cue) => cue.end > seconds + 0.1);
    if (late.length) fail(`${cut}: ${late.length} cue(s) end after the video`);
    if (/[—§]/.test(cues.map((c) => c.text).join(''))) fail(`${cut}: a caption holds an em dash or a section symbol`);
  }

  const shown = new Set(entry.pieces.map((p) => p.id));
  const required = cut === 'full' ? [...REQUIRED, ...BUILDER_REQUIRED, 'fork', 'save'] : REQUIRED;
  const missing = required.filter((id) => !shown.has(id));
  if (missing.length) fail(`${cut}: the cut does not show ${missing.join(', ')}`);
  else pass(`${cut}: shows ${[...new Set(entry.pieces.map((p) => p.id))].join(', ')}`);
  const sped = entry.pieces.filter((p) => p.speed > 1).map((p) => `${p.id} ${p.speed}x`);
  console.log(`     ${cut} speed marks: ${sped.join(', ') || 'none'}`);
}

const gif = inspect('hero GIF', manifest.gif, LIMITS.gif, true);
if (gif) {
  const { video, seconds } = gif;
  const frames = Number(video.nb_read_frames);
  if (video.codec_name !== 'gif' || video.width !== GIF_WIDTH) {
    fail(`hero GIF: expected GIF at ${GIF_WIDTH} px wide`);
  }
  if (Math.abs(frames - seconds * GIF_FPS) > 1 || !Number.isFinite(frames) || !Number.isFinite(seconds)) {
    fail(`hero GIF: expected ${GIF_FPS} fps, got ${frames} frames in ${seconds} s`);
  }
  if (!(Math.abs(seconds - manifest.cuts.hero?.seconds) <= 2 / GIF_FPS)) {
    fail('hero GIF: duration differs from the hero cut');
  }
}

const clips = manifest.clips ?? [];
const fullPieces = manifest.cuts.full?.pieces ?? [];
if (clips.length !== fullPieces.length || clips.some((clip, i) => clip.id !== fullPieces[i]?.id)) {
  fail('clips: expected one clip for each full-cut segment in order');
}
for (const clip of clips) {
  const name = `clip ${clip.id}`;
  const expected = `clips/paracosm-demo-${clip.id}.mp4`;
  if (clip.file !== expected) { fail(`${name}: expected ${expected}`); continue; }
  const media = inspect(name, clip.file, LIMITS.clip);
  if (!media) continue;
  checkMp4(name, media);
  const piece = fullPieces.find(({ id }) => id === clip.id);
  if (Number(media.video.nb_frames) !== Math.round(piece?.seconds * FPS)) {
    fail(`${name}: its frame count differs from the captioned segment`);
  }
}

console.log(`\n${failures.length} failure(s), ${warnings.length} warning(s)`);
process.exit(failures.length ? 1 : 0);
