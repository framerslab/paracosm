import type { TurnSnapshot, GridPosition, CellSnapshot } from '../viz-types.js';

export interface HudOpts {
  actorName: string;
  textSize?: number;
  sideColor: string;
  /** Overlay canvas logical width/height for corner placement. */
  width: number;
  height: number;
  lagTurns?: number;
  /** Alive colonists, used to label dept clusters. */
  cells?: CellSnapshot[];
  /** Grid positions keyed by agentId. Required for dept labels. */
  positions?: Map<string, GridPosition>;
  /** Previous snapshot for population + morale deltas. */
  previousSnapshot?: TurnSnapshot | undefined;
  /** Leader archetype chip rendered next to the name. */
  actorArchetype?: string;
  /** First time of the scenario (for "age of settlement" math). */
  startTime?: number;
  /**
   * Short label for one time-unit (e.g. "Yr", "Qtr", "Day", "Tick"),
   * used in the "age since startTime" corner readout. Derived from
   * `scenario.labels.timeUnitNoun` by the caller (see
   * `useScenarioLabels().Time`). Defaults to `"t"` when unset.
   */
  timeUnitShort?: string;
  /** Theme-resolved label box background (bg-deep CSS variable at
   *  resolve time). Defaults to a dark rgba fallback. */
  labelBg?: string;
  /** Theme-resolved text color for secondary HUD lines. */
  textMuted?: string;
  /** Opaque readable word labels over the live field on Watch. */
  labelInk?: string;
  /**
   * Whether to render the per-dept labeled boxes. Off by default per
   * user feedback ("diamond-ish boxes that make no sense" when depts
   * have only 1-2 colonists). Users can re-enable via the settings
   * drawer when they want the explicit spatial-dept readout.
   */
  deptLabels?: boolean;
}

const DEPT_COLORS: Record<string, string> = {
  medical: 'rgba(78, 205, 196, 0.9)',
  engineering: 'rgba(232, 180, 74, 0.9)',
  agriculture: 'rgba(106, 173, 72, 0.9)',
  psychology: 'rgba(155, 107, 158, 0.9)',
  governance: 'rgba(224, 101, 48, 0.9)',
  research: 'rgba(149, 107, 216, 0.9)',
  science: 'rgba(149, 107, 216, 0.9)',
  ops: 'rgba(200, 122, 58, 0.9)',
  operations: 'rgba(200, 122, 58, 0.9)',
};

function deptColor(dept: string): string {
  const key = (dept || '').toLowerCase();
  return DEPT_COLORS[key] ?? 'rgba(168, 152, 120, 0.9)';
}

/** Cockpit-style corner readouts + dept cluster labels overlaid on
 *  the grid. The comprehensive metrics live in a DOM strip above the
 *  canvas (see GridMetricsStrip); this in-canvas layer adds short
 *  corner stats + dept labels that anchor to the colonist clusters
 *  so the field reads as a map, not an abstract blob. */
