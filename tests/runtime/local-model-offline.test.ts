/**
 * Paracosm runs on a model on this machine, with no network.
 *
 * A stub Ollama (tests/runtime/helpers/stub-ollama-server.ts) listens on a
 * loopback port, and the offline guard (tests/runtime/helpers/
 * offline-guard.ts) refuses every connection to any other host or port: the
 * global `fetch`, `http`/`https` requests and the sockets under them. Fake
 * OpenAI and Anthropic keys sit in the environment the whole time, so a
 * call that fell back to a hosted provider would try to leave and be
 * refused, and the refusal would fail the test.
 *
 * The real `compileScenario` compiles the deep-ocean station
 * (scenarios/submarine.json) with `provider: 'ollama'`, and the real
 * `runSimulation` runs the compiled scenario for two turns. The stub
 * answers every compile and turn step with JSON its check takes
 * (tests/runtime/helpers/stub-ollama-steps.ts): the hooks, the milestones,
 * the Event Director's instructions, the commander's opening, the
 * promotions, each department's report, each decision and each reaction
 * batch.
 *
 * Then: Ollama stopped, and a model that is not pulled. The compile, the
 * run and Quickstart on a compiled scenario (which writes its leaders
 * first) each stop before any model call with the message that says what
 * to do, and save no run.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScenario } from '../../src/engine/compiler/index.js';
import { createCompilerTelemetry } from '../../src/engine/compiler/telemetry.js';
import { runSimulation } from '../../src/runtime/orchestrator/index.js';
import { createParacosmClient } from '../../src/runtime/client.js';
import { WorldModel } from '../../src/runtime/world-model/index.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { RunArtifact } from '../../src/engine/schema/index.js';
import type { GenerateTextFn } from '../../src/engine/compiler/types.js';
import type { ScenarioPackage } from '../../src/engine/types.js';
import { installOfflineGuard, type OfflineGuard } from './helpers/offline-guard.js';
import { describeOllamaExchanges, startStubOllama, type StubOllama } from './helpers/stub-ollama-server.js';
import { FOUNDING_TITLE, LEGACY_TITLE, newStepLog, stepReply, type StepLog } from './helpers/stub-ollama-steps.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The model the run names, as Ollama tags it. */
const MODEL = 'qwen2.5:7b';

/** The deep-ocean station's scenario JSON, read afresh for each compile. */
function submarineJson(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(ROOT, 'scenarios/submarine.json'), 'utf-8'));
}

const DEPARTMENTS = (submarineJson().departments as Array<{ id: string }>).map(d => d.id);
/** The departments the run keeps active. */
const ACTIVE = DEPARTMENTS.slice(0, 2);

/** The leader of the run: every HEXACO trait at one half. */
const LEADER = {
  name: 'Rowan Hale',
  archetype: 'The Steward',
  unit: 'Station One',
  hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 },
  instructions: 'Lead the station through each turn and choose one option for every event.',
};

