/**
 * GET /api/v1/runs and its totals with `group=run`: one row a run (its run
 * key, the `bundleId` of two leaders and more, the `runId` of one), sorted
 * by any of the Library's six columns, narrowed to a range of instants, a
 * search and a scenario, and paged; without `group`, one row a leader
 * record as docs/HTTP_API.md documents. Also the example runs a server
 * lists to a visitor with none of their own, summed up from saved sessions.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handlePlatformApiRoute } from '../../src/server/routes/platform-api.js';
import { createSqliteRunHistoryStore } from '../../src/server/stores/sqlite-run-history.js';
import type { RunRecord } from '../../src/server/services/run-record.js';
import type { RunGroupRow } from '../../src/server/services/run-groups.js';
import { EARLIER_HOME_RUNS, createExampleRunsReader, createSessionSummaries, summariseExampleRun } from '../../src/server/services/example-runs.js';
import { openSessionStore, type TimestampedEvent } from '../../src/server/stores/session.js';

function record(overrides: Partial<RunRecord>): RunRecord {
  return {
    runId: `run_${Math.random().toString(36).slice(2, 10)}`,
    createdAt: '2026-12-08T09:14:00.000Z',
    scenarioId: 'mars-genesis',
    scenarioVersion: '0.9.0',
    actorConfigHash: 'leaders:abc',
    economicsProfile: 'balanced',
    sourceMode: 'local_demo',
    createdBy: 'anonymous',
    ...overrides,
  };
}

interface Answer { statusCode: number; json: Record<string, unknown> }

async function get(store: ReturnType<typeof createSqliteRunHistoryStore>, url: string): Promise<Answer> {
  const captured = { statusCode: 0, body: '' };
  const res = {
    writeHead(code: number) { captured.statusCode = code; },
    end(payload?: string) { captured.body = payload ?? ''; },
  } as unknown as ServerResponse;
  const handled = await handlePlatformApiRoute({ url, method: 'GET' } as IncomingMessage, res, {
    runHistoryStore: store,
    corsHeaders: {},
    paracosmRoutesEnabled: true,
    scenarioLookup: () => undefined,
  });
  assert.equal(handled, true);
  return { statusCode: captured.statusCode, json: JSON.parse(captured.body) as Record<string, unknown> };
}

/** A pair run: two leader records under one bundle, as /setup writes them. */
async function pair(store: ReturnType<typeof createSqliteRunHistoryStore>, key: string, at: string, more: {
  scenarioId?: string; costs?: [number, number]; turns?: number; durations?: [number, number]; winner?: string;
  endState?: RunRecord['endState']; names?: [string, string]; trajectory?: number[]; metric?: string;
} = {}): Promise<void> {
  const names = more.names ?? ['Aria Chen', 'Dietrich Voss'];
  for (const [index, name] of names.entries()) {
    await store.insertRun(record({
      runId: `${key}-${index}`,
      createdAt: new Date(Date.parse(at) + index * 1000).toISOString(),
      scenarioId: more.scenarioId ?? 'mars-genesis',
      bundleId: key,
      runKey: `launch-${key}`,
      actorName: name,
      actorArchetype: index === 0 ? 'The Visionary' : 'The Engineer',
      costUSD: more.costs?.[index],
      durationMs: more.durations?.[index],
      turns: more.turns ?? 6,
      endState: more.endState ?? 'completed',
      summaryTrajectory: more.trajectory,
      summaryMetric: more.metric,
    }));
  }
  if (more.winner !== undefined) await store.recordWinner!(`launch-${key}`, more.winner);
}

test('without group a pair run is two leader rows; with group=run it is one row naming both', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'b-1', '2026-12-08T09:14:00.000Z', { costs: [0.16, 0.18], winner: 'Dietrich Voss' });

  const leaders = await get(store, '/api/v1/runs');
  assert.equal(leaders.statusCode, 200);
  const leaderRows = leaders.json.runs as RunRecord[];
  assert.equal(leaderRows.length, 2);
  assert.deepEqual(leaderRows.map(row => row.runId).sort(), ['b-1-0', 'b-1-1']);
  assert.equal(leaders.json.total, 2);

  const runs = await get(store, '/api/v1/runs?group=run');
  const rows = runs.json.runs as RunGroupRow[];
  assert.equal(runs.json.total, 1);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].runKey, 'b-1');
  assert.deepEqual(rows[0].runIds, ['b-1-0', 'b-1-1']);
  assert.equal(rows[0].leaderCount, 2);
  assert.deepEqual(rows[0].leaders.map(leader => leader.name), ['Aria Chen', 'Dietrich Voss']);
  assert.equal(rows[0].turns, 6);
  assert.ok(Math.abs((rows[0].costUSD ?? 0) - 0.34) < 1e-9);
  assert.deepEqual(rows[0].outcome, { kind: 'verdict', name: 'Dietrich Voss' });
  assert.equal(rows[0].launchKey, 'launch-b-1');
  assert.equal(runs.json.sortBy, 'date');
  assert.equal(runs.json.sortOrder, 'desc');
});

