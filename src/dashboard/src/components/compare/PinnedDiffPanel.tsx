import * as React from 'react';
import styles from './PinnedDiffPanel.module.scss';
import { useBundleArtifacts } from './hooks/useBundleArtifacts.js';
import { TimelineDiff } from './diff/TimelineDiff.js';
import { FingerprintDiff } from './diff/FingerprintDiff.js';
import { DecisionRationaleDiff } from './diff/DecisionRationaleDiff.js';
import { MetricTrajectoryDiff } from './diff/MetricTrajectoryDiff.js';
import { SwarmDiff } from './diff/SwarmDiff.js';
import type { RunRecord } from '../../../../server/services/run-record.js';
import { useOnline } from '../quickstart/first-screen/useOnline';

export interface PinnedDiffPanelProps {
  pinnedIds: string[];
  members: RunRecord[];
}

/** A read's problem in words: a server's refusal by its status says nothing to a reader, so it reads as the file that did not load. */
function problemWords(error: string): string {
  return /^HTTP \d+$/.test(error) ? 'This leader\u2019s file did not load.' : error;
}

export function PinnedDiffPanel({ pinnedIds, members }: PinnedDiffPanelProps): JSX.Element {
  const { artifacts, loading, errors } = useBundleArtifacts(pinnedIds);
  const online = useOnline();

  if (pinnedIds.length === 0) {
    return (
      <section className={styles.empty} aria-label="Pinned diff">
        <p>Pin two or three above to set them side by side.</p>
      </section>
    );
  }

  const recordsById: Record<string, RunRecord> = Object.fromEntries(members.map((m) => [m.runId, m]));
  // Bundle positions are stable (1-based) and shared with the grid above
  // so an unnamed cell labeled "Actor 3" stays "Actor 3" when pinned.
  const indexByRunId = new Map(members.map((m, i) => [m.runId, i + 1]));
  const pinnedRecords = pinnedIds.map((id) => recordsById[id]).filter(Boolean);
  const pinnedArtifacts = pinnedIds
    .map((id) => artifacts[id])
    .filter((a): a is NonNullable<typeof a> => !!a);

  // The measures below draw one column a file that loaded, so the heads are
  // those files' alone, in the same order; a pinned run whose file is still
  // loading, or did not load, says so on a line of its own.
  const loaded = pinnedRecords.filter((r) => artifacts[r.runId]);
  const waiting = pinnedRecords.filter((r) => !artifacts[r.runId]);
  const nameOf = (r: RunRecord) => r.actorName ?? `Actor ${indexByRunId.get(r.runId) ?? '?'}`;
  const headStyle = { gridTemplateColumns: `repeat(${loaded.length}, minmax(0, 1fr))` } as React.CSSProperties;

  return (
    <section className={styles.panel} aria-label="Pinned runs side-by-side">
      {waiting.map((r) => (
        <p key={r.runId} className={styles.statusRow}>
          <strong>{nameOf(r)}</strong>
          {!online && <span className={styles.loading}>Loads when you are back online.</span>}
          {online && loading[r.runId] && <span className={styles.loading}>loading…</span>}
          {online && errors[r.runId] && <span className={styles.error}>{problemWords(errors[r.runId]!)}</span>}
        </p>
      ))}
      {loaded.length > 0 && (
        <header className={styles.head} style={headStyle}>
          {loaded.map((r) => (
            <div key={r.runId} className={styles.column}>
              <h4>{nameOf(r)}</h4>
              {r.actorArchetype && <span className={styles.archetype}>{r.actorArchetype}</span>}
            </div>
          ))}
        </header>
      )}
      {pinnedArtifacts.length > 0 && (
        <>
          <FingerprintDiff artifacts={pinnedArtifacts} />
          <TimelineDiff artifacts={pinnedArtifacts} />
          <DecisionRationaleDiff artifacts={pinnedArtifacts} />
          <MetricTrajectoryDiff artifacts={pinnedArtifacts} />
          <SwarmDiff artifacts={pinnedArtifacts} />
        </>
      )}
    </section>
  );
}
