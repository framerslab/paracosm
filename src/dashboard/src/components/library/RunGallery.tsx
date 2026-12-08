import * as React from 'react';
import styles from './RunGallery.module.scss';
import cardStyles from './RunCard.module.scss';
import { RunCard } from './RunCard.js';
import { PlaceholderFrame, PlaceholderLine, useLoadingPhase, useReveal, type LoadingPhase } from '../shared/Loading.js';
import { BundleCard } from './BundleCard.js';
import { groupRunsByBundle } from './groupRunsByBundle.js';
import type { RunRecord } from '../../../../server/services/run-record.js';

export interface RunGalleryProps {
  runs: RunRecord[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  onOpen: (runId: string) => void;
  onReplay: (runId: string) => void;
  /** Open the Compare modal for a bundle. Bundles are auto-grouped from
   *  RunRecords sharing a bundleId via {@link groupRunsByBundle}. */
  onOpenBundle: (bundleId: string) => void;
  onPageChange: (offset: number) => void;
  currentOffset: number;
  pageSize: number;
  /** The Library's read identity (Retry count and filters): a new value starts the placeholder's wait again. */
  restart?: string | number;
}

export function RunGallery(props: RunGalleryProps): JSX.Element {
  const { runs, total, hasMore, loading, onOpen, onReplay, onOpenBundle, onPageChange, currentOffset, pageSize, restart = 0 } = props;
  const waiting = loading && runs.length === 0;
  const phase = useLoadingPhase(waiting, { key: 'tab:LibraryTab', reveal: 'library-runs', stallMs: 0, restart });
  const reveal = useReveal('library-runs', !waiting);
  const page = Math.floor(currentOffset / pageSize) + 1;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Group bundles inline. The `runs` prop is the flat per-page result;
  // groups are built per render so paging changes refresh the grouping.
  // The gallery still reverses presentation order (newest first).
  const entries = React.useMemo(() => {
    const grouped = groupRunsByBundle(runs);
    return [...grouped].reverse();
  }, [runs]);

  return (
    <section className={styles.gallery}>
      <header className={styles.head}>
        <span>All runs{waiting ? '' : ` · ${total} results`}</span>
      </header>

      {waiting ? <GalleryPlaceholder phase={phase} /> : (
        <div className={[styles.grid, reveal].filter(Boolean).join(' ')}>
          {entries.map((entry) =>
            entry.kind === 'bundle' ? (
              <BundleCard
                key={`bundle:${entry.bundleId}`}
                entry={entry}
                onOpen={() => onOpenBundle(entry.bundleId)}
              />
            ) : (
              <RunCard
                key={entry.record.runId}
                record={entry.record}
                onOpen={() => onOpen(entry.record.runId)}
                onReplay={() => onReplay(entry.record.runId)}
              />
            )
          )}
        </div>
      )}

      <footer className={styles.foot}>
        <button
          disabled={currentOffset === 0}
          onClick={() => onPageChange(Math.max(0, currentOffset - pageSize))}
        >‹ Prev</button>
        <span>page {page} of {totalPages}</span>
        <button disabled={!hasMore} onClick={() => onPageChange(currentOffset + pageSize)}>Next ›</button>
      </footer>
    </section>
  );
}

/**
 * The gallery's placeholder: run cards drawn with the card's own classes
 * (its head line, the scenario, the leader and the row of keys), so a card
 * lands in the box its placeholder held.
 */
function GalleryPlaceholder({ phase }: { phase: LoadingPhase }): JSX.Element {
  return (
    <PlaceholderFrame phase={phase} className={styles.grid} data-testid="library-runs-placeholder">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className={`${cardStyles.card} ${styles.placeholderCard}`} data-placeholder-box={`run-card-${index + 1}`}>
          <div className={cardStyles.head}>
            <span className={cardStyles.modeBadge}><PlaceholderLine width="4.5rem" /></span>
            <span className={cardStyles.time}><PlaceholderLine width="3rem" /></span>
          </div>
          <div className={cardStyles.scenario}><PlaceholderLine width="60%" /></div>
          <div className={cardStyles.leader}><PlaceholderLine width="75%" /></div>
          <div className={cardStyles.actions}>
            <span className={`${cardStyles.actionBtn} ${styles.placeholderKey}`}><PlaceholderLine width="2.5rem" /></span>
            <span className={`${cardStyles.actionBtn} ${styles.placeholderKey}`}><PlaceholderLine width="3rem" /></span>
          </div>
        </div>
      ))}
    </PlaceholderFrame>
  );
}