test('a run of one leader is named by its runId, and a run of three by its count and first ranking', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await store.insertRun(record({ runId: 'solo', createdAt: '2026-12-01T10:00:00.000Z', actorName: 'Aria Chen', turns: 6, endState: 'completed' }));
  for (let index = 0; index < 3; index++) {
    await store.insertRun(record({
      runId: `cohort-${index}`, bundleId: 'cohort', runKey: 'launch-cohort', actorName: `Leader ${index}`,
      createdAt: `2026-12-02T10:00:0${index}.000Z`, turns: 8, endState: 'completed',
    }));
  }
  await store.recordWinner!('launch-cohort', 'Leader 2');
  const rows = (await get(store, '/api/v1/runs?group=run')).json.runs as RunGroupRow[];
  assert.deepEqual(rows.map(row => row.runKey), ['cohort', 'solo']);
  assert.equal(rows[0].leaderCount, 3);
  assert.equal(rows[0].leaders.length, 2, 'a run of three names its first two leaders and its count');
  assert.deepEqual(rows[0].outcome, { kind: 'ranked', name: 'Leader 2' });
  assert.deepEqual(rows[1].runIds, ['solo']);
  assert.deepEqual(rows[1].outcome, { kind: 'none' });
});

test('a stopped run reads the turn it stopped at, a failed one the turn it failed in, a tie a tie', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'stopped', '2026-12-05T11:27:00.000Z', { turns: 3, endState: 'stopped' });
  await pair(store, 'failed', '2026-12-04T11:27:00.000Z', { turns: 0, endState: 'failed' });
  await pair(store, 'tie', '2026-12-03T11:27:00.000Z', { winner: '' });
  const rows = (await get(store, '/api/v1/runs?group=run')).json.runs as RunGroupRow[];
  assert.deepEqual(rows.map(row => [row.runKey, row.outcome]), [
    ['stopped', { kind: 'stopped', turn: 3 }],
    ['failed', { kind: 'failed', turn: 1 }],
    ['tie', { kind: 'tie' }],
  ]);
});

test('group=run sorts by each of its six columns both ways; another column reads as the date, newest first', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'mars-8', '2026-12-08T09:14:00.000Z', { costs: [0.16, 0.18], winner: 'Dietrich Voss' });
  await pair(store, 'mars-7', '2026-12-07T21:40:00.000Z', { costs: [0.15, 0.16], winner: 'Aria Chen' });
  await pair(store, 'ocean-4', '2026-12-04T19:55:00.000Z', { scenarioId: 'deep-ocean-station', costs: [0.2, 0.22], turns: 8, names: ['Ingrid Halvorsen', 'Takeshi Morimoto'], winner: 'Takeshi Morimoto' });
  await pair(store, 'mars-fail', '2026-11-20T08:00:00.000Z', { costs: [0.01, 0.01], turns: 0, endState: 'failed' });
  for (let index = 0; index < 12; index++) {
    await store.insertRun(record({
      runId: `lunar-${index}`, bundleId: 'lunar-6', runKey: 'launch-lunar-6', scenarioId: 'lunar-outpost',
      createdAt: new Date(Date.parse('2026-12-06T16:02:00.000Z') + index * 1000).toISOString(),
      actorName: index === 0 ? 'Sarah Lindgren' : `Leader ${index}`, costUSD: 0.2, turns: 8, endState: 'completed',
    }));
  }
  await store.recordWinner!('launch-lunar-6', 'Sarah Lindgren');

  const order = async (query: string) => ((await get(store, `/api/v1/runs?group=run&${query}`)).json.runs as RunGroupRow[]).map(row => row.runKey);
  assert.deepEqual(await order('sortBy=date&sortOrder=desc'), ['mars-8', 'mars-7', 'lunar-6', 'ocean-4', 'mars-fail']);
  assert.deepEqual(await order('sortBy=date&sortOrder=asc'), ['mars-fail', 'ocean-4', 'lunar-6', 'mars-7', 'mars-8']);
  assert.deepEqual((await order('sortBy=cost&sortOrder=desc'))[0], 'lunar-6');
  assert.deepEqual((await order('sortBy=cost&sortOrder=asc'))[0], 'mars-fail');
  assert.deepEqual((await order('sortBy=leaders&sortOrder=desc'))[0], 'lunar-6');
  assert.deepEqual((await order('sortBy=turns&sortOrder=asc'))[0], 'mars-fail');
  assert.deepEqual((await order('sortBy=scenario&sortOrder=asc'))[0], 'ocean-4');
  // The outcome's words in order: Failed at turn, Ranked first, Verdict: Aria Chen, Verdict: Dietrich Voss, Verdict: Takeshi Morimoto.
  assert.deepEqual(await order('sortBy=outcome&sortOrder=asc'), ['mars-fail', 'lunar-6', 'mars-7', 'mars-8', 'ocean-4']);
  assert.deepEqual(await order('sortBy=outcome&sortOrder=desc'), ['ocean-4', 'mars-8', 'mars-7', 'lunar-6', 'mars-fail']);

  const unknown = await get(store, '/api/v1/runs?group=run&sortBy=artifactPath&sortOrder=sideways');
  assert.equal(unknown.json.sortBy, 'date');
  assert.equal(unknown.json.sortOrder, 'desc');
  assert.deepEqual((unknown.json.runs as RunGroupRow[]).map(row => row.runKey), ['mars-8', 'mars-7', 'lunar-6', 'ocean-4', 'mars-fail']);
});

