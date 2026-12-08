/**
 * Library tab top-level.
 *
 * A visitor with runs sees them as a table, one row a run (the default
 * view), with the gallery as the second view. A visitor with no run of
 * their own (a first visit) sees the server's example runs as rows of the
 * same table, with one sentence on how their own runs get here, and on
 * desktop the first example open beside them; no figure, search, filter
 * or view switch is drawn until their first run.
 *
 * URL-backed state: the view, every filter and the open run roundtrip
 * through query params so any view is a shareable link. An open example
 * is `runId=example:<session id>`.
 *
 * @module paracosm/dashboard/library/LibraryTab
 */
import * as React from 'react';
import styles from './LibraryTab.module.scss';
import { useRunsList } from './hooks/useRunsList.js';
import { useRunGroups } from './hooks/useRunGroups.js';
import { useExampleRuns } from './hooks/useExampleRuns.js';
import { useScenarioNames } from './hooks/useScenarioNames.js';
import { useRecentlyViewed } from './hooks/useRecentlyViewed.js';
import { useKeyboardNav } from './hooks/useKeyboardNav.js';
import { SearchBar } from './SearchBar.js';
import { FilterChips } from './FilterChips.js';
import { HeroStatsStrip } from './HeroStatsStrip.js';
import { RecentlyViewedStrip } from './RecentlyViewedStrip.js';
import { RunGallery } from './RunGallery.js';
import { RunTable } from './RunTable.js';
import { RunPanel } from './RunPanel.js';
import { RunDetailDrawer } from './RunDetailDrawer.js';
import { CompareModal } from '../compare/CompareModal.js';
import { EmptyState } from './EmptyState.js';
import { exampleRow, ownRow, type LibraryRow } from './libraryRows.js';
import { useDashboardNavigation } from '../../App';
import { createDashboardTabHref } from '../../tab-routing';
import { useMediaQuery } from '../viz/grid/useMediaQuery';

import { SavedRuns, type SavedRunsProps } from './SavedRuns.js';
import { LoadProblem, useLoadingPhase } from '../shared/Loading.js';

/** What the Library says when its runs did not load, or are slow to. */
export const RUNS_FAILED = 'Your runs did not load.';
export const RUNS_STALLED = 'The runs are taking longer than usual.';
/** What a first visit says when the example runs did not load. */
export const EXAMPLES_FAILED = 'The example runs did not load.';
export const EXAMPLES_STALLED = 'The example runs are taking longer than usual.';
/** The address prefix of an open example run. */
const EXAMPLE_PREFIX = 'example:';

