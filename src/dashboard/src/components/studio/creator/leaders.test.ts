/**
 * The Leaders section's figures: each trait's gap between two leaders and
 * the widest, the step of the arrow keys, each trait's highest and lowest
 * leader from three leaders, what a trait field's text writes, and where the
 * open leader stands after a move or a removal.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { followMove, followRemove, removeOff, traitGaps, traitSpread, traitsOf, twoPlaces } from './LeadersEditor.js';
import { steppedTrait, traitWrite } from '../../quickstart/first-screen/scoreField.js';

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

test('a figure outside 0 to 1 is never the widest gap, the highest or the lowest', () => {
  const traits = traitsOf({ hexaco: { openness: 5, conscientiousness: -1, extraversion: 0.85, agreeableness: '0.5' } });
  assert.deepEqual(traits, { extraversion: 0.85 });
  const { widest, gaps } = traitGaps(traitsOf({ hexaco: { openness: 5, extraversion: 0.9 } }), traitsOf({ hexaco: { openness: 0.1, extraversion: 0.2 } }));
  assert.equal(widest, 'extraversion');
  assert.equal(gaps.openness, undefined);
  const spread = [
    { name: 'Aria Chen', traits: traitsOf({ hexaco: { openness: 7 } }) },
    { name: 'Dietrich Voss', traits: traitsOf({ hexaco: { openness: 0.25 } }) },
    { name: 'Ada Reyes', traits: traitsOf({ hexaco: { openness: 0.5 } }) },
  ];
  assert.equal(traitSpread(spread, 'openness'), 'highest Ada Reyes 0.50 · lowest Dietrich Voss 0.25');
});

test('a trait field writes .5 and 0. as figures, an empty field takes the trait out, and a lone point waits', () => {
  assert.deepEqual(traitWrite('.5'), { figure: 0.5 });
  assert.deepEqual(traitWrite('0.'), { figure: 0 });
  assert.deepEqual(traitWrite('0.35'), { figure: 0.35 });
  assert.deepEqual(traitWrite('1'), { figure: 1 });
  assert.equal(traitWrite(''), 'clear');
  assert.equal(traitWrite('.'), null);
});

test('the open leader stays the same leader when one moves or is removed', () => {
  // Aria Chen open at 0 moves down: she is at 1.
  assert.equal(followMove(0, 0, 1), 1);
  // Dietrich Voss open at 1; Aria Chen moves down past him: he is at 0.
  assert.equal(followMove(1, 0, 1), 0);
  // Ada Reyes open at 2; Dietrich Voss moves up from 1 to 0: Ada stays at 2.
  assert.equal(followMove(2, 1, 0), 2);
  // The third moves up past the open second: it is at 2.
  assert.equal(followMove(1, 2, 1), 2);
  assert.equal(followMove(null, 0, 1), null);
  assert.equal(followRemove(2, 0), 1);
  assert.equal(followRemove(1, 1), null);
  assert.equal(followRemove(0, 2), 0);
});

test('Remove is off at the pair a run starts with, and on for one leader and from three', () => {
  assert.equal(removeOff(2), 'A run needs 2 leaders.');
  assert.equal(removeOff(1), undefined);
  assert.equal(removeOff(3), undefined);
});
