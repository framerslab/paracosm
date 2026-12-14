/**
 * Paints the Game of Life tiles of a colony's field on the run view, under its
 * people on the same canvas: each person plants the pattern of their mood at
 * their place, and the field steps generation by generation while the turn
 * plays (golAges.ts). A tile born in the turn on screen draws at full strength
 * and each older turn's is dimmer, in three steps.
 *
 * A turn opened held draws the turn as it ends. Under reduced motion every
 * turn does, and nothing between two turns moves.
 *
 * @module paracosm/dashboard/viz/grid/fieldTiles
 */
import { TURN_STEP_MS } from '../../../hooks/useRunPlayhead';
import type { TurnClock } from '../../sim/turnClock';
import type { GridPosition, TurnSnapshot } from '../viz-types';
import { GENERATIONS_PER_TURN, NEWEST_STRENGTH, tileFieldAt, type TileField } from './golAges';
import { easeOut } from './gridPositions';

/** How strongly a tile draws over the field's ground, from 0 (empty) and its oldest step to a tile born this turn. */
export const TILE_OPACITY = [0, 0.18, 0.32, 0.5, 1] as const;
/** How long one generation stands at 1x: a turn's hold holds them all. */
export const GENERATION_MS = TURN_STEP_MS / GENERATIONS_PER_TURN;
/** A turn that stays on screen, as while a live run works on the next, steps for five minutes: each generation is drawn from the turn's start. */
const MOST_GENERATIONS = 600;
/** How long a tile takes to change its strength. */
const CHANGE_MS = 220;
/** The room between two tiles, on a field whose tiles have room for it. */
const GAP = 2;

/** How a field's turn plays. */
export interface FieldPlay {
  /** The turn plays: its generations step. */
  running: boolean;
  /** The turn opens before playback starts (an address that asks to play): its first generation stands. */
  waiting: boolean;
  speed: number;
  /** Counts each time the turn on screen is played again from its start: its tiles start again too. */
  round?: number;
}

export interface TileScene {
  /** The colony's turns in order; the last is the one on screen. */
  history: readonly TurnSnapshot[];
  /** Each person's middle at a turn, by `agentId`. */
  placesAt: (turn: TurnSnapshot) => Map<string, GridPosition>;
  size: { w: number; h: number };
  grid: { cols: number; rows: number };
  /** The tiles' colour and the ground they stand on. */
  color: string;
  ground: string;
  clock: TurnClock;
  waiting: boolean;
  /** Reduced motion: the turn stands as it ends. */
  still: boolean;
}

/** One field's tiles from frame to frame: what it drew last, and the step it is easing through. */
export interface TilePainter {
  /** The field as last painted, for telling which tile a pointer is on. */
  field: TileField | null;
  /** Paints the tiles as they stand now over the whole canvas. */
  paint: (ctx: CanvasRenderingContext2D, scene: TileScene) => void;
}

/**
 * Draws a field's tiles over the whole canvas, `share` of the way (0 to 1)
 * from the field `before` to `field`; without one, the field as it stands.
 */
export function drawTileField(
  ctx: CanvasRenderingContext2D, field: TileField, size: { w: number; h: number }, colours: { tile: string; ground: string },
  before: TileField | null = null, share = 1,
): void {
  const { cols, rows } = field;
  const cw = size.w / cols;
  const ch = size.h / rows;
  const gap = Math.min(cw, ch) >= 16 ? GAP : 1;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = colours.ground;
  ctx.fillRect(0, 0, size.w, size.h);
  ctx.fillStyle = colours.tile;
  for (let at = 0; at < field.strength.length; at += 1) {
    const from = TILE_OPACITY[before ? before.strength[at] : field.strength[at]];
    const to = TILE_OPACITY[field.strength[at]];
    const opacity = from + (to - from) * share;
    if (opacity < 0.01) continue;
    // A tile born now grows out of its middle to its place.
    const born = share < 1 && field.strength[at] === NEWEST_STRENGTH && before?.strength[at] !== NEWEST_STRENGTH;
    const inset = gap / 2 + (born ? (1 - share) * Math.min(cw, ch) * 0.28 : 0);
    ctx.globalAlpha = opacity;
    ctx.fillRect((at % cols) * cw + inset, Math.floor(at / cols) * ch + inset, cw - 2 * inset, ch - 2 * inset);
  }
  ctx.restore();
}

export function createTilePainter(): TilePainter {
  let history: readonly TurnSnapshot[] | null = null;
  let key = '';
  let generation = -1;
  let before: TileField | null = null;
  /** The clock's reading as the step on screen began: a pause stops the ease with it. */
  let since = 0;

  const painter: TilePainter = {
    field: null,
    paint(ctx, scene) {
      const { size: { w, h }, grid, clock } = scene;
      const { cols, rows } = grid;
      const elapsed = clock.elapsed();
      const held = scene.still || !scene.waiting && !clock.hasRun();
      const now = held ? GENERATIONS_PER_TURN : Math.min(MOST_GENERATIONS, Math.floor(elapsed / GENERATION_MS));
      const sized = `${w}x${h}/${cols}x${rows}`;
      if (scene.history !== history || sized !== key || now !== generation || !painter.field) {
        // Only a step of the turn on screen eases: a change of turn, size or run draws at once. A later turn that
        // comes in while this one stands leaves it as it is, a pause in the middle of a step included.
        const stands = !held && history !== null && sized === key
          && history.length === scene.history.length && history.at(-1)?.turn === scene.history.at(-1)?.turn;
        if (!stands || now !== generation) {
          before = stands && now === generation + 1 ? painter.field : null;
          since = elapsed;
        }
        history = scene.history;
        key = sized;
        generation = now;
        painter.field = tileFieldAt(scene.history, scene.placesAt, scene.size, grid, now);
      }
      const field = painter.field;
      const share = before ? easeOut(Math.min(1, (elapsed - since) / CHANGE_MS)) : 1;
      drawTileField(ctx, field, scene.size, { tile: scene.color, ground: scene.ground }, before, share);
    },
  };
  return painter;
}