test("group=run sorts by run time both ways, a run's time its longest leader's, and a run that records none, or a time of zero, last", async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'quick', '2026-12-08T09:14:00.000Z', { durations: [200_000, 240_000] });
  await pair(store, 'slow', '2026-12-07T21:40:00.000Z', { durations: [390_000, 396_000] });
  await pair(store, 'middle', '2026-12-06T16:02:00.000Z', { durations: [300_000, 120_000] });
  await store.insertRun(record({ runId: 'untimed', createdAt: '2026-12-09T08:00:00.000Z', actorName: 'Aria Chen', turns: 6, endState: 'completed' }));
  // A time of zero reads "Not recorded" in the Library, so it sorts with the runs that record none.
  await pair(store, 'zero', '2026-12-05T08:00:00.000Z', { durations: [0, 0] });
  const order = async (query: string) => ((await get(store, `/api/v1/runs?group=run&${query}`)).json.runs as RunGroupRow[]).map(row => row.runKey);
  assert.deepEqual(await order('sortBy=runtime&sortOrder=desc'), ['slow', 'middle', 'quick', 'untimed', 'zero']);
  assert.deepEqual(await order('sortBy=runtime&sortOrder=asc'), ['quick', 'middle', 'slow', 'untimed', 'zero']);
  const answer = await get(store, '/api/v1/runs?group=run&sortBy=runtime&sortOrder=asc');
  assert.equal(answer.json.sortBy, 'runtime');
  assert.equal((answer.json.runs as RunGroupRow[])[0]!.durationMs, 240_000);
});

test("group=run names the leader whose record its line was read from, the winner's where it is kept, else the first leader's", async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'won', '2026-12-08T09:14:00.000Z', { trajectory: [30, 34], winner: 'Dietrich Voss' });
  // The verdict names Dietrich Voss, whose record the run does not keep: the line is Aria Chen's, and says so.
  await store.insertRun(record({ runId: 'kept-0', createdAt: '2026-12-07T09:14:00.000Z', bundleId: 'kept', runKey: 'launch-kept', actorName: 'Aria Chen', summaryTrajectory: [30, 31] }));
  await store.recordWinner!('launch-kept', 'Dietrich Voss');
  await pair(store, 'lineless', '2026-12-06T09:14:00.000Z', { winner: 'Aria Chen' });
  const runs = (await get(store, '/api/v1/runs?group=run')).json.runs as RunGroupRow[];
  assert.deepEqual(runs.map(row => [row.runKey, row.trajectoryLeader]), [['won', 'Dietrich Voss'], ['kept', 'Aria Chen'], ['lineless', undefined]]);
});

