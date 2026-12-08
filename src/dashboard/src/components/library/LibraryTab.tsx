/**
 * Library tab top-level.
 *
 * One table of the visitor's runs, one row a run, whichever store keeps
 * it: their run records (GET /api/v1/runs?group=run), the saved replays
 * no record holds (GET /sessions), and the runs this browser keeps that
 * the server does not (its ring, joined to the rest by the run's launch
 * key). The last two stand in groups of their own at the head of the
 * first page; the server's pages and the four figures count its own runs.
 *
 * A visitor with no run of their own (a first visit) sees the server's
 * example runs as rows of the same table, with one sentence on how their
 * own runs get here, and from desktop width the first example open beside
 * them; no figure, search, filter or view switch is drawn until their
 * first run.
 *
 * A run opens in a panel beside the list (RunPanel.tsx), never a dialog;
 * on a phone and a tablet it takes the tab's width. The view, every filter
 * and the open run roundtrip through query params, so any view is a link.
 *
 * @module paracosm/dashboard/library/LibraryTab
 */
import * as React from 'react';
import styles from './LibraryTab.module.scss';
import { useRunsList } from './hooks/useRunsList.js';
import { useRunGroups } from './hooks/useRunGroups.js';
import { useExampleRuns } from './hooks/useExampleRuns.js';
import { useScenarioNames } from './hooks/useScenarioNames.js';
import { useHeldKeys } from './hooks/useHeldKeys.js';
import { useKeyboardNav } from './hooks/useKeyboardNav.js';
import { SearchBar } from './SearchBar.js';
import { FilterChips } from './FilterChips.js';
import { HeroStatsStrip } from './HeroStatsStrip.js';
import { RunGallery } from './RunGallery.js';
import { RunTable } from './RunTable.js';
import { RunPanel } from './RunPanel.js';
import { CompareModal } from '../compare/CompareModal.js';
import { EmptyState } from './EmptyState.js';
import { browserRow, exampleRow, ownRow, rowMatches, savedRow, type LibraryRow } from './libraryRows.js';
import { useDashboardNavigation } from '../../App';
import { createDashboardTabHref } from '../../tab-routing';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { useSessions } from '../../hooks/useSessions';
import type { LocalHistoryEntry } from '../../hooks/useLocalHistory.helpers';
import { LoadProblem, useLoadingPhase } from '../shared/Loading.js';
import { sendEvent } from '../../analytics/send';

/** What the Library says when its runs did not load, or are slow to. */
export const RUNS_FAILED = 'Your runs did not load.';
export const RUNS_STALLED = 'The runs are taking longer than usual.';
/** What a first visit says when the example runs did not load. */
export const EXAMPLES_FAILED = 'The example runs did not load.';
export const EXAMPLES_STALLED = 'The example runs are taking longer than usual.';
/** The foot of the list: where runs are kept, and the link that says more. */
export const KEPT_FOOT = 'Runs are kept for this browser. If you clear its data or use another browser, they are not listed here. Export a run to keep it as a file.';
export const WHERE_RUNS_ARE_KEPT = 'Where runs are kept';
/** The docs page on where runs are kept. */
const WHERE_RUNS_ARE_KEPT_HREF = 'https://github.com/framerslab/paracosm/blob/master/docs/FAQ.md#where-are-my-runs-kept';
/** The address prefix of an open example run. */
const EXAMPLE_PREFIX = 'example:';

/** The browser's kept runs and what the Library does with them (App.tsx). */
export interface SavedRunsProps {
  history: LocalHistoryEntry[];
  /** Puts a kept run on the Watch tab. */
  onRestore: (entry: LocalHistoryEntry) => void;
  /** Saves a kept run as a run file. */
  onExport?: (entry: LocalHistoryEntry) => void;
  /** Empties the browser's ring (Clear local data); the Library itself offers no Clear. */
  onClear?: () => void;
  /** A run is on screen: Watch asks before a kept run replaces it. */
  runOpen: boolean;
  /** A run is running: its live events would join a kept run's, so Watch waits. */
  runLive?: boolean;
}

/** True the first time the Library is drawn on a page the address opened on it. */
let openedByLink = (() => {
  try {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return new URL(entry?.name ?? window.location.href).searchParams.get('tab') === 'library';
  } catch {
    return false;
  }
})();

