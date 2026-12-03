/**
 * The edit plan: which spans of the recording each cut keeps, at what speed,
 * under which caption. Pure: it reads the recorder's segments.json and returns
 * pieces with their place in the cut, so the render and the captions file
 * read one timeline.
 *
 *   show   kept at 1x up to its budget; a longer span is sped up to fit,
 *          by a whole factor the speed mark names (2x, 4x)
 *   wait   sped up by the smallest of 2x, 4x, 8x, 16x, 32x that fits its budget
 *   cut    dropped, with every step the recorder left out
 */

export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;
/** The recording's height; the caption band takes the rest of the frame. */
export const VIDEO_HEIGHT = 620;
export const BAND_HEIGHT = HEIGHT - VIDEO_HEIGHT;

const SPEEDS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32];

/** The most each cut may weigh, in bytes. */
export const LIMITS = { full: 20_000_000, hero: 6_000_000, gif: 8_000_000, clip: 4_000_000 };
/** Dimensions and playback rate of the hero GIF. */
export const GIF_WIDTH = 720;
export const GIF_FPS = 12;
/** Each cut's length in seconds: the full demo two to three minutes, the hero loop 30 to 45 seconds. */
export const LENGTHS = { full: [120, 180], hero: [30, 45] };
/** The steps a cut must show to count as the demo. */
export const REQUIRED = ['whatif', 'run', 'watch', 'grid', 'verdict', 'reports'];
/** The builder steps the full cut needs after the landing brief opens Run. */
export const BUILDER_REQUIRED = ['brief', 'write', 'link', 'pdf', 'compile', 'read', 'loaded'];
/** The longest a caption line may be, in characters. */
export const CAPTION_MAX = 60;

/** One line a segment, in the site's own words. Replay lines stand in when the host ran no new run. */
export const CAPTIONS = {
  landing: 'Paracosm simulates how decisions change what happens next.',
  whatif: 'Start from your own what-if, written as a short brief.',
  brief: 'Choose a scenario, choose who leads, then start the run.',
  write: 'Write the brief that sets up your simulation.',
  link: 'Fetch a public link to use its text as your brief.',
  pdf: 'Choose a PDF to bring its text into the brief.',
  compile: 'Compile the brief into a scenario you can review.',
  read: 'Read the scenario before you load it.',
  loaded: 'Load the scenario to see who leads and start a run.',
  run: "Pick a scenario and read each leader's scores before Start.",
  start: "Pick a scenario and read each leader's scores before Start.",
  'run-begins': 'AI agents run each future from the same start.',
  'watch-live': 'Watch turn by turn where the futures part, and why.',
  watch: "Step the run line to any turn's events and decisions.",
  grid: 'Compare the two colonies at the same turn.',
  verdict: 'See where the colonies split and how the judge scored them.',
  reports: 'Reports gives the verdict and compares the leaders.',
  fork: 'Fork from a turn to try a different leader.',
  save: 'Save the run as one JSON file and replay it later.',
};

const REPLAY_CAPTIONS = {
  watch: "The team's saved run: step the run line through each turn.",
  save: 'A saved run replays turn by turn, with no model called.',
};

/** Seconds of the cut each segment may take: the full demo and the hero loop. */
export const BUDGETS = {
  full: {
    title: 4, end: 6,
    landing: 4, whatif: 10, brief: 6, write: 6, link: 9, pdf: 8,
    compile: 14, read: 9, loaded: 5, run: 12, start: 4, 'run-begins': 5,
    'watch-live': 27, watch: 20, grid: 10, verdict: 13, reports: 14, fork: 8, save: 6,
  },
  // The hero loop keeps each caption on screen long enough to read, so it leaves out Save.
  hero: {
    title: 2, end: 3,
    landing: 3.3, whatif: 4, run: 4, start: 2, 'run-begins': 2,
    'watch-live': 6, watch: 4, grid: 4, verdict: 4, reports: 4, fork: 3,
  },
};

/** The order the demo shows its steps in. */
export const ORDER = [
  'landing', 'whatif', 'brief', 'write', 'link', 'pdf', 'compile', 'read', 'loaded',
  'run', 'start', 'run-begins', 'watch-live', 'watch', 'grid', 'verdict', 'reports', 'fork', 'save',
];