test('group=run names the metric its line draws, as the leader record keeps it, and names none for a record kept before it', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'colony', '2026-12-08T09:14:00.000Z', { trajectory: [30, 34, 39], metric: 'population' });
  await pair(store, 'forecast', '2026-12-07T09:14:00.000Z', { trajectory: [0.5, 0.6], metric: 'morale' });
  await pair(store, 'older', '2026-12-06T09:14:00.000Z', { trajectory: [30, 31] });
  const runs = (await get(store, '/api/v1/runs?group=run')).json.runs as RunGroupRow[];
  assert.deepEqual(runs.map(row => [row.runKey, row.trajectoryMetric]), [['colony', 'population'], ['forecast', 'morale'], ['older', undefined]]);
  // The leader records keep it too, as the bundle's members read it.
  const records = (await get(store, '/api/v1/runs')).json.runs as RunRecord[];
  assert.equal(records.find(one => one.runId === 'forecast-0')?.summaryMetric, 'morale');
});

test('a range of instants holds the runs whose first leader record falls in it, and the totals follow it', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  // Europe/London: the clocks go back on 25 Oct 2026, so the local days
  // 25 and 26 October run from 2026-10-24T23:00Z to 2026-10-27T00:00Z.
  await pair(store, 'before', '2026-10-24T22:30:00.000Z', { costs: [0.1, 0.1], durations: [60_000, 90_000] });
  await pair(store, 'first-day', '2026-10-24T23:30:00.000Z', { costs: [0.2, 0.2], durations: [120_000, 60_000] });
  await pair(store, 'second-day', '2026-10-26T23:30:00.000Z', { costs: [0.3, 0.3], durations: [30_000, 30_000] });
  const range = 'createdFrom=2026-10-24T23:00:00.000Z&createdBefore=2026-10-27T00:00:00.000Z';
  const listed = await get(store, `/api/v1/runs?group=run&${range}`);
  assert.deepEqual((listed.json.runs as RunGroupRow[]).map(row => row.runKey), ['second-day', 'first-day']);
  assert.equal(listed.json.total, 2);

  const totals = (await get(store, `/api/v1/runs/aggregate?group=run&${range}`)).json;
  assert.equal(totals.totalRuns, 2);
  assert.ok(Math.abs((totals.totalCostUSD as number) - 1.0) < 1e-9);
  // A run's time is its longest leader's: 120 s and 30 s.
  assert.equal(totals.totalDurationMs, 150_000);

  const leaderTotals = (await get(store, '/api/v1/runs/aggregate')).json;
  assert.equal(leaderTotals.totalRuns, 6, 'without group the totals count leader records, as before');
});

test('a search that matches one leader keeps the whole run, and a scenario narrows the list and the totals', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'mars', '2026-12-08T09:14:00.000Z', { costs: [0.1, 0.1] });
  await pair(store, 'lunar', '2026-12-06T09:14:00.000Z', { scenarioId: 'lunar-outpost', costs: [0.2, 0.2], names: ['Sarah Lindgren', 'Raj Patel'] });
  const voss = (await get(store, '/api/v1/runs?group=run&q=voss')).json;
  assert.equal(voss.total, 1);
  const row = (voss.runs as RunGroupRow[])[0];
  assert.equal(row.runKey, 'mars');
  assert.equal(row.leaderCount, 2, 'the run keeps both its leaders');

  const lunar = (await get(store, '/api/v1/runs?group=run&scenario=lunar-outpost')).json;
  assert.deepEqual((lunar.runs as RunGroupRow[]).map(r => r.runKey), ['lunar']);
  const lunarTotals = (await get(store, '/api/v1/runs/aggregate?group=run&scenario=lunar-outpost')).json;
  assert.equal(lunarTotals.totalRuns, 1);
  const searched = (await get(store, '/api/v1/runs/aggregate?group=run&q=lunar')).json;
  assert.equal(searched.totalRuns, 1, 'the totals follow the search');
});

test('page names a page of runs, and the answer says which page and how many there are', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  for (let index = 0; index < 5; index++) {
    await pair(store, `run-${index}`, new Date(Date.parse('2026-12-01T00:00:00.000Z') + index * 3_600_000).toISOString());
  }
  const second = (await get(store, '/api/v1/runs?group=run&limit=2&page=2')).json;
  assert.deepEqual((second.runs as RunGroupRow[]).map(row => row.runKey), ['run-2', 'run-1']);
  assert.equal(second.page, 2);
  assert.equal(second.pageCount, 3);
  assert.equal(second.total, 5);
  assert.equal(second.hasMore, true);
  const last = (await get(store, '/api/v1/runs?group=run&limit=2&page=3')).json;
  assert.deepEqual((last.runs as RunGroupRow[]).map(row => row.runKey), ['run-0']);
  assert.equal(last.hasMore, false);
});

