/**
 * Where a turn's sources and forged tools stand on a colony's field: each on a
 * tile among its department's people, clear of them and of each other.
 *
 * Pure: the same marks, people and field give the same places.
 *
 * @module paracosm/dashboard/viz/grid/fieldMarks
 */
import type { GridPosition } from '../viz-types';

/** One source or tool to mark on a field. */
export interface FieldMark {
  id: string;
  kind: 'source' | 'tool';
  /** The department whose people it stands among. */
  department: string;
  /** A tool the judge turned down. */
  rejected: boolean;
  /** What it is, for its key's name. */
  label: string;
}

/** A mark's box on the field, in pixels: the size it draws at and the least a pointer needs. */
export const MARK_SIZE = 24;
/** Kept clear between a mark's middle and a person's ring, and between two marks. */
const FROM_PERSON = 19;
const FROM_MARK = MARK_SIZE + 4;

/**
 * Each mark's middle. A mark takes the middle of the nearest free tile to its
 * department's own middle; a crowded field gives up the room round the people
 * first, and then the room between marks.
 */
export function placeMarks(
  marks: readonly FieldMark[],
  centers: ReadonlyMap<string, GridPosition>,
  people: readonly GridPosition[],
  size: { w: number; h: number },
  grid: { cols: number; rows: number },
): Map<string, GridPosition> {
  const placed = new Map<string, GridPosition>();
  if (size.w === 0 || size.h === 0) return placed;
  const cw = size.w / grid.cols;
  const ch = size.h / grid.rows;
  const tiles: GridPosition[] = [];
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) tiles.push({ x: (col + 0.5) * cw, y: (row + 0.5) * ch });
  }
  const clear = (tile: GridPosition, others: Iterable<GridPosition>, room: number) => {
    for (const other of others) if ((other.x - tile.x) ** 2 + (other.y - tile.y) ** 2 < room ** 2) return false;
    return true;
  };
  for (const mark of marks) {
    const middle = centers.get(mark.department.toLowerCase()) ?? { x: size.w / 2, y: size.h / 2 };
    const near = [...tiles].sort((a, b) =>
      (a.x - middle.x) ** 2 + (a.y - middle.y) ** 2 - (b.x - middle.x) ** 2 - (b.y - middle.y) ** 2);
    const at = near.find(tile => clear(tile, placed.values(), FROM_MARK) && clear(tile, people, FROM_PERSON))
      ?? near.find(tile => clear(tile, placed.values(), FROM_MARK))
      ?? near[placed.size % near.length];
    placed.set(mark.id, at);
  }
  return placed;
}
