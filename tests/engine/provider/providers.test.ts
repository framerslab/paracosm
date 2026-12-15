/**
 * Paracosm keeps no list of providers of its own: the providers it runs on
 * are AgentOS's text providers, read from AgentOS's provider registry
 * (`PROVIDER_DEFAULTS`, each entry with a default text model), and a fact
 * about one (does it need a key, does it run on this machine, what does it
 * cost) comes from AgentOS when AgentOS has it and otherwise from one small
 * table keyed by AgentOS's ids.
 *
 * Each AgentOS text provider is taken by the compile's routing, the run's
 * routing (a fork's run goes through it too, and so does the dashboard's
 * setup, fork included) and both CLI commands, with no change to Paracosm.
 * An id AgentOS adds later is taken as well, with the safe defaults: key
 * optional, cost unknown, no fallback to another provider.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDER_DEFAULTS } from '@framers/agentos';
import {
  baseUrlFor,
  providerCallOptions,
  providerFacts,
  textProviderIds,
  UnknownProviderError,
} from '../../../src/engine/provider/providers.js';
import { classifyProviderError } from '../../../src/runtime/util/provider-errors.js';
import { compileRouting } from '../../../src/api/run.js';
import { generateValidatedObject } from '../../../src/llm/generateValidatedObject.js';
import { generateSessionTitle } from '../../../src/server/session-title.js';
import { z } from 'zod';
import { resolveProviderFromCredentials } from '../../../src/engine/provider/credentials.js';
import { ollamaRoot } from '../../../src/engine/provider/local-check.js';
import { resolveCompileRouting } from '../../../src/engine/compiler/index.js';
import { resolveProviderWithFallback } from '../../../src/engine/provider/resolver.js';
import { modelsWithDefault, normalizeSimulationConfig, resolveSimulationRouting } from '../../../src/cli/sim-config.js';
import { parseCliRunOptions } from '../../../src/cli/cli-run-options.js';
import { parseCompileCliOptions } from '../../../src/cli/compile-cli-options.js';
import { marsScenario } from '../../../src/engine/scenarios/index.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** AgentOS's text providers, read here straight from its registry. */
const AGENTOS_TEXT_PROVIDERS = Object.entries(PROVIDER_DEFAULTS)
  .filter(([, defaults]) => typeof defaults.text === 'string' && defaults.text.length > 0)
  .map(([id]) => id);

/** The providers whose models Paracosm has tuned role by role (src/cli/sim-config.ts DEFAULT_MODELS); the rest run on AgentOS's defaults. */
const TUNED = new Set(['openai', 'anthropic']);

/** An id AgentOS does not have today, standing for one it adds later. */
const LATER_ID = 'a-provider-agentos-adds-later';

const LEADERS = marsScenario.presets[0].leaders.slice(0, 2);

test("textProviderIds() is AgentOS's own list of text providers, Ollama among them", () => {
  assert.deepEqual(textProviderIds(), AGENTOS_TEXT_PROVIDERS);
  for (const id of ['openai', 'anthropic', 'ollama']) {
    assert.ok(textProviderIds().includes(id), `${id} is one of AgentOS's text providers`);
  }
});

