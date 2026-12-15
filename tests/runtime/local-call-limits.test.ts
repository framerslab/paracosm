/**
 * A model on this machine gets the time it needs, and a stop does not wait
 * for it.
 *
 * AgentOS ends a request to Ollama after 60 seconds unless the call says
 * otherwise, and the time a request waits in Ollama's queue counts. These
 * tests run the real compiler and the real turn loop on a stub Ollama
 * (tests/runtime/helpers/stub-ollama-server.ts) and read, as each request
 * arrives, the limit its socket was given.
 *
 * - Every model request of a compile and a three-turn run carries the limit
 *   the caller named (`requestTimeoutMs`), else the one in
 *   `PARACOSM_REQUEST_TIMEOUT_MS`, else one hour.
 * - A compile sends its requests one at a time, and none after one fails.
 * - A stop while any step waits for the model ends the run at once: with
 *   the turns it finished, one `sim_aborted` event and no provider error,
 *   the last turn included.
 *   The same for a compile, which rejects with `CompileStoppedError`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileFromSeed } from '../../src/engine/compiler/compile-from-seed.js';
import { compileScenario } from '../../src/engine/compiler/index.js';
import { CompileStoppedError } from '../../src/engine/compiler/types.js';
import { LOCAL_REQUEST_TIMEOUT_MS, localCallLimits } from '../../src/engine/provider/providers.js';
import type { ScenarioPackage } from '../../src/engine/types.js';
import { runSimulation, type RunOptions } from '../../src/runtime/orchestrator/index.js';
import { run } from '../../src/api/run.js';
import { recordRequestTimeouts } from './helpers/request-timeouts.js';
import { startStubOllama, type OllamaExchange } from './helpers/stub-ollama-server.js';
import { newStepLog, stepReply } from './helpers/stub-ollama-steps.js';

const MODEL = 'qwen2.5:7b';

const submarine = (): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL('../../scenarios/submarine.json', import.meta.url), 'utf-8')) as Record<string, unknown>;
const ACTIVE = (submarine().departments as Array<{ id: string }>).slice(0, 2).map(d => d.id);

const LEADER = {
  name: 'Rowan Hale',
  archetype: 'The Steward',
  unit: 'Station One',
  hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 },
  instructions: 'Lead the station through each turn and choose one option for every event.',
};

/** The step a request asks for, as `stepReply` names it; an Event Director's turn is `director`. */
function stepOf(request: OllamaExchange): string {
  const log = newStepLog();
  stepReply(request, log);
  return log.kinds[0]?.replace(/:.*$/, kind => kind.startsWith(':opening') ? ':opening' : '') ?? 'director';
}

const compiledOn = (baseUrl: string): Promise<ScenarioPackage> =>
  compileScenario(submarine(), { provider: 'ollama', model: MODEL, baseUrl, cache: false });

const runOptions = (scenario: ScenarioPackage, baseUrl: string, more: Partial<RunOptions> = {}): RunOptions => ({
  scenario, provider: 'ollama', model: MODEL, baseUrl,
  maxTurns: 3, seed: 950, initialPopulation: 20, activeDepartments: ACTIVE as never,
  liveSearch: false, writeOutputFile: false, ...more,
});

/** `PARACOSM_REQUEST_TIMEOUT_MS` set to `value` for the length of `run`. */
async function withTimeoutVariable<T>(value: string | undefined, run: () => Promise<T>): Promise<T> {
  const before = process.env.PARACOSM_REQUEST_TIMEOUT_MS;
  if (value === undefined) delete process.env.PARACOSM_REQUEST_TIMEOUT_MS;
  else process.env.PARACOSM_REQUEST_TIMEOUT_MS = value;
  try {
    return await run();
  } finally {
    if (before === undefined) delete process.env.PARACOSM_REQUEST_TIMEOUT_MS;
    else process.env.PARACOSM_REQUEST_TIMEOUT_MS = before;
  }
}

test('a local call takes the limit the caller names, else the variable’s, else one hour; a hosted call takes none', () => {
  const signal = new AbortController().signal;
  assert.deepEqual(localCallLimits('ollama', {}, {}), { requestTimeout: LOCAL_REQUEST_TIMEOUT_MS });
  assert.equal(LOCAL_REQUEST_TIMEOUT_MS, 3_600_000);
  assert.deepEqual(localCallLimits('ollama', { signal }, { PARACOSM_REQUEST_TIMEOUT_MS: '90000' }), { requestTimeout: 90_000, abortSignal: signal });
  assert.deepEqual(localCallLimits('ollama', { requestTimeoutMs: 5_000 }, { PARACOSM_REQUEST_TIMEOUT_MS: '90000' }), { requestTimeout: 5_000 });
  for (const bad of ['', 'soon', '0', '-1', 'Infinity']) {
    assert.deepEqual(localCallLimits('ollama', {}, { PARACOSM_REQUEST_TIMEOUT_MS: bad }), { requestTimeout: LOCAL_REQUEST_TIMEOUT_MS }, `"${bad}" is no limit`);
  }
  assert.deepEqual(localCallLimits('ollama', { requestTimeoutMs: 1e12 }, {}), { requestTimeout: 2_147_483_647 }, 'no longer than a timer holds');
  for (const hosted of ['openai', 'anthropic', 'gemini']) {
    assert.equal(localCallLimits(hosted, { requestTimeoutMs: 5_000, signal }, { PARACOSM_REQUEST_TIMEOUT_MS: '90000' }), undefined, hosted);
  }
});

