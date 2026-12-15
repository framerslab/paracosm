/**
 * A run of three leaders and more compared within itself, in its panel
 * rather than a dialog: every leader's line over the others, one cell a
 * leader with its own line, cost and run time, and up to three pinned
 * leaders side by side. A fourth pin gives up the oldest, and the screen
 * says so. "Show the values" opens every leader's line as figures, one row
 * a leader. The run's own figures stand in the panel's facts above.
 *
 * @module paracosm/dashboard/library/LeadersComparison
 */
import * as React from 'react';
import styles from './RunPanel.module.scss';
import { useBundle } from '../compare/hooks/useBundle.js';
import { PIN_LIMIT, usePinnedRuns } from '../compare/hooks/usePinnedRuns.js';
import { TrajectoryOverlay } from '../compare/AggregateStrip.js';
import { SmallMultiplesGrid } from '../compare/SmallMultiplesGrid.js';
import { PinnedDiffPanel } from '../compare/PinnedDiffPanel.js';
import { LoadProblem } from '../shared/Loading.js';
import { HIDE_VALUES, pointWords, SHOW_VALUES } from './libraryRows.js';
import type { RunRecord } from '../../../../server/services/run-record.js';

/** What a leader's line is: the figure its record keeps (run-summary-trajectory.ts). */
const LINE_CAPTION = 'Each line is one leader\u2019s population from first turn to last; where none is recorded, its morale, else the first figure it records.';

/** What the comparison says when a fourth leader is pinned. */
export const PINNED_MOST = `Showing the ${PIN_LIMIT} most recently pinned.`;

/** The leaders' lines as figures, behind their key: a row a leader, its points in their order. None where no leader has a line. */
function LeadersValues({ members }: { members: RunRecord[] }) {
  const [shown, setShown] = React.useState(false);
  const drawn = members.filter(member => (member.summaryTrajectory?.length ?? 0) >= 2);
  if (drawn.length === 0) return null;
  const points = Math.max(...drawn.map(member => member.summaryTrajectory!.length));
  return (
    <div>
      <div className={styles.valuesHead}>
        <p className={styles.note}>{`${drawn.length.toLocaleString()} ${drawn.length === 1 ? 'line' : 'lines'}, of up to ${points} points each.`}</p>
        <button type="button" className={styles.key} aria-expanded={shown} onClick={() => setShown(value => !value)}>{shown ? HIDE_VALUES : SHOW_VALUES}</button>
      </div>
      {shown && (
        <div className={styles.valuesBox} role="region" aria-label="Each leader's values" tabIndex={0}>
          <table className={styles.valuesTable}>
            <thead><tr><th scope="col">Leader</th><th scope="col">Values, first to last</th></tr></thead>
            <tbody>
              {drawn.map((member, index) => (
                <tr key={member.runId}>
                  <th scope="row">{member.actorName ?? `Leader ${index + 1}`}</th>
                  <td>{member.summaryTrajectory!.map(pointWords).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** What the open run says where its leaders' records did not load, in the comparison and over the ranked list. */
export const LEADERS_FAILED = 'The leaders did not load.';

export function LeadersComparison({ runKey, onOpenLeader }: { runKey: string; onOpenLeader: (runId: string) => void }) {
  const { bundle, loading, error } = useBundle(runKey);
  const pinning = usePinnedRuns();
  const [dropped, setDropped] = React.useState(false);
  const togglePin = React.useCallback((runId: string) => {
    setDropped(!pinning.isPinned(runId) && pinning.pinned.length >= PIN_LIMIT);
    pinning.togglePin(runId);
  }, [pinning]);
  if (error) return <LoadProblem message={LEADERS_FAILED} />;
  if (loading || !bundle) return <p className={styles.note} role="status">{'Loading the leaders…'}</p>;
  return (
    <section className={styles.leadersCompare} aria-label="The run's leaders compared">
      <TrajectoryOverlay members={bundle.members} title={'Every leader\u2019s line'} caption={LINE_CAPTION} />
      <LeadersValues members={bundle.members} />
      <SmallMultiplesGrid members={bundle.members} pinnedIds={pinning.pinned} onTogglePin={togglePin} onOpenRun={onOpenLeader} />
      {dropped && <p className={styles.note} role="status">{PINNED_MOST}</p>}
      <PinnedDiffPanel pinnedIds={pinning.pinned} members={bundle.members} />
    </section>
  );
}
