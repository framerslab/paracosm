/**
 * A finished Digital Twin run, from the run to its saved replay.
 *
 * - On the hosted demo a twin that finishes is saved for the visitor who ran
 *   it, in the session store a Simulation's finished run is saved in. Its
 *   visitor's list holds it, marked a digital twin and named by its subject
 *   and its change, with its world, its turns and its cost. Another visitor's
 *   list does not.
 * - `/sessions/:id/replay` streams it back to anyone with its link, as it
 *   streams a Simulation's saved run, with the artifact the run's answer
 *   carried, and starts no run. No title is asked of a model.
 * - Its visitor deletes it by its key, and another visitor does not.
 * - A twin that failed, one its provider stopped and one its visitor stopped
 *   keep nothing.
 * - A local server keeps it in its one ring and lists it to its operator.
 * - One that finished before the server stopped, its save not committed, is
 *   saved once when the server is back.
 * - A caller that sent no cookie gets one with the answer, for the visitor its
 *   twin is saved for.
 *
 * Every test goes through createMarsServer over HTTP. Only the engine is
 * stubbed: `intervene` would call a model on every turn.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSessionStore, type SessionStore } from '../../src/server/stores/session.js';
import { VISITOR_COOKIE, readReplay, readScenario, startServer, waitFor, withVisitors, type Frame } from './helpers/run-server.js';
import type { Visitor } from './helpers/visitor.js';

const HOSTED = { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test', PARACOSM_ENABLE_RUN_HISTORY_ROUTES: 'true' };
const TWIN_ROUTE = '/api/quickstart/simulate-intervention';
const LEADER = 'Cautious Methodical Evaluator';
const twinScenario = readScenario('t2d-glp1-protocol.json');

const subject = { id: 'patient-maria-2026', name: 'Maria Chen', profile: { age: 52 } };
const intervention = { id: 'glp1-12wk-protocol', name: 'Semaglutide', description: 'A 12-week semaglutide and lifestyle protocol.' };
const twinBody = { subject, intervention, options: { maxTurns: 2, seed: 11, costPreset: 'economy' } };

/** The artifact a finished twin returns: its saved run is named and costed from it. */
const artifact = {
  metadata: {
    runId: 'twin-kept-1', scenario: { id: twinScenario.id, name: twinScenario.labels.name },
    mode: 'turn-loop', startedAt: '2026-12-24T00:00:00.000Z', seed: 11,
  },
  subject,
  intervention,
  finalState: { metrics: { hba1c: 7.6 } },
  cost: { totalUSD: 0.042, llmCalls: 12 },
};

type Intervene = (options: { onEvent?: (event: unknown) => void; signal?: AbortSignal }) => Promise<unknown>;
const turn = (type: string, n: number) => ({ type, leader: LEADER, data: { turn: n, time: n, title: `Week ${n * 4} labs` } });

/** A twin that plays its two turns and returns its artifact. */
const finishes: Intervene = async ({ onEvent }) => {
  for (const n of [1, 2]) {
    onEvent?.(turn('turn_start', n));
    onEvent?.(turn('turn_done', n));
  }
  return artifact;
};

const memoryStore = (): SessionStore => openSessionStore(':memory:', 10, { databaseOptions: { type: 'memory' } });

/** Stands in for the title a saved run gets from a model, and counts the calls. */
function titleStub() {
  const calls = { n: 0 };
  return { calls, generateText: async () => { calls.n += 1; return { text: 'A saved run' }; } };
}

/** The server options of a twin whose engine is `intervene`, with a session store in memory. */
const twinServer = (intervene: Intervene, titles = titleStub()) => ({
  getDigitalTwinWorld: async () => ({ scenario: twinScenario, intervene }),
  sessionStore: memoryStore(),
  generateText: titles.generateText,
});

interface SessionRow {
  id: string;
  kind?: string;
  twin?: { subject: string; intervention: string };
  scenarioId?: string;
  scenarioName?: string;
  leaderA?: string;
  turnCount?: number;
  totalCostUSD?: number;
  title?: string;
  recorded?: boolean;
  launchKey?: string;
}

async function listSessions(v: Visitor): Promise<SessionRow[]> {
  const res = await v.get('/sessions');
  assert.equal(res.status, 200);
  return (await res.json() as { sessions: SessionRow[] }).sessions;
}

/** Runs a twin as `v` and waits for the server's save decision on it. */
async function runTwin(v: Visitor, status = 200): Promise<Record<string, unknown>> {
  const res = await v.post(TWIN_ROUTE, twinBody);
  assert.equal(res.status, status, await res.clone().text());
  const saved = await waitFor(async () => (await readReplay(v)).find(f => f.event === 'sim_saved'), 'the save decision', 5000);
  return saved.data;
}

