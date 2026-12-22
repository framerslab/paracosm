/**
 * The birth, partnership and despair rates follow morale smoothly (#239).
 *
 * Births and partnerships rise along an S-curve from collapse (morale 0.2
 * and under) to full content (1): births from 0.02 to 0.08 a year while
 * food lasts more than six months, partnerships from 0.03 to 0.10. Despair
 * reads the lower of a person's psych and the colony's morale:
 * `0.05 * (0.5 + emotionality) * (1 - mood)^5` a year from age 18. None
 * steps where the old levels sat: births at morale 0.4, partnerships at
 * 0.35, despair at a psych score of 0.2. The functions are the ones
 * `progressBetweenTurns` rolls against.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  causeHazards, moraleShare, turnHazard, yearlyBirthRate, yearlyDespairRate, yearlyPartnershipRate,
} from '../../src/engine/core/progression.js';
import type { Agent } from '../../src/engine/core/state.js';

function near(actual: number, expected: number, label: string, tolerance = 1e-12): void {
  assert.ok(Math.abs(actual - expected) < tolerance, `${label}: expected ${expected}, got ${actual}`);
}

/** Morale from 0 to 1 in steps of a hundredth. */
const GRID = Array.from({ length: 101 }, (_, i) => i / 100);

/** The largest jump between neighbours on the grid, and whether the rate never falls as morale rises. */
function shape(rate: (m: number) => number): { biggestJump: number; rising: boolean } {
  let biggestJump = 0;
  let rising = true;
  for (let i = 1; i < GRID.length; i++) {
    const d = rate(GRID[i]) - rate(GRID[i - 1]);
    biggestJump = Math.max(biggestJump, Math.abs(d));
    if (d < 0) rising = false;
  }
  return { biggestJump, rising };
}

function person(psychScore: number, emotionality = 0.5): Agent {
  return {
    core: { id: 'col-test', name: 'Test Person', birthTime: 0, marsborn: false, department: 'science', role: 'Specialist' },
    health: { alive: true, psychScore, conditions: [] },
    career: { specialization: 'Test', yearsExperience: 10, rank: 'senior', achievements: [] },
    social: { childrenIds: [], friendIds: [], earthContacts: 3 },
    narrative: { lifeEvents: [], featured: false },
    hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality, honestyHumility: 0.5 },
    hexacoHistory: [],
    memory: { shortTerm: [], longTerm: [], stances: {}, relationships: {} },
  } as unknown as Agent;
}

test('the morale share is an S-curve from 0 at morale 0.2 to 1 at morale 1', () => {
  near(moraleShare(0), 0, 'morale 0');
  near(moraleShare(0.2), 0, 'morale 0.2');
  near(moraleShare(0.4), 0.15625, 'morale 0.4');
  near(moraleShare(0.6), 0.5, 'morale 0.6');
  near(moraleShare(0.8), 0.84375, 'morale 0.8');
  near(moraleShare(0.9), 0.95703125, 'morale 0.9');
  near(moraleShare(1), 1, 'morale 1');
  near(moraleShare(1.5), 1, 'over 1');
  near(moraleShare(-0.5), 0, 'under 0');
  assert.equal(moraleShare(Number.NaN), 0, 'a morale that is not a number reads as collapse');
});

test('the birth rate rises with morale from 0.02 to 0.08 while food lasts, and holds at 0.02 when it does not', () => {
  near(yearlyBirthRate(0, true), 0.02, 'morale 0');
  near(yearlyBirthRate(0.3, true), 0.02 + 0.06 * 0.04296875, 'morale 0.3');
  near(yearlyBirthRate(0.4, true), 0.029375, 'morale 0.4');
  near(yearlyBirthRate(0.6, true), 0.05, 'morale 0.6');
  near(yearlyBirthRate(0.8, true), 0.070625, 'morale 0.8');
  near(yearlyBirthRate(0.9, true), 0.077421875, 'morale 0.9');
  near(yearlyBirthRate(1, true), 0.08, 'morale 1');
  for (const m of GRID) assert.equal(yearlyBirthRate(m, false), 0.02, `short of food at morale ${m}`);
  near(yearlyBirthRate(0.4 + 1e-9, true) - yearlyBirthRate(0.4 - 1e-9, true), 0, 'no step at 0.4', 1e-9);
  const { biggestJump, rising } = shape(m => yearlyBirthRate(m, true));
  assert.ok(rising, 'the birth rate never falls as morale rises');
  // The steepest hundredth of the S-curve moves the share by under 0.019.
  assert.ok(biggestJump < 0.06 * 0.019, `the birth rate jumps ${biggestJump} between two neighbours`);
});

