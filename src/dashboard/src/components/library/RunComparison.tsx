/**
 * Two runs side by side in the panel's place: each headed by its day and
 * outcome, its scenario and leaders, and each measure a row of one table
 * with the two runs as its columns. Either run may be an example. On a
 * phone one run shows at a time, behind a two-key switch naming them by
 * date, and under each figure the other run's figure in the quiet tone.
 *
 * Swap changes the columns' sides; Close comparison returns to the first
 * run's panel. The two runs live in the address as `runId` and `with`.
 *
 * @module paracosm/dashboard/library/RunComparison
 */
import * as React from 'react';
import styles from './RunComparison.module.scss';
import { Trajectory } from './Trajectory.js';
import { buildVizSnapshots } from '../viz/useVizSnapshots';
import { useSavedRun } from './hooks/useSavedRun.js';
import { costWords, dateWords, leadersWords, outcomeWords, turnsWords, type LibraryRow } from './libraryRows.js';

/** A run time in words. */
function runTime(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return 'Not recorded';
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

/** Each colony at the run's last turn, in words, from its saved replay. */
function useColonies(row: LibraryRow): string | null {
  const saved = useSavedRun(row.sessionId ?? null);
  return React.useMemo(() => {
    if (!saved.state) return row.sessionId ? null : 'Not recorded';
    const snapshots = buildVizSnapshots(saved.state);
    const words = saved.state.actorIds.map(id => {
      const last = snapshots[id]?.at(-1);
      if (!last) return null;
      return `${saved.state!.actors[id]?.leader?.name ?? id}: ${last.cells.filter(cell => cell.alive).length} of ${last.cells.length} alive`;
    }).filter(Boolean);
    return words.length > 0 ? words.join('; ') : 'Not recorded';
  }, [saved.state, row.sessionId]);
}

/** A run's head: its day and outcome, then its scenario and leaders. */
function head(row: LibraryRow): { first: string; second: string } {
  const date = dateWords(row.createdAt);
  return {
    first: `${date.day} ${date.year}, ${outcomeWords(row.outcome)}`,
    second: `${row.scenario}, ${leadersWords(row)}`,
  };
}

export function RunComparison({ first, second, phone, onSwap, onClose }: {
  first: LibraryRow;
  second: LibraryRow;
  phone: boolean;
  onSwap: () => void;
  onClose: () => void;
}) {
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const titleId = React.useId();
  const [shown, setShown] = React.useState(0);
  React.useEffect(() => { headingRef.current?.focus(); }, [first.key, second.key]);
  const coloniesA = useColonies(first);
  const coloniesB = useColonies(second);
  const runs = [first, second];
  const short = (row: LibraryRow) => `${row.scenario}, ${dateWords(row.createdAt).day}`;
  const measures: Array<{ name: string; values: [React.ReactNode, React.ReactNode] }> = [
    { name: 'Scenario', values: [first.scenario, second.scenario] },
    { name: 'Date', values: [dateWords(first.createdAt).full, dateWords(second.createdAt).full] },
    { name: 'Leaders', values: [leadersWords(first), leadersWords(second)] },
    { name: 'Turns', values: [turnsWords(first.turns).figure, turnsWords(second.turns).figure] },
    { name: 'Cost', values: [costWords(first.costUSD), costWords(second.costUSD)] },
    { name: 'Run time', values: [runTime(first.durationMs), runTime(second.durationMs)] },
    { name: 'Outcome', values: [outcomeWords(first.outcome), outcomeWords(second.outcome)] },
    { name: 'Trajectory', values: [<Trajectory key="a" points={first.trajectory} width={120} height={32} />, <Trajectory key="b" points={second.trajectory} width={120} height={32} />] },
    { name: 'Colonies at the last turn', values: [coloniesA ?? '…', coloniesB ?? '…'] },
  ];
  return (
    <section className={styles.comparison} role="region" aria-labelledby={titleId} data-testid="library-comparison"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}>
      <div className={styles.head}>
        <h3 id={titleId} ref={headingRef} tabIndex={-1} className={styles.title}>{`${short(first)}, beside ${short(second)}`}</h3>
        <div className={styles.keys}>
          <button type="button" className={styles.key} onClick={onSwap}>Swap</button>
          <button type="button" className={styles.key} onClick={onClose}>Close comparison</button>
        </div>
      </div>
      {phone && (
        <div role="tablist" aria-label="Runs compared" className={styles.switch}>
          {runs.map((row, index) => (
            <button key={row.key} type="button" role="tab" aria-selected={shown === index} className={shown === index ? styles.on : styles.off}
              onClick={() => setShown(index)}>{`${dateWords(row.createdAt).day} ${dateWords(row.createdAt).year}`}</button>
          ))}
        </div>
      )}
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col"><span className={styles.hidden}>Measure</span></th>
            {runs.map((row, index) => (!phone || shown === index) && (
              <th key={row.key} scope="col">
                <span className={styles.headFirst}>{head(row).first}</span>
                <span className={styles.headSecond}>{head(row).second}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {measures.map(measure => (
            <tr key={measure.name}>
              <th scope="row">{measure.name}</th>
              {phone ? (
                <td>
                  <span>{measure.values[shown]}</span>
                  {typeof measure.values[1 - shown] === 'string' && (
                    <span className={styles.other}>{measure.values[1 - shown]}</span>
                  )}
                </td>
              ) : measure.values.map((value, index) => <td key={index}>{value}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
