import * as React from 'react';
import styles from './AggregateStrip.module.scss';
import type { BundleAggregate } from './hooks/useBundleAggregate.js';
import type { RunRecord } from '../../../../server/services/run-record.js';

export interface AggregateStripProps {
  aggregate: BundleAggregate;
  members: RunRecord[];
  showUsage?: boolean;
}

/** What a line of the overlay is: the figure each record keeps (run-summary-trajectory.ts). */
const OVERLAY_CAPTION = 'Each line is one run\u2019s population from first turn to last; where none is recorded, its morale, else the first figure it records.';

export function AggregateStrip({ aggregate, members, showUsage = true }: AggregateStripProps): JSX.Element {
  return (
    <section className={styles.strip} aria-label="Bundle aggregate stats">
      <Tile label="Actors" value={`${aggregate.count}`} />
      {showUsage && <Tile
        label="Total cost"
        value={aggregate.costTotalUSD > 0 ? `$${aggregate.costTotalUSD.toFixed(2)}` : '—'}
      />}
      <Tile label="Mean run time" value={formatDuration(aggregate.meanDurationMs)} />
      <TrajectoryOverlay members={members} />
    </section>
  );
}

function Tile({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className={styles.tile}>
      <div className={styles.tileLabel}>{label}</div>
      <div className={styles.tileValue}>{value}</div>
    </div>
  );
}

/** Every leader's line over the others, on one scale. Its title names the picture; its caption says what a line is. */
export function TrajectoryOverlay({ members, title = 'Trajectory overlay (all actors)', caption = OVERLAY_CAPTION }: {
  members: RunRecord[];
  title?: string;
  caption?: string;
}): JSX.Element {
  const series = members
    .map((m) => m.summaryTrajectory ?? [])
    .filter((s) => s.length > 0);
  if (series.length === 0) {
    return (
      <div className={styles.overlayTile}>
        <div className={styles.tileLabel}>{title}</div>
        <div className={styles.tileEmpty}>No line is recorded.</div>
      </div>
    );
  }
  const W = 320;
  const H = 60;
  const pad = 4;
  const allValues = series.flat();
  const minV = Math.min(...allValues);
  const maxV = Math.max(...allValues);
  const range = Math.max(1e-6, maxV - minV);
  const maxLen = Math.max(...series.map((s) => s.length));
  const stepX = (W - pad * 2) / Math.max(1, maxLen - 1);
  return (
    <div className={styles.overlayTile}>
      <div className={styles.tileLabel}>{title}</div>
      <svg
        className={styles.overlay}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={title}
      >
        {series.map((s, i) => {
          const points = s
            .map((v, x) => `${pad + x * stepX},${pad + (H - pad * 2) * (1 - (v - minV) / range)}`)
            .join(' ');
          return (
            <polyline
              key={i}
              points={points}
              fill="none"
              stroke="var(--amber)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              opacity={0.45}
            />
          );
        })}
      </svg>
      <div className={styles.overlayCaption}>
        {caption}
      </div>
    </div>
  );
}

function formatDuration(ms: number): string {
  if (!ms || ms < 1000) return '—';
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return `${minutes}m ${seconds}s`;
}
