/**
 * The dashboard server routes a run on a model on this machine where its
 * caller and its parent ran, and refuses what would send a run elsewhere
 * without a word.
 *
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

const PARENT_MODELS = { commander: 'qwen2.5:14b', departments: 'qwen2.5:14b', judge: 'qwen2.5:14b', director: 'qwen2.5:14b', agentReactions: 'qwen2.5:7b' };

/** A parent run of Atlas Lab that ran on `provider`, with snapshots at turns 1 and 2. */
function parentOn(provider?: string) {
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
      ...(provider ? { modelRouting: { provider } } : {}),
      kernelSnapshotsPerTurn: [1, 2].map(turn => ({
        snapshotVersion: 1, scenarioId, turn, time: turn, state: {}, rngState: 0, startTime: 1, seed: 11,
      })),
    },
  };
}

function forkBody(parentProvider: string | undefined, request: Record<string, unknown>) {
  return {
    actors: [atlasLab.presets[0].leaders[0]],
    turns: 6,
    seed: 11,
    captureSnapshots: true,
    scenarioId: atlasLab.id,
    forkFrom: { parentArtifact: parentOn(parentProvider), atTurn: 1 },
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
