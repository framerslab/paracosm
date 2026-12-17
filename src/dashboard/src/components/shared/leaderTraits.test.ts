import test from 'node:test';
import assert from 'node:assert/strict';
import { HEXACO_TRAITS, leaderTraits, traitModelField } from './leaderTraits';

test("a HEXACO leader's card lists the six traits in the home page's order and words", () => {
  const traits = leaderTraits({ hexaco: { openness: 0.95, conscientiousness: 0.35, extraversion: 0.85, agreeableness: 0.55, emotionality: 0.3, honestyHumility: 0.65 } });
  assert.equal(traits.modelName, 'HEXACO');
  assert.deepEqual(traits.rows.map(row => [row.label, row.value]), [
    ['Honesty-Humility', 0.65], ['Emotionality', 0.3], ['Extraversion', 0.85], ['Agreeableness', 0.55], ['Conscientiousness', 0.35], ['Openness', 0.95],
  ]);
  assert.deepEqual(traits.rows.map(row => row.key), HEXACO_TRAITS.map(([key]) => key));
  assert.equal(traitModelField(traits), 'hexaco');
  // The short keys a grid record holds read the same.
  assert.deepEqual(leaderTraits({ hexaco: { HH: 0.65, O: 0.95 } }).rows.map(row => row.label), ['Honesty-Humility', 'Openness']);
});

test('a leader on the ai-agent trait model lists its own axes by their names, never HEXACO labels', () => {
  const traits = leaderTraits({
    hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 },
    traitProfile: { modelId: 'ai-agent', traits: { exploration: 0.8, 'verification-rigor': 0.9, deference: 0.4, 'risk-tolerance': 0.3, transparency: 0.7, 'instruction-following': 0.6 } },
  });
  assert.equal(traits.modelName, 'AI Agent');
  assert.deepEqual(traits.rows.map(row => row.label), ['Exploration', 'Verification rigor', 'Deference', 'Risk tolerance', 'Transparency', 'Instruction following']);
  assert.ok(traits.rows.every(row => !HEXACO_TRAITS.some(([, label]) => label === row.label)));
  assert.equal(traitModelField(traits), 'ai_agent');
  // A model the dashboard does not know reads by its own ids.
  const other = leaderTraits({ traitProfile: { modelId: 'big-five', traits: { 'need-for-closure': 0.2 } } });
  assert.deepEqual([other.modelName, other.rows[0].label, traitModelField(other)], ['Big five', 'Need for closure', 'other']);
});

test('a leader with no recorded scores has no rows, so its card shows no empty bars', () => {
  for (const leader of [{}, { hexaco: {} }, { hexaco: { openness: 0, conscientiousness: 0 } }, { hexaco: { openness: 'high' } }]) {
    const traits = leaderTraits(leader);
    assert.deepEqual(traits.rows, [], JSON.stringify(leader));
    assert.equal(traitModelField(traits), 'none');
  }
});
