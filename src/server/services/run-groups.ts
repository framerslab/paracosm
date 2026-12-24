/**
 * One run as the Library lists it: every leader record of one launch as
 * one row, named by its run key.
 *
 * The run history keeps one record a finished leader. The leaders of one
 * launch share a `bundleId` when there are two or more, so a run's key is
 * the `bundleId` of a run of two leaders and more, or the `runId` of a run
 * of one. `GET /api/v1/runs?group=run` answers these rows; without `group`
 * the route answers one row a leader record, as it always has.
 *
 * @module paracosm/server/services/run-groups
 */
import type { ActorAuthorship } from '../../engine/types.js';

/**
 * How a run ended: the verdict of a pair, the first of a ranking of three
 * leaders and more, a run stopped or failed at a turn, or none of these.
 */
export type RunOutcome =
  | { kind: 'verdict'; name: string }
  | { kind: 'tie' }
  | { kind: 'ranked'; name: string }
  | { kind: 'stopped'; turn: number }
  | { kind: 'failed'; turn: number }
  | { kind: 'none' };

/** One leader of a run, as its row names it. */
export interface RunGroupLeader {
  runId: string;
  name?: string;
  aiAuthorship?: ActorAuthorship;
}

/** One run of the Library's list: its leaders' records taken together. */
export interface RunGroupRow {
  /** The `bundleId` of a run of two leaders and more, the `runId` of a run of one. */
  runKey: string;
  /** Every leader record's `runId`, in the order the leaders finished. */
  runIds: string[];
  leaderCount: number;
  /** The first two leaders; a run of three and more is named by its count. */
  leaders: RunGroupLeader[];
  scenarioId: string;
  /** When the run's first leader record was written (ISO 8601). */
  createdAt: string;
  /** The most turns any of its leaders completed. */
  turns?: number;
  /** Every leader's cost and the verdict's added up; absent when no record holds a leader's. */
  costUSD?: number;
  /** The longest leader's run time: the leaders of one run run side by side. */
  durationMs?: number;
  outcome: RunOutcome;
  /** The summary trajectory of the winner, else of the first leader: up to 8 points. */
  trajectory: number[];
  /**
   * The metric `trajectory` draws ("population" for every run the kernel
   * makes), where the leader's record keeps it; absent for a record kept
   * before it was, and with no trajectory.
   */
  trajectoryMetric?: string;
  /**
   * The leader whose record `trajectory` was read from: the winner's where
   * the run keeps that record, else the first leader's. Absent with no
   * trajectory, and from a server before it said so.
   */
  trajectoryLeader?: string;
  /** The saved replay the run's records link to, while the server holds it. */
  sessionId?: string;
  /** The key `/setup` minted for the launch, which the saved replay keeps as `runKey`. */
  launchKey?: string;
  mode?: 'turn-loop' | 'batch-trajectory' | 'batch-point';
}

/**
 * How many saved replays the server keeps for one browser; past it the
 * oldest is let go, and the run keeps its record and report. The session
 * store's ring takes its size from here.
 */
export const SAVED_REPLAYS_A_BROWSER = 10;

/** One example run, as `GET /sessions/examples` answers it (example-runs.ts). */
export interface ExampleRun {
  /** The saved session's id: Watch and Reports open it as `replay=<id>`. */
  id: string;
  scenarioId?: string;
  scenarioName?: string;
  title?: string | null;
  /** When the session was saved (ms since 1970). */
  createdAt: number;
  leaders: string[];
  turns?: number;
  costUSD?: number;
  durationMs?: number;
  outcome: RunOutcome;
  /** The first leader's population at the end of each turn, up to 8 points. */
  trajectory: number[];
}

/** The columns the Library sorts its runs by; `runtime` is the run's time, its longest leader's. */
export const RUN_SORT_KEYS = ['scenario', 'leaders', 'turns', 'date', 'cost', 'outcome', 'runtime'] as const;
export type RunSortKey = typeof RUN_SORT_KEYS[number];
export type RunSortOrder = 'asc' | 'desc';

/** A sort the list understands: an unknown column reads as date, an unknown order as descending. */
export function parseRunSort(sortBy: string | null | undefined, sortOrder: string | null | undefined): { sortBy: RunSortKey; sortOrder: RunSortOrder } {
  const by = (RUN_SORT_KEYS as readonly string[]).includes(sortBy ?? '') ? sortBy as RunSortKey : 'date';
  return { sortBy: by, sortOrder: sortOrder === 'asc' ? 'asc' : 'desc' };
}

/** An instant the list may be narrowed by, as ISO 8601 in UTC; undefined for anything a date cannot read. */
export function parseInstant(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const at = Date.parse(raw);
  return Number.isFinite(at) ? new Date(at).toISOString() : undefined;
}

/**
 * A run's outcome from what its records hold: the winner a verdict named
 * (`''` for a tie), the turn a failed leader failed in and the turn a
 * stopped leader stopped at.
 */
export function runOutcome(input: {
  leaderCount: number;
  winner?: string | null;
  failedAt?: number | null;
  stoppedAt?: number | null;
}): RunOutcome {
  if (typeof input.winner === 'string') {
    if (input.winner === '') return { kind: 'tie' };
    return input.leaderCount >= 3 ? { kind: 'ranked', name: input.winner } : { kind: 'verdict', name: input.winner };
  }
  if (typeof input.failedAt === 'number') return { kind: 'failed', turn: Math.max(1, input.failedAt) };
  if (typeof input.stoppedAt === 'number') return { kind: 'stopped', turn: input.stoppedAt };
  return { kind: 'none' };
}

/** The winner a `verdict` or `cohort_verdict` event names: a pair's `winnerName` (`''` for a tie), a ranking's first. */
export function verdictWinner(event: string, data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as { winner?: unknown; winnerName?: unknown; rankings?: unknown };
  if (event === 'verdict') {
    if (d.winner === 'tie') return '';
    return typeof d.winnerName === 'string' && d.winnerName.length > 0 ? d.winnerName : undefined;
  }
  if (event === 'cohort_verdict') {
    if (typeof d.winner === 'string' && d.winner.length > 0) return d.winner;
    const first = Array.isArray(d.rankings) ? d.rankings[0] as { actorName?: unknown } | undefined : undefined;
    return typeof first?.actorName === 'string' ? first.actorName : undefined;
  }
  return undefined;
}

/** What a run's verdict call cost in USD, as its `verdict` or `cohort_verdict` frame carries it; undefined for any other frame and for a run judged before the frame held it. */
export function verdictCostUSD(event: string, data: unknown): number | undefined {
  if (event !== 'verdict' && event !== 'cohort_verdict') return undefined;
  const cost = (data as { _cost?: { totalCostUSD?: unknown } } | null | undefined)?._cost?.totalCostUSD;
  return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : undefined;
}
