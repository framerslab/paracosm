/**
 * A run's people on its colonies' fields (crowd.ts), read from its turns: who
 * is drawn at each turn, where each of them stands, and whose names stand
 * beside them.
 *
 * A name stands for the run's first people of note: those the first roster
 * that features anyone does, in its order, for as long as they live. Where
 * fewer of them are alive than there are names, the turn's own featured
 * people take the free places, in the turn's order. Only the named carry the
 * double ring, so it always means a person named there.
 *
 * @module paracosm/dashboard/viz/grid/fieldCrowd
 */
import type { CellSnapshot, GridPosition, TurnSnapshot } from '../viz-types';
import { placeCrowd, standKey, type CrowdPlaces, type Stander } from './crowd';
import { tileGridFor } from './golAges';

/** How many names stand on a field at once, and how many people are kept in line for them. */
export const NAMES_STANDING = 3;
const NAMES_KEPT = 5;

interface Size { w: number; h: number }
interface Grid { cols: number; rows: number }

/** One colony's people on its field. */
export interface ColonyCrowd {
  /** Each person's middle at a turn, by `agentId`. */
  placesAt: (turn: TurnSnapshot, size: Size, grid?: Grid) => Map<string, GridPosition>;
  /** The side each standing name reads to, by `agentId`, and the middles of the places kept clear for them. */
  namesAt: (turn: TurnSnapshot, size: Size) => { ways: Map<string, 1 | -1>; kept: GridPosition[] };
  /** The turn with only its named people featured. */
  marked: (turn: TurnSnapshot) => TurnSnapshot;
}

const toStander = ({ agentId, name, department }: CellSnapshot): Stander => ({ agentId, name, department });
const keyOf = ({ w, h }: Size, { cols, rows }: Grid) => `${w}x${h}/${cols}x${rows}`;

/** The people a field draws at a turn: its living, and those who died there and live in the other colony. */
function drawnAt(turn: TurnSnapshot, others: ReadonlyArray<readonly TurnSnapshot[]>): Stander[] {
  const there = new Set(others.flatMap(other => other.find(one => one.turn === turn.turn)?.cells.filter(cell => cell.alive).map(cell => cell.agentId) ?? []));
  return turn.cells.filter(cell => cell.alive || there.has(cell.agentId)).map(toStander);
}

/**
 * The people of the colonies on screen, one entry each. Colonies that share
 * people stand them in the same places; two with nobody in common are laid out
 * each on its own.
 *
 * @param colonies Each colony's turns in order, the starting colony first where the run recorded one.
 */
export function createFieldCrowd(colonies: ReadonlyArray<readonly TurnSnapshot[]>): ColonyCrowd[] {
  const ids = colonies.map(turns => new Set(turns.flatMap(turn => turn.cells.map(cell => cell.agentId))));
  const shared = ids.length > 1 && [...ids[0]].some(id => ids[1].has(id));
  const inLine = colonies.map(turns => turns.map(turn => turn.cells.filter(cell => cell.featured && cell.alive))
    .find(featured => featured.length > 0)?.slice(0, NAMES_KEPT).map(cell => cell.agentId) ?? []);
  const drawn = colonies.map((turns, index) => turns.map(turn => drawnAt(turn, colonies.filter((_, other) => other !== index))));
  /** Who is named at a turn: the first people of note alive in it, then its own featured people. */
  const namedAt = (index: number, turn: TurnSnapshot): string[] => {
    const living = turn.cells.filter(cell => cell.alive);
    const alive = new Set(living.map(cell => cell.agentId));
    const kept = inLine[index].filter(id => alive.has(id));
    const own = living.filter(cell => cell.featured && !kept.includes(cell.agentId)).map(cell => cell.agentId);
    return [...kept, ...own].slice(0, NAMES_STANDING);
  };
  // Everyone named at some turn, in the order they first are: the layout keeps their names' room.
  const namedOver = colonies.map((turns, index) => [...new Set([...inLine[index], ...turns.flatMap(turn => namedAt(index, turn))])]);

  /** One layout for the colonies that share people, or one for each. */
  const layouts = new Map<string, CrowdPlaces>();
  const layoutOf = (index: number, size: Size, grid: Grid): CrowdPlaces => {
    const key = `${shared ? 'all' : index}:${keyOf(size, grid)}`;
    let layout = layouts.get(key);
    if (!layout) {
      layout = shared ? placeCrowd(drawn, size, [...new Set(namedOver.flat())], grid) : placeCrowd([drawn[index]], size, namedOver[index], grid);
      layouts.set(key, layout);
    }
    return layout;
  };

  return colonies.map((_, index) => {
    const placed = new WeakMap<TurnSnapshot, Map<string, Map<string, GridPosition>>>();
    const marks = new WeakMap<TurnSnapshot, TurnSnapshot>();
    const placesAt: ColonyCrowd['placesAt'] = (turn, size, grid = tileGridFor(size.w, size.h)) => {
      const bySize = placed.get(turn) ?? new Map<string, Map<string, GridPosition>>();
      placed.set(turn, bySize);
      const key = keyOf(size, grid);
      const known = bySize.get(key);
      if (known) return known;
      const { places } = layoutOf(index, size, grid);
      const at = new Map<string, GridPosition>();
      for (const cell of turn.cells) {
        const place = places.get(standKey(cell));
        if (place) at.set(cell.agentId, place);
      }
      // A roster from outside the run's turns stands by the same rule on its own.
      if (turn.cells.some(cell => cell.alive && !at.has(cell.agentId))) {
        const alone = placeCrowd([[turn.cells.filter(cell => cell.alive).map(toStander)]], size, [], grid).places;
        at.clear();
        for (const cell of turn.cells) {
          const place = alone.get(standKey(cell));
          if (place) at.set(cell.agentId, place);
        }
      }
      bySize.set(key, at);
      return at;
    };
    const marked: ColonyCrowd['marked'] = turn => {
      const known = marks.get(turn);
      if (known) return known;
      const named = new Set(namedAt(index, turn));
      const next = { ...turn, cells: turn.cells.map(cell => cell.featured === named.has(cell.agentId) ? cell : { ...cell, featured: named.has(cell.agentId) }) };
      marks.set(turn, next);
      // A turn that is marked already stays as it is.
      marks.set(next, next);
      return next;
    };
    return {
      placesAt, marked,
      namesAt: (turn, size) => {
        const layout = layoutOf(index, size, tileGridFor(size.w, size.h));
        const ways = new Map<string, 1 | -1>();
        const kept: GridPosition[] = [];
        for (const cell of marked(turn).cells) {
          const name = cell.alive && cell.featured ? layout.names.get(standKey(cell)) : undefined;
          if (!name) continue;
          ways.set(cell.agentId, name.way);
          for (const tile of name.tiles) {
            kept.push({ x: (tile % layout.cols + 0.5) * (size.w / layout.cols), y: (Math.floor(tile / layout.cols) + 0.5) * (size.h / layout.rows) });
          }
        }
        return { ways, kept };
      },
    };
  });
}
