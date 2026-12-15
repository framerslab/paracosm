/**
 * The Digital twin tab on a dashboard on this computer runs where Settings
 * says, and nothing goes to a hosted provider until a person picks one.
 *
 * Every test holds an OpenAI key in the environment, so a hosted call would
 * be billed, and counts each one: the provider wire
 * (tests/cli/helpers/provider-wire.ts) answers OpenAI in the model's place
 * and records the request, and the offline guard
 * (tests/runtime/helpers/offline-guard.ts) refuses every other connection
 * but the ones to the test's own server and the stub Ollama. The compile
 * and the run are the real ones.
 *
 * - The server compiles nothing at its start: the twin's scenario is
 *   compiled by the first run that needs it, on that run's provider, model
 *   and address, and each provider and model keeps a world of its own.
 * - A run that names Ollama makes every model call there, on the model it
 *   names, and so does a chat with its people, after a restart too.
 * - The answer of a run on Ollama starts before its scenario is compiled,
 *   so no client gives up waiting for its first byte.
 * - Ollama stopped, or without the model, is a 503 that says what to do; no
 *   run opens.
 * - Stopping a run on Ollama ends the request it waits on.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChatAgentOptions, ColonistMemoryEntry, ColonistProfile } from '../../src/runtime/agents/chat-agents.js';
import { installOfflineGuard } from '../runtime/helpers/offline-guard.js';
import type { StubRequest } from '../runtime/helpers/stub-openai-transport.js';
import { startStubOllama, type OllamaExchange, type StubOllama } from '../runtime/helpers/stub-ollama-server.js';
import { newStepLog, stepReply } from '../runtime/helpers/stub-ollama-steps.js';
import { describeCalls, modelCalls, setHostKeys, withProviderWire, type WireCall } from './helpers/provider-wire.js';
import { readReplay, startServer, waitFor, type RunServer } from './helpers/run-server.js';

const MODEL = 'qwen2.5:7b';
const TWIN = '/api/quickstart/simulate-intervention';

const TWIN_SCENARIO = JSON.parse(readFileSync(new URL('../../scenarios/t2d-glp1-protocol.json', import.meta.url), 'utf-8')) as { labels: { name: string } };

const TWIN_BODY = {
  subject: { id: 'patient-maria-2026', name: 'Maria Chen' },
  intervention: { id: 'glp1-12wk-protocol', name: 'Semaglutide', description: 'A 12-week semaglutide and lifestyle protocol.' },
  options: { maxTurns: 1, seed: 11, costPreset: 'economy' },
};

/** A request a compile makes: every compile prompt's first line starts so. */
const isCompile = (request: { system: string; text: string }): boolean => /You are generating (?:a |milestone |system )/.test(`${request.system}\n${request.text}`);

/** The model calls a stub Ollama received. */
const chats = (stub: StubOllama): OllamaExchange[] => stub.seen.filter(request => request.path === '/api/chat');

/** A chat agent factory that records what each agent was given and answers without a model. */
function recordingChatAgents() {
  const calls: ChatAgentOptions[] = [];
  const chatAgent = async (profile: ColonistProfile, _memories: ColonistMemoryEntry[], opts: ChatAgentOptions) => {
    calls.push(opts);
    return { isNew: true, model: String(opts.model ?? 'stub'), session: { send: async () => ({ text: `Stub answer from ${profile.name}.`, usage: {} }) } };
  };
  return { calls, chatAgent };
}

interface LocalTwin {
  api: RunServer;
  stub: StubOllama;
  /** The fields that put a request on the stub Ollama, as Settings' choice is posted. */
  onOllama: { provider: 'ollama'; model: string; baseUrl: string };
  /** Every model call sent to a hosted provider. */
  hosted: () => WireCall[];
  /** Every request refused because it went to neither this machine nor a model provider. */
  blocked: () => string[];
  chatCalls: ChatAgentOptions[];
  /** Closes the server and starts another on the same files. */
  restart: (env?: Record<string, string>) => Promise<RunServer>;
}

/**
 * Runs `body` against a dashboard on this computer that compiles the twin's
 * scenario itself. The scenario carries a name of its own, so no compile is
 * read from the disk cache of another test.
 */
