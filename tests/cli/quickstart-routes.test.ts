import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';

import {
  handleFetchSeed, handleCompileFromSeed, handleCompileFromSeedStatus,
  handleGenerateActors, handleSimulateIntervention,
  _resetCompileJobsForTest,
  type QuickstartDeps,
} from '../../src/server/routes/quickstart.js';
import { compileScenario } from '../../src/engine/compiler/index.js';
import { WorldModel } from '../../src/runtime/world-model/index.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import type { ScenarioPackage } from '../../src/engine/types.js';
import { GENERAL_AUDIENCE_GUIDANCE } from '../../src/runtime/util/audience.js';
import { modelCalls, setHostKeys, withProviderWire } from './helpers/provider-wire.js';
import { withVisitors } from './helpers/run-server.js';

function fakeRes() {
  let status = 0;
  let headers: Record<string, string> = {};
  let body = '';
  const res = {
    writeHead: (s: number, h?: Record<string, string>) => { status = s; if (h) headers = h; },
    end: (b?: string) => { if (b) body = b; },
  } as unknown as ServerResponse;
  return {
    res,
    get: () => ({
      status,
      headers,
      body: body ? JSON.parse(body) : null,
    }),
  };
}

function fakeDeps(overrides: Partial<QuickstartDeps> = {}): QuickstartDeps {
  return {
    installCompiledScenario: () => {},
    getScenarioById: (id) => id === marsScenario.id ? marsScenario : undefined,
    fetchSeedFromUrl: async () => ({ text: 'test content', title: 'T', sourceUrl: 'https://x.test' }),
    defaultProvider: 'anthropic',
    defaultModel: 'claude-sonnet-5-5',
    ...overrides,
  };
}

test('fetch-seed: valid URL returns fetched content', async () => {
  const { res, get } = fakeRes();
  await handleFetchSeed({} as IncomingMessage, res, { url: 'https://example.com/article' }, fakeDeps());
  const r = get();
  assert.equal(r.status, 200);
  assert.equal(r.body.text, 'test content');
  assert.equal(r.body.truncated, false);
});

test('fetch-seed: invalid URL rejects with 400', async () => {
  const { res, get } = fakeRes();
  await handleFetchSeed({} as IncomingMessage, res, { url: 'not a url' }, fakeDeps());
  assert.equal(get().status, 400);
});

test('fetch-seed: non-http scheme rejects with 400', async () => {
  const { res, get } = fakeRes();
  await handleFetchSeed({} as IncomingMessage, res, { url: 'ftp://example.com/file' }, fakeDeps());
  assert.equal(get().status, 400);
});

test('fetch-seed: fetch failure surfaces as 502', async () => {
  const { res, get } = fakeRes();
  const deps = fakeDeps({
    fetchSeedFromUrl: async () => { throw new Error('network fail'); },
  });
  await handleFetchSeed({} as IncomingMessage, res, { url: 'https://example.com' }, deps);
  assert.equal(get().status, 502);
});

test('fetch-seed: oversized content is truncated with flag', async () => {
  const { res, get } = fakeRes();
  const deps = fakeDeps({
    fetchSeedFromUrl: async () => ({ text: 'x'.repeat(60_000), title: 'T', sourceUrl: 'https://x.test' }),
  });
  await handleFetchSeed({} as IncomingMessage, res, { url: 'https://example.com' }, deps);
  const r = get();
  assert.equal(r.status, 200);
  assert.equal(r.body.text.length, 50_000);
  assert.equal(r.body.truncated, true);
});

test('compile-from-seed: too-short seed rejects with 400', async () => {
  const { res, get } = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, res, { seedText: 'short' }, fakeDeps());
  assert.equal(get().status, 400);
});

test('compile-from-seed: too-long seed rejects with 400', async () => {
  const { res, get } = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, res, { seedText: 'x'.repeat(60_000) }, fakeDeps());
  assert.equal(get().status, 400);
});

test('generate-leaders: unknown scenarioId returns 404', async () => {
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: 'unknown-xyz-scenario', count: 3 }, fakeDeps());
  assert.equal(get().status, 404);
});

test('generate-leaders: count < 2 rejected', async () => {
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 1 }, fakeDeps());
  assert.equal(get().status, 400);
});

test('generate-leaders: count > 300 rejected (cohort batch cap)', async () => {
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 301 }, fakeDeps());
  assert.equal(get().status, 400);
});

test('generate-leaders: count up to 300 accepted', async () => {
  const { res, get } = fakeRes();
  // 300 is the cohort cap, raised from 50 once the batch runner gained
  // a real concurrency limiter (economics.batch.maxConcurrency). Schema
  // validation must accept 300; downstream 404/500 paths still depend
  // on the test deps and are not a schema concern.
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 300 }, fakeDeps());
  assert.notEqual(get().status, 400);
});

// ---------------------------------------------------------------------
// A model that writes fewer leaders than it was asked for
// ---------------------------------------------------------------------
// The route runs the real `generateQuickstartActors` on a stub model. The
// stub answers each call with the next leaders of a script, so a test says
// how many the model writes on its first call and on each call after it.

/** The leader the stub model writes under `name`: every trait at one half. */
function stubLeader(name: string) {
  return {
    name,
    archetype: 'The Steward',
    unit: 'Habitat One',
    hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 },
    instructions: 'Lead the settlement through each turn and choose one option for every event.',
  };
}

/**
 * A stub actor model. Call `n` answers with `answers[n]`, a list of leader
 * names; a call past the script's end answers with its last entry again.
 * `prompts` holds the prompt of every call, in order.
 */
function stubActorModel(answers: string[][]) {
  const prompts: string[] = [];
  const impl = async (opts: { prompt: string }) => {
    const names = answers[Math.min(prompts.length, answers.length - 1)];
    prompts.push(opts.prompt);
    return { object: { actors: names.map(stubLeader) }, text: '', usage: {} };
  };
  return { prompts, impl: impl as never as NonNullable<QuickstartDeps['generateActorObject']> };
}

/** `count` leader names, numbered from `from`: "Leader 1", "Leader 2". */
const leaderNames = (from: number, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `Leader ${from + i}`);

test('generate-leaders: a model that first writes two of 24 leaders is asked again, and 24 come back', async () => {
  // The second call writes more than the 22 missing: the answer is still 24.
  const model = stubActorModel([leaderNames(1, 2), leaderNames(3, 30)]);
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 24 }, fakeDeps({ generateActorObject: model.impl }));

  assert.equal(get().status, 200);
  const names = (get().body.actors as Array<{ name: string }>).map(a => a.name);
  assert.deepEqual(names, leaderNames(1, 24), 'the 24 leaders asked for, the first call\'s two first');
  assert.equal(model.prompts.length, 2, 'one call more, for the leaders the first call left out');
  assert.match(model.prompts[1], /\b22\b/, 'the second call asks for the 22 missing leaders');
  assert.match(model.prompts[1], /Leader 1\b[\s\S]*Leader 2\b/, 'and names the leaders already written');
});

