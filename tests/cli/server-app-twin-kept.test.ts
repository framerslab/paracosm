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
 * - A subject runs with no change as well. As a saved twin's baseline it is a
 *   run of its own: alike in everything but the change, with its own key and
 *   its own count, saved beside the first run, each row naming the other, on
 *   a demo that holds all the saved runs it can as well. One that would not
 *   be alike, and one that names a run that is not the caller's, is refused
 *   before anything is counted or played. So is a second one while the first
 *   run's baseline is under way or saved.
 *
 * Every test goes through createMarsServer over HTTP. Only the engine is
 * stubbed: `intervene` and `simulate` would call a model on every turn.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { baselineRun, savedBaselineOf } from '../../src/dashboard/src/components/digital-twin/twinBaseline.js';
import type { RunArtifact } from '../../src/engine/schema/index.js';
import { DEFAULT_DIGITAL_TWIN_LEADER } from '../../src/server/routes/quickstart.js';
import { DEFAULT_MAX_TOTAL_SESSIONS, openSessionStore, type SessionStore } from '../../src/server/stores/session.js';
import { VISITOR_COOKIE, atlasLab, readReplay, readScenario, startServer, waitFor, withVisitors, type Frame } from './helpers/run-server.js';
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
  trajectory: { timepoints: [{ time: 1, label: 'Week 1' }, { time: 3, label: 'Week 3' }] },
  scenarioExtensions: {
    paracosmInternal: { leader: { ...DEFAULT_DIGITAL_TWIN_LEADER, hexacoBaseline: DEFAULT_DIGITAL_TWIN_LEADER.hexaco } },
  },
  cost: { totalUSD: 0.042, llmCalls: 12 },
};

type Intervene = (options: { onEvent?: (event: unknown) => void; signal?: AbortSignal; [option: string]: unknown }) => Promise<unknown>;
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

/** The server options of a twin whose engine is `intervene`, or `simulate` for a subject with no change, with a session store in memory. */
const twinServer = (intervene: Intervene, titles = titleStub(), simulate: Intervene = async () => { throw new Error('this run has a change'); }) => ({
  getDigitalTwinWorld: async () => ({ scenario: twinScenario, intervene, simulate }),
  sessionStore: memoryStore(),
  generateText: titles.generateText,
});