test('an example run reads its leaders, turns, cost, verdict and line from its saved session', () => {
  const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const turnDone = (leader: string, turn: number, population: number, cost: number) =>
    frame('sim', { type: 'turn_done', leader, data: { turn, metrics: { population, morale: 0.8 }, _cost: { totalCostUSD: cost } } });
  const frames = [
    turnDone('Aria Chen', 1, 30, 0.05), turnDone('Dietrich Voss', 1, 30, 0.06),
    turnDone('Aria Chen', 2, 41, 0.12), turnDone('Dietrich Voss', 2, 44, 0.14),
    turnDone('Aria Chen', 3, 53, 0.17), turnDone('Dietrich Voss', 3, 55, 0.1755),
    frame('verdict', { winner: 'B', winnerName: 'Dietrich Voss', headline: 'B Engineers Mars into Prosperity', _cost: { totalCostUSD: 0.02 } }),
    frame('complete', { aborted: false }),
  ];
  const example = summariseExampleRun({
    meta: { id: '694fff92', createdAt: Date.parse('2026-11-18T18:14:00Z'), eventCount: frames.length, scenarioId: 'mars-genesis', scenarioName: 'Mars Genesis', leaderA: 'Aria Chen', leaderB: 'Dietrich Voss' },
    events: frames.map((sse, index) => ({ ts: index, sse })),
    owner: null,
  });
  assert.deepEqual(example.leaders, ['Aria Chen', 'Dietrich Voss']);
  assert.equal(example.turns, 3);
  assert.ok(Math.abs((example.costUSD ?? 0) - 0.3655) < 1e-9, 'each leader\'s last cost and the verdict\'s, added up');
  assert.deepEqual(example.outcome, { kind: 'verdict', name: 'Dietrich Voss' });
  assert.deepEqual(example.trajectory, [30, 41, 53]);
});

test('the example runs are the pinned sessions and the landing page\'s session, while the store holds them', async () => {
  const store = openSessionStore(':memory:');
  const events: TimestampedEvent[] = [{ ts: 1, sse: 'event: sim\ndata: {"type":"turn_done","leader":"Aria Chen","data":{"turn":1}}\n\n' }];
  const owned = await store.saveSession(events, { scenarioName: 'Mars Genesis', leaderA: 'Aria Chen', leaderB: 'Dietrich Voss' }, { owner: 'someone' });
  const pinned = await store.saveSession(events, { scenarioName: 'Lunar Outpost', leaderA: 'Sarah Lindgren', leaderB: 'Raj Patel' }, { pinned: true });
  const read = createExampleRunsReader();
  assert.deepEqual((await read(store, null)).map(example => example.id), [pinned.id]);
  const both = (await read(store, owned.id)).map(example => example.id).sort();
  assert.deepEqual(both, [owned.id, pinned.id].sort());
  assert.deepEqual((await read(store, 'gone')).map(example => example.id), [pinned.id], 'a landing session the store does not hold is no example');
  await store.close();
});

test('a run the home page played before stays saved and is no example, unless the page plays it again', async () => {
  const [earlier] = EARLIER_HOME_RUNS;
  const events: TimestampedEvent[] = [{ ts: 1, sse: 'event: complete\ndata: {}\n\n' }];
  const metas = [earlier, 'home', 'an-admins'].map((id, at) => ({ id, createdAt: at + 1, eventCount: 1, leaderA: 'Aria Chen', leaderB: 'Dietrich Voss', pinned: true }));
  const store = {
    listSessions: async () => metas,
    existingIds: async (ids: readonly string[]) => new Set(ids),
    getSession: async (id: string) => ({ meta: metas.find(meta => meta.id === id)!, events, owner: null }),
  };
  const idsOf = async (home: string | null) => (await createExampleRunsReader()(store, home)).map(example => example.id);
  assert.deepEqual(await idsOf('home'), ['an-admins', 'home']);
  assert.deepEqual(await idsOf(earlier), ['an-admins', 'home', earlier]);
});

