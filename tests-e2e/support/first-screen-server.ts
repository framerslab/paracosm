/**
 * The hosted demo's server with a stub pair runner, on a port of its own,
 * for tests-e2e/specs/sim-first-screen.spec.ts.
 *
 * The server code is the real one, over HTTP and SSE, in hosted_demo mode
 * (PARACOSM_HOSTED_DEMO=true) with one run a day for each internet address,
 * so GET /admin-config answers the host's caps and GET /rate-limit the day's
 * count as the hosted demo answers them. The spec gives each test an address
 * of its own in the x-real-ip header, so no two tests share a day's count.
 *
 * Only the pair runner, which would call a model for every department of
 * every turn, is stubbed, as in pair-run-server.ts: it writes the frames
 * `runPairSimulations` in src/cli/pair-runner.ts writes before its first
 * model call (`status` with `phase: 'starting'`, then `status` with
 * `phase: 'parallel'` and the leaders, then each leader's first
 * `turn_start`), then one `systems_snapshot` for each leader at turn 1, and
 * holds the run open until the server aborts it. The Atlas Lab pair instead
 * finishes with a verdict so the run view can be checked through /setup
 * and the live stream. The Digital Twin world,
 * which the server compiles with a model on boot, is none here. Its folders
 * are temporary ones and it keeps no run history.
 *
 * Each snapshot is the engine's own: the run's kernel, built from the run's
 * seed, key people, start time and population as the orchestrator builds
 * it, advanced one turn and read as the turn loop reads it
 * (tests-e2e/support/kernel-turn.ts). So the Sim tab's grid panels draw the
 * people the run starts with. A second port answers GET /roster with the
 * names each leader's snapshot held, one record a run, so a test can read
 * what the server sent.
 *
 * The hosted demo refuses a run on the host's keys when it holds no OpenAI
 * key (hosted-model-policy.ts), so the server holds a stand-in one. No
 * request here reaches a model: the pair runner is the stub below, and a
 * test that has Paracosm write leaders answers that request itself.
 */
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { judgePair, runPairSimulations, type VerdictCallOptions } from '../../src/cli/pair-runner.js';
import { SimulationKernel } from '../../src/engine/core/kernel.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { createMarsServer } from '../../src/server/server-app.js';
import type { RunArtifact } from '../../src/engine/schema/index.js';
import { openSessionStore } from '../../src/server/stores/session.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import { VerdictSchema } from '../../src/runtime/validators/verdict.js';
import { compileFromSeed } from '../../src/engine/compiler/compile-from-seed.js';
import { isDraftRequest, isExtractionRequest, loadCompilerFixture } from '../../tests/engine/compiler/helpers/stub-model-compile.js';
import { withStubOpenAi } from '../../tests/runtime/helpers/stub-openai-transport.js';
import { withProviderWire } from '../../tests/cli/helpers/provider-wire.js';
import { advanceKernelTurn, snapshotData } from './kernel-turn.js';
import { frame, framesToSimEvents, sim } from './run-frames.js';

const PORT = Number(process.env.PORT ?? 3470);
const ROSTER_PORT = Number(process.env.FIRST_SCREEN_ROSTER_PORT ?? 3472);

// Use the recorded pair's artifacts to build the verdict with the real
// judge. The fixture retains the inputs to the verdict call.
const { runs: atlasPair } = JSON.parse(readFileSync(
  new URL('../../tests/fixtures/verdict/atlas-lab-pair-2026-11-02.json', import.meta.url), 'utf8',
)) as { runs: Array<{ leaderName: string; artifact: RunArtifact & { finalState: { metrics: Record<string, number> } } }> };

/** What one run's snapshots held: the run's population and, for each leader, the names in its roster. */
interface RosterRecord {
  population: number;
  leaders: Record<string, string[]>;
}

const root = mkdtempSync(join(tmpdir(), 'paracosm-e2e-first-screen-'));
const appDir = join(root, 'app');
const runsDir = join(root, 'output');
mkdirSync(appDir);
mkdirSync(runsDir);