interface SessionRow {
  id: string;
  kind?: string;
  twin?: { subject: string; intervention: string | null };
  baselineOf?: string;
  baseline?: string;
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

/* A subject with no change, and a saved twin's baseline. */

/** The artifact of the same subject's run with no change. */
const { intervention: _change, ...unchanged } = artifact;
const baselineArtifact = { ...unchanged, metadata: { ...artifact.metadata, runId: 'twin-kept-2' }, cost: { totalUSD: 0.031, llmCalls: 10 } };

/** An engine whose twin and whose run with no change both finish, and what each was handed. */
function bothArms() {
  const handed: { intervene: Array<Record<string, unknown>>; simulate: Array<Record<string, unknown>> } = { intervene: [], simulate: [] };
  const arm = (name: 'intervene' | 'simulate', made: unknown): Intervene => async (options) => {
    handed[name].push(options);
    await finishes(options);
    return made;
  };
  return { handed, extra: twinServer(arm('intervene', artifact), titleStub(), arm('simulate', baselineArtifact)) };
}

/** Runs `payload` as `v` and answers what it was answered with and the id it was saved under. */
async function runAndSave(v: Visitor, payload: unknown): Promise<{ answer: Record<string, unknown>; id: string }> {
  const res = await v.post(TWIN_ROUTE, payload);
  assert.equal(res.status, 200, await res.clone().text());
  const answer = await res.json() as Record<string, unknown>;
  const saved = await waitFor(async () => (await readReplay(v)).find(f => f.event === 'sim_saved'), 'the save decision', 5000);
  assert.equal(saved.data.status, 'saved', JSON.stringify(saved.data));
  return { answer, id: String(saved.data.id) };
}

/** The request the page makes of a saved twin's baseline, from the artifact its replay holds. */
async function pageBaseline(v: Visitor, id: string): Promise<Record<string, unknown>> {
  const frames = parseFrames(await (await v.get(`/sessions/${id}/replay`)).text());
  const run = baselineRun(frames.find(f => f.event === 'result')!.data.artifact as RunArtifact, id);
  assert.ok(run, 'the saved artifact holds what a baseline needs');
  return { ...run.request };
}

const remaining = async (v: Visitor) => (await v.json<{ remaining: number }>('/rate-limit')).remaining;

test('a saved twin\'s baseline is the first run with the change left out: a run of its own, with its own key and count, each row naming the other', async () => {
  const { handed, extra } = bothArms();
  await withVisitors(async ({ cookied }) => {
    const [a, b] = [cookied(), cookied()];
    const first = await runAndSave(a, twinBody);
    // A request with a change is answered as it always was.
    assert.deepEqual(Object.keys(first.answer).sort(), ['artifact', 'durationMs', 'runKey', 'visitorId']);
    assert.deepEqual(first.answer.artifact, artifact);
    assert.equal(await remaining(a), 1);

    // The page's own request, made from the saved artifact, is one the server takes: it spends the last run of the day.
    const second = await runAndSave(a, await pageBaseline(a, first.id));
    assert.equal(await remaining(a), 0);
    assert.notEqual(second.answer.runKey, first.answer.runKey);
    assert.equal((second.answer.artifact as { intervention?: unknown }).intervention, undefined);

    // One request ran the engine once, and the two runs were handed the same but for the change.
    assert.deepEqual([handed.intervene.length, handed.simulate.length], [1, 1]);
    const { intervention: change, signal: _s1, onEvent: _e1, ...tested } = handed.intervene[0];
    const { signal: _s2, onEvent: _e2, ...plain } = handed.simulate[0];
    assert.deepEqual(change, intervention);
    assert.equal('intervention' in handed.simulate[0], false, 'no change reaches the engine');
    assert.deepEqual(plain, tested);

    // Both are kept, each naming the other, and the baseline is a twin named by its subject with no change.
    const rows = await listSessions(a);
    assert.deepEqual(rows.map(row => [row.id, row.kind, row.twin, row.baselineOf, row.baseline]), [
      [second.id, 'digital-twin', { subject: 'Maria Chen', intervention: null }, first.id, undefined],
      [first.id, 'digital-twin', { subject: 'Maria Chen', intervention: 'Semaglutide' }, undefined, second.id],
    ]);
    assert.equal(savedBaselineOf(rows as unknown as Parameters<typeof savedBaselineOf>[0], first.id)?.id, second.id, 'the page finds it from its rows');
    assert.notEqual(rows[0].launchKey, rows[1].launchKey);
    assert.deepEqual(await listSessions(b), []);

    // Its link opens the baseline for anyone, and gives away nothing of the first run.
    const replay = await (await b.get(`/sessions/${second.id}/replay`)).text();
    assert.deepEqual(parseFrames(replay).find(f => f.event === 'result')!.data.artifact, baselineArtifact);
    assert.equal(replay.includes(first.id), false, 'the replay names no other saved run');
    assert.equal(JSON.stringify(await b.json(`/sessions/${second.id}`)).includes(first.id), false);

    // With none left the next run is refused, as any run is, and plays nothing.
    const refused = await a.post(TWIN_ROUTE, { subject, options: twinBody.options });
    assert.equal(refused.status, 429, await refused.clone().text());
    assert.equal(handed.simulate.length, 1);

    // Deleting the first run leaves its baseline whole, with no link to a run that is gone.
    assert.equal((await a.get(`/api/v1/runs/by-key/${encodeURIComponent(first.id)}`, { method: 'DELETE' })).status, 200);
    assert.deepEqual((await listSessions(a)).map(row => [row.id, row.baselineOf]), [[second.id, undefined]]);
    assert.equal((await b.get(`/sessions/${second.id}/replay`)).status, 200);
  }, { env: HOSTED, maxSimsPerDay: 2, extra });
});

test('on a demo that holds all the saved runs it can, a twin and its baseline are both kept, each naming the other', async () => {
  const { extra } = bothArms();
  // Each saved run another visitor's, as on a demo that has been full for a while.
  for (let i = 0; i < DEFAULT_MAX_TOTAL_SESSIONS; i++) {
    await extra.sessionStore.saveSession([{ ts: i, sse: 'event: complete\ndata: {}\n\n' }], undefined, { owner: `another-visitor-${i}` });
  }
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const first = await runAndSave(a, twinBody);
    const second = await runAndSave(a, await pageBaseline(a, first.id));
    assert.deepEqual((await listSessions(a)).map(row => [row.id, row.baselineOf, row.baseline]), [
      [second.id, first.id, undefined],
      [first.id, undefined, second.id],
    ]);
    assert.equal(await extra.sessionStore.count(), DEFAULT_MAX_TOTAL_SESSIONS, 'two older runs made room');
  }, { env: HOSTED, extra });
});

