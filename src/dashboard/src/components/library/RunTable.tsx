/**
 * The Library's table: one row a run, in six columns (Scenario, Leaders,
 * Turns, Date, Cost, Outcome). Under 600 px of the tab's width, and beside
 * an open run, each run is a row of three lines with no column header: the
 * scenario with its day, the leaders, then turns, cost and outcome.
 *
 * A row is one target: pressing it, or Enter, opens the run; the arrow keys
 * move from row to row. Its scenario's name is a link to the run's own
 * address in the Library, so the row holds a real link at every width: a
 * plain press opens the run in place, as the row does, and a press with a
 * modifier key opens the address in a new tab. The row stays the one stop of
 * the Tab key. While the first rows load, the table's header
 * stands over six rows drawn as outlines at their final height.
 *
 * @module paracosm/dashboard/library/RunTable
 */
import * as React from 'react';
import styles from './RunTable.module.scss';
import { PlaceholderFrame, PlaceholderLine, useLoadingPhase, useReveal } from '../shared/Loading.js';
import { AiWritten } from '../shared/AiWritten.js';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { offlineName } from './offline.js';
import { Trajectory } from './Trajectory.js';
import { costWords, dateWords, leadersWords, outcomeWords, rowName, turnsWords, type LibraryRow } from './libraryRows.js';
import type { RunSortKey, RunSortOrder } from '../../../../server/services/run-groups.js';

export interface RunTableProps {
  rows: LibraryRow[];
  /** Opens a run: its panel or its detail. */
  onOpen: (row: LibraryRow) => void;
  /** The key of the open run: its row carries the accent rule and `aria-current`. */
  openKey?: string | null;
  /** True while the runs are being read. */
  loading?: boolean;
  /** The Library's read identity (Retry count and filters): a new value starts the placeholder's wait again. */
  restart?: string | number;
  /** The table's caption, with the count the server gave: "Your runs, 16". */
  caption: string;
  /** Three-line rows whatever the width: a run is open beside the list. */
  compact?: boolean;
  /** The region's name. */
  label?: string;
  /** The list's order: its column's header shows the arrow. */
  sort?: { by: RunSortKey; order: RunSortOrder };
  /** Sorts by a column: descending on the first press, ascending on the next. Absent: plain headers. */
  onSort?: (by: RunSortKey) => void;
  /** While a second run is picked to compare: the first run's key, whose row reads "First". */
  firstKey?: string | null;
}

/** The six columns, in their order. */
const COLUMNS = ['Scenario', 'Leaders', 'Turns', 'Date', 'Cost', 'Outcome'] as const;