const sessionStore = openSessionStore(join(appDir, 'data', 'sessions.db'));
const legacyVerdict = {
  winner: 'A',
  winnerName: 'Marcus Reinhardt',
  headline: 'Marcus leads the archived run',
};
const legacyResults = atlasPair.map(({ leaderName, artifact }) => ({
  leader: leaderName, summary: artifact.finalState.metrics,
}));
const legacyTurns = atlasPair.flatMap(({ leaderName, artifact }) => [
  sim(leaderName, 'turn_start', { turn: 1, time: 1, title: 'Archived Atlas Lab turn' }),
  sim(leaderName, 'turn_done', { turn: 1, time: 1, metrics: artifact.finalState.metrics }),
]);
const legacyFrames = [
  frame('active_scenario', { id: 'atlas-lab', name: 'Atlas Lab' }),
  ...legacyTurns,
  ...legacyResults.map(result => frame('result', result)),
  frame('verdict', legacyVerdict),
  frame('complete', {}),
];
const recordedAt = Date.parse(atlasPair[0].artifact.metadata.startedAt);
const { id: legacySessionId } = await sessionStore.saveSession(
  legacyFrames.map((sse, index) => ({ ts: recordedAt + index, sse })),
  undefined,
  // Keep the fixture out of other tests' saved-run lists.
  { owner: 'legacy-notice-fixture' },
);

const { id: refusedReplayId } = await sessionStore.saveSession([
  frame('active_scenario', { id: marsScenario.id, name: marsScenario.labels.name }),
  sim('Commander Aria Chen', 'provider_error', {
    kind: 'auth',
    provider: 'openai',
    message: 'The API key was refused.',
    actionUrl: 'https://platform.openai.com/api-keys',
  }),
  frame('complete', { aborted: true }),
].map((sse, index) => ({ ts: recordedAt + index, sse })), undefined, { owner: 'key-refusal-replay-fixture' });

const rosters: RosterRecord[] = [];
const rosterServer = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/roster') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(rosters));
    return;
  }
  if (req.method === 'GET' && req.url === '/legacy-notice-fixture') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: legacySessionId,
      file: { schemaVersion: 3, events: framesToSimEvents(legacyTurns), results: legacyResults, verdict: legacyVerdict },
    }));
    return;
  }
  if (req.method === 'GET' && req.url === '/key-refusal-replay') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ id: refusedReplayId }));
    return;
  }
  res.writeHead(404);
  res.end();
});
// A roster port that cannot open is logged, and the page's server starts all the same.
rosterServer.on('error', (err) => { console.error('[first-screen-server] the roster port did not open:', err); });
rosterServer.listen(ROSTER_PORT, '127.0.0.1');

