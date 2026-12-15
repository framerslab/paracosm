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
 * Forks are recorded and never run (tests/cli/helpers/run-server.ts), so
 * no model is called.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { atlasLab, settingsBody, waitFor, withVisitors } from './helpers/run-server.js';
import { addressDigest } from '../../src/engine/provider/providers.js';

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
    const config = await (await visitor.get('/admin-config')).json() as { providers?: Array<{ id: string; local: boolean; needsKey: boolean }> };
    const ollama = config.providers?.find(p => p.id === 'ollama');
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