test('generate-leaders: a model that keeps writing two leaders is asked three times, then the shortfall is said in plain words', async () => {
  const model = stubActorModel([leaderNames(1, 2), leaderNames(3, 2), leaderNames(5, 2)]);
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 24 }, fakeDeps({ generateActorObject: model.impl }));

  assert.equal(model.prompts.length, 3, 'the first call and two more, never a fourth');
  assert.equal(get().status, 502);
  const body = get().body as { error: string; code: string; asked: number; got: number; actors?: unknown };
  assert.equal(body.code, 'leader_shortfall');
  assert.equal(body.asked, 24);
  assert.equal(body.got, 6);
  assert.match(body.error, /6 of the 24 leaders/, 'the words name the count written and the count asked for');
  assert.equal(body.actors, undefined, 'no smaller run is handed back');
});

test('generate-leaders: the same leaders written again do not count twice', async () => {
  // Every call writes the same two names: two leaders is all there are.
  const model = stubActorModel([leaderNames(1, 2)]);
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 4 }, fakeDeps({ generateActorObject: model.impl }));

  assert.equal(model.prompts.length, 3);
  assert.equal(get().status, 502);
  assert.equal(get().body.got, 2);
  assert.equal(get().body.asked, 4);
});

test('generate-leaders: a later call that fails ends as the shortfall, with the leaders the first call wrote', async () => {
  let calls = 0;
  const impl = (async () => {
    calls += 1;
    if (calls > 1) throw new Error('the provider is down');
    return { object: { actors: leaderNames(1, 2).map(stubLeader) }, text: '', usage: {} };
  }) as never as NonNullable<QuickstartDeps['generateActorObject']>;
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 24 }, fakeDeps({ generateActorObject: impl }));

  assert.equal(calls, 2);
  assert.equal(get().status, 502);
  assert.equal(get().body.code, 'leader_shortfall');
  assert.equal(get().body.got, 2);
  assert.match(get().body.error, /2 of the 24 leaders/);
  assert.doesNotMatch(get().body.error, /provider is down/, 'the provider\'s own words stay on the server');
});

test("generate-leaders: the visitor's own key refused on a later call is answered as a refused key, not as a shortfall", async () => {
  let calls = 0;
  const impl = (async () => {
    calls += 1;
    if (calls > 1) throw Object.assign(new Error('401 invalid x-api-key'), { httpStatus: 401 });
    return { object: { actors: leaderNames(1, 2).map(stubLeader) }, text: '', usage: {} };
  }) as never as NonNullable<QuickstartDeps['generateActorObject']>;
  const { res, get } = fakeRes();
  await handleGenerateActors(
    {} as IncomingMessage,
    res,
    { scenarioId: marsScenario.id, count: 24, anthropicKey: 'placeholder-key-of-a-visitor-for-a-test' },
    fakeDeps({ generateActorObject: impl }),
  );

  assert.equal(calls, 2);
  assert.equal(get().status, 401);
  assert.deepEqual(get().body, { error: 'key_refused', message: 'The provider refused your API key.', provider: 'anthropic' });
});

test('generate-leaders: a model that writes every leader asked for is called once', async () => {
  const model = stubActorModel([leaderNames(1, 24)]);
  const { res, get } = fakeRes();
  await handleGenerateActors({} as IncomingMessage, res, { scenarioId: marsScenario.id, count: 24 }, fakeDeps({ generateActorObject: model.impl }));

  assert.equal(get().status, 200);
  assert.equal(get().body.actors.length, 24);
  assert.equal(model.prompts.length, 1);
});

// ---------------------------------------------------------------------
// Async-job pattern for compile-from-seed
// ---------------------------------------------------------------------
// These tests exercise the start + status state machine without the
// real compile pipeline. `deps.compileFn` injects a fast deterministic
// stub so we can verify dedupe, status transitions, and TTL behavior.

const ASYNC_TEST_SCENARIO = {
  ...marsScenario,
  id: 'async-test-scenario',
} as ScenarioPackage;

const VALID_SEED = 'a'.repeat(220);

/** Returns a deferred promise + its resolve/reject so a test can step
 *  the compile state machine deterministically. */
function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

test('compile-from-seed: rejects one actor before starting the compile', async () => {
  const { res, get } = fakeRes();
  let compileCalls = 0;
  const deps = fakeDeps({
    compileFn: async () => {
      compileCalls++;
      return ASYNC_TEST_SCENARIO;
    },
  });
  const seedText = 'A coastal council must keep its ferry running through a winter fuel shortage. '.repeat(4);

  await handleCompileFromSeed({} as IncomingMessage, res, { seedText, actorCount: 1 }, deps);

  assert.equal(get().status, 400);
  assert.equal(get().body.error, 'Invalid compile-from-seed payload');
  assert.equal(compileCalls, 0);
});

test('generate-leaders: a dashboard on this computer writes them on the model on this machine the request names, at its address, with no key and no fallback', async () => {
  const seen: Array<Record<string, unknown>> = [];
  const impl = (async (opts: Record<string, unknown>) => {
    seen.push(opts);
    return { object: { actors: leaderNames(1, 3).map(stubLeader) }, text: '', usage: {} };
  }) as never as NonNullable<QuickstartDeps['generateActorObject']>;
  const route = { provider: 'ollama', model: 'qwen2.5:14b', baseUrl: 'http://192.168.1.20:11434' };
  const { res, get } = fakeRes();
  // The tab holds a hosted key too: it goes nowhere.
  await handleGenerateActors(
    {} as IncomingMessage, res,
    { scenarioId: marsScenario.id, count: 3, apiKey: 'sk-visitor-not-real', ...route },
    fakeDeps({ generateActorObject: impl, localModelRoutes: true }),
  );
  assert.equal(get().status, 200, JSON.stringify(get().body));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].provider, 'ollama');
  assert.equal(seen[0].model, 'qwen2.5:14b');
  assert.equal(seen[0].baseUrl, 'http://192.168.1.20:11434');
  assert.equal(seen[0].apiKey, undefined, 'no key goes to a model on this machine');
  assert.deepEqual(seen[0].fallbackProviders, [], 'no fallback to a hosted provider');
});

