/**
 * The Game of Life tiles of a colony's field on Watch, on a canvas of their
 * own under the people: each person plants the pattern of their mood at their
 * place, and the field steps generation by generation while the turn plays
 * (golAges.ts). A tile born in the turn on screen draws at full strength and
 * each older turn's is dimmer, in three steps.
 *
 * A turn opened held draws the turn as it ends. Under reduced motion every
 * turn does, and nothing between two turns moves.
 *
 * @module paracosm/dashboard/viz/grid/FieldTiles
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { TURN_STEP_MS } from '../../../hooks/useRunPlayhead';
import { useTurnClock } from '../../sim/turnClock';
import type { GridPosition, TurnSnapshot } from '../viz-types';
import { GENERATIONS_PER_TURN, NEWEST_STRENGTH, tileFieldAt, tileGridFor, type TileField } from './golAges';
import { computeGridPositions, easeOut } from './gridPositions';

/** How strongly a tile draws over the field's ground, from 0 (empty) and its oldest step to a tile born this turn. */
export const TILE_OPACITY = [0, 0.18, 0.32, 0.5, 1] as const;
/** How long one generation stands at 1x: a turn's hold holds them all. */
export const GENERATION_MS = TURN_STEP_MS / GENERATIONS_PER_TURN;
/** How long a tile takes to change its strength. */
const CHANGE_MS = 220;
/** The room between two tiles. */
const GAP = 2;

export interface FieldPlay {
  /** The turn plays: its generations step. */
  running: boolean;
  /** The turn opens before playback starts (an address that asks to play): its first generation stands. */
  waiting: boolean;
  speed: number;
}

interface FieldTilesProps {
  /** The colony's turns in order; the last is the one on screen. */
  history: readonly TurnSnapshot[];
  size: { w: number; h: number };
  play: FieldPlay;
  still: boolean;
  /** The field as last drawn, for telling which tile a pointer is on. */
  drawn: MutableRefObject<TileField | null>;
}

/** Counts the page's changes of look, so a canvas reads its colours again. */
function useLookCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => setCount(n => n + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return count;
}

/**
 * The field's colours come from the page: `--field-tile` and `--field-ground`
 * as its holder sets them.
 */
export function FieldTiles({ history, size, play, still, drawn }: FieldTilesProps) {
  const look = useLookCount();
  const canvas = useRef<HTMLCanvasElement>(null);
  const { w, h } = size;
  const last = history.at(-1);
  const grid = useMemo(() => tileGridFor(w, h), [w, h]);
  const clock = useTurnClock(String(last?.turn ?? 0), play.running && !still, play.speed);
  const places = useMemo(() => {
    const known = new WeakMap<TurnSnapshot, Map<string, GridPosition>>();
    return (turn: TurnSnapshot) => {
      let at = known.get(turn);
      if (!at) known.set(turn, at = computeGridPositions(turn.cells, 'departments', w, h));
      return at;
    };
  }, [w, h]);

  // The canvas takes the field's size at the screen's own density.
  useLayoutEffect(() => {
    const layer = canvas.current;
    if (!layer || w === 0 || h === 0) return;
    const density = Math.min(2, window.devicePixelRatio || 1);
    layer.width = Math.round(w * density);
    layer.height = Math.round(h * density);
    layer.getContext('2d')?.setTransform(density, 0, 0, density, 0, 0);
    drawn.current = null;
  }, [w, h, drawn]);

  useLayoutEffect(() => {
    const layer = canvas.current;
    const ctx = layer?.getContext('2d');
    if (!layer || !ctx || w === 0 || h === 0) return;
    const { cols, rows } = grid;
    const style = getComputedStyle(layer);
    const color = style.getPropertyValue('--field-tile').trim();
    const ground = style.getPropertyValue('--field-ground').trim();
    const generationNow = () => still || !play.waiting && !clock.hasRun() ? GENERATIONS_PER_TURN : Math.floor(clock.elapsed() / GENERATION_MS);

    const paint = (from: TileField | null, to: TileField, share: number) => {
      const cw = w / cols;
      const ch = h / rows;
      ctx.globalAlpha = 1;
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = color;
      for (let at = 0; at < to.strength.length; at += 1) {
        const before = TILE_OPACITY[from?.strength[at] ?? 0];
        const after = TILE_OPACITY[to.strength[at]];
        const opacity = before + (after - before) * share;
        if (opacity < 0.01) continue;
        // A tile born now grows out of its middle to its place.
        const born = share < 1 && to.strength[at] === NEWEST_STRENGTH && (from?.strength[at] ?? 0) !== NEWEST_STRENGTH;
        const inset = GAP / 2 + (born ? (1 - share) * Math.min(cw, ch) * 0.28 : 0);
        ctx.globalAlpha = opacity;
        ctx.fillRect((at % cols) * cw + inset, Math.floor(at / cols) * ch + inset, cw - 2 * inset, ch - 2 * inset);
      }
      ctx.globalAlpha = 1;
      layer.dataset.generation = String(shown);
    };

    let shown = generationNow();
    let field = tileFieldAt(history, places, size, grid, shown);
    // A change of turn, look or size draws at once: only a step of the turn on screen eases.
    paint(null, field, 1);
    drawn.current = field;
    if (!clock.running) return;

    let frame = 0;
    let changing: { from: TileField; since: number } | null = null;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      if (document.hidden) return;
      const generation = generationNow();
      if (generation !== shown) {
        shown = generation;
        changing = { from: field, since: now };
        field = tileFieldAt(history, places, size, grid, generation);
        drawn.current = field;
      }
      if (!changing) return;
      const share = Math.min(1, (now - changing.since) * play.speed / CHANGE_MS);
      paint(changing.from, field, easeOut(share));
      if (share === 1) changing = null;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [history, places, size, grid, w, h, look, clock, play.waiting, play.speed, still, drawn]);

  useEffect(() => () => { drawn.current = null; }, [drawn]);

  return <canvas ref={canvas} data-layer="tiles" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />;
}