/** Fake hosted keys in the environment for the length of `run`, so a fallback to a hosted provider would try to leave. */
async function withHostedKeysInEnv<T>(run: () => Promise<T>): Promise<T> {
  const saved = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL };
  process.env.OPENAI_API_KEY = 'sk-not-a-real-key-for-a-test';
  process.env.ANTHROPIC_API_KEY = 'sk-ant-not-a-real-key-for-a-test';
  delete process.env.OLLAMA_BASE_URL;
  try {
    return await run();
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

/** The stub and the guard, started together and stopped however the test ends. */
async function offline<T>(models: readonly string[], run: (stub: StubOllama, guard: OfflineGuard, log: StepLog) => Promise<T>): Promise<T> {
  const log = newStepLog();
  const stub = await startStubOllama({ models, reply: request => stepReply(request, log) });
  const guard = installOfflineGuard([stub.port]);
  try {
    return await withHostedKeysInEnv(() => run(stub, guard, log));
  } finally {
    guard.restore();
    await stub.close();
  }
}

test('with provider ollama, a scenario compiles and runs two turns on the local model alone: every model request reaches the stub, nothing else leaves the machine, and the run costs 0', async () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'paracosm-ollama-run-'));
  try {
    await offline([MODEL, 'llama3.2:latest'], async (stub, guard, log) => {
      const telemetry = createCompilerTelemetry();
      let scenario: ScenarioPackage;
      try {
        scenario = await compileScenario(submarineJson(), {
          provider: 'ollama',
          model: MODEL,
          baseUrl: stub.url,
          cache: false,
          webSearch: false,
          telemetry,
        });
      } catch (err) {
        assert.fail(`the compile on the stub Ollama failed: ${err instanceof Error ? err.message : String(err)}\n${describeOllamaExchanges(stub.seen)}\nrefused: ${guard.blocked.join(', ')}`);
      }
      assert.deepEqual(telemetry.snapshot().fallbacks.map(f => f.hookName), [], 'no compile step fell back: the stub answered each with what its check takes');

      let artifact: RunArtifact;
      try {
        artifact = await runSimulation(LEADER as never, [], {
          scenario,
          provider: 'ollama',
          model: MODEL,
          baseUrl: stub.url,
          maxTurns: 2,
          seed: 950,
          initialPopulation: 20,
          activeDepartments: ACTIVE as never,
          captureSnapshots: true,
          liveSearch: false,
          outputDir,
        });
      } catch (err) {
        assert.fail(`the run on the stub Ollama failed: ${err instanceof Error ? err.message : String(err)}\n${describeOllamaExchanges(stub.seen)}\nrefused: ${guard.blocked.join(', ')}`);
      }

      assert.deepEqual(guard.blocked, [], 'no request tried to leave the machine: no hosted provider, no search, no telemetry');
      const chats = stub.seen.filter(e => e.path === '/api/chat');
      assert.ok(chats.length > 0, 'the compile and the run sent their model calls to the stub Ollama');
      assert.deepEqual(
        stub.seen.filter(e => e.status !== 200).map(e => `${e.status} ${e.method} ${e.path}`),
        [],
        `the stub served every request it received\n${describeOllamaExchanges(stub.seen)}`,
      );
      assert.deepEqual([...new Set(chats.map(e => e.model))], [MODEL], 'every model call named the model the run was given');
      assert.deepEqual(log.unrecognized, [], 'every model call was a compile or turn step the stub answers with schema-valid JSON');
      for (const kind of ['compile:milestones', 'compile:director', 'commander:opening', 'promotions', 'department', 'reactions']) {
        assert.ok(log.kinds.includes(kind), `the stub answered a ${kind} step (answered: ${[...new Set(log.kinds)].join(', ')})`);
      }
      assert.deepEqual(
        log.kinds.filter(k => k.startsWith('decision:')),
        [`decision:${FOUNDING_TITLE}`, `decision:${LEGACY_TITLE}`],
        'the commander decided the two milestones the compile wrote, one a turn',
      );

      assert.equal(artifact.cost?.totalUSD, 0, `a run on a local model costs nothing (read ${JSON.stringify(artifact.cost)})`);
      assert.ok((artifact.cost?.llmCalls ?? 0) > 0, 'the run counted its model calls');
      const saved = readdirSync(outputDir).filter(name => name.endsWith('.json'));
      assert.equal(saved.length, 1, 'the run saved its file');
      const savedArtifact = JSON.parse(readFileSync(join(outputDir, saved[0]), 'utf-8')) as RunArtifact;
      assert.equal(savedArtifact.metadata.runId, artifact.metadata.runId, 'the saved file is the run');
    });
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test('with Ollama stopped, the compile and the run each stop before any model call with the message that says how to start it, and no run is saved', async () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'paracosm-ollama-down-'));
  try {
    // Start a stub only to take a free port, then stop it: nothing listens there.
    const stopped = await startStubOllama({ models: [MODEL], reply: () => '{}' });
    await stopped.close();
    const guard = installOfflineGuard([stopped.port]);
    try {
      await withHostedKeysInEnv(async () => {
        const expected = `Can't reach Ollama at ${stopped.url}. Start it with \`ollama serve\`.`;
        await assert.rejects(
          compileScenario(submarineJson(), { provider: 'ollama', model: MODEL, baseUrl: stopped.url, cache: false, webSearch: false }),
          (err: Error) => { assert.equal(err.message, expected); return true; },
          'the compile stops with the message',
        );
        await assert.rejects(
          runSimulation(LEADER as never, [], {
            provider: 'ollama', model: MODEL, baseUrl: stopped.url,
            maxTurns: 2, seed: 950, initialPopulation: 20, outputDir,
          }),
          (err: Error) => { assert.equal(err.message, expected); return true; },
          'the run stops before turn 1 with the message',
        );
        // Quickstart on a compiled scenario writes its leaders first: it stops there, with the same message.
        await assert.rejects(
          WorldModel.fromScenario(marsScenario).quickstart({ actorCount: 2, provider: 'ollama', model: MODEL, baseUrl: stopped.url, maxTurns: 2 }),
          (err: Error) => { assert.equal(err.message, expected); return true; },
          'Quickstart stops before writing its leaders with the message',
        );
      });
      assert.deepEqual(guard.blocked, [], 'no request went to OpenAI, Anthropic or any other host');
    } finally {
      guard.restore();
    }
    assert.deepEqual(readdirSync(outputDir), [], 'no partial run is saved');
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test('with a model that is not pulled, the compile and the run each stop with the message that names the pull, before any model call', async () => {
  const outputDir = mkdtempSync(join(tmpdir(), 'paracosm-ollama-missing-'));
  try {
    await offline(['llama3.2:latest'], async (stub, guard) => {
      const expected = `Model ${MODEL} isn't on this machine. Run \`ollama pull ${MODEL}\`.`;
      await assert.rejects(
        compileScenario(submarineJson(), { provider: 'ollama', model: MODEL, baseUrl: stub.url, cache: false, webSearch: false }),
        (err: Error) => { assert.equal(err.message, expected); return true; },
      );
      await assert.rejects(
        runSimulation(LEADER as never, [], {
          provider: 'ollama', model: MODEL, baseUrl: stub.url,
          maxTurns: 2, seed: 950, initialPopulation: 20, outputDir,
        }),
        (err: Error) => { assert.equal(err.message, expected); return true; },
      );
      await assert.rejects(
        WorldModel.fromScenario(marsScenario).quickstart({ actorCount: 2, provider: 'ollama', model: MODEL, baseUrl: stub.url, maxTurns: 2 }),
        (err: Error) => { assert.equal(err.message, expected); return true; },
        'Quickstart on a compiled scenario stops before writing its leaders',
      );
      assert.deepEqual(stub.seen.filter(e => e.path === '/api/chat'), [], 'no model call was sent');
      assert.deepEqual(guard.blocked, [], 'no request left the machine');
    });
    assert.deepEqual(readdirSync(outputDir), [], 'no partial run is saved');
  } finally {
    rmSync(outputDir, { recursive: true, force: true });
  }
});

test('a model named without a tag is the one Ollama lists as :latest', async () => {
  await offline(['llama3.2:latest'], async (stub, guard) => {
    // The compile reaches its first model call, so the check passed.
    await compileScenario(submarineJson(), { provider: 'ollama', model: 'llama3.2', baseUrl: stub.url, cache: false, webSearch: false });
    assert.ok(stub.seen.some(e => e.path === '/api/chat' && e.model === 'llama3.2'), 'the compile called the model by the name it was given');
    assert.deepEqual(guard.blocked, []);
  });
});

test('a server at the address that answers, but not as Ollama does, stops the compile with the message that says so', async () => {
  // A login page in front of the address: something answers, and it is not Ollama.
  const server = createServer((_req, res) => {
    res.writeHead(401, { 'content-type': 'text/html' });
    res.end('<html><body>Sign in</body></html>');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const guard = installOfflineGuard([(server.address() as AddressInfo).port]);
  try {
    await withHostedKeysInEnv(async () => {
      await assert.rejects(
        compileScenario(submarineJson(), { provider: 'ollama', model: MODEL, baseUrl: url, cache: false, webSearch: false }),
        (err: Error) => {
          assert.equal(err.message, `The server at ${url} does not answer as Ollama does (GET /api/tags: HTTP 401). Check the address.`);
          return true;
        },
      );
    });
    assert.deepEqual(guard.blocked, []);
  } finally {
    guard.restore();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

test("a call's shared model covers the roles its client pins, so the local check asks for that model alone", async () => {
  await offline([MODEL], async (stub, guard) => {
    // The client pins a commander model the machine does not hold; the call names one it does.
    const client = createParacosmClient({ provider: 'ollama', models: { commander: 'llama3.2' } });
    const artifact = await client.runSimulation(LEADER as never, [], {
      model: MODEL,
      baseUrl: stub.url,
      maxTurns: 1,
      seed: 950,
      initialPopulation: 10,
      // Stopped before it starts: the run checks the machine, then makes no model call.
      signal: AbortSignal.abort(),
      writeOutputFile: false,
    });
    assert.ok(artifact, 'the run passed the check: every role is on the model the call named');
    assert.ok(stub.seen.some(e => e.path === '/api/tags'), 'the run checked the machine');
    assert.deepEqual(stub.seen.filter(e => e.path === '/api/chat'), [], 'a stopped run calls no model');
    assert.deepEqual(guard.blocked, []);
  });
});

test('a compile from a brief on Ollama sends none of its search queries out unless search is turned on', async () => {
  const BRIEF = 'A research station on a frozen moon loses its supply ship and must ration power, air and food through the long night. '.repeat(3);
  let briefsRead = 0;
  /**
   * Answers the brief's extraction with search queries, and every other call with nothing (its part
   * falls back). The compiler asks with a string for the brief and with `{ system, prompt }` for its parts.
   */
  const generateText: GenerateTextFn = async request => {
    const prompt = typeof request === 'string' ? request : request.prompt;
    if (!prompt.includes('Extract the following as JSON')) return '{}';
    briefsRead += 1;
    return JSON.stringify({ topics: ['rationing'], facts: [], searchQueries: ['ice moon station power rationing', 'closed loop life support'], crisisCategories: ['supply'] });
  };
  const searched: string[] = [];
  const seedSearch = {
    hasProviders: () => true,
    search: async (query: string) => { searched.push(query); return { results: [] }; },
  };
  const guard = installOfflineGuard([]);
  try {
    await compileScenario(submarineJson(), { provider: 'ollama', model: MODEL, cache: false, seedText: BRIEF, generateText, seedSearch });
    assert.equal(briefsRead, 1, 'the compile read the brief and was given search queries');
    assert.deepEqual(searched, [], "the brief's search queries stay on the machine");
    await compileScenario(submarineJson(), { provider: 'ollama', model: MODEL, cache: false, seedText: BRIEF, generateText, seedSearch, webSearch: true });
    assert.deepEqual(searched, ['ice moon station power rationing', 'closed loop life support'], 'turned on, the compile searches');
    assert.deepEqual(guard.blocked, [], 'no request left the machine');
  } finally {
    guard.restore();
  }
});
