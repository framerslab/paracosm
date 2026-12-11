/**
 * The dashboard server with a scripted runner, on a port of its own, so
 * several browsers can each start a real run through the real /setup.
 *
 * The server code is the real one, over HTTP and SSE, with the scenario JSON
 * read from scenarios/. Only the runner, which would call a model on every
 * turn, is scripted: two turns per leader, a few seconds apart, one person's
 * reaction under each leader, then a result per leader and the run's end. It stops as the orchestrator does when its
 * run's signal fires. PARACOSM_MAX_RUNS sets the server's run cap.
 *
 * With STUDIO_COMPILE_STUB=1 the server also prepares a scenario with no
 * model: POST /compile runs the real compiler on a stand-in that answers
 * every part with text that is no hook, so each part takes the compiler's
 * own fallback. Studio's creator then saves, prepares and runs a scenario
 * end to end, a little apart, so its progress line can be read.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMarsServer, type CreateMarsServerOptions } from '../../src/server/server-app.js';
import { compileScenario } from '../../src/engine/compiler/index.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import type { NormalizedSimulationConfig } from '../../src/cli/sim-config.js';
import type { BroadcastFn } from '../../src/cli/pair-runner.js';
import { DEPARTMENTS } from './pair-run.js';
import { crewOf } from './run-frames.js';

const STEP_MS = Number(process.env.STUB_STEP_MS ?? 1500);
const TURNS = 2;

/** Resolves after `ms`, or as soon as the signal fires; true when it fired. */
function step(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve(true);
    const timer = setTimeout(() => resolve(false), ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(true); }, { once: true });
  });
}

async function scriptedRun(config: NormalizedSimulationConfig, broadcast: BroadcastFn, signal?: AbortSignal): Promise<void> {
  const leaders = config.actors;
  const vizThreshold = config.quickstart?.scenarioId === 'mars-genesis' && leaders[0]?.name === 'Morale test leader';
  const turns = vizThreshold ? 3 : TURNS;
  broadcast('status', { phase: 'starting', maxTurns: turns });
  broadcast('status', {
    phase: 'parallel',
    maxTurns: turns,
    actors: leaders.map(l => ({ name: l.name, archetype: l.archetype, unit: l.unit, hexaco: l.hexaco })),
  });
  for (let turn = 1; turn <= turns; turn++) {
    for (const l of leaders) {
      broadcast('sim', { type: 'turn_start', leader: l.name, data: { turn, time: turn, title: `${l.name}: turn ${turn}` } }, l.name);
    }
    if (await step(vizThreshold ? STEP_MS * 4 : STEP_MS, signal)) {
      broadcast('sim', { type: 'sim_aborted', leader: '', data: { reason: signal?.reason, turn, completedTurns: turn - 1 } });
      broadcast('complete', { timestamp: new Date().toISOString(), aborted: true });
      return;
    }
    for (const l of leaders) {
      broadcast('sim', { type: 'turn_done', leader: l.name, data: { turn, time: turn, metrics: { population: 100, morale: 0.7 } } }, l.name);
      if (vizThreshold) {
        const agents = crewOf(l.name, turn, DEPARTMENTS);
        const morale = turn >= 2 && l === leaders[0] ? 0.4 : 0.7;
        broadcast('sim', { type: 'systems_snapshot', leader: l.name, data: {
          turn, time: turn, agents, morale, population: agents.length, births: 0, deaths: 0,
        } }, l.name);
      }
      // One person who lives under each leader, for the Chat tab.
      if (turn === 1) {
        broadcast('sim', {
          type: 'agent_reactions',
          leader: l.name,
          data: { turn, time: turn, reactions: [{ agentId: 'col-lena-ortiz', name: 'Lena Ortiz', role: 'Botanist', department: 'agriculture', age: 34, mood: 'hopeful', quote: 'We kept the greenhouse running.' }] },
        }, l.name);
      }
    }
  }
  for (const l of leaders) {
    broadcast('result', { leader: l.name, summary: { population: 100, morale: 0.7, toolsForged: 0, citations: 0 } }, l.name);
  }
  broadcast('complete', { timestamp: new Date().toISOString() });
}

/** Prepares a scenario with the real compiler and no model, each part a moment apart. */
const compileWithNoModel: NonNullable<CreateMarsServerOptions['compileScenario']> = async (json, options) => {
  const { onProgress, signal } = options as { onProgress?: (hook: string, status: string) => void; signal?: AbortSignal };
  return compileScenario(json, {
    cache: false,
    signal,
    onProgress,
    generateText: async () => {
      await step(Number(process.env.STUDIO_COMPILE_STEP_MS ?? 120), signal);
      return 'not a hook';
    },
  });
};

const server = createMarsServer({
  ...(process.env.STUDIO_COMPILE_STUB === '1' ? { compileScenario: compileWithNoModel } : {}),
  env: {
    ...process.env,
    APP_DIR: mkdtempSync(join(tmpdir(), 'paracosm-e2e-stub-runner-')),
    PARACOSM_HOSTED_DEMO: '',
    PARACOSM_DISABLE_RUN_HISTORY: '1',
  },
  maxSimsPerDay: 0,
  runHistoryStore: createNoopRunHistoryStore(),
  runPairSimulations: (config, broadcast, signal) => scriptedRun(config, broadcast, signal),
  runForkSimulation: async (config, broadcast, signal) => scriptedRun(config, broadcast, signal),
});
server.listen(Number(process.env.PORT ?? 3459));