/** Browses the visitor's runs, or on a first visit the server's example runs. */
export function LibraryTab({ savedRuns }: { savedRuns?: SavedRunsProps } = {}): JSX.Element {
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [view, setView] = React.useState<'gallery' | 'table'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('view') === 'gallery' ? 'gallery' : 'table';
  });
  const gallery = view === 'gallery';
  const { filters, setFilters, runs, total, hasMore, loading, error, refetch, version } = useRunsList(gallery);
  const groups = useRunGroups(filters, version);
  const names = useScenarioNames();
  const filtersActive = Boolean(filters.q || filters.mode || filters.scenarioId || filters.actorConfigHash);
  // A first visit: the server holds no run of this visitor's at all.
  const firstVisit = groups.answer !== null && groups.answer.total === 0 && !filtersActive && !groups.error;
  const examples = useExampleRuns(firstVisit);

  // A read that fails, or still waits after the stall time, gives way to a
  // status line and Retry; a filter or page read counts as much as the first
  // one, so runs from the earlier result never hide a read that hangs.
  // One Retry reads the runs and the totals again, whichever of them failed.
  const [totalsAttempt, setTotalsAttempt] = React.useState(0);
  // The stall clock starts over for each read asked for: a Retry, or a new
  // filter or page (the earlier read is dropped when the filters change).
  const listRead = `${totalsAttempt}:${JSON.stringify(filters)}:${view}`;
  const listLoading = gallery ? loading || groups.loading : groups.loading;
  const listError = gallery ? error ?? groups.error : groups.error;
  const listPhase = useLoadingPhase(listLoading, { key: 'tab:LibraryTab', reveal: 'library-list', restart: listRead });
  const retryLibrary = React.useCallback(() => {
    refetch();
    setTotalsAttempt(value => value + 1);
  }, [refetch]);
  const { records: recentRecords, push: pushRecent, remove: removeRecent } = useRecentlyViewed();
  // Each replay the drawer runs is counted on the server; the stats strip
  // reads the counters again when this moves.
  const [replayCount, setReplayCount] = React.useState(0);
  const onReplayed = React.useCallback(() => setReplayCount(n => n + 1), []);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (view === 'gallery') url.searchParams.set('view', 'gallery');
    else url.searchParams.delete('view');
    window.history.replaceState({}, '', url.toString());
  }, [view]);

  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get('runId');
  });
  // On a first visit at desktop width the first example stands open until
  // the visitor closes it; after that the list stands alone until a row is
  // opened.
  const [examplesClosed, setExamplesClosed] = React.useState(false);
  const closeRun = React.useCallback(() => {
    setSelectedRunId(current => {
      if (current === null || current.startsWith(EXAMPLE_PREFIX)) setExamplesClosed(true);
      return null;
    });
  }, []);

  // Compare-runs UI: opening a bundle card slides the CompareModal over
  // the LibraryTab. Bundle id lives in the URL alongside `runId` so the
  // page is shareable / restorable.
  const [compareBundleId, setCompareBundleId] = React.useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get('bundleId');
  });

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedRunId) url.searchParams.set('runId', selectedRunId);
    else url.searchParams.delete('runId');
    window.history.replaceState({}, '', url.toString());
  }, [selectedRunId]);

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (compareBundleId) url.searchParams.set('bundleId', compareBundleId);
    else url.searchParams.delete('bundleId');
    window.history.replaceState({}, '', url.toString());
  }, [compareBundleId]);

  // Build scenario + leader option lists from the current page of runs.
  // De-duplicated; populated as the user browses.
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
      const key = el.getAttribute('data-run-key');
      const runId = el.getAttribute('data-kind') === 'example' ? key : el.getAttribute('data-run-id');
      if (runId) setSelectedRunId(runId);
    },
    onClose: closeRun,
  });

  const ownRows = React.useMemo(() => (groups.answer?.runs ?? []).map(run => ownRow(run, names)), [groups.answer, names]);
  const openOwnKey = ownRows.find(row => row.openId === selectedRunId || row.key === selectedRunId)?.key ?? null;
  const drawerRunId = selectedRunId && !selectedRunId.startsWith(EXAMPLE_PREFIX) ? selectedRunId : null;
  const openOwn = React.useCallback((row: LibraryRow) => setSelectedRunId(row.openId), []);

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
              refreshKey={replayCount + totalsAttempt}
              onRetry={retryLibrary}
            />
          </div>
        )}
        {!firstVisit && (
          <div className={styles.viewToggle} role="group" aria-label="View">
            <button
              type="button"
              className={view === 'table' ? styles.viewActive : styles.viewBtn}
              onClick={() => setView('table')}
              aria-pressed={view === 'table'}
            >Table</button>
            <button
              type="button"
              className={view === 'gallery' ? styles.viewActive : styles.viewBtn}
              onClick={() => setView('gallery')}
              aria-pressed={view === 'gallery'}
            >Gallery</button>
          </div>
        )}
      </header>

      {firstVisit ? (
        <FirstVisit
          examples={examples}
          names={names}
          selectedKey={selectedRunId?.startsWith(EXAMPLE_PREFIX) ? selectedRunId : null}
          closed={examplesClosed}
          onOpen={(row) => setSelectedRunId(row.key)}
          onClose={closeRun}
          savedRuns={savedRuns}
        />
      ) : (
        <>
          {savedRuns && <SavedRuns {...savedRuns} />}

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

          <RecentlyViewedStrip onSelect={(runId) => setSelectedRunId(runId)} />

          {listError || listPhase === 'stalled' ? (
            <LoadProblem className={styles.error} message={listError ? RUNS_FAILED : RUNS_STALLED} onRetry={retryLibrary} />
          ) : !listLoading && (gallery ? runs.length === 0 : ownRows.length === 0) ? (
            <EmptyState
              filtersActive={filtersActive}
              onClearFilters={() => setFilters({ limit: filters.limit, offset: 0 })}
            />
          ) : gallery ? (
            <RunGallery
              runs={runs}
              total={total}
              hasMore={hasMore}
              loading={loading}
              onOpen={(runId) => setSelectedRunId(runId)}
              onReplay={(runId) => setSelectedRunId(runId)}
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
              openKey={openOwnKey}
              onOpen={openOwn}
            />
          )}
        </>
      )}

      <RunDetailDrawer
        runId={drawerRunId}
        open={drawerRunId !== null}
        onClose={closeRun}
        onArtifactLoaded={pushRecent}
        // Server says this run is gone (Wipe All / TTL / manual delete).
        // Drop it from the recently-viewed cache so the ghost card stops
        // surfacing on the next load.
        onRunMissing={removeRecent}
        onReplayed={onReplayed}
      />

      {/* CompareModal mounts above the LibraryTab when a bundle is
          opened. It is its own dialog with backdrop + Esc handling. */}
      {compareBundleId && (
        <CompareModal
          bundleId={compareBundleId}
          open
          onClose={() => setCompareBundleId(null)}
        />
      )}

      {/* Touch recentRecords so React tracks it for the strip. */}
      <span hidden aria-hidden="true">{recentRecords.length}</span>
    </div>
  );
}

