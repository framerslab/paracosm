/**
 * The dashboard server with a stub Digital Twin engine, on a port of its own.
 *
 * The server code is the real one, over HTTP and SSE, with the
 * t2d-glp1-protocol scenario read from scenarios/. Only `world.intervene`
 * and `world.simulate` (a subject with no change), which would call a model on
 * every turn, are stubbed: each hands the route the events the engine emits, and with the subject id TWIN_ENGINE_HELD it waits
 * part way through the run until the run's stop signal fires, then returns
 * its artifact marked aborted. The pair runner, which would call a model for every
 * department of every turn, is stubbed too, so a run started from the page's
 * Run controls opens on the stream and holds until the server aborts it, as a
 * new run does. A run here replaces this server's event buffer and nobody
 * else's, so the other specs' server is left alone.
 *
 * Admin writes are on (ADMIN_WRITE=true and an ADMIN_TOKEN), for the test
 * that deletes the server's data while a finished twin's result is on the
 * page. The token guards nothing but this server's temporary folders: its
 * saved sessions and its runs folder are temporary ones, so a wipe sent with
 * the token removes nothing from output/.
 *
 * With TWIN_HOSTED=1 the same server runs as the hosted demo does
 * (PARACOSM_HOSTED_DEMO=true): a twin with no key is on the host's keys and
 * is the caller's one run of the day (TWIN_RUNS_A_DAY sets another count),
 * counted by the address in the x-real-ip header, and a twin that brings a
 * key is on that key. The host
 * holds a stand-in OpenAI key, which no request reaches a model with: the
 * engine and the pair runner are the stubs below. Its analytics ids are
 * empty, so its pages load no vendor script, and the visits it counts go to
 * the specs' own sink on port 3465.
 *
 * With BUILDER_DIST set to a dashboard build's folder, the hosted server
 * serves that build's page and files in place of the checkout's own, for
 * the builder spec's before and after pictures (tests-e2e/support/
 * builder-pictures.ts): the page at /sim keeps the server's visitor cookie,
 * and the instance counts no visits, so neither build shows a consent bar.
 */
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { createMarsServer } from '../../src/server/server-app.js';
import { createNoopRunHistoryStore } from '../../src/server/stores/run-history.js';
import type { WorldModel } from '../../src/runtime/world-model/index.js';
import {
  TWIN_BASELINE_FAILS, TWIN_BASELINE_HELD, TWIN_ENGINE_CUT, TWIN_ENGINE_ERROR, TWIN_ENGINE_FAILS, TWIN_ENGINE_FALLBACK, TWIN_ENGINE_HELD, TWIN_ENGINE_PEOPLED,
  TWIN_ENGINE_SLOW, twinArtifact, twinEvents, twinEventsBeforeHold, twinEventsCut,
  type TwinEvent,
} from './digital-twin-run.js';

const scenario = JSON.parse(readFileSync(new URL('../../scenarios/t2d-glp1-protocol.json', import.meta.url), 'utf-8')) as unknown;

/** The same value tests-e2e/specs/digital-twin-events.spec.ts saves in its page. */
const ADMIN_TOKEN = 'e2e-twin-admin-token';

const root = mkdtempSync(join(tmpdir(), 'paracosm-e2e-digital-twin-'));
const appDir = join(root, 'app');
const runsDir = join(root, 'output');
mkdirSync(appDir);
mkdirSync(runsDir);

interface StubInterveneOptions {
  subject: { id: string };
  intervention?: unknown;
  actor: { name: string; hexaco?: unknown };
  maxTurns?: number;
  onEvent?: (event: TwinEvent) => void;
  /** The run's stop signal, which the route hands the engine on every provider. */
  signal?: AbortSignal;
}

/** The longest the held engine waits for a stop: a test that never stops it leaves no run in flight for good. */
const HELD_ENGINE_MS = 60_000;