function parseFrames(text: string): Frame[] {
  return text.split('\n\n').filter(frame => frame.startsWith('event: ')).map(frame => {
    const [eventLine, dataLine = 'data: {}'] = frame.split('\n');
    return { event: eventLine.slice('event: '.length), data: JSON.parse(dataLine.slice('data: '.length)) as Record<string, unknown> };
  });
}

test('a finished twin is saved for its visitor on the hosted demo: listed as a twin, replayed by its link, deleted by its visitor alone', async () => {
  const titles = titleStub();
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const b = cookied();
    const saved = await runTwin(a);
    assert.equal(saved.status, 'saved', JSON.stringify(saved));
    const id = String(saved.id);

    // Its visitor's list holds it, named as a twin; another visitor's does not.
    const [row, ...others] = await listSessions(a);
    assert.deepEqual(others, []);
    assert.equal(row.id, id);
    assert.equal(row.kind, 'digital-twin');
    assert.deepEqual(row.twin, { subject: 'Maria Chen', intervention: 'Semaglutide' });
    assert.equal(row.scenarioId, twinScenario.id);
    assert.equal(row.scenarioName, twinScenario.labels.name);
    assert.equal(row.leaderA, LEADER);
    assert.equal(row.turnCount, 2);
    assert.equal(row.totalCostUSD, 0.042, "the cost its artifact records");
    assert.equal(row.recorded, false, 'no run record holds it: the Library lists it as a row of its own');
    // The run's own key, which the copy its browser keeps carries: the Library deletes that copy with the row.
    const opened = (await readReplay(a)).find(f => f.event === 'active_scenario')!;
    assert.equal(typeof opened.data.runKey, 'string');
    assert.equal(row.launchKey, opened.data.runKey);
    assert.deepEqual(await listSessions(b), [], "another visitor's list does not hold it");

    // The probe a page makes before it opens the replay names it a twin too.
    const probe = await b.json<{ meta: SessionRow }>(`/sessions/${id}`);
    assert.equal(probe.meta.kind, 'digital-twin');
    assert.deepEqual(probe.meta.twin, { subject: 'Maria Chen', intervention: 'Semaglutide' });

    // Anyone with its link replays it, as a Simulation's saved run: every frame, the artifact among them.
    const replay = await b.get(`/sessions/${id}/replay`);
    assert.equal(replay.status, 200);
    const frames = parseFrames(await replay.text());
    assert.deepEqual(frames.map(f => f.event), ['active_scenario', 'status', 'sim', 'sim', 'sim', 'sim', 'result', 'complete', 'replay_done']);
    assert.equal(frames[0].data.kind, 'intervention', "the run's opening says what it was");
    const result = frames.find(f => f.event === 'result')!;
    assert.equal(result.data.leader, LEADER);
    assert.deepEqual(result.data.artifact, artifact, 'the artifact the answer carried');
    assert.notEqual(frames.find(f => f.event === 'complete')!.data.aborted, true);

    // Keeping it asked no model for a title.
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(titles.calls.n, 0);
    assert.equal((await listSessions(a))[0].title, undefined);

    // Another visitor cannot delete it; its own visitor can, and it is gone from the list and from its link.
    const refused = await b.get(`/api/v1/runs/by-key/${encodeURIComponent(id)}`, { method: 'DELETE' });
    assert.equal(refused.status, 404, await refused.clone().text());
    assert.equal((await listSessions(a)).length, 1);
    const deleted = await a.get(`/api/v1/runs/by-key/${encodeURIComponent(id)}`, { method: 'DELETE' });
    assert.equal(deleted.status, 200, await deleted.clone().text());
    assert.deepEqual(await deleted.json(), { deleted: { records: 0, files: 0, sessions: 1 } });
    assert.deepEqual(await listSessions(a), []);
    assert.equal((await b.get(`/sessions/${id}`)).status, 404);
    assert.equal((await b.get(`/sessions/${id}/replay`)).status, 404);
  }, { env: HOSTED, extra: twinServer(finishes, titles) });
});

test('a twin that failed keeps nothing', async () => {
  const fails: Intervene = async ({ onEvent }) => {
    onEvent?.(turn('turn_start', 1));
    onEvent?.(turn('turn_done', 1));
    throw new Error('the engine stopped');
  };
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const saved = await runTwin(a, 500);
    assert.deepEqual(saved, { status: 'skipped', reason: 'run_aborted' });
    assert.deepEqual(await listSessions(a), []);
  }, { env: HOSTED, extra: twinServer(fails) });
});

