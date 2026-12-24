/**
 * React wrapper over the local-history ring. Reads the ring on mount,
 * runs the legacy-slot migration once, exposes push / remove / clear /
 * restore operations. All persistence logic lives in the sibling
 * helpers file; this module is pure React wiring.
 *
 * @module paracosm/cli/dashboard/hooks/useLocalHistory
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RunProvenance } from '../../../engine/schema/index.js';
import type { RunFacts, SimEvent } from './useSSE';
import {
  DEFAULT_HISTORY_CAP,
  deleteHistoryEntry,
  makeHistoryId,
  migrateLegacySlot,
  pushHistoryEntry,
  readHistory,
  summarizeEvents,
  writeHistory,
  type LocalHistoryEntry,
  type StorageLike,
} from './useLocalHistory.helpers';

/** Legacy single-slot key pattern from pre-F14 useGamePersistence. */
function legacySlotKey(scenarioShortName: string): string {
  return `${scenarioShortName}-game-data`;
}

export interface UseLocalHistoryOptions {
  scenarioShortName: string;
  /** Cap on the ring size. Defaults to {@link DEFAULT_HISTORY_CAP}. */
  maxSize?: number;
  /** DI hook for tests; production callers omit to use `window.localStorage`. */
  storage?: StorageLike;
}

export interface UseLocalHistoryApi {
  /** Current ring snapshot, newest-first. Re-reads on every mutation. */
  entries: LocalHistoryEntry[];
  /** Cache a completed run. `verdict` and `runFacts` are optional. */
  push(params: {
    events: SimEvent[];
    results: unknown[];
    verdict?: Record<string, unknown> | null;
    provenance?: RunProvenance | null;
    runFacts?: RunFacts | null;
    /** The run's key (its `active_scenario` frame's `runKey`), which its records and saved replay keep too. */
    runKey?: string | null;
    /** The saved replay the run on screen was played from, when it was one. */
    replayId?: string | null;
  }): void;
  /** Drop a specific entry by id. No-op if id is missing. */
  remove(id: number): void;
  /** Empty the ring entirely. */
  clear(): void;
  /**
   * Restore an entry's events, and the run facts kept with them, into the
   * live SSE state. Caller supplies the dispatch function so this module
   * stays agnostic of useSSE.
   */
  restore(entry: LocalHistoryEntry, loadEvents: LoadKeptRun): void;
}

/** The part of useSSE's loadEvents a restore calls. */
type LoadKeptRun = (
  events: SimEvent[],
  results?: unknown[],
  verdict?: Record<string, unknown> | null,
  provenance?: RunProvenance | null,
  fileScenario?: string,
  keptFacts?: RunFacts | null,
) => void;

/** The storage of a browser that keeps nothing: reads find nothing, writes go nowhere. */
const NO_STORAGE: StorageLike = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

/** The browser's localStorage, or null outside a browser and where reading the property throws. */
function browserStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function useLocalHistory(
  opts: UseLocalHistoryOptions,
): UseLocalHistoryApi {
  // A browser that blocks site storage throws on reading the property
  // itself: the history then lives for this page only, starting empty.
  const storage = useMemo<StorageLike>(
    () => opts.storage ?? browserStorage() ?? NO_STORAGE,
    [opts.storage],
  );
  const maxSize = opts.maxSize ?? DEFAULT_HISTORY_CAP;

  const [entries, setEntries] = useState<LocalHistoryEntry[]>(() =>
    readHistory(storage),
  );

  // One-time legacy migration. Runs on mount per scenario; safe to
  // re-run because migrateLegacySlot returns null when the key is
  // empty or absent (and we remove it after the first successful pull).
  useEffect(() => {
    const key = legacySlotKey(opts.scenarioShortName);
    let raw: string | null;
    try {
      raw = storage.getItem(key);
    } catch {
      // Storage is unavailable, so there is no legacy run to migrate.
      return;
    }
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      const entry = migrateLegacySlot(parsed, opts.scenarioShortName);
      if (entry) {
        setEntries((current) => {
          const next = pushHistoryEntry(current, entry, maxSize);
          writeHistory(storage, next);
          return next;
        });
      }
    } catch {
      // Malformed legacy payload — drop it below.
    }
    try {
      storage.removeItem(key);
    } catch {
      // Storage refused the write; the legacy key stays where it was.
    }
  }, [opts.scenarioShortName, maxSize, storage]);

  const push = useCallback(
    (params: {
      events: SimEvent[];
      results: unknown[];
      verdict?: Record<string, unknown> | null;
      provenance?: RunProvenance | null;
      runFacts?: RunFacts | null;
      runKey?: string | null;
      replayId?: string | null;
    }) => {
      if (!params.events || params.events.length === 0) return;
      const entry: LocalHistoryEntry = {
        id: makeHistoryId(),
        createdAt: new Date().toISOString(),
        events: params.events,
        results: params.results,
        verdict: params.verdict ?? null,
        ...(params.provenance ? { provenance: params.provenance } : {}),
        ...(params.runFacts ? { runFacts: params.runFacts } : {}),
        ...(params.runKey ? { runKey: params.runKey } : {}),
        ...(params.replayId ? { replayId: params.replayId } : {}),
        scenarioShortName: opts.scenarioShortName,
        summary: summarizeEvents(params.events, params.results, params.verdict),
      };
      setEntries((current) => {
        const next = pushHistoryEntry(current, entry, maxSize);
        writeHistory(storage, next);
        return next;
      });
    },
    [opts.scenarioShortName, maxSize, storage],
  );

  const remove = useCallback(
    (id: number) => {
      setEntries((current) => {
        const next = deleteHistoryEntry(current, id);
        writeHistory(storage, next);
        return next;
      });
    },
    [storage],
  );

  const clear = useCallback(() => {
    setEntries([]);
    writeHistory(storage, []);
  }, [storage]);

  const restore = useCallback(
    (entry: LocalHistoryEntry, loadEvents: LoadKeptRun) => {
      loadEvents(entry.events, entry.results, entry.verdict ?? null, entry.provenance ?? null, undefined, entry.runFacts ?? null);
    },
    [],
  );

  return { entries, push, remove, clear, restore };
}
