import type { RunRecord } from '../services/run-record.js';
import type { RunGroupRow, RunSortKey, RunSortOrder } from '../services/run-groups.js';
import type { ParacosmServerMode } from '../server-mode.js';

/**
 * Whose runs a read reaches. Absent, every run. With an owner key, the
 * runs recorded under that key alone. With `owner: null` (a caller the
 * server knows no visitor for), no run. A run recorded with no owner is
 * reached only by a read with no scope.
 */
export interface RunScope {
  owner: string | null;
}

/** What a run is recorded with besides its record. */
export interface InsertRunOptions {
  /**
   * The key of the visitor the run belongs to: the hash the server stores
   * a visitor's saved sessions under, never the cookie value. Absent or
   * null, no visitor owns the run. It is a column of the store and no
   * field of {@link RunRecord}, so no answer built from a record holds it.
   */
  owner?: string | null;
}

export interface ListRunsFilters {
  /** Filter by simulation mode (artifact.metadata.mode). For server-mode
   *  filtering use {@link sourceMode} instead. */
  mode?: 'turn-loop' | 'batch-trajectory' | 'batch-point';
  /** Filter by server mode (source_mode column). Distinct from the
   *  simulation mode above; renamed from the previous `mode` field to
   *  free up that name for the more user-relevant simulation mode. */
  sourceMode?: ParacosmServerMode;
  scenarioId?: string;
  actorConfigHash?: string;
  /** Free-text search across scenario, leader name, leader archetype. */
  q?: string;
  /** Filter to runs sharing a bundle (one Quickstart submission). */
  bundleId?: string;
  /**
   * The one run with this run key (a run of two leaders and more's
   * `bundleId`, a run of one's `runId`), or the run one of whose leader
   * records has this id: the Library opens a link to a run off its page.
   */
  runKey?: string;
  /** Whose runs the list, the count and the aggregate hold; absent, every run. */
  scope?: RunScope;
  /**
   * The runs made from this instant on (ISO 8601 in UTC). With `group`, a
   * run counts by its first leader record's time.
   */
  createdFrom?: string;
  /** The runs made before this instant (ISO 8601 in UTC), the end left out. */
  createdBefore?: string;
  /**
   * The column the list is ordered by; date when absent. Without `group`
   * the list orders by scenario, turns, cost or date, and by date for the
   * two columns only a run has (leaders and outcome).
   */
  sortBy?: RunSortKey;
  /** Descending when absent. */
  sortOrder?: RunSortOrder;
  limit?: number;
  offset?: number;
}

/** What a count of the runs takes: the list's filters without its order and page. */
export type RunCountFilters = Pick<ListRunsFilters,
  'mode' | 'sourceMode' | 'scenarioId' | 'actorConfigHash' | 'q' | 'bundleId' | 'runKey' | 'scope' | 'createdFrom' | 'createdBefore'>;

/**
 * What the totals take: the count's filters, and `group: 'run'` to count
 * runs (each run key once, its run time its longest leader's) rather than
 * leader records.
 */
export type RunAggregateFilters = RunCountFilters & { group?: 'run' };

export interface RunsAggregate {
  totalRuns: number;
  totalCostUSD: number;
  totalDurationMs: number;
  replaysAttempted: number;
  replaysMatched: number;
}