async function localTwin(
  body: (twin: LocalTwin) => Promise<void>,
  options: { models?: string[]; beforeReply?: (request: OllamaExchange) => Promise<void> | void } = {},
): Promise<void> {
  const scenarioDir = mkdtempSync(join(tmpdir(), 'paracosm-local-twin-'));
  const appDir = mkdtempSync(join(tmpdir(), 'paracosm-local-twin-app-'));
  writeFileSync(
    join(scenarioDir, 't2d-glp1-protocol.json'),
    JSON.stringify({ ...TWIN_SCENARIO, labels: { ...TWIN_SCENARIO.labels, name: `${TWIN_SCENARIO.labels.name} ${randomUUID()}` } }),
  );
  const restoreKeys = setHostKeys({ OPENAI_API_KEY: 'sk-not-a-real-key-for-a-test' });
  const reply = (request: StubRequest): string => stepReply(request, newStepLog());
  const stub = await startStubOllama({ models: options.models ?? [MODEL], reply, beforeReply: options.beforeReply });
  const agents = recordingChatAgents();
  const start = (env: Record<string, string> = {}) => startServer({
    appDir, scenarioDir, env, extra: { getDigitalTwinWorld: undefined, chatAgent: agents.chatAgent },
  });
  const asStub = (call: WireCall): StubRequest => ({
    url: call.url, path: call.path, model: call.model ?? '', system: call.system, lastUser: call.lastUser, text: call.text, body: {},
  });
  // The guard reads this list on each connection, so a restarted server adds its port.
  const ports = [stub.port];
  const guard = installOfflineGuard(ports);
  const open = async (env?: Record<string, string>): Promise<RunServer> => {
    const api = await start(env);
    ports.push(Number(new URL(api.base).port));
    return api;
  };
  try {
    await withProviderWire(async wire => {
      let api = await open();
      try {
        await body({
          api,
          stub,
          onOllama: { provider: 'ollama', model: MODEL, baseUrl: stub.url },
          hosted: () => modelCalls(wire),
          blocked: () => [...guard.blocked, ...wire.filter(call => call.provider === 'other').map(call => call.url)],
          chatCalls: agents.calls,
          restart: async env => {
            await api.close();
            api = await open(env);
            return api;
          },
        });
      } finally {
        await api.close();
      }
    }, call => reply(asStub(call)));
  } finally {
    guard.restore();
    await stub.close();
    restoreKeys();
    rmSync(scenarioDir, { recursive: true, force: true });
    rmSync(appDir, { recursive: true, force: true });
  }
}

/** A person the twin's run lists: the one a chat asks for. */
async function aPersonOf(visitor: Parameters<typeof readReplay>[0]): Promise<string> {
  for (const frame of await readReplay(visitor)) {
    const data = frame.data as { type?: string; data?: { reactions?: Array<{ agentId?: string }> } };
    const id = data.type === 'agent_reactions' ? data.data?.reactions?.[0]?.agentId : undefined;
    if (id) return id;
  }
  throw new Error('no person reacted in the twin run');
}

test('a twin run on Ollama compiles its scenario and runs there, and its chat stays there after a restart too', async () => {
  await localTwin(async ({ api, stub, onOllama, hosted, blocked, chatCalls, restart }) => {
    assert.deepEqual(hosted(), [], 'the server called no hosted provider at its start');
    const visitor = api.cookied();
    const answer = await visitor.post(TWIN, { ...TWIN_BODY, ...onOllama, apiKey: 'sk-visitor-not-real' });
    assert.equal(answer.status, 200, await answer.clone().text());
    const { artifact, error } = await answer.json() as { artifact?: { cost?: { totalUSD?: number } }; error?: string };
    assert.ok(artifact, `the run answered its artifact: ${error}`);
    assert.equal(artifact.cost?.totalUSD, 0, 'a run on a local model costs nothing');

    assert.ok(chats(stub).some(isCompile), 'the scenario was compiled on Ollama');
    assert.ok(chats(stub).some(request => !isCompile(request)), 'and the run made its calls there');
    assert.deepEqual([...new Set(chats(stub).map(request => request.model))], [MODEL], 'every role ran on the model named');

    const agentId = await aPersonOf(visitor);
    const said = await visitor.post('/chat', { agentId, message: 'How are the numbers?', apiKey: 'sk-visitor-not-real' });
    assert.equal(said.status, 200, await said.clone().text());
    const { provider, model, baseUrl, apiKey, stayOnProvider } = chatCalls[0];
    assert.deepEqual({ provider, model, baseUrl, apiKey, stayOnProvider }, { provider: 'ollama', model: MODEL, baseUrl: onOllama.baseUrl, apiKey: undefined, stayOnProvider: true });

    // Read back after a restart, the run holds no address: the chat goes to the server's own when it is the one the run used.
    const again = (await restart({ OLLAMA_BASE_URL: stub.url })).visitor(Object.fromEntries(visitor.cookies));
    const later = await again.post('/chat', { agentId, message: 'And now?' });
    assert.equal(later.status, 200, await later.clone().text());
    assert.equal(chatCalls[1].provider, 'ollama');
    assert.equal(chatCalls[1].baseUrl, stub.url);

    const elsewhere = (await restart({ OLLAMA_BASE_URL: 'http://localhost:11435' })).visitor(Object.fromEntries(visitor.cookies));
    const refused = await elsewhere.post('/chat', { agentId, message: 'And here?' });
    assert.equal(refused.status, 400);
    assert.equal((await refused.json() as { code?: string }).code, 'run_address_differs');
    assert.equal(chatCalls.length, 2, 'the refused chat made no agent');

    assert.deepEqual(describeCalls(hosted()), '', 'no model call went to a hosted provider');
    assert.deepEqual(blocked(), [], 'nothing else left the machine');
  });
});

