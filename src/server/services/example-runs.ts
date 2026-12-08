/**
 * The example runs a server shows a visitor who has no run of their own:
 * saved replays every visitor may open, summed up from their own frames.
 *
 * An example is a saved session an admin pinned, or the session the home
 * page plays (the one the dashboard's build names in its replay digest)
 * while the session store holds it. Such a session has no run record, so
 * its row is read from the session: its leaders, the turns its leaders
 * finished, what it cost, how it ended and a short line of the first
 * leader's population, a point a turn.
 *
 * @module paracosm/server/services/example-runs
 */
import type { SessionMeta, SessionStore, StoredSession } from '../stores/session.js';
import { runOutcome, verdictWinner, type ExampleRun } from './run-groups.js';

export type { ExampleRun };

/** The frame's event name and its parsed data, or null for a frame that holds none. */
function readFrame(sse: string): { event: string; data: Record<string, unknown> } | null {
  const lines = sse.split('\n');
  const event = lines.find(line => line.startsWith('event: '))?.slice(7).trim();
  const raw = lines.find(line => line.startsWith('data: '))?.slice(6);
  if (!event || !raw) return null;
  try {
    const data = JSON.parse(raw) as unknown;
    return data && typeof data === 'object' && !Array.isArray(data) ? { event, data: data as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}

/** Up to `n` points of `values`, evenly picked, first and last kept. */
function sample(values: number[], n = 8): number[] {
  if (values.length <= n) return values;
  return Array.from({ length: n }, (_, i) => values[Math.floor((i / (n - 1)) * (values.length - 1))]);
}

/** The leaders a session names: its full roster from three up, else its pair. */
function leadersOf(meta: SessionMeta): string[] {
  if (meta.leaders && meta.leaders.length > 0) return meta.leaders;
  return [meta.leaderA, meta.leaderB].filter((name): name is string => typeof name === 'string' && name.length > 0);
}

/** An example run's row, summed up from its saved session. */
export function summariseExampleRun(session: StoredSession): ExampleRun {
  const { meta } = session;
  const leaders = leadersOf(meta);
  let maxTurn = 0;
  let winner: string | undefined;
  let aborted = false;
  let failedAt: number | undefined;
  const costByLeader = new Map<string, number>();
  const populationByTurn = new Map<number, number>();
  const firstLeader = leaders[0];
  for (const { sse } of session.events) {
    const frame = readFrame(sse);
    if (!frame) continue;
    const { event, data } = frame;
    const named = verdictWinner(event, data);
    if (named !== undefined) winner = named;
    if (event === 'complete' && data.aborted === true) aborted = true;
    if (event !== 'sim') continue;
    const type = data.type;
    const leader = typeof data.leader === 'string' ? data.leader : '';
    const inner = (data.data && typeof data.data === 'object' ? data.data : {}) as Record<string, unknown>;
    const cost = (inner._cost as { totalCostUSD?: unknown } | undefined)?.totalCostUSD;
    if (leader && typeof cost === 'number' && Number.isFinite(cost)) costByLeader.set(leader, cost);
    if (type === 'sim_aborted') aborted = true;
    if (type === 'provider_error' && failedAt === undefined) failedAt = maxTurn + 1;
    if (type === 'turn_done' && typeof inner.turn === 'number') {
      maxTurn = Math.max(maxTurn, inner.turn);
      const metrics = (inner.metrics ?? inner.systems) as Record<string, unknown> | undefined;
      const population = metrics?.population;
      if (leader === firstLeader && typeof population === 'number' && Number.isFinite(population)) {
        populationByTurn.set(inner.turn, population);
      }
    }
  }
  const turns = maxTurn > 0 ? maxTurn : meta.turnCount;
  const costs = [...costByLeader.values()];
  const costUSD = typeof meta.totalCostUSD === 'number' ? meta.totalCostUSD
    : costs.length > 0 ? costs.reduce((sum, value) => sum + value, 0) : undefined;
  const example: ExampleRun = {
    id: meta.id,
    createdAt: meta.createdAt,
    leaders,
    outcome: runOutcome({
      leaderCount: leaders.length,
      winner: winner ?? null,
      failedAt: failedAt ?? null,
      stoppedAt: aborted ? turns ?? 0 : null,
    }),
    trajectory: sample([...populationByTurn.entries()].sort((a, b) => a[0] - b[0]).map(([, value]) => value)),
  };
  if (meta.scenarioId) example.scenarioId = meta.scenarioId;
  if (meta.scenarioName) example.scenarioName = meta.scenarioName;
  if (meta.title !== undefined) example.title = meta.title;
  if (typeof turns === 'number') example.turns = turns;
  if (costUSD !== undefined) example.costUSD = costUSD;
  if (typeof meta.durationMs === 'number') example.durationMs = meta.durationMs;
  return example;
}

/**
 * The example runs of a session store: its pinned sessions and the home
 * page's session (`landingSessionId`) while the store holds it, newest
 * first. A saved session does not change once saved, so each is read and
 * summed up once, and after that only whether the store still holds it.
 */
export function createExampleRunsReader(): (
  store: Pick<SessionStore, 'listSessions' | 'getSession' | 'existingIds'>,
  landingSessionId: string | null,
) => Promise<ExampleRun[]> {
  const cache = new Map<string, ExampleRun>();
  return async (store, landingSessionId) => {
    // With no owner the store lists the pinned sessions alone.
    const pinned = (await store.listSessions({ owner: null })).filter(meta => meta.pinned).map(meta => meta.id);
    const ids = landingSessionId && !pinned.includes(landingSessionId) ? [...pinned, landingSessionId] : pinned;
    const held = ids.length > 0 ? await store.existingIds(ids) : new Set<string>();
    const examples: ExampleRun[] = [];
    for (const id of ids) {
      if (!held.has(id)) {
        cache.delete(id);
        continue;
      }
      let example = cache.get(id);
      if (!example) {
        const session = await store.getSession(id);
        if (!session) continue;
        example = summariseExampleRun(session);
        cache.set(id, example);
      }
      examples.push(example);
    }
    return examples.sort((a, b) => b.createdAt - a.createdAt);
  };
}
