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
  /** The Library's read identity (Retry count and filters): a new value starts the placeholder's wait again. */
  restart?: string | number;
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

/** Each placeholder row's data cells, one per column before the keys: the label and the bar's width. */
const PLACEHOLDER_CELLS: Array<[label: string, width: string]> = [
  ['Scenario', '9rem'], ['Mode', '6rem'], ['Leader', '7rem'], ['Cost', '3rem'], ['Time', '2.5rem'], ['Started', '9rem'],
];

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
                {PLACEHOLDER_CELLS.map(([label, width]) => <td key={label} data-label={label}><PlaceholderLine width={width} /></td>)}
                <td data-label="Actions" className={styles.actionsCell}>
                  <span className={styles.placeholderKey}><PlaceholderLine width="2.25rem" /></span>
                  <span className={styles.placeholderKey}><PlaceholderLine width="3rem" /></span>
                </td>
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
