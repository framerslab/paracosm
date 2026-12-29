/**
 * Pure helpers for useLocalHistory. Ring operations + event summarizing
 * + legacy-slot migration live here so they can run under node:test
 * without a DOM shim.
 *
 * @module paracosm/cli/dashboard/hooks/useLocalHistory.helpers
 */
import { RunProvenanceSchema } from '../../../engine/schema/primitives.js';
import type { RunProvenance } from '../../../engine/schema/index.js';
import type { RunFacts, SimEvent } from './useSSE';

/** Single localStorage key shared across scenarios. v2 bump (0.8.0)
 * orphans entries written under the v0.7 schema where the summary
 * field was named `leaderNames`; reading those under the new
 * `actorNames` shape crashed RunMenu's `summary.actorNames.join(...)`
 * render path. New entries are written under the v2 key; old data
 * remains in localStorage harmlessly under v1 and is never read. */
export const HISTORY_STORAGE_KEY = 'paracosm-local-history-v2';

/** Default cap on the ring. Older entries are evicted on push. */
export const DEFAULT_HISTORY_CAP = 5;

/** Minimal storage interface so tests pass a `Map`-backed shim. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Summary derived from the event stream + cached at write time. */
export interface LocalHistorySummary {
  actorNames: string[];
  turnCount: number;
  eventCount: number;
  /** What the run cost in USD: every leader's last `_cost.totalCostUSD` and the verdict's; absent when no event carried one. */
  totalCostUSD?: number;
}

/** One ring entry. Stored as a JSON object inside the ring array. */
export interface LocalHistoryEntry {
  /** Stable id (ms timestamp). Used as React key + delete handle. */
  id: number;
  /** ISO datetime the run was cached. Rendered as relative time in the UI. */
  createdAt: string;
  /** Event stream at cache-write time. */
  events: SimEvent[];
  /** Results[] from the run (typically A + B entries). */
  results: unknown[];
  /** End-of-sim verdict payload when present. */
  verdict?: Record<string, unknown> | null;
  provenance?: RunProvenance;
  /**
   * The run's facts from its first frame (scenario, fiction note, starting
   * colony, figure definitions). The saved events leave that frame out, so
   * a restore reads them here. Entries saved before this field restore
   * without them.
   */
  runFacts?: RunFacts;
  /**
   * The key `/setup` minted for the run (its `active_scenario` frame's
   * `runKey`), which its run records and its saved replay keep too, so the
   * Library lists one row for the three. Absent on entries written before.
   */
  runKey?: string;
  /** The saved replay this entry was written from, when the run on screen was one. */
  replayId?: string;
  /** Scenario short-name so the UI can filter cross-scenario. */
  scenarioShortName: string;
  /** Cached summary — recompute would re-scan every render otherwise. */
  summary: LocalHistorySummary;
}

/**
 * How the Library reads one kept run against the saved replays it knows:
 * - `listed`: a run of the visitor's, or a copy of a replay neither the
 *   visitor's list nor the server's examples hold; a row of its own.
 * - `example`: a copy of one of the server's example runs
 *   (GET /sessions/examples), which every visitor may watch and is no run of
 *   this visitor's: no row, and its storage is let go. An example the
 *   visitor's list also holds (a pinned session, listed to every visitor) is
 *   still an example.
 * - `saved`: a copy of a replay the visitor's own list holds, listed through
 *   that replay.
 * - `waiting`: a copy of a replay the visitor's list does not hold while the
 *   examples are not read (`examples` null), so it is not yet known whether
 *   it is an example's.
 */
export function keptRunKind(
  entry: Pick<LocalHistoryEntry, 'replayId'>,
  replays: { saved: ReadonlySet<string>; examples: ReadonlySet<string> | null },
): 'listed' | 'saved' | 'example' | 'waiting' {
  if (!entry.replayId) return 'listed';
  if (replays.examples?.has(entry.replayId)) return 'example';
  if (replays.saved.has(entry.replayId)) return 'saved';
  return replays.examples === null ? 'waiting' : 'listed';
}

