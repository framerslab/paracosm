/**
 * The Library's runs, one row a run, in one of two layouts:
 *
 * - `list` (the default view, beside an open run and on a phone): each run
 *   three lines, led by the run's own title (or its scenario when it has
 *   none) and its day; then the scenario and leaders; then its turns, cost
 *   and outcome. From 600 px the run's result line stands at the right of
 *   the second and third lines, with the word under it that says what it
 *   draws. A digital twin's run is led by its subject and its change, and
 *   its second line says it is a digital twin.
 * - `table` (the second view, for many runs): one line a run in seven
 *   columns (Scenario, Leaders, Turns, Date, Run time, Cost, Outcome), each
 *   header a key that sorts both ways, and a box before them that chooses
 *   the run for a comparison. A digital twin's row names its subject and its
 *   change under its leader, and has no box: it is compared with no run.
 *
 * A row is one target: pressing it, or Enter, opens the run; the arrow keys
 * move from row to row. Its scenario's name is a link to the run's own
 * address in the Library, so the row holds a real link at every width: a
 * plain press opens the run in place, as the row does, and a press with a
 * modifier key opens the address in a new tab. The row stays the one stop of
 * the Tab key, beside the table's choose box. While the first rows load,
 * rows of the same layout are drawn as outlines at their final height.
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
import { costFact, costWords, dateWords, DIGITAL_TWIN, leadersWords, ownTitle, resultName, resultWord, rowName, rowOutcome, runTimeWords, turnsWords, type LibraryRow } from './libraryRows.js';
import type { RunSortKey, RunSortOrder } from '../../../../server/services/run-groups.js';

/** How the rows are laid out: three lines a run, or one line a run in columns. */
export type RunTableLayout = 'list' | 'table';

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
  /** Three lines a run (`list`, the default) or one line a run in columns (`table`). */
  layout?: RunTableLayout;
  /** The region's name. */
  label?: string;
  /** The list's order: its column's header shows the arrow. */
  sort?: { by: RunSortKey; order: RunSortOrder };
  /** Sorts by a column: descending on the first press, ascending on the next. Absent: plain headers. */
  onSort?: (by: RunSortKey) => void;
  /** While a second run is picked to compare: the first run's key, whose row reads "First". */
  firstKey?: string | null;
  /** The table's runs chosen for a comparison, by key. */
  chosen?: readonly string[];
  /** Ticks or clears a run's box; without it the table draws no box. */
  onChoose?: (row: LibraryRow, on: boolean) => void;
}

/** The table's sorting columns, in their order, with the key each sorts by. */
const COLUMNS: Array<{ name: string; by: RunSortKey; className: string }> = [
  { name: 'Scenario', by: 'scenario', className: 'colScenario' },
  { name: 'Leaders', by: 'leaders', className: 'colLeaders' },
  { name: 'Turns', by: 'turns', className: 'colTurns' },
  { name: 'Date', by: 'date', className: 'colDate' },
  { name: 'Run time', by: 'runtime', className: 'colRuntime' },
  { name: 'Cost', by: 'cost', className: 'colCost' },
  { name: 'Outcome', by: 'outcome', className: 'colOutcome' },
];