export interface RunHistoryStore {
  insertRun(run: RunRecord, options?: InsertRunOptions): Promise<void>;
  listRuns(filters?: ListRunsFilters): Promise<RunRecord[]>;
  /** The run under `runId`, or null when there is none or `scope` does not reach it. */
  getRun(runId: string, scope?: RunScope): Promise<RunRecord | null>;
  /** Optional: list all runs sharing a bundleId. Used by the Compare
   *  view to fetch a Quickstart bundle's members in one query. Returns
   *  members ordered by `created_at ASC` so the first leader is first.
   *  With `scope`, the members that scope reaches. */
  listRunsByBundleId?(bundleId: string, scope?: RunScope): Promise<RunRecord[]>;
  countRuns?(filters?: RunCountFilters): Promise<number>;
  aggregateStats?(filters?: RunAggregateFilters): Promise<RunsAggregate>;
  /**
   * One row a run (its run key: the `bundleId` of two leaders and more, the
   * `runId` of one) over the records the filters reach, a run whose leader
   * matches `q` with all its leaders, in the order `sortBy` and `sortOrder`
   * name, one page of `limit` from `offset`.
   */
  listRunGroups?(filters?: ListRunsFilters): Promise<RunGroupRow[]>;
  /** How many runs {@link listRunGroups} holds over every page. */
  countRunGroups?(filters?: RunCountFilters): Promise<number>;
  /**
   * Writes the winner a launch's verdict named on every record of the
   * launch (`runKey`, the key `/setup` minted); `''` for a pair judged a tie.
   */
  recordWinner?(runKey: string, winner: string): Promise<void>;
  /**
   * Writes what a launch's verdict cost on the launch's first record alone
   * (`runKey`, the key `/setup` minted), so the run's cost, its totals and its
   * bundle's each count it once. Written again, the figure is replaced.
   */
  recordVerdictCost?(runKey: string, costUSD: number): Promise<void>;
  /**
   * The session ids and run keys among those given that a record the scope
   * reaches holds (its `session_id`, its `run_key`): which saved replays
   * and which runs kept in a browser the list already has a row for.
   */
  recordedFor?(query: { sessionIds?: readonly string[]; runKeys?: readonly string[] }, scope?: RunScope): Promise<{ sessionIds: Set<string>; runKeys: Set<string> }>;
  /**
   * Deletes one run whole: every leader record under its run key (the
   * `bundleId` of two leaders and more, the `runId` of one), in one
   * transaction, and answers the records it deleted. When the scope does
   * not reach every record under the key, or none is there, nothing is
   * deleted and the answer is null.
   */
  deleteRunsByKey?(runKey: string, scope?: RunScope): Promise<RunRecord[] | null>;
  /** Every scenario the scope's runs were made in, with how many runs (run keys) each holds, most first. */
  scenarioCounts?(scope?: RunScope): Promise<Array<{ scenarioId: string; runs: number }>>;
  recordReplayResult?(runId: string, matches: boolean): Promise<void>;
  /**
   * Backfill the session-store id onto a set of already-inserted runs.
   * The broadcast handler's autoSaveOnComplete pass returns a fresh
   * sessionId AFTER the per-artifact RunRecords have already landed,
   * so this is called as a follow-up to associate the runs with their
   * shared session for share-link construction. Idempotent at the SQL
   * level (UPDATE on a non-existent runId is a no-op) so partial
   * failures during a broadcast are recoverable on the next save.
   */
  linkSessionId?(runIds: readonly string[], sessionId: string): Promise<void>;
  /**
   * Destructive: delete every row in the runs table. Used by the
   * `/admin/data/wipe` endpoint and CLI `paracosm wipe-data` for
   * one-shot cleanups. Returns the count of deleted rows.
   */
  wipeAll?(): Promise<number>;
}

export function createNoopRunHistoryStore(): RunHistoryStore {
  return {
    async insertRun() {},
    async listRuns() { return []; },
    async listRunsByBundleId() { return []; },
    async getRun() { return null; },
    async countRuns() { return 0; },
    async aggregateStats() {
      return { totalRuns: 0, totalCostUSD: 0, totalDurationMs: 0, replaysAttempted: 0, replaysMatched: 0 };
    },
    async listRunGroups() { return []; },
    async countRunGroups() { return 0; },
    async recordWinner() {},
    async recordVerdictCost() {},
    async scenarioCounts() { return []; },
    async recordedFor() { return { sessionIds: new Set<string>(), runKeys: new Set<string>() }; },
    async recordReplayResult() {},
    async linkSessionId() {},
    async wipeAll() { return 0; },
  };
}
