/**
 * The edit plan: which spans of the recording each cut keeps, at what speed,
 * under which caption. Pure: it reads the recorder's segments.json and returns
 * pieces with their place in the cut, so the render and the captions file
 * read one timeline.
 *
 *   show   a short action or readable result
 *   wait   sped up by the smallest allowed factor that fits the budget
 *   cut    dropped, with every step the recorder left out
 */

export const FPS = 30;
export const WIDTH = 1280;
export const HEIGHT = 720;
/** The recording's height; the caption band takes the rest of the frame. */
export const VIDEO_HEIGHT = 620;
export const BAND_HEIGHT = HEIGHT - VIDEO_HEIGHT;

const SPEEDS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];

/** The most each cut may weigh, in bytes. */
export const LIMITS = { full: 12_000_000, hero: 6_000_000, gif: 8_000_000, clip: 4_000_000 };
/** Dimensions and playback rate of the hero GIF. */
export const GIF_WIDTH = 720;
export const GIF_FPS = 12;
/** Maximum length of each cut and of its two cards together, in seconds. */
export const LENGTHS = { full: 60, hero: 30, cards: 4 };
/** The longest a caption line may be, in characters. */
export const CAPTION_MAX = 60;

/** Component labels, caption copy and source spans in viewing order. */
export const COMPONENTS = [
  { id: 'whatif', name: 'What-if', caption: 'Give Paracosm a what-if to simulate.', spans: ['whatif'] },
  { id: 'write', name: 'Write your own', caption: 'Your what-if opens as an editable brief.', spans: ['write'] },
  { id: 'compile', name: 'Compile', caption: 'Compile the brief and read the scenario it makes.', spans: ['compile', 'read'] },
  { id: 'run', name: 'Run', caption: 'Pick a scenario, see who leads and start the run.', spans: ['run', 'leaders', 'start'] },
  { id: 'watch', name: 'Watch', caption: 'See each turn and the decisions that change the run.', spans: ['watch-live', 'watch', 'grid'] },
  { id: 'reports', name: 'Reports', caption: 'Read the verdict and compare leaders side by side.', spans: ['verdict', 'reports'] },
  { id: 'fork', name: 'Fork', caption: 'Fork from a turn to try a different leader.', spans: ['fork'] },
  { id: 'replay', name: 'Replay', caption: 'Save the run as JSON and replay it later.', spans: ['save'] },
];

const REPLAY_CAPTIONS = {
  run: 'Pick a scenario and see who leads before you run it.',
  watch: 'Step through turns and decisions in the saved run.',
  replay: 'Open the saved run and replay it turn by turn.',
};

/** Time budgets in seconds. The remaining time is left out of the cut. */
export const BUDGETS = {
  full: {
    title: 1.3, end: 2.7,
    whatif: 5, write: 3.5, compile: 3, read: 3, run: 3.5, leaders: 4, start: 2,
    'watch-live': 4, watch: 5, grid: 3, verdict: 4, reports: 5, fork: 5, save: 5,
  },
  hero: {
    title: 1.3, end: 2.7,
    whatif: 4, run: 2, leaders: 2.5, watch: 5, grid: 3, reports: 5, fork: 4,
  },
};

/** The smallest speed in `allowed` that fits `seconds` into `budget`; null when none does. */
export function speedToFit(seconds, budget, allowed = SPEEDS) {
  for (const speed of allowed) if (seconds / speed <= budget + 1e-6) return speed;
  return null;
}

/**
 * Builds one cut's pieces from the recorder's record.
 * Returns { pieces, titleFrames, endFrames, bodyFrames, totalFrames, cues, chapters, dropped }.
 * Each piece: { id, srcStart, srcEnd, speed, frames, from (frame in the body), caption }.
 */
export function planCut(record, cut, budgets = BUDGETS[cut]) {
  const budget = budgets;
  if (!budget) throw new Error(`unknown cut ${cut}`);
  const replay = record.mode === 'replay';
  // A refused compile can still have a marked span showing real progress.
  const byId = new Map(record.segments.filter((segment) => segment.kind !== 'cut'
    && (segment.ok || (segment.id === 'compile' && segment.visibleUntil !== undefined)))
    .map((segment) => [segment.id, segment]));
  const pieces = [];
  const dropped = [];
  let from = 0;
  const componentsBySpan = new Map(COMPONENTS.flatMap((component) => (
    component.spans.map((id) => [id, component])
  )));
  for (const [id, component] of componentsBySpan) {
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
    const caption = segment.ok
      ? (replay && REPLAY_CAPTIONS[component.id]) || component.caption
      : 'Press Compile to build a scenario from the brief.';
    pieces.push({
      id, component: component.id, label: component.name, srcStart, srcEnd, speed, frames, from, caption,
    });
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
    cues: cuesOf(pieces, titleFrames, 'caption'),
    chapters: cuesOf(pieces, titleFrames, 'label'),
  };
}

/** Rejects a cut outside its time budget before the render starts. */
export function planFitted(record, cut) {
  const plan = planCut(record, cut);
  if (plan.totalFrames > LENGTHS[cut] * FPS || plan.titleFrames + plan.endFrames > LENGTHS.cards * FPS) {
    throw new Error(`${cut} cut exceeds its time budget`);
  }
  return plan;
}

/** Joins neighbouring pieces with the same caption or chapter label. */
function cuesOf(pieces, offsetFrames, field) {
  const cues = [];
  for (const piece of pieces) {
    const start = offsetFrames + piece.from;
    const end = start + piece.frames;
    const text = piece[field];
    const last = cues.at(-1);
    if (last && last.text === text && last.end === start) last.end = end;
    else cues.push({ start, end, text });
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
