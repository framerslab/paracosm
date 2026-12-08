/**
 * A run of three leaders and more compared within itself, in its panel
 * rather than a dialog: the leaders' figures, one cell a leader with its
 * own line, and up to three pinned leaders side by side. A fourth pin
 * gives up the oldest, and the screen says so.
 *
 * @module paracosm/dashboard/library/LeadersComparison
 */
import * as React from 'react';
import styles from './RunPanel.module.scss';
import { useBundle } from '../compare/hooks/useBundle.js';
import { useBundleAggregate } from '../compare/hooks/useBundleAggregate.js';
import { PIN_LIMIT, usePinnedRuns } from '../compare/hooks/usePinnedRuns.js';
import { AggregateStrip } from '../compare/AggregateStrip.js';
import { SmallMultiplesGrid } from '../compare/SmallMultiplesGrid.js';
import { PinnedDiffPanel } from '../compare/PinnedDiffPanel.js';
import { LoadProblem } from '../shared/Loading.js';

/** What the comparison says when a fourth leader is pinned. */
export const PINNED_MOST = `Showing the ${PIN_LIMIT} most recently pinned.`;

export function LeadersComparison({ runKey, onOpenLeader }: { runKey: string; onOpenLeader: (runId: string) => void }) {
  const { bundle, loading, error } = useBundle(runKey);
  const { aggregate } = useBundleAggregate(runKey);
  const pinning = usePinnedRuns();
  const [dropped, setDropped] = React.useState(false);
  const togglePin = React.useCallback((runId: string) => {
    setDropped(!pinning.isPinned(runId) && pinning.pinned.length >= PIN_LIMIT);
    pinning.togglePin(runId);
  }, [pinning]);
  if (error) return <LoadProblem message="The leaders did not load." />;
  if (loading || !bundle) return <p className={styles.note} role="status">{'Loading the leaders…'}</p>;
  return (
    <section className={styles.leadersCompare} aria-label="The run's leaders compared">
      {aggregate && <AggregateStrip aggregate={aggregate} members={bundle.members} showUsage />}
      <SmallMultiplesGrid members={bundle.members} pinnedIds={pinning.pinned} onTogglePin={togglePin} onOpenRun={onOpenLeader} />
      {dropped && <p className={styles.note} role="status">{PINNED_MOST}</p>}
      <PinnedDiffPanel pinnedIds={pinning.pinned} members={bundle.members} />
    </section>
  );
}
