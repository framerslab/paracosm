/**
 * One of the visitor's runs, read by its run key or by one of its leader
 * records' ids (GET /api/v1/runs?group=run&runKey=...): a link names a run
 * the Library's loaded page does not hold, or holds no longer.
 *
 * @module paracosm/dashboard/library/hooks/useRunByKey
 */
import * as React from 'react';
import { within } from '../../../within.js';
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

/** A link waits for the whole lookup, including its body. Only an answer can say the run is missing. */
export async function readRunByKey(key: string, signal: AbortSignal): Promise<RunByKey> {
  try {
    const data = await within(async bounded => {
      const res = await fetch(`/api/v1/runs?group=run&limit=1&runKey=${encodeURIComponent(key)}`, { signal: bounded });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json() as { runs?: RunGroupRow[] };
    }, { signal });
    const run = data.runs?.[0];
    return run ? { status: 'found', run } : { status: 'none' };
  } catch {
    return { status: 'failed' };
  }
}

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
    void readRunByKey(key, ctrl.signal).then(answer => {
      if (!ctrl.signal.aborted) setState({ key, answer });
    });
    return () => ctrl.abort();
  }, [key, attempt]);

  if (key === null) return { status: 'idle' };
  return state.key === key ? state.answer : { status: 'loading' };
}
