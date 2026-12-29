/**
 * The dashboard server with six Mars Genesis runs stored as the server
 * stores a finished run, on a port of its own.
 *
 * The server code is the real one, over HTTP. Each run's stream is written
 * from a seed by tests-e2e/support/forge-fixtures.ts and saved in the session
 * store (APP_DIR/data/sessions.db), so /sim?replay=<id> plays it through the
 * server's own /sessions/:id/replay:
 *
 * - "Mars Genesis · 24 actors": 286 tools from 331 forges;
 * - "Mars Genesis · 300 actors": 3,612 tools from 4,207 forges, the most
 *   actors a run holds, A299's registry full;
 * - "Mars Genesis · 24 actors, A7 unreadable": the 24-actor run with A7's
 *   reports carrying their tools as a string;
 * - "Mars Genesis · report-only pair": two tools in department reports and
 *   no forge frame, as an older saved run holds them;
 * - "Mars Genesis · no forge": two actors whose reports name no tool.
 *
 * The sixth, "Mars Genesis · traced pair", is written by hand in
 * tests-e2e/support/traced-pair-run.ts: its forges carry their traces, one for
 * each way a forge ends.
 *
 * Each run is saved under its label as the scenario name, so a test finds
 * its id in the server's own GET /sessions. The run history is empty.
 */
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createMarsServer } from '../../src/server/server-app.js';
import { writeImportedRunArtifact } from '../../src/server/services/run-artifact-file.js';
import { openSessionStore, type TimestampedEvent } from '../../src/server/stores/session.js';
import { createSqliteRunHistoryStore } from '../../src/server/stores/sqlite-run-history.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { DOZENS, DOZENS_A7_UNREADABLE, MAXIMUM, NO_FORGE_PAIR, REPORT_ONLY_PAIR, generateCohortRun } from './forge-fixtures.js';
import { ARIA, DIETRICH } from './pair-run.js';
import { TRACED_PAIR, tracedPairFrames } from './traced-pair-run.js';

const appDir = mkdtempSync(join(tmpdir(), 'paracosm-e2e-cohort-run-'));
const runsDir = join(appDir, 'runs');
process.env.PARACOSM_OUTPUT_DIR = runsDir;

const sessionStore = openSessionStore(join(appDir, 'data', 'sessions.db'));
const startTs = Date.parse('2026-11-16T02:00:00.000Z');

const build = process.env.BUILDER_COMPILE_DIST;

// The capture starts as a first visit. The live run below supplies its own session.
if (!build) {
  const save = async (label: string, frames: string[], first?: string, second?: string) => {
    const events: TimestampedEvent[] = frames.map((sse, i) => ({ ts: startTs + i * 250, sse }));
    await sessionStore.saveSession(events, { scenarioId: marsScenario.id, scenarioName: label, leaderA: first, leaderB: second });
  };
  for (const spec of [DOZENS, MAXIMUM, DOZENS_A7_UNREADABLE, REPORT_ONLY_PAIR, NO_FORGE_PAIR]) {
    const [first, second] = spec.namedActors ?? [];
    await save(spec.label, generateCohortRun(spec), first?.name, second?.name);
  }
  await save(TRACED_PAIR, tracedPairFrames(), ARIA.name, DIETRICH.name);
}

const liveFixture = process.env.BUILDER_COHORT_FIXTURE === '1';
const artifactFixture = liveFixture
  ? JSON.parse(readFileSync(new URL('../../tests/fixtures/runArtifact-v0.8-turn-loop.json', import.meta.url), 'utf8'))
  : null;

const server = createMarsServer({
  env: {
    ...process.env, APP_DIR: appDir, PARACOSM_OUTPUT_DIR: runsDir, PARACOSM_HOSTED_DEMO: '',
    ...(liveFixture ? { OPENAI_API_KEY: 'fixture-openai', PARACOSM_SCENARIO_STORE_DIR: join(appDir, 'scenarios') } : {}),
  },
  maxSimsPerDay: 0,
  runHistoryStore: createSqliteRunHistoryStore({ dbPath: join(appDir, 'runs.db') }),
  sessionStore,
  getDigitalTwinWorld: async () => null,
  ...(liveFixture ? {
    compileFromSeed: async (_input, options) => {
      if (build) {
        options.onProgress?.('draft', 'done');
        options.onSearchProgress?.({
          status: 'done',
          query: 'breakwater evacuation planning',
          sources: [{ title: 'Breakwater report', url: 'https://research.example/breakwater' }],
        });
        options.onProgress?.('milestones', 'generating');
        // Give the real status poll a chance to read a pending job before completion.
        await delay(4_000);
        options.onProgress?.('milestones', 'done');
      }
      const preset = marsScenario.presets[0];
      const pair = preset.leaders ?? [];
      return {
        ...marsScenario,
        id: 'harbour-cohort',
        labels: { ...marsScenario.labels, name: 'Harbour Cohort' },
        presets: [{
          ...preset,
          leaders: Array.from({ length: 24 }, (_, index) => ({
            ...pair[index % pair.length],
            name: `Harbour leader ${index + 1}`,
          })),
        }],
      };
    },
    runBatchSimulations: async (config, broadcast, _signal, scenario, onArtifact) => {
      broadcast('status', { phase: 'starting', maxTurns: config.turns, batch: true, actorCount: config.actors.length });
      broadcast('status', { phase: 'parallel', batch: true, actors: config.actors });
      const batchId = randomUUID();
      for (const [index, actor] of config.actors.entries()) {
        const runId = `${scenario?.id}-${batchId}-${index + 1}`;
        const artifact = {
          ...artifactFixture,
          metadata: { ...artifactFixture.metadata, runId },
          leader: { ...artifactFixture.leader, name: actor.name, archetype: actor.archetype },
        };
        const outputPath = await writeImportedRunArtifact(runId, artifact, runsDir);
        await onArtifact?.({
          ...artifact,
          scenarioExtensions: { ...artifact.scenarioExtensions, outputPath },
        }, actor);
        broadcast('result', {
          actorIndex: index, leader: actor.name, artifact,
          summary: artifact.trajectory.timepoints.at(-1)?.metrics ?? {}, fingerprint: artifact.fingerprint,
        }, actor.name);
      }
      broadcast('complete', { timestamp: new Date(startTs).toISOString(), batch: true });
    },
  } : {}),
});
if (build) {
  const dist = resolve(build);
  const page = readFileSync(resolve(dist, 'index.html'));
  const types: Record<string, string> = {
    '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
  };
  const [dashboard] = server.listeners('request') as Array<(req: IncomingMessage, res: ServerResponse) => void>;
  server.removeListener('request', dashboard);
  server.on('request', (req: IncomingMessage, res: ServerResponse) => {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && path === '/sim') {
      // Keep the real route's visitor cookie and serve the pinned dashboard.
      const end = res.end.bind(res) as (body: Buffer) => ServerResponse;
      res.end = ((..._body: unknown[]) => end(page)) as unknown as ServerResponse['end'];
      dashboard.call(server, req, res);
      return;
    }
    const file = resolve(dist, `.${path}`);
    const type = types[extname(file)];
    if (req.method === 'GET' && type && file.startsWith(dist + sep) && existsSync(file) && statSync(file).isFile()) {
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      createReadStream(file).pipe(res);
      return;
    }
    dashboard.call(server, req, res);
  });
}

server.listen(Number(process.env.PORT ?? 3467));