function TableHead({ sort, onSort, layout }: { sort?: RunTableProps['sort']; onSort?: RunTableProps['onSort']; layout: RunTableLayout }) {
  const online = useOnline();
  if (layout === 'list') {
    // One column of runs: its name for a screen reader, never drawn; the list sorts from Sort by.
    return <thead><tr><th scope="col">Run</th></tr></thead>;
  }
  return (
    <thead>
      <tr>
        <th scope="col" className={styles.colChoose}><span className={styles.hidden}>Choose</span></th>
        {COLUMNS.map(({ name, by, className }) => {
          const sorted = sort?.by === by ? sort.order : null;
          return (
            <th key={name} scope="col" className={styles[className]}
              aria-sort={sorted === 'desc' ? 'descending' : sorted === 'asc' ? 'ascending' : onSort ? 'none' : undefined}>
              {onSort ? (
                <button type="button" className={styles.sortKey} data-sorted={sorted ?? undefined} disabled={!online}
                  aria-label={online ? undefined : offlineName(name, online)} onClick={() => onSort(by)}>
                  {name}
                  {sorted && <span className={styles.arrow} aria-hidden="true">{sorted === 'desc' ? '↓' : '↑'}</span>}
                </button>
              ) : name}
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

function LeadersWords({ row }: { row: LibraryRow }) {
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

/** The scenario's name as the row's link: a plain press opens the run in place, a press with a modifier key a new tab. */
function ScenarioLink({ row, className }: { row: LibraryRow; className?: string }) {
  return (
    <a className={[styles.scenarioName, className].filter(Boolean).join(' ')} data-cell="scenario" href={runHref(row)} tabIndex={-1} onClick={event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
        event.stopPropagation();
        return;
      }
      // A plain press opens the run in place: the row's own press does it.
      event.preventDefault();
    }}>{row.scenario}</a>
  );
}

interface RowProps {
  row: LibraryRow;
  open: boolean;
  first: boolean;
  onOpen: (row: LibraryRow) => void;
  layout: RunTableLayout;
  chosen: boolean;
  onChoose?: RunTableProps['onChoose'];
}

/** The box that chooses a run for a comparison: its cell is its target, and a press in it never opens the run. */
function ChooseBox({ row, chosen, onChoose }: { row: LibraryRow; chosen: boolean; onChoose: NonNullable<RunTableProps['onChoose']> }) {
  const online = useOnline();
  const date = dateWords(row.createdAt);
  return (
    <label className={styles.boxTarget} onClick={event => event.stopPropagation()}>
      <input type="checkbox" className={styles.box} checked={chosen} disabled={!online}
        aria-label={offlineName(`Choose ${row.scenario}, ${date.full}${date.time ? `, ${date.time}` : ''}, to compare`, online)}
        onChange={event => onChoose(row, event.target.checked)}
        // The row acts on Enter, Space and the arrows: the box keeps its own keys.
        onKeyDown={event => event.stopPropagation()} />
    </label>
  );
}

function Row({ row, open, first, onOpen, layout, chosen, onChoose }: RowProps) {
  const date = dateWords(row.createdAt);
  const turns = turnsWords(row.turns);
  const title = ownTitle(row);
  const outcome = rowOutcome(row);
  const dateTime = Number.isFinite(row.createdAt) ? new Date(row.createdAt).toISOString() : undefined;
  return (
    <tr
      className={styles.row}
      tabIndex={0}
      data-run-card
      data-run-id={row.openId}
      data-run-key={row.key}
      data-kind={row.kind}
      data-twin={row.twin ? 'true' : undefined}
      data-chosen={chosen ? 'true' : undefined}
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
      {layout === 'list' ? (
        <td className={styles.listCell}>
          <div className={styles.lineOne} data-line="1">
            {title ? <span className={styles.runTitle} data-cell="title">{title}</span> : <ScenarioLink row={row} className={styles.runTitle} />}
            <time className={styles.day} data-cell="date" dateTime={dateTime}>{date.day}</time>
          </div>
          <div className={styles.lineTwo} data-line="2">
            {first && <span className={styles.first}>{'First · '}</span>}
            {row.kind === 'example' && 'Example run · '}
            {row.twin && `${DIGITAL_TWIN} · `}
            {title && <><ScenarioLink row={row} />{' · '}</>}
            <span data-cell="leaders"><LeadersWords row={row} /></span>
          </div>
          <div className={styles.lineThree} data-line="3">
            <span data-cell="turns">{turns.words}</span>
            {' · '}
            <span data-cell="cost">{costFact(row.costUSD)}</span>
            {outcome && <>{' · '}<span className={styles.outcomeWords} data-cell="outcome">{outcome}</span></>}
          </div>
          {row.trajectory.length >= 2 && (
            <figure className={styles.result} data-cell="result">
              <Trajectory points={row.trajectory} width={96} height={24} label={resultName(row)} />
              {/* The line's name says the same to a screen reader, with whose colony it is. */}
              <figcaption aria-hidden="true">{resultWord(row)}</figcaption>
            </figure>
          )}
        </td>
      ) : (
        <>
          <td className={styles.choose} data-cell="choose" onClick={event => { if (onChoose) event.stopPropagation(); }}>
            {onChoose && !row.twin && <ChooseBox row={row} chosen={chosen} onChoose={onChoose} />}
          </td>
          <td className={styles.scenario} data-cell="scenario">
            <ScenarioLink row={row} className={styles.cut} />
            {row.kind === 'example' && <span className={styles.second}>Example run</span>}
            {row.twin && <span className={styles.second}>{DIGITAL_TWIN}</span>}
            {first && <span className={styles.second}>First</span>}
          </td>
          <td className={styles.leaders} data-cell="leaders">
            <span className={styles.cut} title={leadersWords(row)}><LeadersWords row={row} /></span>
            {row.twin && title && <span className={`${styles.second} ${styles.cut}`} data-cell="twin" title={title}>{title}</span>}
          </td>
          <td className={styles.turns} data-cell="turns">{turns.figure}</td>
          <td className={styles.date} data-cell="date">
            <time dateTime={dateTime}>
              <span>{date.day}</span>
              <span className={styles.year}>{` ${date.year}`}</span>
              <span className={styles.time}>{` ${date.time}`}</span>
            </time>
          </td>
          <td className={styles.runtime} data-cell="runtime">{runTimeWords(row.durationMs) ?? 'Not recorded'}</td>
          <td className={styles.cost} data-cell="cost">{costWords(row.costUSD)}</td>
          <td className={styles.outcome} data-cell="outcome"><span className={styles.cut} title={outcome || undefined}>{outcome || '–'}</span></td>
        </>
      )}
    </tr>
  );
}

/** The table's placeholder row: its eight cells and each bar's width. */
const PLACEHOLDER_CELLS: Array<[className: string, width: string]> = [
  ['choose', '1.25rem'], ['scenario', '8rem'], ['leaders', '10rem'], ['turns', '1.5rem'], ['date', '7rem'], ['runtime', '4rem'], ['cost', '3rem'], ['outcome', '9rem'],
];

/** The Library's runs, or while its first rows load, rows of the same layout drawn as outlines. */
export function RunTable(props: RunTableProps): JSX.Element {
  const { rows, onOpen, openKey = null, loading = false, restart = 0, caption, layout = 'list', label = 'Runs table', sort, onSort, firstKey = null, chosen = [], onChoose } = props;
  const waiting = loading && rows.length === 0;
  const phase = useLoadingPhase(waiting, { key: 'tab:LibraryTab', reveal: 'library-runs', stallMs: 0, restart });
  const reveal = useReveal('library-runs', !waiting);
  if (waiting) {
    return (
      <PlaceholderFrame phase={phase} className={styles.wrapper} data-layout={layout} data-testid="library-table-placeholder">
        {/* Inert: the placeholder's header keys stand where the table's will, but take no focus while it loads. */}
        <table className={styles.table} data-layout={layout} inert>
          <TableHead sort={sort} onSort={onSort} layout={layout} />
          <tbody>
            {Array.from({ length: 6 }, (_, index) => (
              <tr key={index} className={`${styles.row} ${styles.placeholderRow}`} data-placeholder-box={`run-row-${index + 1}`}>
                {layout === 'list' ? (
                  <td className={styles.listCell}>
                    <div className={styles.lineOne}><PlaceholderLine width="11rem" /></div>
                    <div className={styles.lineTwo}><PlaceholderLine width="14rem" /></div>
                    <div className={styles.lineThree}><PlaceholderLine width="12rem" /></div>
                  </td>
                ) : PLACEHOLDER_CELLS.map(([className, width]) => (
                  <td key={className} className={styles[className]}><PlaceholderLine width={width} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </PlaceholderFrame>
    );
  }
  const picked = new Set(chosen);
  return (
    <div className={[styles.wrapper, reveal].filter(Boolean).join(' ')} data-layout={layout}
      role="region" aria-label={label} tabIndex={0}>
      <table className={styles.table} data-layout={layout}>
        <caption className={styles.caption}>{caption}</caption>
        <TableHead sort={sort} onSort={onSort} layout={layout} />
        <tbody>
          {rows.map(row => (
            <Row key={row.key} row={row} open={row.key === openKey} first={row.key === firstKey} onOpen={onOpen}
              layout={layout} chosen={picked.has(row.key)} onChoose={layout === 'table' ? onChoose : undefined} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