test('a baseline that would not be alike, or that names a run that is not the caller\'s, is refused before anything is counted or played', async () => {
  const { handed, extra } = bothArms();
  await withVisitors(async ({ cookied }) => {
    const [a, b] = [cookied(), cookied()];
    const { id } = await runAndSave(a, twinBody);
    const baseline = await pageBaseline(a, id);
    const left = await remaining(a);
    const options = baseline.options as Record<string, unknown>;

    const refusal = async (v: Visitor, payload: Record<string, unknown>) => {
      const res = await v.post(TWIN_ROUTE, payload);
      const body = await res.json() as { error: string; code?: string; differs?: string };
      return { status: res.status, code: body.code, differs: body.differs, error: body.error };
    };
    for (const [change, differs, said] of [
      [{ subject: { ...subject, profile: { age: 53 } } }, 'subject', /subject is not the first run’s/],
      [{ leader: { ...DEFAULT_DIGITAL_TWIN_LEADER, name: 'Nadia Chen' } }, 'decider', /decided by Cautious Methodical Evaluator/],
      [{ leader: { ...DEFAULT_DIGITAL_TWIN_LEADER, instructions: 'Act at once.' } }, 'decider', /as that leader stood then/],
      [{ options: { ...options, maxTurns: 1 } }, 'turns', /took 2 turns, and this one would take 1/],
      [{ options: { ...options, seed: 12 } }, 'seed', /seed was 11/],
      [{ scenarioId: atlasLab.id }, 'world', new RegExp(`played in ${twinScenario.labels.name.replace('+', '\\+')}`)],
      [{ apiKey: 'sk-visitor-key-of-this-test' }, 'payer', /free run on this demo’s keys/],
    ] as const) {
      const got = await refusal(a, { ...baseline, ...change });
      assert.deepEqual([got.status, got.code, got.differs], [409, 'baseline_unlike', differs], got.error);
      assert.match(got.error, said);
    }

    // Another visitor's run, a run nobody holds and a run with a change of its own.
    for (const [v, payload] of [[b, baseline], [a, { ...baseline, baselineOf: '6e1f3a52-0000-4000-8000-000000000000' }]] as const) {
      const got = await refusal(v, payload);
      assert.deepEqual([got.status, got.code], [404, 'baseline_not_found'], got.error);
    }
    assert.equal((await refusal(a, { ...baseline, intervention })).status, 400);

    assert.equal(await remaining(a), left, 'no refusal is counted');
    assert.equal(await remaining(b), left);
    assert.equal(handed.simulate.length, 0, 'and none is played');
    assert.equal((await listSessions(a)).length, 1);

    // A baseline has none of its own.
    const { id: baselineId } = await runAndSave(a, baseline);
    assert.equal((await refusal(a, { ...baseline, baselineOf: baselineId })).differs, 'change');
  }, { env: HOSTED, maxSimsPerDay: 5, extra });
});

test('a baseline on the visitor\'s own key is held to the provider the first run played on', async () => {
  const { extra } = bothArms();
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const own = { apiKey: 'sk-visitor-key-of-this-test' };
    const { id } = await runAndSave(a, { ...twinBody, ...own });
    const baseline = await pageBaseline(a, id);
    const other = await a.post(TWIN_ROUTE, { ...baseline, anthropicKey: 'sk-ant-visitor-key-of-this-test' });
    assert.equal(other.status, 409, await other.clone().text());
    assert.equal((await other.json() as { differs?: string }).differs, 'provider');
    // No key is kept with a saved run, so one that brings none is no run on that key.
    assert.equal((await (await a.post(TWIN_ROUTE, baseline)).json() as { differs?: string }).differs, 'payer');
    const { answer } = await runAndSave(a, { ...baseline, ...own });
    assert.equal((answer.artifact as { metadata: { runId: string } }).metadata.runId, 'twin-kept-2');
  }, { env: HOSTED, extra });
});

