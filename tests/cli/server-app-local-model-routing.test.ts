/**
 * The dashboard server routes a run on a model on this machine where its
 * caller and its parent ran, and refuses what would send a run elsewhere
 * without a word.
 *
 * - A fork of a parent whose file records a digest of its address runs only
 *   where the server's own address for the provider has the same digest;
 *   otherwise it is refused with 400 naming the variable to set.
 * - A fork of a run whose file records a provider other than OpenAI and
 *   Anthropic (`scenarioExtensions.modelRouting`) runs on that provider and
 *   the parent's own models, at the server's own address for it, whatever
 *   provider, models and address the request names (the last launch's).
 * - A server that is not a dashboard on this computer refuses a model
 *   address (`baseUrl`) in a /setup or /compile request with 400.
 * - /compile refuses a provider the installed AgentOS does not register
 *   with 400 naming it, before its stream opens.
 * - The hosted demo's /admin-config lists only OpenAI and Anthropic; a
 *   dashboard on this computer lists AgentOS's text providers, Ollama as
 *   one on this machine.
 *
 * - A run on Ollama records its provider, its role models and a digest of
 *   its address (never the address) in its first frame, and a character
 *   chat on a saved copy of it runs on that model at the server's own
 *   address for Ollama, with no key and no fallback, whatever keys the
 *   request and the server hold; a saved run whose address was another is
 *   refused with what to set, and no agent is made.
 *
 * Forks are recorded and never run (tests/cli/helpers/run-server.ts), and
 * the chat agent is a stub that records what it was given, so no model is
 * called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { atlasLab, heldRun, readReplay, settingsBody, waitFor, withVisitors } from './helpers/run-server.js';
import { addressDigest } from '../../src/engine/provider/providers.js';
import type { ChatAgentOptions, ColonistMemoryEntry, ColonistProfile } from '../../src/runtime/agents/chat-agents.js';

const PARENT_MODELS = { commander: 'qwen2.5:14b', departments: 'qwen2.5:14b', judge: 'qwen2.5:14b', director: 'qwen2.5:14b', agentReactions: 'qwen2.5:7b' };

/** A parent run of Atlas Lab that ran on `provider` (at `address`, recorded as its digest), with snapshots at turns 1 and 2. */
function parentOn(provider?: string, address?: string) {
  const scenarioId = atlasLab.id;
  return {
    metadata: {
      runId: 'parent-local',
      scenario: { id: scenarioId, name: 'Atlas Lab' },
      mode: 'turn-loop',
      startedAt: '2026-12-14T20:00:00.000Z',
    },
    provenance: { aiGenerated: true, generator: 'paracosm', models: PARENT_MODELS },
    scenarioExtensions: {
      ...(provider ? { modelRouting: { provider, ...(address ? { addressDigest: addressDigest(provider, address) } : {}) } } : {}),
      kernelSnapshotsPerTurn: [1, 2].map(turn => ({
        snapshotVersion: 1, scenarioId, turn, time: turn, state: {}, rngState: 0, startTime: 1, seed: 11,
      })),
    },
  };
}

function forkBody(parentProvider: string | undefined, request: Record<string, unknown>, parentAddress?: string) {
  return {
    actors: [atlasLab.presets[0].leaders[0]],
    turns: 6,
    seed: 11,
    captureSnapshots: true,
    scenarioId: atlasLab.id,
    forkFrom: { parentArtifact: parentOn(parentProvider, parentAddress), atTurn: 1 },
    ...request,
  };
}

test('a fork of a run on Ollama runs on Ollama and the parent’s models, whatever provider the request names', async () => {
  await withVisitors(async ({ cookied, forkLaunches }) => {
    const res = await cookied().post('/setup', forkBody('ollama', { provider: 'openai' }));
    assert.equal(res.status, 200, JSON.stringify(await res.clone().json().catch(() => ({}))));
    const launched = await waitFor(() => forkLaunches[0], 'the fork');
    assert.equal(launched.config.provider, 'ollama');
    assert.equal(launched.config.baseUrl, undefined, "the request's address is for its own provider, not the parent's");
    assert.deepEqual(
      { commander: launched.config.models.commander, departments: launched.config.models.departments, agentReactions: launched.config.models.agentReactions },
      { commander: 'qwen2.5:14b', departments: 'qwen2.5:14b', agentReactions: 'qwen2.5:7b' },
      "the fork runs on the parent's own models",
    );
  });
});

