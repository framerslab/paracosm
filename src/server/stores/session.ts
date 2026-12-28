/**
 * @fileoverview Persistent storage for completed simulation runs.
 *
 * Captures the SSE event stream of a finished sim into the active
 * SQL backend (default: SQLite via better-sqlite3) so visitors to the
 * hosted demo can replay a saved session at original pacing instead of
 * triggering a fresh LLM-powered run. Each owner (a visitor) keeps a
 * ring of their N most recent saves, oldest evicted. A bound on every
 * owner's rows together keeps the file size predictable: past it the save
 * evicts the oldest unpinned row in the store, another owner's included,
 * unless an owner holds more than their share of rows: then the one
 * holding the most gives up their oldest. Rows an admin saved (pinned) are
 * never evicted. With `ownerRings: false` (a local server) the store keeps
 * one ring of N rows, whoever saved them.
 *
 * A digital twin's finished run is saved here as a Simulation's is, in the
 * same rings: its row is marked `kind: 'digital-twin'` and names its
 * subject and its change, read from the artifact its `result` frame holds.
 * A twin run with no change names its subject alone, and where it is the
 * baseline of a saved twin its row keeps that twin's id (`baselineOf`). The
 * two are rows of their own, and deleting one leaves the other. They are
 * read side by side, so an eviction takes them as if both were saved when
 * the newer one was, the baseline first: a baseline never pushes out the
 * run it is set beside, and is never left behind without it.
 *
 * "Oldest" is the order rows were saved in: a sequence number stored with
 * each row, which a clock moved back cannot reorder. A save's insert and
 * its evictions commit in one transaction, and opening the store trims
 * any owner over its bound, so a failed or cut save never leaves a bound
 * exceeded. A save under a run key already saved returns that row.
 *
 * Backed by `@framers/sql-storage-adapter`. Given only a path, the store
 * opens better-sqlite3, or sql.js when the native module cannot load;
 * `STORAGE_ADAPTER` and `DATABASE_URL` have no effect, because
 * `createDatabase({ file })` fixes that order in Node. Another backend,
 * such as Postgres, takes `databaseOptions` in `OpenSessionStoreOptions`.
 *
 * Single-table schema with the event array stored as a JSON blob — for
 * at most 50 saved runs the row count is trivial and full-row reads
 * dominate access patterns. Splitting events into a per-event table
 * would add JOIN cost without any query that benefits.
 *
 * @module paracosm/cli/session-store
 */
import { createDatabase, type StorageAdapter, type DatabaseOptions } from '@framers/sql-storage-adapter';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { RunProvenance } from '../../engine/schema/index.js';
import { readRunProvenance, recordedFrameProvenance } from '../services/run-record.js';
import { SAVED_REPLAYS_A_BROWSER, verdictCostUSD } from '../services/run-groups.js';

/** Default ring size of one owner's saved runs — pinned to the spec's "last 10 or so". */
export const DEFAULT_MAX_SESSIONS = SAVED_REPLAYS_A_BROWSER;

/**
 * Default bound on the unpinned saved runs of every owner together. Past it
 * the oldest unpinned row in the store goes, unless an owner holds more than
 * {@link OWNER_SHARE}: then the one holding the most gives up their oldest.
 */
export const DEFAULT_MAX_TOTAL_SESSIONS = 50;

/**
 * The unpinned rows an owner holds before a full store takes theirs ahead of
 * older ones. A store that has been full for a while holds one or two rows
 * of each of its owners, most of them old, so singling out whoever holds the
 * most from the second row on would let a visitor's second run push out
 * their first. Three is a day's free runs on the hosted demo.
 */
export const OWNER_SHARE = 3;

/** A single SSE event captured at broadcast time. */
export interface TimestampedEvent {
  /** Wall-clock ms when the event was emitted. Used for replay pacing. */
  ts: number;
  /** Pre-formatted SSE message (`event: ...\ndata: ...\n\n`). */
  sse: string;
}

/**
 * What a saved run was, where it was not a Simulation: `digital-twin` for
 * the run of one subject, under one change or with none
 * (`POST /api/quickstart/simulate-intervention`).
 */
export type SessionKind = 'digital-twin';

/**
 * The subject a digital twin ran and the change it tested, each by the name
 * its artifact records; empty where that name is blank, and a null change for
 * a run with none.
 */
export interface SessionTwin {
  subject: string;
  intervention: string | null;
}

/**
 * Public metadata for a stored session — what `/sessions` returns to
 * the dashboard so users can pick which run to replay. Excludes the
 * events blob to keep the listing payload light.
 */