function TableHead({ sort, onSort }: { sort?: RunTableProps['sort']; onSort?: RunTableProps['onSort'] }) {
  const online = useOnline();
  return (
    <thead>
      <tr>
        {COLUMNS.map(column => {
          const by = column.toLowerCase() as RunSortKey;
          const sorted = sort?.by === by ? sort.order : null;
          return (
            <th key={column} scope="col" className={styles[`col${column}`]}
              aria-sort={sorted === 'desc' ? 'descending' : sorted === 'asc' ? 'ascending' : onSort ? 'none' : undefined}>
              {onSort ? (
                <button type="button" className={styles.sortKey} data-sorted={sorted ?? undefined} disabled={!online}
                  aria-label={online ? undefined : offlineName(column, online)} onClick={() => onSort(by)}>
                  {column}
                  {sorted && <span className={styles.arrow} aria-hidden="true">{sorted === 'desc' ? '↓' : '↑'}</span>}
                </button>
              ) : column}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

/** The run's own address in the Library: the tab with the run open on its own, the list's filters kept. */
function runHref(row: LibraryRow): string {
  const url = new URL(typeof window === 'undefined' ? 'http://localhost/sim' : window.location.href);
  url.searchParams.set('tab', 'library');
  url.searchParams.set('runId', row.key);
  // Opened in place, a run is open on its own: the run it was compared with stays out of its address,
  // and so does a run key's ask to start a run, which a link opened in a new tab would act on again.
  url.searchParams.delete('with');
  url.searchParams.delete('start');
  url.hash = '';
  return `${url.pathname}${url.search}`;
}

/** Moves focus to the row before or after `from`. */
function focusSibling(from: HTMLElement, step: 1 | -1): void {
  const rows = Array.from(from.closest('tbody')?.querySelectorAll<HTMLElement>('tr[data-run-card]') ?? []);
  const next = rows[rows.indexOf(from) + step];
  next?.focus();
}

function LeadersCell({ row }: { row: LibraryRow }) {
  if (row.leaderCount >= 3 || row.leaders.length === 0) return <>{leadersWords(row)}</>;
  return (
    <>
      {row.leaders.map((leader, index) => (
        <React.Fragment key={`${leader.name}-${index}`}>
          {index > 0 && ', '}
          <AiWritten authored={leader.aiName}>{leader.name}</AiWritten>
        </React.Fragment>
      ))}
    </>
  );
}

function Row({ row, open, first, onOpen }: { row: LibraryRow; open: boolean; first: boolean; onOpen: (row: LibraryRow) => void }) {
  const date = dateWords(row.createdAt);
  const turns = turnsWords(row.turns);
  return (
    <tr
      className={styles.row}
      tabIndex={0}
      data-run-card
      data-run-id={row.openId}
      data-run-key={row.key}
      data-kind={row.kind}
      aria-label={first ? `${rowName(row)}, first run in comparison` : rowName(row)}
      aria-current={open ? 'true' : undefined}
      onClick={() => onOpen(row)}
      onKeyDown={event => {
        // The row acts on these keys itself; the Library's own keys (its
        // window listener) do not act on them a second time.
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          onOpen(row);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          event.stopPropagation();
          focusSibling(event.currentTarget, event.key === 'ArrowDown' ? 1 : -1);
        }
      }}
    >
      <td className={styles.scenario}>
        <a className={styles.scenarioName} href={runHref(row)} tabIndex={-1} onClick={event => {
          // A press with a modifier key opens the address in a new tab, and leaves the row as it is.
          if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
            event.stopPropagation();
            return;
          }
          // A plain press opens the run in place: the row's own press does it.
          event.preventDefault();
        }}>{row.scenario}</a>
        {row.kind === 'example' && <span className={styles.second}>Example run</span>}
        {first && <span className={styles.second}>First</span>}
      </td>
      <td className={styles.leaders}><span className={styles.cut}><LeadersCell row={row} /></span></td>
      <td className={styles.turns}>
        <span className={styles.figure}>{turns.figure}</span>
        {row.turns !== undefined && <span className={styles.unit}>{` ${row.turns === 1 ? 'turn' : 'turns'}`}</span>}
      </td>
      <td className={styles.date}>
        <time dateTime={Number.isFinite(row.createdAt) ? new Date(row.createdAt).toISOString() : undefined}>
          <span>{date.day}</span>
          <span className={styles.year}>{` ${date.year}`}</span>
          <span className={styles.time}>{` ${date.time}`}</span>
        </time>
      </td>
      <td className={styles.cost}>{costWords(row.costUSD)}</td>
      <td className={styles.outcome}>
        <span className={styles.outcomeWords}>{outcomeWords(row.outcome)}</span>
        <Trajectory points={row.trajectory} className={styles.trajectory} />
      </td>
    </tr>
  );
}

/** Each placeholder row's cells: the column and the bar's width. */
const PLACEHOLDER_CELLS: Array<[column: typeof COLUMNS[number], width: string]> = [
  ['Scenario', '8rem'], ['Leaders', '10rem'], ['Turns', '1.5rem'], ['Date', '7rem'], ['Cost', '3rem'], ['Outcome', '9rem'],
];

/** The Library's table of runs, or while its first rows load, the header over six outlined rows. */
export function RunTable(props: RunTableProps): JSX.Element {
  const { rows, onOpen, openKey = null, loading = false, restart = 0, caption, compact = false, label = 'Runs table', sort, onSort, firstKey = null } = props;
  const waiting = loading && rows.length === 0;
  const phase = useLoadingPhase(waiting, { key: 'tab:LibraryTab', reveal: 'library-runs', stallMs: 0, restart });
  const reveal = useReveal('library-runs', !waiting);
  if (waiting) {
    return (
      <PlaceholderFrame phase={phase} className={styles.wrapper} data-compact={compact ? 'true' : undefined} data-testid="library-table-placeholder">
        {/* Inert: the placeholder's header keys stand where the table's will, but take no focus while it loads. */}
        <table className={styles.table} inert>
          <TableHead sort={sort} onSort={onSort} />
          <tbody>
            {Array.from({ length: 6 }, (_, index) => (
              <tr key={index} className={`${styles.row} ${styles.placeholderRow}`} data-placeholder-box={`run-row-${index + 1}`}>
                {PLACEHOLDER_CELLS.map(([column, width]) => (
                  <td key={column} className={styles[column.toLowerCase()]}><PlaceholderLine width={width} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </PlaceholderFrame>
    );
  }
  return (
    <div className={[styles.wrapper, reveal].filter(Boolean).join(' ')} data-compact={compact ? 'true' : undefined}
      role="region" aria-label={label} tabIndex={0}>
      <table className={styles.table}>
        <caption className={styles.caption}>{caption}</caption>
        <TableHead sort={sort} onSort={onSort} />
        <tbody>
          {rows.map(row => <Row key={row.key} row={row} open={row.key === openKey} first={row.key === firstKey} onOpen={onOpen} />)}
        </tbody>
      </table>
    </div>
  );
}
