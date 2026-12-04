/** Plans the continuous screen recording, the camera moves and the caption track. */
export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;
export const VIDEO_HEIGHT = 620;
export const LIMITS = { full: 12_000_000, hero: 6_000_000, gif: 8_000_000, clip: 4_000_000 };
export const GIF_WIDTH = 720;
export const GIF_FPS = 12;
export const LENGTHS = { full: 60, hero: 25, title: 2, end: 3, minComponent: 10, maxComponent: 12, minSpan: 8 };
export const CAPTION_MAX = 96;
export const FADE_FRAMES = 12;
const OPEN_FRAMES = 45;
const MIN_HOLD = 60;
const MAX_HOLD = 90;

/** The focus coordinates are percentages of the recorded viewport. */
export const COMPONENTS = [
  {
    id: 'write', name: 'Write your own what-if',
    caption: 'Write a brief and compile it into a scenario you can run.',
    spans: ['write', 'compile', 'read'], focus: { x: 12, y: 35, zoom: 1.08 }, frames: 334,
  },
  {
    id: 'run', name: 'Run with its leaders',
    caption: 'Mars Genesis gives each colony a leader. See who leads before you start.',
    replayCaption: 'Mars Genesis gives each colony a leader. Read their profiles before opening the replay.',
    spans: ['leaders', 'start'], focus: { x: 8, y: 64, zoom: 1.07 }, frames: 334,
  },
  {
    id: 'watch', name: 'Watch the run play',
    caption: 'Step through decisions and see how they change each colony on the map.',
    spans: ['watch-live', 'watch', 'grid'], focus: { x: 12, y: 60, zoom: 1.04 }, frames: 334,
  },
  {
    id: 'reports', name: 'Reports and the verdict',
    caption: 'Compare the leaders’ results and read the verdict that explains the outcome.',
    spans: ['reports'], focus: { x: 8, y: 45, zoom: 1.08 }, frames: 333,
  },
  {
    id: 'fork', name: 'Fork and replay',
    caption: 'Replay a past turn and choose a different leader to try that turn again.',
    spans: ['replay', 'fork'], focus: { x: 50, y: 50, zoom: 1.22 }, frames: 333,
  },
];

/** The hero loop pairs visible changes on the map with the final comparison. */
export const CUT_COMPONENTS = {
  full: COMPONENTS,
  hero: COMPONENTS.filter(({ id }) => id === 'watch' || id === 'reports'),
};

/** Converts recorder time to video time using the first magenta frame. */
export function recordingOffset(pixels, syncMs) {
  if (!Number.isFinite(syncMs)) throw new Error('the recording has no sync marker time');
  for (let i = 0; i + 2 < pixels.length; i += 3) {
    if (pixels[i] > 190 && pixels[i + 1] < 50 && pixels[i + 2] > 190) {
      return i / 3 / FPS - syncMs / 1000;
    }
  }
  throw new Error('the video has no magenta sync marker');
}

