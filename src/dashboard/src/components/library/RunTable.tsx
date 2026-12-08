import * as React from 'react';
import styles from './RunTable.module.scss';
import { PlaceholderFrame, PlaceholderLine, useLoadingPhase, useReveal } from '../shared/Loading.js';
import type { RunRecord } from '../../../../server/services/run-record.js';

export interface RunTableProps {
  runs: RunRecord[];
  onOpen: (runId: string) => void;
  onReplay: (runId: string) => void;
  /** True while the runs are being read. */
  loading?: boolean;
  /** Library's Retry count: a Retry starts the placeholder's wait again. */
  restart?: number;
}

/** The table's column heads, shared by the table and its placeholder. */
function TableHead(): JSX.Element {
  return (
    <thead>
      <tr>
        <th>Scenario</th>
        <th>Mode</th>
        <th>Leader</th>
        <th>Cost</th>
        <th>Time</th>
        <th>Started</th>
        <th aria-label="Actions"></th>
      </tr>
    </thead>
  );
}

/** Widths of each placeholder row's cells, one per column. */
const PLACEHOLDER_CELLS = ['9rem', '6rem', '7rem', '3rem', '2.5rem', '9rem', '6.5rem'];

export function RunTable(props: RunTableProps): JSX.Element {
  const { runs, onOpen, onReplay, loading = false, restart = 0 } = props;
  const waiting = loading && runs.length === 0;
  const phase = useLoadingPhase(waiting, { key: 'tab:LibraryTab', reveal: 'library-runs', stallMs: 0, restart });
  const reveal = useReveal('library-runs', !waiting);
  if (waiting) {
    return (
      <PlaceholderFrame phase={phase} className={styles.wrapper} data-testid="library-table-placeholder">
        <table className={styles.table}>
          <TableHead />
          <tbody>
            {Array.from({ length: 8 }, (_, row) => (
              <tr key={row} className={styles.placeholderRow} data-placeholder-box={`run-row-${row + 1}`}>
                {PLACEHOLDER_CELLS.map((width, cell) => <td key={cell}><PlaceholderLine width={width} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </PlaceholderFrame>
    );
  }
  return (
    <div className={[styles.wrapper, reveal].filter(Boolean).join(' ')} role="region" aria-label="Runs table" tabIndex={0}>
      <table className={styles.table}>
        <TableHead />
        <tbody>
          {runs.map(r => (
            <tr
              key={r.runId}
              onClick={() => onOpen(r.runId)}
              tabIndex={0}
              data-run-card
              data-run-id={r.runId}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(r.runId);
                }
              }}
            >
              <td data-label="Scenario">{r.scenarioId}</td>
              <td data-label="Mode">
                <span data-mode={r.mode ?? 'unknown'} className={styles.modeCell}>{r.mode ?? '-'}</span>
              </td>
              <td data-label="Leader">{r.actorName ?? '-'}</td>
              <td data-label="Cost">{r.costUSD != null ? `$${r.costUSD.toFixed(2)}` : '-'}</td>
              <td data-label="Time">{r.durationMs != null ? `${(r.durationMs / 1000).toFixed(0)}s` : '-'}</td>
              <td data-label="Started">{r.createdAt.slice(0, 19).replace('T', ' ')}</td>
              <td data-label="Actions" className={styles.actionsCell}>
                <button onClick={(e) => { e.stopPropagation(); onOpen(r.runId); }}>Open</button>
                <button onClick={(e) => { e.stopPropagation(); onReplay(r.runId); }} aria-label="Replay">Replay</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
