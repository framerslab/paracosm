/**
 * The age of each Game of Life tile and the person it grew from, for the
 * fields that play a run turn by turn: Watch's and the home page's.
 *
 * `GameOfLifeLayer` seeds a whole turn at once and keeps a tile's fade in the
 * same grid the rule reads. A field that plays through a turn needs two more
 * things: when each tile was born, so this turn's tiles stand out from the
 * turns before it, and who it grew from, so a tile can be named. This file
 * holds that rule and draws nothing.
 *
 * The rule:
 * - A turn takes GENERATIONS_PER_TURN generations. At each one the field
 *   steps once by Conway's B3/S23, with no wrap at its edges, and the next
 *   few of the turn's living people plant the pattern of their mood at their
 *   place (the patterns `seedFromColonists` plants) on the cells that are
 *   empty, so a tile that already lives keeps its age. People planted all at
 *   once overfill the field, which then dies within a few generations. A
 *   turn still on screen after its last generation, as a live run's is while
 *   the next one is worked out, keeps stepping and its people plant again in
 *   the same order.
 * - A birth takes the turn it happens in and the person of its nearest
 *   living neighbour. A tile that lives on keeps both.
 * - The tiles a turn ends with stay drawn under the next turns' tiles, dimmer
 *   with each turn, until they are more than OLDEST_TURNS turns old. A tile
 *   that lives on past that stays at the dimmest step, and one born in the
 *   turn on screen that dies goes dark at once.
 *
 * Everything here is a pure function of the run's turns, the people's places
 * and the generation asked for, so a pause, a jump, a reload and a live run
 * draw the same field.
 *
 * @module paracosm/dashboard/viz/grid/golAges
 */
import type { CellSnapshot, GridPosition } from '../viz-types.js';
import { createGolState, seedFromColonists, type GolState } from './GameOfLifeLayer.js';

/** How many generations a field takes through one turn. */
export const GENERATIONS_PER_TURN = 12;
/** How many turns after its birth a tile that no longer lives is still drawn, and how many older steps there are. */
export const OLDEST_TURNS = 3;
/** The strength of a tile born in the turn on screen; each older turn is one less, down to 1, and 0 is an empty cell. */
export const NEWEST_STRENGTH = OLDEST_TURNS + 1;
/** The side of a tile a field is laid out for, in pixels. */
const TILE_PX = 36;
/**
 * A field narrower than this is half a phone's width: its tiles are smaller,
 * so each person still has one of their own, and it stands no names.
 */
export const NARROW_FIELD_PX = 240;
const NARROW_TILE_PX = 24;
/** How many turns a field's history is counted in blocks of; see `firstTurnOf`. */
const HISTORY_BLOCK = 8;

/** What a tile needs to know of a person. */
export type TilePerson = Pick<CellSnapshot, 'agentId' | 'alive' | 'mood'>;

/** One turn's people, as a run's snapshot holds them. */
export interface TileTurn {
  turn: number;
  cells: readonly TilePerson[];
}

/** A field's tiles at one generation, row by row. */
export interface TileField {
  cols: number;
  rows: number;
  /** NEWEST_STRENGTH for a tile born this turn, one less for each older turn, 0 for an empty cell. */
  strength: Uint8Array;
  /** The `agentId` of the person each tile grew from; null for an empty cell. */
  owner: Array<string | null>;
  /** The turn each tile was born in; 0 for an empty cell. */
  bornTurn: Int16Array;
}

/** How many tiles a field of this size takes each way: near-square tiles close to TILE_PX, or to NARROW_TILE_PX on a narrow field. */
export function tileGridFor(w: number, h: number): { cols: number; rows: number } {
  const side = w < NARROW_FIELD_PX ? NARROW_TILE_PX : TILE_PX;
  return { cols: Math.max(6, Math.round(w / side)), rows: Math.max(4, Math.round(h / side)) };
}

/** FNV-1a over a string. */
function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The turn's living people in the order they plant: the same for the same turn, and another for the next. */
function plantingOrder(turn: TileTurn): TilePerson[] {
  return turn.cells
    .filter(person => person.alive)
    .map(person => ({ person, rank: hashOf(`${person.agentId}|${turn.turn}`) }))
    .sort((x, y) => x.rank - y.rank || (x.person.agentId < y.person.agentId ? -1 : 1))
    .map(({ person }) => person);
}

/** The eight neighbours, the four that share a side first: a birth takes its person from the first that lives. */
const NEIGHBOURS = [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;

/** The living tiles of a field: the turn each was born in, 0 where nothing lives, and its person. */
interface Living {
  born: Int16Array;
  owner: Array<string | null>;
}

/** The next generation by B3/S23; a birth takes `turn` and its nearest living neighbour's person. */
function nextGeneration(now: Living, turn: number, cols: number, rows: number): Living {
  const next: Living = { born: new Int16Array(cols * rows), owner: new Array<string | null>(cols * rows).fill(null) };
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      let living = 0;
      let nearest: string | null = null;
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || now.born[ny * cols + nx] === 0) continue;
        if (living === 0) nearest = now.owner[ny * cols + nx];
        living += 1;
      }
      const at = y * cols + x;
      if (now.born[at] !== 0 && (living === 2 || living === 3)) {
        next.born[at] = now.born[at];
        next.owner[at] = now.owner[at];
      } else if (now.born[at] === 0 && living === 3) {
        next.born[at] = turn;
        next.owner[at] = nearest;
      }
    }
  }
  return next;
}

