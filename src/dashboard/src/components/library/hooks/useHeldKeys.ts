/**
 * Which of the runs this browser keeps the server holds too, as a run
 * record or a saved replay (GET /api/v1/runs/held?keys=...), by the key
 * each was launched under. A run the server holds is one row of the list;
 * the rest stand in their own group, kept in this browser only.
 *
 * @module paracosm/dashboard/library/hooks/useHeldKeys
 */
import * as React from 'react';

/** How long the question waits for its answer before it counts as unanswered. */
export const HELD_KEYS_WAIT_MS = 15_000;

/**
 * Asks the server which of the browser's launch keys it holds.
 *
 * @param keys The launch keys of the runs this browser keeps (order does not matter).
 * @param version Changes when the server's runs may have changed (a run saved
 *   or deleted, a Retry): the question is asked again.
 * @returns `held`, the keys the server holds, null until its first answer (the
 *   Library lists no kept run until then, so none shows twice); and `failed`,
 *   true when the question went unanswered (an error, or no answer within
 *   {@link HELD_KEYS_WAIT_MS}), in which case every kept run is
 *   listed as the browser's own and the Library says the server's list did
 *   not load. A server that keeps its run history private (the hosted demo's
 *   default, `403 run_history_routes_disabled`) holds none and has not failed.
 */
export function useHeldKeys(keys: readonly string[], version = 0): {
  /** The keys the server holds; null until it has answered. */
  held: ReadonlySet<string> | null;
  /** True when the server's answer did not come: every kept run is listed as the browser's own. */
  failed: boolean;
  /** Asks the question again, after it went unanswered. */
  retry: () => void;
} {
  const [held, setHeld] = React.useState<ReadonlySet<string> | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const query = [...keys].sort().join(',');

  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    if (query === '') {
      setHeld(new Set());
      setFailed(false);
      return;
    }
    const ctrl = new AbortController();
    // An answer that never comes would hide every kept run: past the wait it counts as unanswered.
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, HELD_KEYS_WAIT_MS);
    fetch(`/api/v1/runs/held?keys=${encodeURIComponent(query)}`, { signal: ctrl.signal })
      .then(async r => {
        if (r.ok) return r.json();
        const body = await r.json().catch(() => null) as { error?: unknown } | null;
        if (r.status === 403 && body?.error === 'run_history_routes_disabled') return { held: [] };
        throw new Error(`HTTP ${r.status}`);
      })
      .then((data: { held?: string[] }) => {
        setHeld(new Set(data.held ?? []));
        setFailed(false);
      })
      .catch((err: Error) => {
        // An abort by the cleanup is a question no longer asked; one by the wait went unanswered.
        if (err.name === 'AbortError' && !timedOut) return;
        setHeld(new Set());
        setFailed(true);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, version, attempt]);

  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  return { held, failed, retry };
}