test('generate-leaders: off this computer a named model on this machine is not taken, and an address is refused', async () => {
  const seen: Array<Record<string, unknown>> = [];
  const impl = (async (opts: Record<string, unknown>) => {
    seen.push(opts);
    return { object: { actors: leaderNames(1, 3).map(stubLeader) }, text: '', usage: {} };
  }) as never as NonNullable<QuickstartDeps['generateActorObject']>;
  const refused = fakeRes();
  await handleGenerateActors(
    {} as IncomingMessage, refused.res,
    { scenarioId: marsScenario.id, count: 3, provider: 'ollama', baseUrl: 'http://10.0.0.5:11434' },
    fakeDeps({ generateActorObject: impl }),
  );
  assert.equal(refused.get().status, 400);
  assert.match(String(refused.get().body.error), /takes no model address \(baseUrl\)/);
  assert.equal(seen.length, 0, 'the refused request made no model call');

  const ignored = fakeRes();
  await handleGenerateActors(
    {} as IncomingMessage, ignored.res,
    { scenarioId: marsScenario.id, count: 3, provider: 'ollama', model: 'qwen2.5:14b' },
    fakeDeps({ generateActorObject: impl }),
  );
  assert.equal(ignored.get().status, 200);
  assert.equal(seen[0].provider, 'anthropic', "the server's own default, as before");
});

test('compile-from-seed: a dashboard on this computer compiles on the model on this machine the request names, and keeps the route out of the brief', async () => {
  _resetCompileJobsForTest();
  const calls: Array<{ input: Record<string, unknown>; options: Record<string, unknown> }> = [];
  const compileFn = ((async (input: Record<string, unknown>, options: Record<string, unknown>) => {
    calls.push({ input, options });
    return await new Promise(() => { /* never resolves */ });
  }) as unknown) as QuickstartDeps['compileFn'];
  const { res, get } = fakeRes();
  await handleCompileFromSeed(
    {} as IncomingMessage, res,
    { seedText: VALID_SEED, apiKey: 'sk-visitor-not-real', provider: 'ollama', model: 'qwen2.5:14b', baseUrl: 'http://192.168.1.20:11434' },
    fakeDeps({ compileFn, localModelRoutes: true }),
  );
  assert.equal(get().status, 202, JSON.stringify(get().body));
  // The compile starts on a later tick than the answer.
  for (let tick = 0; tick < 50 && calls.length === 0; tick++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1, 'the compile started');
  const { input, options } = calls[0];
  assert.equal(options.draftProvider, 'ollama');
  assert.equal(options.draftModel, 'qwen2.5:14b');
  assert.equal(options.provider, 'ollama');
  assert.equal(options.baseUrl, 'http://192.168.1.20:11434');
  assert.equal(options.stayOnProvider, true);
  assert.equal(options.apiKey, undefined, "the visitor's hosted key goes nowhere");
  assert.deepEqual(Object.keys(input).filter(k => ['provider', 'model', 'baseUrl', 'apiKey'].includes(k)), [], 'the brief holds no route and no key');
});

test('compile-from-seed: start returns 202 + jobId for new compile', async () => {
  _resetCompileJobsForTest();
  const compileFn = (() => new Promise(() => { /* never resolves */ })) as unknown as QuickstartDeps['compileFn'];
  const { res, get } = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, res, { seedText: VALID_SEED }, fakeDeps({ compileFn }));
  const r = get();
  assert.equal(r.status, 202);
  assert.equal(r.body.status, 'pending');
  assert.ok(typeof r.body.jobId === 'string' && r.body.jobId.length > 0);
});

test('compile-from-seed: dedupes pending compile by signature', async () => {
  _resetCompileJobsForTest();
  let callCount = 0;
  const compileFn = ((async () => {
    callCount++;
    return await new Promise(() => { /* never resolves */ });
  }) as unknown) as QuickstartDeps['compileFn'];
  const deps = fakeDeps({ compileFn });
  const r1 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r1.res, { seedText: VALID_SEED }, deps);
  const r2 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r2.res, { seedText: VALID_SEED }, deps);
  assert.equal(r1.get().body.jobId, r2.get().body.jobId, 'same signature should dedupe to same jobId');
  assert.equal(callCount, 1, 'compile should run only once across duplicate submissions');
});

test('compile-from-seed: two seeds that differ only in the middle are two compiles', async () => {
  _resetCompileJobsForTest();
  let callCount = 0;
  const compileFn = ((async () => {
    callCount++;
    return await new Promise(() => { /* never resolves */ });
  }) as unknown) as QuickstartDeps['compileFn'];
  const deps = fakeDeps({ compileFn });
  const head = 'h'.repeat(256);
  const tail = 't'.repeat(128);
  const r1 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r1.res, { seedText: head + 'a'.repeat(400) + tail }, deps);
  const r2 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r2.res, { seedText: head + 'b'.repeat(400) + tail }, deps);
  assert.notEqual(r1.get().body.jobId, r2.get().body.jobId, 'a different seed is a job of its own');
  assert.equal(callCount, 2);
});

test('compile-from-seed: status returns done with scenario after compile resolves', async () => {
  _resetCompileJobsForTest();
  const d = deferred<ScenarioPackage>();
  const installed: ScenarioPackage[] = [];
  const deps = fakeDeps({
    compileFn: (() => d.promise) as unknown as QuickstartDeps['compileFn'],
    installCompiledScenario: (sc) => { installed.push(sc); },
  });
  const start = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, start.res, { seedText: VALID_SEED }, deps);
  const jobId = start.get().body.jobId;
  // Resolve the compile and let microtasks flush so the .then handler
  // installs the scenario on the job before we poll status.
  d.resolve(ASYNC_TEST_SCENARIO);
  await new Promise((r) => setTimeout(r, 0));
  const status = fakeRes();
  await handleCompileFromSeedStatus({} as IncomingMessage, status.res, { jobId }, deps);
  const sr = status.get();
  assert.equal(sr.status, 200);
  assert.equal(sr.body.status, 'done');
  assert.equal(sr.body.scenarioId, ASYNC_TEST_SCENARIO.id);
  assert.equal(installed[0]?.id, ASYNC_TEST_SCENARIO.id, 'installCompiledScenario should fire when compile resolves');
});

test('compile-from-seed: status returns error when compile rejects', async () => {
  _resetCompileJobsForTest();
  const d = deferred<ScenarioPackage>();
  const deps = fakeDeps({
    compileFn: (() => d.promise) as unknown as QuickstartDeps['compileFn'],
  });
  const start = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, start.res, { seedText: VALID_SEED }, deps);
  const jobId = start.get().body.jobId;
  d.reject(new Error('simulated compile failure'));
  await new Promise((r) => setTimeout(r, 0));
  const status = fakeRes();
  await handleCompileFromSeedStatus({} as IncomingMessage, status.res, { jobId }, deps);
  const sr = status.get();
  assert.equal(sr.status, 200);
  assert.equal(sr.body.status, 'error');
  assert.match(sr.body.error, /simulated compile failure/);
});