test('every AgentOS text provider is taken by compile, run, fork and both CLI commands, on its own default model', () => {
  for (const id of AGENTOS_TEXT_PROVIDERS) {
    const facts = providerFacts(id);
    // A key for a provider that needs one, so no routing reads the
    // environment: Anthropic's in its own field, any other in apiKey.
    const keys = !facts.needsKey ? {} : id === 'anthropic' ? { anthropicKey: 'key-for-anthropic' } : { apiKey: `key-for-${id}` };
    const env: NodeJS.ProcessEnv = {};

    const compile = resolveCompileRouting({ provider: id, ...keys }, env);
    assert.equal(compile.provider, id, `the compile runs on ${id}`);
    assert.ok(compile.model.length > 0, `the compile names a model on ${id}`);
    if (!TUNED.has(id)) assert.equal(compile.model, PROVIDER_DEFAULTS[id].text, `the compile takes AgentOS's default text model for ${id}`);

    const run = resolveSimulationRouting({ provider: id, ...keys }, env, true);
    assert.equal(run.provider, id, `the run (and a fork's run) runs on ${id}`);
    for (const [role, model] of Object.entries(run.models)) {
      assert.equal(typeof model, 'string', `the run names a ${role} model on ${id}`);
      assert.ok(model.length > 0, `the run names a ${role} model on ${id}`);
    }
    if (!TUNED.has(id)) assert.equal(run.models.departments, PROVIDER_DEFAULTS[id].text, `a run on ${id} takes AgentOS's text model, Paracosm having no tiers of its own for it`);

    const setup = normalizeSimulationConfig({ actors: LEADERS, provider: id });
    assert.equal(setup.provider, id, `the dashboard's setup (and its fork) keeps ${id}`);

    assert.equal(parseCliRunOptions(['--provider', id]).provider, id, `paracosm run takes --provider ${id}`);
    assert.equal(parseCompileCliOptions(['scenario.json', '--provider', id]).provider, id, `paracosm compile takes --provider ${id}`);
  }
});

test('an id a later AgentOS registers is taken with the safe defaults: key optional, cost unknown, no fallback', () => {
  // A later AgentOS adds the id to its registry; Paracosm reads it from there.
  (PROVIDER_DEFAULTS as Record<string, { text?: string }>)[LATER_ID] = { text: 'later-model' };
  try {
    assert.ok(textProviderIds().includes(LATER_ID), 'the registry lists it');
    const facts = providerFacts(LATER_ID);
    assert.equal(facts.needsKey, false, 'key optional');
    assert.equal(facts.free, undefined, 'cost unknown');
    assert.equal(facts.fallsBack, false, 'no fallback to another provider');
    assert.equal(facts.local, false);
    assert.deepEqual(providerCallOptions(LATER_ID, { apiKey: 'k' }, {}).fallbackProviders, [], 'its calls pass no fallback chain');
    const run = resolveSimulationRouting({ provider: LATER_ID }, {}, true);
    assert.equal(run.provider, LATER_ID);
    assert.equal(run.models.departments, 'later-model', "it runs on the registry's default model");
    assert.equal(resolveCompileRouting({ provider: LATER_ID }, {}).model, 'later-model');
    assert.equal(parseCliRunOptions(['--provider', LATER_ID]).provider, LATER_ID);
  } finally {
    delete (PROVIDER_DEFAULTS as Record<string, unknown>)[LATER_ID];
  }
});

test('an id the installed AgentOS does not register is refused before any model call, by name', () => {
  const refused = (err: unknown) => err instanceof UnknownProviderError && err.provider === 'opnai' && /Unknown provider 'opnai'.*openai/.test(err.message);
  assert.throws(() => resolveSimulationRouting({ provider: 'opnai' }, {}, true), refused, 'a run');
  assert.throws(() => resolveCompileRouting({ provider: 'opnai' }, {}), refused, 'a compile');
  assert.throws(() => normalizeSimulationConfig({ actors: LEADERS, provider: 'opnai' }), refused, "the dashboard's setup");
  // A table value inherited from Object is no provider's.
  assert.throws(() => resolveCompileRouting({ provider: 'constructor' }, {}), UnknownProviderError);
});

test('a run that moves to another provider for want of a key sends nothing to the address named for the first', () => {
  const env = { ANTHROPIC_API_KEY: 'sk-ant-x' };
  const run = resolveSimulationRouting({ provider: 'openai', baseUrl: 'http://127.0.0.1:1234/v1' }, env, true);
  assert.equal(run.provider, 'anthropic');
  assert.equal(run.call.baseUrl, undefined);
  const compile = resolveCompileRouting({ provider: 'openai', baseUrl: 'http://127.0.0.1:1234/v1' }, env, true);
  assert.equal(compile.provider, 'anthropic');
  assert.equal(compile.call.baseUrl, undefined);
  // On its own provider, a call to a named address stays there: no fallback chain.
  const own = resolveSimulationRouting({ provider: 'openai', baseUrl: 'http://127.0.0.1:1234/v1' }, { OPENAI_API_KEY: 'lm-studio' }, true);
  assert.equal(own.call.baseUrl, 'http://127.0.0.1:1234/v1');
  assert.deepEqual(own.call.fallbackProviders, []);
});