const server = createMarsServer({
  env: {
    ...process.env,
    APP_DIR: appDir,
    PARACOSM_OUTPUT_DIR: runsDir,
    PARACOSM_HOSTED_DEMO: 'true',
    PARACOSM_CLIENT_IP_HEADER: 'x-real-ip',
    // Each test brings an address of its own, so the day's ceiling across them all is off.
    RATE_LIMIT_GLOBAL: '0',
    PARACOSM_DISABLE_RUN_HISTORY: '1',
    OPENAI_API_KEY: 'sk-first-screen-stand-in',
  },
  maxSimsPerDay: 1,
  siteAnalyticsIds: { ga: '', clarity: '' },
  countEventUrl: 'http://127.0.0.1:3465/api/event',
  sessionStore,
  runForkSimulation: async (config, broadcast) => {
    const { actors: [leader], forkFrom, turns } = config;
    if (!forkFrom) throw new Error('Expected a fork');
    const parentRunId = forkFrom.parentArtifact.metadata.runId;
    broadcast('status', { phase: 'starting', maxTurns: turns, fork: true });
    broadcast('status', { phase: 'fork-running', leader, parentRunId, atTurn: forkFrom.atTurn });
    await delay(750);
    const summary = { population: config.initialPopulation, morale: 0.7 };
    for (let turn = forkFrom.atTurn + 1; turn <= turns; turn++) {
      broadcast('sim', { type: 'turn_done', leader: leader.name, data: { turn, time: turn, metrics: summary } }, leader.name);
    }
    const forkedFrom = { parentRunId, atTurn: forkFrom.atTurn };
    const artifact = {
      metadata: { ...forkFrom.parentArtifact.metadata, runId: `${parentRunId}-branch`, forkedFrom },
    };
    broadcast('result', { leader: leader.name, summary, forkedFrom, artifact }, leader.name);
    broadcast('complete', { timestamp: new Date().toISOString(), fork: true });
  },
  runHistoryStore: createNoopRunHistoryStore(),
  getDigitalTwinWorld: async () => null,
  ...(process.env.FIRST_SCREEN_COMPILE_FIXTURE === '1' ? {
    quickstartGroundingOptions: {
      serperApiKey: 'fixture-serper',
      tavilyApiKey: 'fixture-tavily',
      firecrawlApiKey: '',
      search: async provider => {
        if (provider === 'serper') throw new Error('Fixture provider unavailable');
        return [
          { title: 'Duplicate', link: 'https://research.example/breakwater#summary', snippet: '' },
          { title: 'Evacuation guidance', link: 'https://safety.example/evacuation', snippet: '' },
        ];
      },
    },
    compileFromSeed: async (input, options) => {
      await delay(1_500);
      if (input.domainHint === 'Coastal infrastructure') {
        const draft = loadCompilerFixture('draft-orchard-bare.json') as Record<string, unknown>;
        const founding = {
          title: 'Choose the first evacuation route',
          description: 'Select a route to keep the station accessible.',
          options: [
            { id: 'option_a', label: 'Repair the breakwater', description: 'Retain the existing route.', isRisky: false },
            { id: 'option_b', label: 'Move supplies inland', description: 'Switch to the hill road.', isRisky: true },
          ],
          riskyOptionId: 'option_b',
          riskSuccessProbability: 0.6,
          category: 'infrastructure',
          researchKeywords: ['breakwater'],
          relevantDepartments: ['growing'],
          turnSummary: 'Choose how to keep the station supplied.',
        };
        return withStubOpenAi(request => {
          if (isDraftRequest(request)) return JSON.stringify({
            ...draft,
            id: 'coastal-infrastructure',
            labels: { ...draft.labels as object, name: 'Coastal Research Station' },
          });
          if (isExtractionRequest(request)) return JSON.stringify({
            topics: ['Breakwaters'],
            facts: [],
            crisisCategories: [],
            searchQueries: ['breakwater evacuation planning'],
          });
          if (request.system.includes('You are generating milestone events')) {
            return JSON.stringify({
              founding,
              legacy: { ...founding, title: 'Review the evacuation route' },
            });
          }
          return '{}';
        }, () => compileFromSeed(input, {
          ...options,
          draftModel: 'gpt-4o',
          model: 'gpt-4o',
          apiKey: 'placeholder-key-for-a-test',
          seedSearch: {
            hasProviders: () => true,
            search: async () => ({
              results: [
                { title: 'Breakwater report', url: 'https://research.example/breakwater', snippet: 'Maintain a safe route.' },
                { title: 'Invalid source', url: 'file:///reference', snippet: '' },
              ],
            }),
          },
        }));
      }
      return {
        ...marsScenario,
        id: 'harbour-evacuation',
        labels: { ...marsScenario.labels, name: 'Harbour Evacuation' },
      };
    },
  } : {}),
  runPairSimulations: async (config, broadcast, signal, scenario, onArtifact, options) => {
    if (scenario?.id === 'key-refusal-fixture') {
      // Use the written pair with the real runtime hooks for the provider failure.
      return runPairSimulations(config, broadcast, signal, { ...marsScenario, id: scenario.id }, onArtifact, options);
    }
    const { actors, turns, startTime, customEvents } = config;
    broadcast('status', { phase: 'starting', maxTurns: turns, customEvents });
    broadcast('status', {
      phase: 'parallel',
      actors: actors.map(leader => ({ name: leader.name, archetype: leader.archetype, unit: leader.unit, hexaco: leader.hexaco })),
    });
    for (const leader of actors) {
      broadcast('sim', { type: 'turn_start', leader: leader.name, data: { turn: 1, time: startTime, title: 'Director generating...', crisis: '', births: 0, deaths: 0, metrics: {} } }, leader.name);
    }
    if (scenario?.id === 'atlas-lab' && actors.length === 2) {
      const judged = actors.map((leader, index) => {
        const recorded = atlasPair.find(run => run.leaderName === leader.name);
        if (!recorded) throw new Error(`No recorded Atlas Lab run for ${leader.name}`);
        return { leader, index, result: recorded.artifact };
      });
      const [a, b] = judged;
      await delay(1_500, undefined, { signal }).catch(error => {
        if (!signal?.aborted) throw error;
      });
      if (signal?.aborted) return;
      for (let turn = 1; turn <= turns; turn++) {
        for (const { leader, result } of judged) {
          broadcast('sim', {
            type: 'turn_done', leader: leader.name,
            data: { turn, time: startTime + (turn - 1) * (config.timePerTurn ?? 0), metrics: result.finalState.metrics },
          }, leader.name);
        }
      }
      for (const { leader, result } of judged) {
        const kernel = new SimulationKernel(config.seed, leader.name, [], { startTime, scenario });
        const snapshots = Array.from({ length: turns }, (_, index) => {
          const turn = index + 1;
          kernel.advanceTurn(turn, startTime + index, scenario.hooks?.progressionHook);
          return kernel.toSnapshot(scenario.id);
        });
        const artifact = { metadata: result.metadata, scenarioExtensions: { kernelSnapshotsPerTurn: snapshots } };
        broadcast('result', { leader: leader.name, summary: result.finalState.metrics, artifact }, leader.name);
      }
      const verdict = VerdictSchema.parse({
        winner: 'B',
        winnerName: b.leader.name,
        headline: 'Priya ships a cleaner model',
        summary: 'The release cleared more of the readiness checks.',
        keyDivergence: 'Priya prioritized alignment checks before release.',
        scores: {
          a: { survival: 6, prosperity: 5, morale: 6, innovation: 6 },
          b: { survival: 7, prosperity: 7, morale: 6, innovation: 6 },
        },
      });
      await judgePair({
        credentials: config, verdictModel: 'stub', turns, scenario, broadcast, a, b,
        generateObjectImpl: (async () => ({
          object: verdict, text: JSON.stringify(verdict), usage: {},
        })) as VerdictCallOptions['generateObjectImpl'],
      });
      broadcast('complete', { timestamp: new Date().toISOString() });
      return;
    }
    // Each leader's colony at the end of turn 1, from the run's own kernel.
    // A snapshot that cannot be built is logged and left out: the run stays
    // open all the same, as every other test of this server needs it to.
    const world = scenario ?? marsScenario;
    const record: RosterRecord = { population: config.initialPopulation, leaders: {} };
    try {
      for (const leader of actors) {
        const kernel = new SimulationKernel(config.seed, leader.name, config.keyPersonnel, {
          startTime: config.startTime,
          initialPopulation: config.initialPopulation,
          scenario: world,
        });
        const turn = advanceKernelTurn(kernel, 1, startTime, world);
        record.leaders[leader.name] = turn.agents.map(agent => String(agent.name));
        broadcast('sim', { type: 'systems_snapshot', leader: leader.name, data: snapshotData(turn) }, leader.name);
      }
      rosters.push(record);
    } catch (err) {
      console.error('[first-screen-server] the turn 1 snapshots were not built:', err);
    }
    await new Promise<void>(resolve => {
      if (signal?.aborted) return resolve();
      signal?.addEventListener('abort', () => resolve(), { once: true });
    });
  },
});
// The credential cleanup spec uses the real chat pool against a fixture provider.
await withProviderWire(async () => {
  server.listen(PORT);
  await once(server, 'close');
}, call => {
  if (call.key?.startsWith('fixture-openai-auth:')) {
    return Response.json({
      error: { message: 'OpenAI: Incorrect API key provided.', type: 'invalid_request_error', code: 'invalid_api_key' },
    }, { status: 401 });
  }
  if (call.key?.startsWith('fixture-openai-quota:')) {
    return Response.json({
      error: { message: 'OpenAI billing limit reached.', type: 'insufficient_quota', code: 'insufficient_quota' },
    }, { status: 403 });
  }
  return 'The engineering team kept the power on.';
}, call => {
  if (call.key?.startsWith('fixture-anthropic-auth:')) {
    return Response.json({
      type: 'error', error: { type: 'authentication_error', message: 'Anthropic: invalid x-api-key' },
    }, { status: 401 });
  }
  return undefined;
});
