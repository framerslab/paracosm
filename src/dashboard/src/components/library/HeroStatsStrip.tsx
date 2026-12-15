/**
 * The Library's four figures on one line: runs, spent, the average a run
 * and the total run time, for the runs the list holds under its search,
 * scenario and day range (GET /api/v1/runs/aggregate?group=run, which
 * counts a run once and its time as its longest leader's).
 *
 * It is drawn only once the visitor has a run, so no figure ever reads 0.
 * Each figure stands in a cell of a fixed width, so its placeholder holds
 * the same box. A figure of four digits and more is shortened ("1.2K runs",
 * "$1.1K"). A change of filters keeps the figures shown until the new ones
 * arrive, and says the new ones once; a read that stalls shows Retry instead.
 *
 * @module paracosm/dashboard/library/HeroStatsStrip
 */
import * as React from 'react';
import styles from './HeroStatsStrip.module.scss';
import { useRunsAggregate } from './hooks/useRunsAggregate.js';
import { LoadProblem, PlaceholderFrame, PlaceholderLine, useLoadingPhase, useReveal } from '../shared/Loading.js';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { dateWords } from './libraryRows.js';

/** What the row says when its figures did not load, or are slow to. */
export const STATS_FAILED = 'The totals did not load.';
export const STATS_STALLED = 'The totals are taking longer than usual.';

export interface HeroStatsStripProps {
  filters: { mode?: string; scenario?: string; leader?: string; q?: string; createdFrom?: string; createdBefore?: string };
  /** A value that changes when the totals may have moved, so the row reads them again. */
  refreshKey?: number;
  /** Reads the totals and the Library's runs again; the row's own read when unset. */
  onRetry?: () => void;
}

const COUNT_SHORT = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

/** A count, shortened from four digits in the visitor's locale: "16", "1.2K" (en-US), "1.2k" (en-GB). */
export function countFigure(n: number): string {
  return n >= 1000 ? COUNT_SHORT.format(n) : n.toLocaleString();
}

/** Dollars and cents, shortened from four digits in the visitor's locale: "$13.54", "$1.1K" (en-US), "$1.1k" (en-GB). */
export function moneyFigure(usd: number): string {
  return new Intl.NumberFormat(undefined, {
    style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol',
    ...(usd >= 1000 ? { notation: 'compact', maximumFractionDigits: 1 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  }).format(usd);
}

/**
 * A run time: "1 h 45 min", "39 min", "48 s"; `short` drops the "min" after
 * hours ("1 h 45"). Under a minute it is written in seconds, so 30 seconds
 * reads "30 s" and never "1 min".
 */
export function timeFigure(ms: number, short = false): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(ms / 60_000);
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h ${minutes % 60}${short ? '' : ' min'}`;
  return `${minutes} min`;
}

/** The four figures with their words, as the row writes and says them. */
export function figuresOf(stats: { totalRuns: number; totalCostUSD: number; totalDurationMs: number }): Array<{ figure: string; short: string; words: string }> {
  const runs = stats.totalRuns;
  return [
    { figure: countFigure(runs), short: countFigure(runs), words: runs === 1 ? 'run' : 'runs' },
    { figure: moneyFigure(stats.totalCostUSD), short: moneyFigure(stats.totalCostUSD), words: 'spent' },
    { figure: moneyFigure(stats.totalCostUSD / Math.max(runs, 1)), short: moneyFigure(stats.totalCostUSD / Math.max(runs, 1)), words: 'a run' },
    { figure: timeFigure(stats.totalDurationMs), short: timeFigure(stats.totalDurationMs, true), words: 'run time' },
  ];
}

export function HeroStatsStrip(props: HeroStatsStripProps): JSX.Element | null {
  const { stats, readAt, current, loading, error, retry } = useRunsAggregate(props.filters, props.refreshKey);
  const online = useOnline();
  // The placeholder only before the first figures arrive: a refresh or a
  // new filter keeps the figures on screen until the new ones replace them.
  const waiting = loading && !stats && !error;
  // The stall count starts over on a Retry and on a new filter set, whose
  // read has only just begun (a string, so a render alone restarts nothing).
  const restart = `${props.refreshKey ?? 0}|${JSON.stringify(props.filters)}`;
  const phase = useLoadingPhase(waiting, { key: 'tab:LibraryTab', reveal: 'library-stats', restart });
  // A later read (a new filter, a refresh) keeps the earlier figures shown,
  // but not past the stall time: a read that takes that long says so and
  // offers Retry, so figures for other runs never stand over the list. Its
  // count has no key and no reveal: the figures on screen do not fade.
  const refreshing = loading && Boolean(stats) && !error;
  const refreshPhase = useLoadingPhase(refreshing, { restart });
  const reveal = useReveal('library-stats', Boolean(stats));
  // The new figures are said once, after a change of filters.
  const [said, setSaid] = React.useState('');
  const first = React.useRef(true);
  React.useEffect(() => {
    if (!stats || loading) return;
    if (first.current) {
      first.current = false;
      return;
    }
    const [runs, spent] = figuresOf(stats);
    setSaid(`${runs.figure} ${runs.words}, ${spent.figure} spent`);
  }, [stats, loading]);

  // Offline, a read that fails says nothing new: the figures last read stay,
  // with the time they were read. With none read for these filters (figures
  // of an earlier search are not this list's), the sentence over the list says why.
  if (!online && (!stats || !current)) return null;

  if (online && (error || (waiting && phase === 'stalled') || (refreshing && refreshPhase === 'stalled'))) {
    return (
      <div className={styles.strip} data-state="problem">
        <LoadProblem className={styles.problem} message={error ? STATS_FAILED : STATS_STALLED} onRetry={props.onRetry ?? retry} />
      </div>
    );
  }

  if (waiting || !stats) {
    return (
      // One box for the line: the figures pack tight after each other, so the line, not each figure, is where they land.
      <PlaceholderFrame phase={phase} className={styles.strip} data-testid="library-stats-placeholder" data-placeholder-box="stats">
        {[0, 1, 2, 3].map(index => (
          <div key={index} className={styles.stat}>
            <span className={styles.figure}><PlaceholderLine width="3.5rem" /></span>
            <span className={styles.words}><PlaceholderLine width="3rem" /></span>
          </div>
        ))}
      </PlaceholderFrame>
    );
  }

  // No figure ever reads 0: a filter that holds no run draws no figures.
  if (stats.totalRuns === 0) return null;

  return (
    <div className={[styles.strip, reveal].filter(Boolean).join(' ')} data-testid="library-stats" role="group" aria-label="Totals for the runs listed">
      {figuresOf(stats).map(({ figure, short, words }) => (
        <p key={words} className={styles.stat}>
          <span className={styles.figure}>
            <span className={styles.long}>{figure}</span>
            <span className={styles.short}>{short}</span>
          </span>
          <span className={styles.words}>{` ${words}`}</span>
        </p>
      ))}
      {!online && readAt !== null && <p className={styles.asOf}>{`as of ${dateWords(readAt).day}, ${dateWords(readAt).time}`}</p>}
      <span className={styles.said} role="status">{said}</span>
    </div>
  );
}
