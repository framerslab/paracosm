import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isStrike, leaveGranted, mustLeave } from '../../../src/runtime/conversation-twin/session-rules.js';

const LIMITS = { maxSlots: 12, minSlotBeforeLeave: 5, goalCloseFrom: 11 };
const feels = (frustration: number) => ({ frustration, satisfiedSoFar: 3 });

describe('strikes and leaving', () => {
  it('counts a reply as a strike from a frustration of 2, and no reply as none', () => {
    assert.deepEqual([null, feels(0), feels(1), feels(2), feels(3)].map(isStrike), [false, false, false, true, true]);
  });

  it('makes the twin leave from slot 5 once its strikes reach its patience', () => {
    assert.equal(mustLeave(LIMITS, 4, 2, 2), false);
    assert.equal(mustLeave(LIMITS, 5, 1, 2), false);
    assert.equal(mustLeave(LIMITS, 5, 2, 2), true);
    assert.equal(mustLeave(LIMITS, 5, 3, 2), true);
  });

  it('grants a wish to leave for used-up patience, or for a goal done late and without frustration', () => {
    const cases: [slot: number, frustration: number, strikes: number, granted: 'patience' | 'goal' | null][] = [
      [4, 3, 2, null], // too early, whatever the strikes
      [5, 3, 2, 'patience'], // the reply that reaches the count
      [10, 0, 0, null], // nothing wrong and too early for a goal
      [11, 1, 0, 'goal'],
      [11, 2, 1, null], // frustrated, with patience left
      [12, 2, 2, 'patience'],
    ];
    for (const [slot, frustration, strikes, granted] of cases) {
      assert.equal(leaveGranted(LIMITS, slot, feels(frustration), strikes, 2), granted, `slot ${slot}, frustration ${frustration}`);
    }
  });

  it('keeps the two rules apart, so either can start earlier or be switched off alone', () => {
    const early = { ...LIMITS, goalCloseFrom: 3 };
    assert.equal(leaveGranted(early, 2, feels(0), 0, 2), null);
    assert.equal(leaveGranted(early, 3, feels(0), 0, 2), 'goal');
    const noPatienceRule = { ...LIMITS, minSlotBeforeLeave: 13 };
    assert.equal(leaveGranted(noPatienceRule, 11, feels(0), 2, 2), 'goal');
    assert.equal(leaveGranted(noPatienceRule, 12, feels(3), 3, 2), null);
    const noGoalRule = { ...LIMITS, goalCloseFrom: 13 };
    assert.equal(leaveGranted(noGoalRule, 12, feels(0), 0, 2), null);
    assert.equal(leaveGranted(noGoalRule, 5, feels(3), 2, 2), 'patience');
  });
});
