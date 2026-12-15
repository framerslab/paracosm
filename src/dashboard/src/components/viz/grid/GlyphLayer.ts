import type { CellSnapshot, GridPosition } from '../viz-types.js';

interface DrawGlyphsOptions {
  intensity?: number;
  divergedIds?: Set<string>;
  divergenceOnly?: boolean;
  /** performance.now() — drives the featured-colonist sinusoidal pulse
   *  so it breathes at ~2s period without a per-glyph timer. */
  timeMs?: number;
}

/** How the run view draws its people over the tiles. */
export interface RingLook {
  /** The radius of a person's ring and of a featured one's, in pixels. */
  person: number;
  featured: number;
  /** The colour of the disc under each ring: the field's ground. */
  ground: string;
  /** The colour of a person alive here and dead in the other colony, and of the cross of one who died here alone. */
  gap: string;
  /** The people who died here and live in the other colony. */
  lost?: ReadonlySet<string>;
  /**
   * Visualization's Mood view: the colour of a mood, for a ring round each
   * person on a wider disc of the ground. A mood with no colour draws none.
   */
  mood?: (mood: string) => string | undefined;
}

/** How far a mood's ring stands past a person's ring, and how wide it draws. */
const MOOD_PAST = 4.5;
const MOOD_WIDTH = 3;

/** How far a ring's disc reaches past it, and a featured person's outer ring. */
const DISC_PAST = 2.5;
const HALO_PAST = 4;
/** Half the width of a cross. */
const CROSS_ARM = 5;

/** Outlined colonist markers. Primary hit-test target. Featured
 *  colonists get an outer halo that sinusoidally pulses with `timeMs`
 *  so the eye tracks them without losing positional stability.
 *  `searchQuery` (case-insensitive substring) highlights matching
 *  colonists with a bright amber ring and dims non-matches.
 *  `nameLabels` when true renders first-name labels under featured
 *  and diverged glyphs — surfaces narrative-important colonists
 *  without requiring hover. */
