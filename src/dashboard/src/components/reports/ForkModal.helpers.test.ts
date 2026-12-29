/**
 * Unit tests for ForkModal.helpers (Tier 2 Spec 2B).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveLeaderPresets, parentRunLeaders, estimateForkCost, parseCustomEvents, inspectCustomEventLines, canForkAtTurn, forkFinalTurn, forkRunLimits, forkParentForPost } from './ForkModal.helpers.js';
import { marsScenario } from '../../../../engine/scenarios/index.js';
import type { ActorConfig } from '../../../../engine/types.js';

function fakeCustom(name: string): ActorConfig {
  return {
    name,
    archetype: 'Session',
    unit: 'Session Unit',
    hexaco: {
      openness: 0.5,
      conscientiousness: 0.5,
      extraversion: 0.5,
      agreeableness: 0.5,
      emotionality: 0.5,
      honestyHumility: 0.5,
    },
    instructions: '',
  };
}

test('resolveLeaderPresets: Mars scenario exposes at least one well-formed preset leader', () => {
  const presets = resolveLeaderPresets(marsScenario);
  assert.ok(presets.length > 0, 'Mars ships with preset leaders');
  for (const p of presets) {
    assert.ok(p.name && p.archetype, 'leader has name + archetype');
    assert.ok(p.hexaco && typeof p.hexaco.openness === 'number', 'leader has HEXACO profile');
    assert.equal(p.unit, 'Forked Branch', 'unit filled in with fork-branch label');
  }
});

test('resolveLeaderPresets: scenario with no presets and no customs returns []', () => {
  const empty = { ...marsScenario, presets: [] } as typeof marsScenario;
  const presets = resolveLeaderPresets(empty);
  assert.deepEqual(presets, []);
});

test('resolveLeaderPresets: incomplete HEXACO records are normalized with neutral defaults', () => {
  const scenario = {
    ...marsScenario,
    presets: [{
      id: 'partial',
      label: 'Partial',
      leaders: [{
        name: 'Partial Leader',
        archetype: 'Partial',
        hexaco: { openness: 0.9 },
        description: 'Check the stores.',
        instructions: '',
      }],
    }],
  } as typeof marsScenario;
  const [leader] = resolveLeaderPresets(scenario);
  const posted = JSON.parse(JSON.stringify({ actors: [leader] }));
  assert.equal(Object.hasOwn(posted.actors[0], 'instructions'), false);
  assert.equal(posted.actors[0].description, 'Check the stores.');
  assert.equal(leader.hexaco?.openness, 0.9);
  assert.equal(leader.hexaco?.conscientiousness, 0.5);
  assert.equal(leader.hexaco?.honestyHumility, 0.5);
});

test('resolveLeaderPresets: session customs are appended after presets', () => {
  const custom = fakeCustom('Custom Leader');
  const presets = resolveLeaderPresets(marsScenario, [custom]);
  assert.equal(presets[presets.length - 1].name, 'Custom Leader');
});

test('resolveLeaderPresets: a scenario with no presets is forked with the run\'s own leaders', () => {
  const compiled = { ...marsScenario, presets: [] } as typeof marsScenario;
  const leaders = resolveLeaderPresets(compiled, [], [fakeCustom('Mayor Elena Maris'), fakeCustom('Director Jonah Rook')]);
  assert.deepEqual(leaders.map(l => l.name), ['Mayor Elena Maris', 'Director Jonah Rook']);
  assert.ok(leaders.every(l => l.unit === 'Forked Branch'));
});

test('resolveLeaderPresets: the run\'s leaders come first, and a name the presets share stands once', () => {
  const [first, second] = resolveLeaderPresets(marsScenario);
  const leaders = resolveLeaderPresets(marsScenario, [fakeCustom(first.name)], [fakeCustom(second.name)]);
  assert.equal(leaders[0].name, second.name);
  assert.equal(new Set(leaders.map(l => l.name)).size, leaders.length);
  assert.equal(leaders.filter(l => l.name === first.name).length, 1);
});

test('resolveLeaderPresets: a run\'s leader the presets hold keeps the preset\'s written orders', () => {
  const [first] = resolveLeaderPresets(marsScenario);
  const fromRun = { ...fakeCustom(first.name), instructions: undefined } as unknown as ActorConfig;
  const [leader] = resolveLeaderPresets(marsScenario, [], [fromRun]);
  assert.equal(leader.name, first.name);
  assert.equal(leader.instructions, first.instructions);
  assert.equal(leader.archetype, first.archetype);
});

test('resolveLeaderPresets: a run\'s leader with neither a HEXACO nor a trait profile is not offered with made-up traits', () => {
  const compiled = { ...marsScenario, presets: [] } as typeof marsScenario;
  const noProfile = { ...fakeCustom('Trait Model Leader'), hexaco: undefined } as unknown as ActorConfig;
  assert.deepEqual(resolveLeaderPresets(compiled, [], [noProfile]).map(l => l.name), []);
});

const agentTraits = { exploration: 0.8, 'verification-rigor': 0.3, deference: 0.4, 'risk-tolerance': 0.7, transparency: 0.6, 'instruction-following': 0.5 };

test('resolveLeaderPresets: a run\'s leader on another trait model is offered with its own trait profile', () => {
  const compiled = { ...marsScenario, presets: [] } as typeof marsScenario;
  const agent = { ...fakeCustom('Atlas'), hexaco: undefined, traitProfile: { modelId: 'ai-agent', traits: agentTraits } } as unknown as ActorConfig;
  const [leader] = resolveLeaderPresets(compiled, [], [agent]);
  assert.equal(leader?.name, 'Atlas');
  assert.deepEqual(leader?.traitProfile, { modelId: 'ai-agent', traits: agentTraits });
  assert.equal(leader?.hexaco, undefined, 'no HEXACO traits are made up for it');
  assert.equal(leader?.unit, 'Forked Branch');
});

/** A run's artifact as the turn loop writes it, with the leader it records. */
function runOf(scenarioId: string, leader: Record<string, unknown> | undefined) {
  return {
    metadata: { runId: 'run-a', scenario: { id: scenarioId, name: scenarioId }, mode: 'turn-loop', startedAt: '2026-12-15T09:00:00.000Z' },
    scenarioExtensions: { paracosmInternal: { simulation: `${scenarioId}-v3`, ...(leader ? { leader } : {}) } },
  } as unknown as Parameters<typeof parentRunLeaders>[0];
}

