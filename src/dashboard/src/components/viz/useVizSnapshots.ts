import { useMemo, useState } from 'react';
import type { StartingColony } from '../../../../runtime/orchestrator/snapshot-agents.js';
import type { GameState } from '../../hooks/useGameState';
import type { TurnSnapshot, CellSnapshot } from './viz-types';

/**
 * Extract per-turn TurnSnapshot arrays from GameState, keyed by leader
 * name. Pulls systems_snapshot events for the spatial cells data and
 * joins event_start / turn_start events to surface category flashes
 * per turn. Population, morale, food and each turn's own births and
 * deaths come from the snapshot payload; water, power and pressurized
 * volume, which a snapshot does not carry, come from the same turn's
 * `turn_done` metrics, so ECOLOGY can draw them on a live run and a
 * replay alike.
 *
 * Return shape is `Record<actorName, TurnSnapshot[]>` — F1 (arena-
 * ready refactor) generalized this away from the old `{ a, b }` pair.
 * Consumers read `snaps[actorIds[0]]` / `snaps[actorIds[1]]` for
 * the current 2-column dashboard; P2's N-column mode uses the full
 * map.
 */
export function useVizSnapshots(state: GameState): Record<string, TurnSnapshot[]> {
  const [read] = useState(createSnapshotReader);
  return useMemo(() => read(state), [read, state]);
}

/**
 * A reader of a run's snapshots that keeps each leader's list, the same one,
 * until that leader records something more. The state is computed afresh with
 * every event a run sends, so a run of 300 leaders would otherwise read, and
 * draw, all 300 again each time one of them moves.
 */
export function createSnapshotReader(): (state: GameState) => Record<string, TurnSnapshot[]> {
  let kept = new Map<string, { marks: readonly unknown[]; list: TurnSnapshot[] }>();
  let all: Record<string, TurnSnapshot[]> = {};
  return state => {
    const next: typeof kept = new Map();
    let same = state.actorIds.length === kept.size;
    for (const id of state.actorIds) {
      const actor = state.actors[id];
      if (!actor) continue;
      const { events, agentSnapshots } = actor;
      // A run's events only grow, and each keeps the record it arrived with.
      const marks = [events.length, events[0]?.data, events.at(-1)?.data, agentSnapshots.length, agentSnapshots.at(-1)];
      const known = kept.get(id);
      if (known && marks.every((mark, i) => mark === known.marks[i])) next.set(id, known);
      else {
        same = false;
        next.set(id, { marks, list: buildVizSnapshots({ ...state, actorIds: [id] })[id] });
      }
    }
    kept = next;
    if (!same) all = Object.fromEntries(Array.from(next, ([id, { list }]) => [id, list] as const));
    return all;
  };
}

/**
 * The pure body of {@link useVizSnapshots}. The reducer appends one roster
 * to `agentSnapshots` for each `systems_snapshot` event, in order, so the
 * i-th roster pairs with the i-th `systems_snapshot`; its turn number then
 * finds the turn's `turn_done`. A fork resumed after turn k numbers its
 * first snapshot k + 1, which an index-based turn lookup would miss.
 */
export function buildVizSnapshots(state: GameState): Record<string, TurnSnapshot[]> {
  const result: Record<string, TurnSnapshot[]> = {};

  for (const actorName of state.actorIds) {
    const s = state.actors[actorName];
    if (!s) continue;
    result[actorName] = [];

    const categoriesByTurn = new Map<number, string[]>();
    for (const e of s.events) {
      if ((e.type === 'event_start' || e.type === 'turn_start') && e.turn != null) {
        const cat = e.data?.category;
        if (typeof cat === 'string' && cat.length > 0) {
          const list = categoriesByTurn.get(e.turn) ?? [];
          if (!list.includes(cat)) list.push(cat);
          categoriesByTurn.set(e.turn, list);
        }
      }
    }

    const snapshotEvents = s.events.filter(e => e.type === 'systems_snapshot');
    for (let i = 0; i < s.agentSnapshots.length; i++) {
      const agents = s.agentSnapshots[i];
      const turnEvent = snapshotEvents[i];
      const dd = turnEvent?.data || {};
      const turnNum = (dd.turn as number | undefined) ?? i + 1;
      const turnDone = s.events.find(e => e.type === 'turn_done' && e.data?.turn === turnNum);
      const metrics = (turnDone?.data?.metrics ?? {}) as Record<string, unknown>;
      if (!Array.isArray(agents)) continue;
      const cells: CellSnapshot[] = agents.map(a => ({
        agentId: a.agentId,
        name: a.name,
        department: a.department,
        role: a.role,
        rank: a.rank,
        alive: a.alive,
        marsborn: a.marsborn,
        psychScore: a.psychScore,
        age: a.age,
        generation: a.generation,
        partnerId: a.partnerId,
        childrenIds: a.childrenIds || [],
        featured: a.featured,
        mood: a.mood,
        shortTermMemory: a.shortTermMemory || [],
      }));

      result[actorName].push(toTurnSnapshot(dd, turnNum, cells, metrics, categoriesByTurn.get(turnNum)));
    }
    result[actorName].sort((a, b) => a.turn - b.turn);
  }

  return result;
}

function toTurnSnapshot(
  data: Record<string, unknown>,
  turn: number,
  cells: CellSnapshot[],
  metrics: Record<string, unknown> = {},
  eventCategories: string[] = [],
): TurnSnapshot {
  const reading = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  return {
    turn,
    time: reading(data.time) ?? 0,
    cells,
    population: reading(data.population) ?? cells.filter(cell => cell.alive).length,
    morale: reading(data.morale) ?? 0,
    foodReserve: reading(data.foodReserve) ?? reading(metrics.foodMonthsReserve),
    waterLitersPerDay: reading(metrics.waterLitersPerDay),
    powerKw: reading(metrics.powerKw),
    pressurizedVolumeM3: reading(metrics.pressurizedVolumeM3),
    deaths: reading(data.deaths) ?? 0,
    births: reading(data.births) ?? 0,
    eventCategories,
  };
}

/** Read a pair's turn-zero roster and figures from its opening frame. */
export function startingColonySnapshot(start: StartingColony): TurnSnapshot {
  return toTurnSnapshot(start, start.turn, start.agents, start.metrics);
}