function planComponent(record, spec, from) {
  const optional = new Set(record.mode === 'replay' ? ['watch-live'] : []);
  const spans = spec.spans.flatMap((id) => {
    const span = record.segments.find((segment) => segment.id === id && segment.ok);
    if (span) return [span];
    if (optional.has(id)) return [];
    throw new Error(`${spec.id}: missing recorded span ${id}`);
  });
  const captured = spans.map((span, index) => {
    // Adjacent steps share a source boundary. Assign any recorder bookkeeping
    // between them to the preceding step so playback never skips footage.
    const end = spans[index + 1]?.start ?? span.end;
    const seconds = (end - span.start) / 1000;
    if (seconds <= 0 || Math.abs(end - span.end) > 100) {
      throw new Error(`${spec.id}: discontinuous recording at ${span.id}`);
    }
    return { id: span.id, kind: span.kind, srcStart: span.start / 1000, srcEnd: end / 1000, seconds };
  });
  const realFrames = captured.filter(({ kind }) => kind !== 'wait')
    .reduce((total, { seconds }) => total + Math.max(1, Math.round(seconds * FPS)), 0);
  // Use spare cut time before sacrificing a live wait or the closing hold.
  const minimumWait = captured.some(({ kind }) => kind === 'wait') ? 1 : 0;
  const frames = Math.min(LENGTHS.maxComponent * FPS,
    Math.max(spec.frames, OPEN_FRAMES + realFrames + minimumWait + MIN_HOLD));
  const waitRoom = frames - OPEN_FRAMES - MIN_HOLD - realFrames;
  const targetWait = Math.min(waitRoom, Math.max(30, frames - OPEN_FRAMES - 75 - realFrames));
  const pieces = captured.map(({ seconds, ...span }) => {
    const sourceFrames = Math.max(1, Math.round(seconds * FPS));
    const frames = span.kind === 'wait' ? Math.min(sourceFrames, targetWait) : sourceFrames;
    if (frames < 1) throw new Error(`${spec.id}: the action leaves no time for ${span.id}`);
    return { ...span, frames, speed: frames === sourceFrames ? 1 : seconds * FPS / frames };
  });
  const holdFrames = frames - OPEN_FRAMES - pieces.reduce((total, piece) => total + piece.frames, 0);
  if (holdFrames < MIN_HOLD || holdFrames > MAX_HOLD) {
    throw new Error(`${spec.id}: the recorded action leaves ${(holdFrames / FPS).toFixed(2)}s for the closing hold`);
  }
  const caption = spec.id === 'write' && record.compileRefused
    ? 'Compile turns an editable brief into a scenario you can inspect before running.'
    : (record.mode === 'replay' && spec.replayCaption) || spec.caption;
  return { ...spec, frames, from, caption, openFrames: OPEN_FRAMES, holdFrames, pieces };
}

/** Builds the render timeline. Chapter and caption ownership changes halfway through a dissolve. */
export function planCut(record, cut) {
  const specs = CUT_COMPONENTS[cut];
  if (!specs) throw new Error(`unknown cut ${cut}`);
  const titleFrames = cut === 'full' ? LENGTHS.title * FPS : 0;
  const endFrames = cut === 'full' ? LENGTHS.end * FPS : 0;
  let from = 0;
  const components = specs.map((spec) => {
    const component = planComponent(record, spec, from);
    from += component.frames - FADE_FRAMES;
    return component;
  });
  const bodyFrames = from + FADE_FRAMES;
  const intervals = components.map((component, index) => ({
    start: titleFrames + component.from + (index > 0 ? FADE_FRAMES / 2 : 0),
    end: titleFrames + component.from + component.frames - (index < components.length - 1 ? FADE_FRAMES / 2 : 0),
  }));
  return {
    cut, components, titleFrames, endFrames, bodyFrames,
    totalFrames: titleFrames + bodyFrames + endFrames,
    cues: intervals.map((interval, index) => ({ ...interval, text: components[index].caption })),
    chapters: intervals.map((interval, index) => ({ ...interval, text: components[index].name })),
  };
}

/** Rejects a cut outside its time budget before the render starts. */
export function planFitted(record, cut) {
  const plan = planCut(record, cut);
  if (plan.totalFrames > LENGTHS[cut] * FPS) throw new Error(`${cut} cut exceeds its time budget`);
  return plan;
}

function stamp(frames) {
  const ms = Math.round((frames / FPS) * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rest = ms % 1000;
  const two = (n) => String(n).padStart(2, '0');
  return `${two(h)}:${two(m)}:${two(s)}.${String(rest).padStart(3, '0')}`;
}

function formatVtt(cues) {
  const lines = ['WEBVTT', ''];
  cues.forEach((cue, i) => {
    lines.push(String(i + 1), `${stamp(cue.start)} --> ${stamp(cue.end)}`, cue.text, '');
  });
  return lines.join('\n');
}

/** The WebVTT file of a cut's burned-in captions. */
export function webVtt(plan) {
  return formatVtt(plan.cues);
}

/** The WebVTT chapters file of a cut's component labels. */
export function chaptersVtt(plan) {
  return formatVtt(plan.chapters);
}
