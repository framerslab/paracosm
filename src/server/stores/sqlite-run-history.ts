/**
 * SQL-backed implementation of {@link RunHistoryStore}, built on
 * `@framers/sql-storage-adapter`. Given only `dbPath`, it opens
 * better-sqlite3, or sql.js when the native module isn't installable;
 * `STORAGE_ADAPTER` and `DATABASE_URL` have no effect, because
 * `createDatabase({ file })` fixes that order in Node. Another backend,
 * such as Postgres, takes `databaseOptions` (for example
 * `{ type: 'postgres', url }`).
 *
 * Single `runs` table with composite per-filter indexes. Run records
 * are tiny (~200 bytes); 100K rows fits in 20 MB. No retention cap;
 * add `PARACOSM_RUN_HISTORY_MAX_ROWS` env var if traffic ever warrants it.
 *
 * @module paracosm/cli/server/sqlite-run-history-store
 */
import { createDatabase, type StorageAdapter, type DatabaseOptions } from '@framers/sql-storage-adapter';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { RunRecord } from '../services/run-record.js';
import { runOutcome, type RunGroupRow, type RunSortKey, type RunSortOrder } from '../services/run-groups.js';
import type { InsertRunOptions, ListRunsFilters, RunAggregateFilters, RunCountFilters, RunHistoryStore, RunScope, RunsAggregate } from './run-history.js';

export interface SqliteRunHistoryStoreOptions {
  /** SQLite database path, opened unless `databaseOptions` is given. */
  dbPath: string;
  /**
   * Optional override forwarded to `createDatabase`. Tests use this to
   * pin `type: 'memory'` for hermetic isolation; production code
   * leaves it undefined, so the store opens `dbPath` with SQLite.
   */
  databaseOptions?: DatabaseOptions;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;

function clampLimit(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw) || raw <= 0) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(raw)));
}