/** The stub engine: a run with a change, or, for no intervention, one of the same subject with figures and decisions of its own. */
const engine = async ({ subject, intervention, actor, maxTurns, onEvent, signal }: StubInterveneOptions) => {
  const changed = intervention !== undefined;
  const events = twinEvents(actor.name, maxTurns, subject.id === TWIN_ENGINE_PEOPLED, changed);
  const artifact = twinArtifact(subject, intervention, maxTurns, actor);
  /** Writes these events, then waits for the run's stop, as the engine waits on a model call. */
  const hold = async (written: readonly TwinEvent[]) => {
    for (const event of written) {
      onEvent?.(event);
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    await new Promise<void>(resolve => {
      if (signal?.aborted) return resolve();
      const timer = setTimeout(resolve, HELD_ENGINE_MS);
      signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
    });
    return signal?.aborted ? { ...artifact, aborted: true } : artifact;
  };
  if (subject.id === TWIN_ENGINE_FAILS) {
    onEvent?.(events[0]);
    throw new Error(TWIN_ENGINE_ERROR);
  }
  if (subject.id === TWIN_ENGINE_HELD) return hold(twinEventsBeforeHold(actor.name, maxTurns));
  const firstTurn = events.filter(event => event.data.turn === 1);
  if (!changed && subject.id === TWIN_BASELINE_HELD) return hold(firstTurn);
  if (!changed && subject.id === TWIN_BASELINE_FAILS) {
    for (const event of firstTurn) onEvent?.(event);
    throw new Error(TWIN_ENGINE_ERROR);
  }
  if (subject.id === TWIN_ENGINE_CUT) {
    for (const event of twinEventsCut(actor.name, maxTurns)) onEvent?.(event);
    // The record holds the turns that were played to their end: the first alone.
    return {
      ...twinArtifact(subject, intervention, 1, actor.name),
      aborted: true, providerError: { kind: 'quota', provider: 'openai', message: 'The provider said no.' },
    };
  }
  const gapMs = subject.id === TWIN_ENGINE_SLOW ? 150 : 5;
  if (subject.id === TWIN_ENGINE_FALLBACK) {
    const firstTurnEnds = events.findIndex(event => event.type === 'turn_done') + 1;
    events.splice(firstTurnEnds, 0, {
      type: 'validation_fallback',
      leader: actor.name,
      data: { site: 'commander:turn1:event1', schemaName: 'CommanderDecision', rawTextPreview: '{}', error: 'Validation failed after 3 attempts' },
    });
  }
  for (const event of events) {
    onEvent?.(event);
    await new Promise(resolve => setTimeout(resolve, gapMs));
  }
  return artifact;
};
const world = { scenario, intervene: engine, simulate: engine } as unknown as WorldModel;

/** True when this instance runs as the hosted demo does. */
const HOSTED = process.env.TWIN_HOSTED === '1';

/** The dashboard build this instance serves in place of the checkout's own, for the builder pictures. */
const BUILD = process.env.BUILDER_DIST ? resolve(process.env.BUILDER_DIST) : undefined;

const server = createMarsServer({
  env: {
    ...process.env,
    APP_DIR: appDir,
    PARACOSM_OUTPUT_DIR: runsDir,
    PARACOSM_HOSTED_DEMO: HOSTED ? 'true' : '',
    ...(HOSTED
      ? { PARACOSM_CLIENT_IP_HEADER: 'x-real-ip', RATE_LIMIT_GLOBAL: '0', PARACOSM_DISABLE_RUN_HISTORY: '1', OPENAI_API_KEY: 'sk-twin-hosted-stand-in' }
      : { ADMIN_WRITE: 'true', ADMIN_TOKEN }),
  },
  // The hosted demo counts its visits: this one's go to the specs' own sink.
  ...(HOSTED && !BUILD ? { siteAnalyticsIds: { ga: '', clarity: '' }, countEventUrl: 'http://127.0.0.1:3465/api/event' } : {}),
  runHistoryStore: createNoopRunHistoryStore(),
  getDigitalTwinWorld: async () => world,
  maxSimsPerDay: HOSTED ? Number(process.env.TWIN_RUNS_A_DAY ?? 1) : 0,
  // Each test is a visitor of its own, and a pair run here holds until it is
  // stopped: nothing stops it when the test's page closes, before the
  // watchdog's grace. Under the default cap of 3 runs in flight, the tests
  // that start a pair run filled the server and the later tests' twins were
  // refused with a 503.
  maxRuns: 64,
  // One status frame names the turn count and the leaders, which is what
  // marks a run running on the page, then each leader's first turn.
  runPairSimulations: async (config, broadcast, signal) => {
    const { actors, turns, startTime } = config;
    broadcast('status', {
      phase: 'parallel',
      maxTurns: turns,
      actors: actors.map(leader => ({ name: leader.name, archetype: leader.archetype, unit: leader.unit, hexaco: leader.hexaco })),
    });
    for (const leader of actors) {
      broadcast('sim', { type: 'turn_start', leader: leader.name, data: { turn: 1, time: startTime, title: 'Director generating...', crisis: '', births: 0, deaths: 0, metrics: {} } }, leader.name);
    }
    await new Promise<void>(resolve => {
      if (signal?.aborted) return resolve();
      signal?.addEventListener('abort', () => resolve(), { once: true });
    });
  },
});
if (BUILD) {
  const page = readFileSync(resolve(BUILD, 'index.html'));
  const types: Record<string, string> = {
    '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
  };
  const [dashboard] = server.listeners('request') as Array<(req: IncomingMessage, res: ServerResponse) => void>;
  server.removeListener('request', dashboard);
  server.on('request', (req: IncomingMessage, res: ServerResponse) => {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && (path === '/sim' || path.startsWith('/sim/'))) {
      // The server writes its headers (the visitor cookie among them), then this build's page.
      const end = res.end.bind(res) as (body: Buffer) => ServerResponse;
      res.end = ((..._body: unknown[]) => end(page)) as unknown as ServerResponse['end'];
      dashboard.call(server, req, res);
      return;
    }
    const file = resolve(BUILD, `.${decodeURIComponent(path)}`);
    const type = types[extname(file)];
    if (req.method === 'GET' && type && file.startsWith(BUILD + sep) && existsSync(file) && statSync(file).isFile()) {
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      createReadStream(file).pipe(res);
      return;
    }
    dashboard.call(server, req, res);
  });
}

server.listen(Number(process.env.PORT ?? 3457));
