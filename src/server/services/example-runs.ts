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
import { runOutcome, verdictCostUSD, verdictWinner, type ExampleRun } from './run-groups.js';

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
  let judged = 0;
  const populationByTurn = new Map<number, number>();
  const firstLeader = leaders[0];
  for (const { sse } of session.events) {
    const frame = readFrame(sse);
    if (!frame) continue;
    const { event, data } = frame;
    const named = verdictWinner(event, data);
    if (named !== undefined) winner = named;
    judged = verdictCostUSD(event, data) ?? judged;
    if (event === 'complete' && data.aborted === true) aborted = true;
    // A run's event comes wrapped in a `sim` frame; a run saved before the
    // wrapping sent it as a frame of its own name.
    const wrapped = event === 'sim';
    const type = wrapped ? data.type : event;
    const leader = typeof data.leader === 'string' ? data.leader : '';
    const inner = (wrapped ? (data.data && typeof data.data === 'object' ? data.data : {}) : data) as Record<string, unknown>;
    const cost = (inner._cost as { totalCostUSD?: unknown } | undefined)?.totalCostUSD;
    if (leader && typeof cost === 'number' && Number.isFinite(cost)) costByLeader.set(leader, cost);
    if (type === 'sim_aborted') aborted = true;
    if (type === 'provider_error' && failedAt === undefined) failedAt = maxTurn + 1;
    // A turn after a provider failure is the runner's placeholder, never a turn played.
    if (type === 'turn_done' && typeof inner.turn === 'number' && failedAt === undefined) {
      maxTurn = Math.max(maxTurn, inner.turn);
      // Older runs kept the colony's figures under `colony`.
      const metrics = (inner.metrics ?? inner.systems ?? inner.colony) as Record<string, unknown> | undefined;
      const population = metrics?.population;
      if (leader === firstLeader && typeof population === 'number' && Number.isFinite(population)) {
        populationByTurn.set(inner.turn, population);
      }
    }
  }
  const turns = maxTurn > 0 ? maxTurn : meta.turnCount;
  const costs = [...costByLeader.values()];
  const costUSD = typeof meta.totalCostUSD === 'number' ? meta.totalCostUSD
    : costs.length > 0 ? costs.reduce((sum, value) => sum + value, judged) : undefined;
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
 * How many session summaries one reader keeps: a session the store let go
 * that nobody asks for again is never seen to be gone, so the summaries
 * asked for least lately make way past this count.
 */
export const SESSION_SUMMARIES_KEPT = 500;

/**
 * Each saved session's summary, read once: a saved session's frames do not
 * change once saved, so it is summed up the first time it is asked for and
 * kept while the store holds it, up to `kept` summaries, the one asked for
 * least lately going first.
 *
 * @param kept How many summaries to keep ({@link SESSION_SUMMARIES_KEPT}).
 */
export function createSessionSummaries(kept = SESSION_SUMMARIES_KEPT): (
  store: Pick<SessionStore, 'getSession' | 'existingIds'>,
  ids: readonly string[],
) => Promise<Map<string, ExampleRun>> {
  // A Map keeps its insertion order: the first key is the one asked for least lately.
  const cache = new Map<string, ExampleRun>();
  /** The summaries being read: whoever asks for one meanwhile waits for it, and its frames are read once. */
  const coming = new Map<string, Promise<ExampleRun | null>>();
  const read = (store: Pick<SessionStore, 'getSession'>, id: string): Promise<ExampleRun | null> => {
    const onItsWay = coming.get(id);
    if (onItsWay) return onItsWay;
    const summary = (async () => {
      const session = await store.getSession(id);
      if (!session) return null;
      const summed = summariseExampleRun(session);
      // Reading a run's frames holds the server: other requests go between two of them, and whoever has only a moment goes on without the rest.
      await new Promise<void>(resolve => { setImmediate(resolve); });
      return summed;
    })().finally(() => { coming.delete(id); });
    coming.set(id, summary);
    return summary;
  };
  return async (store, ids) => {
    const out = new Map<string, ExampleRun>();
    const held = ids.length > 0 ? await store.existingIds(ids) : new Set<string>();
    for (const id of ids) {
      if (!held.has(id)) {
        cache.delete(id);
        continue;
      }
      let summary = cache.get(id);
      if (summary) {
        cache.delete(id);
      } else {
        const summed = await read(store, id);
        if (!summed) continue;
        summary = summed;
      }
      cache.set(id, summary);
      while (cache.size > Math.max(1, kept)) cache.delete(cache.keys().next().value!);
      out.set(id, summary);
    }
    return out;
  };
}

/**
 * Runs the home page played before the one it plays now. The hosted server
 * pinned each as it started, so it stays saved and an address that names it
 * still opens it, but it is no example any more: this one was saved before a
 * run kept its tools' code and tests.
 */
export const EARLIER_HOME_RUNS: ReadonlySet<string> = new Set(['694fff92-b3b1-4329-9fc6-247eed0ffd48']);

/**
 * The example runs of a session store: its pinned sessions, but for the ones
 * the home page played before ({@link EARLIER_HOME_RUNS}), and the home
 * page's session (`landingSessionId`) while the store holds it, newest
 * first. Each is summed up once from its frames; its title, which the
 * server writes after the save and an admin may change, is read fresh
 * from the listing each time.
 */
export function createExampleRunsReader(): (
  store: Pick<SessionStore, 'listSessions' | 'getSession' | 'existingIds'>,
  landingSessionId: string | null,
) => Promise<ExampleRun[]> {
  const summaries = createSessionSummaries();
  return async (store, landingSessionId) => {
    // Every session's listing (no frames): which are pinned, which the store holds, and their titles.
    const metas = new Map((await store.listSessions()).map(meta => [meta.id, meta]));
    const ids = [...metas.values()].filter(meta => meta.pinned && !EARLIER_HOME_RUNS.has(meta.id)).map(meta => meta.id);
    if (landingSessionId && metas.has(landingSessionId) && !ids.includes(landingSessionId)) ids.push(landingSessionId);
    const found = await summaries(store, ids);
    return ids.map(id => {
      const example = found.get(id);
      const title = metas.get(id)?.title;
      return example && title !== undefined ? { ...example, title } : example;
    }).filter((example): example is ExampleRun => example !== undefined)
      .sort((a, b) => b.createdAt - a.createdAt);
  };
}