test('the partnership rate rises with morale from 0.03 to 0.10', () => {
  near(yearlyPartnershipRate(0), 0.03, 'morale 0');
  near(yearlyPartnershipRate(0.35), 0.03 + 0.07 * moraleShare(0.35), 'morale 0.35');
  near(yearlyPartnershipRate(0.4), 0.0409375, 'morale 0.4');
  near(yearlyPartnershipRate(0.6), 0.065, 'morale 0.6');
  near(yearlyPartnershipRate(0.8), 0.0890625, 'morale 0.8');
  near(yearlyPartnershipRate(0.9), 0.0969921875, 'morale 0.9');
  near(yearlyPartnershipRate(1), 0.10, 'morale 1');
  near(yearlyPartnershipRate(0.35 + 1e-9) - yearlyPartnershipRate(0.35 - 1e-9), 0, 'no step at 0.35', 1e-9);
  const { biggestJump, rising } = shape(yearlyPartnershipRate);
  assert.ok(rising, 'the partnership rate never falls as morale rises');
  assert.ok(biggestJump < 0.07 * 0.019, `the partnership rate jumps ${biggestJump} between two neighbours`);
});

test('the despair rate reads the lower of psych and morale, near zero for a healthy colony and close to the old rate at the bottom', () => {
  // Emotionality one half: the factor (0.5 + emotionality) is 1.
  near(yearlyDespairRate(1, 1, 0.5), 0, 'psych 1, morale 1');
  near(yearlyDespairRate(1, 0.9, 0.5), 5e-7, 'a content colony');
  near(yearlyDespairRate(1, 0.8, 0.5), 1.6e-5, 'morale 0.8');
  near(yearlyDespairRate(1, 0.6, 0.5), 5.12e-4, 'morale 0.6');
  near(yearlyDespairRate(1, 0.4, 0.5), 3.888e-3, 'morale 0.4');
  near(yearlyDespairRate(1, 0.2, 0.5), 0.016384, 'morale 0.2');
  near(yearlyDespairRate(0.6, 1, 0.5), 5.12e-4, 'psych 0.6 in a colony at full morale');
  near(yearlyDespairRate(0.1, 1, 0.5), 0.0295245, 'psych 0.1 (the old rate gave 0.025)');
  near(yearlyDespairRate(0, 1, 0.5), 0.05, 'psych 0 (the old rate gave 0.05)');
  near(yearlyDespairRate(0.1, 0.9, 1), 1.5 * 0.0295245, 'an emotional person at psych 0.1');
  near(yearlyDespairRate(0.1, 0.9, 0), 0.5 * 0.0295245, 'a calm person at psych 0.1');
  near(yearlyDespairRate(0.6, undefined, 0.5), 5.12e-4, 'a run with no morale reads psych alone');
  near(yearlyDespairRate(0.2 + 1e-9, 1, 0.5) - yearlyDespairRate(0.2 - 1e-9, 1, 0.5), 0, 'no step at psych 0.2', 1e-9);
  const byMorale = shape(m => -yearlyDespairRate(1, m, 0.5));
  assert.ok(byMorale.rising, 'despair never rises as morale rises');
  assert.ok(byMorale.biggestJump < 0.0025, `despair jumps ${byMorale.biggestJump} between two morale neighbours`);
  const byPsych = shape(p => -yearlyDespairRate(p, 1, 0.5));
  assert.ok(byPsych.rising, 'despair never rises as psych rises');
});

test('the despair chance a death roll reads is the yearly despair rate over the turn, from age 18', () => {
  const metrics = { population: 30, morale: 0.6, foodMonthsReserve: 12 };
  near(causeHazards(person(1), metrics, 40, 8).despair, turnHazard(5.12e-4, 8), 'psych 1 at morale 0.6 over eight years');
  near(causeHazards(person(0.1), metrics, 40, 1).despair, 0.0295245, 'psych 0.1 at morale 0.6 over a year');
  assert.equal(causeHazards(person(0.1), metrics, 17, 8).despair, 0, 'under 18');
  assert.equal(causeHazards(person(1), { population: 30, morale: 1 }, 40, 8).despair, 0, 'psych 1 at morale 1');
});