test('a subject runs with no change and no first run, and a baseline its visitor stopped keeps nothing', async () => {
  // Its first run finishes; the next plays a turn and waits, as the engine waits on a model call, until its signal fires.
  let runs = 0;
  const simulate: Intervene = async (options) => {
    runs += 1;
    if (runs === 1) {
      await finishes(options);
      return baselineArtifact;
    }
    options.onEvent?.(turn('turn_start', 1));
    options.onEvent?.(turn('turn_done', 1));
    await new Promise<void>(resolve => {
      if (!options.signal || options.signal.aborted) resolve();
      else options.signal.addEventListener('abort', () => resolve(), { once: true });
    });
    return { ...baselineArtifact, aborted: true };
  };
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const alone = await runAndSave(a, { subject, options: twinBody.options });
    const [row] = await listSessions(a);
    assert.deepEqual([row.id, row.twin, row.baselineOf], [alone.id, { subject: 'Maria Chen', intervention: null }, undefined]);

    const { id } = await runAndSave(a, twinBody);
    const answer = a.post(TWIN_ROUTE, { ...(await pageBaseline(a, id)), runKey: 'baseline-to-stop' });
    await waitFor(async () => (await readReplay(a)).filter(f => f.event === 'sim').length === 2, "the baseline's first turn");
    const stop = await a.post('/clear', { runKey: 'baseline-to-stop', stop: true });
    assert.deepEqual(await stop.json(), { cleared: true, runKey: 'baseline-to-stop' });
    const res = await answer;
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await res.json() as { artifact?: { aborted?: unknown } }).artifact?.aborted, true);
    await new Promise(resolve => setTimeout(resolve, 150));
    const kept = await listSessions(a);
    assert.deepEqual(kept.map(r => r.id), [id, alone.id]);
    assert.equal(kept[0].baseline, undefined, 'the first run names no baseline');
  }, { env: HOSTED, extra: twinServer(finishes, titleStub(), simulate) });
});

test('a first run has one baseline: a second request is told of the one under way or saved, is not counted and stops nothing, and a delete or a stop makes room', async () => {
  // Each run with no change plays a turn, then waits until the test lets it end, or until its stop.
  let end = () => {};
  let played = 0;
  const simulate: Intervene = async (options) => {
    played += 1;
    options.onEvent?.(turn('turn_start', 1));
    options.onEvent?.(turn('turn_done', 1));
    await new Promise<void>(resolve => {
      end = resolve;
      options.signal?.addEventListener('abort', () => resolve(), { once: true });
    });
    return options.signal?.aborted ? { ...baselineArtifact, aborted: true } : baselineArtifact;
  };
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const { id } = await runAndSave(a, twinBody);
    const baseline = await pageBaseline(a, id);
    const turnIn = (count: number) => waitFor(async () => played === count && (await readReplay(a)).some(f => f.event === 'sim' && f.data.type === 'turn_done'), `run ${count} to play its turn`);
    const refused = async () => {
      const res = await a.post(TWIN_ROUTE, { ...baseline, runKey: `second-press-${played}-${Date.now()}` });
      const { error: _said, ...body } = await res.json() as { error: string };
      return [res.status, body];
    };

    // Under way: the second press is refused, takes no run of the day and leaves the first one going.
    const first = a.post(TWIN_ROUTE, { ...baseline, runKey: 'baseline-under-way' });
    await turnIn(1);
    const left = await remaining(a);
    assert.deepEqual(await refused(), [409, { code: 'baseline_running', runKey: 'baseline-under-way' }]);
    assert.equal(await remaining(a), left);
    end();
    const answered = await first;
    assert.equal(answered.status, 200, await answered.clone().text());
    assert.equal((await answered.json() as { artifact: { aborted?: unknown } }).artifact.aborted, undefined, 'the run under way was not stopped');

    // Saved: the refusal names it.
    const savedId = await waitFor(async () => (await listSessions(a)).find(row => row.id === id)?.baseline, 'the baseline to be saved', 5000);
    assert.deepEqual(await refused(), [409, { code: 'baseline_exists', savedId }]);
    assert.equal(await remaining(a), left);
    assert.equal(played, 1);

    // Deleted, it makes room for another, and one its visitor stopped does as well.
    assert.equal((await a.get(`/api/v1/runs/by-key/${encodeURIComponent(savedId)}`, { method: 'DELETE' })).status, 200);
    const second = a.post(TWIN_ROUTE, { ...baseline, runKey: 'baseline-to-stop' });
    await turnIn(2);
    assert.equal((await a.post('/clear', { runKey: 'baseline-to-stop', stop: true })).status, 200);
    assert.equal((await second).status, 200);
    const third = a.post(TWIN_ROUTE, { ...baseline, runKey: 'baseline-after-stop' });
    await turnIn(3);
    end();
    assert.equal((await third).status, 200);
    assert.equal(await remaining(a), left - 2);
  }, { env: HOSTED, maxSimsPerDay: 6, extra: twinServer(finishes, titleStub(), simulate) });
});

