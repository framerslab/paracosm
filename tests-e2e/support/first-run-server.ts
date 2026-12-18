/**
 * The hosted demo's server for tests-e2e/specs/first-run-one-press.spec.ts,
 * on a port of its own: a first run from the landing page's run keys.
 *
 * The server code is the real one, over HTTP and SSE, in hosted_demo mode
 * (PARACOSM_HOSTED_DEMO=true) with one run a day for each internet address,
 * so GET /rate-limit answers the day's count as the hosted demo answers it.
 * The spec gives each test an address of its own in the x-real-ip header, so
 * no two tests share a day's count.
 *
 * Two finished six-turn pair runs are stored as example runs every visitor
 * may open (pinned sessions): one of Lunar Outpost and one of Mars Genesis.
 * GET /sessions/examples lists them, as the hosted demo lists its example,
 * so a run key pressed with no free run left opens Lunar Outpost's own saved
 * run, and a scenario with none opens the Mars Genesis one.
 *
 * The pair runner writes the starting status and the roster. On Lunar
 * Outpost it holds both leaders at the request for heads. Only the opening
 * status can put turn 1 on Watch. Other runs send each leader's
 * `turn_start`, then a `systems_snapshot` at turn 1 from the run's own
 * kernel (tests-e2e/support/kernel-turn.ts), and holds the run open until the
 * server aborts it. The compile of a typed what-if waits 1.5 seconds and
 * answers Mars Genesis under the name Harbour Evacuation, so the page shows
 * the compile as a stage before the run starts.
 *
 * With FIRST_RUN_FINISHES=1 a run ends after its turn 1: each leader's
 * `turn_done`, then a result per leader and the run's end, as the stub runner
 * (tests-e2e/support/stub-runner-server.ts) ends its runs. The spec of the
 * copies a browser keeps of example runs
 * (tests-e2e/specs/example-replay-copy.spec.ts) starts it on a port of its own.
 *
 * The hosted demo refuses a run on the host's keys when it holds no OpenAI
 * key (hosted-model-policy.ts), so the server holds a stand-in one. Its
 * folders are temporary ones and it keeps no run history.
 *
 * Each test stops its runs when it ends (POST /clear). A run whose page
 * closed is also aborted 20 seconds after its last stream disconnected, past
 * the hand-off reload a press makes, and the server holds eight runs at once,
 * so the two workers and their retries never meet the run cap.
 */
import { once } from 'node:events';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { SimulationKernel } from '../../src/engine/core/kernel.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { createMarsServer } from '../../src/server/server-app.js';
import { openSessionStore, type TimestampedEvent } from '../../src/server/stores/session.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import { advanceKernelTurn, snapshotData } from './kernel-turn.js';
import { ARIA, DIETRICH } from './pair-run.js';
import { frame } from './run-frames.js';
import { sixTurnPairRunFrames } from './six-turn-run.js';

const PORT = Number(process.env.PORT ?? 3500);
/** A run ends after its turn 1 instead of staying open until the server aborts it. */
const FINISHES = process.env.FIRST_RUN_FINISHES === '1';

const root = mkdtempSync(join(tmpdir(), 'paracosm-e2e-first-run-'));
const appDir = join(root, 'app');
const runsDir = join(root, 'output');
mkdirSync(appDir);
mkdirSync(runsDir);

const sessionStore = openSessionStore(join(appDir, 'data', 'sessions.db'));

/** One finished six-turn pair run under a scenario's id and name, stored as an example every visitor may open. */
async function storeExample(scenario: { id: string; name: string }, savedAt: string): Promise<void> {
  const frames = sixTurnPairRunFrames();
  frames[0] = frame('active_scenario', { id: scenario.id, name: scenario.name, runKey: `example-${scenario.id}`, forkedFrom: null });
  const start = Date.parse(savedAt);
  const events: TimestampedEvent[] = frames.map((sse, i) => ({ ts: start + i * 250, sse }));
  await sessionStore.saveSession(events, {
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    leaderA: ARIA.name,
    leaderB: DIETRICH.name,
    turnCount: 6,
  }, { pinned: true });
}