test('a fork on the parent’s own provider takes the parent’s models and the server’s own address, not the last launch’s', async () => {
  await withVisitors(async ({ cookied, forkLaunches }) => {
    // The request carries what Settings launched last: another model, at another address.
    const models = { commander: 'llama3.1:8b', departments: 'llama3.1:8b', judge: 'llama3.1:8b', director: 'llama3.1:8b', agentReactions: 'llama3.1:8b' };
    const res = await cookied().post('/setup', forkBody('ollama', { provider: 'ollama', baseUrl: 'http://192.168.1.20:11434', models }));
    assert.equal(res.status, 200);
    const launched = await waitFor(() => forkLaunches[0], 'the fork');
    assert.equal(launched.config.provider, 'ollama');
    assert.equal(launched.config.baseUrl, undefined, "the fork runs at the server's own address for Ollama");
    assert.equal(launched.config.models.departments, 'qwen2.5:14b', "the fork runs on the parent's models");
  });
});

test('a fork that names the parent’s provider and no models runs on the parent’s models, not the provider’s defaults', async () => {
  await withVisitors(async ({ cookied, forkLaunches }) => {
    const res = await cookied().post('/setup', forkBody('ollama', { provider: 'ollama' }));
    assert.equal(res.status, 200);
    const launched = await waitFor(() => forkLaunches[0], 'the fork');
    assert.equal(launched.config.models.commander, 'qwen2.5:14b');
    assert.equal(launched.config.models.agentReactions, 'qwen2.5:7b');
  });
});

test('a fork of a run on OpenAI or Anthropic is routed by the request, as before', async () => {
  await withVisitors(async ({ cookied, forkLaunches }) => {
    const res = await cookied().post('/setup', forkBody(undefined, { provider: 'anthropic' }));
    assert.equal(res.status, 200);
    const launched = await waitFor(() => forkLaunches[0], 'the fork');
    assert.equal(launched.config.provider, 'anthropic');
  });
});

test('the hosted demo refuses a model address in a /setup or /compile request, and lists only its own providers', async () => {
  await withVisitors(async ({ cookied }) => {
    const visitor = cookied();
    const setup = await visitor.post('/setup', { ...settingsBody(atlasLab), apiKey: 'sk-not-a-real-key-for-a-test', provider: 'ollama', baseUrl: 'http://10.0.0.5:11434' });
    assert.equal(setup.status, 400);
    assert.match(String(((await setup.json()) as { error?: string }).error), /takes no model address \(baseUrl\)/);
    const compile = await visitor.post('/compile', { scenario: { id: 'x' }, apiKey: 'sk-not-a-real-key-for-a-test', baseUrl: 'http://10.0.0.5:11434' });
    assert.equal(compile.status, 400);
    const config = await (await visitor.get('/admin-config')).json() as { providers?: Array<{ id: string }> };
    assert.deepEqual((config.providers ?? []).map(p => p.id).sort(), ['anthropic', 'openai']);
  }, { env: { PARACOSM_HOSTED_DEMO: 'true', OPENAI_API_KEY: 'sk-host-not-real' } });
});

test('a dashboard on this computer lists AgentOS’s text providers, Ollama on this machine, and /compile refuses a provider AgentOS does not register', async () => {
  await withVisitors(async ({ cookied }) => {
    const visitor = cookied();
    const config = await (await visitor.get('/admin-config')).json() as { providers?: Array<{ id: string; local: boolean; needsKey: boolean; urlSet?: boolean }> };
    const ollama = config.providers?.find(p => p.id === 'ollama');
    assert.equal(ollama?.urlSet, false, 'no address is named for it in the environment, so it is asked on this computer');
    assert.deepEqual(ollama && { local: ollama.local, needsKey: ollama.needsKey }, { local: true, needsKey: false });
    assert.ok(config.providers?.some(p => p.id === 'gemini'), 'the other AgentOS text providers are listed');
    const compile = await visitor.post('/compile', { scenario: { id: 'x' }, provider: 'opnai' });
    assert.equal(compile.status, 400);
    assert.match(String(((await compile.json()) as { error?: string }).error), /Unknown provider 'opnai'/);
  });
});

