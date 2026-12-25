/**
 * Stopping a Digital Twin run.
 *
 * The twin's engine was given its run's stop signal only on a model on this
 * machine. On a hosted provider a twin its visitor stopped, replaced or
 * walked away from went on calling models to its last turn, and the server
 * counted it as a run nothing stops: it held its place whoever replaced it.
 *
 * The engine takes the signal on every provider now. A twin is stopped as a
 * pair is: by its visitor's Stop (`POST /clear` with the run's key and
 * `stop: true`), by their next run, and when nobody watches it any more. Its
 * request answers with what the engine had, marked aborted. It counts as a
 * stopped pair counts: it holds its place until its engine returns, the
 * visitor's next run alone is let in beside it, and the day's run it took
 * stays used.
 *
 * Every test goes through createMarsServer over HTTP with the scenario JSON
 * under scenarios/ and one cookie jar per visitor. Only the engine is
 * stubbed: `intervene` would call a model on every turn.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mars, openStream, readReplay, readScenario, settingsBody, waitFor, withVisitors } from './helpers/run-server.js';

const TWIN_ROUTE = '/api/quickstart/simulate-intervention';
const LEADER = 'Cautious Methodical Evaluator';
const twinScenario = readScenario('t2d-glp1-protocol.json');
const twinBody = (extra: Record<string, unknown> = {}) => ({
  subject: { id: 'patient-maria-2026', name: 'Maria Chen' },
  intervention: { id: 'glp1-12wk-protocol', name: 'Semaglutide', description: 'A 12-week semaglutide and lifestyle protocol.' },
  options: { maxTurns: 2, seed: 11, costPreset: 'economy' },
  ...extra,
});

interface EngineCall {
  /** The provider the run was routed to. */
  provider: unknown;
  /** The signal the route handed the engine, if any. */
  signal: AbortSignal | undefined;
  /** Lets the engine return: the model call it had out comes back. */
  release: () => void;
  settled: boolean;
}

interface TwinAnswer { artifact?: { aborted?: unknown; metadata?: { runId?: unknown } }; runKey?: unknown; error?: unknown }

/**
 * A twin engine that writes turn 1's opening, then waits as the engine waits
 * on a model call: until its signal fires or `release()`. It returns what it
 * had, marked aborted when its signal fired, as the engine does. With
 * `untilReleased` a stopped engine waits for `release()` as well: the call
 * that was out when the stop came has not come back yet.
 */
function twinEngine(options: { untilReleased?: boolean } = {}): { calls: EngineCall[]; extra: Record<string, unknown> } {
  const calls: EngineCall[] = [];
  const intervene = async (opts: { provider?: unknown; signal?: AbortSignal; onEvent?: (event: unknown) => void }) => {
    let release = () => {};
    const released = new Promise<void>(resolve => { release = resolve; });
    const call: EngineCall = { provider: opts.provider, signal: opts.signal, release, settled: false };
    calls.push(call);
    const runId = `twin-${calls.length}`;
    opts.onEvent?.({ type: 'turn_start', leader: LEADER, data: { turn: 1, time: 1, title: 'Week 4 labs' } });
    const stopped = new Promise<void>(resolve => {
      if (opts.signal?.aborted) resolve();
      else opts.signal?.addEventListener('abort', () => resolve(), { once: true });
    });
    await (options.untilReleased ? released : Promise.race([released, stopped]));
    call.settled = true;
    return opts.signal?.aborted ? { metadata: { runId }, aborted: true } : { metadata: { runId } };
  };
  return { calls, extra: { getDigitalTwinWorld: async () => ({ scenario: twinScenario, intervene }) } };
}

const events = async (target: Parameters<typeof readReplay>[0]) => (await readReplay(target)).map(frame => frame.event);

test("a twin on a hosted provider is given its run's stop signal, and its visitor's Stop ends it with what it had", async () => {
  const engine = twinEngine();
  await withVisitors(async ({ cookied, base }) => {
    const v = cookied();
    const answer = v.post(TWIN_ROUTE, twinBody({ runKey: 'twin-to-stop' }));
    await waitFor(async () => (await events(v)).includes('sim'), "the twin's first event");
    assert.equal(engine.calls.length, 1);
    assert.equal(engine.calls[0].provider, 'openai', 'the run is on a hosted provider, not on a model on this machine');
    assert.ok(engine.calls[0].signal, 'the engine holds the signal of its run');
    assert.equal(engine.calls[0].signal?.aborted, false);

    const stop = await v.post('/clear', { runKey: 'twin-to-stop', stop: true });
    assert.deepEqual(await stop.json(), { cleared: true, runKey: 'twin-to-stop' });
    assert.equal(engine.calls[0].signal?.aborted, true, 'Stop reaches the engine');
    assert.equal(engine.calls[0].signal?.reason, 'user_aborted');

    const res = await answer;
    assert.equal(res.status, 200, 'the page that ran the twin gets what the engine had');
    const body = await res.json() as TwinAnswer;
    assert.equal(body.artifact?.aborted, true);
    assert.equal(body.runKey, 'twin-to-stop');
    assert.deepEqual(await events(v), [], 'the server holds nothing of a stopped run, as of a stopped pair');
    const health = await waitFor(async () => {
      const h = await (await fetch(`${base}/health`)).json() as { runsInFlight?: number };
      return h.runsInFlight === 0 ? h : null;
    }, 'the stopped run to give its place back');
    assert.equal(health.runsInFlight, 0);

    // A second Stop of the same run finds none: the run is gone.
    const again = await v.post('/clear', { runKey: 'twin-to-stop', stop: true });
    assert.deepEqual(await again.json(), { cleared: false, reason: 'no_run' });
  }, { extra: engine.extra });
});

