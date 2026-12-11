/**
 * The Leaders section's figures: each trait's gap between two leaders and
 * the widest, the step of the arrow keys, and each trait's highest and
 * lowest leader from three leaders.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { steppedTrait, traitGaps, traitSpread, twoPlaces } from './LeadersEditor.js';

const mars = JSON.parse(readFileSync(new URL('../../../../../../scenarios/mars.json', import.meta.url), 'utf8')) as {
  presets: Array<{ id: string; leaders: Array<{ name: string; hexaco: Record<string, number> }> }>;
};
const [aria, dietrich] = mars.presets.find(preset => preset.id === 'default')!.leaders;

test('Mars Genesis: Openness is the widest gap, 0.70; after Aria Chen\'s Openness goes to 0.5 it is Conscientiousness, 0.62', () => {
  const before = traitGaps(aria.hexaco, dietrich.hexaco);
  assert.equal(before.widest, 'openness');
  assert.equal(twoPlaces(before.gaps.openness!), '0.70');
  const after = traitGaps({ ...aria.hexaco, openness: 0.5 }, dietrich.hexaco);
  assert.equal(twoPlaces(after.gaps.openness!), '0.25');
  assert.equal(after.widest, 'conscientiousness');
  assert.equal(twoPlaces(after.gaps.conscientiousness!), '0.62');
});

test('Up and Down move a figure by 0.05 from where it stands and stop at 0 and 1', () => {
  assert.equal(steppedTrait(0.97, -1), 0.92);
  assert.equal(steppedTrait(0.97, 1), 1);
  assert.equal(steppedTrait(1, 1), 1);
  assert.equal(steppedTrait(0.02, -1), 0);
  assert.equal(steppedTrait(0.35, 1), 0.4);
});

test('from three leaders each trait names its highest and lowest leader in words', () => {
  const leaders = [
    { name: 'Aria Chen', traits: { openness: 0.95 } },
    { name: 'Dietrich Voss', traits: { openness: 0.25 } },
    { name: 'Ada Reyes', traits: { openness: 0.5 } },
  ];
  assert.equal(traitSpread(leaders, 'openness'), 'highest Aria Chen 0.95 · lowest Dietrich Voss 0.25');
  assert.equal(traitSpread(leaders, 'emotionality'), null);
});