test("compile-from-seed: a key of the visitor's its provider refused ends the job as that, with none of the provider's words", async () => {
  const refusal = 'Request failed with status 401: Incorrect API key provided: placeholder-ending-in-w7Qd';
  const failed = async (keys: Record<string, string>) => {
    _resetCompileJobsForTest();
    const deps = fakeDeps({ compileFn: (async () => { throw new Error(refusal); }) as unknown as QuickstartDeps['compileFn'] });
    const start = fakeRes();
    await handleCompileFromSeed({} as IncomingMessage, start.res, { seedText: VALID_SEED, ...keys }, deps);
    await new Promise((r) => setTimeout(r, 0));
    const status = fakeRes();
    await handleCompileFromSeedStatus({} as IncomingMessage, status.res, { jobId: start.get().body.jobId }, deps);
    const { status: state, error, code, provider } = status.get().body;
    return { state, error, code, provider };
  };
  assert.deepEqual(await failed({ anthropicKey: 'placeholder-key-of-a-visitor-for-a-test' }),
    { state: 'error', error: 'The provider refused your API key.', code: 'key_refused', provider: 'anthropic' });
  // The host's own key refused is the host's to put right: the visitor is told of no key of theirs.
  const hosts = await failed({});
  assert.equal(hosts.code, undefined);
  assert.equal(hosts.provider, undefined);
});

test('compile-from-seed: second start after error reuses path with new jobId', async () => {
  _resetCompileJobsForTest();
  const failOnce = deferred<ScenarioPackage>();
  let attempt = 0;
  const compileFn = ((async () => {
    attempt++;
    if (attempt === 1) return await failOnce.promise;
    return await new Promise(() => { /* second attempt hangs */ });
  }) as unknown) as QuickstartDeps['compileFn'];
  const deps = fakeDeps({ compileFn });
  const r1 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r1.res, { seedText: VALID_SEED }, deps);
  const firstJobId = r1.get().body.jobId;
  failOnce.reject(new Error('boom'));
  await new Promise((r) => setTimeout(r, 0));
  const r2 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r2.res, { seedText: VALID_SEED }, deps);
  const secondJobId = r2.get().body.jobId;
  assert.notEqual(firstJobId, secondJobId, 'errored jobs must not block retries');
  assert.equal(attempt, 2, 'retry should kick off a fresh compile');
});

test('compile-from-seed: cache-hit start returns scenario inline (200, not 202)', async () => {
  _resetCompileJobsForTest();
  const d = deferred<ScenarioPackage>();
  const deps = fakeDeps({
    compileFn: (() => d.promise) as unknown as QuickstartDeps['compileFn'],
  });
  const r1 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r1.res, { seedText: VALID_SEED }, deps);
  d.resolve(ASYNC_TEST_SCENARIO);
  await new Promise((r) => setTimeout(r, 0));
  const r2 = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, r2.res, { seedText: VALID_SEED }, deps);
  const r2body = r2.get();
  assert.equal(r2body.status, 200, 'resolved cache should respond 200, not 202');
  assert.equal(r2body.body.status, 'done');
  assert.equal(r2body.body.scenarioId, ASYNC_TEST_SCENARIO.id);
});

test('compile-from-seed: a cache hit installs its scenario again', async () => {
  // An admin can have deleted the scenario from the catalog since this brief
  // compiled. Without the install the cache hit would hand back a scenario
  // /setup no longer finds, until the compile job expired.
  _resetCompileJobsForTest();
  const installed: ScenarioPackage[] = [];
  const d = deferred<ScenarioPackage>();
  const deps = fakeDeps({
    compileFn: (() => d.promise) as unknown as QuickstartDeps['compileFn'],
    installCompiledScenario: (sc) => { installed.push(sc); },
  });
  await handleCompileFromSeed({} as IncomingMessage, fakeRes().res, { seedText: VALID_SEED }, deps);
  d.resolve(ASYNC_TEST_SCENARIO);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(installed.length, 1);

  const hit = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, hit.res, { seedText: VALID_SEED }, deps);
  assert.equal(hit.get().status, 200);
  assert.equal(installed.length, 2);
  assert.equal(installed[1]?.id, ASYNC_TEST_SCENARIO.id);
});

test('compile-from-seed/status: unknown jobId returns 404', async () => {
  _resetCompileJobsForTest();
  const { res, get } = fakeRes();
  await handleCompileFromSeedStatus({} as IncomingMessage, res, { jobId: 'nonexistent' }, fakeDeps());
  assert.equal(get().status, 404);
});

test('compile-from-seed/status: missing jobId returns 400', async () => {
  _resetCompileJobsForTest();
  const { res, get } = fakeRes();
  await handleCompileFromSeedStatus({} as IncomingMessage, res, {}, fakeDeps());
  assert.equal(get().status, 400);
});

test('compile-from-seed: the done answers carry the visitor\'s pick, a pending one does not', async () => {
  // The compile resolves in the background, where no response can carry a
  // cookie. The answers the visitor does receive once it is done set the
  // pick, so the page the Quickstart run redirects to opens on it.
  _resetCompileJobsForTest();
  const d = deferred<ScenarioPackage>();
  const deps = fakeDeps({
    compileFn: (() => d.promise) as unknown as QuickstartDeps['compileFn'],
    pickHeaders: (id: string) => ({ 'Set-Cookie': `paracosm_scenario=${id}` }),
  });
  const start = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, start.res, { seedText: VALID_SEED }, deps);
  assert.equal(start.get().status, 202);
  assert.equal(start.get().headers['Set-Cookie'], undefined);
  const jobId = start.get().body.jobId;

  const pending = fakeRes();
  await handleCompileFromSeedStatus({} as IncomingMessage, pending.res, { jobId }, deps);
  assert.equal(pending.get().body.status, 'pending');
  assert.equal(pending.get().headers['Set-Cookie'], undefined);

  d.resolve(ASYNC_TEST_SCENARIO);
  await new Promise((r) => setTimeout(r, 0));
  const done = fakeRes();
  await handleCompileFromSeedStatus({} as IncomingMessage, done.res, { jobId }, deps);
  assert.equal(done.get().body.status, 'done');
  assert.equal(done.get().headers['Set-Cookie'], `paracosm_scenario=${ASYNC_TEST_SCENARIO.id}`);
  assert.equal(done.get().headers['Content-Type'], 'application/json');

  const hit = fakeRes();
  await handleCompileFromSeed({} as IncomingMessage, hit.res, { seedText: VALID_SEED }, deps);
  assert.equal(hit.get().status, 200);
  assert.equal(hit.get().headers['Set-Cookie'], `paracosm_scenario=${ASYNC_TEST_SCENARIO.id}`);
});

