/**
 * Glue between `useSSE` state and {@link BranchesContext} (Tier 2
 * Spec 2B). Reads new results + turn events on every sse tick and
 * dispatches the right reducer action. Mount once inside
 * {@link BranchesProvider}; renders nothing.
 *
 * Dispatch mapping:
 *
 * - Each sse.result with an `artifact` and no `forkedFrom` →
 *   `PARENT_COMPLETE`: the first is the trunk run, the rest are its
 *   other leaders' artifacts. A digital twin's result is passed over:
 *   its run is one subject under one change, with no snapshot to branch
 *   from, and it is no parent of a fork.
 * - sse.result with an `artifact` and a `forkedFrom.atTurn` that
 *   matches a currently-running branch's `forkedAtTurn` →
 *   `BRANCH_COMPLETE` for that branch.
 * - Latest `turn_done` sim event while a branch is running →
 *   `BRANCH_TURN_PROGRESS` advancing that branch's `currentTurn`.
 * - sse.isAborted becoming true while a branch is running →
 *   `BRANCH_ABORTED` for that branch.
 * - Any sse.errors arriving while a branch is running →
 *   `BRANCH_ERROR` for that branch with the latest error message.
 *
 * Works because the orchestrator serves one simulation at a time:
 * whichever branch is currently `running` is the one the SSE
 * stream is delivering events for.
 */
import { useEffect, useRef } from 'react';
import { useBranchesContext } from './BranchesContext';
import { twinArtifactOf } from '../digital-twin/keptTwin';

/** Minimal sse-shape the syncer reads. Accepts any object with the
 *  listed fields so tests can pass a bare object in place of the full
 *  useSSE() return value. */
export interface BranchesSyncerSSEShape {
  events: Array<{ type: string; data?: unknown }>;
  /** Grows with each run the page takes from a file, a saved replay or its history: one can take the place of another with no empty page between. */
  loadedRuns: number;
  results: Array<{
    leader: string;
    summary: Record<string, unknown>;
    fingerprint: Record<string, string> | null;
    artifact?: import('../../../../engine/schema/index.js').RunArtifact;
    forkedFrom?: { parentRunId: string; atTurn: number };
  }>;
  isComplete: boolean;
  isAborted: boolean;
  errors: string[];
}

export function BranchesSyncer({ sse }: { sse: BranchesSyncerSSEShape }) {
  const { state, dispatch } = useBranchesContext();
  const lastResultIndex = useRef(-1);
  const lastErrorCount = useRef(0);
  const lastAborted = useRef(false);
  const lastTurnByLocalId = useRef<Record<string, number>>({});
  const lastLoaded = useRef(sse.loadedRuns);

  // useSSE.reset() clears events + results before a new parent run, and a
  // run loaded from a file takes their place at once (loadedRuns).
  // Mirror that boundary into BranchesContext so stale branches from
  // the prior run do not remain visible against the new parent. The places
  // read so far start over with every emptied page and every loaded run: a
  // run that set no parent (a digital twin's) moved them too, and the next
  // run's results count from the first again.
  useEffect(() => {
    const loaded = lastLoaded.current !== sse.loadedRuns;
    lastLoaded.current = sse.loadedRuns;
    if (!loaded && (sse.events.length > 0 || sse.results.length > 0)) return;
    lastResultIndex.current = -1;
    lastErrorCount.current = 0;
    lastAborted.current = false;
    lastTurnByLocalId.current = {};
    if (state.parent || state.branches.length > 0) dispatch({ type: 'PARENT_RESET' });
  }, [sse.loadedRuns, sse.events.length, sse.results.length, state.parent, state.branches.length, dispatch]);

  // Walk new result events. PARENT_COMPLETE fires for each non-fork
  // result with an artifact: the first is the parent, the rest are the
  // run's other leaders (see BranchesState.parentRun); BRANCH_COMPLETE
  // targets the running branch matching `forkedFrom.atTurn`.
  useEffect(() => {
    const results = sse.results;
    if (results.length - 1 <= lastResultIndex.current) return;
    for (let i = lastResultIndex.current + 1; i < results.length; i++) {
      const r = results[i];
      if (!r?.artifact) continue;
      // A digital twin's run is no parent to fork.
      if (twinArtifactOf([r]) !== null) continue;
      if (r.forkedFrom) {
        const match = state.branches.find(
          b => b.status === 'running' && b.forkedAtTurn === r.forkedFrom!.atTurn,
        );
        if (match) {
          dispatch({ type: 'BRANCH_COMPLETE', localId: match.localId, artifact: r.artifact });
        }
      } else {
        // The first sets the parent; each later one is another leader's artifact of its run.
        dispatch({ type: 'PARENT_COMPLETE', artifact: r.artifact });
      }
    }
    lastResultIndex.current = results.length - 1;
  }, [sse.results, state.branches, state.parent, dispatch]);

  // While a branch is running, keep its currentTurn in sync with the
  // latest `turn_done` / `turn_start` SSE sim event. The orchestrator
  // serves one run at a time; if a branch is running, this event is
  // about it (not the trunk).
  useEffect(() => {
    const runningBranch = state.branches.find(b => b.status === 'running');
    if (!runningBranch) return;
    let latestTurn = 0;
    for (const e of sse.events) {
      if (e.type === 'turn_done' || e.type === 'turn_start') {
        const t = (e.data as { turn?: number } | null | undefined)?.turn;
        if (typeof t === 'number' && t > latestTurn) latestTurn = t;
      }
    }
    if (latestTurn > (lastTurnByLocalId.current[runningBranch.localId] ?? 0)) {
      lastTurnByLocalId.current[runningBranch.localId] = latestTurn;
      if (latestTurn > runningBranch.currentTurn) {
        dispatch({ type: 'BRANCH_TURN_PROGRESS', localId: runningBranch.localId, currentTurn: latestTurn });
      }
    }
  }, [sse.events, state.branches, dispatch]);

  // Abort / error propagation for the currently-running branch.
  useEffect(() => {
    const runningBranch = state.branches.find(b => b.status === 'running');
    if (!runningBranch) {
      lastAborted.current = sse.isAborted;
      lastErrorCount.current = sse.errors.length;
      return;
    }
    if (sse.isAborted && !lastAborted.current) {
      dispatch({ type: 'BRANCH_ABORTED', localId: runningBranch.localId });
    }
    if (sse.errors.length > lastErrorCount.current) {
      dispatch({
        type: 'BRANCH_ERROR',
        localId: runningBranch.localId,
        message: sse.errors[sse.errors.length - 1],
      });
    }
    lastAborted.current = sse.isAborted;
    lastErrorCount.current = sse.errors.length;
  }, [sse.isAborted, sse.errors, state.branches, dispatch]);

  return null;
}
