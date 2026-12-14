import type { CellSnapshot, ClusterMode, GridPosition } from '../viz-types.js';

/**
 * Mulberry32 seeded PRNG. Kept local (not imported from automaton/shared)
 * so this module stays self-contained and the automaton folder can be
 * deleted in Phase 5 without breaking grid tests.
 */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function clampBounds(x: number, y: number, w: number, h: number, margin = 8): GridPosition {
  return {
    x: Math.max(margin, Math.min(w - margin, x)),
    y: Math.max(margin, Math.min(h - margin, y)),
  };
}

function collectDepartments(cells: CellSnapshot[]): string[] {
  const set = new Set<string>();
  for (const c of cells) set.add(c.department || 'unknown');
  return [...set].sort();
}

function deptCenters(
  w: number,
  h: number,
  depts: string[],
): Map<string, { cx: number; cy: number; r: number }> {
  const out = new Map<string, { cx: number; cy: number; r: number }>();
  if (depts.length === 0) return out;
  const cx = w / 2;
  const cy = h / 2;
  const ringR = Math.min(w, h) * 0.32;
  const clusterR = Math.min(w, h) * 0.14;
  if (depts.length === 1) {
    out.set(depts[0], { cx, cy, r: clusterR * 1.5 });
    return out;
  }
  for (let i = 0; i < depts.length; i++) {
    const angle = (Math.PI * 2 * i) / depts.length - Math.PI / 2;
    out.set(depts[i], {
      cx: cx + Math.cos(angle) * ringR,
      cy: cy + Math.sin(angle) * ringR,
      r: clusterR,
    });
  }
  return out;
}

function positionDepartments(
  cells: CellSnapshot[],
  w: number,
  h: number,
): Map<string, GridPosition> {
  const depts = collectDepartments(cells);
  const centers = deptCenters(w, h, depts);
  const out = new Map<string, GridPosition>();
  for (const c of cells) {
    const center = centers.get(c.department || 'unknown') ?? { cx: w / 2, cy: h / 2, r: 40 };
    const rng = mulberry32(hashString(`${c.agentId}|${w}x${h}|dept`));
    const angle = rng() * Math.PI * 2;
    const radial = Math.sqrt(rng()) * center.r;
    out.set(
      c.agentId,
      clampBounds(
        center.cx + Math.cos(angle) * radial,
        center.cy + Math.sin(angle) * radial,
        w,
        h,
      ),
    );
  }
  return out;
}

function positionFamilies(
  cells: CellSnapshot[],
  w: number,
  h: number,
): Map<string, GridPosition> {
  const out = new Map<string, GridPosition>();
  const seen = new Set<string>();
  const byId = new Map(cells.map(c => [c.agentId, c] as const));
  const pods: CellSnapshot[][] = [];
  for (const c of cells) {
    if (seen.has(c.agentId)) continue;
    if (c.partnerId && byId.has(c.partnerId) && !seen.has(c.partnerId)) {
      const partner = byId.get(c.partnerId)!;
      const children = c.childrenIds
        .map(id => byId.get(id))
        .filter((x): x is CellSnapshot => !!x);
      pods.push([c, partner, ...children]);
      seen.add(c.agentId);
      seen.add(partner.agentId);
      for (const ch of children) seen.add(ch.agentId);
    }
  }
  const solos = cells.filter(c => !seen.has(c.agentId));
  const padX = 40;
  const padY = 40;
  const podGap = Math.max(50, (w - padX * 2) / Math.max(1, pods.length));
  pods.forEach((pod, i) => {
    const cx = padX + podGap * i + podGap / 2;
    const cy = padY;
    pod.forEach((member, j) => {
      const rng = mulberry32(hashString(`${member.agentId}|fam`));
      const angle = (j / pod.length) * Math.PI * 2;
      const r = 14 + rng() * 6;
      out.set(
        member.agentId,
        clampBounds(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, w, h),
      );
    });
  });
  solos.forEach((c, i) => {
    const rng = mulberry32(hashString(`${c.agentId}|solo`));
    const cx = padX + ((w - padX * 2) * (i + 0.5)) / Math.max(1, solos.length);
    const cy = h - padY - rng() * 40;
    out.set(c.agentId, clampBounds(cx, cy, w, h));
  });
  return out;
}

function positionMood(
  cells: CellSnapshot[],
  w: number,
  h: number,
): Map<string, GridPosition> {
  const moodWeight: Record<string, number> = {
    positive: -1.0,
    hopeful: -0.6,
    neutral: 0.0,
    anxious: 0.4,
    negative: 0.8,
    defiant: 0.6,
    resigned: 0.7,
  };
  const out = new Map<string, GridPosition>();
  const margin = 40;
  for (const c of cells) {
    const w01 = (moodWeight[c.mood] ?? 0) * 0.5 + 0.5;
    const rng = mulberry32(hashString(`${c.agentId}|mood`));
    const x = margin + (w - margin * 2) * w01;
    const y = margin + (h - margin * 2) * rng();
    out.set(c.agentId, clampBounds(x, y, w, h));
  }
  return out;
}

function positionAge(
  cells: CellSnapshot[],
  w: number,
  h: number,
): Map<string, GridPosition> {
  const out = new Map<string, GridPosition>();
  const margin = 40;
  for (const c of cells) {
    const a = Math.max(0, Math.min(80, c.age ?? 30));
    const y01 = a / 80;
    const rng = mulberry32(hashString(`${c.agentId}|age`));
    const x = margin + (w - margin * 2) * rng();
    const y = margin + (h - margin * 2) * y01;
    out.set(c.agentId, clampBounds(x, y, w, h));
  }
  return out;
}

