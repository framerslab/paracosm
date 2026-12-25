/**
 * React wrapper over the local-history ring. Reads the ring on mount,
 * runs the legacy-slot migration once, exposes push / remove / clear /
 * restore operations. All persistence logic lives in the sibling
 * helpers file; this module is pure React wiring.
 *
 * @module paracosm/cli/dashboard/hooks/useLocalHistory
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RunProvenance } from '../../../engine/schema/index.js';
import type { RunFacts, SimEvent } from './useSSE';
import {
  DEFAULT_HISTORY_CAP,
  deleteHistoryEntry,
  forgetHistory,
  HISTORY_STORAGE_KEY,
  makeHistoryId,
  migrateLegacySlot,
  pushHistoryEntry,
  readHistory,
  storedRuns,
  summarizeEvents,
  writeHistory,
  type LocalHistoryEntry,
  type StorageLike,
  type StoredRuns,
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
  /** Current ring snapshot, newest-first. Re-reads on every mutation, another tab's too. */
  entries: LocalHistoryEntry[];
  /** How many runs this browser's storage holds, and their size; null where it keeps nothing for the site. */
  stored(): StoredRuns | null;
  /** The last write was refused for want of room, so the last run was not kept. False again once one succeeds. */
  outOfRoom: boolean;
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

/** sessionStorage key: this browser refused the last write of the ring. A reload in the tab finds it. */
const REFUSED_KEY = 'paracosm:keptRunRefused';

function wasRefused(): boolean {
  try {
    return window.sessionStorage.getItem(REFUSED_KEY) !== null;
  } catch {
    return false;
  }
}

function noteRefused(refused: boolean): void {
  try {
    if (refused) window.sessionStorage.setItem(REFUSED_KEY, '1');
    else window.sessionStorage.removeItem(REFUSED_KEY);
  } catch { /* storage unavailable: the page alone knows */ }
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
  const [outOfRoom, setOutOfRoom] = useState(wasRefused);
  // The ring as it is now, for a change made before the page draws the last one.
  const ring = useRef(entries);
  // The runs a refused write left on this page alone.
  const unsaved = useRef<LocalHistoryEntry[]>([]);
  /** Puts a ring on the page, with what the storage refused of it. */
  const show = useCallback((next: LocalHistoryEntry[], refused: boolean) => {
    const stored = refused ? new Set(readHistory(storage).map(entry => entry.id)) : null;
    unsaved.current = stored ? next.filter(entry => !stored.has(entry.id)) : [];
    ring.current = next;
    setEntries(next);
    setOutOfRoom(refused);
    noteRefused(refused);
  }, [storage]);
  // The runs removed here that the storage still holds, since it refused the write that took them out.
  const removed = useRef(new Set<number>());
  /** Puts a changed ring on the page and in the storage, and notes whether the storage took it. */
  const keep = useCallback((next: LocalHistoryEntry[]) => {
    const taken = writeHistory(storage, next);
    if (taken) removed.current.clear();
    show(next, !taken);
  }, [show, storage]);

  // Another tab kept, removed or cleared a run: the ring is what the storage holds now, and a run it refused
  // from this page is tried again beside it.
  useEffect(() => {
    const read = (event: StorageEvent) => {
      if (event.key !== null && event.key !== HISTORY_STORAGE_KEY) return;
      const all = readHistory(storage);
      const held = all.filter(entry => !removed.current.has(entry.id));
      if (unsaved.current.length > 0 || held.length < all.length) {
        const newestFirst = [...unsaved.current, ...held].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        keep(newestFirst.slice(0, maxSize));
      } else show(held, false);
    };
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, [storage, keep, show, maxSize]);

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
      if (entry) keep(pushHistoryEntry(ring.current, entry, maxSize));
    } catch {
      // Malformed legacy payload — drop it below.
    }
    try {
      storage.removeItem(key);
    } catch {
      // Storage refused the write; the legacy key stays where it was.
    }
  }, [opts.scenarioShortName, maxSize, storage, keep]);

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
      keep(pushHistoryEntry(ring.current, entry, maxSize));
    },
    [opts.scenarioShortName, maxSize, keep],
  );

  const remove = useCallback(
    (id: number) => {
      removed.current.add(id);
      keep(deleteHistoryEntry(ring.current, id));
    },
    [keep],
  );

  // Taken out, not written over: a storage that refuses a write lets go of what it holds all the same.
  const clear = useCallback(() => {
    removed.current.clear();
    show([], !forgetHistory(storage));
  }, [show, storage]);

  const stored = useCallback(() => (storage === NO_STORAGE ? null : storedRuns(storage)), [storage]);

  const restore = useCallback(
    (entry: LocalHistoryEntry, loadEvents: LoadKeptRun) => {
      loadEvents(entry.events, entry.results, entry.verdict ?? null, entry.provenance ?? null, undefined, entry.runFacts ?? null);
    },
    [],
  );

  return { entries, stored, outOfRoom, push, remove, clear, restore };
}