function clampOffset(raw: number | undefined): number {
  if (raw === undefined || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.floor(raw);
}

interface RunRow {
  run_id: string;
  created_at: string;
  scenario_id: string;
  scenario_version: string;
  actor_config_hash: string;
  economics_profile: string;
  source_mode: string;
  created_by: string;
  artifact_path: string | null;
  cost_usd: number | null;
  duration_ms: number | null;
  mode: string | null;
  actor_name: string | null;
  actor_archetype: string | null;
  ai_authorship: string | null;
  bundle_id: string | null;
  summary_trajectory: string | null;
  summary_metric?: string | null;
  replay_attempts: number | null;
  replay_matches: number | null;
  session_id: string | null;
  run_key?: string | null;
  turns?: number | null;
  end_state?: string | null;
  winner?: string | null;
  verdict_cost_usd?: number | null;
}

function rowToRecord(row: RunRow): RunRecord {
  // Omit undefined optional fields so deepEqual against records constructed
  // without those fields succeeds. Spread only when value is non-null.
  const record: RunRecord = {
    runId: row.run_id,
    createdAt: row.created_at,
    scenarioId: row.scenario_id,
    scenarioVersion: row.scenario_version,
    actorConfigHash: row.actor_config_hash,
    economicsProfile: row.economics_profile,
    sourceMode: row.source_mode as RunRecord['sourceMode'],
    createdBy: row.created_by as RunRecord['createdBy'],
  };
  if (row.artifact_path !== null) record.artifactPath = row.artifact_path;
  if (row.cost_usd !== null) record.costUSD = row.cost_usd;
  if (row.duration_ms !== null) record.durationMs = row.duration_ms;
  if (row.mode !== null) record.mode = row.mode as RunRecord['mode'];
  if (row.actor_name !== null) record.actorName = row.actor_name;
  if (row.actor_archetype !== null) record.actorArchetype = row.actor_archetype;
  if (row.ai_authorship) {
    try {
      const parsed = JSON.parse(row.ai_authorship);
      if (parsed && typeof parsed.model === 'string' && Array.isArray(parsed.fields)) record.aiAuthorship = parsed;
    } catch { /* Legacy or malformed metadata has no authorship. */ }
  }
  if (row.bundle_id !== null) record.bundleId = row.bundle_id;
  if (row.session_id !== null) record.sessionId = row.session_id;
  if (row.run_key != null) record.runKey = row.run_key;
  if (row.turns != null) record.turns = Number(row.turns);
  if (row.end_state === 'completed' || row.end_state === 'stopped' || row.end_state === 'failed') record.endState = row.end_state;
  if (row.winner != null) record.winner = row.winner;
  if (row.verdict_cost_usd != null) record.verdictCostUSD = Number(row.verdict_cost_usd);
  if (row.summary_metric != null) record.summaryMetric = row.summary_metric;
  if (row.summary_trajectory !== null) {
    try {
      const parsed = JSON.parse(row.summary_trajectory) as unknown;
      if (Array.isArray(parsed) && parsed.every(n => typeof n === 'number')) {
        record.summaryTrajectory = parsed;
      }
    } catch {
      // Corrupt JSON in older row -- skip; cell renders without sparkline.
    }
  }
  return record;
}

function isSqliteAdapter(adapter: StorageAdapter): boolean {
  return adapter.kind === 'better-sqlite3' || adapter.kind === 'sqljs';
}

/**
 * v0.7 -> v0.8 in-place migration. The leader -> actor rename in 0.8.0
 * renamed three columns; legacy production databases still have the
 * old names and would crash boot when the adapter prepares an INSERT
 * referencing actor_*. Rename each in place if the legacy column is
 * present and the new column is absent. Only runs on SQLite — Postgres
 * tenants spin up with the v0.8 schema directly.
 */
async function migrateLeaderColumnsToActor(adapter: StorageAdapter): Promise<void> {
  if (!isSqliteAdapter(adapter)) return;
  const cols = await adapter.all<{ name: string }>(`PRAGMA table_info(runs)`);
  const colNames = new Set(cols.map((c) => c.name));
  const renames: ReadonlyArray<readonly [string, string]> = [
    ['leader_config_hash', 'actor_config_hash'],
    ['leader_name', 'actor_name'],
    ['leader_archetype', 'actor_archetype'],
  ];
  for (const [legacy, modern] of renames) {
    if (colNames.has(legacy) && !colNames.has(modern)) {
      await adapter.exec(`ALTER TABLE runs RENAME COLUMN ${legacy} TO ${modern};`);
    }
  }
  // Drop the legacy index name if it lingered after the rename.
  try {
    await adapter.exec(`DROP INDEX IF EXISTS idx_runs_leader_created;`);
  } catch (err) {
    void err;
  }
}

/**
 * Idempotent column-add migration. SQLite raises "duplicate column name"
 * when the column already exists; we swallow that and propagate any other
 * error. Called from the schema bootstrap on every store creation; safe
 * to run repeatedly. SQLite-only — Postgres tenants get the v0.8 columns
 * inline in the CREATE TABLE.
 */
async function ensureRunsColumns(adapter: StorageAdapter): Promise<void> {
  if (!isSqliteAdapter(adapter)) return;
  const newCols: ReadonlyArray<readonly [string, string]> = [
    ['artifact_path', 'TEXT'],
    ['cost_usd', 'REAL'],
    ['duration_ms', 'INTEGER'],
    ['mode', 'TEXT'],
    ['actor_name', 'TEXT'],
    ['actor_archetype', 'TEXT'],
    ['ai_authorship', 'TEXT'],
    ['replay_attempts', 'INTEGER DEFAULT 0'],
    ['replay_matches', 'INTEGER DEFAULT 0'],
    ['bundle_id', 'TEXT'],
    ['summary_trajectory', 'TEXT'],
    // The metric summary_trajectory samples (RunRecord.summaryMetric). NULL
    // for a record written before the column.
    ['summary_metric', 'TEXT'],
    // Session-store id the run's events were saved under. Populated
    // asynchronously by linkSessionId once the broadcast handler's
    // autoSaveOnComplete pass returns. NULL for legacy runs that
    // predate the link wire-up and for runs whose save failed.
    ['session_id', 'TEXT'],
    // The key of the visitor the run belongs to (InsertRunOptions.owner).
    // NULL for a run recorded before the column and for a run no visitor
    // owns.
    ['owner', 'TEXT'],
    // The launch's run key, the turns the leader completed, how it ended
    // and the winner its launch's verdict named (RunRecord). NULL for a
    // record written before the columns.
    ['run_key', 'TEXT'],
    ['turns', 'INTEGER'],
    ['end_state', 'TEXT'],
    ['winner', 'TEXT'],
    // What the launch's verdict cost, on the launch's first record alone
    // (RunRecord.verdictCostUSD). NULL on every other record.
    ['verdict_cost_usd', 'REAL'],
  ];
  for (const [name, type] of newCols) {
    try {
      await adapter.exec(`ALTER TABLE runs ADD COLUMN ${name} ${type};`);
    } catch (err) {
      const msg = String((err as Error).message ?? err);
      if (!msg.includes('duplicate column name')) throw err;
    }
  }
}

/**
 * Adds the `owner` column to a Postgres `runs` table made before it.
 * Postgres takes ADD COLUMN IF NOT EXISTS; the SQLite table gets the
 * column from {@link ensureRunsColumns}.
 */
async function ensureRunsOwnerColumnOnPostgres(adapter: StorageAdapter): Promise<void> {
  if (adapter.kind !== 'postgres' && adapter.kind !== 'supabase-postgres') return;
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS owner TEXT');
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS ai_authorship TEXT');
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS run_key TEXT');
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS turns INTEGER');
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS end_state TEXT');
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS winner TEXT');
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS summary_metric TEXT');
  await adapter.exec('ALTER TABLE runs ADD COLUMN IF NOT EXISTS verdict_cost_usd REAL');
}

async function bootstrapSchema(adapter: StorageAdapter): Promise<void> {
  await adapter.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      run_id              TEXT PRIMARY KEY NOT NULL,
      created_at          TEXT NOT NULL,
      scenario_id         TEXT NOT NULL,
      scenario_version    TEXT NOT NULL,
      actor_config_hash   TEXT NOT NULL,
      economics_profile   TEXT NOT NULL,
      source_mode         TEXT NOT NULL,
      created_by          TEXT NOT NULL,
      artifact_path       TEXT,
      cost_usd            REAL,
      duration_ms         INTEGER,
      mode                TEXT,
      actor_name          TEXT,
      actor_archetype     TEXT,
      ai_authorship       TEXT,
      replay_attempts     INTEGER DEFAULT 0,
      replay_matches      INTEGER DEFAULT 0,
      bundle_id           TEXT,
      summary_trajectory  TEXT,
      summary_metric      TEXT,
      session_id          TEXT,
      owner               TEXT,
      run_key             TEXT,
      turns               INTEGER,
      end_state           TEXT,
      winner              TEXT,
      verdict_cost_usd    REAL
    );
  `);
  await adapter.exec(`CREATE INDEX IF NOT EXISTS idx_runs_created_at        ON runs (created_at DESC);`);
  await adapter.exec(`CREATE INDEX IF NOT EXISTS idx_runs_scenario_created  ON runs (scenario_id, created_at DESC);`);
  await adapter.exec(`CREATE INDEX IF NOT EXISTS idx_runs_mode_created      ON runs (source_mode, created_at DESC);`);

  // Run column-rename migration (0.7 -> 0.8) before the actor_*
  // indexes so SQLite legacy databases get their columns present
  // when the indexes are created.
  await migrateLeaderColumnsToActor(adapter);
  await ensureRunsColumns(adapter);
  await ensureRunsOwnerColumnOnPostgres(adapter);

  for (const indexSql of [
    `CREATE INDEX IF NOT EXISTS idx_runs_actor_created     ON runs (actor_config_hash, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_runs_sim_mode_created  ON runs (mode, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_runs_bundle_created    ON runs (bundle_id, created_at ASC);`,
    `CREATE INDEX IF NOT EXISTS idx_runs_owner_created     ON runs (owner, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_runs_run_key           ON runs (run_key);`,
  ]) {
    try {
      await adapter.exec(indexSql);
    } catch (err) {
      console.warn('[run-history-store] index skipped:', err);
    }
  }
}

function buildInsertParams(run: RunRecord, options: InsertRunOptions | undefined): Record<string, unknown> {
  return {
    runId: run.runId,
    createdAt: run.createdAt,
    scenarioId: run.scenarioId,
    scenarioVersion: run.scenarioVersion,
    actorConfigHash: run.actorConfigHash,
    economicsProfile: run.economicsProfile,
    sourceMode: run.sourceMode,
    createdBy: run.createdBy,
    artifactPath: run.artifactPath ?? null,
    costUSD: run.costUSD ?? null,
    durationMs: run.durationMs ?? null,
    mode: run.mode ?? null,
    actorName: run.actorName ?? null,
    actorArchetype: run.actorArchetype ?? null,
    aiAuthorship: run.aiAuthorship ? JSON.stringify(run.aiAuthorship) : null,
    bundleId: run.bundleId ?? null,
    summaryTrajectory: run.summaryTrajectory ? JSON.stringify(run.summaryTrajectory) : null,
    summaryMetric: run.summaryMetric ?? null,
    sessionId: run.sessionId ?? null,
    owner: options?.owner ?? null,
    runKey: run.runKey ?? null,
    turns: run.turns ?? null,
    endState: run.endState ?? null,
    winner: run.winner ?? null,
    verdictCostUSD: run.verdictCostUSD ?? null,
  };
}

const INSERT_RUN_SQL = `
  INSERT OR IGNORE INTO runs
    (run_id, created_at, scenario_id, scenario_version, actor_config_hash,
     economics_profile, source_mode, created_by,
     artifact_path, cost_usd, duration_ms, mode, actor_name, actor_archetype, ai_authorship,
     bundle_id, summary_trajectory, summary_metric, session_id, owner, run_key, turns, end_state, winner, verdict_cost_usd)
  VALUES
    (@runId, @createdAt, @scenarioId, @scenarioVersion, @actorConfigHash,
     @economicsProfile, @sourceMode, @createdBy,
     @artifactPath, @costUSD, @durationMs, @mode, @actorName, @actorArchetype, @aiAuthorship,
     @bundleId, @summaryTrajectory, @summaryMetric, @sessionId, @owner, @runKey, @turns, @endState, @winner, @verdictCostUSD)
`;

/** The filters a WHERE clause is built from. */
type WhereFilters = Omit<ListRunsFilters, 'limit' | 'offset' | 'sortBy' | 'sortOrder'>;

/** A run's key: the `bundleId` of a run of two leaders and more, the `runId` of a run of one. */
const RUN_KEY_SQL = 'COALESCE(bundle_id, run_id)';
/**
 * What the records of a group cost: every leader's cost and the verdict's,
 * which one record of its launch holds. NULL while no record holds a leader's
 * cost, whatever the verdict's says.
 */
const COST_SQL = 'CASE WHEN COUNT(cost_usd) = 0 THEN NULL ELSE SUM(cost_usd) + COALESCE(SUM(verdict_cost_usd), 0) END';
/** The search over a leader record: its scenario, its leader's name and archetype. */
const SEARCH_SQL = '(scenario_id LIKE @q OR actor_name LIKE @q OR actor_archetype LIKE @q)';

/**
 * The clauses each filter adds. `grouped` keeps a run whole: the search,
 * the mode, the scenario, the leader and the bundle pick the runs one of
 * whose leaders the caller's scope reaches and matches, every leader of
 * such a run is counted, and the day range is the run's own (the grouped
 * query's HAVING), never a leader's.
 */
function whereClauses(filters: WhereFilters | undefined, grouped = false): { clauses: string[]; params: Record<string, string> } {
  if (grouped) {
    const member = whereClauses({ ...filters, createdFrom: undefined, createdBefore: undefined });
    const scope = whereClauses({ scope: filters?.scope });
    const picks = member.clauses.length > scope.clauses.length;
    const clauses = [...scope.clauses];
    if (picks) clauses.push(`${RUN_KEY_SQL} IN (SELECT ${RUN_KEY_SQL} FROM runs WHERE ${member.clauses.join(' AND ')})`);
    return { clauses, params: { ...member.params, ...scope.params } };
  }
  const clauses: string[] = [];
  const params: Record<string, string> = {};
  if (filters?.mode) {
    clauses.push('mode = @mode');
    params.mode = filters.mode;
  }
  if (filters?.sourceMode) {
    clauses.push('source_mode = @sourceMode');
    params.sourceMode = filters.sourceMode;
  }
  if (filters?.scenarioId) {
    clauses.push('scenario_id = @scenarioId');
    params.scenarioId = filters.scenarioId;
  }
  if (filters?.actorConfigHash) {
    clauses.push('actor_config_hash = @actorConfigHash');
    params.actorConfigHash = filters.actorConfigHash;
  }
  if (filters?.q) {
    clauses.push(SEARCH_SQL);
    params.q = `%${filters.q}%`;
  }
  if (filters?.bundleId) {
    clauses.push('bundle_id = @bundleId');
    params.bundleId = filters.bundleId;
  }
  if (filters?.runKey) {
    // A run's key, or one of its leader records' ids (an old link).
    clauses.push(`(${RUN_KEY_SQL} = @runKey OR run_id = @runKey)`);
    params.runKey = filters.runKey;
  }
  if (filters?.createdFrom) {
    clauses.push('created_at >= @createdFrom');
    params.createdFrom = filters.createdFrom;
  }
  if (filters?.createdBefore) {
    clauses.push('created_at < @createdBefore');
    params.createdBefore = filters.createdBefore;
  }
  if (filters?.scope) {
    if (filters.scope.owner === null) {
      // A caller the server knows no visitor for reaches no run.
      clauses.push('1 = 0');
    } else {
      clauses.push('owner = @owner');
      params.owner = filters.scope.owner;
    }
  }
  return { clauses, params };
}

function buildWhere(filters: WhereFilters | undefined): { where: string; params: Record<string, string> } {
  const { clauses, params } = whereClauses(filters);
  return {
    where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

/** The leader-record list's order: scenario, turns, cost, run time or date, then the newest first. */
function recordOrder(sortBy: RunSortKey | undefined, sortOrder: RunSortOrder | undefined): string {
  const dir = sortOrder === 'asc' ? 'ASC' : 'DESC';
  switch (sortBy) {
    case 'scenario': return `scenario_id ${dir}, created_at DESC, run_id DESC`;
    case 'turns': return `(turns IS NULL) ASC, turns ${dir}, created_at DESC, run_id DESC`;
    case 'cost': return `(cost_usd IS NULL) ASC, cost_usd ${dir}, created_at DESC, run_id DESC`;
    // A time of zero or less is none recorded, as the Library words it.
    case 'runtime': return `(duration_ms IS NULL OR duration_ms <= 0) ASC, CASE WHEN duration_ms > 0 THEN duration_ms END ${dir}, created_at DESC, run_id DESC`;
    default: return `created_at ${dir}, run_id ${dir}`;
  }
}

/**
 * The runs the filters reach, one row a run key, with what the list,
 * its count and its totals read. The day range is the run's, by its
 * first leader record.
 */
function groupedRunsSql(filters: WhereFilters | undefined): { sql: string; params: Record<string, string> } {
  const { clauses, params } = whereClauses(filters, true);
  const having: string[] = [];
  if (filters?.createdFrom) {
    having.push('MIN(created_at) >= @createdFrom');
    params.createdFrom = filters.createdFrom;
  }
  if (filters?.createdBefore) {
    having.push('MIN(created_at) < @createdBefore');
    params.createdBefore = filters.createdBefore;
  }
  const sql = `
    SELECT
      ${RUN_KEY_SQL}                       AS group_key,
      MIN(created_at)                      AS created_at,
      MIN(scenario_id)                     AS scenario_id,
      COUNT(*)                             AS leader_count,
      MAX(turns)                           AS turns,
      ${COST_SQL}                          AS cost_usd,
      MAX(duration_ms)                     AS duration_ms,
      MAX(winner)                          AS winner,
      MIN(CASE WHEN end_state = 'failed' THEN COALESCE(turns, 0) + 1 END) AS failed_at,
      MAX(CASE WHEN end_state = 'stopped' THEN COALESCE(turns, 0) END)    AS stopped_at,
      MAX(session_id)                      AS session_id,
      MAX(run_key)                         AS launch_key,
      MAX(mode)                            AS mode,
      SUM(COALESCE(replay_attempts, 0))    AS replay_attempts,
      SUM(COALESCE(replay_matches, 0))     AS replay_matches
    FROM runs
    ${clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''}
    GROUP BY ${RUN_KEY_SQL}
    ${having.length > 0 ? `HAVING ${having.join(' AND ')}` : ''}
  `;
  return { sql, params };
}

/**
 * The outcome's words in the order they sort: "Failed at turn", "No
 * verdict", "Ranked first:", "Stopped at turn", "Verdict:", so a sort by
 * outcome reads in the order of its words, and turns in number order.
 */
const OUTCOME_RANK_SQL = `CASE
  WHEN winner IS NOT NULL AND winner <> '' AND leader_count >= 3 THEN 3
  WHEN winner IS NOT NULL THEN 5
  WHEN failed_at IS NOT NULL THEN 1
  WHEN stopped_at IS NOT NULL THEN 4
  ELSE 2
END`;

/** The run list's order for `sortBy` and `sortOrder`, the newest first among equals. */
function groupOrder(sortBy: RunSortKey | undefined, sortOrder: RunSortOrder | undefined): string {
  const dir = sortOrder === 'asc' ? 'ASC' : 'DESC';
  const ties = 'created_at DESC, group_key DESC';
  switch (sortBy) {
    case 'scenario': return `scenario_id ${dir}, ${ties}`;
    case 'leaders': return `leader_count ${dir}, ${ties}`;
    case 'turns': return `(turns IS NULL) ASC, turns ${dir}, ${ties}`;
    case 'cost': return `(cost_usd IS NULL) ASC, cost_usd ${dir}, ${ties}`;
    // A run's time is its longest leader's; a run that records none (or a time of zero or less, which the Library words as none) comes last either way.
    // Among the runs that record none, the newest first, whatever their time of zero or none.
    case 'runtime': return `(duration_ms IS NULL OR duration_ms <= 0) ASC, CASE WHEN duration_ms > 0 THEN duration_ms END ${dir}, ${ties}`;
    case 'outcome': return `outcome_rank ${dir}, outcome_name ${dir}, outcome_turn ${dir}, ${ties}`;
    default: return `created_at ${dir}, group_key ${dir}`;
  }
}

interface GroupRow {
  group_key: string;
  created_at: string;
  scenario_id: string;
  leader_count: number;
  turns: number | null;
  cost_usd: number | null;
  duration_ms: number | null;
  winner: string | null;
  failed_at: number | null;
  stopped_at: number | null;
  session_id: string | null;
  launch_key: string | null;
  mode: string | null;
}

interface MemberRow {
  run_id: string;
  group_key: string;
  actor_name: string | null;
  ai_authorship: string | null;
  summary_trajectory: string | null;
  summary_metric: string | null;
}

function parseTrajectory(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.every(n => typeof n === 'number') ? parsed : [];
  } catch {
    return [];
  }
}

function parseAuthorship(raw: string | null): RunRecord['aiAuthorship'] | undefined {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.model === 'string' && Array.isArray(parsed.fields) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/** A run's row from its grouped figures and its leaders' records, in the order they finished. */
function groupRowOf(row: GroupRow, members: MemberRow[]): RunGroupRow {
  const leaderCount = Number(row.leader_count);
  const winner = row.winner;
  const line = (winner ? members.find(m => m.actor_name === winner) : undefined) ?? members[0];
  const out: RunGroupRow = {
    runKey: row.group_key,
    runIds: members.map(m => m.run_id),
    leaderCount,
    leaders: members.slice(0, 2).map(m => {
      const leader: RunGroupRow['leaders'][number] = { runId: m.run_id };
      if (m.actor_name !== null) leader.name = m.actor_name;
      const authorship = parseAuthorship(m.ai_authorship);
      if (authorship) leader.aiAuthorship = authorship;
      return leader;
    }),
    scenarioId: row.scenario_id,
    createdAt: row.created_at,
    outcome: runOutcome({
      leaderCount,
      winner,
      failedAt: row.failed_at === null ? null : Number(row.failed_at),
      stoppedAt: row.stopped_at === null ? null : Number(row.stopped_at),
    }),
    trajectory: parseTrajectory(line?.summary_trajectory ?? null),
  };
  if (line?.summary_metric != null && out.trajectory.length > 0) out.trajectoryMetric = line.summary_metric;
  // Whose line it is: the winner's record where the run keeps it, else the first leader's.
  if (line?.actor_name != null && out.trajectory.length > 0) out.trajectoryLeader = line.actor_name;
  if (row.turns !== null) out.turns = Number(row.turns);
  if (row.cost_usd !== null) out.costUSD = Number(row.cost_usd);
  if (row.duration_ms !== null) out.durationMs = Number(row.duration_ms);
  if (row.session_id !== null) out.sessionId = row.session_id;
  if (row.launch_key !== null) out.launchKey = row.launch_key;
  if (row.mode === 'turn-loop' || row.mode === 'batch-trajectory' || row.mode === 'batch-point') out.mode = row.mode;
  return out;
}

/**
 * Build an SQL-backed run history store. Returns a sync handle whose
 * methods are async; the underlying adapter is opened lazily on first
 * call so this factory plugs into the existing sync `createMarsServer`
 * boot path without forcing every caller to become async.
 */
export function createSqliteRunHistoryStore(options: SqliteRunHistoryStoreOptions): RunHistoryStore {
  const { dbPath, databaseOptions } = options;
  if (dbPath !== ':memory:' && !databaseOptions?.type && dbPath) {
    // Pre-create the parent directory for SQLite paths so the first
    // adapter open doesn't crash on a missing folder.
    try {
      mkdirSync(dirname(dbPath), { recursive: true });
    } catch (err) {
      void err;
    }
  }

  let adapterPromise: Promise<StorageAdapter> | null = null;
  function getAdapter(): Promise<StorageAdapter> {
    if (!adapterPromise) {
      adapterPromise = (async () => {
        const adapter = await createDatabase(databaseOptions ?? { file: dbPath });
        await bootstrapSchema(adapter);
        return adapter;
      })();
    }
    return adapterPromise;
  }

  return {
    async insertRun(run: RunRecord, insertOptions?: InsertRunOptions): Promise<void> {
      const adapter = await getAdapter();
      await adapter.run(INSERT_RUN_SQL, buildInsertParams(run, insertOptions));
    },

    async listRuns(filters?: ListRunsFilters): Promise<RunRecord[]> {
      const adapter = await getAdapter();
      const { where, params } = buildWhere(filters);
      const limit = clampLimit(filters?.limit);
      const offset = clampOffset(filters?.offset);
      const order = recordOrder(filters?.sortBy, filters?.sortOrder);
      const sql = `SELECT * FROM runs ${where} ORDER BY ${order} LIMIT @__limit OFFSET @__offset`;
      const rows = await adapter.all<RunRow>(sql, { ...params, __limit: limit, __offset: offset });
      return rows.map(rowToRecord);
    },

    async getRun(runId: string, scope?: RunScope): Promise<RunRecord | null> {
      if (scope && scope.owner === null) return null;
      const adapter = await getAdapter();
      const row = scope
        ? await adapter.get<RunRow>(`SELECT * FROM runs WHERE run_id = ? AND owner = ?`, [runId, scope.owner])
        : await adapter.get<RunRow>(`SELECT * FROM runs WHERE run_id = ?`, [runId]);
      return row ? rowToRecord(row) : null;
    },

    async listRunsByBundleId(bundleId: string, scope?: RunScope): Promise<RunRecord[]> {
      if (scope && scope.owner === null) return [];
      const adapter = await getAdapter();
      const rows = scope
        ? await adapter.all<RunRow>(
          `SELECT * FROM runs WHERE bundle_id = ? AND owner = ? ORDER BY created_at ASC`,
          [bundleId, scope.owner],
        )
        : await adapter.all<RunRow>(
          `SELECT * FROM runs WHERE bundle_id = ? ORDER BY created_at ASC`,
          [bundleId],
        );
      return rows.map(rowToRecord);
    },

    async countRuns(filters?: RunCountFilters): Promise<number> {
      const adapter = await getAdapter();
      const { where, params } = buildWhere(filters);
      const row = await adapter.get<{ n: number }>(`SELECT COUNT(*) AS n FROM runs ${where}`, params);
      return row?.n ?? 0;
    },

    async aggregateStats(filters?: RunAggregateFilters): Promise<RunsAggregate> {
      const adapter = await getAdapter();
      let sql: string;
      let params: Record<string, string>;
      if (filters?.group === 'run') {
        // A run counts once, its run time its longest leader's.
        const grouped = groupedRunsSql(filters);
        params = grouped.params;
        sql = `
          SELECT
            COUNT(*)                         AS total_runs,
            COALESCE(SUM(cost_usd), 0)       AS total_cost_usd,
            COALESCE(SUM(duration_ms), 0)    AS total_duration_ms,
            COALESCE(SUM(replay_attempts), 0) AS replays_attempted,
            COALESCE(SUM(replay_matches), 0)  AS replays_matched
          FROM (${grouped.sql}) g
        `;
      } else {
        const built = buildWhere(filters);
        params = built.params;
        sql = `
          SELECT
            COUNT(*)                          AS total_runs,
            COALESCE(${COST_SQL}, 0)          AS total_cost_usd,
            COALESCE(SUM(duration_ms), 0)     AS total_duration_ms,
            COALESCE(SUM(replay_attempts), 0) AS replays_attempted,
            COALESCE(SUM(replay_matches), 0)  AS replays_matched
          FROM runs ${built.where}
        `;
      }
      const row = await adapter.get<{
        total_runs: number;
        total_cost_usd: number;
        total_duration_ms: number;
        replays_attempted: number;
        replays_matched: number;
      }>(sql, params);
      return {
        totalRuns: Number(row?.total_runs ?? 0),
        totalCostUSD: Number(row?.total_cost_usd ?? 0),
        totalDurationMs: Number(row?.total_duration_ms ?? 0),
        replaysAttempted: Number(row?.replays_attempted ?? 0),
        replaysMatched: Number(row?.replays_matched ?? 0),
      };
    },

    async listRunGroups(filters?: ListRunsFilters): Promise<RunGroupRow[]> {
      const adapter = await getAdapter();
      const grouped = groupedRunsSql(filters);
      const limit = clampLimit(filters?.limit);
      const offset = clampOffset(filters?.offset);
      const sql = `
        SELECT g.*,
          ${OUTCOME_RANK_SQL} AS outcome_rank,
          COALESCE(winner, '') AS outcome_name,
          COALESCE(failed_at, stopped_at, 0) AS outcome_turn
        FROM (${grouped.sql}) g
        ORDER BY ${groupOrder(filters?.sortBy, filters?.sortOrder)}
        LIMIT @__limit OFFSET @__offset
      `;
      const rows = await adapter.all<GroupRow>(sql, { ...grouped.params, __limit: limit, __offset: offset });
      if (rows.length === 0) return [];
      // The page's leaders, each run's in the order they finished.
      const keyParams: Record<string, string> = {};
      rows.forEach((row, index) => { keyParams[`__k${index}`] = row.group_key; });
      const scope = whereClauses({ scope: filters?.scope });
      const memberSql = `
        SELECT run_id, ${RUN_KEY_SQL} AS group_key, actor_name, ai_authorship, summary_trajectory, summary_metric
        FROM runs
        WHERE ${RUN_KEY_SQL} IN (${rows.map((_, index) => `@__k${index}`).join(', ')})
        ${scope.clauses.length > 0 ? `AND ${scope.clauses.join(' AND ')}` : ''}
        ORDER BY created_at ASC, run_id ASC
      `;
      const members = await adapter.all<MemberRow>(memberSql, { ...keyParams, ...scope.params });
      const byKey = new Map<string, MemberRow[]>();
      for (const member of members) {
        const list = byKey.get(member.group_key) ?? [];
        list.push(member);
        byKey.set(member.group_key, list);
      }
      return rows.map(row => groupRowOf(row, byKey.get(row.group_key) ?? []));
    },

    async countRunGroups(filters?: RunCountFilters): Promise<number> {
      const adapter = await getAdapter();
      const grouped = groupedRunsSql(filters);
      const row = await adapter.get<{ n: number }>(`SELECT COUNT(*) AS n FROM (${grouped.sql}) g`, grouped.params);
      return Number(row?.n ?? 0);
    },

    async recordedFor(query: { sessionIds?: readonly string[]; runKeys?: readonly string[] }, scope?: RunScope): Promise<{ sessionIds: Set<string>; runKeys: Set<string> }> {
      const out = { sessionIds: new Set<string>(), runKeys: new Set<string>() };
      if (scope && scope.owner === null) return out;
      const adapter = await getAdapter();
      const scoped = whereClauses({ scope });
      const tail = scoped.clauses.length > 0 ? ` AND ${scoped.clauses.join(' AND ')}` : '';
      for (const [column, values, into] of [
        ['session_id', query.sessionIds ?? [], out.sessionIds],
        ['run_key', query.runKeys ?? [], out.runKeys],
      ] as const) {
        const unique = [...new Set(values)].filter(value => typeof value === 'string' && value.length > 0);
        for (let i = 0; i < unique.length; i += 400) {
          const chunk = unique.slice(i, i + 400);
          const params: Record<string, string> = { ...scoped.params };
          chunk.forEach((value, index) => { params[`__v${index}`] = value; });
          const rows = await adapter.all<{ v: string }>(
            `SELECT DISTINCT ${column} AS v FROM runs WHERE ${column} IN (${chunk.map((_, index) => `@__v${index}`).join(', ')})${tail}`,
            params,
          );
          for (const row of rows) into.add(row.v);
        }
      }
      return out;
    },

    async deleteRunsByKey(runKey: string, scope?: RunScope): Promise<RunRecord[] | null> {
      if (scope && scope.owner === null) return null;
      const adapter = await getAdapter();
      return adapter.transaction(async (trx) => {
        const rows = await trx.all<RunRow & { owner: string | null }>(`SELECT * FROM runs WHERE ${RUN_KEY_SQL} = ?`, [runKey]);
        if (rows.length === 0) return null;
        // A run is deleted whole or not at all: one record out of the
        // caller's reach keeps every record.
        if (scope && rows.some(row => row.owner !== scope.owner)) return null;
        await trx.run(`DELETE FROM runs WHERE ${RUN_KEY_SQL} = ?`, [runKey]);
        return rows.map(rowToRecord);
      });
    },

    async scenarioCounts(scope?: RunScope): Promise<Array<{ scenarioId: string; runs: number }>> {
      const adapter = await getAdapter();
      const { where, params } = buildWhere({ scope });
      const rows = await adapter.all<{ scenario_id: string; runs: number }>(
        `SELECT scenario_id, COUNT(DISTINCT ${RUN_KEY_SQL}) AS runs FROM runs ${where} GROUP BY scenario_id ORDER BY runs DESC, scenario_id ASC`,
        params,
      );
      return rows.map(row => ({ scenarioId: row.scenario_id, runs: Number(row.runs) }));
    },

    async recordWinner(runKey: string, winner: string): Promise<void> {
      const adapter = await getAdapter();
      await adapter.run(`UPDATE runs SET winner = ? WHERE run_key = ?`, [winner, runKey]);
    },

    async recordVerdictCost(runKey: string, costUSD: number): Promise<void> {
      const adapter = await getAdapter();
      await adapter.run(
        `UPDATE runs
         SET verdict_cost_usd = CASE
           WHEN run_id = (SELECT run_id FROM runs WHERE run_key = ? ORDER BY created_at ASC, run_id ASC LIMIT 1) THEN CAST(? AS REAL)
         END
         WHERE run_key = ?`,
        [runKey, costUSD, runKey],
      );
    },

    async recordReplayResult(runId: string, matches: boolean): Promise<void> {
      const adapter = await getAdapter();
      await adapter.run(
        `UPDATE runs
         SET replay_attempts = COALESCE(replay_attempts, 0) + 1,
             replay_matches  = COALESCE(replay_matches, 0) + ?
         WHERE run_id = ?`,
        [matches ? 1 : 0, runId],
      );
    },

    async linkSessionId(runIds: readonly string[], sessionId: string): Promise<void> {
      // Empty input is a no-op rather than an error; callers don't have
      // to defend against zero-artifact broadcasts at the call site.
      if (runIds.length === 0) return;
      const adapter = await getAdapter();
      // Parameterise each runId so the IN clause stays bind-safe. The
      // sql-storage-adapter accepts positional params via an array, so
      // the placeholder list is constructed inline rather than threaded
      // through the @name binder used by the rest of this file.
      const placeholders = runIds.map(() => '?').join(', ');
      await adapter.run(
        `UPDATE runs SET session_id = ? WHERE run_id IN (${placeholders})`,
        [sessionId, ...runIds],
      );
    },

    async wipeAll(): Promise<number> {
      const adapter = await getAdapter();
      const before = await adapter.get<{ n: number }>(`SELECT COUNT(*) AS n FROM runs`);
      await adapter.run(`DELETE FROM runs`);
      return before?.n ?? 0;
    },
  };
}