test('simulate-intervention: a twin stopped while its local model is checked opens no run, in a named scenario too', { timeout: 30_000 }, async () => {
  // Ollama's model list is held, so the stop lands during the check.
  let asked: () => void = () => {};
  const checking = new Promise<void>(resolve => { asked = resolve; });
  let answerList: () => void = () => {};
  const ollama = createServer((_req, res) => {
    answerList = () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }] })); };
    asked();
  });
  ollama.listen(0, '127.0.0.1');
  await once(ollama, 'listening');
  try {
    const leave = new AbortController();
    let done = 0;
    let opened = 0;
    const { res, get } = fakeRes();
    const request = handleSimulateIntervention({} as IncomingMessage, res, {
      subject: { id: 'subject-1', name: 'Maria Chen' },
      intervention: { id: 'glp1', name: 'Semaglutide', description: 'A 12-week semaglutide and lifestyle protocol.' },
      scenarioId: marsScenario.id,
      provider: 'ollama',
      model: 'qwen2.5:7b',
      baseUrl: `http://127.0.0.1:${(ollama.address() as { port: number }).port}`,
    }, fakeDeps({
      localModelRoutes: true,
      waitToOpen: () => ({ left: leave.signal, done: () => { done += 1; } }),
      openRun: () => { opened += 1; throw new Error('the stopped twin opened a run'); },
    }));
    await checking;
    leave.abort();
    answerList();
    await request;
    assert.equal(get().status, 409);
    assert.equal(get().body.code, 'run_left');
    assert.equal(opened, 0);
    assert.ok(done > 0, 'its note is let go');
  } finally {
    ollama.closeAllConnections();
    ollama.close();
  }
});

test('simulate-intervention opens a run of its own for the caller, in the scenario the run is in', async () => {
  // The server opens the run with its active_scenario event and reads the
  // run's nouns for /chat from the scenario handed over here. The key the
  // page minted names the run.
  const opened: Array<{ scenario: ScenarioPackage | undefined; runKey: string | undefined }> = [];
  const world = {
    scenario: ASYNC_TEST_SCENARIO,
    intervene: async () => ({ metadata: { runId: 'twin-1' } }),
  } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, {
    subject: { id: 'subject-1', name: 'Maria Chen' },
    intervention: { id: 'glp1', name: 'Semaglutide', description: 'A 12-week semaglutide and lifestyle protocol.' },
    runKey: 'page-key-1',
  }, fakeDeps({
    getDigitalTwinWorld: async () => world,
    openRun: (scenario: ScenarioPackage, runKey?: string) => {
      opened.push({ scenario, runKey });
      return { runKey: runKey ?? 'server-key', visitorId: 'visitor-1', broadcast: () => {}, finish: () => {} };
    },
  } as Partial<QuickstartDeps>));
  assert.equal(get().status, 200);
  assert.deepEqual(opened.map(o => [o.scenario?.id, o.runKey]), [[ASYNC_TEST_SCENARIO.id, 'page-key-1']]);
  assert.equal(get().body.runKey, 'page-key-1');
  assert.equal(get().body.visitorId, 'visitor-1');
});

/** A run handle that records what the route writes through it and whether it was finished. */
function recordingRun() {
  const frames: Array<{ event: string; data: unknown; actorId?: string }> = [];
  let finished = 0;
  return {
    frames,
    finished: () => finished,
    handle: {
      runKey: 'run-1',
      visitorId: 'visitor-1',
      broadcast: (event: string, data: unknown, actorId?: string) => { frames.push({ event, data, actorId }); },
      finish: () => { finished += 1; },
    },
  };
}

const twinBody = {
  subject: { id: 'subject-1', name: 'Maria Chen' },
  intervention: { id: 'glp1', name: 'Semaglutide', description: 'A 12-week semaglutide and lifestyle protocol.' },
};

test('simulate-intervention rejects a leader authorship model that is not a model id before opening a run', async () => {
  let opened = 0;
  let intervened = 0;
  const world = {
    scenario: ASYNC_TEST_SCENARIO,
    intervene: async () => { intervened += 1; return { metadata: { runId: 'twin-1' } }; },
  } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, {
    ...twinBody,
    leader: {
      name: 'Dr. Ada Lin',
      archetype: 'Clinician',
      hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 },
      aiAuthorship: { model: 'Written by hand, not by a model', fields: ['name'] },
    },
  }, fakeDeps({
    getDigitalTwinWorld: async () => world,
    openRun: () => { opened += 1; return recordingRun().handle; },
  } as Partial<QuickstartDeps>));
  assert.equal(get().status, 400);
  assert.equal(opened, 0);
  assert.equal(intervened, 0);
});

test("simulate-intervention writes the run's events through the run it opened and releases the run when the engine returns", async () => {
  const run = recordingRun();
  const world = {
    scenario: ASYNC_TEST_SCENARIO,
    intervene: async ({ onEvent }: { onEvent?: (e: unknown) => void }) => {
      onEvent?.({ type: 'turn_start', leader: 'Lead', data: { turn: 1 } });
      assert.equal(run.finished(), 0, 'the run holds its slot while the engine works');
      return { metadata: { runId: 'twin-1' } };
    },
  } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, twinBody, fakeDeps({
    getDigitalTwinWorld: async () => world,
    openRun: () => run.handle,
  } as Partial<QuickstartDeps>));
  assert.equal(get().status, 200);
  // The run's result goes on its stream before its end, with the artifact the answer carries.
  assert.deepEqual(run.frames.map(f => f.event), ['status', 'sim', 'result', 'complete']);
  assert.equal(run.frames[1].actorId, 'Lead');
  assert.deepEqual((run.frames[2].data as { artifact?: unknown }).artifact, { metadata: { runId: 'twin-1' } });
  assert.deepEqual(get().body.artifact, { metadata: { runId: 'twin-1' } });
  assert.equal(run.finished(), 1);
});

test('simulate-intervention releases the run when the engine throws', async () => {
  const run = recordingRun();
  const world = {
    scenario: ASYNC_TEST_SCENARIO,
    intervene: async () => { throw new Error('the engine stopped'); },
  } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, twinBody, fakeDeps({
    getDigitalTwinWorld: async () => world,
    openRun: () => run.handle,
  } as Partial<QuickstartDeps>));
  assert.equal(get().status, 500);
  assert.deepEqual(run.frames.map(f => f.event), ['status', 'sim_error', 'complete']);
  assert.equal(run.finished(), 1);
});

