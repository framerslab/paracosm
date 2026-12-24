/**
 * Settings shows the models a run gets. Each case takes a choice made there,
 * posts what the page posts for it through the server's own reading of a
 * /setup body (normalizeSimulationConfig), and compares the models the server
 * resolves with the table the page draws: every profile, on each provider,
 * with every role put on every model on offer.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDemoCaps, DEFAULT_MODELS, normalizeSimulationConfig, type SimulationSetupPayload } from '../../src/cli/sim-config.js';
import { MODEL_PRICING } from '../../src/runtime/economics/pricing.js';
import { ECONOMICS_PROFILE_OPTIONS } from '../../src/dashboard/src/components/settings/economicsProfiles.js';
import { MODEL_TIERS, modelLabel, OFFERED_MODELS, tierModels, type TieredProvider } from '../../src/dashboard/src/components/settings/modelTiers.js';
import { handPicked, withRole } from '../../src/dashboard/src/components/settings/runChoices.js';
import { chosenRunFields } from '../../src/dashboard/src/components/quickstart/first-screen/effectiveLaunch.js';
import type { ModelChoice } from '../../src/dashboard/src/hooks/useLastLaunchConfig.js';
import { mars, settingsBody } from '../cli/helpers/run-server.js';

const PROVIDERS = ['openai', 'anthropic'] as const;
const PROFILES = ECONOMICS_PROFILE_OPTIONS.map(option => option.value);
const HOSTED = { hostedDemo: true };
const keysFor = (provider: TieredProvider) => ({ [provider]: 'made-up-key' });

/** The run the server makes of a choice, posted with that provider's key alone. */
function served(provider: TieredProvider, choice: ModelChoice) {
  const fields = chosenRunFields(HOSTED, { overrides: keysFor(provider), lastLaunch: null, choice });
  const key = provider === 'openai' ? { apiKey: 'made-up-key' } : { anthropicKey: 'made-up-key' };
  const { actors } = settingsBody(mars);
  return { fields, run: normalizeSimulationConfig({ actors, ...fields, ...key } as SimulationSetupPayload) };
}

test('with nothing chosen Settings shows the server’s own defaults, and a run is sent no choice', () => {
  for (const provider of PROVIDERS) {
    assert.deepEqual(tierModels(provider, 'balanced'), DEFAULT_MODELS[provider], provider);
    const { fields, run } = served(provider, {});
    assert.deepEqual(fields, {});
    assert.deepEqual(run.models, DEFAULT_MODELS[provider]);
  }
});

test('a profile alone posts no models, and the server runs the ones Settings shows', () => {
  for (const provider of PROVIDERS) {
    for (const profileId of PROFILES) {
      const { fields, run } = served(provider, { profileId });
      assert.deepEqual(fields, { provider, economics: { profileId } });
      assert.equal(run.economics.id, profileId);
      assert.deepEqual(run.models, tierModels(provider, profileId), `${provider} ${profileId}`);
    }
    assert.notDeepEqual(tierModels(provider, 'economy'), tierModels(provider, 'balanced'), `${provider}: Economy changes a model`);
    assert.notDeepEqual(tierModels(provider, 'quality'), tierModels(provider, 'balanced'), `${provider}: Quality changes a model`);
  }
});

test('a role changed by hand is the only one posted, and the server runs the table Settings shows with it', () => {
  for (const provider of PROVIDERS) {
    for (const profileId of PROFILES) {
      for (const tier of MODEL_TIERS) {
        for (const model of OFFERED_MODELS[provider]) {
          const own = tierModels(provider, profileId)[tier];
          const choice = withRole({ profileId }, provider, tier, model);
          const { fields, run } = served(provider, choice);
          const where = `${provider} ${profileId}: ${tier} on ${model}`;
          assert.deepEqual(fields.models, model === own ? undefined : { [tier]: model }, where);
          const { changed } = handPicked(choice, provider);
          assert.deepEqual(run.models, tierModels(provider, profileId, changed), where);
          assert.equal(run.models[tier], model, where);
        }
      }
    }
  }
});