test('a grouped search and a leader filter look at the caller\'s own records, and keep a run whole', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  // Two visitors whose imports share a bundle key; only visitor 2's record names Voss.
  await store.insertRun(record({ runId: 'a-1', bundleId: 'shared', actorName: 'Aria Chen', actorConfigHash: 'leaders:aria' }), { owner: 'visitor-1' });
  await store.insertRun(record({ runId: 'a-2', bundleId: 'shared', actorName: 'Raj Patel', actorConfigHash: 'leaders:raj', costUSD: 0.2 }), { owner: 'visitor-1' });
  await store.insertRun(record({ runId: 'b-1', bundleId: 'shared', actorName: 'Dietrich Voss' }), { owner: 'visitor-2' });
  const scope = { owner: 'visitor-1' };
  assert.equal(await store.countRunGroups!({ q: 'voss', scope }), 0, 'another visitor\'s record matches nothing of mine');
  assert.equal((await store.aggregateStats!({ q: 'voss', scope, group: 'run' })).totalRuns, 0);
  const byLeader = await store.listRunGroups!({ actorConfigHash: 'leaders:aria', scope });
  assert.equal(byLeader.length, 1);
  assert.equal(byLeader[0].leaderCount, 2, 'a leader filter picks the run and counts all its leaders');
  assert.ok(Math.abs((byLeader[0].costUSD ?? 0) - 0.2) < 1e-9);
});

test('a bundle filter counts that bundle alone, and a limit under one is one row', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'one', '2026-12-08T09:00:00.000Z');
  await pair(store, 'two', '2026-12-07T09:00:00.000Z');
  const bundle = (await get(store, '/api/v1/runs?group=run&bundleId=one')).json;
  assert.equal(bundle.total, 1);
  assert.equal(bundle.pageCount, 1);
  const tiny = (await get(store, '/api/v1/runs?group=run&limit=0.5')).json;
  assert.equal(tiny.pageSize, 1);
  assert.equal((tiny.runs as RunGroupRow[]).length, 1);
  assert.equal(tiny.pageCount, 2);
});

test('runKey names one run whole: by its key, by one of its leader records, or a run of one by its runId', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'old', '2026-11-01T09:00:00.000Z');
  for (let i = 0; i < 3; i++) await pair(store, `new-${i}`, `2026-12-0${i + 1}T09:00:00.000Z`);
  await store.insertRun(record({ runId: 'solo', createdAt: '2026-10-01T09:00:00.000Z' }));
  // The newest page of one does not hold the old pair; its key or a leader's record reads it whole.
  assert.notEqual(((await get(store, '/api/v1/runs?group=run&limit=1')).json.runs as RunGroupRow[])[0]?.runKey, 'old');
  for (const key of ['old', 'old-1']) {
    const answer = (await get(store, `/api/v1/runs?group=run&limit=1&runKey=${key}`)).json;
    assert.equal(answer.total, 1, key);
    const rows = answer.runs as RunGroupRow[];
    assert.equal(rows[0]?.runKey, 'old', key);
    assert.deepEqual(rows[0]?.runIds, ['old-0', 'old-1'], key);
  }
  const solo = (await get(store, '/api/v1/runs?group=run&runKey=solo')).json;
  assert.deepEqual((solo.runs as RunGroupRow[]).map(row => row.runKey), ['solo']);
  const none = (await get(store, '/api/v1/runs?group=run&runKey=nothing')).json;
  assert.equal(none.total, 0);
  assert.deepEqual(none.runs, []);
});

test('a failed example counts the turns it played, and an older example\'s frames still give its line', () => {
  const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const failed = summariseExampleRun({
    meta: { id: 'f', createdAt: 1, eventCount: 4, leaderA: 'Aria Chen', leaderB: 'Dietrich Voss' },
    events: [
      frame('sim', { type: 'turn_done', leader: 'Aria Chen', data: { turn: 1, metrics: { population: 30 } } }),
      frame('sim', { type: 'provider_error', leader: 'Aria Chen', data: { kind: 'quota' } }),
      frame('sim', { type: 'turn_done', leader: 'Aria Chen', data: { turn: 2, metrics: { population: 30 } } }),
      frame('sim', { type: 'turn_done', leader: 'Aria Chen', data: { turn: 3, metrics: { population: 30 } } }),
    ].map((sse, ts) => ({ ts, sse })),
    owner: null,
  });
  assert.equal(failed.turns, 1);
  assert.deepEqual(failed.outcome, { kind: 'failed', turn: 2 });
  const older = summariseExampleRun({
    meta: { id: 'o', createdAt: 1, eventCount: 2, leaderA: 'Aria Chen', leaderB: 'Dietrich Voss' },
    events: [
      frame('turn_done', { leader: 'Aria Chen', turn: 1, colony: { population: 30 } }),
      frame('turn_done', { leader: 'Aria Chen', turn: 2, colony: { population: 33 } }),
    ].map((sse, ts) => ({ ts, sse })),
    owner: null,
  });
  assert.equal(older.turns, 2);
  assert.deepEqual(older.trajectory, [30, 33]);
});