test('a shared model covers every role a run does not name, and a role left undefined keeps it', () => {
  assert.deepEqual(modelsWithDefault('qwen2.5:14b', { commander: undefined, judge: 'llama3.1:8b' }), {
    commander: 'qwen2.5:14b', departments: 'qwen2.5:14b', judge: 'llama3.1:8b', director: 'qwen2.5:14b', agentReactions: 'qwen2.5:14b',
  });
  const run = resolveSimulationRouting({ provider: 'ollama', model: 'qwen2.5:14b', models: { commander: undefined } }, {}, true);
  assert.equal(run.models.commander, 'qwen2.5:14b');
});

test('an error that names Ollama is classified as Ollama, whatever its model is called', () => {
  assert.equal(classifyProviderError(new Error('Ollama fetch failed for model gpt-oss:20b')).provider, 'ollama');
});

test('Ollama needs no key, runs on this machine at OLLAMA_BASE_URL or localhost:11434, costs nothing and never falls back', () => {
  const facts = providerFacts('ollama');
  assert.equal(facts.needsKey, false);
  assert.equal(facts.local, true);
  assert.equal(facts.free, true);
  assert.equal(facts.fallsBack, false);
  assert.equal(facts.urlEnv, 'OLLAMA_BASE_URL', "AgentOS's variable for Ollama's address");
  assert.equal(facts.defaultModel, PROVIDER_DEFAULTS.ollama.text, "AgentOS's default Ollama model");

  assert.equal(providerCallOptions('ollama', {}, {}).baseUrl, 'http://localhost:11434');
  assert.equal(providerCallOptions('ollama', {}, { OLLAMA_BASE_URL: 'http://gpu-box:11434' }).baseUrl, 'http://gpu-box:11434');
  assert.equal(providerCallOptions('ollama', { baseUrl: 'http://127.0.0.1:9999' }, { OLLAMA_BASE_URL: 'http://gpu-box:11434' }).baseUrl, 'http://127.0.0.1:9999');
  // The dashboard's OpenAI key field is never sent to a local model.
  assert.equal(providerCallOptions('ollama', { apiKey: 'sk-openai-key' }, {}).apiKey, undefined);
  assert.deepEqual(providerCallOptions('ollama', {}, {}).fallbackProviders, []);

  const env = { OPENAI_API_KEY: 'sk-x', ANTHROPIC_API_KEY: 'sk-ant-x' };
  assert.deepEqual(resolveProviderWithFallback('ollama', { env, silent: true }), { provider: 'ollama', fellBack: false, requested: 'ollama' }, 'a local provider is never swapped for a hosted one with a key in the environment');
  assert.equal(resolveSimulationRouting({ provider: 'ollama', apiKey: 'sk-openai-key' }, env, true).provider, 'ollama', 'an OpenAI key alongside does not move a run off Ollama');
  assert.equal(normalizeSimulationConfig({ actors: LEADERS, provider: 'ollama', apiKey: 'sk-openai-key' }).provider, 'ollama', 'nor a dashboard run');
});

test('OpenAI and Anthropic keep what they had: a key each, read by AgentOS, and the fallback between them', () => {
  const openai = providerFacts('openai');
  assert.equal(openai.needsKey, true);
  assert.equal(openai.keyEnv, 'OPENAI_API_KEY');
  assert.equal(openai.urlEnv, 'OPENAI_BASE_URL', 'an OpenAI-compatible server on this machine is reached through OPENAI_BASE_URL');
  assert.equal(openai.fallsBack, true);
  assert.equal(providerFacts('anthropic').keyEnv, 'ANTHROPIC_API_KEY');
  assert.equal(providerCallOptions('openai', {}, {}).fallbackProviders, undefined, "a run on the environment's OpenAI key passes AgentOS's default chain, as before");
  assert.deepEqual(providerCallOptions('openai', { apiKey: 'sk-own' }, {}).fallbackProviders, [], 'a run on its own key does not fall back, as before');
});