test('the event director runs on a commander’s model put there by hand, on the page as on the server, until it has one of its own', () => {
  const [cheapest, , , dearest] = OFFERED_MODELS.openai;
  const own = tierModels('openai', 'balanced');
  const moved = withRole({}, 'openai', 'commander', dearest);
  assert.equal(served('openai', moved).run.models.director, dearest);

  // The model it would have had by itself is a change now, and is posted.
  const apart = withRole(moved, 'openai', 'director', own.director);
  assert.deepEqual(served('openai', apart).fields.models, { commander: dearest, director: own.director });
  assert.equal(served('openai', apart).run.models.director, own.director);

  // Put back, it follows the commander again; the commander put back, both are the profile's.
  assert.deepEqual(handPicked(withRole(apart, 'openai', 'director'), 'openai').changed, { commander: dearest });
  assert.deepEqual(served('openai', withRole(moved, 'openai', 'commander')).run.models, own);
  assert.notEqual(cheapest, own.director);
});

test('a changed role stays through a change of profile, and never goes to the other provider', () => {
  const judge = DEFAULT_MODELS.openai!.departments;
  const changed = withRole({ provider: 'openai' }, 'openai', 'judge', judge);
  for (const profileId of PROFILES) {
    const { fields, run } = served('openai', { ...changed, profileId });
    assert.deepEqual(fields.models, { judge }, profileId);
    assert.deepEqual(run.models, { ...tierModels('openai', profileId), judge }, profileId);
  }
  // The Anthropic key alone sends the run to Anthropic, whatever provider was chosen.
  const { fields, run } = served('anthropic', { ...changed, profileId: 'economy' });
  assert.deepEqual(fields, { provider: 'anthropic', economics: { profileId: 'economy' } });
  assert.deepEqual(run.models, tierModels('anthropic', 'economy'));
});

test('a saved model the provider does not offer is posted for no role', () => {
  const choice: ModelChoice = { byProvider: { openai: { roles: { judge: 'gpt-4o', commander: 'claude-opus-5-5' } } } };
  assert.deepEqual(handPicked(choice, 'openai'), { changed: {}, notOffered: { judge: 'gpt-4o', commander: 'claude-opus-5-5' } });
  const { fields, run } = served('openai', choice);
  assert.deepEqual(fields, {});
  assert.deepEqual(run.models, DEFAULT_MODELS.openai);
  // A change made since leaves the old ones behind.
  assert.deepEqual(withRole(choice, 'openai', 'director', 'gpt-6-luna').byProvider?.openai, { roles: { director: 'gpt-6-luna' } });
});

test('a run on the host’s keys is sent none of the choices, and the server picks the same models with or without them', () => {
  const choice: ModelChoice = { provider: 'openai', profileId: 'quality', webSearch: true, byProvider: { openai: { roles: { judge: 'gpt-6.3-astra' } } } };
  const fields = chosenRunFields(HOSTED, { overrides: { serper: 'made-up-key' }, lastLaunch: null, choice });
  assert.deepEqual(fields, {});
  const body = settingsBody(mars) as unknown as SimulationSetupPayload;
  const run = applyDemoCaps(normalizeSimulationConfig({ ...body, ...fields }));
  assert.deepEqual(run.models, applyDemoCaps(normalizeSimulationConfig(body)).models);
  assert.equal(run.liveSearch, false);
});

test('every model on offer has a price, and the list shows it, cheapest first', () => {
  for (const provider of PROVIDERS) {
    assert.ok(OFFERED_MODELS[provider].length >= 3, provider);
    const inputs = OFFERED_MODELS[provider].map(model => {
      const rate = MODEL_PRICING[model];
      assert.ok(rate, `${model} has no row in MODEL_PRICING`);
      const shown = modelLabel(model).match(/^(\S+) \(\$([\d.]+) in, \$([\d.]+) out\)$/);
      assert.ok(shown, modelLabel(model));
      assert.deepEqual([shown[1], Number(shown[2]), Number(shown[3])], [model, rate.input, rate.output]);
      return rate.input;
    });
    assert.deepEqual(inputs, [...inputs].sort((a, b) => a - b), provider);
  }
});
