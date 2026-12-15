/**
 * Where everyone stands on a colony's field: one tile each, for the whole run.
 *
 * The place a person wants is among their department (gridPositions.ts),
 * spread over the field's width. They take the nearest tile nobody alive with
 * them stands on, and keep it from turn to turn and in both colonies, so a
 * turn moves only the people who changed department and the two fields can be
 * compared. Where people outnumber the tiles, each tile is shared out in
 * parts, so a colony of 400 still gives everyone a place of their own.
 *
 * The people a page names are placed first, each with the tiles beside them
 * that their name needs: a name covers nobody. A person comes before a name,
 * so a full field gives the name's tiles up.
 *
 * Pure: the same people on a field of the same size stand in the same places.
 *
 * @module paracosm/dashboard/viz/grid/crowd
 */
import type { CellSnapshot, GridPosition } from '../viz-types';
import { tileGridFor } from './golAges';
import { computeGridPositions, hashString } from './gridPositions';

/** One person as they are drawn on a field at one turn. */
export interface Stander {
  agentId: string;
  /** Picks the place they want, so one person wants the same place wherever their run is drawn. */
  name: string;
  department: string;
}

/** A person at one department: they stand elsewhere once they change it. */
export const standKey = ({ agentId, department }: Pick<Stander, 'agentId' | 'department'>): string => `${agentId}|${department}`;

export interface CrowdPlaces {
  /** The places a field has each way: its tiles, or the parts of them people take where they outnumber the tiles. */
  cols: number;
  rows: number;
  /** Each person's middle at each department they serve in, by {@link standKey}. */
  places: Map<string, GridPosition>;
  /**
   * For each named person with room for their name, by {@link standKey}: which side of them it reads to (1 right,
   * -1 left) and the places kept clear for it, counted along the rows of `cols`.
   */
  names: Map<string, { way: 1 | -1; tiles: readonly number[] }>;
}

/** The share of a field's tiles people may fill before each tile is shared out in parts. */
const FULL = 0.75;
/** From this many tiles a field has room to keep a name for everyone it is given; a smaller one keeps the first three. */
const ROOMY_TILES = 120;
/** A name's width: what a letter takes, the room round its words, and how far it stands from its person. */
const NAME_LETTER_PX = 7.6;
const NAME_PAD_PX = 10;
const NAME_GAP_PX = 12;

interface Held extends Stander {
  key: string;
  /** The moments they are drawn in, and the fields those belong to: two people may share a place when no moment holds both. */
  moments: Set<number>;
  fields: Set<number>;
}

/**
 * @param fields The fields that share their places (both colonies of a pair), each as its turns in order, each turn as the people drawn in it.
 * @param named The people whose names stand on the field, most wanted first.
 * @param grid The field's tiles; the run view's own when omitted.
 */