test('every model request of a compile and a run on Ollama carries the limit, and a compile sends them one at a time', async () => {
  const timeouts = recordRequestTimeouts();
  let limits: Array<{ step: string; ms: number | undefined }> = [];
  let open = 0;
  let mostOpen = 0;
  const stub = await startStubOllama({
    models: [MODEL],
    beforeReply: async request => {
      limits.push({ step: stepOf(request), ms: timeouts.of(request.fromPort) });
      open += 1;
      mostOpen = Math.max(mostOpen, open);
      await new Promise(resolve => setTimeout(resolve, 5));
      open -= 1;
    },
    reply: request => stepReply(request, newStepLog()),
  });
  try {
    await withTimeoutVariable(undefined, async () => {
      const scenario = await compiledOn(stub.url);
      assert.ok(limits.length >= 7, `the compile asked for its parts (${limits.length} requests)`);
      assert.deepEqual([...new Set(limits.map(l => l.ms))], [LOCAL_REQUEST_TIMEOUT_MS], `each compile request may take an hour: ${JSON.stringify(limits)}`);
      assert.equal(mostOpen, 1, 'and no two were open at once');

      limits = [];
      await runSimulation(LEADER as never, [], runOptions(scenario, stub.url, { requestTimeoutMs: 1_234_567 }));
      const steps = new Set(limits.map(l => l.step));
      for (const step of ['commander:opening', 'promotions', 'director', 'department', 'decision', 'reactions']) {
        assert.ok(steps.has(step), `the run asked for a ${step} (asked: ${[...steps].join(', ')})`);
      }
      assert.deepEqual(limits.filter(l => l.ms !== 1_234_567), [], 'each request of the run carries the limit its caller named');
    });
    limits = [];
    await withTimeoutVariable('2345678', () => compiledOn(stub.url));
    assert.deepEqual([...new Set(limits.map(l => l.ms))], [2_345_678], 'with no option, the variable sets it');
  } finally {
    await stub.close();
    timeouts.restore();
  }
});

test('a request over its limit fails the compile, and the parts still waiting are not sent', async () => {
  const stub = await startStubOllama({ models: [MODEL], beforeReply: () => new Promise(() => {}), reply: () => '{}' });
  try {
    await assert.rejects(
      compileScenario(submarine(), { provider: 'ollama', model: MODEL, baseUrl: stub.url, cache: false, requestTimeoutMs: 200 }),
      /timeout of 200ms exceeded/,
    );
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.equal(stub.seen.filter(e => e.path === '/api/chat').length, 1, 'the one request that failed is the only one sent');
  } finally {
    await stub.close();
  }
});

/** How long a stopped run or compile may take to end. The request it waited on is never answered. */
const PROMPT_MS = 5_000;