const startingHexaco = { openness: 0.6, conscientiousness: 0.7, extraversion: 0.4, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.8 };

test('parentRunLeaders: the run being forked lends its recorded leader, written orders and authorship included', () => {
  const parent = runOf('what-if-flood', {
    name: 'Mayor Elena Maris', archetype: 'Crisis Coordinator', unit: 'City Hall',
    aiAuthorship: { model: 'stub', fields: ['archetype', 'instructions'] },
    hexaco: { ...startingHexaco, openness: 0.9 }, hexacoBaseline: startingHexaco,
    instructions: 'Keep the water ration until the pumps are fixed.',
  });
  const [leader, ...rest] = parentRunLeaders(parent);
  assert.equal(rest.length, 0);
  assert.equal(leader.name, 'Mayor Elena Maris');
  assert.equal(leader.archetype, 'Crisis Coordinator');
  assert.equal(leader.instructions, 'Keep the water ration until the pumps are fixed.');
  assert.deepEqual(leader.hexaco, startingHexaco, 'the leader starts the fork as the run was given it');
  assert.deepEqual(leader.aiAuthorship, { model: 'stub', fields: ['archetype', 'instructions'] });
});

test('parentRunLeaders: a run\'s recorded orders reach the fork when the page\'s scenario has no presets', () => {
  const compiled = { ...marsScenario, presets: [] } as typeof marsScenario;
  const parent = runOf('what-if-flood', {
    name: 'Mayor Elena Maris', archetype: 'Crisis Coordinator', unit: 'City Hall', hexacoBaseline: startingHexaco,
    instructions: 'Keep the water ration until the pumps are fixed.',
  });
  const [leader] = resolveLeaderPresets(compiled, [], parentRunLeaders(parent));
  assert.equal(leader?.instructions, 'Keep the water ration until the pumps are fixed.');
});

test('parentRunLeaders: a run of another scenario still lends its leader', () => {
  const parent = runOf('lunar-outpost', { name: 'Director Jonah Rook', archetype: 'Continuity Operator', unit: 'Port Authority', hexaco: startingHexaco });
  assert.deepEqual(parentRunLeaders(parent).map(l => l.name), ['Director Jonah Rook']);
  assert.deepEqual(parentRunLeaders(parent)[0].hexaco, startingHexaco, 'a record with no starting profile lends the one it holds');
});

