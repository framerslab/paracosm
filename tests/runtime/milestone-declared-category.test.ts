/**
 * A milestone runs under the category its scenario declares (#274).
 *
 * The turn loop gave every milestone the first category the knowledge
 * bundle maps on turn 1 and the last on the final turn, whatever the
 * milestone declared. Mars Genesis declares Landfall `infrastructure` and
 * Legacy Assessment `political`, and its bundle maps `environmental` first
 * and `technological` last, so Landfall's outcome read the `environmental`
 * table and Legacy Assessment's the `technological` one. Lunar Outpost's
 * Lunar Arrival and Mission Review ran the same way.
 *
 * Each run here is the real `runSimulation` for two turns, so it plays the
 * scenario's two milestones and makes no Event Director call, with the stub
 * model of helpers/stub-model-mars-run.ts (no network, no paid call). The
 * outcome step reports what it moved in the `outcome` event's
 * `systemDeltas`: a key for every entry of the table it read, and no other
 * key in a run that forged no tool. On the old rule turn 1 of Mars Genesis
 * reports `category: "environmental"` and moves `foodMonthsReserve`,
 * `morale` and `powerKw`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { lunarScenario, marsScenario } from '../../src/engine/scenarios/index.js';
import { EffectRegistry } from '../../src/engine/registries/effects.js';
import type { ScenarioPackage } from '../../src/engine/types.js';
import { runMarsWithStubModel } from './helpers/stub-model-mars-run.js';

interface StreamEvent { type: string; data: Record<string, unknown> }

const CASES: Array<{ label: string; scenario: ScenarioPackage; titles: [string, string] }> = [
  { label: 'Mars Genesis', scenario: marsScenario, titles: ['Landfall', 'Legacy Assessment'] },
  { label: 'Lunar Outpost', scenario: lunarScenario, titles: ['Lunar Arrival', 'Mission Review'] },
];

for (const { label, scenario, titles } of CASES) {
  test(`${label}: turn 1's and the final turn's outcomes run under the categories their milestones declare and read those tables`, async () => {
    const milestones = [scenario.hooks.getMilestoneEvent!(1, 2), scenario.hooks.getMilestoneEvent!(2, 2)];
    assert.deepEqual(milestones.map(m => m?.title), titles, 'the two turns play the scenario\'s two milestones');
    const declared = milestones.map(m => m!.category);
    assert.deepEqual(declared, ['infrastructure', 'political'], 'the scenario declares its milestones infrastructure and political');

    const registry = EffectRegistry.forScenario(scenario);
    const mapped = Object.keys(scenario.knowledge?.categoryMapping ?? {});
    for (const category of declared) assert.ok(registry.categories().includes(category), `the scenario has a ${category} table`);
    assert.notEqual(mapped[0], declared[0], 'the bundle maps another category first, which the old rule took on turn 1');
    assert.notEqual(mapped[mapped.length - 1], declared[1], 'and another last, which it took on the final turn');

    const events: StreamEvent[] = [];
    await runMarsWithStubModel({ scenario, onEvent: event => { events.push(JSON.parse(JSON.stringify(event))); } });

    const outcomes = events.filter(e => e.type === 'outcome');
    assert.deepEqual(outcomes.map(e => e.data.turn), [1, 2], 'one outcome on each turn');
    assert.ok(!events.some(e => e.type === 'forge_attempt'), 'the run forged no tool, so no forge cost joins the table');
    outcomes.forEach((outcome, index) => {
      const category = declared[index];
      assert.equal(outcome.data.category, category, `turn ${outcome.data.turn}'s outcome carries the category ${titles[index]} declares`);
      assert.equal(outcome.data.emergent, false, `turn ${outcome.data.turn}'s event is the milestone`);
      const moved = Object.keys((outcome.data.systemDeltas ?? {}) as Record<string, number>).sort();
      assert.deepEqual(
        moved,
        Object.keys(registry.getBaseEffect(category)).sort(),
        `turn ${outcome.data.turn}'s outcome moves the keys of the ${category} table (read ${JSON.stringify(outcome.data.systemDeltas)})`,
      );
    });
  });
}
