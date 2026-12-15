/**
 * @fileoverview Mode-specific Canvas2D overlays that render AFTER the
 * base layers (RD + GoL + seeds + glyphs) but BEFORE the HUD. Each
 * entry point draws a self-contained, readable story layer for the
 * mode it owns:
 *
 *   - FORGE     : cumulative forge-count heatmap by dept centroid.
 *                 Shows where tool-genesis happened — bright glow
 *                 around dept clusters that forged the most tools.
 *   - ECOLOGY   : 4-quadrant resource hex tint (food / water / power /
 *                 volume) overlaid on the canvas, saturation ~ scarcity.
 *                 Reads as a resource-scarcity map.
 *   - DIVERGENCE: bright highlight rings around cells alive on this
 *                 side but dead on the sibling side at the same turn.
 *                 Directly visualizes leader-driven life/death divergence.
 *
 * The mode pill layer previously just dimmed the RD field for these
 * modes (0.2-0.7× fieldIntensity) — the visible delta was subtle
 * and users couldn't tell mode changes were doing anything. These
 * overlays give each mode a recognizable signature.
 *
 * @module paracosm/dashboard/viz/grid/ModeOverlayLayer
 */
import type { CellSnapshot, GridPosition, TurnSnapshot } from '../viz-types.js';

export interface ForgeEvent {
  department?: string;
  turn: number;
  approved?: boolean;
}

/**
 * Draw the FORGE heatmap — one soft-glow halo per department, sized
 * by that department's cumulative approved-forge count across the
 * current snapshot's turn window. Departments with zero forges
 * render nothing; the dept with the most forges gets the brightest
 * halo. Glows are centered on the dept cluster's centroid computed
 * from the cell positions map.
 */
export function drawForgeHeatmap(
  ctx: CanvasRenderingContext2D,
  cells: CellSnapshot[],
  positions: Map<string, GridPosition>,
  forgeEvents: ForgeEvent[],
  sideColor: string,
  textSize = 11,
): void {
  if (cells.length === 0 || forgeEvents.length === 0) return;

  // Count approved forges per dept.
  const forgesByDept = new Map<string, number>();
  for (const ev of forgeEvents) {
    if (ev.approved === false) continue;
    const dept = (ev.department || 'unknown').toLowerCase();
    forgesByDept.set(dept, (forgesByDept.get(dept) ?? 0) + 1);
  }
  if (forgesByDept.size === 0) return;

  // Centroid per dept from the live positions map.
  const centroids = new Map<string, { x: number; y: number; count: number }>();
  for (const c of cells) {
    if (!c.alive) continue;
    const pos = positions.get(c.agentId);
    if (!pos) continue;
    const dept = (c.department || 'unknown').toLowerCase();
    const slot = centroids.get(dept) ?? { x: 0, y: 0, count: 0 };
    slot.x += pos.x;
    slot.y += pos.y;
    slot.count += 1;
    centroids.set(dept, slot);
  }

  const maxForges = Math.max(...forgesByDept.values());
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const [dept, count] of forgesByDept.entries()) {
    const centroid = centroids.get(dept);
    if (!centroid || centroid.count === 0) continue;
    const cx = centroid.x / centroid.count;
    const cy = centroid.y / centroid.count;
    // Halo radius scales 30-80px based on forge-count ratio, so the
    // top dept is clearly dominant. Inner alpha peaks at 0.45,
    // fading to 0 at the outer ring — visible but doesn't wash out
    // the colonist glyphs layered on top.
    const ratio = count / maxForges;
    const radius = 30 + ratio * 50;
    const alpha = 0.2 + ratio * 0.25;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, withAlpha(sideColor, alpha));
    grad.addColorStop(0.6, withAlpha(sideColor, alpha * 0.4));
    grad.addColorStop(1, withAlpha(sideColor, 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    // Forge count badge centered on the glow. Small but legible.
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = withAlpha(sideColor, 0.95);
    ctx.font = `bold ${textSize}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${count}`, cx, cy);
    ctx.globalCompositeOperation = 'lighter';
  }
  ctx.restore();
}

/**
 * Draw the ECOLOGY resource quadrant tint. Divides the canvas into
 * four quadrants (top-left = food, top-right = water, bottom-left =
 * power, bottom-right = volume) and paints each with a saturation
 * ramp derived from the resource's scarcity — full alpha when the
 * resource is critically low, transparent when abundant.
 *
 * Reads the snapshot's resource fields if present. A quadrant is tinted
 * and labelled only when the run holds its reading: a scenario declares
 * the ones it has (Mars and the Moon all four, the Deep Ocean Station
 * food and power), and an absent reading is not an abundant one. Draws
 * nothing for a snapshot with none of the four.
 */