test('simulate-intervention runs a subject with no change once, and a baseline of a first run it cannot read not at all', async () => {
  const run = recordingRun();
  const opened: unknown[][] = [];
  const played: Array<Record<string, unknown>> = [];
  const world = {
    scenario: ASYNC_TEST_SCENARIO,
    intervene: async () => { throw new Error('there is no change to test'); },
    simulate: async (options: Record<string, unknown>) => { played.push(options); return { metadata: { runId: 'plain-1' }, subject: twinBody.subject }; },
  } as unknown as WorldModel;
  const deps = fakeDeps({
    getDigitalTwinWorld: async () => world,
    openRun: (...args: unknown[]) => { opened.push(args); return run.handle; },
  } as Partial<QuickstartDeps>);
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, { subject: twinBody.subject }, deps);
  assert.equal(get().status, 200);
  assert.deepEqual(run.frames.map(f => f.event), ['status', 'result', 'complete']);
  assert.deepEqual([opened.length, played.length, run.finished()], [1, 1, 1]);
  assert.equal('intervention' in played[0], false);

  const refused = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, refused.res, { subject: twinBody.subject, baselineOf: 'saved-1' }, deps);
  assert.equal(refused.get().status, 404);
  assert.equal(refused.get().body.code, 'baseline_not_found');
  assert.deepEqual([opened.length, played.length], [1, 1], 'no run opened for it');
});

test('simulate-intervention answers 503 with the run cap when the server is running its most', async () => {
  const { RunCapacityError } = await import('../../src/server/live-runs.js');
  let intervened = false;
  const world = {
    scenario: ASYNC_TEST_SCENARIO,
    intervene: async () => { intervened = true; return { metadata: { runId: 'twin-1' } }; },
  } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, twinBody, fakeDeps({
    getDigitalTwinWorld: async () => world,
    openRun: () => { throw new RunCapacityError(2, 2); },
  } as Partial<QuickstartDeps>));
  assert.equal(get().status, 503);
  assert.equal(get().headers['Retry-After'], '180');
  assert.deepEqual(get().body, {
    error: 'The server is running 2 simulations right now, the most it runs at once. Try again in a few minutes.',
    runsInFlight: 2,
    maxRuns: 2,
  });
  assert.equal(intervened, false);
});


test('a digital-twin run asks the engine to write no output file', async () => {
  let options: Record<string, unknown> | undefined;
  const world = {
    scenario: ASYNC_TEST_SCENARIO,
    intervene: async (opts: Record<string, unknown>) => {
      options = opts;
      return { metadata: { runId: 'twin-output' }, scenarioExtensions: { outputPath: '/tmp/twin-output.json' } };
    },
  } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, twinBody, fakeDeps({
    getDigitalTwinWorld: async () => world,
  }));
  assert.equal(get().status, 200);
  assert.equal(options?.writeOutputFile, false);
  assert.equal(get().body.artifact.scenarioExtensions?.outputPath, undefined);
});

test('a digital-twin answer omits outputPath without changing the engine artifact', async () => {
  const artifact = {
    metadata: { runId: 'twin-answer' },
    scenarioExtensions: { outputPath: '/tmp/twin-answer.json', label: 'kept' },
  };
  const world = { scenario: ASYNC_TEST_SCENARIO, intervene: async () => artifact } as unknown as WorldModel;
  const { res, get } = fakeRes();
  await handleSimulateIntervention({} as IncomingMessage, res, twinBody, fakeDeps({
    getDigitalTwinWorld: async () => world,
  }));
  assert.equal(get().status, 200);
  assert.deepEqual(get().body.artifact.scenarioExtensions, { label: 'kept' });
  assert.equal(artifact.scenarioExtensions.outputPath, '/tmp/twin-answer.json');
});

test('Digital Twin sends filled orders or the default evaluator orders to the commander', async () => {
  const key = 'openai-for-twin-orders-test';
  const restore = setHostKeys({ OPENAI_API_KEY: key });
  const route = '/api/quickstart/simulate-intervention';
  const body = { ...twinBody, options: { maxTurns: 1 } };
  const { instructions: _instructions, ...leader } = marsScenario.presets[0].leaders[0];
  const mira = { ...leader, name: 'Mira', archetype: 'The Surveyor' };
  const closing = 'Your HEXACO profile drives your leadership style.';
  const ariaOrders = 'You are Aria Chen, "The Visionary." Bets on bold experiments. Tolerates ambiguity. Casts a wide pattern net. You stay flat when others panic. You look for what this moment makes possible. You say it out loud rather than sit with it. ' + closing;
  const cases = [
    { leader, expected: ariaOrders },
    { leader: { ...leader, instructions: ' \t\n\u00a0' }, expected: ariaOrders },
    {
      leader: { ...mira, description: 'Check the stores.' },
      expected: 'You are Mira, "The Surveyor." Check the stores. You stay flat when others panic. You look for what this moment makes possible. You say it out loud rather than sit with it. ' + closing,
    },
    {
      leader: undefined,
      expected: 'You are Cautious Methodical Evaluator, "The Methodical Evaluator." Compare the proposed change with the starting conditions. Record uncertainty before drawing a conclusion. ' + closing,
    },
  ];
  try {
    await withVisitors(async api => {
      for (const { leader: input, expected } of cases) {
        await withProviderWire(async calls => {
          const response = await api.cookied().post(route, { ...body, leader: input });
          assert.equal(response.status, 200);
          await response.json();
          const boot = modelCalls(calls).filter(call =>
            call.lastUser.includes('You receive department reports and make strategic decisions'));
          assert.ok(boot.some(call => call.system.includes(GENERAL_AUDIENCE_GUIDANCE + '\n\n' + expected)),
            'the expected orders reached the commander system message');
        }, call => call.text.includes('You must promote') ? '{}' : undefined);
      }

      await withProviderWire(async calls => {
        const response = await api.cookied().post(route, { ...body, leader: { ...leader, instructions: 'a'.repeat(401) } });
        assert.equal(response.status, 400);
        assert.equal(modelCalls(calls).length, 0);
      });
    }, {
      env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: key },
      extra: { getDigitalTwinWorld: async () => WorldModel.fromScenario(marsScenario) },
    });
  } finally {
    restore();
  }
});

/** The line only the commander's decision prompt carries (its options block). */
const DECISION_PROMPT_MARK = 'You MUST include "selectedOptionId"';

