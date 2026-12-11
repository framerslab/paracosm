import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type { RunArtifact } from '../../src/engine/schema/index.js';
import { TWIN_RUN_TURNS, TWIN_SCENARIO_ID } from '../../src/server/digital-twin-example.js';
import { DEFAULT_DIGITAL_TWIN_LEADER } from '../../src/server/routes/quickstart.js';
import {
  DECISION_MAX,
  buildRecording,
  choiceText,
  decisionLine,
} from '../../scripts/record-twin-recording.js';

const raw = JSON.parse(readFileSync(new URL(`../../scenarios/${TWIN_SCENARIO_ID}.json`, import.meta.url), 'utf-8'));
const scenario = { id: TWIN_SCENARIO_ID, name: raw.labels.name as string };

/** The world's measures at the scenario's start, by id: a run's snapshot carries these keys. */
const startMetrics: Record<string, number> = Object.fromEntries(
  Object.entries(raw.world.metrics as Record<string, { initial: number }>).map(([id, m]) => [id, m.initial]),
);

/** A saved run shaped as the engine writes it, with no model call behind it. */
function run(overrides: {
  runId?: string;
  seed?: number;
  scenarioId?: string;
  subjectId?: string;
  interventionId?: string | null;
  actor?: string;
  turns?: number;
  choices?: string[][];
  providerError?: RunArtifact['providerError'];
  aborted?: boolean;
} = {}): RunArtifact {
  const turns = overrides.turns ?? TWIN_RUN_TURNS;
  const times = Array.from({ length: turns }, (_, i) => i * 2 + 1);
  const choices = overrides.choices ?? times.map((_, i) => [`Choose option_a (Step ${i + 1} words).`]);
  const interventionId = overrides.interventionId === undefined ? 'three-step-setup' : overrides.interventionId;
  return {
    metadata: {
      runId: overrides.runId ?? 'run-treated',
      scenario: { id: overrides.scenarioId ?? TWIN_SCENARIO_ID, name: scenario.name },
      seed: overrides.seed ?? 11,
      mode: 'turn-loop',
      startedAt: '2026-12-11T01:52:58.763Z',
    },
    trajectory: {
      timeUnit: { singular: 'day', plural: 'days' },
      points: [],
      timepoints: times.map((time) => ({ time, label: `Day ${time}`, worldSnapshot: { metrics: { ...startMetrics } } })),
    },
    decisions: times.flatMap((time, i) => (choices[i] ?? []).map((choice) => ({
      time,
      actor: overrides.actor ?? DEFAULT_DIGITAL_TWIN_LEADER.name,
      choice,
      rationale: 'r',
    }))),
    subject: { id: overrides.subjectId ?? 'persona-dana', name: 'Dana Okafor' },
    ...(interventionId ? { intervention: { id: interventionId, name: 'Three-step setup' } } : {}),
    providerError: overrides.providerError ?? null,
    aborted: overrides.aborted ?? false,
  } as unknown as RunArtifact;
}

const build = (treated: RunArtifact, control: RunArtifact) =>
  buildRecording({ treated, control, raw, scenario, version: '0.9.0+abcdef12' });

const control = () => run({ runId: 'run-control', interventionId: null });

test('a matching pair of saved runs makes a recording with the version that made them', () => {
  const recording = build(run(), control());
  assert.equal(recording.version, '0.9.0+abcdef12');
  assert.equal(recording.arms.treated.seed, 11);
  assert.equal(recording.arms.control.subjectId, 'persona-dana');
  assert.equal(recording.arms.treated.turns[0].decision, 'Step 1 words.');
});

test('the arms swapped are refused', () => {
  assert.throws(() => build(control(), run()), /treated arm .*ran intervention null, not three-step-setup/);
});

test('a run with another seed, subject, scenario, leader or turn count is refused', () => {
  assert.throws(() => build(run(), run({ runId: 'run-control', interventionId: null, seed: 12 })), /seed 12, not 11/);
  assert.throws(() => build(run({ subjectId: 'persona-other' }), control()), /subject persona-other/);
  assert.throws(() => build(run({ scenarioId: 'mars' }), control()), /ran mars/);
  assert.throws(() => build(run(), run({ runId: 'run-control', interventionId: null, actor: 'Someone Else' })), /led by Someone Else/);
  assert.throws(() => build(run({ turns: TWIN_RUN_TURNS + 1 }), control()), /turns, not/);
});

test('a run the engine reported as failed or stopped is refused, even with every turn present', () => {
  const providerError = { kind: 'quota', provider: 'openai', message: 'quota exhausted' } as RunArtifact['providerError'];
  assert.throws(() => build(run({ providerError }), control()), /provider error: quota exhausted/);
  assert.throws(() => build(run(), run({ runId: 'run-control', interventionId: null, aborted: true })), /stopped/);
});

test('a choice shows the leader\'s words in each form the engine writes', () => {
  assert.equal(choiceText('Choose option_a (Three questions + worked example).'), 'Three questions + worked example.');
  assert.equal(choiceText('Choose option_b: keep three questions.'), 'Keep three questions.');
  assert.equal(choiceText('option_c - start now'), 'Start now.');
  assert.equal(choiceText('Choose option_a (Three\n  questions\n+ worked example).'), 'Three questions + worked example.');
  assert.equal(choiceText('Follow the worked example.'), 'Follow the worked example.');
});

test('a choice that still names an option by its id is refused', () => {
  assert.throws(() => choiceText('Choose option_a.'), /option by its id/);
  assert.throws(() => choiceText('We go with option_b because it is shorter.'), /option by its id/);
});

test('a long first choice leaves room for the turn\'s later choice', () => {
  const long = `${'A long first choice that runs on. '.repeat(30)}End.`;
  const line = decisionLine([long, 'The later choice.']);
  assert.ok(line.length <= DECISION_MAX, `line is ${line.length} characters`);
  assert.ok(line.endsWith('The later choice.'), line.slice(-60));
});
