import * as React from 'react';
import type { RunArtifact } from '../../../../../engine/schema/index.js';
import type { RunRecord } from '../../../../../server/services/run-record.js';
import { keepLast } from '../offline.js';

/**
 * How a run's read ended. `unavailable`: its record never kept a file.
 * `missing`: the record names a file that is not where the server reads
 * files, removed or outside its runs directory. Neither comes with another
 * read. `unreadable`: the file is there and its read or its JSON failed, and
 * `error`: the request failed; Retry may bring either.
 */
export type ArtifactStatus = 'ok' | 'not_found' | 'unavailable' | 'missing' | 'unreadable' | 'error' | null;

export interface RunArtifactResult {
  record: RunRecord | null;
  artifact: RunArtifact | null;
  verdict?: Record<string, unknown> | null;
  loading: boolean;
  error: string | null;
  status: ArtifactStatus;
  /** True while what is shown is an earlier read's, the server out of reach: it is owed a read back online. */
  fromMemory: boolean;
  /** Changes with each new read so the wait for a file starts over. */
  attempt: number;
  /** Reads the run again, after a failed or stalled read. */
  retry: () => void;
  /** Reads the run again and keeps what is shown until the answer comes: the connection returned. */
  refresh: () => void;
}

type Read = Omit<RunArtifactResult, 'retry' | 'refresh' | 'attempt'>;

/** The last runs read, shown as read while the browser is offline. */
const lastRead = new Map<string, Read>();

/** Lets a run go from memory: it was deleted, or the server no longer has it. */
export function forgetRunArtifact(runId: string): void {
  lastRead.delete(runId);
}

export function useRunArtifact(runId: string | null): RunArtifactResult {
  const [attempt, setAttempt] = React.useState(0);
  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  // Loading from the first render: the request starts in an effect, so a
  // first paint of a run being opened is a read under way.
  const [state, setState] = React.useState<Read>(() => ({
    record: null, artifact: null, loading: runId !== null && typeof fetch !== 'undefined', error: null, status: null, fromMemory: false,
  }));
  // The run whose earlier read is on screen: reading it again leaves it there until the answer comes.
  const remembered = React.useRef<string | null>(null);
  const refresh = React.useCallback(() => {
    remembered.current = runId;
    setAttempt(value => value + 1);
  }, [runId]);

  React.useEffect(() => {
    if (!runId || typeof fetch === 'undefined') {
      setState({ record: null, artifact: null, loading: false, error: null, status: null, fromMemory: false });
      return;
    }
    const ctrl = new AbortController();
    const shown = remembered.current === runId;
    setState(previous => shown
      ? { ...previous, loading: true }
      : { record: null, artifact: null, loading: true, error: null, status: null, fromMemory: false });
    remembered.current = null;
    fetch(`/api/v1/runs/${encodeURIComponent(runId)}`, { signal: ctrl.signal })
      .then(async r => {
        const body = await r.json().catch(() => ({}));
        // A Retry aborts this request: its late body never settles the retry's state.
        if (ctrl.signal.aborted) return;
        if (r.ok && (!body?.record || !body.artifact)) {
          setState({ record: null, artifact: null, loading: false, error: 'Incomplete run file', status: 'error', fromMemory: false });
        } else if (r.ok) {
          const read: Read = { record: body.record, artifact: body.artifact, verdict: body.verdict, loading: false, error: null, status: 'ok', fromMemory: false };
          keepLast(lastRead, runId, read);
          setState(read);
        } else if (r.status === 404) {
          forgetRunArtifact(runId);
          setState({ record: null, artifact: null, loading: false, error: 'Run not found', status: 'not_found', fromMemory: false });
        } else if (r.status === 410) {
          forgetRunArtifact(runId);
          setState({
            record: body.record ?? null,
            artifact: null,
            loading: false,
            error: body.message ?? 'Artifact unavailable',
            status: body.error === 'artifact_unavailable' ? 'unavailable'
              : body.missing === true || body.error === 'artifact_outside_runs_dir' ? 'missing' : 'unreadable',
            fromMemory: false,
          });
        } else {
          setState({ record: null, artifact: null, loading: false, error: `HTTP ${r.status}`, status: 'error', fromMemory: false });
        }
      })
      .catch(err => {
        if (ctrl.signal.aborted) return;
        // The read did not reach the server: offline, a run read before shows as it was read.
        const before = navigator.onLine === false ? lastRead.get(runId) : undefined;
        remembered.current = before ? runId : null;
        setState(before ? { ...before, fromMemory: true }
          : { record: null, artifact: null, loading: false, error: err.message, status: 'error', fromMemory: false });
      });
    return () => ctrl.abort();
  }, [runId, attempt]);

  return { ...state, attempt, retry, refresh };
}