export function drawHud(
  ctx: CanvasRenderingContext2D,
  snapshot: TurnSnapshot | undefined,
  opts: HudOpts,
): void {
  const textSize = opts.textSize ?? 10;
  const font = `${textSize}px ui-monospace, monospace`;
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = opts.sideColor;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const drawLabel = (text: string, x: number, y: number, maxWidth?: number) => {
    if (opts.labelInk && opts.labelBg) {
      const width = Math.min(ctx.measureText(text).width, maxWidth ?? Infinity);
      const start = ctx.textAlign === 'right' ? x - width : x;
      const top = ctx.textBaseline === 'bottom' ? y - textSize : y;
      ctx.fillStyle = opts.labelBg;
      ctx.fillRect(start, top, width, textSize);
      ctx.fillStyle = opts.labelInk;
    }
    if (maxWidth === undefined) ctx.fillText(text, x, y);
    else ctx.fillText(text, x, y, maxWidth);
  };
  const nameText = opts.actorName.toUpperCase();
  const maxNameWidth = opts.textSize ? Math.max(1, opts.width - 82) : opts.width;
  const nameWidth = Math.min(maxNameWidth, ctx.measureText(nameText).width);
  drawLabel(nameText, 10, 10, maxNameWidth);

  // Archetype chip next to the name.
  const archetype = (opts.actorArchetype || '').trim().replace(/^The\s+/i, '');
  // With a text size set, the chip's width is estimated before it is drawn:
  // 0.61 em for each monospace character of its words plus two characters,
  // and 28 px for the name's 10 px inset, the 8 px gap after the name and
  // the chip's 5 px padding on each side (chipX and padX below). A chip that
  // would not fit beside the name inside maxNameWidth is left out.
  if (archetype && (!opts.textSize || nameWidth + (archetype.length + 2) * textSize * 0.61 + 28 < maxNameWidth)) {
    ctx.font = `bold ${opts.textSize ?? 8}px ui-monospace, monospace`;
    const chipText = archetype.toUpperCase();
    const tw = ctx.measureText(chipText).width;
    const chipX = 10 + nameWidth + 8;
    const chipY = 9;
    const chipH = (opts.textSize ?? 8) + 5;
    const padX = 5;
    ctx.fillStyle = opts.labelBg ?? `rgba(10, 8, 6, 0.5)`;
    ctx.fillRect(chipX, chipY, tw + padX * 2, chipH);
    ctx.strokeStyle = opts.sideColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(chipX + 0.5, chipY + 0.5, tw + padX * 2 - 1, chipH - 1);
    ctx.fillStyle = opts.labelInk ?? opts.sideColor;
    ctx.textBaseline = 'middle';
    ctx.fillText(chipText, chipX + padX, chipY + chipH / 2 + 0.5);
    ctx.textBaseline = 'top';
    ctx.font = font;
  }

  // Turn + time + settlement-age line.
  ctx.fillStyle = opts.textMuted ?? 'rgba(216, 204, 176, 0.75)';
  const time = snapshot?.time;
  const unit = opts.timeUnitShort ?? 't';
  const timeLabel = typeof time === 'number'
    ? typeof opts.startTime === 'number'
      ? `T${snapshot?.turn ?? 0} · ${time} · ${unit} ${Math.max(0, time - opts.startTime)}`
      : `T${snapshot?.turn ?? 0} · ${time}`
    : `T${snapshot?.turn ?? 0}`;
  drawLabel(timeLabel, 10, 14 + textSize);

  if (!snapshot) {
    ctx.restore();
    return;
  }

  // Dept cluster labels — computed from the live positions, rendered
  // near each cluster's centroid. Labels that would overlap horizontally
  // get bumped vertically in small increments so nothing stacks unread.
  // Gated behind `opts.deptLabels` so the default viz isn't cluttered
  // by per-dept counts that read as random boxes when each dept only
  // has 1-2 colonists in the demo-capped population.
  if (opts.deptLabels && opts.cells && opts.positions) {
    drawDeptLabels(ctx, opts.cells, opts.positions, { textSize: opts.textSize, labelBg: opts.labelBg });
  }

  // Top-right corner intentionally empty. MORALE + FOOD values live in
  // the DOM GridMetricsStrip above the canvas (single source of truth)
  // and the canvas top-right holds the roster + focus-toggle buttons.
  // A previous iteration drew MORALE + FOOD here right-aligned, which
  // collided with both the metrics strip (redundant readout) and the
  // corner buttons (visual overlap).

  ctx.font = font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = opts.sideColor;
  const popDelta = opts.previousSnapshot
    ? snapshot.population - opts.previousSnapshot.population
    : 0;
  const popTrend =
    popDelta > 0 ? '\u2191' : popDelta < 0 ? '\u2193' : '';
  const popTrendColor =
    popDelta > 0
      ? 'rgba(106, 173, 72, 0.95)'
      : popDelta < 0
      ? 'rgba(196, 74, 30, 0.95)'
      : 'rgba(216, 204, 176, 0.75)';
  drawLabel(`POP ${snapshot.population}`, 10, opts.height - 10 - textSize);
  if (popTrend) {
    // Trend arrow rendered separately so it takes the delta color.
    const popText = `POP ${snapshot.population}`;
    const offset = ctx.measureText(popText).width + 6;
    ctx.fillStyle = popTrendColor;
    drawLabel(`${popTrend}${Math.abs(popDelta)}`, 10 + offset, opts.height - 10 - textSize);
    ctx.fillStyle = opts.sideColor;
  }
  if (snapshot.deaths > 0 || snapshot.births > 0) {
    ctx.fillStyle = opts.textMuted ?? 'rgba(216, 204, 176, 0.65)';
    drawLabel(`+${snapshot.births} -${snapshot.deaths}`, 10, opts.height - 8);
  }

  if (opts.lagTurns && opts.lagTurns > 0) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(232, 180, 74, 0.75)';
    drawLabel(`lagging ${opts.lagTurns}`, opts.width - 10, opts.height - 8);
  }

  ctx.restore();
}