/**
 * Hashed, deterministic colonist positions for the living-colony grid.
 * Same (agentId, mode, w, h) always returns the same coords — colonists
 * don't jump around when a neighbor dies.
 */
export function computeGridPositions(
  cells: CellSnapshot[],
  mode: ClusterMode,
  width: number,
  height: number,
): Map<string, GridPosition> {
  if (mode === 'families') return positionFamilies(cells, width, height);
  if (mode === 'mood') return positionMood(cells, width, height);
  if (mode === 'age') return positionAge(cells, width, height);
  return positionDepartments(cells, width, height);
}

/** Kept clear between a run view's people and the field's edges: a ring and its disc. */
const FIELD_MARGIN = 14;

/**
 * Where a run view's people stand: by department, as computeGridPositions
 * places them, with the departments spread over the field's whole width and
 * height. Placed by its shorter side alone, a wide field kept its people, and
 * the tiles that grow from them, in its middle.
 */
export function fieldPlaces(cells: CellSnapshot[], width: number, height: number): Map<string, GridPosition> {
  const places = computeGridPositions(cells, 'departments', width, height);
  const side = Math.min(width, height);
  if (side <= 0) return places;
  const spread = (at: number, length: number) =>
    Math.max(FIELD_MARGIN, Math.min(length - FIELD_MARGIN, length / 2 + (at - length / 2) * (length / side)));
  return new Map([...places].map(([id, { x, y }]) => [id, { x: spread(x, width), y: spread(y, height) }]));
}

/**
 * How long people take to move from their places at the turn before to their
 * places at this turn, in milliseconds: long enough to follow one person
 * across the field, and well inside a turn's hold (TURN_STEP_MS).
 */
export const MOVE_MS = 1_800;

/**
 * How long one move takes when a turn holds `holdMs` at the playback's speed:
 * MOVE_MS, or less where a faster speed shortens the hold, so the move ends
 * inside the turn's hold at every speed (1.8 s at 1x and 2x, 0.9 s at 4x,
 * where a turn holds 1.5 s). Omitted, MOVE_MS.
 */
export function moveDuration(holdMs?: number): number {
  return holdMs === undefined || !Number.isFinite(holdMs) || holdMs <= 0 ? MOVE_MS : Math.min(MOVE_MS, Math.round(holdMs * 0.6));
}

/**
 * The fade below which a person fading in or out is not drawn strongly
 * enough to be seen as there: pointer presses and hovers pass them by.
 */
export const SHOWN_FADE = 0.5;

/** The people a press or a hover can reach: everyone, less those faded below SHOWN_FADE while a move draws. */
export function reachableCells<T extends { agentId: string }>(cells: readonly T[], fades: Map<string, number> | undefined): readonly T[] {
  return fades ? cells.filter(cell => (fades.get(cell.agentId) ?? 1) >= SHOWN_FADE) : cells;
}

/** A strong ease-out: people leave their old places at once and settle gently into their new ones. */
export function easeOut(progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return 1 - (1 - t) ** 3;
}

/** One move of a colony's people between two turns. */
export interface PeopleMotion {
  /** When the move began, on the page's clock (performance.now). */
  start: number;
  /** How long the move takes, in milliseconds (moveDuration). */
  duration: number;
  /** Each person's place at the turn before, at the field's size now. */
  from: Map<string, GridPosition>;
  /** People alive now who were not alive at the turn before: they fade in at their place. */
  arriving: Set<string>;
  /** People alive at the turn before who are dead or gone now, drawn alive at their old place while they fade out. */
  leaving: CellSnapshot[];
}

/** The move from the turn before's roster and places to this turn's, beginning at `start` and lasting `duration`. */
export function peopleMotion(
  previous: readonly CellSnapshot[],
  current: readonly CellSnapshot[],
  from: Map<string, GridPosition>,
  start: number,
  duration = MOVE_MS,
): PeopleMotion {
  const before = new Map(previous.map(c => [c.agentId, c] as const));
  const now = new Map(current.map(c => [c.agentId, c] as const));
  const arriving = new Set(current.filter(c => c.alive && before.get(c.agentId)?.alive !== true).map(c => c.agentId));
  const leaving = previous.filter(c => c.alive && now.get(c.agentId)?.alive !== true).map(c => ({ ...c, alive: true }));
  return { start, duration, from, arriving, leaving };
}

/**
 * Where each person is drawn `eased` of the way (0 to 1) from their place at
 * the turn before to their place now. A person with no place before stands at
 * their place now; a person leaving stays at their old place.
 */
export function placesBetween(motion: PeopleMotion, to: Map<string, GridPosition>, eased: number): Map<string, GridPosition> {
  const drawn = new Map<string, GridPosition>();
  for (const [id, end] of to) {
    const begin = motion.from.get(id);
    drawn.set(id, begin ? { x: begin.x + (end.x - begin.x) * eased, y: begin.y + (end.y - begin.y) * eased } : end);
  }
  for (const cell of motion.leaving) {
    const begin = motion.from.get(cell.agentId);
    if (begin) drawn.set(cell.agentId, begin);
  }
  return drawn;
}

/** How strongly each arriving and leaving person is drawn `eased` of the way through the move: 0 unseen, 1 whole. */
export function fadesBetween(motion: PeopleMotion, eased: number): Map<string, number> {
  const fades = new Map<string, number>();
  for (const id of motion.arriving) fades.set(id, eased);
  for (const cell of motion.leaving) fades.set(cell.agentId, 1 - eased);
  return fades;
}
