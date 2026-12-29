/**
 * Full-verdict modal triggered from the global VerdictBanner. Renders
 * either the pair-mode VerdictDetails (A vs B scoreboard) or the judge's
 * ranking of a larger run, depending on `verdict.mode`. Focus is trapped while
 * open; backdrop click + Escape (handled by the caller) dismiss.
 */
import * as React from 'react';
import { CohortResult } from '../result/CohortResult';
import { cohortTitle } from '../result/cohort';
import { PLAIN_NOUNS } from '../result/result-words';
import { VerdictDetails } from '../sim/VerdictCard';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import styles from './VerdictModal.module.scss';

void React; // dashboard SSR tests run without the automatic JSX runtime

interface VerdictModalProps {
  verdict: Record<string, unknown>;
  onClose: () => void;
}

export function VerdictModal({ verdict, onClose }: VerdictModalProps) {
  const dialogRef = useFocusTrap<HTMLDivElement>(true);
  // Skipped-verdict short-circuit: the banner already explains the
  // skip, the modal has no winning-side data to render. Bail before
  // the cohort/pair branches read fields the skipped payload lacks.
  if (verdict.skipped) return null;
  const mode = verdict.mode === 'cohort' ? 'cohort' : 'pair';
  const winner = verdict.winner;
  const dialogClassName = [
    styles.dialog,
    mode === 'pair' && winner === 'A' ? styles.winnerA : undefined,
    mode === 'pair' && winner === 'B' ? styles.winnerB : undefined,
    mode === 'pair' && winner === 'tie' ? styles.winnerTie : undefined,
    mode === 'cohort' ? styles.cohortDialog : undefined,
  ].filter(Boolean).join(' ');
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simulation verdict full breakdown"
      onClick={onClose}
      className={styles.backdrop}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={e => e.stopPropagation()}
        className={dialogClassName}
      >
        <button
          onClick={onClose}
          aria-label="Close verdict"
          className={styles.closeButton}
        >
          ×
        </button>
        {mode === 'cohort'
          ? <CohortResult headingId="verdict-dialog-title" verdict={verdict} cohort={null} nouns={PLAIN_NOUNS}
            title={cohortTitle({ verdict, leaders: 0, turn: 0, maxTurns: 0, playing: false })} />
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          : <VerdictDetails v={verdict as any} />}
      </div>
    </div>
  );
}
