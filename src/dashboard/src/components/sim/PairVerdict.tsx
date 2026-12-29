import { useEffect, useState, type ReactNode } from 'react';
import { sendEvent } from '../../analytics/send';
import { AiWritten } from '../shared/AiWritten';
import type { TalkKey } from '../chat/useTalkBeside';
import { RunResultView } from '../result/RunResultView';
import type { RunResultReading } from '../result/useRunResult';
import { pickShownOnce, type PickSide } from '../quickstart/first-screen/runPick';
import { pickLine } from './pick-line';
import { isJudgedPairVerdict } from './verdict-stats';
import { VerdictKeys, type VerdictNext } from './VerdictKeys';
import styles from './PairVerdict.module.scss';

interface PairVerdictProps {
  /** The run on screen, which its lines draw themselves for once a visit. */
  run: string;
  verdict: Record<string, unknown> | null;
  /** The run read as its result; null while its last turn waits for the verdict. */
  reading: RunResultReading | null;
  names: readonly [string, string];
  authoredNames: readonly [boolean, boolean];
  fictionNote?: string;
  /** The two colonies at the run's end. */
  colonies?: ReactNode;
  /** The run's trace, which stays after the verdict so a reader can go back to any source or tool. */
  trace?: ReactNode;
  pending?: boolean;
  onReport: () => void;
  /** What the two keys that go on from the run do. */
  next: VerdictNext;
  /** The conversation beside the run, where the run has people to talk with. */
  talk?: TalkKey;
  /** The leader the visitor picked on Run before this run, by place, and the run's key; null for a run with no pick. */
  pick?: { runKey: string; side: PickSide } | null;
  /**
   * The verdict comes in by playback (the last turn played into it), so it
   * enters as the run's reveal; opened on the verdict, it shows at once.
   */
  reveal?: boolean;
}

/** The runs whose lines have drawn themselves since the page loaded: a reader who comes back to one finds it whole. */
const drawnRuns = new Set<string>();

/**
 * True for a pair's verdict: `mode` is "pair", or `mode` is absent (a
 * verdict recorded before verdicts named their mode) and `winner` is "A",
 * "B" or "tie". A single run's verdict without `mode` that carries one of
 * those winners reads as a pair's, so a caller checks the run's leaders too.
 */
export function isPairVerdict(verdict: Record<string, unknown> | null | undefined): boolean {
  return verdict?.mode === 'pair' || verdict?.mode === undefined &&
    (verdict?.winner === 'A' || verdict?.winner === 'B' || verdict?.winner === 'tie');
}

/**
 * The verdict's outcome line: "A tie." on a tie; otherwise "<name> wins.",
 * with the name from the verdict's `winnerName`, then the winning place's
 * name in `names` (place 2 for winner "B", place 1 otherwise), then "The winner".
 */
export function pairOutcome(verdict: Record<string, unknown>, names?: readonly [string, string]): string {
  if (verdict.winner === 'tie') return 'A tie.';
  const name = typeof verdict.winnerName === 'string' && verdict.winnerName.trim();
  return `${name || names?.[verdict.winner === 'B' ? 1 : 0] || 'The winner'} wins.`;
}

/**
 * The end of a pair's run on Watch: its result (result/RunResultView.tsx), the
 * four keys that go on from it, and the run's trace under them. With
 * `pending`, it says the verdict is on its way and shows nothing else. A run
 * the visitor made a pick for says under the reason whether the judge chose
 * the same leader.
 */
export function PairVerdict({ run, verdict, reading, names, authoredNames, fictionNote, colonies, trace, pending, onReport, next, talk, pick = null, reveal = false }: PairVerdictProps) {
  // Read once, as the result comes on screen, at once or when the verdict the page waited for is here: a later change of
  // the playhead replays nothing.
  const shown = !pending && reading !== null;
  const [entrance, setEntrance] = useState<{ reveals: boolean; draws: boolean } | null>(null);
  if (shown && entrance === null) setEntrance({ reveals: reveal, draws: !drawnRuns.has(run) });
  useEffect(() => {
    if (shown) drawnRuns.add(run);
  }, [shown, run]);

  // The pick this run took from Run, against the winner the judge named.
  const picked = pick && !pending ? pickLine(pick.side, verdict, names) : null;
  const pickedRun = pick?.runKey;
  const matched = picked?.matched;
  useEffect(() => {
    if (pickedRun !== undefined && matched !== undefined && pickShownOnce(pickedRun)) {
      sendEvent('watch_pick_shown', { matched: matched ? 'true' : 'false' });
    }
  }, [pickedRun, matched]);

  if (pending || !reading) {
    return <section aria-label="Verdict" className={styles.pending}>
      <p className={styles.pendingOutcome}>The verdict is on its way.</p>
    </section>;
  }

  return (
    <section aria-label="Verdict" className={styles.verdict} data-reveal={entrance?.reveals || undefined}>
      <RunResultView result={reading.result} title={reading.title} why={reading.why} figure={reading.figure} nouns={reading.nouns}
        authored={authoredNames} verdict={isJudgedPairVerdict(verdict) ? verdict : null} headingId="watch-verdict-outcome"
        className={styles.result} timeOf={reading.timeOf} draws={entrance?.draws} colonies={colonies}
        note={(picked || fictionNote) && <>
          {picked && <p className={styles.note} data-testid="pick-line">
            <AiWritten authored={authoredNames[0] || authoredNames[1]}>{picked.words}</AiWritten>
          </p>}
          {fictionNote && <p className={styles.note}>{fictionNote}</p>}
        </>}
      />
      <VerdictKeys {...next} talk={talk} onReport={() => {
        sendEvent('watch_report_open', { from: 'verdict' });
        onReport();
      }} />
      {trace && <div className={styles.trace}>{trace}</div>}
    </section>
  );
}