export function drawEcologyResourceMap(
  ctx: CanvasRenderingContext2D,
  snapshot: TurnSnapshot,
  width: number,
  height: number,
  // Theme-aware label color. Default is the dark-mode text-2 tone at
  // 60% — readable on a near-black canvas. In light mode the caller
  // threads the dark-text variant through so the FOOD/WATER/POWER/VOL
  // captions don't render as invisible cream-on-cream.
  labelColor = 'rgba(216, 204, 176, 0.6)',
  textSize = 9,
  // A ground for each label, so it reads over the run view's tiles; none elsewhere.
  chipColor?: string,
): void {
  const asNum = (v: unknown): number | null => (typeof v === 'number' ? v : null);
  const food = asNum(snapshot.foodReserve);
  const water = asNum(snapshot.waterLitersPerDay);
  const power = asNum(snapshot.powerKw);
  const volume = asNum(snapshot.pressurizedVolumeM3);
  if (food == null && water == null && power == null && volume == null) return;

  // Scarcity tier: 1.0 = critical, 0.0 = abundant. Units are scenario-
  // specific so the thresholds below are rough Mars-defaults; scenarios
  // with different scales will just render softer tints (not wrong,
  // just less informative).
  const scarcity = (val: number, critical: number, abundant: number): number => {
    if (val <= critical) return 1;
    if (val >= abundant) return 0;
    return 1 - (val - critical) / (abundant - critical);
  };

  // Colors: green channel for abundant overlays, amber/rust for scarce.
  // Alpha capped at 0.22 so the glyphs remain visible above.
  const tint = (s: number): string => {
    if (s < 0.33) return `rgba(106, 173, 72, ${0.06 + s * 0.1})`; // green-ish
    if (s < 0.66) return `rgba(232, 180, 74, ${0.08 + (s - 0.33) * 0.2})`; // amber
    return `rgba(196, 74, 30, ${0.12 + (s - 0.66) * 0.3})`; // rust
  };

  const halfW = width / 2;
  const halfH = height / 2;
  ctx.save();
  // A quadrant with no reading stays clear: the 6% green of an abundant
  // store would say the run holds one.
  // Top-left — food
  if (food != null) {
    ctx.fillStyle = tint(scarcity(food, 3, 18));
    ctx.fillRect(0, 0, halfW, halfH);
  }
  // Top-right — water
  if (water != null) {
    ctx.fillStyle = tint(scarcity(water, 200, 1200));
    ctx.fillRect(halfW, 0, halfW, halfH);
  }
  // Bottom-left — power
  if (power != null) {
    ctx.fillStyle = tint(scarcity(power, 150, 600));
    ctx.fillRect(0, halfH, halfW, halfH);
  }
  // Bottom-right — volume
  if (volume != null) {
    ctx.fillStyle = tint(scarcity(volume, 1500, 4000));
    ctx.fillRect(halfW, halfH, halfW, halfH);
  }

  // Labels so users can tell which quadrant is which. Small faint
  // monospace at each quadrant's top corner: the top two sit under the
  // HUD's name and turn rows (y 10 to 34) so they never print over the
  // actor's name, and the bottom two at the top of their quadrants, clear
  // of the HUD's population readout and the featured pills at the bottom.
  const topLabelY = Math.max(40, 16 + textSize * 2);
  const bottomLabelY = halfH + 8;
  ctx.font = `bold ${textSize}px ui-monospace, monospace`;
  ctx.textBaseline = 'top';
  const label = (text: string, x: number, y: number, align: CanvasTextAlign) => {
    ctx.textAlign = align;
    if (chipColor) {
      const w = ctx.measureText(text).width;
      ctx.fillStyle = chipColor;
      ctx.fillRect((align === 'right' ? x - w : x) - 4, y - 3, w + 8, textSize + 6);
    }
    ctx.fillStyle = labelColor;
    ctx.fillText(text, x, y);
  };
  if (food != null) label(`FOOD ${food.toFixed(1)}mo`, 8, topLabelY, 'left');
  if (water != null) label(`WATER ${Math.round(water)}L/d`, width - 8, topLabelY, 'right');
  if (power != null) label(`POWER ${Math.round(power)}kW`, 8, bottomLabelY, 'left');
  if (volume != null) label(`VOL ${Math.round(volume)}m³`, width - 8, bottomLabelY, 'right');
  // Reset baseline for downstream layers.
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'start';
  ctx.restore();
}

/**
 * Draw the DIVERGENCE highlight pass — bright rings around cells
 * whose agentId is in `divergedIds` (colonists alive on this side
 * but dead on the sibling at the same turn). Renders on top of the
 * normal glyph pass so the highlight reads as an overlay rather
 * than replacing the glyph.
 *
 * Pulses subtly via timeMs so the highlight stands out even in
 * dense panels without per-frame re-evolution of the ring.
 */
export function drawDivergenceHighlight(
  ctx: CanvasRenderingContext2D,
  cells: CellSnapshot[],
  positions: Map<string, GridPosition>,
  divergedIds: Set<string> | undefined,
  timeMs: number,
  sideColor: string,
): void {
  if (!divergedIds || divergedIds.size === 0) return;
  const pulse = 0.6 + 0.4 * Math.sin(timeMs * 0.004);
  ctx.save();
  for (const c of cells) {
    if (!c.alive) continue;
    if (!divergedIds.has(c.agentId)) continue;
    const pos = positions.get(c.agentId);
    if (!pos) continue;
    // Triple ring: bright inner, fading outer. Outer ring scales
    // with the sin-pulse so the whole set breathes at ~2s period.
    ctx.strokeStyle = sideColor;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.45 * pulse;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 14 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.2 * pulse;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 20 + pulse * 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Convert a CSS color string (hex or rgb/rgba) to rgba with a given
 *  alpha. Accepts canvas-resolved colors; unresolved `var(--x)` would
 *  silently fail at the canvas layer so callers are expected to pass
 *  a concrete color. */
function withAlpha(color: string, alpha: number): string {
  const c = color.trim();
  if (c.startsWith('#')) {
    const n = parseInt(c.slice(1), 16);
    if (c.length === 7) {
      const r = (n >> 16) & 0xff;
      const g = (n >> 8) & 0xff;
      const b = n & 0xff;
      return `rgba(${r},${g},${b},${alpha})`;
    }
  }
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(',').map(s => s.trim());
    if (parts.length >= 3) {
      return `rgba(${parts[0]},${parts[1]},${parts[2]},${alpha})`;
    }
  }
  return c;
}