export function placeCrowd(
  fields: ReadonlyArray<ReadonlyArray<readonly Stander[]>>,
  size: { w: number; h: number },
  named: readonly string[] = [],
  grid: { cols: number; rows: number } = tileGridFor(size.w, size.h),
): CrowdPlaces {
  const { w, h } = size;
  const places = new Map<string, GridPosition>();
  const names = new Map<string, { way: 1 | -1; tiles: readonly number[] }>();
  if (w <= 0 || h <= 0) return { ...grid, places, names };

  const people = new Map<string, Held>();
  let moment = 0;
  let most = 0;
  // Turn by turn over every field, so a later turn adds people after those who already stand.
  const turns = Math.max(0, ...fields.map(field => field.length));
  for (let turn = 0; turn < turns; turn += 1) {
    fields.forEach((field, index) => {
      const drawn = field[turn];
      if (!drawn) return;
      most = Math.max(most, drawn.length);
      for (const person of drawn) {
        const key = standKey(person);
        const held = people.get(key) ?? { agentId: person.agentId, name: person.name, department: person.department, key, moments: new Set(), fields: new Set() };
        held.moments.add(moment);
        held.fields.add(index);
        people.set(key, held);
      }
      moment += 1;
    });
  }
  if (people.size === 0) return { ...grid, places, names };

  const parts = Math.max(1, Math.ceil(Math.sqrt(most / (grid.cols * grid.rows * FULL))));
  const cols = grid.cols * parts;
  const rows = grid.rows * parts;
  const wanted = computeGridPositions(
    [...people.values()].map(person => ({ agentId: `${person.name}|${person.department}`, department: person.department }) as CellSnapshot),
    'departments', h, h,
  );
  const wantedAt = (person: Held) => {
    const at = wanted.get(`${person.name}|${person.department}`)!;
    return { x: (at.x / h) * cols - 0.5, y: (at.y / h) * rows - 0.5 };
  };
  /** Who stands on each place over the run, and whose name each is kept clear for. */
  const holders: Held[][] = Array.from({ length: cols * rows }, () => []);
  const kept: Held[][] = Array.from({ length: cols * rows }, () => []);
  const shares = <T,>(a: Set<T>, b: Set<T>): boolean => {
    for (const one of a) if (b.has(one)) return true;
    return false;
  };
  const meets = (person: Held) => (other: Held) => shares(person.moments, other.moments);
  const middle = (at: number, dx = 0, dy = 0): GridPosition => ({
    x: (at % cols + 0.5 + dx) * (w / cols), y: (Math.floor(at / cols) + 0.5 + dy) * (h / rows),
  });

  const naming = new Set(named.slice(0, grid.cols * grid.rows >= ROOMY_TILES ? named.length : 3));
  for (const person of people.values()) {
    if (!naming.has(person.agentId)) continue;
    const { x, y } = wantedAt(person);
    const width = person.name.length * NAME_LETTER_PX + NAME_PAD_PX + NAME_GAP_PX;
    const beside = Math.ceil((width - w / cols / 2) / (w / cols));
    const free = (at: number) => !holders[at].some(meets(person)) && !kept[at].some(meets(person));
    let best: { at: number; way: 1 | -1; beside: number[] } | null = null;
    let least = Infinity;
    for (let at = 0; at < holders.length; at += 1) {
      const col = at % cols;
      const away = (col - x) ** 2 + (Math.floor(at / cols) - y) ** 2;
      if (away >= least || !free(at)) continue;
      for (const way of [1, -1] as const) {
        if (col + way * beside < 0 || col + way * beside >= cols) continue;
        const tiles = Array.from({ length: beside }, (_, step) => at + way * (step + 1));
        if (!tiles.every(free)) continue;
        least = away;
        best = { at, way, beside: tiles };
        break;
      }
    }
    if (!best) continue;
    holders[best.at].push(person);
    for (const at of best.beside) kept[at].push(person);
    names.set(person.key, { way: best.way, tiles: best.beside });
    places.set(person.key, middle(best.at));
  }

  const far = (cols + rows) ** 2;
  for (const person of people.values()) {
    if (places.has(person.key)) continue;
    const { x, y } = wantedAt(person);
    const together = meets(person);
    let best = 0;
    let least = Infinity;
    for (let at = 0; at < holders.length; at += 1) {
      const away = (at % cols - x) ** 2 + (Math.floor(at / cols) - y) ** 2;
      if (away >= least) continue;
      // An empty place first, then one used on this field only while they are off it, then one a name would have
      // to give up, and last one shared with somebody.
      const taken = holders[at].some(together) ? 3 : kept[at].some(together) ? 2
        : holders[at].some(other => shares(person.fields, other.fields)) ? 1 : 0;
      if (away + taken * far < least) {
        least = away + taken * far;
        best = at;
      }
    }
    const beside = holders[best].filter(together).length;
    holders[best].push(person);
    for (const name of kept[best].filter(together)) {
      names.delete(name.key);
      for (const tile of kept) if (tile.includes(name)) tile.splice(tile.indexOf(name), 1);
    }
    // A little off the tile's middle, each person their own way, so a field is no grid of rings.
    const lean = (hashString(person.name) % 7 - 3) / 3;
    places.set(person.key, beside > 0 ? middle(best, beside % 2 ? 0.28 : -0.28, 0.28) : middle(best, lean * 0.12, lean * 0.05));
  }
  return { cols, rows, places, names };
}

/** How many people a field names at once, on Watch and on the home page alike. */
export const NAMED_AT_ONCE = 3;
/** How many people of note a run keeps in line for its names. */
export const OF_NOTE = 5;

/**
 * A field's people of note: the featured people of its first roster that
 * features anyone, in that roster's order, at most OF_NOTE. Only they are
 * named on the field, so a double ring always means a person named there.
 */
export function peopleOfNote(rosters: ReadonlyArray<ReadonlyArray<{ agentId: string; featured?: boolean; alive?: boolean }>>): string[] {
  for (const roster of rosters) {
    const featured = roster.filter(person => person.featured && person.alive !== false);
    if (featured.length > 0) return featured.slice(0, OF_NOTE).map(person => person.agentId);
  }
  return [];
}

/** Who a field names at a turn: its people of note alive on it then, in their order, at most NAMED_AT_ONCE. */
export function namedAt(ofNote: readonly string[], alive: Iterable<string>): string[] {
  const here = new Set(alive);
  return ofNote.filter(id => here.has(id)).slice(0, NAMED_AT_ONCE);
}
