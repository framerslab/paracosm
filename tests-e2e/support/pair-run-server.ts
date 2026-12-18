/**
 * The dashboard server with a stub pair runner, on a port of its own.
 *
 * The server code is the real one, over HTTP and SSE. Only the pair runner,
 * which would call a model for every department of every turn, is stubbed: it
 * writes the frames `runPairSimulations` in src/cli/pair-runner.ts writes
 * before its first model call (`status` with `phase: 'starting'`, then `status`
 * with `phase: 'parallel'` and the leaders, then each leader's first
 * `turn_start`) and holds the run open until the server aborts it, as a new
 * run does. A fork of a saved run goes to a stub fork runner, which writes the
 * frames `runForkSimulation` writes before its first model call (`status` with
 * `fork: true`, then `status` with `phase: 'fork-running'` and its one leader)
 * and holds the fork open the same way. The Digital Twin world, which the
 * server compiles with a model on boot, is none here: no test of this server
 * runs a twin. A run here replaces this server's event buffer and nobody
 * else's.
 */
import { createReadStream, existsSync, mkdtempSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';

import type { CreateMarsServerOptions } from '../../src/server/server-app.js';
import {
  installWatchFigureScenarios, installWatchMedicalScenario, watchPairForkableResult,
  watchPairFrames, watchPairResult, watchPairVerdict,
} from './watch-pair-frames.js';

const port = Number(process.env.PORT ?? 3458);
const scripted = process.env.WATCH_PAIR === '1';
const hosted = process.env.WATCH_HOSTED === '1';
const baseDist = process.env.WATCH_BASE_DIST ? resolve(process.env.WATCH_BASE_DIST) : undefined;
type Runner = NonNullable<CreateMarsServerOptions['runPairSimulations']>;
interface ScriptedRun {
  names: string[];
  broadcast: Parameters<Runner>[1];
  finish?: () => void;
  heldColony?: { visitor: string; event: ReturnType<typeof watchPairFrames>[number] };
}
let live: ScriptedRun | undefined;

const appDir = mkdtempSync(join(tmpdir(), 'paracosm-e2e-pair-run-'));
if (scripted) {
  installWatchMedicalScenario(appDir);
  installWatchFigureScenarios(appDir);
}

/** Holds a run open until a scripted phase finishes it or the server aborts it. */
async function hold(run: ScriptedRun, signal?: AbortSignal) {
  await new Promise<void>(resolve => {
    if (signal?.aborted) return resolve();
    const finish = () => {
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    run.finish = finish;
    signal?.addEventListener('abort', finish, { once: true });
  });
  if (live === run) live = undefined;
}

const server = createMarsServer({
  env: {
    ...process.env,
    APP_DIR: appDir,
    PARACOSM_HOSTED_DEMO: hosted ? 'true' : '',
    ...(scripted ? {
      OPENAI_API_KEY: 'sk-watch-fixture',
      PARACOSM_CLIENT_IP_HEADER: 'x-real-ip',
      RATE_LIMIT_GLOBAL: '0',
      PARACOSM_SCENARIO_STORE_DIR: appDir,
    } : {}),
  },
  maxSimsPerDay: hosted ? 1 : 0,
  ...(scripted ? { siteAnalyticsIds: { ga: '', clarity: '' } } : {}),
  runHistoryStore: createNoopRunHistoryStore(),
  getDigitalTwinWorld: async () => null,
  runPairSimulations: async (config, broadcast, signal) => {
    const { actors, turns, startTime, customEvents } = config;
    broadcast('status', { phase: 'starting', maxTurns: turns, customEvents });
    broadcast('status', {
      phase: 'parallel',
      actors: actors.map(leader => ({ name: leader.name, archetype: leader.archetype, unit: leader.unit, hexaco: leader.hexaco })),
    });
    const run: ScriptedRun = { names: actors.map(leader => leader.name), broadcast };
    if (scripted) live = run;
    for (const leader of scripted ? [] : actors) {
      broadcast('sim', { type: 'turn_start', leader: leader.name, data: { turn: 1, time: startTime, title: 'Director generating...', crisis: '', births: 0, deaths: 0, metrics: {} } }, leader.name);
    }
    await hold(run, signal);
  },
  runForkSimulation: async (config, broadcast, signal) => {
    const [leader] = config.actors;
    broadcast('status', { phase: 'starting', maxTurns: config.turns, customEvents: config.customEvents, fork: true });
    broadcast('status', {
      phase: 'fork-running',
      leader: { name: leader.name, archetype: leader.archetype, unit: leader.unit, hexaco: leader.hexaco },
      parentRunId: config.forkFrom?.parentArtifact.metadata.runId,
      atTurn: config.forkFrom?.atTurn,
    });
    const run: ScriptedRun = { names: [leader.name], broadcast };
    if (scripted) live = run;
    await hold(run, signal);
  },
});

if (scripted) {
  const [dashboard] = server.listeners('request');
  server.removeListener('request', dashboard);
  server.on('request', async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname === '/__watch_frames') {
      try {
        const run = live;
        const owner = await fetch(`http://127.0.0.1:${port}/results`, {
          headers: { 'x-real-ip': String(req.headers['x-real-ip'] ?? ''), cookie: req.headers.cookie ?? '' },
        });
        const { runKey } = await owner.json() as { runKey: string | null };
        const phase = url.searchParams.get('phase');
        const turn = Number(url.searchParams.get('turn'));
        if (!run || live !== run || !runKey || runKey !== url.searchParams.get('runKey') ||
            !Number.isInteger(turn) || turn < 1 || turn > 100) {
          res.writeHead(409).end();
          return;
        }
        if (phase === 'crisis' || phase === 'departments' || phase === 'decisions' || phase === 'decisions-hold-second-colony') {
          const eventPhase = phase === 'decisions-hold-second-colony' ? 'decisions' : phase;
          for (const event of watchPairFrames(run.names, eventPhase, turn)) {
            if (phase === 'decisions-hold-second-colony' && event.type === 'systems_snapshot' && event.leader === run.names[1]) {
              run.heldColony = { visitor: String(req.headers['x-real-ip'] ?? ''), event };
              continue;
            }
            run.broadcast('sim', event, event.leader);
          }
        } else if (phase === 'figures') {
          const readings = JSON.parse(url.searchParams.get('readings') ?? '[]') as Array<Record<string, number> | null>;
          for (const event of watchPairFrames(run.names, 'decisions', turn)) {
            if (event.type === 'turn_done') {
              const metrics = readings[run.names.indexOf(event.leader)];
              if (metrics) run.broadcast('sim', { ...event, data: { ...event.data, metrics } }, event.leader);
            }
          }
        } else if (phase === 'result-first' || phase === 'result-second') {
          const leader = run.names[phase === 'result-first' ? 0 : 1];
          run.broadcast('result', watchPairResult(leader), leader);
        } else if (phase === 'result-forkable') {
          // The first leader's result alone, one Reports can fork from.
          const leader = run.names[0];
          run.broadcast('result', watchPairForkableResult(leader, turn), leader);
        } else if (phase === 'usage') {
          for (const leader of run.names) {
            run.broadcast('sim', { type: 'agent_reactions', leader, data: {
              turn, _cost: { totalCostUSD: turn === 1 ? 0.2 : 0.85, totalTokens: 12400, llmCalls: 14 },
            } }, leader);
          }
        } else if (phase === 'provider-error') {
          const leader = run.names[0];
          run.broadcast('sim', { type: 'provider_error', leader, data: { turn, kind: 'quota', message: 'Fixture quota exhausted' } }, leader);
          run.broadcast('complete', { aborted: true });
          run.finish?.();
        } else if (phase === 'verdict') {
          // `verdict` lays its JSON fields over the stub verdict, and `omit`
          // names the fields a verdict leaves out, as an older one does.
          const verdict: Record<string, unknown> = {
            ...watchPairVerdict(run.names),
            ...JSON.parse(url.searchParams.get('verdict') ?? '{}') as Record<string, unknown>,
          };
          for (const field of (url.searchParams.get('omit') ?? '').split(',').filter(Boolean)) delete verdict[field];
          run.broadcast('verdict', verdict);
          run.broadcast('complete', { timestamp: '2026-11-27T17:00:00.000Z' });
          run.finish?.();
        } else if (phase === 'verdict-failed') {
          // The judge's call failed, as judgePair in src/cli/pair-runner.ts reports it.
          run.broadcast('verdict_skipped', { mode: 'pair', reason: 'generation_failed', detail: 'Fixture judge refused the request' });
          run.broadcast('complete', { timestamp: '2026-11-27T17:00:00.000Z' });
          run.finish?.();
        } else if (phase === 'verdict-skipped') {
          // A pair whose economics profile skips the verdict ends with this
          // frame alone, as src/cli/pair-runner.ts sends it.
          run.broadcast('complete', { timestamp: '2026-11-27T17:00:00.000Z', verdictSkipped: true, economicsProfile: 'deterministic_first' });
          run.finish?.();
        } else if (phase === 'fork-complete') {
          // A fork's end frame. A fork run under a parent leader's name keeps
          // the parent pair's two leaders in the page's history.
          run.broadcast('complete', { timestamp: '2026-11-27T17:00:00.000Z', fork: true });
          run.finish?.();
        } else {
          res.writeHead(400).end();
          return;
        }
        res.writeHead(204).end();
      } catch {
        res.writeHead(500).end();
      }
      return;
    }
    if (baseDist && req.method === 'GET') {
      const name = url.pathname === '/sim' ? 'index.html' : url.pathname === '/' ? 'landing.html' : url.pathname.slice(1);
      const path = resolve(baseDist, name);
      const contentType: Record<string, string> = {
        '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
        '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
      };
      const mime = contentType[extname(name)];
      if (mime && path.startsWith(baseDist + sep) && existsSync(path)) {
        res.writeHead(200, { 'Content-Type': mime });
        createReadStream(path).pipe(res);
        return;
      }
    }
    const run = live;
    if (req.method === 'GET' && url.pathname === '/events' && run?.heldColony && run.heldColony.visitor === req.headers['x-real-ip']) {
      const { event } = run.heldColony;
      delete run.heldColony;
      run.broadcast('sim', event, event.leader);
    }
    dashboard.call(server, req, res);
  });
  server.listen(port, '127.0.0.1');
} else {
  server.listen(port);
}
