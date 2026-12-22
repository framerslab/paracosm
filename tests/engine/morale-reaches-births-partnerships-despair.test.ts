/**
 * A leader's morale reaches births, partnerships and despair over the
 * range a run reaches (#239).
 *
 * The three rolls read morale against single levels: births 0.08 a year
 * over morale 0.4 and 0.02 under it, partnerships 0.10 over 0.35 and 0.03
 * under it, and despair only under a psych score of 0.2, which morale
 * pulls psych to only while it is held under 0.5. Over 61 Mars Genesis
 * seeds a leader who loses 0.15 of morale every turn (mean final morale
 * 0.58) and one who gains 0.3 every turn (mean final morale 1) got the
 * same births, partnerships and deaths on every seed (941, 1273 and
 * 1211), because neither colony came near those levels.
 *
 * This test runs the two the way the issue measured them: the scenario's
 * preset roster, 30 people from 2035, `advanceTurn` with its progression
 * hook at the top of each of six eight-year turns, and after each turn
 * `applySystemDeltas` with the leader's morale change, as an event's
 * outcome lands. The two kernels share a seed, a leader and every die; only
 * morale differs. No model call.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationKernel } from '../../src/engine/core/kernel.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { scenarioKeyPersonnel } from '../../src/cli/sim-config.js';

const hook = marsScenario.hooks.progressionHook;
/** Mars turns: the landing in 2035, then a turn every eight years. */
const TURNS: Array<[number, number]> = [[1, 2035], [2, 2043], [3, 2051], [4, 2059], [5, 2067], [6, 2075]];
/** The live pairs' seed, then sixty more. */
const SEEDS = [950, ...Array.from({ length: 60 }, (_, i) => i + 1)];

interface Counts { births: number; partnerships: number; despair: number; deaths: number; finalMorale: number }

/** Six Mars turns on `seed`, morale moved by `change` after each turn's progression. */
function run(seed: number, change: number): Counts {
  const kernel = new SimulationKernel(seed, 'Aria Chen', scenarioKeyPersonnel(marsScenario), {
    startTime: 2035, initialPopulation: 30, scenario: marsScenario,
  });
  for (const [turn, time] of TURNS) {
    kernel.advanceTurn(turn, time, hook);
    kernel.applySystemDeltas({ morale: change });
  }
  const s = kernel.getState();
  const log = s.eventLog;
  return {
    births: log.filter(e => e.type === 'birth').length,
    partnerships: log.filter(e => e.type === 'relationship').length,
    despair: log.filter(e => e.type === 'death' && e.cause === 'despair').length,
    deaths: log.filter(e => e.type === 'death').length,
    finalMorale: s.metrics.morale,
  };
}

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const mean = (xs: number[]) => sum(xs) / xs.length;
/** Four standard errors of the mean of the seed-by-seed differences. */
function fourErrors(diffs: number[]): number {
  const m = mean(diffs);
  const variance = diffs.reduce((s, d) => s + (d - m) ** 2, 0) / (diffs.length - 1);
  return 4 * Math.sqrt(variance / diffs.length);
}

test('on 61 Mars seeds a leader who gains 0.3 of morale a turn gets more births and partnerships, and fewer despair deaths, than one who loses 0.15', (t) => {
  const high = SEEDS.map(seed => run(seed, 0.3));
  const low = SEEDS.map(seed => run(seed, -0.15));
  const total = (rows: Counts[], k: keyof Counts) => sum(rows.map(r => r[k]));
  const seen = (['births', 'partnerships', 'despair', 'deaths'] as const)
    .map(k => `${k} ${total(high, k)} against ${total(low, k)}`).join(', ')
    + `; mean final morale ${mean(high.map(r => r.finalMorale)).toFixed(3)} against ${mean(low.map(r => r.finalMorale)).toFixed(3)}`;
  t.diagnostic(`+0.3 a turn against -0.15 a turn over ${SEEDS.length} seeds: ${seen}`);
  for (const k of ['births', 'partnerships'] as const) {
    const diffs = SEEDS.map((_, i) => high[i][k] - low[i][k]);
    assert.ok(mean(diffs) > fourErrors(diffs), `${k}: the higher-morale colony has no measurably more. ${seen}`);
  }
  assert.ok(total(low, 'despair') > total(high, 'despair'), `despair: the lower-morale colony loses no more people to it. ${seen}`);
});

test('on 61 Mars seeds the births, partnerships and despair deaths of five leaders, printed', (t) => {
  // The rows of the issue's table: a morale change after every turn, from a
  // gain of 0.3 to a loss of 0.3. Printed for the docs; the test above holds
  // the claim.
  for (const change of [0.3, 0.15, 0, -0.15, -0.3]) {
    const rows = SEEDS.map(seed => run(seed, change));
    const total = (k: keyof Counts) => sum(rows.map(r => r[k]));
    t.diagnostic(`${change > 0 ? '+' : ''}${change} a turn: mean final morale ${mean(rows.map(r => r.finalMorale)).toFixed(3)}, births ${total('births')}, partnerships ${total('partnerships')}, deaths ${total('deaths')}, despair ${total('despair')}`);
  }
});
