/**
 * Two runs side by side in the panel's place: each headed by its day and
 * outcome, its scenario and leaders, and each measure a row of one table
 * with the two runs as its columns. Either run may be an example. On a
 * phone one run shows at a time, behind a two-key switch naming them by
 * date, and under each figure the other run's figure in the quiet tone.
 * "Show the values" opens the two lines' points as rows under them.
 *
 * Swap changes the columns' sides; Close comparison returns to the first
 * run's panel. The two runs live in the address as `runId` and `with`.
 *
 * @module paracosm/dashboard/library/RunComparison
 */
import * as React from 'react';
import styles from './RunComparison.module.scss';
import { Trajectory } from './Trajectory.js';
import { LoadProblem } from '../shared/Loading.js';
import { UnreadWords } from './ColoniesPlaceholder.js';
import { useSavedRun } from './hooks/useSavedRun.js';
import type { GameState } from '../../hooks/useGameState';
import { costWords, dateWords, HIDE_VALUES, leadersWords, outcomeWords, pointWords, runTimeWords, SHOW_VALUES, turnsWords, type LibraryRow } from './libraryRows.js';

/**
 * Each colony at the run's last turn, in words: "Aria Chen: 37 of 53
 * alive; Dietrich Voss: 43 of 55 alive". Only the roster of each leader's
 * last turn is read (the turn numbered highest, the later roster of two
 * with one number, as the living grid orders them), so a long replay
 * costs one pass over its rosters and none over its cells before the last.
 */
export function lastTurnColonies(state: GameState): string {
  const words = state.actorIds.map(id => {
    const actor = state.actors[id];
    if (!actor) return null;
    const snapshots = actor.events.filter(event => event.type === 'systems_snapshot');
    let roster: Array<{ alive?: boolean }> | null = null;
    let lastTurn = -Infinity;
    for (let index = 0; index < actor.agentSnapshots.length; index++) {
      const agents: unknown = actor.agentSnapshots[index];
      if (!Array.isArray(agents)) continue;
      const turn = (snapshots[index]?.data?.turn as number | undefined) ?? index + 1;
      if (turn >= lastTurn) {
        lastTurn = turn;
        roster = agents as Array<{ alive?: boolean }>;
      }
    }
    if (roster === null) return null;
    return `${actor.leader?.name ?? id}: ${roster.filter(agent => agent.alive).length} of ${roster.length} alive`;
  }).filter(Boolean);
  return words.length > 0 ? words.join('; ') : 'Not recorded';
}

/** What a column shows for its colonies: the words, a wait, or a read that failed with its Try again. */
type Colonies = { words: string } | { waiting: true } | { failed: true; retry: () => void };

/** Each colony at the run's last turn, from its saved replay; a run with no saved replay records none. */
function useColonies(row: LibraryRow): Colonies {
  const saved = useSavedRun(row.sessionId ?? null);
  const words = React.useMemo(() => saved.state ? lastTurnColonies(saved.state) : null, [saved.state]);
  if (!row.sessionId) return { words: 'Not recorded' };
  if (words !== null) return { words };
  if (saved.error) return { failed: true, retry: saved.retry };
  return { waiting: true };
}

/** The words a column says when its run's file did not load. */
const FILE_FAILED = ['This run\'s file did not load.', 'The second run\'s file did not load.'] as const;

/**
 * The two keys of the phone's switch, each naming its run by date; two
 * runs of one day add the time, and two of one minute say which is first.
 */