/** What a baseline request is answered with, without its sentence. */
async function toldOf(v: Visitor, payload: unknown): Promise<[number, Record<string, unknown>]> {
  const res = await v.post(TWIN_ROUTE, payload);
  const { error: _said, ...body } = await res.json() as Record<string, unknown>;
  return [res.status, body];
}

test('on a local server, whose saved runs are every browser\'s, a second browser is told of the baseline another has under way', async () => {
  let end = () => {};
  const simulate: Intervene = async (options) => {
    options.onEvent?.(turn('turn_start', 1));
    await new Promise<void>(resolve => { end = resolve; });
    options.onEvent?.(turn('turn_done', 1));
    return baselineArtifact;
  };
  await withVisitors(async ({ cookied }) => {
    const [a, b] = [cookied(), cookied()];
    const { id } = await runAndSave(a, twinBody);
    const baseline = await pageBaseline(a, id);
    const first = a.post(TWIN_ROUTE, { ...baseline, runKey: 'baseline-of-one-browser' });
    await waitFor(async () => (await readReplay(a)).some(f => f.event === 'sim' && f.data.type === 'turn_start'), "the baseline's first turn");
    assert.deepEqual(await toldOf(b, baseline), [409, { code: 'baseline_running', runKey: 'baseline-of-one-browser' }]);
    end();
    assert.equal((await first).status, 200);
  }, { extra: twinServer(finishes, titleStub(), simulate) });
});

test('a baseline whose save is on its way is under way, also once its visitor has started another run', async () => {
  const store = memoryStore();
  let saves = 0;
  let commit = () => {};
  const slow: SessionStore = {
    ...store,
    saveSession: async (...args) => {
      saves += 1;
      if (saves === 2) await new Promise<void>(resolve => { commit = resolve; });
      return store.saveSession(...args);
    },
  };
  await withVisitors(async ({ cookied }) => {
    const a = cookied();
    const { id } = await runAndSave(a, twinBody);
    const baseline = await pageBaseline(a, id);
    assert.equal((await a.post(TWIN_ROUTE, { ...baseline, runKey: 'baseline-being-saved' })).status, 200);
    await waitFor(() => saves === 2, 'its save to begin');
    assert.equal((await a.post(TWIN_ROUTE, twinBody)).status, 200, 'another twin takes its place');
    assert.deepEqual(await toldOf(a, baseline), [409, { code: 'baseline_running', runKey: 'baseline-being-saved' }]);
    commit();
    const savedId = await waitFor(async () => (await listSessions(a)).find(row => row.id === id)?.baseline, 'the baseline to be saved', 5000);
    assert.deepEqual(await toldOf(a, baseline), [409, { code: 'baseline_exists', savedId }]);
  }, { env: HOSTED, maxSimsPerDay: 6, extra: { ...bothArms().extra, sessionStore: slow } });
});

test('a baseline that finished before a restart, its save not committed, is saved after it with its link', async () => {
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-baseline-restart-'));
  try {
    // One store under both servers: the first commits the twin and never the baseline.
    const store = memoryStore();
    let saves = 0;
    const cut: SessionStore = {
      ...store,
      close: async () => {},
      saveSession: (...args) => { saves += 1; return saves === 1 ? store.saveSession(...args) : new Promise(() => {}); },
    };
    const first = await startServer({ appDir, env: HOSTED, extra: { ...bothArms().extra, sessionStore: cut } });
    const a = first.cookied();
    const visitorId = a.cookies.get(VISITOR_COOKIE)!;
    let id = '';
    try {
      id = (await runAndSave(a, twinBody)).id;
      const res = await a.post(TWIN_ROUTE, await pageBaseline(a, id));
      assert.equal(res.status, 200, await res.clone().text());
      await waitFor(async () => (await readReplay(a)).some(f => f.event === 'complete'), 'the baseline to finish');
    } finally {
      await first.close();
    }
    const second = await startServer({ appDir, env: HOSTED, extra: { ...bothArms().extra, sessionStore: store } });
    try {
      const again = second.visitor({ [VISITOR_COOKIE]: visitorId });
      const rows = await waitFor(async () => { const r = await listSessions(again); return r.length > 1 && r; }, 'the baseline to be saved after the restart', 5000);
      assert.equal(rows.length, 2);
      assert.deepEqual([rows[0].twin?.intervention, rows[0].baselineOf, rows[1].baseline], [null, id, rows[0].id]);
    } finally {
      await second.close();
    }
  } finally {
    rmSync(appDir, { recursive: true, force: true });
  }
});
