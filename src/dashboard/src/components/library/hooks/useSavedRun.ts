/**
 * A saved run read whole from the session store (GET /sessions/:id/replay,
 * which plays a saved session at once and then ends) and folded with the
 * Watch tab's own reducer, so a panel can draw its colonies as Watch draws
 * them, without loading the run into Watch.
 *
 * @module paracosm/dashboard/library/hooks/useSavedRun
 */
import * as React from 'react';
import { computeGameState, type GameState } from '../../../hooks/useGameState';
import { migrateLegacyEventShape } from '../../../hooks/migrateLegacyEventShape';
import type { SimEvent } from '../../../hooks/useSSE';
import { earlyFetch } from '../../../earlyAnswers';
import { savedRunPath } from '../libraryReads.js';
import { keepLast } from '../offline.js';

/** The last saved replays read, shown as read while the browser is offline. */
const lastRead = new Map<string, GameState>();

/** Lets a saved replay go from memory: it was deleted, or the server no longer has it. */
export function forgetSavedRun(sessionId: string): void {
  lastRead.delete(sessionId);
}

/** Hands each frame of a saved replay that holds an object to `read`, by its event's name, in order. */
function eachFrame(text: string, read: (event: string, data: Record<string, unknown>) => void): void {
  for (const block of text.split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const event = lines.find(line => line.startsWith('event: '))?.slice(7).trim();
    const raw = lines.filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n');
    if (!event || !raw) continue;
    try {
      const data = JSON.parse(raw) as unknown;
      if (data && typeof data === 'object') read(event, data as Record<string, unknown>);
    } catch {
      // A frame that is not JSON holds nothing of the run.
    }
  }
}

/** The run's events from a saved replay's frames: its `sim` events and its `status` events, in order. */
export function eventsFromFrames(text: string): SimEvent[] {
  const events: SimEvent[] = [];
  eachFrame(text, (event, data) => {
    if (event === 'sim') events.push(migrateLegacyEventShape([data as never]).events[0] as SimEvent);
    else if (event === 'status') events.push({ type: 'status', leader: '', data });
  });
  return events;
}

/** What the run's `result` frames carried, in order: each leader's record. */
export function resultsFromFrames(text: string): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = [];
  eachFrame(text, (event, data) => { if (event === 'result') results.push(data); });
  return results;
}

/**
 * A saved replay read whole and folded into the Watch tab's game state;
 * null `sessionId` reads nothing. `attempt` changes on each Retry.
 */
export function useSavedRun(sessionId: string | null): {
  state: GameState | null;
  loading: boolean;
  error: string | null;
  /** True while what is shown is an earlier read's, the server out of reach: it is owed a read back online. */
  fromMemory: boolean;
  retry: () => void;
  /** Reads the replay again and keeps what is shown until the answer comes: the connection returned. */
  refresh: () => void;
  /** Changes with each Retry, so a loading part starts its count over. */
  attempt: number;
} {
  const [state, setState] = React.useState<GameState | null>(null);
  // Loading from the first render: the request starts in an effect, and a
  // first paint with no run and no error is a read under way, never a gap.
  const [loading, setLoading] = React.useState(() => sessionId !== null && typeof fetch !== 'undefined');
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const [fromMemory, setFromMemory] = React.useState(false);
  // The replay whose earlier read is on screen: reading it again leaves it there until the answer comes.
  const remembered = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (remembered.current === null || remembered.current !== sessionId) setState(null);
    remembered.current = null;
    setFromMemory(false);
    if (!sessionId || typeof fetch === 'undefined') {
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    earlyFetch(savedRunPath(sessionId), { signal: ctrl.signal })
      .then(r => {
        ctrl.signal.throwIfAborted();
        if (r.ok) return r.text();
        // The server says it no longer has it: what was kept of it goes too.
        // Any other error leaves the read kept, to show offline as it was read.
        if (r.status === 404 || r.status === 410) forgetSavedRun(sessionId);
        setState(null);
        throw new Error(`HTTP ${r.status}`);
      })
      .then(text => {
        if (ctrl.signal.aborted) return;
        const read = computeGameState(eventsFromFrames(text), true);
        keepLast(lastRead, sessionId, read);
        setState(read);
        setLoading(false);
      })
      .catch((err: Error) => {
        if (ctrl.signal.aborted) return;
        // The read did not reach the server: offline, a replay read before shows as it was read.
        const before = navigator.onLine === false ? lastRead.get(sessionId) : undefined;
        if (before) {
          remembered.current = sessionId;
          setState(before);
          setFromMemory(true);
        } else setError(err.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [sessionId, attempt]);

  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  const refresh = React.useCallback(() => {
    remembered.current = sessionId;
    setAttempt(value => value + 1);
  }, [sessionId]);
  return { state, loading, error, fromMemory, retry, refresh, attempt };
}