/** The smallest speed in `allowed` that fits `seconds` into `budget`; null when none does. */
export function speedToFit(seconds, budget, allowed = SPEEDS) {
  for (const speed of allowed) if (seconds / speed <= budget + 1e-6) return speed;
  return null;
}

/**
 * Builds one cut's pieces from the recorder's record.
 * Returns { pieces, titleFrames, endFrames, bodyFrames, totalFrames, cues, dropped }.
 * Each piece: { id, srcStart, srcEnd, speed, frames, from (frame in the body), caption }.
 */
export function planCut(record, cut, budgets = BUDGETS[cut]) {
  const budget = budgets;
  if (!budget) throw new Error(`unknown cut ${cut}`);
  const replay = record.mode === 'replay';
  const byId = new Map(record.segments.filter((s) => s.ok && s.kind !== 'cut').map((s) => [s.id, s]));
  const pieces = [];
  const dropped = [];
  let from = 0;
  for (const id of ORDER) {
    const segment = byId.get(id);
    if (!segment || budget[id] === undefined) {
      if (record.segments.some((s) => s.id === id)) dropped.push(id);
      continue;
    }
    const visibleEnd = Math.min(segment.end, segment.visibleUntil ?? segment.end);
    const seconds = Math.max(0, (visibleEnd - segment.start) / 1000);
    if (seconds < 0.4) { dropped.push(id); continue; }
    const allowed = segment.kind === 'wait' ? SPEEDS.slice(1) : [1, 2, 4];
    let speed = speedToFit(seconds, budget[id], allowed);
    let srcStart = segment.start / 1000;
    const srcEnd = visibleEnd / 1000;
    if (speed === null) {
      // Too long at the fastest allowed speed: keep its last part, where the step lands.
      speed = allowed[allowed.length - 1];
      srcStart = srcEnd - budget[id] * speed;
    }
    const frames = Math.max(1, Math.round(((srcEnd - srcStart) / speed) * FPS));
    const caption = (replay && REPLAY_CAPTIONS[id]) || CAPTIONS[id];
    pieces.push({ id, kind: segment.kind, srcStart, srcEnd, speed, frames, from, caption });
    from += frames;
  }
  const titleFrames = Math.round(budget.title * FPS);
  const endFrames = Math.round(budget.end * FPS);
  const bodyFrames = from;
  return {
    cut,
    pieces,
    dropped,
    titleFrames,
    endFrames,
    bodyFrames,
    totalFrames: titleFrames + bodyFrames + endFrames,
    cues: cuesOf(pieces, titleFrames),
  };
}

/**
 * Lets waits absorb slack when they contain enough footage, then rejects a
 * short live cut before encoding. Saved replays have a shorter fallback range.
 */
export function planFitted(record, cut) {
  let plan = planCut(record, cut);
  const [low, high] = LENGTHS[cut];
  const [targetLow, targetHigh] = [low + 5, high - 5];
  const seconds = plan.totalFrames / FPS;
  const waits = plan.pieces.filter((p) => p.kind === 'wait');
  if (waits.length && (seconds < targetLow || seconds > targetHigh)) {
    const share = ((low + high) / 2 - seconds) / waits.length;
    const budgets = { ...BUDGETS[cut] };
    for (const wait of waits) budgets[wait.id] = Math.max(1, wait.frames / FPS + share);
    plan = planCut(record, cut, budgets);
  }

  const fitted = plan.totalFrames / FPS;
  if (record.mode === 'live' && fitted < low) {
    throw new Error(`${cut} cut has only ${fitted.toFixed(1)} s of usable footage; needs ${low} s`);
  }
  return plan;
}

/** Joins neighbouring pieces with one caption into one cue, timed on the whole cut. */
export function cuesOf(pieces, offsetFrames) {
  const cues = [];
  for (const piece of pieces) {
    const start = offsetFrames + piece.from;
    const end = start + piece.frames;
    const last = cues[cues.length - 1];
    if (last && last.text === piece.caption && last.end === start) last.end = end;
    else cues.push({ start, end, text: piece.caption });
  }
  return cues;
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

/** The WebVTT file of a cut's burned-in captions. */
export function webVtt(plan) {
  const lines = ['WEBVTT', ''];
  plan.cues.forEach((cue, i) => {
    lines.push(String(i + 1), `${stamp(cue.start)} --> ${stamp(cue.end)}`, cue.text, '');
  });
  return lines.join('\n');
}
