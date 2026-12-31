/**
 * @fileoverview The saved-run list (GET /sessions) every picker reads.
 *
 * One list for the page: Quickstart's "Replay last run" link, Load Prior
 * Run, the Run menu and the Load menu read the same snapshot. A picker
 * fetches it when it mounts and when it opens, and a `sim_saved` event
 * that reports a save or a title fetches it again
 * ({@link refreshOnSimSaved}), so a run saved while a picker stays mounted
 * shows up in every picker without a reload.
 *
 * @module paracosm/cli/dashboard/hooks/useSessions
 */
import { useEffect, useSyncExternalStore } from 'react';
import { bootAnswer, earlyFetch, forgetEarly } from '../earlyAnswers';
import { within } from '../within';

/** Mirror of the server-side SessionMeta returned by GET /sessions. */
export interface StoredSessionMeta {
  id: string;
  createdAt: number;
  /** `digital-twin` for a digital twin's saved run; absent for a Simulation's. */
  kind?: 'digital-twin';
  /** A digital twin's subject and its change, by name (null for a run with no change); absent for a Simulation's, and where a twin's row names neither. */
  twin?: { subject: string; intervention: string | null };
  /** The saved twin this run is the baseline of (the same run with no change), by its session's id, while the list holds it. */
  baselineOf?: string;
  /** This twin's newest saved baseline, by its session's id, while the list holds one. */
  baseline?: string;
  scenarioId?: string;
  scenarioName?: string;
  leaderA?: string;
  leaderB?: string;
  turnCount?: number;
  eventCount: number;
  durationMs?: number;
  totalCostUSD?: number;
  /** LLM-generated narrative title, e.g. "Aria's Cautious Descent".
   *  Populated asynchronously after the save lands; may be absent on
   *  rows from pre-titling deploys or where the title LLM call failed. */
  title?: string;
  /** Original seed prompt the user submitted to compile this scenario.
   *  Truncated to 1000 chars server-side. Absent on preset/Mars-Genesis
   *  runs and on rows saved before the seed-text plumbing landed. */
  seedText?: string;
  /** Full actor roster for 3+ actor runs. Absent on pair runs (n=2)
   *  and on rows saved before the multi-actor leaders column landed —
   *  consumers should fall back to leaderA / leaderB in that case. */
  leaders?: string[];
  /** True for a session an admin saved: an example run every visitor may open. */
  pinned?: boolean;
  /**
   * Whether a run record holds this session (by its id or its run's key).
   * False: a saved replay the Library lists as a row of its own. Absent
   * when the server cannot tell.
   */
  recorded?: boolean;
  /** The key its launch was run under, which this browser's own copy of the run carries; on a session no record holds. */
  launchKey?: string;
  /** How the run ended, read from its frames; on a session no record holds. */
  outcome?: import('../../../server/services/run-groups.js').RunOutcome;
  /** Its first leader's population a turn, up to 8 points; on a session no record holds. */
  trajectory?: number[];
}

export type SessionsStatus = 'loading' | 'ready' | 'unavailable' | 'error';

export interface SessionsState {
  sessions: StoredSessionMeta[];
  status: SessionsStatus;
  /** Re-fetch the list for every picker on the page. */
  refresh: () => void;
}

/** What the shared list holds: the sessions (newest first, as the server lists them) and the fetch's state. */
export interface SavedSessionsSnapshot {
  sessions: StoredSessionMeta[];
  status: SessionsStatus;
}

/** A saved-run list several pickers read and any of them can refresh. */
export interface SavedSessionsStore {
  getSnapshot: () => SavedSessionsSnapshot;
  subscribe: (listener: () => void) => () => void;
  /**
   * Fetches the list; the answer to the newest fetch wins. `opening` says a
   * view opens on it, which may take an answer read a moment before; every
   * other fetch follows a change and reads the list as it is now.
   */
  refresh: (opening?: boolean) => Promise<void>;
}

/**
 * A saved-run list over `load` (a GET /sessions), which starts from `first`
 * where the page came with the list. `unavailable` is the
 * server's 503 (no session store); `error` is any other failure, an answer
 * that does not come (within.ts) included, which keeps the sessions read
 * before: a failed refresh says nothing of them.
 */
export function createSavedSessionsStore(load: (opening: boolean, signal: AbortSignal) => Promise<Response>, first?: StoredSessionMeta[]): SavedSessionsStore {
  let snapshot: SavedSessionsSnapshot = first ? { sessions: first, status: 'ready' } : { sessions: [], status: 'loading' };
  const listeners = new Set<() => void>();
  let latest = 0;
  const set = (next: SavedSessionsSnapshot) => {
    snapshot = next;
    for (const listener of [...listeners]) listener();
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async refresh(opening = false) {
      const request = ++latest;
      try {
        const { status, sessions } = await within(async signal => {
          const res = await load(opening, signal);
          return { status: res.status, sessions: res.ok ? ((await res.json()) as { sessions?: StoredSessionMeta[] }).sessions ?? [] : null };
        });
        if (request !== latest) return;
        if (status === 503) return set({ sessions: [], status: 'unavailable' });
        set(sessions ? { sessions, status: 'ready' } : { sessions: snapshot.sessions, status: 'error' });
      } catch {
        if (request !== latest) return;
        set({ sessions: snapshot.sessions, status: 'error' });
      }
    },
  };
}

/**
 * Refreshes `store` when a `sim_saved` event reports a save that landed
 * (`saved`) or its title (`titled`); a skipped or failed save changes no
 * list.
 */
export async function refreshOnSimSaved(store: SavedSessionsStore, data: unknown): Promise<void> {
  const status = data && typeof data === 'object' ? (data as { status?: unknown }).status : undefined;
  if (status !== 'saved' && status !== 'titled') return;
  // A list read ahead of a press lacks the run that has just been saved.
  forgetEarly();
  await store.refresh();
}

/** The list the server wrote into the page, while the page is new; undefined where it wrote none. */
function bootSessions(): StoredSessionMeta[] | undefined {
  const answer = bootAnswer('/sessions') as { sessions?: StoredSessionMeta[] } | null | undefined;
  return Array.isArray(answer?.sessions) ? answer.sessions : undefined;
}

/** The page's saved-run list. */
export const savedSessions = createSavedSessionsStore((opening, signal) => {
  if (opening) return earlyFetch('/sessions', { signal });
  forgetEarly('/sessions');
  return fetch('/sessions', { signal });
}, bootSessions());

/**
 * The page's saved-run list, fetched when the calling picker mounts, unless
 * the page has just come with it.
 *
 * - `sessions`: newest first, per the server.
 * - `status`: `loading` before the first answer, `ready` on success,
 *   `unavailable` when the server returns 503 (session store not
 *   initialized), and `error` on any other failure.
 * - `refresh()`: fetch it again for every picker (e.g. when a menu opens).
 */
export function useSessions(): SessionsState {
  const snapshot = useSyncExternalStore(savedSessions.subscribe, savedSessions.getSnapshot, savedSessions.getSnapshot);
  useEffect(() => {
    if (bootSessions() !== undefined && savedSessions.getSnapshot().status === 'ready') return;
    void savedSessions.refresh(true);
  }, []);
  return { sessions: snapshot.sessions, status: snapshot.status, refresh: refreshSavedSessions };
}

/** Fetches the page's saved-run list again for every picker. */
export function refreshSavedSessions(): void {
  void savedSessions.refresh();
}