/** Every .ts and .tsx file under `dir`, test files and node_modules left out. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

test('no source file narrows a provider to a list of its own', () => {
  const narrowed = sourceFiles(join(ROOT, 'src')).flatMap(path => readFileSync(path, 'utf-8')
    .split('\n')
    .map((line, i) => ({ line, at: `${path.slice(ROOT.length)}:${i + 1}` }))
    .filter(({ line }) => /\b(?:type\s+LlmProvider\s*=\s*['"]|provider\??\s*:\s*['"][a-z-]+['"]\s*\|)/.test(line))
    .map(({ at, line }) => `${at}: ${line.trim()}`));
  assert.deepEqual(narrowed, [], 'a provider is typed LlmProvider, AgentOS\'s own provider id');
});

test("an address loses its trailing slashes and Ollama's /v1 or /api, in time that grows with its length alone", () => {
  assert.equal(ollamaRoot('http://gpu-box:11434/v1/'), 'http://gpu-box:11434');
  assert.equal(ollamaRoot(' http://127.0.0.1:11434/api '), 'http://127.0.0.1:11434');
  assert.equal(baseUrlFor('ollama', { baseUrl: 'http://127.0.0.1:11434///' }, {}), 'http://127.0.0.1:11434');
  const long = `http://h${'/'.repeat(200_000)}x`;
  const started = performance.now();
  assert.equal(baseUrlFor('ollama', { baseUrl: long }, {}), long);
  assert.equal(ollamaRoot(long), long);
  assert.ok(performance.now() - started < 1000, 'a long run of slashes is read in linear time');
});

test("run() compiles on the provider it names, with the key in that provider's own field", () => {
  const anthropic = compileRouting({ provider: 'anthropic', apiKey: 'sk-ant-own' });
  assert.deepEqual(anthropic, { provider: 'anthropic', anthropicKey: 'sk-ant-own' });
  assert.equal(resolveProviderFromCredentials(anthropic.provider, anthropic, 'openai'), 'anthropic', 'a key alone does not move the compile to OpenAI');
  assert.deepEqual(compileRouting({ provider: 'groq', apiKey: 'gsk-own' }), { provider: 'groq', apiKey: 'gsk-own' });
  assert.deepEqual(compileRouting({ apiKey: 'sk-ant-own' }).provider, 'anthropic', 'with no provider named, the documented default');
  assert.deepEqual(compileRouting({ provider: 'ollama', model: 'qwen2.5:14b', baseUrl: 'http://127.0.0.1:11434' }), { provider: 'ollama', model: 'qwen2.5:14b', baseUrl: 'http://127.0.0.1:11434' });
});

test('a structured call, a seed draft and a run title sent to an address the caller named pass no fallback chain', async () => {
  const address = 'http://127.0.0.1:1234/v1';
  let sent: { fallbackProviders?: unknown; baseUrl?: unknown } = {};
  await generateValidatedObject({
    provider: 'openai',
    model: 'local-model',
    baseUrl: address,
    schema: z.object({ ok: z.boolean() }),
    prompt: 'Answer ok.',
    _generateObjectImpl: (async (options: typeof sent) => {
      sent = options;
      return { object: { ok: true }, text: '{"ok":true}', usage: {}, finishReason: 'stop', provider: 'openai', model: 'local-model' };
    }) as never,
  });
  assert.deepEqual(sent.fallbackProviders, [], 'a failure at the address never moves the prompt to a hosted provider');
  assert.equal(sent.baseUrl, address);

  let titled: { fallbackProviders?: unknown; baseUrl?: unknown } = {};
  await generateSessionTitle([], 'openai', async (args) => { titled = args; return { text: 'A station holds' }; }, 'local-model', undefined, false, address);
  assert.deepEqual(titled.fallbackProviders, []);
  assert.equal(titled.baseUrl, address);
});
