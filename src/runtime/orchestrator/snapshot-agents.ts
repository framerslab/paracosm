import type { SimulationKernel } from '../../engine/core/kernel.js';
import { ageInYears } from '../../engine/core/time-unit.js';
import type { ScenarioPackage } from '../../engine/types.js';
import { systemsSnapshotTotals } from './outcome-effects.js';
import { createRunKernel, type RunKernelConfig } from './run-kernel.js';

/** Project the kernel's roster for the living grid at a recorded time. */
export function snapshotAgents(
  kernel: SimulationKernel,
  time: number,
  reactions: ReadonlyArray<{ agentId: string; mood?: string }> = [],
) {
  const { agents } = kernel.getState();
  const moods = new Map<string, string | undefined>();
  for (const reaction of reactions) {
    if (!moods.has(reaction.agentId)) moods.set(reaction.agentId, reaction.mood);
  }

  // Generation depth: 0 = earth-born ancestor, N = N levels of native-born descent.
  // Mars-born agents get gen >= 1. Computed by walking parent chain when possible,
  // otherwise inferred from age (younger native-borns = deeper generation).
  const agentById = new Map(agents.map(a => [a.core.id, a]));
  const generationCache = new Map<string, number>();
  const computeGeneration = (id: string, depth = 0): number => {
    if (depth > 10) return depth; // safety guard
    const cached = generationCache.get(id);
    if (cached !== undefined) return cached;
    const agent = agentById.get(id);
    if (!agent) return 0;
    if (!agent.core.marsborn) {
      generationCache.set(id, 0);
      return 0;
    }
    // Find parents by scanning who lists this agent as a child
    const parents = agents.filter(p => p.social.childrenIds.includes(id));
    if (parents.length === 0) {
      generationCache.set(id, 1);
      return 1;
    }
    const parentGen = Math.max(...parents.map(p => computeGeneration(p.core.id, depth + 1)));
    const gen = parentGen + 1;
    generationCache.set(id, gen);
    return gen;
  };

  return agents.map(a => ({
    agentId: a.core.id,
    name: a.core.name,
    department: a.core.department,
    role: a.core.role,
    rank: a.career.rank,
    alive: a.health.alive,
    marsborn: a.core.marsborn,
    psychScore: a.health.psychScore,
    age: Math.max(0, Math.floor(ageInYears(a, time, kernel.yearsPerUnit))),
    generation: computeGeneration(a.core.id),
    partnerId: a.social.partnerId,
    childrenIds: a.social.childrenIds,
    featured: a.narrative.featured,
    mood: moods.get(a.core.id) || 'neutral',
    shortTermMemory: (a.memory?.shortTerm || []).slice(-2).map(m => m.content),
  }));
}

/** Read the common turn-zero colony from the accepted, normalized launch. */
export function projectStartingColony(
  config: RunKernelConfig & { startTime: number; activeDepartments: readonly string[] },
  leader: Parameters<typeof createRunKernel>[1],
  scenario: ScenarioPackage,
  capped: boolean,
) {
  const kernel = createRunKernel(config, leader, scenario);
  const agents = snapshotAgents(kernel, config.startTime);
  const { metrics } = kernel.getState();
  return {
    scenarioId: scenario.id,
    seed: config.seed,
    turn: 0 as const,
    time: config.startTime,
    agents,
    ...systemsSnapshotTotals(metrics),
    metrics: { ...metrics },
    births: 0,
    deaths: 0,
    // The department bands use the alphabetical order of the roster.
    rosterDepartments: [...new Set(agents.map(agent => agent.department || 'unknown'))].sort(),
    activeDepartments: [...config.activeDepartments],
    capped,
  };
}

/** The shared roster and world readings recorded in a pair's opening frame. */
export type StartingColony = ReturnType<typeof projectStartingColony>;
