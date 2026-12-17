/**
 * A run's artifact records its leader as the run was given it: the written
 * orders and the trait profile included, so a fork of the run is led by the
 * same leader (issue #632).
 *
 * The real runSimulation, aborted before it starts so it makes no model
 * call. The key is a placeholder and global fetch refuses, so nothing
 * reaches a provider.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { runSimulation } from '../../../src/runtime/orchestrator/index.js';
import { marsScenario } from '../../../src/engine/scenarios/index.js';
import type { ActorConfig } from '../../../src/engine/types.js';

type LeaderRecord = { name?: string; instructions?: string; traitProfile?: { modelId: string; traits: Record<string, number> } };

/** Run the real runSimulation aborted before it starts, and return the leader its artifact records. */
async function recordedLeader(leader: ActorConfig): Promise<LeaderRecord | undefined> {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => { throw new Error('no network in this test'); }) as typeof fetch;
  try {
    const controller = new AbortController();
    controller.abort('user_aborted');
    const artifact = await runSimulation(leader, [], {
      maxTurns: 3,
      seed: 950,
      provider: 'openai',
      apiKey: 'placeholder-key-for-a-test',
      signal: controller.signal,
      scenario: marsScenario,
      writeOutputFile: false,
    });
    return (artifact.scenarioExtensions as { paracosmInternal?: { leader?: LeaderRecord } } | undefined)?.paracosmInternal?.leader;
  } finally {
    globalThis.fetch = realFetch;
  }
}

test('a run\'s artifact records its leader\'s written orders', async () => {
  const leader = await recordedLeader({
    name: 'Mayor Elena Maris', archetype: 'Crisis Coordinator', unit: 'City Hall',
    hexaco: { openness: 0.6, conscientiousness: 0.7, extraversion: 0.4, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.8 },
    instructions: 'Keep the water ration until the pumps are fixed.',
  });
  assert.equal(leader?.name, 'Mayor Elena Maris');
  assert.equal(leader?.instructions, 'Keep the water ration until the pumps are fixed.');
});

test('a run\'s artifact records the trait profile of a leader on another trait model', async () => {
  const traits = { exploration: 0.8, 'verification-rigor': 0.3, deference: 0.4, 'risk-tolerance': 0.7, transparency: 0.6, 'instruction-following': 0.5 };
  const leader = await recordedLeader({
    name: 'Atlas', archetype: 'Autonomous Planner', unit: 'Ops',
    traitProfile: { modelId: 'ai-agent', traits },
    instructions: 'Ship the fix before the audit.',
  });
  assert.equal(leader?.traitProfile?.modelId, 'ai-agent');
  assert.equal(leader?.traitProfile?.traits.exploration, 0.8);
  assert.equal(leader?.traitProfile?.traits['risk-tolerance'], 0.7);
});