/**
 * Read the ring from storage. Returns `[]` on missing / malformed /
 * non-array payloads — never throws. A run's cost is read from its events
 * again: a run kept before every leader's was added up holds one leader's.
 */
export function readHistory(storage: StorageLike): LocalHistoryEntry[] {
  try {
    const raw = storage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as LocalHistoryEntry[]).map(entry => {
      const cost = entry?.summary ? runCost((entry.events ?? []) as unknown as EventLike[], entry.verdict) : undefined;
      return cost === undefined ? entry : { ...entry, summary: { ...entry.summary, totalCostUSD: cost } };
    });
  } catch {
    return [];
  }
}

/**
 * A run without the trace of each tool it forged: `trace: null` with the
 * trace's size beside it, as the run itself sends one too large to keep.
 */
export function withoutForgeTraces(entry: LocalHistoryEntry): LocalHistoryEntry {
  if (!entry.events?.some(event => event.type === 'forge_attempt' && event.data?.trace)) return entry;
  return {
    ...entry,
    events: entry.events.map(event => (event.type === 'forge_attempt' && event.data?.trace
      ? { ...event, data: { ...event.data, trace: null, traceBytes: new TextEncoder().encode(JSON.stringify(event.data.trace)).length } }
      : event)),
  };
}

/**
 * Serialize + write the ring. A storage too full for it is asked once more
 * with the code, the tests and the judge's words of the runs' tools left
 * out, so a run is kept without them before it is not kept. Answers whether
 * the storage took it: false where it refused both, and what it held before
 * stays.
 */
export function writeHistory(
  storage: StorageLike,
  entries: LocalHistoryEntry[],
): boolean {
  const slim = () => {
    const kept = entries.map(withoutForgeTraces);
    return kept.some((entry, i) => entry !== entries[i]) ? kept : null;
  };
  for (const ring of [() => entries, slim]) {
    const asked = ring();
    if (asked === null) return false;
    try {
      storage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(asked));
      return true;
    } catch {
      // Too full, or refused outright: the smaller ring is asked for next.
    }
  }
  return false;
}

