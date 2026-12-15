import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ListRunsFilters, RunHistoryStore } from '../stores/run-history.js';
import { publicRunRecord, withSavedSessionLinks, withoutOutputPath, type RunRecord } from '../services/run-record.js';
import type { ParacosmServerMode } from '../server-mode.js';
import type { ScenarioPackage } from '../../engine/types.js';
import { WorldModel, WorldModelReplayError } from '../../runtime/world-model/index.js';
import type { RunArtifact } from '../../engine/schema/index.js';
import { artifactPathInsideRunsDir, readRunArtifactFile } from '../services/run-artifact-file.js';
import type { RunScope } from '../stores/run-history.js';
import { parseInstant, parseRunSort, RUN_SORT_KEYS } from '../services/run-groups.js';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

function clampLimit(raw: string | null): number {
  if (raw === null) return DEFAULT_LIMIT;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  // A fraction under one is one row, never a page of none.
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(n)));
}

function clampOffset(raw: string | null): number {
  if (raw === null) return 0;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

/** A page number of 1 or more, or null when the request names none or one no page has. */
function parsePage(raw: string | null): number | null {
  if (raw === null || !/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/** The modes a list or its totals may be narrowed to. */
function parseMode(raw: string | null): 'turn-loop' | 'batch-trajectory' | 'batch-point' | undefined {
  return raw === 'turn-loop' || raw === 'batch-trajectory' || raw === 'batch-point' ? raw : undefined;
}

/** The most a replay-result body ({"matches": boolean}) may hold. */
const MAX_REPLAY_RESULT_BODY_BYTES = 16 * 1024;

class BodyTooLargeError extends Error {}

/**
 * Reads a request body of at most `maxBytes`. The bytes past the limit
 * are read and dropped, never kept, so the connection stays open for the
 * 413; a longer body then rejects with {@link BodyTooLargeError}.
 */
async function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += buffer.length;
    if (size > maxBytes) {
      chunks.length = 0;
      continue;
    }
    chunks.push(buffer);
  }
  if (size > maxBytes) throw new BodyTooLargeError(`Request body exceeds ${maxBytes} bytes`);
  return Buffer.concat(chunks).toString('utf-8');
}

export interface HandlePlatformApiOptions {
  runHistoryStore: RunHistoryStore;
  corsHeaders: Record<string, string>;
  /**
   * When false, every /api/v1/runs* route returns 403. When true, the
   * routes serve normally. Configured at server-app caller via
   * PARACOSM_ENABLE_RUN_HISTORY_ROUTES env var; default true except in
   * hosted_demo (where the public-demo billing surface should not expose
   * run-history without explicit opt-in).
   */
  paracosmRoutesEnabled: boolean;
  /**
   * Resolves a scenarioId to its compiled ScenarioPackage. The route
   * handler uses this to construct a WorldModel for replay. Returns
   * undefined when the id is not in the catalog (built-in or custom).
   * Wired by server-app.ts as `(id) => customScenarioCatalog.get(id)?.scenario`.
   */
  scenarioLookup: (scenarioId: string) => ScenarioPackage | undefined;
  /**
   * The runs directory a record's `artifactPath` must resolve inside to
   * be read. Defaults to the directory run output is written to
   * (`PARACOSM_OUTPUT_DIR`, else `<cwd>/output`).
   */
  runsDir?: string;
  /**
   * Whose runs this request reaches. Absent, every run (a local server,
   * the platform API, the admin credential). Given, the list and the
   * aggregate hold the runs that scope reaches, and a route that names a
   * run the scope does not reach answers as it does for an id no run has.
   */
  runScope?: RunScope;
  /**
   * The session ids among those given that the session store holds. A run
   * record whose saved session is gone is answered without its session
   * link, so the Library offers no replay link that answers 404.
   */
  savedSessionIds?: (ids: readonly string[]) => Promise<ReadonlySet<string>>;
  savedVerdict?: (id: string, actorName: string | undefined) => Promise<Record<string, unknown> | undefined>;
}

const OUTSIDE_RUNS_DIR_MESSAGE = 'The run\'s artifact file is outside the server\'s runs directory and is not read.';

type ArtifactLoad =
  | { ok: true; artifact: unknown }
  | { ok: false; status: number; body: Record<string, unknown> };

/**
 * Load a record's artifact JSON through the runs-directory check. A
 * path outside the runs directory is refused with
 * `artifact_outside_runs_dir` and never read.
 */
async function loadRecordArtifact(record: RunRecord, runsDir: string | undefined): Promise<ArtifactLoad> {
  const runId = record.runId;
  if (!record.artifactPath) {
    return { ok: false, status: 410, body: { error: 'artifact_unavailable', runId } };
  }
  const read = await readRunArtifactFile(record.artifactPath, runsDir);
  if (!read.ok) {
    if (read.reason === 'outside_runs_dir') {
      console.warn('[run-history] artifact path outside the runs directory refused:', runId);
      return { ok: false, status: 410, body: { error: 'artifact_outside_runs_dir', runId, message: OUTSIDE_RUNS_DIR_MESSAGE } };
    }
    // A file that is not there is told from one a read failed on: only the second may read on another try.
    return read.missing
      ? { ok: false, status: 410, body: { error: 'artifact_unreadable', runId, message: 'Artifact file not found', missing: true } }
      : { ok: false, status: 410, body: { error: 'artifact_unreadable', runId, message: 'Artifact file unreadable' } };
  }
  try {
    return { ok: true, artifact: JSON.parse(read.text) as unknown };
  } catch {
    return { ok: false, status: 410, body: { error: 'artifact_unreadable', runId, message: 'Artifact file unreadable' } };
  }
}

export async function handlePlatformApiRoute(
  req: IncomingMessage,
  res: ServerResponse,
  options: HandlePlatformApiOptions,
): Promise<boolean> {
  // A path the URL parser refuses (`//`, which names no host) is not a
  // platform route; the next handler answers it.
  let url: URL | null = null;
  try {
    url = req.url ? new URL(req.url, 'http://localhost') : null;
  } catch {
    return false;
  }
  if (!url || !url.pathname.startsWith('/api/v1/')) return false;
  if (url.pathname === '/api/v1/demo/status') return false;

  if (!options.paracosmRoutesEnabled) {
    res.writeHead(403, {
      'Content-Type': 'application/json',
      ...options.corsHeaders,
    });
    res.end(JSON.stringify({ error: 'run_history_routes_disabled' }));
    return true;
  }

  try {
    // GET /api/v1/runs — list with filters + pagination. Without `group`,
    // one row a leader record (docs/HTTP_API.md); with `group=run`, one row
    // a run, named by its run key, as the Library lists them.
    if (url.pathname === '/api/v1/runs' && req.method === 'GET') {
      const params = url.searchParams;
      const sourceModeParam = params.get('sourceMode');
      const grouped = params.get('group') === 'run';
      const sort = parseRunSort(params.get('sortBy'), params.get('sortOrder'));
      const limit = clampLimit(params.get('limit'));
      const page = parsePage(params.get('page'));
      const filters: ListRunsFilters = {
        mode: parseMode(params.get('mode')),
        sourceMode: sourceModeParam ? (sourceModeParam as ParacosmServerMode) : undefined,
        scenarioId: params.get('scenario') || undefined,
        actorConfigHash: params.get('leader') || undefined,
        q: params.get('q') || undefined,
        // Filter by Quickstart bundle. The CompareModal uses
        // /api/v1/bundles/:id directly; this filter is for Library tab
        // breadcrumbs and ad-hoc URLs that scope a list to one bundle.
        bundleId: params.get('bundleId') ?? undefined,
        // One run by its key or a leader record's id: a link to a run the
        // Library's page does not hold.
        runKey: params.get('runKey') || undefined,
        createdFrom: parseInstant(params.get('createdFrom')),
        createdBefore: parseInstant(params.get('createdBefore')),
        sortBy: params.has('sortBy') ? sort.sortBy : undefined,
        sortOrder: params.has('sortOrder') ? sort.sortOrder : undefined,
        scope: options.runScope,
        limit,
        // A page, when named, wins over an offset.
        offset: page !== null ? (page - 1) * limit : clampOffset(params.get('offset')),
      };
      const countFilters = {
        mode: filters.mode,
        sourceMode: filters.sourceMode,
        scenarioId: filters.scenarioId,
        actorConfigHash: filters.actorConfigHash,
        q: filters.q,
        bundleId: filters.bundleId,
        runKey: filters.runKey,
        scope: filters.scope,
        createdFrom: filters.createdFrom,
        createdBefore: filters.createdBefore,
      };
      if (grouped) {
        const store = options.runHistoryStore;
        const rows = store.listRunGroups ? await store.listRunGroups(filters) : [];
        const total = store.countRunGroups ? await store.countRunGroups(countFilters) : rows.length;
        const offset = filters.offset ?? 0;
        // A run whose saved replay the server let go is answered without its link.
        const linked = await withSavedSessionLinks(rows, options.savedSessionIds);
        res.writeHead(200, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({
          runs: linked,
          total,
          hasMore: offset + rows.length < total,
          page: Math.floor(offset / limit) + 1,
          pageCount: Math.max(1, Math.ceil(total / limit)),
          pageSize: limit,
          // The order the rows are in: a column the list does not sort by
          // reads as the default, so the caller can correct its address.
          sortBy: sort.sortBy,
          sortOrder: sort.sortOrder,
          sortKeys: RUN_SORT_KEYS,
        }));
        return true;
      }
      const runs = await options.runHistoryStore.listRuns(filters);
      const total = options.runHistoryStore.countRuns
        ? await options.runHistoryStore.countRuns(countFilters)
        : runs.length;
      const hasMore = (filters.offset ?? 0) + runs.length < total;
      const linked = await withSavedSessionLinks(runs, options.savedSessionIds);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        ...options.corsHeaders,
      });
      res.end(JSON.stringify({ runs: linked.map(publicRunRecord), total, hasMore }));
      return true;
    }

    // GET /api/v1/runs/aggregate — must precede the :runId match below.
    // With `group=run` a run counts once and its run time is its longest
    // leader's; the search and the day range narrow it as they narrow the list.
    if (url.pathname === '/api/v1/runs/aggregate' && req.method === 'GET') {
      const params = url.searchParams;
      const sourceModeParam = params.get('sourceMode');
      const aggFilters = {
        mode: parseMode(params.get('mode')),
        sourceMode: sourceModeParam ? (sourceModeParam as ParacosmServerMode) : undefined,
        scenarioId: params.get('scenario') || undefined,
        actorConfigHash: params.get('leader') || undefined,
        q: params.get('q') || undefined,
        createdFrom: parseInstant(params.get('createdFrom')),
        createdBefore: parseInstant(params.get('createdBefore')),
        group: params.get('group') === 'run' ? 'run' as const : undefined,
        scope: options.runScope,
      };
      const stats = options.runHistoryStore.aggregateStats
        ? await options.runHistoryStore.aggregateStats(aggFilters)
        : { totalRuns: 0, totalCostUSD: 0, totalDurationMs: 0, replaysAttempted: 0, replaysMatched: 0 };
      res.writeHead(200, {
        'Content-Type': 'application/json',
        ...options.corsHeaders,
      });
      res.end(JSON.stringify(stats));
      return true;
    }

    // GET /api/v1/runs/scenarios — every scenario the caller's runs were
    // made in, with its count of runs, for the Library's scenario filter.
    // Must precede the :runId match below.
    if (url.pathname === '/api/v1/runs/scenarios' && req.method === 'GET') {
      const scenarios = options.runHistoryStore.scenarioCounts
        ? await options.runHistoryStore.scenarioCounts(options.runScope)
        : [];
      res.writeHead(200, { 'Content-Type': 'application/json', ...options.corsHeaders });
      res.end(JSON.stringify({ scenarios }));
      return true;
    }

    // POST /api/v1/runs/:runId/replay-result — increment counters
    const replayMatch = url.pathname.match(/^\/api\/v1\/runs\/([^/]+)\/replay-result$/);
    if (replayMatch && req.method === 'POST') {
      const runId = decodeURIComponent(replayMatch[1]);
      let body: { matches?: unknown };
      try {
        body = JSON.parse(await readBody(req, MAX_REPLAY_RESULT_BODY_BYTES)) as { matches?: unknown };
      } catch (err) {
        if (err instanceof BodyTooLargeError) {
          res.writeHead(413, { 'Content-Type': 'application/json', ...options.corsHeaders });
          res.end(JSON.stringify({ error: 'body_too_large', limit: MAX_REPLAY_RESULT_BODY_BYTES }));
          return true;
        }
        res.writeHead(400, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'invalid_json' }));
        return true;
      }
      if (typeof body?.matches !== 'boolean') {
        res.writeHead(400, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'matches must be a boolean' }));
        return true;
      }
      const record = await options.runHistoryStore.getRun(runId, options.runScope);
      if (!record) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'not_found', runId }));
        return true;
      }
      await options.runHistoryStore.recordReplayResult?.(runId, body.matches);
      res.writeHead(204, options.corsHeaders);
      res.end();
      return true;
    }

    // POST /api/v1/runs/:runId/replay — re-execute kernel progression
    // against the stored artifact and report match/divergence. The
    // outcome is persisted to the run-history store so the
    // /api/v1/runs/aggregate counters reflect every attempt.
    const replayRunMatch = url.pathname.match(/^\/api\/v1\/runs\/([^/]+)\/replay$/);
    if (replayRunMatch && req.method === 'POST') {
      const runId = decodeURIComponent(replayRunMatch[1]);
      const record = await options.runHistoryStore.getRun(runId, options.runScope);
      if (!record) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'not_found', runId }));
        return true;
      }
      const loaded = await loadRecordArtifact(record, options.runsDir);
      if (!loaded.ok) {
        if (loaded.body.error === 'artifact_unreadable') console.warn('[run-history] artifact unreadable for replay:', runId);
        res.writeHead(loaded.status, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify(loaded.body));
        return true;
      }
      const artifact = loaded.artifact as RunArtifact;

      const scenarioId = artifact.metadata.scenario.id;
      const scenario = options.scenarioLookup(scenarioId);
      if (!scenario) {
        res.writeHead(410, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'scenario_unavailable', scenarioId }));
        return true;
      }

      try {
        const wm = WorldModel.fromScenario(scenario);
        const result = await wm.replay(artifact);
        await options.runHistoryStore.recordReplayResult?.(runId, result.matches);
        res.writeHead(200, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ matches: result.matches, divergence: result.divergence }));
        return true;
      } catch (err) {
        if (err instanceof WorldModelReplayError) {
          res.writeHead(422, { 'Content-Type': 'application/json', ...options.corsHeaders });
          res.end(JSON.stringify({ error: 'replay_preconditions_unmet', message: err.message }));
          return true;
        }
        throw err;
      }
    }

    // GET /api/v1/runs/:runId/swarm — return only the agent-swarm
    // snapshot. Lighter payload than the full artifact when the consumer
    // (e.g., a swarm-network visualization) only needs the roster.
    const swarmMatch = url.pathname.match(/^\/api\/v1\/runs\/([^/]+)\/swarm$/);
    if (swarmMatch && req.method === 'GET') {
      const runId = decodeURIComponent(swarmMatch[1]);
      const record = await options.runHistoryStore.getRun(runId, options.runScope);
      if (!record) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'not_found', runId }));
        return true;
      }
      const loaded = await loadRecordArtifact(record, options.runsDir);
      if (!loaded.ok) {
        res.writeHead(loaded.status, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify(loaded.body));
        return true;
      }
      const swarm = (loaded.artifact as { finalSwarm?: unknown } | null)?.finalSwarm;
      if (!swarm) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'swarm_not_captured', runId, message: 'This run did not produce a swarm snapshot (e.g., batch-point mode).' }));
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', ...options.corsHeaders });
      res.end(JSON.stringify({ runId, swarm }));
      return true;
    }

    // HEAD /api/v1/runs/:runId — lightweight existence check without
    // pulling the artifact file off disk. Used by the dashboard's
    // recently-viewed strip to prune ghost cards left behind by Wipe All
    // / TTL / manual deletion. Returns the same 404 / 410 / 200 shape
    // as the GET variant so callers can branch on status alone.
    const detailMatch = url.pathname.match(/^\/api\/v1\/runs\/([^/]+)$/);
    if (detailMatch && req.method === 'HEAD') {
      const runId = decodeURIComponent(detailMatch[1]);
      const record = await options.runHistoryStore.getRun(runId, options.runScope);
      if (!record) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end();
        return true;
      }
      if (!record.artifactPath || !artifactPathInsideRunsDir(record.artifactPath, options.runsDir)) {
        res.writeHead(410, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end();
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', ...options.corsHeaders });
      res.end();
      return true;
    }
    // GET /api/v1/runs/:runId — load full RunArtifact via record.artifactPath
    if (detailMatch && req.method === 'GET') {
      const runId = decodeURIComponent(detailMatch[1]);
      const record = await options.runHistoryStore.getRun(runId, options.runScope);
      if (!record) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ error: 'not_found', runId }));
        return true;
      }
      const loaded = await loadRecordArtifact(record, options.runsDir);
      const [linked] = await withSavedSessionLinks([record], options.savedSessionIds);
      if (!loaded.ok) {
        // The record is held though its file is not: the answer carries the record, so a reader shows what it holds.
        res.writeHead(loaded.status, { 'Content-Type': 'application/json', ...options.corsHeaders });
        res.end(JSON.stringify({ ...loaded.body, record: publicRunRecord(linked) }));
        return true;
      }
      const verdict = linked.sessionId ? await options.savedVerdict?.(linked.sessionId, linked.actorName) : undefined;
      res.writeHead(200, { 'Content-Type': 'application/json', ...options.corsHeaders });
      res.end(JSON.stringify({
        record: publicRunRecord(linked),
        verdict,
        artifact: loaded.artifact && typeof loaded.artifact === 'object'
          ? withoutOutputPath(loaded.artifact as RunArtifact) : loaded.artifact,
      }));
      return true;
    }
  } catch (error) {
    res.writeHead(500, {
      'Content-Type': 'application/json',
      ...options.corsHeaders,
    });
    res.end(JSON.stringify({ error: String(error) }));
    return true;
  }

  res.writeHead(404, {
    'Content-Type': 'application/json',
    ...options.corsHeaders,
  });
  res.end(JSON.stringify({ error: 'unknown_platform_route', path: url.pathname }));
  return true;
}