test("a Digital Twin run sends the visitor's subject and intervention to the actor and the departments", async () => {
  const key = 'openai-for-twin-inputs-test';
  const restore = setHostKeys({ OPENAI_API_KEY: key });
  const route = '/api/quickstart/simulate-intervention';
  // The world the hosted tab runs: the T2D clinic, compiled with no model,
  // so turn 1 and turn 2 are its milestones and the run asks no director.
  const t2d = await compileScenario(
    JSON.parse(readFileSync(new URL('../../scenarios/t2d-glp1-protocol.json', import.meta.url), 'utf-8')),
    { cache: false, generateText: async () => 'not a hook' },
  ) as ScenarioPackage;
  const subject = { id: 'patient-1', name: 'Maria Chen', profile: { age: 52, a1c: 7.8 } };
  const intervention = {
    id: 'glp1', name: 'Semaglutide', description: 'A 12-week semaglutide and lifestyle protocol.',
    duration: { value: 12, unit: 'weeks' }, adherenceProfile: { expected: 0.8, risks: ['nausea'] },
  };
  const other = { ...intervention, description: 'A 24-week tirzepatide protocol with a dietitian.' };
  try {
    await withVisitors(async api => {
      // Every call is answered, so the run sends every prompt: a promotions
      // call that failed at the provider would end the run.
      const post = (change?: typeof intervention) => withProviderWire(async calls => {
        const response = await api.cookied().post(route, { subject, intervention: change, options: { maxTurns: 2, seed: 11, costPreset: 'economy' } });
        assert.equal(response.status, 200);
        const answer = await response.json() as { artifact: { subject?: unknown; intervention?: unknown; scenarioExtensions?: { declaredMetricKeys?: unknown } } };
        return { answer, calls: modelCalls(calls) };
      }, () => '{}');
      const first = await post(intervention);
      const second = await post(other);
      const baseline = await post();

      const turnOneDecision = (calls: typeof first.calls) => calls.find(c => c.lastUser.includes(DECISION_PROMPT_MARK) && /^TURN 1,/m.test(c.lastUser))?.lastUser;
      const decision = turnOneDecision(first.calls);
      assert.ok(decision, "the run sends turn 1's decision prompt");
      for (const text of [subject.name, intervention.name, intervention.description]) {
        assert.ok(decision.includes(text), `turn 1's decision prompt names ${JSON.stringify(text)}`);
      }
      const departments = first.calls.filter(c => c.system.includes('forge_tool('));
      assert.ok(departments.some(c => [subject.name, intervention.name, intervention.description].every(t => c.system.includes(t))),
        "a department's system text names the subject and the intervention");

      const otherDecision = turnOneDecision(second.calls);
      assert.ok(otherDecision?.includes(other.description), "the second run's decision prompt names its own intervention");
      assert.notEqual(otherDecision, decision, 'a different intervention sends a different decision prompt');
      const commanderSystem = (calls: typeof first.calls) => calls.find(c => c.lastUser.includes('You receive department reports and make strategic decisions'))?.system;
      assert.ok(commanderSystem(first.calls));
      assert.equal(commanderSystem(second.calls), commanderSystem(first.calls), "the commander's system text is the same in both runs");

      assert.deepEqual(first.answer.artifact.subject, subject);
      assert.deepEqual(first.answer.artifact.intervention, intervention);

      // The same request with no change: its prompts name the subject and say no change is under test, and its result
      // records the subject alone, with the figures its own view draws by.
      const plain = turnOneDecision(baseline.calls);
      assert.ok(plain?.includes(subject.name) && plain.includes("this run is the subject's baseline"), plain);
      for (const { system, lastUser } of baseline.calls) {
        assert.equal(`${system}\n${lastUser}`.includes(intervention.description), false, 'no prompt of it names the change');
      }
      assert.equal(commanderSystem(baseline.calls), commanderSystem(first.calls), 'both runs open alike');
      assert.deepEqual(baseline.answer.artifact.subject, subject);
      assert.equal(baseline.answer.artifact.intervention, undefined);
      assert.deepEqual(baseline.answer.artifact.scenarioExtensions?.declaredMetricKeys, first.answer.artifact.scenarioExtensions?.declaredMetricKeys);
      assert.ok(Array.isArray(baseline.answer.artifact.scenarioExtensions?.declaredMetricKeys));
    }, {
      env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: key },
      extra: { getDigitalTwinWorld: async () => WorldModel.fromScenario(t2d) },
    });
  } finally {
    restore();
  }
});

test('readable compile identity preserves case-sensitive URL paths and the selected model', async () => {
  _resetCompileJobsForTest();
  const jobs: string[] = [];
  const seed = { seedText: VALID_SEED, readBeforeLoad: true };
  try {
    for (const [sourceUrl, model] of [
      ['https://example.com/Report', 'model-a'],
      ['https://example.com/report', 'model-a'],
      ['https://example.com/report', 'model-b'],
    ]) {
      const response = fakeRes();
      await handleCompileFromSeed({} as IncomingMessage, response.res, { ...seed, sourceUrl }, fakeDeps({
        compileVisitor: 'fixture-visitor',
        defaultModel: model,
        compileFn: () => new Promise(() => {}),
      }));
      assert.equal(response.get().status, 202);
      jobs.push(response.get().body.jobId);
    }
    assert.equal(new Set(jobs).size, 3);
  } finally {
    _resetCompileJobsForTest();
  }
});

test('a legacy cache hit can reuse the public scenario across visitors', async () => {
  _resetCompileJobsForTest();
  try {
    const d = deferred<ScenarioPackage>();
    const compileFn = () => d.promise;
    const owner = fakeDeps({ compileFn, compileVisitor: 'fixture-visitor-a' });
    const nextVisitor = fakeDeps({ compileFn, compileVisitor: 'fixture-visitor-b' });
    const req = {} as IncomingMessage;
    const seed = { seedText: VALID_SEED };
    const first = fakeRes();
    await handleCompileFromSeed(req, first.res, seed, owner);
    assert.equal(first.get().status, 202);
    d.resolve(ASYNC_TEST_SCENARIO);
    await new Promise(resolve => setTimeout(resolve, 0));

    const hit = fakeRes();
    await handleCompileFromSeed(req, hit.res, seed, nextVisitor);
    assert.equal(hit.get().status, 200);
    assert.equal(hit.get().body.jobId, first.get().body.jobId);
    assert.equal(hit.get().body.scenarioId, ASYNC_TEST_SCENARIO.id);

    const readable = fakeRes();
    await handleCompileFromSeed(req, readable.res, { ...seed, readBeforeLoad: true }, nextVisitor);
    assert.equal(readable.get().status, 202);
    assert.notEqual(readable.get().body.jobId, first.get().body.jobId);
  } finally {
    _resetCompileJobsForTest();
  }
});