/** Takes the ring out of the storage, which works where a write is refused. Answers whether it went. */
export function forgetHistory(storage: StorageLike): boolean {
  try {
    storage.removeItem(HISTORY_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** What a browser's storage holds of the ring. */
export interface StoredRuns {
  count: number;
  /** The length of what is stored, a character a byte. */
  bytes: number;
}

/**
 * How many runs the storage holds and how much room they take, read from the
 * storage itself: a run it refused is in the page's ring and not in here.
 * Null where the storage cannot be read.
 */
export function storedRuns(storage: StorageLike): StoredRuns | null {
  let raw: string | null;
  try {
    raw = storage.getItem(HISTORY_STORAGE_KEY);
  } catch {
    return null;
  }
  try {
    const ring: unknown = JSON.parse(raw ?? '[]');
    return { count: Array.isArray(ring) ? ring.length : 0, bytes: raw?.length ?? 0 };
  } catch {
    return { count: 0, bytes: raw?.length ?? 0 };
  }
}

/**
 * Prepend `entry` + trim to `maxSize`. Pure — returns a new array,
 * does not mutate the input. Newest-first ordering is enforced; any
 * extras off the tail end are evicted.
 */
export function pushHistoryEntry(
  entries: LocalHistoryEntry[],
  entry: LocalHistoryEntry,
  maxSize: number,
): LocalHistoryEntry[] {
  const next = [entry, ...entries];
  if (next.length <= maxSize) return next;
  return next.slice(0, maxSize);
}

/**
 * Remove the entry with `id` from the ring. Pure — returns a new
 * array. Missing id is a no-op (returns a new array with the same
 * contents).
 */
export function deleteHistoryEntry(
  entries: LocalHistoryEntry[],
  id: number,
): LocalHistoryEntry[] {
  return entries.filter(e => e.id !== id);
}

interface EventLike {
  type?: unknown;
  leader?: unknown;
  turn?: unknown;
  data?: unknown;
}

/**
 * Compute a ring-summary snapshot from the event stream. Same
 * inference rules as F9's `extractPreviewMetadata`: unique leader
 * names in first-seen order, max turn across events, event count.
 * The cost is the run's, as Reports adds it up ({@link runCost}).
 */
export function summarizeEvents(
  events: SimEvent[],
  _results: unknown[],
  verdict?: Record<string, unknown> | null,
): LocalHistorySummary {
  const actorNames: string[] = [];
  const seen = new Set<string>();
  let maxTurn = 0;

  const list = (events ?? []) as unknown as EventLike[];
  for (const e of list) {
    if (typeof e?.leader === 'string' && e.leader && !seen.has(e.leader)) {
      seen.add(e.leader);
      actorNames.push(e.leader);
    }
    const turn = extractTurn(e);
    if (turn > maxTurn) maxTurn = turn;
  }

  const summary: LocalHistorySummary = {
    actorNames,
    turnCount: maxTurn,
    eventCount: list.length,
  };
  const totalCostUSD = runCost(list, verdict);
  if (totalCostUSD !== undefined) summary.totalCostUSD = totalCostUSD;
  return summary;
}

/**
 * What a run cost in USD. Each leader's `_cost` is the leader's spend so
 * far, so its last one is its total; the totals are added up, with what the
 * verdict cost where its frame says so. Undefined when no event carries one.
 */
function runCost(events: readonly EventLike[], verdict: Record<string, unknown> | null | undefined): number | undefined {
  const byLeader = new Map<string, number>();
  for (const event of events) {
    const cost = extractCost(event);
    if (cost !== undefined) byLeader.set(typeof event.leader === 'string' ? event.leader : '', cost);
  }
  if (byLeader.size === 0) return undefined;
  const judged = extractCost({ data: verdict }) ?? 0;
  return Math.round([...byLeader.values()].reduce((sum, cost) => sum + cost, judged) * 10000) / 10000;
}

function extractTurn(e: EventLike): number {
  if (typeof e?.turn === 'number') return e.turn;
  if (e?.data && typeof e.data === 'object') {
    const t = (e.data as Record<string, unknown>).turn;
    if (typeof t === 'number') return t;
  }
  return 0;
}

function extractCost(e: EventLike): number | undefined {
  if (!e?.data || typeof e.data !== 'object') return undefined;
  const cost = (e.data as Record<string, unknown>)._cost;
  if (!cost || typeof cost !== 'object') return undefined;
  const total = (cost as Record<string, unknown>).totalCostUSD;
  return typeof total === 'number' ? total : undefined;
}

/**
 * Convert a pre-F14 legacy single-slot payload into a ring entry.
 * Returns `null` for payloads that don't match the expected shape
 * (no events array, empty events, non-object input).
 */
export function migrateLegacySlot(
  raw: unknown,
  scenarioShortName: string,
): LocalHistoryEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const events = Array.isArray(obj.events) ? (obj.events as SimEvent[]) : null;
  if (!events || events.length === 0) return null;
  const results = Array.isArray(obj.results) ? (obj.results as unknown[]) : [];
  const verdict =
    obj.verdict && typeof obj.verdict === 'object'
      ? (obj.verdict as Record<string, unknown>)
      : null;
  const startedAt =
    typeof obj.startedAt === 'string' && obj.startedAt
      ? obj.startedAt
      : new Date().toISOString();
  const provenance = RunProvenanceSchema.safeParse(obj.provenance).data;
  return {
    ...(provenance ? { provenance } : {}),
    id: Date.parse(startedAt) || makeHistoryId(),
    createdAt: startedAt,
    events,
    results,
    verdict,
    scenarioShortName,
    summary: summarizeEvents(events, results, verdict),
  };
}

/**
 * Produce a ring entry id. Uses `Date.now()` as the base; a process-
 * level counter monotonizes rapid calls so two pushes within the same
 * millisecond don't collide.
 */
let idCounter = 0;
let lastTs = 0;
export function makeHistoryId(): number {
  const now = Date.now();
  if (now === lastTs) {
    idCounter += 1;
    return now + idCounter / 1000;
  }
  lastTs = now;
  idCounter = 0;
  return now;
}
