/**
 * What the Sim tab's grid panels work out before they draw: which roster
 * each leader's panel shows.
 *
 * @module paracosm/dashboard/sim/watch-grid.helpers
 */
import type { TurnSnapshot } from '../viz/viz-types';

/** The turn of a leader's latest roster; 0 before its first. */
export function latestTurn(snaps: readonly TurnSnapshot[] | undefined): number {
  return snaps && snaps.length > 0 ? snaps[snaps.length - 1].turn : 0;
}

/** Select recorded frames of one place, allowing the first frame as the legacy start. */
export function colonyHistory(
  recorded: TurnSnapshot[],
  turn: number | undefined,
  start?: TurnSnapshot,
): TurnSnapshot[] {
  const past = recorded.filter(snapshot => turn === undefined || snapshot.turn <= turn);
  if (start && (turn === undefined || turn >= start.turn) && !past.some(snapshot => snapshot.turn === start.turn)) {
    return [start, ...past];
  }
  return turn === 0 && past.length === 0 && recorded.length > 0 ? recorded.slice(0, 1) : past;
}

/**
 * The people alive in this colony and dead in the other one at the same turn:
 * the marks where the two fields differ. A person the other colony never had
 * (a child born in one alone) is no gap, and two colonies on different turns
 * have none yet.
 */
export function aliveOnlyHere(here: TurnSnapshot | undefined, there: TurnSnapshot | undefined): Set<string> {
  if (!here || !there || here.turn !== there.turn) return new Set();
  const dead = new Set(there.cells.filter(cell => !cell.alive).map(cell => cell.agentId));
  return new Set(here.cells.filter(cell => cell.alive && dead.has(cell.agentId)).map(cell => cell.agentId));
}