async function endsPromptly<T>(work: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} was still waiting after ${PROMPT_MS} ms`)), PROMPT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The stop tests' stub: it stops the run when a request of `held.step` arrives, and never answers that request. */
function stoppingStub(held: { step: string; stop: () => void }) {
  return startStubOllama({
    models: [MODEL],
    beforeReply: request => {
      if (stepOf(request) !== held.step) return;
      held.stop();
      return new Promise(() => {});
    },
    reply: request => stepReply(request, newStepLog()),
  });
}

/** Runs `turns` turns of `scenario`, stopped when `held.step` is asked for; answers the artifact and the run's events. */
async function stoppedRun(scenario: ScenarioPackage, baseUrl: string, held: { step: string; stop: () => void }, turns: number) {
  const controller = new AbortController();
  held.stop = () => controller.abort('stopped_by_user');
  const events: Array<{ type: string; data?: Record<string, unknown> }> = [];
  const artifact = await endsPromptly(
    runSimulation(LEADER as never, [], runOptions(scenario, baseUrl, {
      maxTurns: turns,
      signal: controller.signal,
      onEvent: event => { events.push(event as never); },
    })),
    `the run stopped at its ${held.step}`,
  );
  assert.ok(controller.signal.aborted, `the run reached its ${held.step}`);
  return { artifact, events, stops: events.filter(event => event.type === 'sim_aborted') };
}

test('a stop ends a run at once while any of its steps waits for the model', async t => {
  const held = { step: '', stop: () => {} };
  const stub = await stoppingStub(held);
  try {
    const scenario = await compiledOn(stub.url);
    for (const { step, completed } of [
      { step: 'commander:opening', completed: 0 },
      { step: 'promotions', completed: 0 },
      { step: 'department', completed: 0 },
      { step: 'decision', completed: 0 },
      { step: 'reactions', completed: 1 },
      { step: 'director', completed: 1 },
    ]) {
      await t.test(step, async () => {
        held.step = step;
        const { artifact, events, stops } = await stoppedRun(scenario, stub.url, held, 3);
        assert.equal(artifact.aborted, true, 'the run says it was stopped');
        assert.equal(stops.length, 1, 'one sim_aborted event');
        assert.equal(stops[0].data?.reason, 'stopped_by_user');
        assert.equal(stops[0].data?.completedTurns, completed);
        assert.deepEqual(events.filter(event => event.type === 'provider_error'), [], 'a stop is no provider error');
      });
    }
  } finally {
    held.step = '';
    await stub.close();
  }
});

test('a stop during the last turn ends the run as stopped, with the turns that finished', async t => {
  const held = { step: '', stop: () => {} };
  const stub = await stoppingStub(held);
  try {
    const scenario = await compiledOn(stub.url);
    // One turn, so the turn the stop finds is the last: the loop ends without
    // reaching the gate at the top of another turn.
    for (const { step, completed } of [{ step: 'decision', completed: 0 }, { step: 'reactions', completed: 1 }]) {
      await t.test(step, async () => {
        held.step = step;
        const { artifact, events, stops } = await stoppedRun(scenario, stub.url, held, 1);
        assert.equal(artifact.aborted, true, 'the run says it was stopped');
        assert.equal(stops.length, 1, 'one sim_aborted event');
        assert.equal(stops[0].data?.completedTurns, completed);
        assert.equal(events.filter(event => event.type === 'turn_done').length, completed, 'a turn_done for each turn it counts');
      });
    }
  } finally {
    held.step = '';
    await stub.close();
  }
});

test('a stop ends a compile at once, from a scenario and from a brief', async () => {
  let controller = new AbortController();
  const stub = await startStubOllama({
    models: [MODEL],
    beforeReply: () => { controller.abort(); return new Promise(() => {}); },
    reply: () => '{}',
  });
  const stopped = (err: unknown) => { assert.ok(err instanceof CompileStoppedError, String(err)); return true; };
  const routing = () => ({ provider: 'ollama', model: MODEL, baseUrl: stub.url, cache: false, signal: controller.signal });
  try {
    await assert.rejects(endsPromptly(compileScenario(submarine(), routing()), 'the compile'), stopped);
    controller = new AbortController();
    await assert.rejects(endsPromptly(compileFromSeed({ seedText: 'A station on a frozen moon rations its power. '.repeat(6) }, routing()), 'the brief’s draft'), stopped);
  } finally {
    await stub.close();
  }
});

test('run() passes its signal on: a stop ends the compile of a brief, and the leaders\u2019 call', async t => {
  for (const step of ['draft', 'leaders']) {
    await t.test(step, async () => {
      const controller = new AbortController();
      const cacheDir = mkdtempSync(join(tmpdir(), 'paracosm-run-stop-'));
      const stub = await startStubOllama({
        models: [MODEL],
        beforeReply: request => {
          const asks = /scenario architect/.test(request.system) ? 'draft' : /archetypal decision-maker/.test(request.system) ? 'leaders' : '';
          if (asks !== step) return;
          controller.abort('stopped_by_user');
          return new Promise(() => {});
        },
        // The draft and the brief's extraction from the compiler's fixtures; every other step as the stub writes it.
        reply: request => /scenario architect/.test(request.system)
          ? readFileSync(new URL('../fixtures/compiler/draft-orchard-with-tables.json', import.meta.url), 'utf-8')
          : /You are analyzing a document/.test(request.text)
            ? readFileSync(new URL('../fixtures/compiler/extraction-orchard.json', import.meta.url), 'utf-8')
            : stepReply(request, newStepLog()),
      });
      try {
        const started = run('A station on a frozen moon rations its power. '.repeat(6), {
          provider: 'ollama', model: MODEL, baseUrl: stub.url, maxTurns: 1, signal: controller.signal, cacheDir,
        });
        const outcome = await endsPromptly(started.then(() => 'it resolved', (err: unknown) => err), `run() stopped at its ${step}`);
        assert.ok(controller.signal.aborted, `run() reached its ${step}; it ended first with: ${outcome instanceof Error ? outcome.stack : String(outcome)}`);
        // A stopped compile rejects with CompileStoppedError; a stopped call to the model, as AgentOS ends one, with the stop's reason.
        assert.ok(step === 'draft' ? outcome instanceof CompileStoppedError : outcome === 'stopped_by_user', `run() rejects once stopped (it answered: ${String(outcome)})`);
      } finally {
        await stub.close();
        rmSync(cacheDir, { recursive: true, force: true });
      }
    });
  }
});