test('an example\'s title is read fresh, after the save and after a rename', async () => {
  const store = openSessionStore(':memory:');
  const { id } = await store.saveSession([{ ts: 1, sse: 'event: complete\ndata: {}\n\n' }], { leaderA: 'Aria Chen', leaderB: 'Dietrich Voss' }, { pinned: true });
  const read = createExampleRunsReader();
  assert.equal((await read(store, null))[0].title ?? null, null);
  await store.updateTitle(id, 'B Engineers Mars into Prosperity');
  assert.equal((await read(store, null))[0].title, 'B Engineers Mars into Prosperity');
  await store.close();
});

test('the run history says which saved sessions and launch keys a record holds, within the caller\'s scope', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await store.insertRun(record({ runId: 'a', runKey: 'launch-a', sessionId: 'session-a' }), { owner: 'visitor-1' });
  await store.insertRun(record({ runId: 'b', runKey: 'launch-b' }), { owner: 'visitor-2' });
  const all = await store.recordedFor!({ sessionIds: ['session-a', 'session-x'], runKeys: ['launch-a', 'launch-b', 'launch-x'] });
  assert.deepEqual([...all.sessionIds], ['session-a']);
  assert.deepEqual([...all.runKeys].sort(), ['launch-a', 'launch-b']);
  const own = await store.recordedFor!({ runKeys: ['launch-a', 'launch-b'] }, { owner: 'visitor-2' });
  assert.deepEqual([...own.runKeys], ['launch-b'], 'another visitor\'s record is not theirs');
  const none = await store.recordedFor!({ runKeys: ['launch-a'] }, { owner: null });
  assert.equal(none.runKeys.size, 0, 'a caller the server knows no visitor for reaches no record');
});

test('the session store answers each session\'s run key, and which run keys an owner\'s sessions hold', async () => {
  const store = openSessionStore(':memory:');
  const events: TimestampedEvent[] = [{ ts: 1, sse: 'event: complete\ndata: {}\n\n' }];
  const mine = await store.saveSession(events, { scenarioName: 'Mars Genesis' }, { owner: 'visitor-1', runKey: 'launch-mine' });
  await store.saveSession(events, { scenarioName: 'Mars Genesis' }, { owner: 'visitor-2', runKey: 'launch-theirs' });
  assert.deepEqual([...(await store.runKeysOf([mine.id, 'gone'])).entries()], [[mine.id, 'launch-mine']]);
  assert.deepEqual([...(await store.heldRunKeys(['launch-mine', 'launch-theirs', 'launch-x']))].sort(), ['launch-mine', 'launch-theirs']);
  assert.deepEqual([...(await store.heldRunKeys(['launch-mine', 'launch-theirs'], 'visitor-1'))], ['launch-mine']);
  await store.close();
});

test('a saved session is summed up once, and forgotten once the store lets it go', async () => {
  const store = openSessionStore(':memory:');
  const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const events: TimestampedEvent[] = [
    frame('sim', { type: 'turn_done', leader: 'Aria Chen', data: { turn: 1, metrics: { population: 30 } } }),
    frame('sim', { type: 'turn_done', leader: 'Aria Chen', data: { turn: 2, metrics: { population: 34 } } }),
    frame('verdict', { winner: 'tie', winnerName: 'Tie' }),
  ].map((sse, ts) => ({ ts, sse }));
  const { id } = await store.saveSession(events, { leaderA: 'Aria Chen', leaderB: 'Dietrich Voss' });
  const summaries = createSessionSummaries();
  let reads = 0;
  const counting = { existingIds: store.existingIds.bind(store), getSession: async (sessionId: string) => { reads += 1; return store.getSession(sessionId); } };
  const first = await summaries(counting, [id]);
  assert.deepEqual(first.get(id)?.outcome, { kind: 'tie' });
  assert.deepEqual(first.get(id)?.trajectory, [30, 34]);
  await summaries(counting, [id]);
  assert.equal(reads, 1, 'read once');
  const fresh = createSessionSummaries();
  const both = await Promise.all([fresh(counting, [id]), fresh(counting, [id])]);
  assert.equal(reads, 2, 'two that ask at once wait for one reading');
  assert.deepEqual(both.map(answer => answer.get(id)?.outcome), [{ kind: 'tie' }, { kind: 'tie' }]);
  assert.equal((await summaries(counting, ['gone'])).size, 0);
  await store.close();
});