export interface SessionMeta {
  id: string;
  /** Wall-clock ms when the save endpoint was hit. */
  createdAt: number;
  /** `digital-twin` for a digital twin's saved run; absent for a Simulation's. */
  kind?: SessionKind;
  /** A digital twin's subject and change, by name; absent for a Simulation's. */
  twin?: SessionTwin;
  /**
   * The saved twin this one is the baseline of (the same run with no
   * change), by its session's id, while the listing holds that session.
   * On listings alone, which are a visitor's own.
   */
  baselineOf?: string;
  /** The newest saved baseline of this twin, by its session's id, while the listing holds one. On listings alone. */
  baseline?: string;
  scenarioId?: string;
  scenarioName?: string;
  provenance?: RunProvenance;
  leaderA?: string;
  leaderB?: string;
  /** Number of turns the run completed before being saved. */
  turnCount?: number;
  /** Number of SSE events captured. */
  eventCount: number;
  /** Wall-clock ms between the first and last event (sim duration). */
  durationMs?: number;
  /** Total cost in USD reported by the run's cost tracker, when available. */
  totalCostUSD?: number;
  /**
   * Short LLM-generated narrative title for the run, e.g.
   * "Aria's Cautious Descent" or "Engineering Wins on Turn 4".
   * Set asynchronously after `saveSession` returns via `updateTitle`;
   * `null` for rows saved before the titling pipeline ran or when the
   * title LLM call failed.
   */
  title?: string | null;
  /**
   * The seed prompt the user submitted to compile this scenario, when
   * available. Truncated to 1000 chars so the listing stays light.
   * Populated when the run originated from a compile-from-seed call;
   * preset/Mars-Genesis runs leave this undefined.
   */
  seedText?: string;
  /**
   * Full actor roster for runs with 3+ actors. The legacy leaderA /
   * leaderB columns only carry the first two — this array preserves
   * every actor's name so replay-tab UI can show "Aria, Maria, Atlas,
   * Reyes, +5 more" on a 9-actor run instead of just the first pair.
   * Empty / absent on pair runs (the legacy fields cover them).
   */
  leaders?: string[];
  /** True for a session an admin saved: listed to every visitor and never evicted. */
  pinned?: boolean;
}

/** A full session record, including the event payload for replay. */
export interface StoredSession {
  meta: SessionMeta;
  events: TimestampedEvent[];
  /** The owner key it was saved under (see {@link SaveSessionOptions.owner}), or null. */
  owner: string | null;
}

/** Who a saved session belongs to. */
export interface SaveSessionOptions {
  /**
   * An opaque key naming the visitor whose run it is (the server stores a
   * SHA-256 of the visitor id). Null or absent for a run with no visitor.
   */
  owner?: string | null;
  /** An admin save: listed to every visitor and never evicted by the ring. */
  pinned?: boolean;
  /**
   * The live run the session was saved from. A save under a run key
   * already saved adds no row and returns the saved row's id, so a save
   * retried after a restart never saves a run twice.
   */
  runKey?: string;
}

/** Which saved sessions a listing returns. */
export interface ListSessionsScope {
  /** Rows saved under this owner key, besides the pinned rows; null lists the pinned rows alone. */
  owner: string | null;
}

/** Optional metadata override accepted by `saveSession`. */
export interface SessionMetaOverride {
  /** See {@link SessionMeta.kind}. Read from the run's `result` frame when not given. */
  kind?: SessionKind;
  /** See {@link SessionMeta.twin}. Read from the run's `result` frame when not given. */
  twin?: SessionTwin;
  /** The saved twin this run is the baseline of, by its session's id; no frame of the run carries it. */
  baselineOf?: string;
  scenarioId?: string;
  scenarioName?: string;
  provenance?: RunProvenance;
  leaderA?: string;
  leaderB?: string;
  turnCount?: number;
  totalCostUSD?: number;
  seedText?: string;
  /** Full actor roster — see {@link SessionMeta.leaders}. */
  leaders?: string[];
}

/**
 * Lightweight session-store handle returned by {@link openSessionStore}.
 * All methods are async because the underlying storage adapter is async
 * (the adapter abstracts SQLite, Postgres, sql.js, IndexedDB behind one
 * interface). Existing call sites already live inside async HTTP handlers;
 * adding `await` is a 1-character change per call.
 */
export interface SessionStore {
  /**
   * Persist a finished sim. Generates a UUID, computes derived metadata
   * from the event stream and inserts. An unpinned save then evicts the
   * oldest unpinned row of its own owner when that owner holds more than
   * `maxSessions`; when every owner's unpinned rows together exceed
   * `maxTotalSessions`, the oldest unpinned row in the store goes, another
   * owner's included, unless an owner holds more than {@link OWNER_SHARE}
   * rows: then the one holding the most (the one whose oldest row is
   * oldest, on a tie) gives up their oldest. Rows with no owner count as
   * one owner. With `ownerRings: false` the oldest unpinned row goes once
   * the store holds more than `maxSessions`. "Oldest" follows the order rows
   * were saved in, a twin and its baseline both taken as saved when the
   * newer one was, and the baseline goes before its twin.
   * The insert and its evictions commit together or not at all, and saves
   * on one store run one at a time, so saves that finish together keep
   * both bounds. A save under a run key already saved returns that row's
   * id and adds none.
   *
   * Returns the session's id and (when applicable) the id of the last
   * row evicted to make room. Caller can log or surface the eviction.
   */
  saveSession(events: TimestampedEvent[], override?: SessionMetaOverride, options?: SaveSessionOptions): Promise<{
    id: string;
    evictedId?: string;
  }>;
  /**
   * Returns metadata for the stored sessions, newest first: every one, or
   * with `scope` the pinned ones and the ones saved under `scope.owner`. A
   * twin and its baseline name each other while the listing holds both.
   */
  listSessions(scope?: ListSessionsScope): Promise<SessionMeta[]>;
  /** Loads one session in full. Returns `null` when the id is unknown. */
  getSession(id: string): Promise<StoredSession | null>;
  /** The ids among `ids` the store holds. */
  existingIds(ids: readonly string[]): Promise<Set<string>>;
  /**
   * The run keys among `keys` a saved session holds: every owner's, or with
   * `owner` (a string) the sessions saved under that owner key alone.
   */
  heldRunKeys(keys: readonly string[], owner?: string): Promise<Set<string>>;
  /**
   * Deletes one saved session, unless an admin pinned it; with `owner` (a
   * string) only a session saved under that owner key. True when it went.
   */
  deleteSession(id: string, owner?: string): Promise<boolean>;
  /**
   * Pins one saved session, as an admin save does: listed to every visitor,
   * never evicted and never deleted by one. True when the store holds it.
   */
  pinSession(id: string): Promise<boolean>;
  /** The ids of the sessions saved under any of `keys` (their runs' keys). */
  idsForRunKeys(keys: readonly string[]): Promise<string[]>;
  /** Each of `ids`' run key, for the sessions that have one. */
  runKeysOf(ids: readonly string[]): Promise<Map<string, string>>;
  /** The id of the newest saved baseline of the twin saved as `id` (its run with no change), or null while none is held. */
  baselineHeld(id: string): Promise<string | null>;
  /** Number of currently stored sessions. Useful for tests + smoke checks. */
  count(): Promise<number>;
  /**
   * Overwrite the title for a stored session. No-op when the id does
   * not exist. Surfaced separately so the title pipeline can run
   * asynchronously after `saveSession` returns — a failed or slow title
   * LLM call must not block the save itself.
   */
  updateTitle(id: string, title: string): Promise<void>;
  /**
   * Destructive: delete every saved session. Used by the
   * `/admin/data/wipe` endpoint for one-shot cleanups. Returns the
   * count of deleted rows.
   */
  wipeAll(): Promise<number>;
  /** Releases the underlying connection. */
  close(): Promise<void>;
}

