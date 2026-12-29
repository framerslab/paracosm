/**
 * The people both colonies held whose lives came out differently: alive under
 * one leader and dead under the other. Both colonies begin with the same
 * people, so this is what the gap between two leaders means for a person.
 *
 * @module paracosm/dashboard/result/fates
 */
import type { CellSnapshot, TurnSnapshot } from '../viz/viz-types';

export interface Fate {
  agentId: string;
  name: string;
  role: string;
  department: string;
  /** The turn whose roster first holds them as dead, by leader; null where they are alive. */
  died: readonly [number | null, number | null];
}

interface Life { cell: CellSnapshot; died: number | null }

/** Each person of a colony as its roster at `turn` holds them, with the turn they died. */
function livesOf(snapshots: readonly TurnSnapshot[], turn: number): Map<string, Life> {
  const lives = new Map<string, Life>();
  for (const snapshot of snapshots) {
    if (snapshot.turn > turn) break;
    for (const cell of snapshot.cells) {
      const known = lives.get(cell.agentId);
      lives.set(cell.agentId, { cell, died: cell.alive ? null : known?.died ?? snapshot.turn });
    }
  }
  return lives;
}

/**
 * Whoever is alive in one colony and dead in the other at a turn, in the
 * order they died. Two colonies can give one id to two children born in the
 * same year, so the same person is the same id under the same name.
 */
export function readFates(snapshots: readonly [readonly TurnSnapshot[] | undefined, readonly TurnSnapshot[] | undefined], turn = Number.POSITIVE_INFINITY): Fate[] {
  const [first, second] = snapshots.map(one => livesOf(one ?? [], turn));
  const fates: Fate[] = [];
  for (const [agentId, a] of first) {
    const b = second.get(agentId);
    if (!b || a.cell.name !== b.cell.name || (a.died === null) === (b.died === null)) continue;
    const { name, role, department } = (a.died === null ? a : b).cell;
    fates.push({ agentId, name, role, department, died: [a.died, b.died] });
  }
  const turnOf = (fate: Fate): number => fate.died[0] ?? fate.died[1] ?? 0;
  return fates.sort((x, y) => turnOf(x) - turnOf(y) || x.name.localeCompare(y.name));
}