export function drawGlyphs(
  ctx: CanvasRenderingContext2D,
  cells: CellSnapshot[],
  positions: Map<string, GridPosition>,
  sideColor: string,
  intensity = 1,
  divergedIds?: Set<string>,
  divergenceOnly = false,
  timeMs = 0,
  searchQuery = '',
  nameLabels = false,
  labelColor = 'rgba(216, 204, 176, 0.9)',
  // Background plate behind each name label. Default was the dark-mode
  // value 'rgba(10, 8, 6, 0.55)' — fine over near-black canvas, but in
  // light mode stamped 100+ near-black rects on a cream canvas across
  // every cohort panel, which the user read as "dim/dark gradient" on
  // cached-run loads (where every glyph paints in one frame instead of
  // streaming in). Threaded through from LivingSwarmGrid so it picks
  // up `var(--bg-deep)` at the active theme value.
  labelChipBg = 'rgba(10, 8, 6, 0.55)',
  textSize = 9,
  maxAlwaysOnNames = Infinity,
  // How strongly each person who is arriving or leaving between two turns is
  // drawn, 0 unseen to 1 whole; everyone else is drawn whole.
  fades?: ReadonlyMap<string, number>,
  // The run view's rings: larger, at full strength and over tiles, each on a
  // disc of the field's ground. Omitted, the rings draw as Visualization's do.
  rings?: RingLook,
): void {
  void ({} as DrawGlyphsOptions);
  ctx.save();
  const pulse = 0.5 + 0.5 * Math.sin(timeMs * 0.003);
  const tokens = searchQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const hasQuery = tokens.length > 0;
  const matchCell = (c: CellSnapshot): boolean => {
    if (!hasQuery) return false;
    const hay = `${c.name} ${c.department} ${c.role} ${c.mood}`.toLowerCase();
    return tokens.every(t => hay.includes(t));
  };
  if (rings) {
    // Every disc first, so no person's disc cuts into a neighbour's ring.
    ctx.fillStyle = rings.ground;
    for (const c of cells) {
      const pos = positions.get(c.agentId);
      const fade = fades?.get(c.agentId) ?? 1;
      if (!c.alive || !pos || fade <= 0) continue;
      ctx.globalAlpha = fade;
      ctx.beginPath();
      const outer = c.featured ? rings.featured + HALO_PAST : rings.person;
      ctx.arc(pos.x, pos.y, outer + (rings.mood ? MOOD_PAST + MOOD_WIDTH : DISC_PAST), 0, Math.PI * 2);
      ctx.fill();
    }
    // Someone who died here and lives in the other colony: a cross where they stood.
    ctx.lineCap = 'round';
    for (const c of cells) {
      const pos = positions.get(c.agentId);
      if (c.alive || !pos || !rings.lost?.has(c.agentId)) continue;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, CROSS_ARM + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rings.gap;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pos.x - CROSS_ARM, pos.y - CROSS_ARM);
      ctx.lineTo(pos.x + CROSS_ARM, pos.y + CROSS_ARM);
      ctx.moveTo(pos.x + CROSS_ARM, pos.y - CROSS_ARM);
      ctx.lineTo(pos.x - CROSS_ARM, pos.y + CROSS_ARM);
      ctx.stroke();
    }
    for (const c of cells) {
      const pos = positions.get(c.agentId);
      const fade = fades?.get(c.agentId) ?? 1;
      if (!c.alive || !pos || fade <= 0) continue;
      const gap = divergedIds?.has(c.agentId) ?? false;
      const r = c.featured ? rings.featured : rings.person;
      // Find: a match is ringed once more, and everyone else is drawn faint.
      const found = hasQuery && matchCell(c);
      ctx.globalAlpha = hasQuery && !found ? fade * 0.3 : fade;
      const moodColour = rings.mood?.(c.mood || 'neutral');
      if (moodColour) {
        ctx.strokeStyle = moodColour;
        ctx.lineWidth = MOOD_WIDTH;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, (c.featured ? r + HALO_PAST : r) + MOOD_PAST, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (found) {
        ctx.strokeStyle = sideColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r + HALO_PAST + (moodColour ? MOOD_PAST + MOOD_WIDTH + 2 : 4), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = gap ? rings.gap : sideColor;
      ctx.lineWidth = gap ? 3 : 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.stroke();
      if (!c.featured) continue;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r + HALO_PAST, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  for (const c of cells) {
    if (!c.alive) continue;
    const pos = positions.get(c.agentId);
    if (!pos) continue;
    const diverged = divergedIds?.has(c.agentId) ?? false;
    if (divergenceOnly && !diverged) continue;
    const matchesSearch = matchCell(c);
    const searchDim = hasQuery && !matchesSearch;
    const r = c.featured ? 5 : 3;
    const fade = fades?.get(c.agentId) ?? 1;
    if (fade <= 0) continue;
    const baseAlpha = (c.featured ? 0.95 : 0.75) * fade;
    const searchAlphaMult = searchDim ? 0.25 : 1;

    if (c.featured && !searchDim) {
      // Static outer ring around featured colonists. Previously
      // pulsed with a sinusoid ("breathing" halo that expanded
      // ~5→10px over 2s), but users consistently misread the
      // animation as a moving ball on the canvas — the pulse was a
      // stylistic flourish that read as meaningful signal. Keep a
      // solid ring so featured colonists still stand out without
      // the distracting motion.
      const haloR = r + 6;
      const haloAlpha = 0.42 * intensity * fade;
      ctx.strokeStyle = sideColor;
      ctx.lineWidth = 1;
      ctx.globalAlpha = haloAlpha;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, haloR, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (matchesSearch) {
      // Bright amber search halo, thicker than normal rings so matches
      // pop even in dense clusters.
      const mPulse = 0.7 + 0.3 * Math.sin(timeMs * 0.006);
      ctx.strokeStyle = 'rgba(248, 225, 150, 1)';
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = intensity * mPulse;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (diverged && !searchDim) {
      ctx.strokeStyle = 'rgba(232, 180, 74, 0.9)';
      ctx.lineWidth = 2;
      ctx.globalAlpha = intensity * fade;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = diverged ? 'rgba(224, 101, 48, 1)' : sideColor;
    ctx.lineWidth = c.featured || diverged || matchesSearch ? 1.6 : 1;
    ctx.globalAlpha = (diverged ? fade : baseAlpha) * intensity * searchAlphaMult;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Always-on name labels for featured + diverged colonists. Rendered
  // in a second pass so labels aren't overdrawn by adjacent glyph strokes.
  if (nameLabels) {
    ctx.font = `${textSize}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const plates: Array<{ left: number; top: number; right: number; bottom: number }> = [];
    for (const c of cells) {
      if (plates.length >= maxAlwaysOnNames) break;
      if (!c.alive) continue;
      const pos = positions.get(c.agentId);
      if (!pos) continue;
      const diverged = divergedIds?.has(c.agentId) ?? false;
      if (divergenceOnly && !diverged) continue;
      if (!c.featured && !diverged) continue;
      // A name is set once its person is whole: none for a person still fading in or out.
      if ((fades?.get(c.agentId) ?? 1) < 1) continue;
      const matchesSearch = matchCell(c);
      const searchDim = hasQuery && !matchesSearch;
      if (searchDim) continue;
      const label = c.name.split(/\s+/)[0];
      const y = pos.y + (c.featured ? 12 : 10);
      // Plate behind the label so it reads over the RD field.
      const halfWidth = ctx.measureText(label).width / 2 + 3;
      const plate = { left: pos.x - halfWidth, top: y - 1, right: pos.x + halfWidth, bottom: y + textSize };
      // The roster and hit targets still expose every colonist. Keep the
      // first readable plate when two names compete for the same pixels.
      if (maxAlwaysOnNames !== Infinity && (plate.left < 0 || plate.right > ctx.canvas.clientWidth ||
        plate.bottom > ctx.canvas.clientHeight)) continue;
      if (plates.some(other => plate.left < other.right && plate.right > other.left &&
        plate.top < other.bottom && plate.bottom > other.top)) continue;
      plates.push(plate);
      ctx.fillStyle = labelChipBg;
      ctx.fillRect(plate.left, plate.top, 2 * halfWidth, textSize + 1);
      ctx.fillStyle = diverged
        ? 'rgba(232, 180, 74, 0.95)'
        : labelColor;
      ctx.globalAlpha = maxAlwaysOnNames === Infinity ? intensity : 1;
      ctx.fillText(label, pos.x, y);
    }
  }
  ctx.restore();
}