export interface OpenSessionStoreOptions {
  /**
   * Optional override forwarded to `createDatabase`. Tests use this to
   * pin `type: 'memory'` for hermetic isolation; production code leaves
   * it undefined, so the store opens `dbPath` with SQLite.
   */
  databaseOptions?: DatabaseOptions;
  /**
   * The most unpinned rows the store keeps for every owner together;
   * defaults to {@link DEFAULT_MAX_TOTAL_SESSIONS}, and is never below
   * `maxSessions`.
   */
  maxTotalSessions?: number;
  /**
   * True (the default): each owner keeps a ring of `maxSessions` rows,
   * within `maxTotalSessions` in all (the hosted demo). False: one ring of
   * `maxSessions` rows for the whole store, whatever owner keys the rows
   * carry (a local server, whose operator is its only visitor).
   */
  ownerRings?: boolean;
  /** Sessions pinned as the store opens, before its first eviction, where it holds them. */
  pinnedIds?: readonly string[];
}

function isSqliteAdapter(adapter: StorageAdapter): boolean {
  return adapter.kind === 'better-sqlite3' || adapter.kind === 'sqljs';
}

async function bootstrapSchema(adapter: StorageAdapter): Promise<void> {
  await adapter.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      createdAt INTEGER NOT NULL,
      scenarioId TEXT,
      scenarioName TEXT,
      leaderA TEXT,
      leaderB TEXT,
      turnCount INTEGER,
      eventCount INTEGER NOT NULL,
      durationMs INTEGER,
      totalCostUSD REAL,
      events TEXT NOT NULL,
      title TEXT,
      seedText TEXT,
      leaders TEXT,
      owner TEXT,
      pinned INTEGER NOT NULL DEFAULT 0,
      seq INTEGER,
      runKey TEXT,
      provenance TEXT,
      kind TEXT,
      twin TEXT,
      baselineOf TEXT
    );
  `);
  await adapter.exec(`CREATE INDEX IF NOT EXISTS idx_sessions_createdAt ON sessions(createdAt);`);

  // Idempotent schema migration: add columns introduced after the
  // original schema landed, without dropping the DB. CREATE TABLE IF NOT
  // EXISTS adds no column to a table made before, so a Postgres table
  // takes ADD COLUMN IF NOT EXISTS, and SQLite, which has no IF NOT
  // EXISTS there, reads its columns first.
  if (adapter.kind === 'postgres' || adapter.kind === 'supabase-postgres') {
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS title TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS seedText TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS leaders TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS owner TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS pinned INTEGER NOT NULL DEFAULT 0');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS seq INTEGER');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS runKey TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS provenance TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS kind TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS twin TEXT');
    await adapter.exec('ALTER TABLE sessions ADD COLUMN IF NOT EXISTS baselineOf TEXT');
  } else if (isSqliteAdapter(adapter)) {
    const columns = await adapter.all<{ name: string }>('PRAGMA table_info(sessions)');
    const addColumnIfMissing = async (name: string, ddl: string) => {
      if (columns.some((c) => c.name === name)) return;
      try {
        await adapter.exec(ddl);
      } catch (err) {
        const msg = String((err as Error).message ?? err);
        if (!msg.includes('duplicate column name')) throw err;
      }
    };
    await addColumnIfMissing('title', 'ALTER TABLE sessions ADD COLUMN title TEXT');
    await addColumnIfMissing('seedText', 'ALTER TABLE sessions ADD COLUMN seedText TEXT');
    await addColumnIfMissing('leaders', 'ALTER TABLE sessions ADD COLUMN leaders TEXT');
    await addColumnIfMissing('owner', 'ALTER TABLE sessions ADD COLUMN owner TEXT');
    await addColumnIfMissing('pinned', 'ALTER TABLE sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0');
    await addColumnIfMissing('seq', 'ALTER TABLE sessions ADD COLUMN seq INTEGER');
    await addColumnIfMissing('runKey', 'ALTER TABLE sessions ADD COLUMN runKey TEXT');
    await addColumnIfMissing('provenance', 'ALTER TABLE sessions ADD COLUMN provenance TEXT');
    await addColumnIfMissing('kind', 'ALTER TABLE sessions ADD COLUMN kind TEXT');
    await addColumnIfMissing('twin', 'ALTER TABLE sessions ADD COLUMN twin TEXT');
    await addColumnIfMissing('baselineOf', 'ALTER TABLE sessions ADD COLUMN baselineOf TEXT');
  }
  await adapter.exec('CREATE INDEX IF NOT EXISTS idx_sessions_seq ON sessions(seq)');
  await adapter.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_runKey ON sessions(runKey)');

  // Rows saved before the sequence existed take one in the order they were
  // saved, after any row that has one.
  await adapter.transaction(async (trx) => {
    const unnumbered = await trx.all<{ id: string }>('SELECT id FROM sessions WHERE seq IS NULL ORDER BY createdAt ASC, id ASC');
    if (unnumbered.length === 0) return;
    let seq = await lastSeq(trx);
    for (const row of unnumbered) {
      seq += 1;
      await trx.run('UPDATE sessions SET seq = ? WHERE id = ?', [seq, row.id]);
    }
  });
}

/** The highest save sequence number in the store, 0 when it holds no row. */
async function lastSeq(adapter: StorageAdapter): Promise<number> {
  const row = await adapter.get<{ s: number | null }>('SELECT MAX(seq) AS s FROM sessions');
  return Number(row?.s ?? 0);
}

/**
 * Open or create the session-store database at `dbPath`.
 *
 * Creates the parent directory when missing so the first call after
 * a fresh deploy doesn't crash on a missing `data/` folder. The
 * single-table schema is created idempotently via CREATE TABLE IF NOT
 * EXISTS, so subsequent reopens are no-ops.
 *
 * The underlying adapter is opened lazily on first method call so this
 * factory plugs into the existing sync `createMarsServer` boot path
 * without forcing every caller to become async.
 *
 * @param dbPath Filesystem path to the SQLite database file. Use
 *   `':memory:'` in tests for an isolated in-process DB.
 * @param maxSessions Maximum unpinned rows one owner keeps. Defaults to
 *   10. An owner's older sessions are evicted on their save.
 * @param options Optional overrides (e.g. `databaseOptions: { type: 'memory' }`,
 *   `maxTotalSessions`).
 */
export function openSessionStore(
  dbPath: string,
  maxSessions: number = DEFAULT_MAX_SESSIONS,
  options: OpenSessionStoreOptions = {},
): SessionStore {
  if (dbPath !== ':memory:' && !options.databaseOptions?.type && dbPath) {
    try {
      mkdirSync(dirname(dbPath), { recursive: true });
    } catch (err) {
      void err;
    }
  }

  const maxTotalSessions = Math.max(maxSessions, options.maxTotalSessions ?? DEFAULT_MAX_TOTAL_SESSIONS);
  const bounds: Bounds = { maxSessions, maxTotalSessions, ownerRings: options.ownerRings !== false };

  let adapterPromise: Promise<StorageAdapter> | null = null;
  function getAdapter(): Promise<StorageAdapter> {
    if (!adapterPromise) {
      adapterPromise = (async () => {
        const adapter = await createDatabase(options.databaseOptions ?? { file: dbPath });
        await bootstrapSchema(adapter);
        for (const id of options.pinnedIds ?? []) await adapter.run('UPDATE sessions SET pinned = 1 WHERE id = ?', [id]);
        // Rows saved under wider bounds, or by a save cut before its
        // evictions, are brought within the bounds before any read.
        await adapter.transaction(trx => enforceBounds(trx, bounds, null));
        return adapter;
      })();
    }
    return adapterPromise;
  }

  // Saves run one at a time: each save's insert, counts and evictions read
  // the rows the save before it left, so runs that finish together cannot
  // both count the same rows and evict the same one, leaving a bound
  // exceeded, or take the same sequence number.
  let saveQueue: Promise<unknown> = Promise.resolve();

  const saveOne: SessionStore['saveSession'] = async (events, override, options) => {
    const adapter = await getAdapter();
    const id = randomUUID();
    const createdAt = Date.now();
    const derived = deriveMetadata(events);
    const provenance = override?.provenance ?? derived.provenance;
    const eventCount = events.length;
    const durationMs = events.length >= 2
      ? events[events.length - 1].ts - events[0].ts
      : 0;

    // Persist `leaders` as a JSON-encoded string array. Only stamp it
    // when there's something to stamp — pair runs (n=2) leave it null
    // because leaderA/leaderB already cover that case and nothing in
    // the UI needs the array for n<3.
    const resolvedLeaders = override?.leaders ?? derived.leaders;
    const leadersJSON = resolvedLeaders && resolvedLeaders.length >= 3
      ? JSON.stringify(resolvedLeaders)
      : null;
    const pinned = options?.pinned === true;
    const runKey = !pinned && options?.runKey ? options.runKey : null;
    // A digital twin's run is marked as one, with its subject and its change
    // by name, so a listing names it without reading its frames.
    const twin = override?.twin ?? derived.twin;
    const kind = override?.kind ?? derived.kind ?? (twin ? 'digital-twin' : undefined);

    // The insert and its evictions commit together: a failure part way
    // rolls the insert back, so neither bound is ever left exceeded.
    return adapter.transaction(async (trx) => {
      if (runKey !== null) {
        const saved = await trx.get<{ id: string }>('SELECT id FROM sessions WHERE runKey = ?', [runKey]);
        if (saved) return { id: saved.id };
      }
      const seq = (await lastSeq(trx)) + 1;
      await trx.run(
        `INSERT INTO sessions
           (id, createdAt, scenarioId, scenarioName, leaderA, leaderB, turnCount, eventCount, durationMs, totalCostUSD, events, seedText, leaders, owner, pinned, seq, runKey, provenance, kind, twin, baselineOf)
         VALUES
           (@id, @createdAt, @scenarioId, @scenarioName, @leaderA, @leaderB, @turnCount, @eventCount, @durationMs, @totalCostUSD, @events, @seedText, @leaders, @owner, @pinned, @seq, @runKey, @provenance, @kind, @twin, @baselineOf)`,
        {
          id,
          createdAt,
          scenarioId: override?.scenarioId ?? derived.scenarioId ?? null,
          scenarioName: override?.scenarioName ?? derived.scenarioName ?? null,
          leaderA: override?.leaderA ?? derived.leaderA ?? null,
          leaderB: override?.leaderB ?? derived.leaderB ?? null,
          turnCount: override?.turnCount ?? derived.turnCount ?? null,
          eventCount,
          durationMs,
          totalCostUSD: override?.totalCostUSD ?? derived.totalCostUSD ?? null,
          events: JSON.stringify(events),
          seedText: override?.seedText ?? derived.seedText ?? null,
          leaders: leadersJSON,
          owner: options?.owner ?? null,
          pinned: pinned ? 1 : 0,
          seq,
          runKey,
          provenance: provenance ? JSON.stringify(provenance) : null,
          kind: kind ?? null,
          twin: twin ? JSON.stringify(twin) : null,
          baselineOf: override?.baselineOf ?? null,
        },
      );
      // An admin-saved (pinned) row is neither counted nor evicted, and
      // its save evicts nothing.
      const evictedId = pinned ? undefined : await enforceBounds(trx, bounds, id);
      return evictedId === undefined ? { id } : { id, evictedId };
    });
  };

  return {
    saveSession(events, override, options) {
      const save = saveQueue.then(() => saveOne(events, override, options));
      // A failed save rejects its own caller and leaves the queue running.
      saveQueue = save.catch(() => undefined);
      return save;
    },

    async listSessions(scope) {
      const adapter = await getAdapter();
      const columns = 'id, createdAt, scenarioId, scenarioName, leaderA, leaderB, turnCount, eventCount, durationMs, totalCostUSD, title, seedText, leaders, pinned, provenance, kind, twin, baselineOf';
      const rows = scope === undefined
        ? await adapter.all<SessionMetaRow>(`SELECT ${columns} FROM sessions ORDER BY seq DESC`)
        : scope.owner === null
          ? await adapter.all<SessionMetaRow>(`SELECT ${columns} FROM sessions WHERE pinned = 1 ORDER BY seq DESC`)
          : await adapter.all<SessionMetaRow>(
            `SELECT ${columns} FROM sessions WHERE pinned = 1 OR owner = ? ORDER BY seq DESC`,
            [scope.owner],
          );
      return withBaselineLinks(rows);
    },

    async getSession(id) {
      const adapter = await getAdapter();
      const row = await adapter.get<SessionRow>('SELECT * FROM sessions WHERE id = ?', [id]);
      if (!row) return null;
      const events = JSON.parse(row.events) as TimestampedEvent[];
      return { meta: rowToMeta(row), events, owner: row.owner ?? null };
    },

    async baselineHeld(id) {
      const adapter = await getAdapter();
      const row = await adapter.get<{ id: string }>('SELECT id FROM sessions WHERE baselineOf = ? ORDER BY seq DESC LIMIT 1', [id]);
      return row?.id ?? null;
    },

    async heldRunKeys(keys, owner) {
      const found = new Set<string>();
      const unique = [...new Set(keys)].filter(key => typeof key === 'string' && key.length > 0);
      if (unique.length === 0) return found;
      const adapter = await getAdapter();
      for (let i = 0; i < unique.length; i += 500) {
        const chunk = unique.slice(i, i + 500);
        const marks = chunk.map(() => '?').join(', ');
        const rows = owner === undefined
          ? await adapter.all<{ runKey: string }>(`SELECT runKey FROM sessions WHERE runKey IN (${marks})`, chunk)
          : await adapter.all<{ runKey: string }>(`SELECT runKey FROM sessions WHERE owner = ? AND runKey IN (${marks})`, [owner, ...chunk]);
        for (const row of rows) found.add(row.runKey);
      }
      return found;
    },

    async deleteSession(id, owner) {
      const adapter = await getAdapter();
      // One statement: true only when this call removed the row, so two
      // deletes of one replay, or a delete that meets the ring's eviction,
      // count it once.
      const result = owner === undefined
        ? await adapter.run('DELETE FROM sessions WHERE id = ? AND pinned = 0', [id])
        : await adapter.run('DELETE FROM sessions WHERE id = ? AND pinned = 0 AND owner = ?', [id, owner]);
      return result.changes > 0;
    },

    async pinSession(id) {
      const adapter = await getAdapter();
      const result = await adapter.run('UPDATE sessions SET pinned = 1 WHERE id = ?', [id]);
      return result.changes > 0;
    },

    async idsForRunKeys(keys) {
      const unique = [...new Set(keys)].filter(key => typeof key === 'string' && key.length > 0);
      if (unique.length === 0) return [];
      const adapter = await getAdapter();
      const rows = await adapter.all<{ id: string }>(
        `SELECT id FROM sessions WHERE runKey IN (${unique.map(() => '?').join(', ')})`,
        unique,
      );
      return rows.map(row => row.id);
    },

    async runKeysOf(ids) {
      const found = new Map<string, string>();
      const unique = [...new Set(ids)];
      if (unique.length === 0) return found;
      const adapter = await getAdapter();
      for (let i = 0; i < unique.length; i += 500) {
        const chunk = unique.slice(i, i + 500);
        const rows = await adapter.all<{ id: string; runKey: string | null }>(
          `SELECT id, runKey FROM sessions WHERE id IN (${chunk.map(() => '?').join(', ')})`,
          chunk,
        );
        for (const row of rows) if (row.runKey) found.set(row.id, row.runKey);
      }
      return found;
    },

    async existingIds(ids) {
      const found = new Set<string>();
      const unique = [...new Set(ids)];
      if (unique.length === 0) return found;
      const adapter = await getAdapter();
      for (let i = 0; i < unique.length; i += 500) {
        const chunk = unique.slice(i, i + 500);
        const rows = await adapter.all<{ id: string }>(
          `SELECT id FROM sessions WHERE id IN (${chunk.map(() => '?').join(', ')})`,
          chunk,
        );
        for (const row of rows) found.add(row.id);
      }
      return found;
    },

    async count() {
      const adapter = await getAdapter();
      const row = await adapter.get<{ c: number }>('SELECT COUNT(*) AS c FROM sessions');
      return Number(row?.c ?? 0);
    },

    async updateTitle(id, title) {
      // Trim + cap so a runaway LLM response can't bloat the metadata
      // row. 120 chars is generous for "Aria's Cautious Mars Descent"
      // style titles while still guarding against JSON hallucinations
      // that pack reasoning into the title field.
      const clean = title.trim().slice(0, 120);
      if (!clean) return;
      const adapter = await getAdapter();
      await adapter.run('UPDATE sessions SET title = ? WHERE id = ?', [clean, id]);
    },

    async wipeAll() {
      const adapter = await getAdapter();
      const before = await adapter.get<{ n: number }>('SELECT COUNT(*) AS n FROM sessions');
      await adapter.run('DELETE FROM sessions');
      return Number(before?.n ?? 0);
    },

    async close() {
      if (!adapterPromise) return;
      const adapter = await adapterPromise;
      await adapter.close();
      adapterPromise = null;
    },
  };
}

/** The bounds a store keeps its unpinned rows within. */
interface Bounds {
  maxSessions: number;
  maxTotalSessions: number;
  ownerRings: boolean;
}

/** An unpinned row, as the bounds weigh it; rows with no owner are one owner's. */
interface HeldRow {
  id: string;
  owner: string | null;
  seq: number;
  baselineOf: string | null;
}

/**
 * `rows` in the order they are let go of, the row saved longest ago first. A
 * twin and its baseline both count as saved when the newer one was, and the
 * baseline goes first, since its twin can be read alone.
 */
function inEvictionOrder(rows: readonly HeldRow[]): HeldRow[] {
  const held = new Map(rows.map(row => [row.id, row]));
  const twinOf = (row: HeldRow): HeldRow => (row.baselineOf === null ? undefined : held.get(row.baselineOf)) ?? row;
  const savedAt = new Map<HeldRow, number>();
  for (const row of rows) {
    const twin = twinOf(row);
    savedAt.set(twin, Math.max(savedAt.get(twin) ?? twin.seq, row.seq));
  }
  const at = (row: HeldRow): number => savedAt.get(twinOf(row)) ?? row.seq;
  return [...rows].sort((a, b) => at(a) - at(b)
    || Number(twinOf(a) === a) - Number(twinOf(b) === b)
    || a.seq - b.seq);
}

/**
 * The unpinned row to let go of next for the store to come within its
 * bounds, never the row `keepId`; undefined once it is within them. An owner
 * over their ring gives up their oldest before the bound on every row is
 * weighed.
 */
function nextToGo(rows: readonly HeldRow[], bounds: Bounds, keepId: string | null): HeldRow | undefined {
  const oldest = (from: (row: HeldRow) => boolean): HeldRow | undefined =>
    inEvictionOrder(rows).find(row => row.id !== keepId && from(row));
  if (!bounds.ownerRings) return rows.length > bounds.maxSessions ? oldest(() => true) : undefined;
  const counts = new Map<string | null, number>();
  for (const row of rows) counts.set(row.owner, (counts.get(row.owner) ?? 0) + 1);
  const heldBy = (owner: string | null): number => counts.get(owner) ?? 0;
  const overRing = oldest(row => heldBy(row.owner) > bounds.maxSessions);
  if (overRing !== undefined || rows.length <= bounds.maxTotalSessions) return overRing;
  const most = Math.max(...counts.values());
  return oldest(row => most <= OWNER_SHARE || heldBy(row.owner) === most);
}

/**
 * Evicts unpinned rows until the store is within its bounds, never the row
 * `keepId` (the one a save has just added; null as the store opens), and
 * returns the last id evicted.
 */
async function enforceBounds(adapter: StorageAdapter, bounds: Bounds, keepId: string | null): Promise<string | undefined> {
  let rows = (await adapter.all<HeldRow>('SELECT id, owner, seq, baselineOf FROM sessions WHERE pinned = 0'))
    .map(row => ({ id: row.id, owner: row.owner ?? null, seq: Number(row.seq), baselineOf: row.baselineOf ?? null }));
  let evictedId: string | undefined;
  for (;;) {
    const next = nextToGo(rows, bounds, keepId);
    if (next === undefined) return evictedId;
    await adapter.run('DELETE FROM sessions WHERE id = ?', [next.id]);
    rows = rows.filter(row => row.id !== next.id);
    evictedId = next.id;
  }
}

/** Internal row shape — narrow `unknown` to the columns we select. */
interface SessionMetaRow {
  id: string;
  createdAt: number;
  scenarioId: string | null;
  scenarioName: string | null;
  provenance: string | null;
  leaderA: string | null;
  leaderB: string | null;
  turnCount: number | null;
  eventCount: number;
  durationMs: number | null;
  totalCostUSD: number | null;
  title: string | null;
  seedText: string | null;
  /** JSON-encoded `string[]` (or null on legacy rows / pair runs). */
  leaders: string | null;
  pinned?: number | null;
  /** `digital-twin`, or null for a Simulation's run and on rows saved before the column was. */
  kind?: string | null;
  /** JSON-encoded {@link SessionTwin}, or null. */
  twin?: string | null;
  /** The id of the saved twin the run is a baseline of, or null; that session can have been deleted since. */
  baselineOf?: string | null;
}

interface SessionRow extends SessionMetaRow {
  events: string;
  owner: string | null;
}

/** The longest name a listing keeps of a twin's subject or change: the route's own bound on each. */
const TWIN_NAME_MAX = 120;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A stored or given pair of names as a {@link SessionTwin}, each empty where it is blank or no text, a null change kept as none; undefined for no pair. */
function readSessionTwin(value: unknown): SessionTwin | undefined {
  if (!isRecord(value)) return undefined;
  const name = (part: unknown): string => (typeof part === 'string' ? part.trim().slice(0, TWIN_NAME_MAX) : '');
  return { subject: name(value.subject), intervention: value.intervention === null ? null : name(value.intervention) };
}

/**
 * The subject and the change a run's artifact records, by name. An artifact
 * that records a subject is a digital twin's: on this server only
 * `POST /api/quickstart/simulate-intervention` gives a run one. It is one
 * whatever it names them: the route takes a name of spaces alone, which is
 * listed as an empty one, and a run with no change records none, which is
 * listed as null. Undefined for any other artifact.
 */
export function twinOfArtifact(artifact: unknown): SessionTwin | undefined {
  if (!isRecord(artifact) || !isRecord(artifact.subject)) return undefined;
  const subject = artifact.subject.name;
  const change = artifact.intervention;
  if (change === undefined || change === null) return readSessionTwin({ subject, intervention: null });
  return isRecord(change) ? readSessionTwin({ subject, intervention: change.name }) : undefined;
}

/**
 * A listing's rows as metadata, with each twin and its baseline naming the
 * other. A link to a session the listing lacks (deleted, or evicted) is left
 * out, so no row points at one that is gone. `rows` is newest first, so the
 * first baseline met is a twin's newest.
 */
function withBaselineLinks(rows: SessionMetaRow[]): SessionMeta[] {
  const listed = new Set(rows.map(row => row.id));
  const baselines = new Map<string, string>();
  for (const row of rows) if (row.baselineOf && !baselines.has(row.baselineOf)) baselines.set(row.baselineOf, row.id);
  return rows.map((row) => {
    const meta = rowToMeta(row);
    if (row.baselineOf && listed.has(row.baselineOf)) meta.baselineOf = row.baselineOf;
    const baseline = baselines.get(row.id);
    if (baseline !== undefined) meta.baseline = baseline;
    return meta;
  });
}

function rowToMeta(row: SessionMetaRow): SessionMeta {
  const meta: SessionMeta = {
    id: row.id,
    createdAt: row.createdAt,
    eventCount: row.eventCount,
  };
  if (row.scenarioId) meta.scenarioId = row.scenarioId;
  if (row.scenarioName) meta.scenarioName = row.scenarioName;
  if (row.leaderA) meta.leaderA = row.leaderA;
  if (row.leaderB) meta.leaderB = row.leaderB;
  if (row.turnCount != null) meta.turnCount = row.turnCount;
  if (row.durationMs != null) meta.durationMs = row.durationMs;
  if (row.totalCostUSD != null) meta.totalCostUSD = row.totalCostUSD;
  if (row.title) meta.title = row.title;
  if (row.seedText) meta.seedText = row.seedText;
  if (row.pinned) meta.pinned = true;
  if (row.kind === 'digital-twin') {
    meta.kind = 'digital-twin';
    // A row whose names cannot be read keeps its kind and names none.
    if (row.twin) {
      try {
        const twin = readSessionTwin(JSON.parse(row.twin));
        if (twin) meta.twin = twin;
      } catch { /* The kind alone is listed. */ }
    }
  }
  if (row.provenance) {
    try {
      const provenance = readRunProvenance(JSON.parse(row.provenance));
      if (provenance) meta.provenance = provenance;
    } catch { /* Legacy or unreadable metadata stays absent. */ }
  }
  if (row.leaders) {
    // Defensive: a corrupted row (manual edit, partial migration) should
    // not blow up the whole listing. Drop the field instead and let the
    // legacy leaderA/leaderB carry the run.
    try {
      const parsed = JSON.parse(row.leaders);
      if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'string')) {
        meta.leaders = parsed;
      }
    } catch {
      void 0;
    }
  }
  return meta;
}

/**
 * Pull common metadata fields out of the raw event stream.
 *
 * The orchestrator emits `active_scenario` near the start of every run
 * with `{ name, id, ... }`. Actor names appear in the `setup` event or
 * the parallel `status` event. We extract these by scanning the SSE blobs
 * once so the metadata in the listing endpoint is rich enough to pick a
 * session without having to load it.
 *
 * The cost: a `complete` frame's aggregate `cost.totalCostUSD`, as older
 * runs wrote it, when one is present. Otherwise each actor's last
 * cumulative `_cost.totalCostUSD` (one tracker per actor, carried inside a
 * sim frame's `data` or at its top), summed over the actors, with what the
 * run's verdict cost, which its own frame carries.
 *
 * A digital twin's run writes its artifact in a `result` frame: the run is
 * marked a digital twin's from it, named by its subject and its change (or by
 * its subject alone, for a run with no change), and
 * costs what that artifact records where no `complete` frame carries a total.
 */
function deriveMetadata(events: TimestampedEvent[]): SessionMetaOverride {
  const out: SessionMetaOverride = {};
  const actorCosts = new Map<string, number>();
  let aggregateCost: number | undefined;
  let twinCost: number | undefined;
  let judged = 0;
  for (const { sse } of events) {
    const lines = sse.split('\n');
    if (lines.length < 2) continue;
    const eventType = lines[0]?.replace(/^event:\s*/, '').trim();
    const dataLine = lines[1]?.replace(/^data:\s*/, '');
    if (!eventType || !dataLine) continue;
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(dataLine);
    } catch {
      continue;
    }
    if (!data || typeof data !== 'object') continue;
    out.provenance ??= recordedFrameProvenance(data);
    // The orchestrator wraps every engine-emitted event in
    // `broadcast('sim', {type: <realType>, ...})`. So we treat the
    // nested `type` as the authoritative event kind for sim frames,
    // and otherwise fall back to the SSE event name.
    const innerType = eventType === 'sim' && typeof data.type === 'string'
      ? data.type
      : eventType;
    if (eventType === 'active_scenario') {
      if (typeof data.id === 'string') out.scenarioId = data.id;
      if (typeof data.name === 'string') out.scenarioName = data.name;
      // server-app threads the original seed prompt into the active_scenario
      // payload when the run originated from compile-from-seed. Truncate
      // to 1000 chars so the listing payload stays under control even
      // for paste-the-whole-PDF cases.
      if (typeof data.seedText === 'string' && data.seedText.trim().length > 0) {
        out.seedText = data.seedText.slice(0, 1000);
      }
    }
    // Two paths to the actor roster:
    //   1. Legacy SSE `event: setup` frames (kept so callers that
    //      pre-wrap-style feed events — including the test suite — keep
    //      working).
    //   2. Live prod path: pair-runner emits `event: status` with
    //      `phase: 'parallel'` at launch carrying the actors array
    //      (renamed from `leaders` in 0.8.0).
    if (eventType === 'setup') {
      const leaderA = (data as { leaderA?: { name?: string } }).leaderA?.name;
      const leaderB = (data as { leaderB?: { name?: string } }).leaderB?.name;
      if (typeof leaderA === 'string') out.leaderA = leaderA;
      if (typeof leaderB === 'string') out.leaderB = leaderB;
    }
    if (eventType === 'status' && data.phase === 'parallel') {
      const actors = Array.isArray((data as { actors?: unknown[] }).actors)
        ? (data as { actors: Array<{ name?: string }> }).actors
        : [];
      if (typeof actors[0]?.name === 'string') out.leaderA = actors[0].name;
      if (typeof actors[1]?.name === 'string') out.leaderB = actors[1].name;
      // Capture the full roster for 3+ actor runs so the replay UI can
      // render "Aria, Maria, Atlas, Reyes, +5 more" instead of falling
      // back to "Aria vs Maria" on a 9-actor run. Only stamp it when
      // actually >=3 actors — pair runs leave it absent and rely on
      // leaderA/leaderB.
      if (actors.length >= 3) {
        const names = actors
          .map((a) => (typeof a?.name === 'string' ? a.name : null))
          .filter((n): n is string => n != null && n.length > 0);
        if (names.length >= 3) out.leaders = names;
      }
    }
    // Count the highest `turn` observed. innerType covers both the
    // wrapped prod shape (`event: sim` + data.type=turn_done) and the
    // unwrapped legacy shape (`event: turn_done`) via the fallback
    // above. The wrapped shape carries the turn in its inner `data`
    // (`{type, leader, data: {turn, ...}}`), the legacy shape at the top.
    if (innerType === 'turn_done') {
      const inner = eventType === 'sim' && data.data && typeof data.data === 'object'
        ? data.data as { turn?: number }
        : data as { turn?: number };
      const turn = inner.turn;
      if (typeof turn === 'number' && turn > (out.turnCount ?? 0)) {
        out.turnCount = turn;
      }
    }
    if (innerType === 'complete') {
      const aggregate = (data as { cost?: { totalCostUSD?: unknown } }).cost?.totalCostUSD;
      if (typeof aggregate === 'number') aggregateCost = aggregate;
      continue;
    }
    if (innerType === 'verdict' || innerType === 'cohort_verdict') {
      judged = verdictCostUSD(innerType, data) ?? judged;
      continue;
    }
    if (eventType === 'result') {
      const artifact = (data as { artifact?: unknown }).artifact;
      const twin = twinOfArtifact(artifact);
      if (twin) {
        out.kind = 'digital-twin';
        out.twin = twin;
        const cost = (artifact as { cost?: { totalUSD?: unknown } }).cost?.totalUSD;
        if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0) twinCost = cost;
      }
    }
    // Each actor's tracker is cumulative, so its highest value is its last.
    const nested = data.data && typeof data.data === 'object'
      ? (data.data as { _cost?: { totalCostUSD?: unknown } })._cost?.totalCostUSD
      : undefined;
    const top = (data as { _cost?: { totalCostUSD?: unknown } })._cost?.totalCostUSD;
    const seenCost = typeof nested === 'number' ? nested : top;
    if (typeof seenCost === 'number') {
      const actor = typeof data.leader === 'string' ? data.leader : '';
      if (seenCost > (actorCosts.get(actor) ?? 0)) actorCosts.set(actor, seenCost);
    }
  }
  const actorSum = [...actorCosts.values()].reduce((sum, cost) => sum + cost, 0);
  if (aggregateCost !== undefined) out.totalCostUSD = aggregateCost;
  else if (twinCost !== undefined) out.totalCostUSD = twinCost;
  else if (actorSum > 0) out.totalCostUSD = actorSum + judged;
  return out;
}