/** A row's kind as the Library's events name it. */
function eventKind(row: LibraryRow): 'own' | 'example' | 'browser' {
  return row.kind === 'example' ? 'example' : row.kind === 'browser' ? 'browser' : 'own';
}

/** Whether the tab is wide enough to show a run beside the list. */
function useWide(): boolean {
  return useMediaQuery('(min-width: 1100px)');
}

/** Browses the visitor's runs, or on a first visit the server's example runs. */
export function LibraryTab({ savedRuns }: { savedRuns?: SavedRunsProps } = {}): JSX.Element {
  const searchRef = React.useRef<HTMLInputElement>(null);
  const wide = useWide();
  const [view, setView] = React.useState<'gallery' | 'table'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'gallery' ? 'gallery' : 'table';
  });
  const gallery = view === 'gallery';
  const { filters, setFilters, runs, total, hasMore, loading, error, refetch, version } = useRunsList(gallery);
  const groups = useRunGroups(filters, version);
  const names = useScenarioNames();
  const sessions = useSessions();
  const filtersActive = Boolean(filters.q || filters.mode || filters.scenarioId || filters.actorConfigHash);

  // The runs this browser keeps: those the server holds too are rows of the
  // server's list (joined by the launch key); a copy of a replay is the
  // replay's own; the rest stand in their own group.
  const history = React.useMemo(() => savedRuns?.history ?? [], [savedRuns?.history]);
  const launchKeys = React.useMemo(() => history.map(entry => entry.runKey).filter((key): key is string => Boolean(key)), [history]);
  const held = useHeldKeys(launchKeys, version);
  const browserRows = React.useMemo(() => held.held === null ? [] : history
    .filter(entry => !entry.replayId && !(entry.runKey && held.held!.has(entry.runKey)))
    .map(entry => browserRow(entry, names)), [history, held.held, names]);
  // Saved replays of the visitor's that no run record holds.
  const savedRows = React.useMemo(() => sessions.sessions
    .filter(meta => !meta.pinned && meta.recorded === false)
    .map(meta => savedRow(meta, names)), [sessions.sessions, names]);
  // The head groups follow the search and the scenario, in the browser.
  const filterHead = React.useCallback((rows: LibraryRow[]) => rows.filter(row => {
    if (filters.mode || filters.actorConfigHash) return false;
    if (!rowMatches(row, filters.q)) return false;
    if (!filters.scenarioId) return true;
    return row.scenario.toLowerCase() === (names.get(filters.scenarioId) ?? filters.scenarioId).toLowerCase();
  }), [filters, names]);
  const page = Math.floor((filters.offset ?? 0) / (filters.limit ?? 24)) + 1;
  const headBrowser = page === 1 ? filterHead(browserRows) : [];
  const headSaved = page === 1 ? filterHead(savedRows) : [];

  // A first visit: the server holds no run of this visitor's at all, and
  // neither does this browser.
  const sessionsKnown = sessions.status !== 'loading';
  const firstVisit = groups.answer !== null && groups.answer.total === 0 && !filtersActive && !groups.error
    && sessionsKnown && held.held !== null && browserRows.length === 0 && savedRows.length === 0;
  const examples = useExampleRuns(firstVisit);

  // A read that fails, or still waits after the stall time, gives way to a
  // status line and Retry; a filter or page read counts as much as the first
  // one, so runs from the earlier result never hide a read that hangs.
  // One Retry reads the runs and the totals again, whichever of them failed.
  const [totalsAttempt, setTotalsAttempt] = React.useState(0);
  const listRead = `${totalsAttempt}:${JSON.stringify(filters)}:${view}`;
  const listLoading = gallery ? loading || groups.loading : groups.loading;
  const listError = gallery ? error ?? groups.error : groups.error;
  const listPhase = useLoadingPhase(listLoading, { key: 'tab:LibraryTab', reveal: 'library-list', restart: listRead });
  const retryLibrary = React.useCallback(() => {
    refetch();
    setTotalsAttempt(value => value + 1);
  }, [refetch]);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (view === 'gallery') url.searchParams.set('view', 'gallery');
    else url.searchParams.delete('view');
    window.history.replaceState({}, '', url.toString());
  }, [view]);

  const [selectedKey, setSelectedKey] = React.useState<string | null>(() => new URLSearchParams(window.location.search).get('runId'));
  // On a first visit at desktop width the first example stands open until
  // the visitor closes it; after that the list stands alone until a row is
  // opened.
  const [examplesClosed, setExamplesClosed] = React.useState(false);
  const closeRun = React.useCallback(() => {
    setSelectedKey(current => {
      if (current === null || current.startsWith(EXAMPLE_PREFIX)) setExamplesClosed(true);
      if (current) {
        const key = current;
        // Focus goes back to the run's row.
        requestAnimationFrame(() => document.querySelector<HTMLElement>(`tr[data-run-key="${CSS.escape(key)}"]`)?.focus());
      }
      return null;
    });
  }, []);

  // A bundle's comparison opens over the Library until it moves into the
  // run's panel (build step 9). Its id lives in the address.
  const [compareBundleId, setCompareBundleId] = React.useState<string | null>(() => new URLSearchParams(window.location.search).get('bundleId'));

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedKey) url.searchParams.set('runId', selectedKey);
    else url.searchParams.delete('runId');
    window.history.replaceState({}, '', url.toString());
  }, [selectedKey]);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (compareBundleId) url.searchParams.set('bundleId', compareBundleId);
    else url.searchParams.delete('bundleId');
    window.history.replaceState({}, '', url.toString());
  }, [compareBundleId]);

  const scenarioOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const run of groups.answer?.runs ?? []) map.set(run.scenarioId, run.scenarioId);
    runs.forEach(r => map.set(r.scenarioId, r.scenarioId));
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [runs, groups.answer]);

  const leaderOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    runs.forEach(r => {
      if (r.actorConfigHash) {
        const label = r.actorName ? `${r.actorName} (${r.actorConfigHash.slice(0, 12)})` : r.actorConfigHash.slice(0, 16);
        map.set(r.actorConfigHash, label);
      }
    });
    return [...map.entries()].map(([hash, label]) => ({ hash, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [runs]);

  useKeyboardNav({
    enabled: true,
    cardSelector: '[data-run-card]',
    searchInputRef: searchRef,
    onOpenFocused: (el) => {
      const key = el.getAttribute('data-run-key') ?? el.getAttribute('data-run-id');
      if (key) setSelectedKey(key);
    },
    onClose: closeRun,
  });

  const ownRows = React.useMemo(() => (groups.answer?.runs ?? []).map(run => ownRow(run, names)), [groups.answer, names]);
  const openRow = React.useCallback((row: LibraryRow) => {
    sendEvent('library_run_open', { kind: eventKind(row), from: 'table' });
    setSelectedKey(row.key);
  }, []);
  // The tab drawn: by a tab press, or by an address that opens on it.
  React.useEffect(() => {
    sendEvent('library_view', { from: openedByLink ? 'link' : 'tab' });
    openedByLink = false;
  }, []);

  // The open run: a row of the list, or an own run named by its key or by
  // one of its leader records (an old link), read from the server.
  const exampleRows = React.useMemo(() => (examples.examples ?? []).map(example => exampleRow(example, names)), [examples.examples, names]);
  const knownRows = [...browserRows, ...savedRows, ...ownRows, ...exampleRows];
  const selected: LibraryRow | null = selectedKey === null ? null
    : knownRows.find(row => row.key === selectedKey || row.runIds?.includes(selectedKey)) ?? (
      /^(example|saved|browser):/.test(selectedKey) ? null : {
        key: selectedKey, kind: 'own', scenario: 'Run', leaders: [], leaderCount: 1, createdAt: Number.NaN,
        outcome: { kind: 'none' }, trajectory: [], openId: selectedKey, runIds: [selectedKey],
      });
  const keptCopyOf = (row: LibraryRow): LocalHistoryEntry | undefined => row.kind === 'browser'
    ? history.find(entry => entry.id === row.entryId)
    : row.launchKey ? history.find(entry => entry.runKey === row.launchKey) : undefined;
  const titleOf = (row: LibraryRow) => row.title
    || examples.examples?.find(example => `${EXAMPLE_PREFIX}${example.id}` === row.key)?.title
    || `${row.scenario}${row.leaders.length > 0 ? `, ${row.leaders.map(leader => leader.name).join(' and ')}` : ''}`;
  const panelFor = (row: LibraryRow, fullWidth: boolean) => (
    <RunPanel
      key={row.key}
      row={row}
      title={titleOf(row)}
      fullWidth={fullWidth}
      onClose={closeRun}
      keptCopy={keptCopyOf(row)}
      onWatchCopy={savedRuns?.onRestore}
      onExportCopy={savedRuns?.onExport}
      runLive={savedRuns?.runLive}
      runOpen={savedRuns?.runOpen}
      initialRunId={selectedKey ?? undefined}
      takeFocus={selectedKey !== null}
    />
  );
  const fullWidth = selected !== null && !wide;
  const linkOpen = React.useRef(new URLSearchParams(window.location.search).get('runId'));
  React.useEffect(() => {
    if (!selected || linkOpen.current === null || selected.key !== linkOpen.current && !selected.runIds?.includes(linkOpen.current)) return;
    linkOpen.current = null;
    sendEvent('library_run_open', { kind: eventKind(selected), from: 'link' });
  }, [selected]);

  return (
    <div className={styles.tab}>
      <header className={styles.header}>
        {/* h2: the page's h1 is the sr-only "Paracosm — Library" heading App.tsx renders for the tab. */}
        <h2 className={styles.title}>Library</h2>
        {/* The four figures: on the title row from desktop width, a row of their own under it below. */}
        {!firstVisit && (
          <div className={styles.figures}>
            <HeroStatsStrip
              filters={{ mode: filters.mode, scenario: filters.scenarioId, leader: filters.actorConfigHash, q: filters.q }}
              refreshKey={totalsAttempt}
              onRetry={retryLibrary}
            />
          </div>
        )}
        {!firstVisit && (
          <div className={styles.viewToggle} role="group" aria-label="View">
            <button type="button" className={view === 'table' ? styles.viewActive : styles.viewBtn}
              onClick={() => setView('table')} aria-pressed={view === 'table'}>Table</button>
            <button type="button" className={view === 'gallery' ? styles.viewActive : styles.viewBtn}
              onClick={() => setView('gallery')} aria-pressed={view === 'gallery'}>Gallery</button>
          </div>
        )}
      </header>

      {firstVisit ? (
        <FirstVisit
          examples={examples}
          rows={exampleRows}
          selectedKey={selectedKey?.startsWith(EXAMPLE_PREFIX) ? selectedKey : null}
          closed={examplesClosed}
          onOpen={openRow}
          panelFor={panelFor}
        />
      ) : (
        <div className={styles.split} data-open={selected ? 'true' : undefined}>
          {!fullWidth && (
            <div className={styles.listColumn}>
              <SearchBar
                value={filters.q ?? ''}
                onChange={(q) => setFilters({ ...filters, q: q || undefined, offset: 0 })}
                inputRef={searchRef}
              />
              <FilterChips
                filters={filters}
                onChange={setFilters}
                scenarioOptions={scenarioOptions}
                leaderOptions={leaderOptions}
              />

              {headBrowser.length > 0 && (
                <div className={styles.group}>
                  <p className={styles.groupLine}>{`Kept in this browser only, ${headBrowser.length.toLocaleString()}`}</p>
                  {held.failed && <p className={styles.note}>{'Kept in this browser. The server’s list did not load.'}</p>}
                  <RunTable rows={headBrowser} caption={`Kept in this browser only, ${headBrowser.length}`} label="Kept in this browser only"
                    openKey={selected?.key ?? null} compact={Boolean(selected)} onOpen={openRow} />
                </div>
              )}
              {headSaved.length > 0 && (
                <div className={styles.group}>
                  <p className={styles.groupLine}>{`Saved replays, ${headSaved.length.toLocaleString()}`}</p>
                  <RunTable rows={headSaved} caption={`Saved replays, ${headSaved.length}`} label="Saved replays"
                    openKey={selected?.key ?? null} compact={Boolean(selected)} onOpen={openRow} />
                </div>
              )}

              {listError || listPhase === 'stalled' ? (
                <LoadProblem className={styles.error} message={listError ? RUNS_FAILED : RUNS_STALLED} onRetry={retryLibrary} />
              ) : !listLoading && (gallery ? runs.length === 0 : ownRows.length === 0) ? (
                filtersActive || (headBrowser.length === 0 && headSaved.length === 0)
                  ? <EmptyState filtersActive={filtersActive} onClearFilters={() => setFilters({ limit: filters.limit, offset: 0 })} />
                  : null
              ) : gallery ? (
                <RunGallery
                  runs={runs}
                  total={total}
                  hasMore={hasMore}
                  loading={loading}
                  onOpen={(runId) => { sendEvent('library_run_open', { kind: 'own', from: 'gallery' }); setSelectedKey(runId); }}
                  onReplay={(runId) => { sendEvent('library_run_open', { kind: 'own', from: 'gallery' }); setSelectedKey(runId); }}
                  onOpenBundle={(bundleId) => setCompareBundleId(bundleId)}
                  currentOffset={filters.offset ?? 0}
                  pageSize={filters.limit ?? 24}
                  onPageChange={(offset) => setFilters({ ...filters, offset })}
                  restart={listRead}
                />
              ) : (
                <RunTable
                  rows={ownRows}
                  loading={groups.loading}
                  restart={listRead}
                  caption={`Your runs, ${(groups.answer?.total ?? 0).toLocaleString()}`}
                  openKey={selected?.key ?? null}
                  compact={Boolean(selected)}
                  onOpen={openRow}
                />
              )}

              <p className={styles.foot} role="note">
                {KEPT_FOOT}{' '}
                <a className={styles.link} href={WHERE_RUNS_ARE_KEPT_HREF} target="_blank" rel="noreferrer">{WHERE_RUNS_ARE_KEPT}</a>
              </p>
            </div>
          )}
          {selected && panelFor(selected, fullWidth)}
        </div>
      )}

      {/* A bundle's comparison opens over the Library until build step 9 moves it into the run's panel. */}
      {compareBundleId && (
        <CompareModal
          bundleId={compareBundleId}
          open
          onClose={() => setCompareBundleId(null)}
        />
      )}
    </div>
  );
}

/**
 * A first visit: the sentence on how a visitor's own runs get here, the
 * server's example runs as rows, and from desktop width the first example
 * (or the one opened) open beside them. On a phone and a tablet nothing is
 * open until a row is pressed, and then the run takes the tab's width.
 */
function FirstVisit({ examples, rows, selectedKey, closed, onOpen, panelFor }: {
  examples: ReturnType<typeof useExampleRuns>;
  rows: LibraryRow[];
  selectedKey: string | null;
  closed: boolean;
  onOpen: (row: LibraryRow) => void;
  panelFor: (row: LibraryRow, fullWidth: boolean) => JSX.Element;
}) {
  const navigate = useDashboardNavigation();
  const wide = useWide();
  const openKey = selectedKey ?? (wide && !closed ? rows[0]?.key ?? null : null);
  const open = rows.find(row => row.key === openKey) ?? null;
  const fullWidth = Boolean(open) && !wide;
  const runTabHref = createDashboardTabHref(window.location.href, 'quickstart');
  const none = examples.examples !== null && rows.length === 0;
  // A read of the examples that waits past the stall time gives way to Retry.
  const examplesPhase = useLoadingPhase(examples.examples === null && !examples.error, { key: 'library-examples', restart: examples.attempt });

  return (
    <div className={styles.split} data-open={open ? 'true' : undefined}>
      {!fullWidth && (
        <div className={styles.listColumn}>
          <p className={styles.sentence} data-text="body">
            Runs you start on the{' '}
            <a href={runTabHref} className={styles.link} onClick={event => {
              if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              navigate('quickstart');
            }}>Run tab</a>{' '}are kept here.{rows.length > 0 ? ' Open one of these to see what a finished run looks like.' : ''}
          </p>
          {examples.error || examplesPhase === 'stalled' ? (
            <LoadProblem className={styles.error} message={examples.error ? EXAMPLES_FAILED : EXAMPLES_STALLED} onRetry={examples.retry} />
          ) : none ? (
            <p className={styles.none}>No example run is stored on this server.</p>
          ) : (
            <RunTable
              rows={rows}
              loading={examples.examples === null}
              restart={`examples:${examples.attempt}`}
              caption={`Example runs, ${rows.length.toLocaleString()}`}
              label="Example runs"
              openKey={open?.key ?? null}
              compact={Boolean(open)}
              onOpen={onOpen}
            />
          )}
        </div>
      )}
      {open && panelFor(open, fullWidth)}
    </div>
  );
}