/**
 * A first visit: the sentence on how a visitor's own runs get here, the
 * server's example runs as rows, and from desktop width the first example
 * (or the one opened) open beside them. On a phone and a tablet nothing is
 * open until a row is pressed, and then the run takes the tab's width.
 */
function FirstVisit({ examples, names, selectedKey, closed, onOpen, onClose, savedRuns }: {
  examples: ReturnType<typeof useExampleRuns>;
  names: ReadonlyMap<string, string>;
  selectedKey: string | null;
  closed: boolean;
  onOpen: (row: LibraryRow) => void;
  onClose: () => void;
  savedRuns?: SavedRunsProps;
}) {
  const navigate = useDashboardNavigation();
  const wide = useMediaQuery('(min-width: 1100px)');
  const list = examples.examples ?? [];
  const rows = React.useMemo(() => list.map(example => exampleRow(example, names)), [list, names]);
  const openKey = selectedKey ?? (wide && !closed ? rows[0]?.key ?? null : null);
  const open = rows.find(row => row.key === openKey) ?? null;
  const openExample = open ? list.find(example => `${EXAMPLE_PREFIX}${example.id}` === open.key) : undefined;
  const fullWidth = Boolean(open) && !wide;
  const runTabHref = createDashboardTabHref(window.location.href, 'quickstart');
  const none = examples.examples !== null && rows.length === 0;
  // A read of the examples that waits past the stall time gives way to Retry.
  const examplesPhase = useLoadingPhase(examples.examples === null && !examples.error, { key: 'library-examples', restart: examples.attempt });
  const closeAndReturn = () => {
    const key = open?.key;
    onClose();
    // Focus goes back to the run's row.
    if (key) requestAnimationFrame(() => document.querySelector<HTMLElement>(`tr[data-run-key="${CSS.escape(key)}"]`)?.focus());
  };

  return (
    <div className={styles.firstVisit} data-open={open ? 'true' : undefined}>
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
          {savedRuns && <SavedRuns {...savedRuns} />}
        </div>
      )}
      {open && (
        <RunPanel
          row={open}
          title={openExample?.title || `${open.scenario}, ${open.leaders.map(leader => leader.name).join(' and ')}`}
          fullWidth={fullWidth}
          onClose={closeAndReturn}
          takeFocus={selectedKey !== null}
        />
      )}
    </div>
  );
}