export function switchNames(first: LibraryRow, second: LibraryRow): [string, string] {
  const day = (row: LibraryRow) => `${dateWords(row.createdAt).day} ${dateWords(row.createdAt).year}`;
  let names: [string, string] = [day(first), day(second)];
  if (names[0] === names[1]) names = [`${names[0]}, ${dateWords(first.createdAt).time}`, `${names[1]}, ${dateWords(second.createdAt).time}`];
  if (names[0] === names[1]) names = [`${names[0]}, first`, `${names[1]}, second`];
  return names;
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
  const switchId = React.useId();
  const tabRefs = [React.useRef<HTMLButtonElement>(null), React.useRef<HTMLButtonElement>(null)];
  const [shown, setShown] = React.useState(0);
  const [valuesShown, setValuesShown] = React.useState(false);
  React.useEffect(() => { headingRef.current?.focus(); }, [first.key, second.key]);
  const colonies = [useColonies(first), useColonies(second)];
  const runs = [first, second];
  const names = switchNames(first, second);
  const coloniesCell = (index: number): React.ReactNode => {
    const shownColonies = colonies[index];
    if ('words' in shownColonies) return shownColonies.words;
    if ('failed' in shownColonies) return <LoadProblem message={FILE_FAILED[index]} onRetry={shownColonies.retry} live={false} />;
    // The words' own room, as long as they will be, so the row keeps its height when they come.
    return (
      <>
        <span className="sr-only">Loading…</span>
        <UnreadWords>{runs[index].leaders.map(leader => `${leader.name}: 48 of 48 alive`).join('; ') || 'Not recorded'}</UnreadWords>
      </>
    );
  };
  // The switch's keys move with the arrow keys, Home and End, as a tab list's do.
  const onSwitchKey = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const next = event.key === 'ArrowRight' || event.key === 'ArrowLeft' ? 1 - shown
      : event.key === 'Home' ? 0 : event.key === 'End' ? 1 : null;
    if (next === null) return;
    event.preventDefault();
    setShown(next);
    tabRefs[next].current?.focus();
  };
  // A run of fewer than two points has no line, and no values to show.
  const drawn = (row: LibraryRow) => row.trajectory.length >= 2 ? row.trajectory : [];
  const lineCell = (row: LibraryRow): React.ReactNode => drawn(row).length > 0
    ? <Trajectory key={row.key} points={row.trajectory} width={120} height={32} /> : 'Not recorded';
  const points = Math.max(drawn(first).length, drawn(second).length);
  const point = (row: LibraryRow, index: number) => drawn(row)[index] === undefined ? 'No value' : pointWords(drawn(row)[index]!);
  const short = (row: LibraryRow) => `${row.scenario}, ${dateWords(row.createdAt).day}`;
  const measures: Array<{ name: string; values: [React.ReactNode, React.ReactNode]; key?: React.ReactNode }> = [
    { name: 'Scenario', values: [first.scenario, second.scenario] },
    { name: 'Date', values: [dateWords(first.createdAt).full, dateWords(second.createdAt).full] },
    { name: 'Leaders', values: [leadersWords(first), leadersWords(second)] },
    { name: 'Turns', values: [turnsWords(first.turns).figure, turnsWords(second.turns).figure] },
    { name: 'Cost', values: [costWords(first.costUSD), costWords(second.costUSD)] },
    { name: 'Run time', values: [runTimeWords(first.durationMs) ?? 'Not recorded', runTimeWords(second.durationMs) ?? 'Not recorded'] },
    { name: 'Outcome', values: [outcomeWords(first.outcome), outcomeWords(second.outcome)] },
    {
      name: 'Trajectory',
      values: [lineCell(first), lineCell(second)],
      key: points > 0 && (
        <button type="button" className={styles.valuesKey} aria-expanded={valuesShown} onClick={() => setValuesShown(value => !value)}>
          {valuesShown ? HIDE_VALUES : SHOW_VALUES}
        </button>
      ),
    },
    ...Array.from({ length: valuesShown ? points : 0 }, (_, index): { name: string; values: [string, string] } => (
      { name: `Point ${index + 1}`, values: [point(first, index), point(second, index)] })),
    { name: 'Colonies at the last turn', values: [coloniesCell(0), coloniesCell(1)] },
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
            <button key={row.key} ref={tabRefs[index]} id={`${switchId}-tab-${index}`} type="button" role="tab"
              aria-selected={shown === index} aria-controls={`${switchId}-panel`} tabIndex={shown === index ? 0 : -1}
              className={shown === index ? styles.on : styles.off}
              onClick={() => setShown(index)} onKeyDown={onSwitchKey}>{names[index]}</button>
          ))}
        </div>
      )}
      <div {...(phone ? { role: 'tabpanel', id: `${switchId}-panel`, 'aria-labelledby': `${switchId}-tab-${shown}` } : {})}>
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
              <th scope="row" aria-label={measure.name}>{measure.name}{measure.key}</th>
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
      </div>
    </section>
  );
}
