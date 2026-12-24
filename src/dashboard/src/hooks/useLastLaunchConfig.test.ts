/**
 * Tests for the `paracosm:lastLaunchConfig` + `paracosm:keyOverrides`
 * localStorage contracts. Keeps the key strings + payload shape in
 * one file so callers can't drift from each other.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAST_LAUNCH_KEY,
  KEY_OVERRIDES_KEY,
  MODEL_CHOICE_KEY,
  modelCallFields,
  readModelChoice,
  settingsModelRoute,
  writeModelChoice,
  readLastLaunchConfig,
  writeLastLaunchConfig,
  readKeyOverrides,
  buildNextRunConfig,
  isLastLaunchFor,
  type KeyOverrides,
  type ModelChoice,
} from './useLastLaunchConfig.js';

function fakeStorage(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
}

test('keys: LAST_LAUNCH_KEY is the canonical localStorage key', () => {
  assert.equal(LAST_LAUNCH_KEY, 'paracosm:lastLaunchConfig');
});

test('keys: KEY_OVERRIDES_KEY is the canonical localStorage key', () => {
  assert.equal(KEY_OVERRIDES_KEY, 'paracosm:keyOverrides');
});

test('readLastLaunchConfig: empty storage -> null', () => {
  assert.equal(readLastLaunchConfig(fakeStorage()), null);
});

test('readLastLaunchConfig: valid payload -> parsed object', () => {
  const storage = fakeStorage({
    'paracosm:lastLaunchConfig': JSON.stringify({ seed: 950, turns: 6 }),
  });
  const cfg = readLastLaunchConfig(storage);
  assert.deepEqual(cfg, { seed: 950, turns: 6 });
});

test('readLastLaunchConfig: malformed JSON -> null', () => {
  const storage = fakeStorage({ 'paracosm:lastLaunchConfig': 'not json' });
  assert.equal(readLastLaunchConfig(storage), null);
});

test('writeLastLaunchConfig: stores JSON', () => {
  const storage = fakeStorage();
  writeLastLaunchConfig(storage, { seed: 42 });
  assert.equal(
    storage.getItem('paracosm:lastLaunchConfig'),
    JSON.stringify({ seed: 42 }),
  );
});

test('readKeyOverrides: empty storage -> empty object', () => {
  assert.deepEqual(readKeyOverrides(fakeStorage()), {});
});

test('readKeyOverrides: valid payload -> parsed', () => {
  const storage = fakeStorage({
    'paracosm:keyOverrides': JSON.stringify({ openai: 'sk-foo', cohere: 'co-bar' }),
  });
  assert.deepEqual(readKeyOverrides(storage), {
    openai: 'sk-foo',
    cohere: 'co-bar',
  });
});

test('readKeyOverrides: malformed -> empty object', () => {
  const storage = fakeStorage({ 'paracosm:keyOverrides': '{' });
  assert.deepEqual(readKeyOverrides(storage), {});
});

// -- buildNextRunConfig ---------------------------------------------------

test('buildNextRunConfig: bumps seed by 1', () => {
  const next = buildNextRunConfig({ seed: 100, turns: 6 }, {});
  assert.equal(next.seed, 101);
});

test('buildNextRunConfig: missing seed defaults to 950 + 1 = 951', () => {
  const next = buildNextRunConfig({ turns: 6 }, {});
  assert.equal(next.seed, 951);
});

test('buildNextRunConfig: threads each key override into the expected API field name', () => {
  const overrides: KeyOverrides = {
    openai: 'sk-o',
    anthropic: 'sk-a',
    serper: 'srp',
    firecrawl: 'fc',
    tavily: 'tv',
    cohere: 'co',
  };
  const next = buildNextRunConfig({ seed: 1 }, overrides);
  assert.equal(next.apiKey, 'sk-o');
  assert.equal(next.anthropicKey, 'sk-a');
  assert.equal(next.serperKey, 'srp');
  assert.equal(next.firecrawlKey, 'fc');
  assert.equal(next.tavilyKey, 'tv');
  assert.equal(next.cohereKey, 'co');
});

test('buildNextRunConfig: preserves other fields unchanged', () => {
  const prev = { seed: 1, turns: 6, scenarioId: 'mars-genesis' };
  const next = buildNextRunConfig(prev, {});
  assert.equal(next.turns, 6);
  assert.equal(next.scenarioId, 'mars-genesis');
});

test('buildNextRunConfig: missing override keys are not added to output', () => {
  const next = buildNextRunConfig({ seed: 1 }, { openai: 'sk-o' });
  assert.equal(next.apiKey, 'sk-o');
  assert.equal('anthropicKey' in next, false);
  assert.equal('serperKey' in next, false);
});

test('isLastLaunchFor: only a config launched on the active scenario can be re-run on it', () => {
  // A Settings launch on Mars Genesis stays in storage after the person
  // moves to Atlas Lab; re-running it there would post Mars's leaders,
  // start time and population to the lab.
  assert.equal(isLastLaunchFor({ scenarioId: 'atlas-lab', seed: 11 }, 'atlas-lab'), true);
  assert.equal(isLastLaunchFor({ scenarioId: 'mars-genesis', seed: 950 }, 'atlas-lab'), false);
  // Stored before configs named their scenario: nothing says which it was for.
  assert.equal(isLastLaunchFor({ seed: 950 }, 'atlas-lab'), false);
});

test('the provider chosen in Settings routes every model call, before any launch and over an earlier one', () => {
  const storage = fakeStorage();
  assert.deepEqual(settingsModelRoute(storage), {}, 'nothing chosen: the keys route the call');

  const ollama = { model: ' qwen2.5:7b ', baseUrl: 'http://gpu-box:11434' };
  writeModelChoice(storage, { provider: 'ollama', byProvider: { ollama } });
  const route = { provider: 'ollama', model: 'qwen2.5:7b', baseUrl: 'http://gpu-box:11434' };
  assert.deepEqual(settingsModelRoute(storage), route, 'chosen and not launched yet');

  writeLastLaunchConfig(storage, { scenarioId: 'mars-genesis', provider: 'openai', turns: 4 });
  assert.deepEqual(settingsModelRoute(storage), route, 'a launch on OpenAI before it does not win');

  writeModelChoice(storage, { provider: 'openai', byProvider: { ollama } });
  writeLastLaunchConfig(storage, { scenarioId: 'mars-genesis', provider: 'ollama', baseUrl: 'http://gpu-box:11434', turns: 4 });
  assert.deepEqual(settingsModelRoute(storage), {}, 'nor does a launch on Ollama, once a person picks OpenAI');
});

test('with no choice saved, the last launch is what Settings holds: its provider, its profile and its web search', () => {
  const storage = fakeStorage();
  writeLastLaunchConfig(storage, { provider: 'ollama', models: { commander: 'qwen2.5:14b' } });
  assert.deepEqual(settingsModelRoute(storage), { provider: 'ollama', model: 'qwen2.5:14b' });
  assert.deepEqual(readModelChoice(storage), { provider: 'ollama', byProvider: { ollama: { model: 'qwen2.5:14b' } } });

  writeLastLaunchConfig(storage, {
    provider: 'anthropic', economics: { profileId: 'quality' }, liveSearch: true, models: { commander: 'gpt-4o' },
  });
  // A launch on OpenAI or Anthropic never saved the models it was posted with, so none is read as changed by hand.
  assert.deepEqual(readModelChoice(storage), { provider: 'anthropic', profileId: 'quality', webSearch: true });

  // What a person chose since stands over it, one choice at a time.
  writeModelChoice(storage, { profileId: 'economy' });
  assert.deepEqual(readModelChoice(storage), { provider: 'anthropic', profileId: 'economy', webSearch: true });
  writeModelChoice(storage, { provider: 'ollama' });
  assert.deepEqual(settingsModelRoute(storage), { provider: 'ollama' }, 'no model named: the provider’s default');
});

test('Economy in a last launch alone is no choice: Settings saved it with every free run', () => {
  const storage = fakeStorage();
  writeLastLaunchConfig(storage, { provider: 'openai', economics: { profileId: 'economy' }, liveSearch: false });
  assert.deepEqual(readModelChoice(storage), { provider: 'openai', webSearch: false });
  writeModelChoice(storage, { profileId: 'economy' });
  assert.equal(readModelChoice(storage).profileId, 'economy', 'chosen, it stands');
});

test('every choice is read back as it was saved, each provider with its own', () => {
  const storage = fakeStorage();
  const choice: ModelChoice = {
    provider: 'anthropic', profileId: 'economy', webSearch: false,
    byProvider: { openai: { roles: { judge: 'gpt-6.2-sol' } }, ollama: { model: 'qwen2.5:7b', baseUrl: 'http://localhost:11434' } },
  };
  writeModelChoice(storage, choice);
  assert.deepEqual(readModelChoice(storage), choice);
});

test('a choice saved while it held a provider, a model and an address alone is still read', () => {
  const old = { provider: 'ollama', model: 'qwen2.5:7b', baseUrl: 'http://192.168.1.20:11434' };
  assert.deepEqual(readModelChoice(fakeStorage({ [MODEL_CHOICE_KEY]: JSON.stringify(old) })), {
    provider: 'ollama', byProvider: { ollama: { model: 'qwen2.5:7b', baseUrl: 'http://192.168.1.20:11434' } },
  });
  assert.deepEqual(readModelChoice(fakeStorage({ [MODEL_CHOICE_KEY]: '{"provider":"openai"}' })), { provider: 'openai' });
});

test('modelCallFields: a request on a model on this machine names it and carries no hosted key', () => {
  const keys = { apiKey: 'sk-test', anthropicKey: 'test-anthropic-key' };
  const storage = fakeStorage();
  assert.deepEqual(modelCallFields(keys, storage), keys);
  assert.deepEqual(modelCallFields(keys, null), keys, 'a browser with no storage sends the keys');
  writeModelChoice(storage, { provider: 'ollama', byProvider: { ollama: { model: 'qwen2.5:7b' } } });
  assert.deepEqual(modelCallFields(keys, storage), { provider: 'ollama', model: 'qwen2.5:7b' });
});

test('modelCallFields: a request on OpenAI or Anthropic names the one Settings names, beside the keys', () => {
  const keys = { apiKey: 'sk-test', anthropicKey: 'test-anthropic-key' };
  const storage = fakeStorage();
  writeModelChoice(storage, { provider: 'anthropic' });
  assert.deepEqual(modelCallFields(keys, storage), { ...keys, provider: 'anthropic' });
  assert.deepEqual(settingsModelRoute(storage), {}, 'it is no model on this machine');
});

test('a saved choice, or a part of one, that is not one reads as none', () => {
  for (const raw of ['not json', '[]', '{}', '"openai"', '{"provider":4}', '{"provider":"  "}', '{"profileId":"cheapest","webSearch":"yes"}',
    '{"byProvider":{"openai":{"roles":{"judge":7,"verdict":"gpt-6.2-sol"}},"ollama":[]}}']) {
    assert.deepEqual(readModelChoice(fakeStorage({ [MODEL_CHOICE_KEY]: raw })), {}, raw);
  }
});

test('a choice the browser does not store is held by the page, until one is stored again', () => {
  const refusing = {
    getItem: () => { throw new Error('The operation is insecure.'); },
    setItem: () => { throw new Error('The operation is insecure.'); },
  };
  // No storage at all (reading the property throws), then a storage that refuses each write.
  for (const storage of [null, refusing]) {
    writeModelChoice(storage, { provider: 'anthropic', profileId: 'quality' });
    assert.deepEqual(readModelChoice(storage), { provider: 'anthropic', profileId: 'quality' });
  }
  // A full quota: the older choice still stored does not come back over the newer one.
  const stored = fakeStorage({ [MODEL_CHOICE_KEY]: '{"profileId":"economy"}' });
  assert.equal(readModelChoice({ ...stored, setItem: refusing.setItem }).profileId, 'quality');
  writeModelChoice(stored, { profileId: 'balanced' });
  assert.deepEqual(readModelChoice(fakeStorage()), {}, 'once stored, the page holds nothing');
});