test('readable compile trace stays available while a fifth job is refused', async () => {
  _resetCompileJobsForTest();
  try {
    const req = {} as IncomingMessage;
    const deps = fakeDeps({
      compileVisitor: 'fixture-visitor',
      compileFn: async (_seed, options) => {
        options?.onProgress?.('draft', 'generating');
        return new Promise(() => {});
      },
    });
    const starts = await Promise.all(Array.from({ length: 5 }, async (_, i) => {
      const result = fakeRes();
      await handleCompileFromSeed(req, result.res, { readBeforeLoad: true, seedText: VALID_SEED + i }, deps);
      return result.get();
    }));
    assert.deepEqual(starts.map(start => start.status), [202, 202, 202, 202, 503]);
    const data = { jobId: starts[3].body.jobId, readBeforeLoad: true };
    const poll = fakeRes();
    await handleCompileFromSeedStatus(req, poll.res, data, deps);
    assert.equal(poll.get().body.status, 'pending');
    assert.deepEqual(poll.get().body.steps, [{ sequence: 1, step: 'draft', status: 'generating' }]);
    assert.deepEqual(poll.get().body.milestones, []);
  } finally {
    _resetCompileJobsForTest();
  }
});

test('a compile that finishes near its deadline keeps its scenario while grounding runs', async t => {
  _resetCompileJobsForTest();
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  try {
    const compiled = deferred<ScenarioPackage>();
    const searched = deferred<void>();
    let release = () => {};
    const grounding = new Promise<void>(resolve => { release = resolve; });
    const deps = fakeDeps({
      compileVisitor: 'fixture-visitor',
      compileFn: () => compiled.promise,
      groundingOptions: {
        serperApiKey: 'fixture-serper',
        search: async () => { searched.resolve(); await grounding; return []; },
      },
    });
    const req = {} as IncomingMessage;
    const start = fakeRes();
    await handleCompileFromSeed(req, start.res, { seedText: VALID_SEED, readBeforeLoad: true, ground: true }, deps);
    assert.equal(start.get().status, 202);
    const poll = { jobId: start.get().body.jobId, readBeforeLoad: true };

    // The compile itself ends a minute before its ten minutes are up.
    now += 9 * 60 * 1000;
    compiled.resolve(ASYNC_TEST_SCENARIO);
    await searched.promise;
    // Grounding runs past the compile's ten minutes.
    now += 2 * 60 * 1000;
    const during = fakeRes();
    await handleCompileFromSeedStatus(req, during.res, poll, deps);
    assert.equal(during.get().body.status, 'pending');
    release();
    await new Promise(resolve => setTimeout(resolve, 0));
    await new Promise(resolve => setTimeout(resolve, 0));

    const after = fakeRes();
    await handleCompileFromSeedStatus(req, after.res, poll, deps);
    assert.equal(after.get().body.status, 'done');
    assert.equal(after.get().body.scenarioId, ASYNC_TEST_SCENARIO.id);
  } finally {
    _resetCompileJobsForTest();
  }
});

test('a brief on a model on this machine stays pending for 12 hours, not 10 minutes, compiles on the model it names and never says it searches', async t => {
  _resetCompileJobsForTest();
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  try {
    const compiled = deferred<ScenarioPackage>();
    const asked: Array<Record<string, unknown>> = [];
    const deps = fakeDeps({
      compileVisitor: 'fixture-visitor',
      localModelRoutes: true,
      compileFn: (_seed, options) => { asked.push(options as Record<string, unknown>); return compiled.promise; },
    });
    const req = {} as IncomingMessage;
    const start = fakeRes();
    await handleCompileFromSeed(req, start.res, {
      seedText: VALID_SEED, readBeforeLoad: true, ground: true, provider: 'ollama', model: 'qwen2.5:7b',
    }, deps);
    assert.equal(start.get().status, 202);
    const poll = { jobId: start.get().body.jobId, readBeforeLoad: true };
    const read = async () => {
      const answer = fakeRes();
      await handleCompileFromSeedStatus(req, answer.res, poll, deps);
      return answer.get().body;
    };

    now += 11 * 60 * 60 * 1000;
    assert.equal((await read()).status, 'pending', 'eleven hours in, the compile goes on');
    assert.deepEqual((await read()).steps.filter((s: { step: string }) => s.step === 'grounding').map((s: { status: string }) => s.status), ['skipped']);
    assert.deepEqual(
      asked.map(({ draftProvider, draftModel, provider, model }) => ({ draftProvider, draftModel, provider, model })),
      [{ draftProvider: 'ollama', draftModel: 'qwen2.5:7b', provider: 'ollama', model: 'qwen2.5:7b' }],
      'the draft and the hooks after it run on the model the request names',
    );
    compiled.resolve(ASYNC_TEST_SCENARIO);
    await new Promise(resolve => setTimeout(resolve, 0));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal((await read()).status, 'done');
    // Finished, it is kept for as long as the page picks it up: 12 hours from its start.
    now += 50 * 60 * 1000;
    assert.equal((await read()).status, 'done', 'fifty minutes after it finished, eleven hours and fifty minutes after it started');
    now += 11 * 60 * 1000;
    const gone = fakeRes();
    await handleCompileFromSeedStatus(req, gone.res, poll, deps);
    assert.equal(gone.get().status, 404, 'after 12 hours it is gone');

    // A second brief whose compile does not end: past 12 hours it ends, and
    // holds no place among the compiles the server runs at once.
    const stuck = fakeRes();
    await handleCompileFromSeed(req, stuck.res, { seedText: `${VALID_SEED} Again.`, readBeforeLoad: true, provider: 'ollama', model: 'qwen2.5:7b' }, {
      ...deps, compileFn: () => new Promise(() => {}),
    });
    const stuckPoll = { jobId: stuck.get().body.jobId, readBeforeLoad: true };
    const readStuck = async () => {
      const answer = fakeRes();
      await handleCompileFromSeedStatus(req, answer.res, stuckPoll, deps);
      return answer.get().body;
    };
    assert.deepEqual(
      (await readStuck()).steps.map((s: { step: string; status: string }) => [s.step, s.status]),
      [['grounding', 'skipped']],
      'a brief sent without `ground` says too that it searches nothing: a request with `ground` joins the same job',
    );
    now += 12 * 60 * 60 * 1000 + 1;
    const ended = await readStuck();
    assert.deepEqual({ status: ended.status, error: ended.error }, { status: 'error', error: 'The compile did not finish in 12 hours. Try again.' });
  } finally {
    _resetCompileJobsForTest();
  }
});
