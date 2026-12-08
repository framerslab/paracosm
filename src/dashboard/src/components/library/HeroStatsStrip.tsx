import * as React from 'react';
import styles from './HeroStatsStrip.module.scss';
import { useRunsAggregate } from './hooks/useRunsAggregate.js';
import { LoadProblem, PlaceholderFrame, PlaceholderLine, useLoadingPhase, useReveal } from '../shared/Loading.js';

/** The names of the five figures, in their order on the strip. */
const STAT_LABELS = ['Runs', 'Spent', 'Avg / run', 'Total time', 'Replay match'] as const;
/** What the strip says when its figures did not load, or are slow to. */
export const STATS_FAILED = 'The run totals did not load.';
export const STATS_STALLED = 'The run totals are taking longer than usual.';

export interface HeroStatsStripProps {
  filters: { mode?: string; scenario?: string; leader?: string };
  /** A value that changes when the counters may have moved (a replay was
   *  counted), so the strip reads them again. */
  refreshKey?: number;
  /** Reads the totals and the Library's runs again; the strip's own read when unset. */
  onRetry?: () => void;
}

const fmtCurrency = (n: number): string => {
  if (n >= 1000) return `$${(n / 1000).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
};

const fmtDuration = (ms: number): string => {
  const minutes = ms / 60000;
  if (minutes >= 60) return `${(minutes / 60).toFixed(1)}h`;
  if (minutes >= 1) return `${minutes.toFixed(1)}m`;
  return `${(ms / 1000).toFixed(1)}s`;
};

export function HeroStatsStrip(props: HeroStatsStripProps): JSX.Element {
  const { stats, loading, error, retry } = useRunsAggregate(props.filters, props.refreshKey);
  // The placeholder only before the first figures arrive: a refresh keeps
  // the figures on screen until the new ones replace them.
  const waiting = loading && !stats && !error;
  const phase = useLoadingPhase(waiting, { key: 'tab:LibraryTab', reveal: 'library-stats', restart: props.refreshKey });
  const reveal = useReveal('library-stats', Boolean(stats));

  if (error || (waiting && phase === 'stalled')) {
    return (
      <div className={styles.strip}>
        <LoadProblem className={styles.problem} message={error ? STATS_FAILED : STATS_STALLED} onRetry={props.onRetry ?? retry} />
      </div>
    );
  }

  if (waiting || !stats) {
    return (
      <PlaceholderFrame phase={phase} className={styles.strip} data-testid="library-stats-placeholder">
        {STAT_LABELS.map((label, index) => (
          <div key={label} className={styles.stat} data-placeholder-box={`stat-${index + 1}`}>
            <span className={styles.statLabel}><PlaceholderLine width="45%" /></span>
            <span className={styles.statValue}><PlaceholderLine width="60%" /></span>
          </div>
        ))}
      </PlaceholderFrame>
    );
  }

  const replayPct = stats.replaysAttempted > 0
    ? Math.round((stats.replaysMatched / stats.replaysAttempted) * 100)
    : null;

  const replayValueClass =
    replayPct === null ? styles.neutral :
    replayPct >= 95 ? styles.ok :
    replayPct >= 80 ? styles.warn :
    styles.critical;

  return (
    <div className={[styles.strip, reveal].filter(Boolean).join(' ')} data-testid="library-stats">
      <Stat label="Runs" value={String(stats.totalRuns)} />
      <Stat label="Spent" value={fmtCurrency(stats.totalCostUSD)} />
      <Stat label="Avg / run" value={fmtCurrency(stats.totalCostUSD / Math.max(stats.totalRuns, 1))} />
      <Stat label="Total time" value={fmtDuration(stats.totalDurationMs)} />
      <Stat
        label="Replay match"
        value={replayPct === null ? 'n/a' : `${replayPct}%`}
        valueClassName={replayValueClass}
      />
    </div>
  );
}

function Stat(props: { label: string; value: string; valueClassName?: string }): JSX.Element {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{props.label}</span>
      <span className={[styles.statValue, props.valueClassName ?? ''].filter(Boolean).join(' ')}>{props.value}</span>
    </div>
  );
}
