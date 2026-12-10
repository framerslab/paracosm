/**
 * One of the visitor's runs, read by its run key or by one of its leader
 * records' ids (GET /api/v1/runs?group=run&runKey=...): a link names a run
 * the Library's loaded page does not hold, or holds no longer.
 *
 * @module paracosm/dashboard/library/hooks/useRunByKey
 */
import * as React from 'react';
import type { RunGroupRow } from '../../../../../server/services/run-groups.js';

/** What the lookup knows of the run a key names. */
export type RunByKey =
  /** No key asked, or the answer has not come yet. */
  | { status: 'idle' | 'loading' }
  /** The server holds the run: its row, whole. */
  | { status: 'found'; run: RunGroupRow }
  /** The server answered and holds no run under the key. */
  | { status: 'none' }
  /** The lookup did not answer. */
  | { status: 'failed' };

/**
 * Reads the run a key names, once a key is given; `null` asks nothing.
 *
 * @param key A run key or a leader record's id, or null.
 * @param attempt Changes on a Retry: the run is read again.
 * @returns The lookup's state: loading, the run found, none, or failed.
 */
export function useRunByKey(key: string | null, attempt = 0): RunByKey {
  const [state, setState] = React.useState<{ key: string | null; answer: RunByKey }>({ key: null, answer: { status: 'idle' } });

  React.useEffect(() => {
    if (key === null || typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    setState({ key, answer: { status: 'loading' } });
    fetch(`/api/v1/runs?group=run&limit=1&runKey=${encodeURIComponent(key)}`, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { runs?: RunGroupRow[] }) => {
        const run = data.runs?.[0];
        setState({ key, answer: run ? { status: 'found', run } : { status: 'none' } });
      })
      .catch((err: Error) => {
        if (err.name !== 'AbortError') setState({ key, answer: { status: 'failed' } });
      });
    return () => ctrl.abort();
  }, [key, attempt]);

  if (key === null) return { status: 'idle' };
  return state.key === key ? state.answer : { status: 'loading' };
}
