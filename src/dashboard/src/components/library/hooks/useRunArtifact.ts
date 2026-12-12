import * as React from 'react';
import type { RunArtifact } from '../../../../../engine/schema/index.js';
import type { RunRecord } from '../../../../../server/services/run-record.js';
import { keepLast } from '../offline.js';

export type ArtifactStatus = 'ok' | 'not_found' | 'unavailable' | 'unreadable' | 'error' | null;

export interface RunArtifactResult {
  record: RunRecord | null;
  artifact: RunArtifact | null;
  verdict?: Record<string, unknown> | null;
  loading: boolean;
  error: string | null;
  status: ArtifactStatus;
  /** Reads the run again, after a failed or stalled read. */
  retry: () => void;
}

type Read = Omit<RunArtifactResult, 'retry'>;

/** The last runs read, shown as read while the browser is offline. */
const lastRead = new Map<string, Read>();

export function useRunArtifact(runId: string | null): RunArtifactResult {
  const [attempt, setAttempt] = React.useState(0);
  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  const [state, setState] = React.useState<Omit<RunArtifactResult, 'retry'>>({
    record: null, artifact: null, loading: false, error: null, status: null,
  });

  React.useEffect(() => {
    if (!runId || typeof fetch === 'undefined') {
      setState({ record: null, artifact: null, loading: false, error: null, status: null });
      return;
    }
    const ctrl = new AbortController();
    setState({ record: null, artifact: null, loading: true, error: null, status: null });
    fetch(`/api/v1/runs/${encodeURIComponent(runId)}`, { signal: ctrl.signal })
      .then(async r => {
        const body = await r.json().catch(() => ({}));
        // A Retry aborts this request: its late body never settles the retry's state.
        if (ctrl.signal.aborted) return;
        if (r.ok) {
          const read: Read = { record: body.record, artifact: body.artifact, verdict: body.verdict, loading: false, error: null, status: 'ok' };
          keepLast(lastRead, runId, read);
          setState(read);
        } else if (r.status === 404) {
          setState({ record: null, artifact: null, loading: false, error: 'Run not found', status: 'not_found' });
        } else if (r.status === 410) {
          setState({
            record: body.record ?? null,
            artifact: null,
            loading: false,
            error: body.message ?? 'Artifact unavailable',
            status: body.error === 'artifact_unavailable' ? 'unavailable' : 'unreadable',
          });
        } else {
          setState({ record: null, artifact: null, loading: false, error: `HTTP ${r.status}`, status: 'error' });
        }
      })
      .catch(err => {
        if (err.name === 'AbortError') return;
        // The read did not reach the server: offline, a run read before shows as it was read.
        const before = navigator.onLine === false ? lastRead.get(runId) : undefined;
        setState(before ?? { record: null, artifact: null, loading: false, error: err.message, status: 'error' });
      });
    return () => ctrl.abort();
  }, [runId, attempt]);

  return { ...state, retry };
}