test('the twin’s scenario is compiled by the first run that needs it, on the provider that run names, and each provider keeps its own', async () => {
  await localTwin(async ({ api, stub, onOllama, hosted }) => {
    const visitor = api.cookied();
    // A person who keeps Settings on OpenAI picks it: the run and its compile go there.
    await (await visitor.post(TWIN, TWIN_BODY)).text();
    const onOpenAi = hosted();
    assert.ok(onOpenAi.some(isCompile), 'the first run on OpenAI compiled the scenario there');
    assert.deepEqual(chats(stub), [], 'and nothing on Ollama');

    const compiledOnOllama: number[] = [];
    for (const run of ['first', 'second']) {
      const answer = await visitor.post(TWIN, { ...TWIN_BODY, ...onOllama });
      assert.ok((await answer.json() as { artifact?: unknown }).artifact, `the ${run} run on Ollama ended`);
      compiledOnOllama.push(chats(stub).filter(isCompile).length);
    }
    assert.equal(hosted().length, onOpenAi.length, 'the runs on Ollama sent nothing to OpenAI');
    assert.ok(compiledOnOllama[0] > 0, 'Ollama compiled a world of its own');
    assert.equal(compiledOnOllama[1], compiledOnOllama[0], 'and the second run used the world the first left');
  });
});

test('a twin run answers with what to do when Ollama does not hold the model or is stopped, and no run opens', async () => {
  await localTwin(async ({ api, stub, onOllama, hosted }) => {
    const visitor = api.cookied();
    const missing = await visitor.post(TWIN, { ...TWIN_BODY, ...onOllama, model: 'llama3.1:8b' });
    assert.equal(missing.status, 503);
    assert.deepEqual(await missing.json(), { error: "Model llama3.1:8b isn't on this machine. Run `ollama pull llama3.1:8b`.", code: 'local_model_unavailable' });

    const stopped = await visitor.post(TWIN, { ...TWIN_BODY, ...onOllama, baseUrl: 'http://127.0.0.1:9' });
    assert.equal(stopped.status, 503);
    const refusal = await stopped.json() as { error: string; code: string };
    assert.equal(refusal.code, 'local_model_unavailable');
    assert.match(refusal.error, /^Can't reach Ollama at http:\/\/127\.0\.0\.1:9\./);

    assert.deepEqual(chats(stub), [], 'no prompt was sent');
    assert.deepEqual(hosted(), [], 'to a hosted provider either');
    assert.equal((await readReplay(visitor)).some(frame => frame.event === 'active_scenario'), false, 'no run opened');
  });
});

test('the answer of a twin run on Ollama starts while its scenario compiles, and a stop ends the request in flight', async () => {
  let hold: 'compile' | 'run' | null = 'compile';
  let letGo: () => void = () => {};
  const held = new Promise<void>(resolve => { letGo = resolve; });
  let waiting = 0;
  await localTwin(async ({ api, onOllama }) => {
    const visitor = api.cookied();
    const runKey = 'local-twin-to-stop';
    // `post` settles once the answer's head is in, with the compile still held.
    const answer = await visitor.post(TWIN, { ...TWIN_BODY, ...onOllama, runKey });
    assert.equal(answer.status, 200);
    hold = 'run';
    letGo();
    await waitFor(() => waiting > 0, 'a request of the run itself', 30_000);
    const stopped = await visitor.post('/clear', { runKey, stop: true });
    assert.equal(stopped.status, 200, await stopped.clone().text());
    // The held request is never answered, so only the stop can end the run.
    const ended = await Promise.race([answer.text(), new Promise<string>(resolve => setTimeout(resolve, 20_000, 'still running'))]);
    assert.notEqual(ended, 'still running', 'the stop ended the run');
    JSON.parse(ended);
  }, {
    beforeReply: request => {
      if (hold === 'compile') return held;
      if (hold === 'run' && !isCompile(request)) {
        waiting += 1;
        return new Promise<void>(() => {});
      }
      return undefined;
    },
  });
});

test('the hosted demo takes no model of a visitor’s machine for a twin run: an address is refused', async () => {
  const api = await startServer({ env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: '' }, extra: { getDigitalTwinWorld: async () => null } });
  try {
    const refused = await api.cookied().post(TWIN, { ...TWIN_BODY, provider: 'ollama', model: MODEL, baseUrl: 'http://10.0.0.5:11434' });
    assert.equal(refused.status, 400);
    assert.match(String((await refused.json() as { error?: string }).error), /takes no model address \(baseUrl\)/);
  } finally {
    await api.close();
    rmSync(api.appDir, { recursive: true, force: true });
  }
});