/** The tiles each person plants: their mood's pattern at their place, read off a scratch grid `seedFromColonists` fills. */
function patternsOf(
  people: readonly TilePerson[], scratch: GolState, places: Map<string, GridPosition>, size: { w: number; h: number },
): number[][] {
  return people.map(person => {
    // The seeder reads a person's id, mood and whether they live, which TilePerson holds.
    seedFromColonists(scratch, [person as CellSnapshot], places, size.w, size.h);
    const tiles: number[] = [];
    for (let at = 0; at < scratch.grid.length; at += 1) if (scratch.grid[at] !== 0) tiles.push(at);
    return tiles;
  });
}

/**
 * The index of the first turn a field is grown from. Growing from the run's
 * start costs more with every turn, and growing from a fixed number of turns
 * back changes about a third of the tiles at every turn, since the field then
 * starts from another turn each time. So the start moves in blocks: it is the
 * run's first turn for its first HISTORY_BLOCK + OLDEST_TURNS turns, and then
 * one block on, always OLDEST_TURNS turns or more before the last.
 */
function firstTurnOf(last: number): number {
  return Math.max(0, Math.floor((last - OLDEST_TURNS) / HISTORY_BLOCK)) * HISTORY_BLOCK;
}

/**
 * The tiles of a field at one generation of a turn.
 *
 * @param history The run's turns in order, up to and including the turn on screen, which is the last.
 * @param placesOf Each person's place in a field of `size` at a turn.
 * @param generation 0 at the turn's start; GENERATIONS_PER_TURN is the turn as it ends, and a turn held on screen may go past it.
 */
export function tileFieldAt<Turn extends TileTurn>(
  history: readonly Turn[],
  placesOf: (turn: Turn) => Map<string, GridPosition>,
  size: { w: number; h: number },
  grid: { cols: number; rows: number },
  generation: number,
): TileField {
  const { cols, rows } = grid;
  const count = cols * rows;
  const field: TileField = {
    cols, rows, strength: new Uint8Array(count), owner: new Array<string | null>(count).fill(null), bornTurn: new Int16Array(count),
  };
  const last = history.length - 1;
  if (last < 0 || size.w <= 0 || size.h <= 0) return field;

  const scratch = createGolState(cols, rows);
  let living: Living = { born: new Int16Array(count), owner: new Array<string | null>(count).fill(null) };
  /** The tiles each earlier turn ended with, the newest over the oldest. */
  const kept: Living = { born: new Int16Array(count), owner: new Array<string | null>(count).fill(null) };
  const first = firstTurnOf(last);
  for (let index = first; index <= last; index += 1) {
    const turn = history[index];
    const people = plantingOrder(turn);
    const patterns = patternsOf(people, scratch, placesOf(turn), size);
    const each = Math.ceil(people.length / GENERATIONS_PER_TURN);
    const end = index === last ? Math.max(0, Math.floor(generation)) : GENERATIONS_PER_TURN;
    // A run's turns count from 1, and 0 marks an empty cell: a turn 0 counts as the turn before 1.
    const stamp = turn.turn || -1;
    for (let g = 0; g <= end; g += 1) {
      if (index > first || g > 0) living = nextGeneration(living, stamp, cols, rows);
      const from = (g % GENERATIONS_PER_TURN) * each;
      for (let who = from; who < Math.min(from + each, people.length); who += 1) {
        for (const at of patterns[who]) {
          // A tile that already lives keeps its birth turn and its person: planting on it is no birth.
          if (living.born[at] !== 0) continue;
          living.born[at] = stamp;
          living.owner[at] = people[who].agentId;
        }
      }
    }
    if (index === last) break;
    for (let at = 0; at < count; at += 1) {
      if (living.born[at] === 0) continue;
      kept.born[at] = living.born[at];
      kept.owner[at] = living.owner[at];
    }
  }

  const now = history[last].turn;
  for (let at = 0; at < count; at += 1) {
    const lives = living.born[at] !== 0;
    const tile = lives ? living : kept;
    if (tile.born[at] === 0) continue;
    const bornTurn = tile.born[at] === -1 ? 0 : tile.born[at];
    const age = now - bornTurn;
    // A tile that still lives stays at the oldest step; one only kept from an earlier turn goes.
    if (!lives && age > OLDEST_TURNS) continue;
    field.strength[at] = NEWEST_STRENGTH - Math.min(age, OLDEST_TURNS);
    field.owner[at] = tile.owner[at];
    field.bornTurn[at] = bornTurn;
  }
  return field;
}
