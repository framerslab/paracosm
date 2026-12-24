/**
 * Tells the end of a run once, where the page does not show it already.
 *
 * A run that finishes while the reader is on another tab raises one
 * notice, "Simulation complete". Watch shows the end itself: the run's
 * state, the verdict and the run's keys, so a finish there raises nothing
 * over it and is recorded as told. Off Watch the verdict banner names the
 * winner, so the winner has no notice of its own. A run that ended early
 * says so on every tab.
 *
 * Requires a run launched from this page or handed off to it. A cold
 * load can rehydrate an earlier run without announcing its result.
 *
 * Each finish is recorded under the run it belongs to: the run the page
 * held when that finish arrived (noticeOwner.ts). A fork brings a key of
 * its own while the page keeps its parent's finish, and does not announce
 * it again. The record is kept in sessionStorage, so a reload after a
 * finished run does not announce it again either.
 */
import { useEffect, useRef } from 'react';
import { useToast } from '../components/shared/Toast';
import { finishSignal, noticeOwner, type NoticeOwner } from './noticeOwner';
import { RUN_LET_GO, type AbortReasonState } from './useSSE';

const STORAGE_KEY = 'paracosm:terminalToastFingerprint';

export interface UseTerminalToastOptions {
  runKey: string | null;
  isComplete: boolean;
  isAborted: boolean;
  abortReason: AbortReasonState | null;
  resultsCount: number;
  replayDone: boolean;
  /** True when the page launched this run or received its hand-off. */
  userTriggeredRun: boolean;
  /** True while Watch shows this run, its end included. */
  onWatch: boolean;
}

export function useTerminalToast({
  runKey,
  isComplete,
  isAborted,
  abortReason,
  resultsCount,
  replayDone,
  userTriggeredRun,
  onWatch,
}: UseTerminalToastOptions): void {
  const { toast } = useToast();
  // The run the finish belongs to. Kept by the first effect, so the notice
  // below reads this render's owner: effects run in the order they are
  // written.
  const finishOwnerRef = useRef<NoticeOwner<string> | null>(null);
  // The finish told last, for a page whose storage cannot be read: a move
  // off Watch must not announce an end the reader saw there.
  const toldRef = useRef<string | null>(null);
  const finish = JSON.stringify([runKey, finishSignal(isComplete, isAborted, resultsCount)]);
  useEffect(() => {
    finishOwnerRef.current = noticeOwner(finishOwnerRef.current, finish, runKey);
  }, [finish, runKey]);

  useEffect(() => {
    if (!userTriggeredRun) return;
    if (!isComplete && !isAborted) return;
    if (!replayDone) return;
    const finishedRunKey = finishOwnerRef.current ? finishOwnerRef.current.runKey : runKey;
    const fingerprint = finishedRunKey ?? (isAborted
      ? `aborted:${abortReason?.reason ?? 'unknown'}:${abortReason?.leader ?? ''}:${abortReason?.turn ?? ''}`
      : `complete:${resultsCount}`);
    if (toldRef.current === fingerprint) return;
    toldRef.current = fingerprint;
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === fingerprint) return;
      sessionStorage.setItem(STORAGE_KEY, fingerprint);
    } catch {
      /* silent: the notice is told once per mount */
    }
    if (isAborted) {
      // A reload finds nothing of a run the server let go of.
      toast('info', 'Simulation ended early', abortReason?.reason === RUN_LET_GO
        ? 'The server has let this run go. What it did stays on this page.'
        : 'Partial results saved. Reload to resume from the abort point.');
    } else if (!onWatch) {
      toast('success', 'Simulation complete', 'Watch and Reports show how it went.');
    }
  }, [runKey, isComplete, isAborted, abortReason, resultsCount, replayDone, userTriggeredRun, onWatch, toast]);
}
