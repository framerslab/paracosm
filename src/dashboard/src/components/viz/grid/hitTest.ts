import type { CellSnapshot, GridPosition } from '../viz-types.js';

/**
 * Hit-test a colonist glyph at (x, y) in overlay-canvas pixel space.
 * The nearest glyph in reach answers; iterates in reverse so the later-drawn
 * of two as near wins.
 */
export function hitTestGlyph(
  cells: readonly CellSnapshot[],
  positions: Map<string, GridPosition>,
  x: number,
  y: number,
  /** How far past a ring a point still hits it, in pixels. */
  slop = 18,
): CellSnapshot | null {
  // Generous hit radius so users don't have to pixel-hunt on 3-5px
  // glyphs. 18px slop means any cursor within ~23px of a featured
  // glyph's center triggers the hover popover, which addresses
  // consistent feedback that 'hovering shows no tooltip' — the
  // actual issue was the hit target being too tight relative to
  // the discrete Conway tiles rendered around it.
  // People stand closer than that to each other: the nearest one answers, the later drawn of two as near.
  let nearest: CellSnapshot | null = null;
  let least = Infinity;
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i];
    if (!c.alive) continue;
    const pos = positions.get(c.agentId);
    if (!pos) continue;
    const r = (c.featured ? 5 : 3) + slop;
    const dx = x - pos.x;
    const dy = y - pos.y;
    const distance = dx * dx + dy * dy;
    if (distance > r * r || distance >= least) continue;
    least = distance;
    nearest = c;
  }
  return nearest;
}