test('a twin its provider stopped keeps nothing, though its answer carries what it reached', async () => {
  const stopped: Intervene = async ({ onEvent }) => {
    onEvent?.(turn('turn_start', 1));
    onEvent?.(turn('turn_done', 1));
    return { ...artifact, providerError: { kind: 'quota', message: 'No credits' } };
  };
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const saved = await runTwin(a);
    assert.deepEqual(saved, { status: 'skipped', reason: 'run_aborted' });
    assert.deepEqual(await listSessions(a), []);
  }, { env: HOSTED, extra: twinServer(stopped) });
});

test('a twin its visitor stopped keeps nothing, though its answer carries what it reached', async () => {
  // It played a whole turn, then waits as the engine waits on a model call until its signal fires.
  const waits: Intervene = async ({ onEvent, signal }) => {
    onEvent?.(turn('turn_start', 1));
    onEvent?.(turn('turn_done', 1));
    await new Promise<void>(resolve => {
      if (!signal || signal.aborted) resolve();
      else signal.addEventListener('abort', () => resolve(), { once: true });
    });
    return { ...artifact, aborted: true };
  };
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const answer = a.post(TWIN_ROUTE, { ...twinBody, runKey: 'twin-to-stop' });
    await waitFor(async () => (await readReplay(a)).filter(f => f.event === 'sim').length === 2, "the twin's first turn");
    const stop = await a.post('/clear', { runKey: 'twin-to-stop', stop: true });
    assert.deepEqual(await stop.json(), { cleared: true, runKey: 'twin-to-stop' });
    const res = await answer;
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await res.json() as { artifact?: { aborted?: unknown } }).artifact?.aborted, true);
    // A save would have been written by now: a finished twin's is, right after its answer.
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.deepEqual(await listSessions(a), []);
  }, { env: HOSTED, extra: twinServer(waits) });
});

test('a local server keeps a finished twin in its one ring and lists it to its operator', async () => {
  await withVisitors(async ({ cookied, visitor }) => {
    const saved = await runTwin(cookied());
    assert.equal(saved.status, 'saved', JSON.stringify(saved));
    // Its operator, from any browser, is listed it.
    const [row] = await listSessions(visitor());
    assert.equal(row.id, saved.id);
    assert.equal(row.kind, 'digital-twin');
    assert.deepEqual(row.twin, { subject: 'Maria Chen', intervention: 'Semaglutide' });
    const deleted = await visitor().get(`/api/v1/runs/by-key/${encodeURIComponent(row.id)}`, { method: 'DELETE' });
    assert.equal(deleted.status, 200, await deleted.clone().text());
    assert.deepEqual(await listSessions(visitor()), []);
  }, { extra: twinServer(finishes) });
});

test('a twin that finished before a restart, its save not committed, is saved once after it', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-twin-restart-'));
  try {
    const neverSaves: SessionStore = { ...memoryStore(), saveSession: () => new Promise(() => {}) };
    const first = await startServer({ appDir, env: HOSTED, extra: { ...twinServer(finishes), sessionStore: neverSaves } });
    const a = first.cookied();
    const visitorId = a.cookies.get(VISITOR_COOKIE)!;
    try {
      const res = await a.post(TWIN_ROUTE, twinBody);
      assert.equal(res.status, 200, await res.clone().text());
      await waitFor(async () => (await readReplay(a)).some(f => f.event === 'complete'), 'the twin to finish');
    } finally {
      await first.close();
    }
    const second = await startServer({ appDir, env: HOSTED, extra: twinServer(finishes) });
    try {
      const again = second.visitor({ [VISITOR_COOKIE]: visitorId });
      const rows = await waitFor(async () => { const r = await listSessions(again); return r.length > 0 && r; }, 'the twin to be saved after the restart', 5000);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].kind, 'digital-twin');
      assert.deepEqual(rows[0].twin, { subject: 'Maria Chen', intervention: 'Semaglutide' });
      assert.equal(rows[0].turnCount, 2);
    } finally {
      await second.close();
    }
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});

test('a caller with no cookie is given the visitor its twin is saved for, and lists it', async () => {
  await withVisitors(async ({ visitor }) => {
    const script = visitor();
    const res = await script.post(TWIN_ROUTE, twinBody);
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal(script.cookies.get(VISITOR_COOKIE), (await res.json() as { visitorId?: string }).visitorId);
    const rows = await waitFor(async () => { const r = await listSessions(script); return r.length > 0 && r; }, 'the twin to be saved', 5000);
    assert.equal(rows[0].kind, 'digital-twin');
    // A caller that sends its cookie is given none again.
    const again = await script.post(TWIN_ROUTE, twinBody);
    assert.deepEqual(again.headers.getSetCookie().filter(line => line.startsWith(`${VISITOR_COOKIE}=`)), []);
  }, { env: HOSTED, extra: twinServer(finishes) });
});
