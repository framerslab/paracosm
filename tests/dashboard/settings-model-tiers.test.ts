import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_MODELS } from '../../src/cli/sim-config.js';
import { MODEL_PRICING } from '../../src/runtime/economics/pricing.js';
import { DEFAULT_TIER_MODELS, MODEL_OPTIONS } from '../../src/dashboard/src/components/settings/modelTiers.js';

const PROVIDERS = ['openai', 'anthropic'] as const;

test('Settings starts every role on the model the server would use', () => {
  for (const provider of PROVIDERS) {
    assert.deepEqual(DEFAULT_TIER_MODELS[provider], DEFAULT_MODELS[provider], provider);
  }
});

test('every default is a model the list offers', () => {
  for (const provider of PROVIDERS) {
    const offered = MODEL_OPTIONS[provider].map(option => option.value);
    for (const [role, model] of Object.entries(DEFAULT_TIER_MODELS[provider])) {
      assert.ok(offered.includes(model), `${provider} ${role}: ${model} is not in the list`);
    }
  }
});

test('the prices in the list are the ones a run is billed at', () => {
  for (const option of PROVIDERS.flatMap(provider => MODEL_OPTIONS[provider])) {
    const rate = MODEL_PRICING[option.value];
    if (!rate) continue; // no row in the price table to compare with
    const shown = option.label.match(/\$([\d.]+) \/ \$([\d.]+) per 1M/);
    assert.ok(shown, option.label);
    assert.deepEqual({ input: Number(shown[1]), output: Number(shown[2]) }, rate, option.value);
  }
});
