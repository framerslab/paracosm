/**
 * The fork dialog of a run whose scenario has no preset leaders, as a
 * scenario compiled from a what-if has none: it offers the run's own leaders
 * and lets the fork go ahead (issue #632).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import * as React from 'react';

import { ForkModal } from './ForkModal.js';
import { parentRunLeaders } from './ForkModal.helpers.js';
import { ScenarioContext } from '../../App.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';

// Some shared parts are compiled with the classic JSX transform under the test runner.
(globalThis as { React?: unknown }).React = React;

const mars = JSON.parse(readFileSync(new URL('../../../../../scenarios/mars.json', import.meta.url), 'utf-8')) as Record<string, unknown>;
const compiled = { ...mars, presets: [] } as unknown as React.ContextType<typeof ScenarioContext>;
const hexaco = { openness: 0.6, conscientiousness: 0.7, extraversion: 0.4, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.8 };
const runLeaders = [
  { name: 'Mayor Elena Maris', archetype: 'Crisis Coordinator', unit: 'City Hall', hexaco },
  { name: 'Director Jonah Rook', archetype: 'Continuity Operator', unit: 'Port Authority', hexaco },
];

function render(leaders: typeof runLeaders) {
  // React's server output marks where one text part meets the next; the page reads them as one line.
  return renderToString(
    <ScenarioContext.Provider value={compiled}>
      <ForkModal parentArtifact={{ metadata: { seed: 42 } } as unknown as RunArtifact} atTurn={1} maxTurns={6}
        costPreset="economy" provider="openai" runLeaders={leaders} onConfirm={() => undefined} onClose={() => undefined} />
    </ScenarioContext.Provider>,
  ).replaceAll('<!-- -->', '');
}

test('ForkModal: a run of a scenario with no presets offers its own leaders, and Fork is on', () => {
  const html = render(runLeaders);
  assert.match(html, /Mayor Elena Maris \(Crisis Coordinator\)/);
  assert.match(html, /Director Jonah Rook \(Continuity Operator\)/);
  assert.doesNotMatch(html, /No preset leaders available/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*>Fork<\/button>/);
});

test('ForkModal: a run that holds no leader still says there is none to fork with', () => {
  const html = render([]);
  assert.match(html, /No preset leaders available/);
  assert.match(html, /<button[^>]*disabled[^>]*>Fork<\/button>/);
});

test('ForkModal: a run of another scenario on another trait model is offered with its recorded leader, and Fork is on', () => {
  const parent = {
    metadata: { runId: 'run-a', seed: 42, scenario: { id: 'what-if-ops', name: 'What if ops' } },
    scenarioExtensions: { paracosmInternal: { leader: {
      name: 'Atlas', archetype: 'Autonomous Planner', unit: 'Ops', hexacoBaseline: {}, hexaco,
      traitProfile: { modelId: 'ai-agent', traits: { exploration: 0.8, 'verification-rigor': 0.3, deference: 0.4, 'risk-tolerance': 0.7, transparency: 0.6, 'instruction-following': 0.5 } },
      instructions: 'Ship the fix before the audit.',
    } } },
  } as unknown as RunArtifact;
  const html = renderToString(
    <ScenarioContext.Provider value={compiled}>
      <ForkModal parentArtifact={parent} atTurn={1} maxTurns={6}
        costPreset="economy" provider="openai" runLeaders={parentRunLeaders(parent)} onConfirm={() => undefined} onClose={() => undefined} />
    </ScenarioContext.Provider>,
  ).replaceAll('<!-- -->', '');
  assert.match(html, /Atlas \(Autonomous Planner\)/);
  assert.doesNotMatch(html, /No preset leaders available/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*>Fork<\/button>/);
});

test('ForkModal: a what-if pair run offers both of its leaders from their own artifacts, and Fork is on', () => {
  const branch = (leader: typeof runLeaders[number], instructions: string) => ({
    metadata: { runId: `what-if-${leader.archetype}`, seed: 42, scenario: { id: 'what-if-flood', name: 'What if flood' } },
    scenarioExtensions: { paracosmInternal: { leader: { ...leader, hexacoBaseline: hexaco, instructions } } },
  }) as unknown as RunArtifact;
  const maris = branch(runLeaders[0], 'Keep the water ration until the pumps are fixed.');
  const rook = branch(runLeaders[1], 'Open the port to relief ships first.');
  const html = renderToString(
    <ScenarioContext.Provider value={compiled}>
      <ForkModal parentArtifact={maris} atTurn={1} maxTurns={6}
        costPreset="economy" provider="openai" runLeaders={parentRunLeaders(maris, [maris, rook])} onConfirm={() => undefined} onClose={() => undefined} />
    </ScenarioContext.Provider>,
  ).replaceAll('<!-- -->', '');
  assert.match(html, /Mayor Elena Maris \(Crisis Coordinator\)/);
  assert.match(html, /Director Jonah Rook \(Continuity Operator\)/);
  assert.doesNotMatch(html, /<button[^>]*disabled[^>]*>Fork<\/button>/);
});