test('a fork runs only at the address its parent ran at: the server\u2019s own address forks, another is refused with what to set', async () => {
  await withVisitors(async ({ cookied, forkLaunches }) => {
    // The parent ran at the server's own Ollama (OLLAMA_BASE_URL here), written another way.
    const same = await cookied().post('/setup', forkBody('ollama', {}, 'http://LOCALHOST:11434/v1/'));
    assert.equal(same.status, 200, JSON.stringify(await same.clone().json().catch(() => ({}))));
    await waitFor(() => forkLaunches[0], 'the fork at the same address');

    // The parent ran at another Ollama on this machine, which this server does not use.
    const other = await cookied().post('/setup', forkBody('ollama', {}, 'http://localhost:11435'));
    assert.equal(other.status, 400);
    assert.match(
      String(((await other.json()) as { error?: string }).error),
      /ran on ollama at another address than this server's \(http:\/\/localhost:11434\)\. Set OLLAMA_BASE_URL to the address the run used/,
    );
    assert.equal(forkLaunches.length, 1, 'the refused fork never started');
  }, { env: { OLLAMA_BASE_URL: 'http://localhost:11434' } });
});

/** The example run's record: a finished pair run with people to talk with. */
const CHAT_RECORD = JSON.parse(readFileSync(
  fileURLToPath(new URL('../../src/dashboard/src/landing/chat-example-run.json', import.meta.url)),
  'utf-8',
)) as { scenarioId: string; scenario: string; leaders: Array<{ name: string }>; events: Array<{ type: string; leader: string; data: Record<string, unknown> }> };

/** A session store holding one saved run of the example record per id, its first frame recording `modelRouting`. */
function savedRunsOn(runs: Record<string, Record<string, unknown> | undefined>) {
  const sse = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const framesOf = (id: string) => [
    sse('active_scenario', {
      id: CHAT_RECORD.scenarioId, name: CHAT_RECORD.scenario, runKey: `run-${id}`, kind: 'pair',
      ...(runs[id] ? { modelRouting: runs[id] } : {}),
    }),
    sse('status', { phase: 'parallel', actors: CHAT_RECORD.leaders }),
    ...CHAT_RECORD.events.map(event => sse('sim', event)),
    sse('complete', { timestamp: '2026-12-14T20:00:00.000Z' }),
  ];
  return {
    getSession: async (id: string) => id in runs
      ? { meta: { id, createdAt: 0 }, events: framesOf(id).map((frame, i) => ({ ts: i, sse: frame })), owner: null }
      : null,
    listSessions: async () => [],
    existingIds: async (ids: readonly string[]) => new Set(ids.filter(id => id in runs)),
    count: async () => 0,
  };
}

/** A chat agent factory that records what each agent was given and answers without a model. */
function recordingChatAgents() {
  const calls: Array<{ profile: ColonistProfile; memories: ColonistMemoryEntry[]; opts: ChatAgentOptions }> = [];
  const chatAgent = async (profile: ColonistProfile, memories: ColonistMemoryEntry[], opts: ChatAgentOptions) => {
    calls.push({ profile, memories, opts });
    return { isNew: true, model: String(opts.model ?? 'stub'), session: { send: async () => ({ text: `Stub answer from ${profile.name}.`, usage: {} }) } };
  };
  return { calls, chatAgent };
}