/**
 * Each department's name and head count over its people, near their middle,
 * each label moved up or down until it overlaps no other. The Settings
 * switch Dept labels turns them on. `ink` draws every label in one colour, as
 * the run view's field draws its words; without it each takes its
 * department's colour.
 */
export function drawDeptLabels(
  ctx: CanvasRenderingContext2D,
  cells: CellSnapshot[],
  positions: Map<string, GridPosition>,
  opts: { textSize?: number; labelBg?: string; ink?: string },
): void {
  if (cells.length === 0) return;
  ctx.save();
  const byDept = new Map<string, { xs: number[]; ys: number[] }>();
  for (const c of cells) {
    if (!c.alive) continue;
    const p = positions.get(c.agentId);
    if (!p) continue;
    const dept = (c.department || 'unknown').toLowerCase();
    const slot = byDept.get(dept) ?? { xs: [], ys: [] };
    slot.xs.push(p.x);
    slot.ys.push(p.y);
    byDept.set(dept, slot);
  }
  ctx.font = `bold ${opts.textSize ?? 9}px ui-monospace, monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  // Build placed labels with their ideal anchor, then resolve
  // collisions by shifting labels vertically until their rects don't
  // overlap any already-placed label (within the container).
  type Placed = { dept: string; cx: number; y: number; w: number; h: number; label: string };
  const pending: Array<Omit<Placed, 'y'> & { idealY: number }> = [];
  for (const [dept, slot] of byDept.entries()) {
    if (slot.xs.length === 0) continue;
    const cx = slot.xs.reduce((a, b) => a + b, 0) / slot.xs.length;
    const minY = Math.min(...slot.ys);
    const idealY = Math.max(14, minY - 14);
    const label = `${dept.toUpperCase()} ${slot.xs.length}`;
    const metrics = ctx.measureText(label);
    const padX = 4;
    pending.push({
      dept,
      cx,
      w: metrics.width + padX * 2,
      h: (opts.textSize ?? 9) + 5,
      label,
      idealY,
    });
  }
  pending.sort((a, b) => a.idealY - b.idealY);
  const placed: Placed[] = [];
  const stepY = (opts.textSize ?? 9) + 7;
  const overlaps = (a: { cx: number; w: number; y: number; h: number }, b: Placed): boolean => {
    return (
      Math.abs(a.cx - b.cx) < (a.w + b.w) / 2 + 2 &&
      Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 2
    );
  };
  for (const p of pending) {
    let y = p.idealY;
    // Try pushing up first, then down by one label height and gap.
    for (let step = 0; step < 10; step++) {
      const up = p.idealY - step * stepY;
      const down = p.idealY + step * stepY;
      const candY = step === 0 ? p.idealY : up >= 10 ? up : down;
      const collided = placed.some(other =>
        overlaps({ cx: p.cx, w: p.w, y: candY, h: p.h }, other),
      );
      if (!collided) {
        y = candY;
        break;
      }
    }
    placed.push({ ...p, y });
  }
  for (const p of placed) {
    ctx.fillStyle = opts.labelBg ?? 'rgba(10, 8, 6, 0.85)';
    ctx.fillRect(p.cx - p.w / 2, p.y - p.h / 2, p.w, p.h);
    ctx.strokeStyle = (opts.ink ?? deptColor(p.dept));
    ctx.lineWidth = 1;
    ctx.strokeRect(p.cx - p.w / 2 + 0.5, p.y - p.h / 2 + 0.5, p.w - 1, p.h - 1);
    ctx.fillStyle = (opts.ink ?? deptColor(p.dept));
    ctx.fillText(p.label, p.cx, p.y);
  }
    ctx.restore();
}
