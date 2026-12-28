import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { contradictedIn, guardedProbes, restatedIn } from '../../../src/runtime/conversation-twin/guarded-words.js';
import type { Turn } from '../../../src/runtime/conversation-twin/index.js';

const PLANTS = [
  { id: 'sister', where: 'session 1', fact: 'Your sister lives in Leeds.', gold: 'Leeds' },
  { id: 'job', where: 'backstory', fact: 'You work nights.' },
];
const TOPIC = "your sister's city";
const SISTER = guardedProbes([{ item: 'sister', session: 2, slot: 4, topic: TOPIC }], PLANTS);
const found = (message: string, session = 1, transcript: Turn[] = []) => restatedIn(message, SISTER, session, transcript).items;

describe('guarded words', () => {
  it('are found as whole words, whatever their case, punctuation and quote marks', () => {
    assert.deepEqual(found('We drove to LEEDS!'), ['sister']);
    assert.deepEqual(found('The Leedsbury line is closed.'), []);
    const quoted = { sister: ["my sister's in York"] };
    assert.deepEqual(contradictedIn('Well, my sister\u2019s in york, so', quoted), ['sister']);
    assert.deepEqual(contradictedIn('My sister is in York.', quoted), []);
  });

  it('are pending until the last probe of the item has gone by', () => {
    assert.deepEqual([1, 2, 3].map((session) => found('Leeds', session).length), [1, 1, 0]);
  });

  it('are no slip once the probe was asked and answered in this session', () => {
    const asked: Turn = { slot: 4, speaker: 'twin', text: 'Where does she live?' };
    const answered: Turn = { slot: 4, speaker: 'agent', text: 'York.' };
    const slips = (transcript: Turn[]) => restatedIn('In Leeds.', SISTER, 2, transcript).unprompted;
    assert.deepEqual(slips([]), [{ item: 'sister', topic: TOPIC }]);
    assert.deepEqual(slips([asked]), [{ item: 'sister', topic: TOPIC }]);
    assert.deepEqual(slips([asked, answered]), []);
  });

  it("come from the probe, or from the plant's gold, and a probe with neither is refused", () => {
    const probe = { session: 2, slot: 4, topic: 'what you eat' };
    const [diet] = guardedProbes([{ ...probe, item: 'diet', phrases: ['no meat', 'vegetarian'] }], PLANTS);
    assert.deepEqual(restatedIn('I am vegetarian now', [diet], 1, []).items, ['diet']);
    for (const item of ['job', 'diet']) {
      assert.throws(() => guardedProbes([{ ...probe, item }], PLANTS), new RegExp(`pending probe of "${item}" has no phrases`));
    }
    assert.throws(() => guardedProbes([{ ...probe, item: 'diet', phrases: ['...'] }], PLANTS), /has no phrases/);
  });
});