test('parentRunLeaders: a leader on another trait model is lent with its trait profile', () => {
  const parent = runOf('what-if-ops', {
    name: 'Atlas', archetype: 'Autonomous Planner', unit: 'Ops',
    hexaco: startingHexaco, hexacoBaseline: {},
    traitProfile: { modelId: 'ai-agent', traits: agentTraits },
  });
  const [leader] = parentRunLeaders(parent);
  assert.deepEqual(leader.traitProfile, { modelId: 'ai-agent', traits: agentTraits });
  assert.equal(leader.hexaco, undefined, 'its HEXACO view was projected from the trait profile, not given');
});

test('parentRunLeaders: a parent run with two branch artifacts offers both leaders, each with its own orders', () => {
  const maris = runOf('what-if-flood', {
    name: 'Mayor Elena Maris', archetype: 'Crisis Coordinator', unit: 'City Hall', hexacoBaseline: startingHexaco,
    instructions: 'Keep the water ration until the pumps are fixed.',
  });
  const rook = runOf('what-if-flood', {
    name: 'Director Jonah Rook', archetype: 'Continuity Operator', unit: 'Port Authority', hexacoBaseline: startingHexaco,
    instructions: 'Open the port to relief ships first.',
  });
  const compiled = { ...marsScenario, presets: [] } as typeof marsScenario;
  // The parent is one branch's artifact; the run holds both, the parent's among them.
  const leaders = resolveLeaderPresets(compiled, [], parentRunLeaders(rook, [maris, rook]));
  assert.deepEqual(leaders.map(l => [l.name, l.instructions]), [
    ['Director Jonah Rook', 'Open the port to relief ships first.'],
    ['Mayor Elena Maris', 'Keep the water ration until the pumps are fixed.'],
  ]);
});

test('parentRunLeaders: a run of the presets\' leaders lists each preset once', () => {
  const [first, second] = resolveLeaderPresets(marsScenario);
  const branch = (name: string) => runOf('mars-genesis', { name, archetype: 'Recorded', unit: 'Colony', hexacoBaseline: startingHexaco });
  const leaders = resolveLeaderPresets(marsScenario, [], parentRunLeaders(branch(first.name), [branch(first.name), branch(second.name)]));
  assert.equal(new Set(leaders.map(l => l.name)).size, leaders.length);
  assert.deepEqual(leaders.slice(0, 2).map(l => l.name), [first.name, second.name]);
  assert.equal(leaders.length, resolveLeaderPresets(marsScenario).length);
});

test('parentRunLeaders: a run that records no leader lends none', () => {
  assert.deepEqual(parentRunLeaders(runOf('mars-genesis', undefined)), []);
  assert.deepEqual(parentRunLeaders({ metadata: { runId: 'run-b' } } as unknown as Parameters<typeof parentRunLeaders>[0]), []);
  assert.deepEqual(parentRunLeaders(runOf('mars-genesis', { archetype: 'No Name' })), []);
});

test('resolveLeaderPresets: a run\'s leader keeps its recorded authorship, without the fork\'s own unit', () => {
  const compiled = { ...marsScenario, presets: [] } as typeof marsScenario;
  const written = { ...fakeCustom('Mayor Elena Maris'), aiAuthorship: { model: 'stub', fields: ['name', 'unit', 'archetype'] } } as unknown as ActorConfig;
  const [leader] = resolveLeaderPresets(compiled, [], [written]);
  assert.deepEqual((leader as { aiAuthorship?: { fields: string[] } }).aiAuthorship?.fields, ['name', 'archetype']);
});

test('estimateForkCost: 3 turns remaining on OpenAI economy', () => {
  const cost = estimateForkCost(3, 6, 'economy', 'openai');
  assert.match(cost, /^~\$0\.\d{2}$/, `expected "~$0.xx", got ${cost}`);
});

test('estimateForkCost: a whole economy run lies within what measured runs cost', () => {
  // One leader's 6 turns on the hosted demo cost 0.2898, 0.4499, 0.5609
  // and 1.0529 USD in the pairs of 30 October and 1 November 2026.
  const cost = Number(estimateForkCost(0, 6, 'economy', 'openai').replace('~$', ''));
  assert.ok(cost >= 0.2898 && cost <= 1.0529, `six turns priced at ${cost}`);
});

test('estimateForkCost: 6 turns remaining on Anthropic quality rounds up cleanly', () => {
  const cost = estimateForkCost(0, 6, 'quality', 'anthropic');
  assert.match(cost, /^~\$4\.\d{2}$/, `expected ~$4.xx, got ${cost}`);
});