test('a reader keeps its count of summaries, the one asked for least lately going first', async () => {
  const store = openSessionStore(':memory:');
  const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const ids: string[] = [];
  for (const name of ['Aria Chen', 'Dietrich Voss', 'Mira Okafor']) {
    const events: TimestampedEvent[] = [frame('sim', { type: 'turn_done', leader: name, data: { turn: 1, metrics: { population: 30 } } })]
      .map((sse, ts) => ({ ts, sse }));
    ids.push((await store.saveSession(events, { leaderA: name })).id);
  }
  const reads: string[] = [];
  const counting = { existingIds: store.existingIds.bind(store), getSession: async (sessionId: string) => { reads.push(sessionId); return store.getSession(sessionId); } };
  const summaries = createSessionSummaries(2);
  await summaries(counting, [ids[0]!, ids[1]!]);
  await summaries(counting, [ids[0]!]);
  await summaries(counting, [ids[2]!]);
  assert.deepEqual(reads, [ids[0], ids[1], ids[2]], 'each read once so far');
  // Two are kept: the second, asked for least lately, made way for the third.
  await summaries(counting, [ids[0]!, ids[2]!]);
  assert.equal(reads.length, 3, 'the first and the third are kept');
  await summaries(counting, [ids[1]!]);
  assert.deepEqual(reads.slice(3), [ids[1]], 'the second is read again');
  await store.close();
});

test('GET /api/v1/runs/scenarios lists each scenario with its count of runs, a pair counted once', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await pair(store, 'mars-1', '2026-12-08T09:14:00.000Z');
  await pair(store, 'mars-2', '2026-12-07T09:14:00.000Z');
  await pair(store, 'lunar-1', '2026-12-06T09:14:00.000Z', { scenarioId: 'lunar-outpost' });
  const answer = await get(store, '/api/v1/runs/scenarios');
  assert.equal(answer.statusCode, 200);
  assert.deepEqual(answer.json.scenarios, [{ scenarioId: 'mars-genesis', runs: 2 }, { scenarioId: 'lunar-outpost', runs: 1 }]);
});

test('a run is deleted whole within its owner\'s reach, or not at all', async () => {
  const store = createSqliteRunHistoryStore({ dbPath: ':memory:' });
  await store.insertRun(record({ runId: 'pair-0', bundleId: 'pair', runKey: 'launch-pair' }), { owner: 'visitor-1' });
  await store.insertRun(record({ runId: 'pair-1', bundleId: 'pair', runKey: 'launch-pair' }), { owner: 'visitor-1' });
  await store.insertRun(record({ runId: 'mixed-0', bundleId: 'mixed' }), { owner: 'visitor-1' });
  await store.insertRun(record({ runId: 'mixed-1', bundleId: 'mixed' }), { owner: 'visitor-2' });
  assert.equal(await store.deleteRunsByKey!('pair', { owner: 'visitor-2' }), null, 'another visitor reaches nothing');
  assert.equal(await store.deleteRunsByKey!('mixed', { owner: 'visitor-1' }), null, 'one record out of reach keeps the run whole');
  assert.equal((await store.listRuns({ bundleId: 'mixed' })).length, 2);
  const deleted = await store.deleteRunsByKey!('pair', { owner: 'visitor-1' });
  assert.deepEqual(deleted?.map(run => run.runId).sort(), ['pair-0', 'pair-1']);
  assert.equal(await store.getRun('pair-0'), null);
  assert.equal(await store.deleteRunsByKey!('pair'), null, 'a run deleted is not there to delete again');
});

test('a saved session is deleted unless an admin pinned it, and only within its owner when one is named', async () => {
  const store = openSessionStore(':memory:');
  const events: TimestampedEvent[] = [{ ts: 1, sse: 'event: complete\ndata: {}\n\n' }];
  const mine = await store.saveSession(events, {}, { owner: 'visitor-1', runKey: 'launch-mine' });
  const pinned = await store.saveSession(events, {}, { pinned: true });
  assert.deepEqual(await store.idsForRunKeys(['launch-mine']), [mine.id]);
  assert.equal(await store.deleteSession(mine.id, 'visitor-2'), false);
  assert.equal(await store.deleteSession(pinned.id), false, 'a pinned session is never deleted');
  assert.equal(await store.deleteSession(mine.id, 'visitor-1'), true);
  assert.equal(await store.getSession(mine.id), null);
  await store.close();
});