test('a second twin started while one runs replaces it and stops it', async () => {
  const engine = twinEngine();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const first = v.post(TWIN_ROUTE, twinBody({ runKey: 'twin-first' }));
    await waitFor(() => engine.calls[0], 'the first twin');
    const second = v.post(TWIN_ROUTE, twinBody({ runKey: 'twin-second' }));
    await waitFor(() => engine.calls[1], 'the second twin');

    assert.equal(engine.calls[0].signal?.aborted, true, 'the first twin makes no more calls');
    assert.equal(engine.calls[0].signal?.reason, 'another_run_started');
    assert.equal(engine.calls[1].signal?.aborted, false);
    const replaced = await (await first).json() as TwinAnswer;
    assert.equal(replaced.artifact?.aborted, true);

    const replay = await readReplay(v);
    assert.deepEqual(replay.filter(f => f.event === 'active_scenario').map(f => f.data.runKey), ['twin-second']);
    engine.calls[1].release();
    const finished = await (await second).json() as TwinAnswer;
    assert.notEqual(finished.artifact?.aborted, true, 'the second twin runs to its end');
  }, { extra: engine.extra });
});

test('a twin its visitor stopped holds its place until its engine returns; their next run is let in beside it once', async () => {
  // A stopped engine settles once the model call it had out returns. Each
  // twin a visitor stopped holds its place until then, as a stopped pair
  // does: Stop and Run in turn would otherwise keep any number of runs
  // spending at once, whatever the cap.
  const engine = twinEngine({ untilReleased: true });
  await withVisitors(async ({ cookied, base }) => {
    const v = cookied();
    const inFlight = async () => ((await (await fetch(`${base}/health`)).json()) as { runsInFlight: number }).runsInFlight;
    const answers: Array<Promise<unknown>> = [];
    const twin = (runKey: string) => {
      const res = v.post(TWIN_ROUTE, twinBody({ runKey }));
      answers.push(res.then(r => r.text()).catch(() => null));
      return res;
    };
    const stop = async (runKey: string) => (await v.post('/clear', { runKey, stop: true })).json();
    try {
      void twin('twin-one');
      await waitFor(() => engine.calls[0], 'the first twin');
      assert.deepEqual(await stop('twin-one'), { cleared: true, runKey: 'twin-one' });
      assert.equal(engine.calls[0].signal?.aborted, true);
      assert.equal(engine.calls[0].settled, false, 'its call is still out');

      void twin('twin-two');
      await waitFor(() => engine.calls[1], 'the twin after the Stop, let in beside the one still settling');
      assert.deepEqual(await stop('twin-two'), { cleared: true, runKey: 'twin-two' });

      const third = await twin('twin-three');
      assert.equal(third.status, 503, 'a third twin beside two still settling waits');
      assert.equal(third.headers.get('retry-after'), '180');
      const run = await v.post('/setup', settingsBody(mars));
      assert.equal(run.status, 503, 'and so does a Run');
      await run.text();
      assert.equal(engine.calls.length, 2);
      assert.equal(await inFlight(), 2);

      engine.calls[0].release();
      engine.calls[1].release();
      await waitFor(async () => (await inFlight()) === 0, 'the stopped twins to settle');
      void twin('twin-four');
      await waitFor(() => engine.calls[2], 'the next twin, once their engines returned');
    } finally {
      for (const call of engine.calls) call.release();
      await Promise.all(answers);
    }
  }, { maxRuns: 1, extra: engine.extra });
});

test("a stopped twin keeps the day's run it took, and takes no more than a finished one", async () => {
  const engine = twinEngine();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const first = v.post(TWIN_ROUTE, twinBody({ runKey: 'twin-day-one' }));
    await waitFor(() => engine.calls[0], 'the first twin');
    assert.deepEqual(await (await v.post('/clear', { runKey: 'twin-day-one', stop: true })).json(), { cleared: true, runKey: 'twin-day-one' });
    const stopped = await first;
    assert.equal(stopped.status, 200);
    assert.equal(((await stopped.json()) as TwinAnswer).artifact?.aborted, true);

    // The day holds two runs: the stopped twin took one, so one is left.
    const second = v.post(TWIN_ROUTE, twinBody({ runKey: 'twin-day-two' }));
    await waitFor(() => engine.calls[1], 'the second run of the day');
    engine.calls[1].release();
    assert.equal((await second).status, 200);

    const third = await v.post(TWIN_ROUTE, twinBody({ runKey: 'twin-day-three' }));
    assert.equal(third.status, 429, 'the stop gave no run of the day back');
    await third.text();
    assert.equal(engine.calls.length, 2);
  }, {
    maxSimsPerDay: 2,
    env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'host-openai-key-of-this-test', ANTHROPIC_API_KEY: '', PARACOSM_CLIENT_IP_HEADER: '' },
    extra: engine.extra,
  });
});

test('a twin nobody watches any more is stopped, as a pair is', async () => {
  const engine = twinEngine();
  await withVisitors(async ({ cookied }) => {
    const v = cookied();
    const answer = v.post(TWIN_ROUTE, twinBody({ runKey: 'twin-left' }));
    await waitFor(() => engine.calls[0], 'the twin');
    const tab = await openStream(v);
    assert.equal(engine.calls[0].signal?.aborted, false, 'a watched twin goes on');
    tab.close();
    await waitFor(() => engine.calls[0].signal?.aborted, 'the twin to stop');
    assert.equal(engine.calls[0].signal?.reason, 'client_disconnected');
    const body = await (await answer).json() as TwinAnswer;
    assert.equal(body.artifact?.aborted, true);
  }, { disconnectGraceMs: 50, extra: engine.extra });
});
