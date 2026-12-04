/**
 * Checks the two cuts render-demo.mjs wrote, from the files themselves:
 * H.264 at 1280 by 720 with no audio track, each cut's length and size,
 * a poster, a contact sheet, a WebVTT file whose cues are the burned-in
 * captions, WebVTT chapters, the hero GIF, and one clip per full-cut component.
 * Exits 1 on any failure.
 *
 * Usage: node check-demo.mjs [--dist output/demo/dist]
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAPTION_MAX, COMPONENTS, CUT_COMPONENTS, FADE_FRAMES, FPS, GIF_FPS, GIF_WIDTH, HEIGHT, LENGTHS, LIMITS, WIDTH } from './demo-plan.mjs';
import { speedMark } from './src/speed-mark.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf('--dist');
const DIST = path.resolve(i > -1 ? process.argv[i + 1] : path.join(__dirname, 'output', 'demo', 'dist'));
const failures = [];
const fail = (line) => { failures.push(line); console.log(`FAIL ${line}`); };
const pass = (line) => console.log(`ok   ${line}`);

const manifest = JSON.parse(readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
const record = JSON.parse(readFileSync(path.join(DIST, 'segments.json'), 'utf8'));
if (!record.forkLeaderSelected) fail('full: the recorder did not select a leader in the fork dialog');
console.log(`mode ${manifest.mode}, recorded ${manifest.recordedAt}`);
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

function checkTrack(cut, file, expected, seconds) {
  if (typeof file !== 'string' || !existsSync(path.join(DIST, file))) {
    fail(`${cut}: missing WebVTT track ${file ?? ''}`);
    return [];
  }
  const cues = vttCues(path.join(DIST, file));
  const same = cues?.length > 0 && cues.length === expected.length && cues.every((cue, n) =>
    cue.text === expected[n].text && Math.abs(cue.start - expected[n].start) < 0.001
    && Math.abs(cue.end - expected[n].end) < 0.001 && cue.end > cue.start
    && cue.end <= seconds && (!n || cue.start >= cues[n - 1].end));
  if (same) pass(`${cut}: ${file} has ${cues.length} matching cues`);
  else fail(`${cut}: ${file} differs from the rendered timeline`);
  return cues ?? [];
}

function checkTimeline(cut, entry) {
  const specs = CUT_COMPONENTS[cut];
  const chapterNames = entry.chapterCues.map(({ text }) => text);
  if (specs.map(({ name }) => name).join('|') !== chapterNames.join('|') || entry.components.length !== specs.length) {
    fail(`${cut}: expected components ${specs.map(({ name }) => name).join(', ')} in order`);
  }
  if (entry.cues.length !== entry.chapterCues.length) fail(`${cut}: expected one caption per component`);
  const title = cut === 'full' ? LENGTHS.title : 0;
  const end = cut === 'full' ? LENGTHS.end : 0;
  if (entry.titleSeconds !== title || entry.endSeconds !== end) fail(`${cut}: expected ${title}s title and ${end}s end cards`);
  const sameFrame = (a, b) => Math.abs(a - b) < 0.001;
  for (const [i, chapter] of entry.chapterCues.entries()) {
    const span = chapter.end - chapter.start;
    if (span < LENGTHS.minSpan || span < LENGTHS.minComponent || span > LENGTHS.maxComponent) {
      fail(`${cut}: ${chapter.text} is ${span.toFixed(2)}s, expected ${LENGTHS.minComponent} to ${LENGTHS.maxComponent}s`);
    }
    const component = entry.components[i];
    const cue = entry.cues[i];
    if (!cue || !sameFrame(cue.start, chapter.start) || !sameFrame(cue.end, chapter.end)
      || !cue.text.trim() || cue.text !== component?.caption) {
      fail(`${cut}: caption must cover the whole component ${chapter.text}`);
    }
    if (!component) continue;
    const previous = entry.components[i - 1];
    const overlap = previous ? previous.from + previous.frames - component.from : 0;
    if (overlap !== (i ? FADE_FRAMES : 0)
      || !sameFrame(chapter.start, title + (component.from + overlap / 2) / FPS)
      || !sameFrame(chapter.end, title + (component.from + component.frames - (i < specs.length - 1 ? FADE_FRAMES / 2 : 0)) / FPS)) {
      fail(`${cut}: ${chapter.text} must align with its screen and dissolve`);
    }
    if (component.openFrames !== 1.5 * FPS || component.holdFrames < 2 * FPS || component.holdFrames > 3 * FPS
      || !(component.focus.zoom > 1 && component.focus.zoom <= 1.4)) {
      fail(`${cut}: ${chapter.text} needs an opening still and a closing push-in hold`);
    }
    const frames = component.pieces.reduce((sum, piece) => sum + piece.frames, component.openFrames + component.holdFrames);
    if (frames !== component.frames) fail(`${cut}: ${chapter.text} footage does not fill its component`);
    const required = specs[i]?.spans.filter((id) => id !== 'watch-live' || manifest.mode === 'live') ?? [];
    if (required.join('|') !== component.pieces.map(({ id }) => id).join('|')) {
      fail(`${cut}: expected recorded spans ${required.join(', ')} in ${chapter.text}`);
    }
    for (const [n, piece] of component.pieces.entries()) {
      const source = record.segments.find(({ id, ok }) => ok && id === piece.id);
      if (!source || piece.kind !== source.kind || !(piece.speed >= 1)
        || (piece.speed !== 1 && source.kind !== 'wait')) {
        fail(`${cut}: ${piece.id} must play recorded actions at normal speed`);
      }
      const next = component.pieces[n + 1];
      const nextSource = next && record.segments.find(({ id, ok }) => ok && id === next.id);
      const end = nextSource?.start ?? source?.end;
      if (piece.srcStart !== source?.start / 1000 || piece.srcEnd !== end / 1000) {
        fail(`${cut}: ${piece.id} does not match its recorded boundaries`);
      }
      if (n && !sameFrame(component.pieces[n - 1].srcEnd, piece.srcStart)) {
        fail(`${cut}: jump in the source recording inside ${chapter.text}`);
      }
    }
  }
  if (!sameFrame(entry.chapterCues[0]?.start, title)
    || !sameFrame(entry.chapterCues.at(-1)?.end + end, entry.seconds)) {
    fail(`${cut}: the components must cover the time between the cards`);
  }
}

for (const cut of ['full', 'hero']) {
  const entry = manifest.cuts[cut];
  if (!entry) { fail(`${cut}: no cut in the manifest`); continue; }
  checkTimeline(cut, entry);
  const media = inspect(cut, entry.file, LIMITS[cut]);
  if (!media) continue;
  checkMp4(cut, media);
  const { seconds } = media;
  const max = LENGTHS[cut];
  if (seconds > 0 && seconds <= max && Math.abs(seconds - entry.seconds) < 1 / FPS) {
    pass(`${cut}: ${seconds.toFixed(1)} s, at most ${max} s`);
  } else fail(`${cut}: ${seconds.toFixed(1)} s, expected the planned length of at most ${max} s`);

  for (const extra of [entry.poster, entry.contact]) {
    if (existsSync(path.join(DIST, extra)) && statSync(path.join(DIST, extra)).size > 0) pass(`${cut}: ${extra}`);
    else fail(`${cut}: ${extra} is missing`);
  }

  const cues = checkTrack(cut, entry.captions, entry.cues, seconds);
  const long = cues.filter((cue) => cue.text.length > CAPTION_MAX);
  if (long.length) fail(`${cut}: caption over ${CAPTION_MAX} characters: ${long.map((c) => c.text).join(' | ')}`);
  if (/[\u2014\u00a7]/.test(cues.map((c) => c.text).join(''))) fail(`${cut}: caption contains banned punctuation`);
  checkTrack(cut, entry.chapters, entry.chapterCues, seconds);
  const sped = entry.pieces.filter((p) => p.speed > 1).map((p) => `${p.id} ${speedMark(p.speed)}x`);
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
const fullChapters = manifest.cuts.full?.chapterCues ?? [];
const fullComponents = fullChapters.map(({ text }) => COMPONENTS.find(({ name }) => name === text)?.id);
if (clips.length !== fullChapters.length || clips.some((clip, i) => clip.id !== fullComponents[i])) {
  fail('clips: expected one clip for each full-cut component in order');
}
for (const clip of clips) {
  const name = `clip ${clip.id}`;
  const expected = `clips/paracosm-demo-${clip.id}.mp4`;
  if (clip.file !== expected) { fail(`${name}: expected ${expected}`); continue; }
  const media = inspect(name, clip.file, LIMITS.clip);
  if (!media) continue;
  checkMp4(name, media);
  const chapter = fullChapters[fullComponents.indexOf(clip.id)];
  if (Number(media.video.nb_frames) !== Math.round((chapter?.end - chapter?.start) * FPS)) {
    fail(`${name}: its frame count differs from the captioned segment`);
  }
}

console.log(`\n${failures.length} failure(s)`);
process.exit(failures.length ? 1 : 0);
