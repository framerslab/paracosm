/**
 * An example run open beside the Library's list: a region (never a dialog)
 * named by the run's title, with what the run was, how it came out, its
 * colonies as the Watch tab's living grids with their figures in words,
 * and one row of keys: Watch (the one filled key), Reports and Copy link.
 *
 * An example is a saved replay with no run file on this server, so it has
 * no Replay, Export or Delete. Its facts come from its row; its colonies
 * from the saved replay, read with the Watch tab's reducer.
 *
 * Close, and Escape, close it and return focus to its row. On a phone and
 * a tablet it takes the tab's width, with "Runs" as a back key.
 *
 * @module paracosm/dashboard/library/RunPanel
 */
import * as React from 'react';
import styles from './RunPanel.module.scss';
import { WatchGridPanels } from '../sim/WatchGridPanels';
import { buildVizSnapshots } from '../viz/useVizSnapshots';
import { LoadProblem, PlaceholderFrame, Placeholder, useLoadingPhase, useReveal } from '../shared/Loading.js';
import { useSavedRun } from './hooks/useSavedRun.js';
import { costWords, dateWords, leadersWords, outcomeWords, turnsWords, type LibraryRow } from './libraryRows.js';

/** What the panel says when the example's colonies did not load. */
export const EXAMPLE_FILE_FAILED = 'This run’s file did not load.';
/** What the panel says when the colonies are slow to load. */
export const EXAMPLE_FILE_STALLED = 'This run is taking longer than usual to load.';

/** A run time in minutes and seconds, in words: "4 min 9 s". */
function runTimeWords(ms: number | undefined): string | null {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return null;
  const seconds = Math.round(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}

/** A tab's address for a saved replay: `replay=<id>` on Watch or Reports. */
function replayHref(id: string, tab: 'sim' | 'reports'): string {
  const url = new URL(window.location.href);
  for (const key of [...url.searchParams.keys()]) url.searchParams.delete(key);
  url.searchParams.set('replay', id);
  url.searchParams.set('tab', tab);
  url.hash = '';
  return url.toString();
}

/** The run's own link in the Library: the list with this run open. */
function runLink(row: LibraryRow): string {
  const url = new URL(window.location.href);
  for (const key of [...url.searchParams.keys()]) url.searchParams.delete(key);
  url.searchParams.set('tab', 'library');
  url.searchParams.set('runId', row.key);
  url.hash = '';
  return url.toString();
}

/**
 * An example run's panel: its facts, its colonies from the saved replay,
 * and Watch, Reports and Copy link. `takeFocus` moves focus to its title
 * when it opens by a press; an example open on a first visit takes none.
 */
export function RunPanel({ row, title, fullWidth, onClose, takeFocus = false }: {
  row: LibraryRow;
  /** The run's title: its saved title, else its scenario and leaders. */
  title: string;
  /** True on a phone and a tablet: the run takes the tab's width and "Runs" goes back. */
  fullWidth: boolean;
  onClose: () => void;
  /** Focus the title as the panel opens. */
  takeFocus?: boolean;
}) {
  const titleId = React.useId();
  const saved = useSavedRun(row.sessionId ?? null);
  const waiting = saved.loading && !saved.state;
  const phase = useLoadingPhase(waiting, { key: 'library-run-panel', restart: saved.attempt });
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (takeFocus) headingRef.current?.focus();
  }, [takeFocus, row.key]);
  const reveal = useReveal('library-run-panel', Boolean(saved.state));
  const [copy, setCopy] = React.useState<'idle' | 'copied' | 'refused'>('idle');
  React.useEffect(() => setCopy('idle'), [row.key]);

  const date = dateWords(row.createdAt);
  const facts = [
    row.scenario,
    row.leaderCount >= 3 ? leadersWords(row) : row.leaders.map(leader => leader.name).join(' and '),
    turnsWords(row.turns).words,
    `${date.day} ${date.year}`,
    costWords(row.costUSD),
    runTimeWords(row.durationMs) ? `${runTimeWords(row.durationMs)} run time` : null,
  ].filter(Boolean) as string[];

  // Each colony's figures in words, from its last snapshot.
  const colonies = React.useMemo(() => {
    if (!saved.state) return [];
    const snapshots = buildVizSnapshots(saved.state);
    return saved.state.actorIds.map(id => {
      const last = snapshots[id]?.at(-1);
      if (!last) return null;
      const alive = last.cells.filter(cell => cell.alive).length;
      return { name: saved.state!.actors[id]?.leader?.name ?? id, turn: last.turn, alive, people: last.cells.length };
    }).filter((colony): colony is NonNullable<typeof colony> => colony !== null);
  }, [saved.state]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(runLink(row));
      setCopy('copied');
    } catch {
      setCopy('refused');
    }
  };

  return (
    <section className={styles.panel} role="region" aria-labelledby={titleId} data-full-width={fullWidth ? 'true' : undefined}
      data-testid="library-run-panel"
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}>
      <div className={styles.head}>
        {fullWidth && <button type="button" className={styles.back} onClick={onClose}>
          <span aria-hidden="true">‹</span> Runs
        </button>}
        <h3 id={titleId} className={styles.title} tabIndex={-1} ref={headingRef}>{title}</h3>
        {!fullWidth && <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <span aria-hidden="true">×</span>
        </button>}
      </div>
      <p className={styles.facts}>{facts.join(' · ')}</p>
      <p className={styles.outcome}>{outcomeWords(row.outcome)}</p>
      <div className={styles.keys}>
        {row.sessionId && <a className={styles.primary} href={replayHref(row.sessionId, 'sim')}>Watch</a>}
        {row.sessionId && <a className={styles.key} href={replayHref(row.sessionId, 'reports')}>Reports</a>}
        <button type="button" className={styles.key} onClick={() => void copyLink()}>Copy link</button>
      </div>
      <div role="status" className={styles.status}>
        {copy === 'copied' && 'Link copied.'}
        {copy === 'refused' && <>
          <label className={styles.linkField}>
            <span>Copy it from here.</span>
            <input readOnly value={runLink(row)} onFocus={event => event.currentTarget.select()} />
          </label>
        </>}
      </div>
      <div className={styles.grids}>
        {saved.error || (waiting && phase === 'stalled') ? (
          <LoadProblem message={saved.error ? EXAMPLE_FILE_FAILED : EXAMPLE_FILE_STALLED} onRetry={saved.retry} />
        ) : waiting ? (
          <PlaceholderFrame phase={phase} className={styles.gridsPlaceholder} data-testid="library-run-panel-placeholder">
            <Placeholder box="run-panel-grids" fill />
          </PlaceholderFrame>
        ) : saved.state ? (
          <div className={reveal}>
            <WatchGridPanels state={saved.state} final layout="report" />
            <ul className={styles.colonies} aria-label="Colonies at the last turn">
              {colonies.map(colony => (
                <li key={colony.name}>{`${colony.name}’s colony at turn ${colony.turn}: ${colony.alive} of ${colony.people} alive`}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