await storeExample({ id: marsScenario.id, name: marsScenario.labels.name }, '2026-11-18T02:55:00.000Z');
await storeExample({ id: 'lunar-outpost', name: 'Lunar Outpost' }, '2026-11-19T02:55:00.000Z');

const server = createMarsServer({
  env: {
    ...process.env,
    APP_DIR: appDir,
    PARACOSM_OUTPUT_DIR: runsDir,
    PARACOSM_HOSTED_DEMO: 'true',
    PARACOSM_CLIENT_IP_HEADER: 'x-real-ip',
    // Each test brings an address of its own, so the day's ceiling across them all is off unless the server is started with one.
    RATE_LIMIT_GLOBAL: process.env.RATE_LIMIT_GLOBAL ?? '0',
    PARACOSM_DISABLE_RUN_HISTORY: '1',
    OPENAI_API_KEY: 'sk-first-run-stand-in',
  },
  maxSimsPerDay: 1,
  maxRuns: 8,
  disconnectGraceMs: 20_000,
  siteAnalyticsIds: { ga: '', clarity: '' },
  sessionStore,
  runHistoryStore: createNoopRunHistoryStore(),
  getDigitalTwinWorld: async () => null,
  compileFromSeed: async () => {
    await delay(1_500);
    return { ...marsScenario, id: 'harbour-evacuation', labels: { ...marsScenario.labels, name: 'Harbour Evacuation' } };
  },
  runPairSimulations: async (config, broadcast, signal, scenario) => {
    const { actors, turns, startTime, customEvents } = config;
    broadcast('status', { phase: 'starting', maxTurns: turns, customEvents });
    broadcast('status', {
      phase: 'parallel',
      actors: actors.map(leader => ({ name: leader.name, archetype: leader.archetype, unit: leader.unit, hexaco: leader.hexaco })),
    });
    if (!FINISHES && scenario?.id === 'lunar-outpost') {
      const title = scenario.hooks.getMilestoneEvent?.(1, turns)?.title;
      for (const leader of actors) {
        broadcast('status', { phase: 'turn-opening', leader: leader.name, opening: { turn: 1, time: startTime, title } }, leader.name);
      }
      if (signal && !signal.aborted) await once(signal, 'abort');
      return;
    }
    for (const leader of actors) {
      broadcast('sim', { type: 'turn_start', leader: leader.name, data: { turn: 1, time: startTime, title: 'Director generating...', crisis: '', births: 0, deaths: 0, metrics: {} } }, leader.name);
    }
    // Each leader's colony at the end of turn 1, from the run's own kernel.
    // A snapshot that cannot be built is logged and left out: the run stays open all the same.
    const world = scenario ?? marsScenario;
    try {
      for (const leader of actors) {
        const kernel = new SimulationKernel(config.seed, leader.name, config.keyPersonnel, {
          startTime: config.startTime,
          initialPopulation: config.initialPopulation,
          scenario: world,
        });
        const turn = advanceKernelTurn(kernel, 1, startTime, world);
        broadcast('sim', { type: 'systems_snapshot', leader: leader.name, data: snapshotData(turn) }, leader.name);
      }
    } catch (err) {
      console.error('[first-run-server] the turn 1 snapshots were not built:', err);
    }
    if (FINISHES) {
      for (const leader of actors) {
        broadcast('sim', { type: 'turn_done', leader: leader.name, data: { turn: 1, time: startTime, metrics: { population: 100, morale: 0.7 } } }, leader.name);
      }
      for (const leader of actors) {
        broadcast('result', { leader: leader.name, summary: { population: 100, morale: 0.7, toolsForged: 0, citations: 0 } }, leader.name);
      }
      broadcast('complete', { timestamp: new Date().toISOString() });
      return;
    }
    await new Promise<void>(resolve => {
      if (signal?.aborted) return resolve();
      signal?.addEventListener('abort', () => resolve(), { once: true });
    });
  },
});
server.listen(PORT);
await once(server, 'close');
