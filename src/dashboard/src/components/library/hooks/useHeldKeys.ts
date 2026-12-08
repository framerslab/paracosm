/**
 * Which of the runs this browser keeps the server holds too, as a run
 * record or a saved replay (GET /api/v1/runs/held?keys=...), by the key
 * each was launched under. A run the server holds is one row of the list;
 * the rest stand in their own group, kept in this browser only.
 *
 * @module paracosm/dashboard/library/hooks/useHeldKeys
 */
import * as React from 'react';

export function useHeldKeys(keys: readonly string[], version = 0): {
  /** The keys the server holds; null until it has answered. */
  held: ReadonlySet<string> | null;
  /** True when the server's answer did not come: every kept run is listed as the browser's own. */
  failed: boolean;
} {
  const [held, setHeld] = React.useState<ReadonlySet<string> | null>(null);
  const [failed, setFailed] = React.useState(false);
  const query = [...keys].sort().join(',');

  React.useEffect(() => {
    if (typeof fetch === 'undefined') return;
    if (query === '') {
      setHeld(new Set());
      setFailed(false);
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/v1/runs/held?keys=${encodeURIComponent(query)}`, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { held?: string[] }) => {
        setHeld(new Set(data.held ?? []));
        setFailed(false);
      })
      .catch((err: Error) => {
        if (err.name === 'AbortError') return;
        setHeld(new Set());
        setFailed(true);
      });
    return () => ctrl.abort();
  }, [query, version]);

  return { held, failed };
}