test('a run on Ollama records its provider, its models and a digest of its address in its first frame, never the address', async () => {
  const held = heldRun();
  await withVisitors(async ({ cookied }) => {
    const visitor = cookied();
    const models = { commander: 'qwen2.5:14b', departments: 'qwen2.5:14b', judge: 'qwen2.5:14b', director: 'qwen2.5:14b', agentReactions: 'qwen2.5:7b' };
    const res = await visitor.post('/setup', { ...settingsBody(atlasLab), provider: 'ollama', models });
    assert.equal(res.status, 200, JSON.stringify(await res.clone().json().catch(() => ({}))));
    await waitFor(() => held.runs[0], 'the run');
    const replay = await readReplay(visitor);
    const opening = replay.find(frame => frame.event === 'active_scenario');
    const routing = (opening?.data as { modelRouting?: Record<string, unknown> } | undefined)?.modelRouting;
    assert.deepEqual(routing, {
      provider: 'ollama',
      models,
      addressDigest: addressDigest('ollama', 'http://localhost:11434'),
    });
    assert.ok(!JSON.stringify(opening?.data).includes('localhost:11434'), 'the frame holds no address');
    held.runs[0].release();
  }, { runner: held.runner, env: { OLLAMA_BASE_URL: 'http://localhost:11434' } });
});

test('a chat on a saved run on Ollama runs on its model at the server’s Ollama, with no key, whatever keys the request and server hold', async () => {
  const agents = recordingChatAgents();
  const ERIK = 'col-erik-lindqvist';
  const sessionStore = savedRunsOn({
    'saved-on-ollama': { provider: 'ollama', models: { commander: 'qwen2.5:14b', agentReactions: 'qwen2.5:7b' }, addressDigest: addressDigest('ollama', 'http://localhost:11434') },
    'saved-on-another-ollama': { provider: 'ollama', models: { commander: 'qwen2.5:14b' }, addressDigest: addressDigest('ollama', 'http://localhost:11435') },
    'saved-on-openai': undefined,
  });
  await withVisitors(async ({ cookied }) => {
    const visitor = cookied();
    const asked = await visitor.post('/chat', { run: 'saved-on-ollama', agentId: ERIK, leader: CHAT_RECORD.leaders[0].name, message: 'How did it go?', apiKey: 'sk-visitor-not-real' });
    assert.equal(asked.status, 200, await asked.clone().text());
    assert.equal(agents.calls.length, 1);
    const { opts } = agents.calls[0];
    assert.equal(opts.provider, 'ollama', "the chat runs on the run's own provider");
    assert.equal(opts.model, 'qwen2.5:7b', "on the run's own reactions model");
    assert.equal(opts.baseUrl, 'http://localhost:11434', "at the server's own address for Ollama");
    assert.equal(opts.stayOnProvider, true, 'with no fallback to a hosted provider');
    assert.equal(opts.apiKey, undefined, "the visitor's key goes nowhere");
    assert.equal(opts.anthropicKey, undefined);

    // A saved run whose calls went to another Ollama is refused, and no agent is made for it.
    const other = await visitor.post('/chat', { run: 'saved-on-another-ollama', agentId: ERIK, message: 'Hello?' });
    assert.equal(other.status, 400);
    const refusal = await other.json() as { error: string; code: string };
    assert.equal(refusal.code, 'run_address_differs');
    assert.match(refusal.error, /ran on ollama at another address than this server's \(http:\/\/localhost:11434\)\. Set OLLAMA_BASE_URL to the address the run used/);
    assert.equal(agents.calls.length, 1, 'the refused chat made no agent');

    // A saved run on OpenAI or Anthropic records nothing and is answered as before.
    const hosted = await visitor.post('/chat', { run: 'saved-on-openai', agentId: ERIK, message: 'Hello?' });
    assert.equal(hosted.status, 200, await hosted.clone().text());
    assert.notEqual(agents.calls[1].opts.provider, 'ollama');
    assert.equal(agents.calls[1].opts.baseUrl, undefined);
  }, { env: { OLLAMA_BASE_URL: 'http://localhost:11434', OPENAI_API_KEY: 'sk-host-not-real' }, extra: { chatAgent: agents.chatAgent, sessionStore, getDigitalTwinWorld: async () => null } });
});