test('estimateForkCost: zero-turn fork at max reports near-zero', () => {
  const cost = estimateForkCost(6, 6, 'quality', 'anthropic');
  assert.equal(cost, '~$0.00');
});

test('parseCustomEvents: valid lines produce structured events', () => {
  const input = '3: Dust storm: A 72-hour storm cuts solar output.\n5: Supply drop: Relief arrives.';
  const events = parseCustomEvents(input);
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], {
    turn: 3,
    title: 'Dust storm',
    description: 'A 72-hour storm cuts solar output.',
  });
  assert.equal(events[1].turn, 5);
  assert.equal(events[1].title, 'Supply drop');
});

test('parseCustomEvents: empty, whitespace, and malformed lines are dropped', () => {
  const input = '\n  \nnot a valid line\n: missing turn: x\n4: valid: yes';
  const events = parseCustomEvents(input);
  assert.equal(events.length, 1);
  assert.equal(events[0].turn, 4);
  assert.equal(events[0].title, 'valid');
  assert.equal(events[0].description, 'yes');
});

test('inspectCustomEventLines: explains every unusable line and keeps the first and last playable years', () => {
  const maxTurns = marsScenario.setup.defaultTurns;
  const input = [
    '3: Supply drop: Relief arrives with 3 months of food.',
    '2: Dust storm: Solar output drops.',
    '  ',
    '4: Survey: Check the reserve: water first.',
    `${maxTurns}: Arrival: The next crew lands.`,
    `${maxTurns + 1}: Handover: The new crew takes over.`,
    'No event fields',
  ].join('\n');

  assert.deepEqual(inspectCustomEventLines(input, 3, maxTurns), [
    { lineNumber: 1, status: 'before-fork', turn: 3 },
    { lineNumber: 2, status: 'before-fork', turn: 2 },
    { lineNumber: 4, status: 'used', event: { turn: 4, title: 'Survey', description: 'Check the reserve: water first.' } },
    { lineNumber: 5, status: 'used', event: { turn: maxTurns, title: 'Arrival', description: 'The next crew lands.' } },
    { lineNumber: 6, status: 'after-fork', turn: maxTurns + 1 },
    { lineNumber: 7, status: 'malformed' },
  ]);
});

test('canForkAtTurn: no fork at the run\'s last turn, where nothing is left to run', () => {
  // The Reports tab offered a fork at turn 6 of a 6-turn run and posted
  // turns 6; /setup answers 400 for it, so the button must not be there.
  const parent = {
    trajectory: { timepoints: [1, 2, 3, 4, 5, 6].map(t => ({ t })) },
    scenarioExtensions: { kernelSnapshotsPerTurn: [1, 2, 3, 4, 5, 6].map(turn => ({ turn })) },
  };
  assert.equal(forkFinalTurn(parent), 6);
  assert.equal(canForkAtTurn(parent, 5), true);
  assert.equal(canForkAtTurn(parent, 6), false);
  assert.equal(canForkAtTurn(parent, 7), false);
  // A turn with no snapshot cannot be forked.
  assert.equal(canForkAtTurn({ ...parent, scenarioExtensions: { kernelSnapshotsPerTurn: [{ turn: 2 }] } }, 3), false);
  assert.equal(canForkAtTurn({ trajectory: parent.trajectory }, 3), false);
  // Without timepoints the last snapshot is the final turn.
  assert.equal(forkFinalTurn({ scenarioExtensions: parent.scenarioExtensions }), 6);
  assert.equal(canForkAtTurn({ scenarioExtensions: parent.scenarioExtensions }, 6), false);
});

test('forkFinalTurn: a forked run counts its turns from its snapshots', () => {
  // A run forked at turn 3 of 6 holds timepoints for turns 4 to 6 only,
  // while its snapshots keep the absolute turns.
  const child = {
    trajectory: { timepoints: [4, 5, 6].map(t => ({ t })) },
    scenarioExtensions: { kernelSnapshotsPerTurn: [4, 5, 6].map(turn => ({ turn })) },
  };
  assert.equal(forkFinalTurn(child), 6);
  assert.equal(canForkAtTurn(child, 4), true);
  assert.equal(canForkAtTurn(child, 5), true);
  assert.equal(canForkAtTurn(child, 6), false);
});

