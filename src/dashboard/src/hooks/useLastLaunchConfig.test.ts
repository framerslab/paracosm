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
  readRoutedLaunch,
  settingsModelRoute,
  writeModelChoice,
  readLastLaunchConfig,
  writeLastLaunchConfig,
  readKeyOverrides,
  buildNextRunConfig,
  isLastLaunchFor,
  type KeyOverrides,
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

  writeModelChoice(storage, { provider: 'ollama', model: ' qwen2.5:7b ', baseUrl: 'http://gpu-box:11434' });
  const route = { provider: 'ollama', model: 'qwen2.5:7b', baseUrl: 'http://gpu-box:11434' };
  assert.deepEqual(settingsModelRoute(storage), route, 'chosen and not launched yet');

  writeLastLaunchConfig(storage, { scenarioId: 'mars-genesis', provider: 'openai', models: { commander: 'gpt-5.4-mini' }, turns: 4 });
  assert.deepEqual(settingsModelRoute(storage), route, 'a launch on OpenAI before it does not win');

  writeModelChoice(storage, { provider: 'openai' });
  writeLastLaunchConfig(storage, { scenarioId: 'mars-genesis', provider: 'ollama', baseUrl: 'http://gpu-box:11434', turns: 4 });
  assert.deepEqual(settingsModelRoute(storage), {}, 'nor does a launch on Ollama, once a person picks OpenAI');
});

test('with no choice saved, a last launch on a model on this machine still routes the calls and fills the form', () => {
  const storage = fakeStorage();
  writeLastLaunchConfig(storage, { provider: 'ollama', models: { commander: 'qwen2.5:14b' } });
  assert.deepEqual(settingsModelRoute(storage), { provider: 'ollama', model: 'qwen2.5:14b' });
  assert.deepEqual(readModelChoice(storage), { provider: 'ollama', model: 'qwen2.5:14b' });
  writeLastLaunchConfig(storage, { provider: 'anthropic' });
  assert.equal(readModelChoice(storage), null);
});

test('readRoutedLaunch: the last launch keeps its other settings, and its models only on the provider they are for', () => {
  const storage = fakeStorage();
  assert.equal(readRoutedLaunch(storage), null);
  const last = { scenarioId: 'mars-genesis', provider: 'openai', models: { commander: 'gpt-5.4-mini' }, seed: 950 };
  writeLastLaunchConfig(storage, last);
  assert.deepEqual(readRoutedLaunch(storage), last);
  writeModelChoice(storage, { provider: 'openai' });
  assert.deepEqual(readRoutedLaunch(storage), last);
  writeModelChoice(storage, { provider: 'anthropic' });
  assert.deepEqual(readRoutedLaunch(storage), { scenarioId: 'mars-genesis', provider: 'anthropic', seed: 950 });
  writeModelChoice(storage, { provider: 'ollama' });
  assert.deepEqual(readRoutedLaunch(storage), { scenarioId: 'mars-genesis', provider: 'ollama', seed: 950 }, 'no model named: the provider’s default');
});

test('modelCallFields: a request on a model on this machine names it and carries no hosted key', () => {
  const keys = { apiKey: 'sk-test', anthropicKey: 'test-anthropic-key' };
  const storage = fakeStorage();
  assert.deepEqual(modelCallFields(keys, storage), keys);
  assert.deepEqual(modelCallFields(keys, null), keys, 'a browser with no storage sends the keys');
  writeModelChoice(storage, { provider: 'ollama', model: 'qwen2.5:7b' });
  assert.deepEqual(modelCallFields(keys, storage), { provider: 'ollama', model: 'qwen2.5:7b' });
});

test('modelCallFields: a request on OpenAI or Anthropic names the one Settings names, beside the keys', () => {
  const keys = { apiKey: 'sk-test', anthropicKey: 'test-anthropic-key' };
  const storage = fakeStorage();
  writeModelChoice(storage, { provider: 'anthropic' });
  assert.deepEqual(modelCallFields(keys, storage), { ...keys, provider: 'anthropic' });
  assert.deepEqual(settingsModelRoute(storage), {}, 'it is no model on this machine');
});

test('a saved choice that is not one reads as none', () => {
  for (const raw of ['not json', '[]', '{}', '{"provider":4}', '{"provider":"  "}']) {
    assert.equal(readModelChoice(fakeStorage({ [MODEL_CHOICE_KEY]: raw })), null, raw);
  }
});
