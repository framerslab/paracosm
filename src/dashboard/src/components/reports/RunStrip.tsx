/**
 * Horizontal 1-row timeline. One cell per turn with per-side outcome
 * badges stacked. Clicking a cell scrolls #turn-<n> into view.
 *
 * @module paracosm/dashboard/reports/RunStrip
 */
import type { RunStripCell } from './reports-shared';
import { OneRowScroller } from '../shared/OneRowScroller';
import { turnTime } from '../shared/turnTime';
import styles from './RunStrip.module.scss';

export interface RunStripProps {
  turns: RunStripCell[];
  leaderAName: string;
  leaderBName: string;
  onJumpToTurn?: (turn: number) => void;
  /** The run's own word for one step of time ("year", "week"): each cell says its time in it. */
  timeUnit?: string;
}

const OUTCOME_LABEL: Record<string, string> = {
  conservative_success: 'Safe win',
  risky_success:        'Risky win',
  conservative_failure: 'Safe loss',
  risky_failure:        'Risky loss',
};

function Badge({ outcome }: { outcome?: string }) {
  const label = outcome ? OUTCOME_LABEL[outcome] ?? outcome.replace(/_/g, ' ') : 'No outcome';
  return <div className={styles.badge}>{label}</div>;
}

export function RunStrip(props: RunStripProps) {
  const { turns, leaderAName, leaderBName, onJumpToTurn, timeUnit } = props;
  if (turns.length === 0) return null;

  const handleClick = (turn: number) => {
    if (onJumpToTurn) { onJumpToTurn(turn); return; }
    if (typeof document !== 'undefined') {
      document.getElementById(`turn-${turn}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <section aria-label="Run timeline strip" className={styles.section}>
      <div className={styles.title}>Run Strip</div>
      <OneRowScroller label="turns" role="list" rowClassName={styles.grid}>
        {turns.map(cell => {
          const when = typeof cell.time === 'number' ? turnTime(cell.turn, cell.time, timeUnit) : undefined;
          return (
          <button
            key={cell.turn}
            type="button"
            role="listitem"
            onClick={() => handleClick(cell.turn)}
            aria-label={`Jump to turn ${cell.turn}${when ? `, ${when}` : ''}${cell.diverged ? ', divergent' : ''}`}
            className={[styles.cell, cell.diverged ? styles.diverged : ''].filter(Boolean).join(' ')}
          >
            <div className={styles.cellHead}>
              <span className={styles.cellTurn}>T{cell.turn}</span>
              {when && <span>{when}</span>}
            </div>
            <Badge outcome={cell.a.outcome} />
            <Badge outcome={cell.b.outcome} />
          </button>
          );
        })}
      </OneRowScroller>
      <div className={styles.legend}>
        <span>{leaderAName}</span>
        <span>{leaderBName}</span>
      </div>
    </section>
  );
}