test('forkRunLimits: a fork on the hosted demo\'s keys ends at the turn cap and keeps one custom event a turn', () => {
  // Reports posts a fork with no provider key, so on the hosted demo the
  // host pays and /setup ends the fork at the demo's turn cap and keeps the
  // first custom event of each turn (applyDemoCaps).
  const turns = Array.from({ length: marsScenario.setup.defaultTurns }, (_, index) => index + 1);
  const parent = {
    trajectory: { timepoints: turns.map(t => ({ t })) },
    scenarioExtensions: { kernelSnapshotsPerTurn: turns.map(turn => ({ turn })) },
  };
  const finalTurn = marsScenario.setup.defaultTurns;
  const cap = finalTurn - 1;
  const hosted = { hostedDemo: true, demoCaps: { maxTurns: cap } };

  assert.deepEqual(forkRunLimits(parent, hosted), { finalTurn: cap, onePerTurn: true });
  assert.deepEqual(forkRunLimits(parent, { hostedDemo: false, demoCaps: { maxTurns: cap } }), { finalTurn, onePerTurn: false });
  assert.deepEqual(forkRunLimits(parent), { finalTurn, onePerTurn: false });
  assert.deepEqual(forkRunLimits(parent, { hostedDemo: true, demoCaps: { maxTurns: finalTurn + 4 } }), { finalTurn, onePerTurn: true });
  assert.equal(canForkAtTurn(parent, cap - 1, hosted), true);
  assert.equal(canForkAtTurn(parent, cap, hosted), false);
  assert.equal(canForkAtTurn(parent, cap), true);

  const input = [
    '4: Supply drop: Relief arrives with 3 months of food.',
    '4: Dust storm: Solar output drops.',
    `${cap}: Arrival: The next crew lands.`,
    `${cap + 1}: Handover: The new crew takes over.`,
  ].join('\n');
  const { finalTurn: hostedFinal, onePerTurn } = forkRunLimits(parent, hosted);
  assert.deepEqual(inspectCustomEventLines(input, 3, hostedFinal, { onePerTurn }), [
    { lineNumber: 1, status: 'used', event: { turn: 4, title: 'Supply drop', description: 'Relief arrives with 3 months of food.' } },
    { lineNumber: 2, status: 'same-turn', turn: 4, firstLineNumber: 1 },
    { lineNumber: 3, status: 'used', event: { turn: cap, title: 'Arrival', description: 'The next crew lands.' } },
    { lineNumber: 4, status: 'after-fork', turn: cap + 1 },
  ]);
  // Off the host's keys a turn keeps every event, through the parent's final turn.
  assert.deepEqual(inspectCustomEventLines(input, 3, finalTurn).map(line => line.status), ['used', 'used', 'used', 'used']);
});

test('forkParentForPost: the fork posts the end-of-turn snapshots it branches from and leaves out the ones only replay reads', () => {
  const parent = {
    metadata: { runId: 'run-a' },
    scenarioExtensions: {
      kernelSnapshotsPerTurn: [{ turn: 1 }, { turn: 2 }],
      kernelSnapshotAtStart: { turn: 0 },
      kernelSnapshotsAfterProgression: [{ turn: 1 }, { turn: 2 }],
      paracosmInternal: { simulation: 'mars-genesis-v3' },
    },
  };
  const posted = forkParentForPost(parent);
  assert.deepEqual(posted.scenarioExtensions, {
    kernelSnapshotsPerTurn: [{ turn: 1 }, { turn: 2 }],
    paracosmInternal: { simulation: 'mars-genesis-v3' },
  });
  assert.equal(posted.metadata.runId, 'run-a');
  assert.ok('kernelSnapshotsAfterProgression' in parent.scenarioExtensions, 'the run the page holds keeps them');
  assert.equal(forkFinalTurn(posted), 2);
});

test('forkParentForPost: the fork posts each forge without its trace, and the run the page holds keeps it', () => {
  const forgeAttempts = [{ name: 'site_score', approved: true, trace: { outcome: 'approved', stage: 'approved' } }, { name: 'older', approved: false }];
  const parent = { scenarioExtensions: { paracosmInternal: { simulation: 'mars-genesis-v3', forgeAttempts } } };
  assert.deepEqual(forkParentForPost(parent).scenarioExtensions, {
    paracosmInternal: { simulation: 'mars-genesis-v3', forgeAttempts: [{ name: 'site_score', approved: true }, { name: 'older', approved: false }] },
  });
  assert.ok('trace' in parent.scenarioExtensions.paracosmInternal.forgeAttempts[0]);
});
