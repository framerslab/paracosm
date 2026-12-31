/**
 * Library tab top-level.
 *
 * One list of the visitor's runs, one row a run, whichever store keeps
 * it: their run records (GET /api/v1/runs?group=run), the saved replays
 * no record holds (GET /sessions), and the runs this browser keeps that
 * the server does not (its ring, joined to the rest by the run's launch
 * key). The last two stand in groups of their own at the head of the
 * first page; the server's pages and the four figures count its own runs.
 *
 * Two views of the same runs, order, range, search and pages: the list
 * (the default), each run three lines led by its title, and from desktop
 * width the first run open beside it until the visitor closes it; and the
 * table, for many runs, one line a run in seven columns, with a box on each
 * row that chooses two runs to compare. An old link to the gallery, which
 * the list replaced, opens the list.
 *
 * A visitor with no run of their own (a first visit) sees the server's
 * example runs as rows of the same list, with one sentence on how their
 * own runs get here, a line on what a run costs and takes beside the key
 * that starts one, and from desktop width the first example open beside
 * them; no figure, search, filter or view switch is drawn until their
 * first run.
 *
 * Until the tab knows which of the two pages it is (libraryPage.ts), it
 * stands on its placeholder, which holds what they share; then it draws that
 * page whole.
 *
 * A run opens in a panel beside the list (RunPanel.tsx), never a dialog;
 * on a phone and a tablet it takes the tab's width. Compare sets a second
 * run beside it, picked from the list; a run of three leaders and more
 * ranks its own leaders in its panel. The view, every filter, the open run
 * and the run beside it roundtrip through query params, so any view is a
 * link.
 *
 * A digital twin's saved run is a row of the same list, among the saved
 * replays no record holds: it says it is a digital twin, names its subject
 * and its change, and follows the search, the scenario, the range, the
 * order and the pages as any row does. It is compared with no run: it is
 * not picked as a second run, it has no box in the table, and a link that
 * sets one beside a run opens the run alone.
 *
 * @module paracosm/dashboard/library/LibraryTab
 */
import * as React from 'react';
import styles from './LibraryTab.module.scss';
import { useRunsList } from './hooks/useRunsList.js';
import { useRunGroups } from './hooks/useRunGroups.js';
import { useExampleRuns } from './hooks/useExampleRuns.js';
import { NAMES_UNREAD, useScenarioNames } from './hooks/useScenarioNames.js';
import { useHeldKeys } from './hooks/useHeldKeys.js';
import { useRunByKey } from './hooks/useRunByKey.js';
import { useRunsAggregate } from './hooks/useRunsAggregate.js';
import { useKeyboardNav } from './hooks/useKeyboardNav.js';
import { ControlRow } from './ControlRow.js';
import { EXAMPLES_FILTER, filtersForServer, savedRunPath, type TotalsFilters } from './libraryReads.js';
import { isFirstVisit, pageWaits, type LibraryReads } from './libraryPage.js';
import { LibraryPlaceholder } from './LibraryPlaceholder.js';
import { Pager } from './Pager.js';
import { HeroStatsStrip, timeFigure } from './HeroStatsStrip.js';
import { RunTable, type RunTableLayout } from './RunTable.js';
import { RunPanel } from './RunPanel.js';
import { RunComparison } from './RunComparison.js';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { offlineName, OFFLINE_EXAMPLES, OFFLINE_KEPT, OFFLINE_LIST, OFFLINE_PARTNER, OFFLINE_RUN } from './offline.js';
import { browserRow, costWords, dateWords, exampleRow, leadersWords, ownRow, rowInScenario, rowMatches, savedRow, scenarioName, sortWords, type LibraryRow } from './libraryRows.js';

/** A run's day, as the choosing line names it: "8 Dec". */
function dateWordsOf(row: LibraryRow): string {
  return dateWords(row.createdAt).day;
}
import { useScenarioCounts } from './hooks/useScenarioCounts.js';
import { pageOf, PAGE_SIZE, type RunsListFilters } from './hooks/useRunsList.js';
import { rangeActive, rangeInstants, type DateRange } from './dateRange.js';
import type { RunSortKey, RunSortOrder } from '../../../../server/services/run-groups.js';
import { useDashboardNavigation } from '../../App';
import { createDashboardTabHref } from '../../tab-routing';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { useSessions } from '../../hooks/useSessions';
import { keptRunKind, type LocalHistoryEntry } from '../../hooks/useLocalHistory.helpers';
import { LoadProblem, PlaceholderFrame, useHeldFor, useLoadingPhase } from '../shared/Loading.js';
import { TAB_LOADING } from '../layout/frameWords';
import { readEarly } from '../../earlyAnswers';
import { sendEvent } from '../../analytics/send';

/** What the Library says when its runs did not load, or are slow to. */
export const RUNS_FAILED = 'Your runs did not load.';
export const RUNS_STALLED = 'The runs are taking longer than usual.';
/** What a first visit says when the example runs did not load. */
export const EXAMPLES_FAILED = 'The example runs did not load.';
export const EXAMPLES_STALLED = 'The example runs are taking longer than usual.';
/** What the Library says when the visitor's saved replays did not load. */
export const SAVED_FAILED = 'Your saved replays did not load.';
export const SAVED_STALLED = 'Your saved replays are taking longer than usual.';
/** What the Library says when the run a link names could not be read (the server did not answer). */
export const RUN_FAILED = 'This run did not load.';
/** A link's second run whose source did not answer: the comparison waits, with Retry. */
export const PARTNER_FAILED = 'The second run did not load.';
/** The foot of the list: where runs are kept, and the link that says more. */
export const KEPT_FOOT = 'Runs are kept for this browser. If you clear its data or use another browser, they are not listed here. Export a run to keep it as a file.';
export const WHERE_RUNS_ARE_KEPT = 'Where runs are kept';
/** The docs page on where runs are kept. */
const WHERE_RUNS_ARE_KEPT_HREF = 'https://github.com/framerslab/paracosm/blob/master/docs/FAQ.md#where-are-my-runs-kept';
/** The address prefix of an open example run. */
const EXAMPLE_PREFIX = 'example:';
/** What the choosing line adds when a digital twin's row is pressed as the second run. */
export const TWIN_NOT_COMPARED = 'A digital twin is compared with no run. Pick another run.';

/** The browser's kept runs and what the Library does with them (App.tsx). */
export interface SavedRunsProps {
  history: LocalHistoryEntry[];
  /** Puts a kept run on the Watch tab. */
  onRestore: (entry: LocalHistoryEntry) => void;
  /** Saves a kept run as a run file. */
  onExport?: (entry: LocalHistoryEntry) => void;
  /** Removes a kept run from this browser. */
  onRemove?: (entry: LocalHistoryEntry) => void;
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

/** The Library's two views of the same runs. */
type LibraryView = 'list' | 'table';

/** The view an address names: `view=table`, else the list (an old link's `view=gallery` included). */
function viewOf(search: string): LibraryView {
  return new URLSearchParams(search).get('view') === 'table' ? 'table' : 'list';
}

/** A row's kind as the Library's events name it. */
function eventKind(row: LibraryRow): 'own' | 'example' | 'browser' {
  return row.kind === 'example' ? 'example' : row.kind === 'browser' ? 'browser' : 'own';
}

/**
 * How long a page that is known waits for what stands on it beside its rows
 * (the figures, the saved replays and their titles, the scenarios' names), so
 * they land with the rows. What is later than this lands in its own box.
 */
const LAND_TOGETHER_MS = 300;

/** The tab's width from which a run opens beside the list (LibraryTab.module.scss's container query). */
const BESIDE_FROM = 1100;

/**
 * Whether the tab is wide enough to show a run beside the list: the tab's
 * own content width, as the split's container query reads it, never the
 * window's, which the dashboard's padding makes wider. The tab's element is
 * given to the returned ref: it comes once the tab's placeholder goes, and is
 * measured before that frame is drawn.
 */
function useWide(): [wide: boolean, tabRef: React.RefCallback<HTMLElement>] {
  const [wide, setWide] = React.useState(() => typeof window !== 'undefined' && window.innerWidth >= BESIDE_FROM);
  const [el, setEl] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => {
    if (!el) return;
    const measure = () => {
      const style = getComputedStyle(el);
      const width = el.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0');
      setWide(width >= BESIDE_FROM);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return [wide, setEl];
}

/** Browses the visitor's runs, or on a first visit the server's example runs. */
export function LibraryTab({ savedRuns }: { savedRuns?: SavedRunsProps } = {}): JSX.Element {
  const searchRef = React.useRef<HTMLInputElement>(null);
  const [wide, tabRef] = useWide();
  // The list is the default view; an old link's `view=gallery` (the view the list replaced) opens it.
  const [view, setView] = React.useState<LibraryView>(() => viewOf(window.location.search));
  // Both views read one row a run (useRunGroups); no leader record is listed.
  const { filters, setFilters, refetch, version } = useRunsList(false);
  // "Example runs" in the scenario filter lists the server's examples in place of the visitor's runs.
  const examplesChosen = filters.scenarioId === EXAMPLES_FILTER;
  const serverFilters = filtersForServer(filters);
  const groups = useRunGroups(serverFilters, version);
  const names = useScenarioNames();
  const sessions = useSessions();
  const counts = useScenarioCounts(version);
  const phone = useMediaQuery('(max-width: 599px)');
  const range: DateRange = filters.range ?? { kind: 'preset', preset: 'all' };
  const sort: { by: RunSortKey; order: RunSortOrder } = { by: filters.sortBy ?? 'date', order: filters.sortOrder ?? 'desc' };
  // The bounds follow the range and the local day, so a preset read after midnight is the new day's everywhere.
  const day = new Date().toDateString();
  const instants = React.useMemo(() => rangeInstants(range), [JSON.stringify(range), day]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtersActive = Boolean(filters.q || filters.mode || filters.scenarioId || filters.actorConfigHash || rangeActive(range));

  // The examples are read on every visit: Compare can set one beside a run of the visitor's.
  const examples = useExampleRuns(true);

  // The runs this browser keeps: those the server holds too are rows of the
  // server's list (joined by the launch key); a copy of a replay the
  // visitor's list holds is that replay's own; a copy of one of the server's
  // example runs is no run of the visitor's (keptRunKind); the rest, a copy
  // of someone else's replay or of one the server let go included, stand in
  // their own group.
  const history = React.useMemo(() => savedRuns?.history ?? [], [savedRuns?.history]);
  const launchKeys = React.useMemo(() => history.map(entry => entry.runKey).filter((key): key is string => Boolean(key)), [history]);
  const held = useHeldKeys(launchKeys, version);
  const sessionsKnown = sessions.status !== 'loading';
  const listedReplays = React.useMemo(() => new Set(sessions.sessions.map(meta => meta.id)), [sessions.sessions]);
  // A copy of a replay the visitor's list does not hold waits on the examples' read, past the stall time no longer.
  const copiesOnExamples = examples.examples === null && !examples.error
    && history.some(entry => Boolean(entry.replayId) && !listedReplays.has(entry.replayId!));
  const copiesPhase = useLoadingPhase(copiesOnExamples, { restart: examples.attempt });
  // The examples' ids once read; none when the read failed or stalled, so a copy of a replay waits on them no longer.
  const exampleIds = React.useMemo(() => examples.examples ? new Set(examples.examples.map(example => example.id))
    : examples.error || copiesPhase === 'stalled' ? new Set<string>() : null, [examples.examples, examples.error, copiesPhase]);
  const browserRows = React.useMemo(() => held.held === null || !sessionsKnown ? [] : history
    .filter(entry => keptRunKind(entry, { saved: listedReplays, examples: exampleIds }) === 'listed' && !(entry.runKey && held.held!.has(entry.runKey)))
    .map(entry => browserRow(entry, names)), [history, held.held, sessionsKnown, listedReplays, exampleIds, names]);
  // A copy of a replay not yet told apart (the examples still being read) holds back the first visit, so it does not flash.
  const copiesWaiting = React.useMemo(() => history.some(entry => keptRunKind(entry, { saved: listedReplays, examples: exampleIds }) === 'waiting'),
    [history, listedReplays, exampleIds]);
  // A copy of an example run this browser holds from before is let go once
  // the visitor's own list is read (or the server keeps none), so a copy of
  // a replay the visitor saved stays.
  const ownListRead = sessions.status === 'ready' || sessions.status === 'unavailable';
  const exampleCopies = React.useMemo(() => !ownListRead ? [] : history
    .filter(entry => keptRunKind(entry, { saved: listedReplays, examples: exampleIds }) === 'example'), [history, ownListRead, listedReplays, exampleIds]);
  const removeCopy = React.useRef(savedRuns?.onRemove);
  removeCopy.current = savedRuns?.onRemove;
  React.useEffect(() => {
    for (const entry of exampleCopies) removeCopy.current?.(entry);
  }, [exampleCopies]);
  // Saved replays of the visitor's that no run record holds.
  const savedRows = React.useMemo(() => sessions.sessions
    // A saved replay a record links is listed through its record; one the
    // server could not place (no `recorded` in its answer) stays a row of its own.
    .filter(meta => !meta.pinned && meta.recorded !== true)
    .map(meta => savedRow(meta, names)), [sessions.sessions, names]);
  // The head groups follow the search, the scenario, the range and the order, in the browser.
  const filterHead = React.useCallback((rows: LibraryRow[]) => rows.filter(row => {
    if (filters.mode || filters.actorConfigHash || examplesChosen) return false;
    if (!rowMatches(row, filters.q)) return false;
    if (instants.createdFrom && !(row.createdAt >= Date.parse(instants.createdFrom))) return false;
    if (instants.createdBefore && !(row.createdAt < Date.parse(instants.createdBefore))) return false;
    return rowInScenario(row, filters.scenarioId, names);
  }).sort((a, b) => compareRows(a, b, sort.by, sort.order)), [filters, names, instants, examplesChosen, sort.by, sort.order]);
  const page = pageOf(filters);
  const headBrowser = page === 1 ? filterHead(browserRows) : [];
  const headSaved = page === 1 ? filterHead(savedRows) : [];

  const sessionsRead = sessions.status === 'ready' || sessions.status === 'unavailable';
  const [selectedKey, setSelectedKey] = React.useState<string | null>(() => new URLSearchParams(window.location.search).get('runId'));
  // The examples a first visit and "Example runs" list: a read that waits past the stall time gives way to Retry,
  // also a read again (a Retry) while the examples of an earlier read are held.
  const examplesStalled = useLoadingPhase((examples.loading || examples.examples === null) && !examples.error,
    { key: 'library-examples', restart: examples.attempt }) === 'stalled';

  // A read that fails, or still waits after the stall time, gives way to a
  // status line and Retry; a filter or page read counts as much as the first
  // one, so runs from the earlier result never hide a read that hangs.
  // One Retry reads the runs and the totals again, whichever of them failed.
  const [totalsAttempt, setTotalsAttempt] = React.useState(0);
  // The reads of a link's run and of the run beside it, asked again by their own Retry.
  const [lookupAttempt, setLookupAttempt] = React.useState(0);
  const [partnerAttempt, setPartnerAttempt] = React.useState(0);
  const listRead = `${totalsAttempt}:${JSON.stringify(filters)}:${view}`;
  const listLoading = groups.loading;
  const listError = groups.error;
  const listPhase = useLoadingPhase(listLoading, { key: 'tab:LibraryTab', restart: listRead });
  const retryLibrary = React.useCallback(() => {
    refetch();
    setTotalsAttempt(value => value + 1);
  }, [refetch]);

  // Offline, what loaded before stays under one sentence, and no read is
  // asked for; as the connection returns, everything the server holds is
  // read again.
  const online = useOnline();
  // The four figures over the list; a list of the examples has none.
  const totalsFilters: TotalsFilters = { mode: serverFilters.mode, scenario: serverFilters.scenarioId, leader: serverFilters.actorConfigHash, q: serverFilters.q, ...instants };
  const totals = useRunsAggregate(totalsFilters, totalsAttempt, !examplesChosen);

  // Which page this is: a visitor's own list, or a first visit's examples.
  const pageCount = groups.answer?.pageCount ?? 0;
  const reads: LibraryReads = {
    online,
    runs: {
      total: groups.answer?.total ?? null,
      // A page past the last is answered with no row, and the list goes to the last page.
      current: groups.fresh && (pageCount === 0 || page <= pageCount),
      failed: Boolean(listError),
      stalled: listPhase === 'stalled',
    },
    filtered: filtersActive,
    examplesChosen,
    sessions: sessions.status,
    keysRead: held.held !== null,
    copiesWaiting,
    kept: browserRows.length + savedRows.length,
    examples: examples.examples !== null || examples.error || examplesStalled ? 'settled' : 'waiting',
  };
  const firstVisit = isFirstVisit(reads);

  const wasOnline = React.useRef(online);
  React.useEffect(() => {
    if (online && !wasOnline.current) {
      retryLibrary();
      sessions.refresh();
      examples.retry();
      setLookupAttempt(value => value + 1);
      setPartnerAttempt(value => value + 1);
    }
    wasOnline.current = online;
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (view === 'table') url.searchParams.set('view', 'table');
    else url.searchParams.delete('view');
    window.history.replaceState({}, '', url.toString());
  }, [view]);

  // Compare: the first run while a second is picked, and the second once picked (`with` in the address).
  const [choosing, setChoosing] = React.useState<LibraryRow | null>(null);
  const [withKey, setWithKey] = React.useState<string | null>(() => new URLSearchParams(window.location.search).get('with'));
  const choosingRef = React.useRef<HTMLParagraphElement>(null);
  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (withKey) url.searchParams.set('with', withKey);
    else url.searchParams.delete('with');
    window.history.replaceState({}, '', url.toString());
  }, [withKey]);
  React.useEffect(() => { if (choosing) choosingRef.current?.focus(); }, [choosing]);
  // A digital twin's row pressed as the second run: the choice stays open, and its line says why.
  const [twinPressed, setTwinPressed] = React.useState(false);
  React.useEffect(() => { if (!choosing) setTwinPressed(false); }, [choosing]);
  // At desktop width the list's first run (on a first visit, the first
  // example) stands open until the visitor closes a run; after that the list
  // stands alone until a row is opened.
  const [listClosed, setListClosed] = React.useState(false);
  const closeRun = React.useCallback(() => {
    setWithKey(null);
    setChoosing(null);
    setSelectedKey(current => {
      setListClosed(true);
      // Focus goes back to the run's row or card, whichever opened it; the
      // example a first visit opens by itself, named by no key, is the first row.
      requestAnimationFrame(() => (current
        ? document.querySelector<HTMLElement>(`#tabpanel-library [data-run-card][data-run-key="${CSS.escape(current)}"]`)
        : document.querySelector<HTMLElement>('#tabpanel-library tbody tr[data-run-card]'))?.focus());
      return null;
    });
  }, []);

  // An old link's `bundleId` names a run of several leaders: it opens that run, whose panel compares its leaders.
  React.useEffect(() => {
    const url = new URL(window.location.href);
    const bundleId = url.searchParams.get('bundleId');
    if (!bundleId) return;
    url.searchParams.delete('bundleId');
    window.history.replaceState({}, '', url.toString());
    setSelectedKey(current => current ?? bundleId);
  }, []);

  // The open run is in the address, so any view is a link.
  React.useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedKey) url.searchParams.set('runId', selectedKey);
    else url.searchParams.delete('runId');
    window.history.replaceState({}, '', url.toString());
  }, [selectedKey]);
  // The back key restores the open run, the run it is compared with and the view the address names, as it restores the list.
  React.useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      // A second run being picked belongs to the run open before: the back key ends the picking.
      setChoosing(null);
      setSelectedKey(params.get('runId'));
      setWithKey(params.get('with'));
      setView(viewOf(params.toString()));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Every scenario the visitor has run, from the server, with its count of
  // runs; while the server's count has not come (or did not), the scenarios
  // of the rows the list holds. The scenarios of runs only the browser or
  // the saved replays hold are added with their own counts.
  const scenarios = React.useMemo(() => {
    const byId = new Map<string, number>();
    if (counts) for (const item of counts) byId.set(item.scenarioId, item.runs);
    else for (const run of groups.answer?.runs ?? []) byId.set(run.scenarioId, (byId.get(run.scenarioId) ?? 0) + 1);
    const extra = new Map<string, number>();
    for (const row of [...browserRows, ...savedRows]) {
      if (row.scenarioId && !byId.has(row.scenarioId)) extra.set(row.scenarioId, (extra.get(row.scenarioId) ?? 0) + 1);
    }
    return [...byId.entries(), ...extra.entries()].map(([id, runs]) => ({ id, name: scenarioName(id, names), runs }));
  }, [counts, groups.answer, browserRows, savedRows, names]);
  // A change of the list's order, range, search, scenario or page starts again from page 1, except the page itself.
  const change = React.useCallback((next: Partial<RunsListFilters>) => setFilters({ ...filters, ...next, offset: 0 }), [filters, setFilters]);
  const [sortSaid, setSortSaid] = React.useState('');
  // A page past the last (an old link, or runs deleted since): the list goes
  // to the last page, in place in the address, and says so while it is there.
  const [pastLast, setPastLast] = React.useState<{ page: number; words: string } | null>(null);
  React.useEffect(() => {
    const count = groups.answer?.pageCount;
    // Only the answer to the list asked now says how many pages it has: after
    // the back key the answer on screen is still the list before's.
    if (!count || examplesChosen || !groups.fresh || page <= count) return;
    setPastLast({ page: count, words: count === 1 ? 'There is 1 page. Showing page 1.' : `There are ${count.toLocaleString()} pages. Showing page ${count.toLocaleString()}.` });
    setFilters({ ...filters, offset: (count - 1) * PAGE_SIZE }, { replace: true });
  }, [groups.answer, groups.fresh, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const onSort = React.useCallback((by: RunSortKey) => {
    const order: RunSortOrder = sort.by === by && sort.order === 'desc' ? 'asc' : 'desc';
    change({ sortBy: by, sortOrder: order });
    setSortSaid(`Sorted by ${sortWords(by, order).replace(/^[A-Z]/, letter => letter.toLowerCase())}`);
  }, [sort.by, sort.order, change]);
  // Filters an old link carries, shown with their Remove.
  const carried = [
    ...(filters.mode ? [{ words: `Kind: ${filters.mode}`, onRemove: () => change({ mode: undefined }) }] : []),
    ...(filters.actorConfigHash ? [{ words: `Leader: ${filters.actorConfigHash.slice(0, 20)}`, onRemove: () => change({ actorConfigHash: undefined }) }] : []),
  ];

  // While a second run is picked, a row's key sets that run beside the first.
  const pick = (key: string) => {
    if (!choosing || key === choosing.key) return;
    // A digital twin is compared with no run.
    if (knownRows.some(row => row.key === key && row.twin)) {
      setTwinPressed(true);
      return;
    }
    setWithKey(key);
    setSelectedKey(choosing.key);
    setChoosing(null);
  };
  // Escape ends the choosing first, then the comparison, then the run:
  // from the list and from inside the open run's panel alike.
  const stagedEscape = () => {
    if (choosing) setChoosing(null);
    else if (withKey) setWithKey(null);
    // With no run open, Escape leaves focus where it is.
    else if (selectedKey !== null || exampleOpenByItself || openByItself !== null) closeRun();
  };
  useKeyboardNav({
    enabled: true,
    cardSelector: '[data-run-card]',
    searchInputRef: searchRef,
    onOpenFocused: (el) => {
      const key = el.getAttribute('data-run-key') ?? el.getAttribute('data-run-id');
      if (!key) return;
      if (choosing) pick(key);
      else setSelectedKey(key);
    },
    onClose: stagedEscape,
  });

  // A run of the visitor's takes the title of its saved replay, so its row leads with it.
  const titles = React.useMemo(() => new Map(sessions.sessions.filter(meta => meta.title).map(meta => [meta.id, meta.title!])), [sessions.sessions]);
  const ownRows = React.useMemo(() => (groups.answer?.runs ?? []).map(run => {
    const row = ownRow(run, names);
    const title = row.sessionId ? titles.get(row.sessionId) : undefined;
    return title ? { ...row, title } : row;
  }), [groups.answer, names, titles]);
  const openRow = (row: LibraryRow, from: 'list' | 'table' = 'list') => {
    if (choosing) {
      pick(row.key);
      return;
    }
    sendEvent('library_run_open', { kind: eventKind(row), from });
    setWithKey(null);
    setSelectedKey(row.key);
  };
  // The tab drawn: by a tab press, or by an address that opens on it.
  React.useEffect(() => {
    sendEvent('library_view', { from: openedByLink ? 'link' : 'tab' });
    openedByLink = false;
  }, []);

  // The open run: a row of the list; while a search, a filter or a page
  // takes that row off the list, the row it was; else an own run named by
  // its key or by one of its leader records (an old link), read from the
  // server once the list has answered without it.
  const exampleRows = React.useMemo(() => (examples.examples ?? []).map(example => exampleRow(example, names)), [examples.examples, names]);
  // "Example runs" chosen: the examples follow the search, the range and the order, in the browser.
  const shownExamples = React.useMemo(() => exampleRows.filter(row => {
    if (!rowMatches(row, filters.q)) return false;
    if (instants.createdFrom && !(row.createdAt >= Date.parse(instants.createdFrom))) return false;
    return !(instants.createdBefore && !(row.createdAt < Date.parse(instants.createdBefore)));
  }).sort((a, b) => compareRows(a, b, sort.by, sort.order)), [exampleRows, filters.q, instants, sort.by, sort.order]);
  const knownRows = [...browserRows, ...savedRows, ...ownRows, ...exampleRows];
  const opens = (row: LibraryRow | null, key: string) => row !== null && (row.key === key || row.runIds?.includes(key) === true);
  const listed = selectedKey === null ? null : knownRows.find(row => opens(row, selectedKey)) ?? null;
  const remembered = React.useRef<LibraryRow | null>(null);
  const rememberedRow = selectedKey !== null && opens(remembered.current, selectedKey) ? remembered.current : null;
  const listAnswered = !groups.loading && (groups.answer !== null || groups.error !== null);
  // An open run off the list is read again from the server, so a row it
  // was (whose replay may have been linked since) gives way to the fresh one.
  const lookupKey = selectedKey !== null && !listed && listAnswered && !/^(example|saved|browser):/.test(selectedKey) ? selectedKey : null;
  const lookup = useRunByKey(lookupKey, lookupAttempt);
  const looked = lookup.status === 'found' ? ownRow(lookup.run, names) : null;
  const selected: LibraryRow | null = selectedKey === null ? null : listed ?? looked ?? rememberedRow ?? (
    // A key the server holds no run under opens on its one record, which says the run is not on this server.
    lookupKey !== null && lookup.status === 'none' ? {
      key: selectedKey, kind: 'own', scenario: 'Run', leaders: [], leaderCount: 1, createdAt: Number.NaN,
      outcome: { kind: 'none' }, trajectory: [], openId: selectedKey, runIds: [selectedKey],
    } : null);
  if (listed || looked) remembered.current = listed ?? looked;
  // A lookup that did not answer is not a run missing: it says so, with Retry.
  const lookupProblem = selected === null && lookupKey !== null && lookup.status === 'failed'
    ? online
      ? <LoadProblem className={styles.error} message={RUN_FAILED} onRetry={() => setLookupAttempt(value => value + 1)} />
      : <p className={styles.offline} role="status">{OFFLINE_RUN}</p>
    : null;
  // The example a first visit at desktop width opens by itself, named by no key.
  const exampleOpenByItself = firstVisit && wide && !listClosed && selectedKey === null && exampleRows.length > 0;
  // The list's first run, open by itself beside the list at desktop width until a run is closed, named by no key.
  const listRows = examplesChosen ? shownExamples : [...headBrowser, ...headSaved, ...ownRows];
  const openByItself: LibraryRow | null = !firstVisit && wide && view === 'list' && !listClosed && selectedKey === null && !choosing
    ? listRows[0] ?? null : null;
  // While the list's first rows load, the list keeps the width it will have beside that run, so nothing moves when they come.
  const opensSoon = !firstVisit && wide && view === 'list' && !listClosed && selectedKey === null && !choosing
    && listRows.length === 0 && groups.loading && !examplesChosen;
  // The run found under the open key, not the one record that says a run is not on this server.
  const selectedFound = listed ?? looked ?? rememberedRow;

  // The run beside it (`with`): found as the open run is, by the list, by
  // the row it was while a page, a search or a filter takes it away, or by
  // the server for a link to a run the list does not hold.
  const rememberedPartner = React.useRef<LibraryRow | null>(null);
  const partnerListed = withKey === null ? null : knownRows.find(row => opens(row, withKey)) ?? null;
  const partnerRemembered = withKey !== null && opens(rememberedPartner.current, withKey) ? rememberedPartner.current : null;
  const partnerLookupKey = withKey !== null && !partnerListed && !partnerRemembered && listAnswered && !/^(example|saved|browser):/.test(withKey) ? withKey : null;
  const partnerLookup = useRunByKey(partnerLookupKey, partnerAttempt);
  const partnerLooked = partnerLookup.status === 'found' ? ownRow(partnerLookup.run, names) : null;
  const partner = partnerListed ?? partnerRemembered ?? partnerLooked;
  if (partner) rememberedPartner.current = partner;
  // A source that did not answer is not a run missing: the link keeps its
  // second run and says so, with Retry for that source.
  const partnerFailed = withKey !== null && partner === null && (
    partnerLookupKey !== null ? partnerLookup.status === 'failed'
      : withKey.startsWith(EXAMPLE_PREFIX) ? examples.examples === null && Boolean(examples.error)
        : withKey.startsWith('saved:') ? sessions.status === 'error' : false);
  const retryPartner = () => {
    if (partnerLookupKey !== null) setPartnerAttempt(value => value + 1);
    else if (withKey?.startsWith(EXAMPLE_PREFIX)) examples.retry();
    else sessions.refresh();
  };
  // The same run named twice (a run and one of its leader records) is one run, not two.
  const partnerSame = partner !== null && selectedFound !== null && partner.key === selectedFound.key;
  // A digital twin is compared with no run: a link that sets one beside a run, or a run beside one, opens the run alone.
  const partnerTwin = withKey !== null && (partner?.twin !== undefined || selectedFound?.twin !== undefined);
  // A run beside it that no source holds once each has answered, the runs
  // this browser keeps included once they are known: the comparison gives
  // way to the open run's panel, and the address follows.
  const partnerGone = partnerSame || partnerTwin || (withKey !== null && partner === null && !partnerFailed && (
    partnerLookupKey !== null ? partnerLookup.status === 'none'
      : withKey.startsWith(EXAMPLE_PREFIX) ? examples.examples !== null
        : withKey.startsWith('saved:') ? sessionsRead
          : withKey.startsWith('browser:') ? held.held !== null && sessionsKnown : false));
  React.useEffect(() => { if (partnerGone) setWithKey(null); }, [partnerGone]);
  // Offline, the second run waits for the connection, which reads it again by itself.
  const partnerProblem = !partnerFailed ? null
    : online ? <LoadProblem className={styles.error} message={PARTNER_FAILED} onRetry={retryPartner} />
      : <p className={styles.offline} role="status">{OFFLINE_PARTNER}</p>;
  const comparing = selectedFound !== null && partner !== null && !partnerSame && !partnerTwin;
  // Compare needs a second run among them all, whatever the filters leave
  // in view: the visitor's own runs as the server counts them across every
  // scenario, the browser's and the saved ones, and the examples. While
  // that count has not come and a filter is on, Compare stays usable.
  const ownRunsAll = counts !== null ? counts.reduce((sum, entry) => sum + entry.runs, 0) : filtersActive ? null : groups.answer?.total ?? 0;
  // A digital twin's run is none of them.
  const comparable = (rows: readonly LibraryRow[]) => rows.filter(row => !row.twin).length;
  const compareInactive = ownRunsAll !== null && ownRunsAll + comparable(browserRows) + comparable(savedRows) + (examples.examples?.length ?? 0) <= 1;
  const keptCopyOf = (row: LibraryRow): LocalHistoryEntry | undefined => row.kind === 'browser'
    ? history.find(entry => entry.id === row.entryId)
    : row.launchKey ? history.find(entry => entry.runKey === row.launchKey) : undefined;
  const titleOf = (row: LibraryRow) => row.title
    || examples.examples?.find(example => `${EXAMPLE_PREFIX}${example.id}` === row.key)?.title
    // From three leaders up the list holds the first two names alone, so the title counts them.
    || `${row.scenario}${row.leaderCount >= 3 ? `, ${leadersWords(row)}` : row.leaders.length > 0 ? `, ${row.leaders.map(leader => leader.name).join(' and ')}` : ''}`;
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
      onRemoveCopy={savedRuns?.onRemove}
      replayCopies={row.sessionId || row.launchKey ? history.filter(entry =>
        (row.sessionId !== undefined && entry.replayId === row.sessionId) || (row.launchKey !== undefined && entry.runKey === row.launchKey)) : undefined}
      onDeleted={onDeleted}
      onCompare={() => setChoosing(row)}
      onEscape={stagedEscape}
      compareInactive={compareInactive}
    />
  );
  // The open run, or while a run is set beside it, the two side by side.
  const renderOpen = (row: LibraryRow, fullWidth: boolean) => comparing && partner && row.key === selectedFound?.key ? (
    <RunComparison first={row} second={partner} phone={phone}
      onSwap={() => {
        remembered.current = partner;
        rememberedPartner.current = row;
        setSelectedKey(partner.key);
        setWithKey(row.key);
      }}
      onClose={() => setWithKey(null)} />
  ) : panelFor(row, fullWidth);
  // While a second run is picked: the line over the list, with its Cancel.
  const choosingLine = choosing && (
    <div className={styles.choosing}>
      <p ref={choosingRef} tabIndex={-1} role="status">{`Pick a run to set beside ${choosing.scenario}, ${dateWordsOf(choosing)}.${twinPressed ? ` ${TWIN_NOT_COMPARED}` : ''}`}</p>
      <button type="button" className={styles.showAll} onClick={() => setChoosing(null)}>Cancel</button>
    </div>
  );
  // A run deleted: the panel closes, the list, the figures and the saved
  // replays are read again, "Run deleted." shows for 6 seconds, and focus
  // goes to the next row.
  const [deletedSaid, setDeletedSaid] = React.useState(false);
  React.useEffect(() => {
    if (!deletedSaid) return;
    const timer = setTimeout(() => setDeletedSaid(false), 6_000);
    return () => clearTimeout(timer);
  }, [deletedSaid]);
  // The rows of the list in their order, whether or not the list is drawn
  // (on a phone the open run takes its place), so a delete knows the next row.
  const listOrder = React.useRef<string[]>([]);
  listOrder.current = [...headBrowser, ...headSaved, ...ownRows].map(row => row.key);
  // The table's runs chosen to compare: two at most, a third giving up the older.
  const [chosen, setChosen] = React.useState<string[]>([]);
  const onDeleted = React.useCallback((row: LibraryRow) => {
    const order = listOrder.current;
    const at = order.indexOf(row.key);
    const nextKey = at < 0 ? null : order[at + 1] ?? order[at - 1] ?? null;
    setSelectedKey(null);
    // The list stands alone after a delete: no run opens in its place by itself.
    setListClosed(true);
    refetch();
    sessions.refresh();
    setTotalsAttempt(value => value + 1);
    setDeletedSaid(true);
    // A deleted run is no longer one of the two chosen to compare.
    setChosen(current => current.filter(key => key !== row.key));
    // Focus goes to the next row once the
    // list is drawn again; with no row left, to the search.
    const focusNext = (tries: number) => {
      const next = nextKey ? document.querySelector<HTMLElement>(`#tabpanel-library [data-run-key="${CSS.escape(nextKey)}"]`) : null;
      if (next) next.focus();
      else if (nextKey && tries > 0) setTimeout(() => focusNext(tries - 1), 100);
      else searchRef.current?.focus();
    };
    requestAnimationFrame(() => focusNext(20));
  }, [refetch, sessions]);
  // On a phone and a tablet the open run takes the width; while a second run is picked, the list does.
  const fullWidth = selected !== null && !wide && !choosing;
  // The run shown beside the list: the one opened, else the list's first by itself.
  const shownRun = selected ?? openByItself;
  const beside = wide && (shownRun !== null || opensSoon);
  // Three lines a run beside an open run and on a phone; the table's columns only in the table view with the tab's width to itself.
  const layout: RunTableLayout = view === 'table' && !beside && !phone ? 'table' : 'list';
  const onChoose = React.useCallback((row: LibraryRow, on: boolean) => {
    setChosen(current => on ? [...current.filter(key => key !== row.key), row.key].slice(-2) : current.filter(key => key !== row.key));
  }, []);
  const compareChosen = () => {
    const [first, second] = chosen;
    if (!first || !second) return;
    sendEvent('library_panel_key', { key: 'compare' });
    setChoosing(null);
    setChosen([]);
    setSelectedKey(first);
    setWithKey(second);
  };

  // The tab stands on its placeholder until it knows its page, and a link's
  // run is read too: the run is what the link is for, and the list beside it
  // has another width than a list alone. What else stands on the page may take
  // a moment more. Once a page is drawn it stays drawn, whatever is read again.
  const pageDrawn = React.useRef(false);
  const linkedRunWaits = online && selectedKey !== null && selected === null && (
    lookupKey !== null ? lookup.status === 'loading'
      : selectedKey.startsWith(EXAMPLE_PREFIX) ? reads.examples === 'waiting'
        : selectedKey.startsWith('saved:') ? sessions.status === 'loading'
          : selectedKey.startsWith('browser:') ? held.held === null || !sessionsKnown : false);
  const pageUnknown = pageWaits(reads) || linkedRunWaits;
  const partsIn = names !== NAMES_UNREAD && (firstVisit || examplesChosen || !online
    || (sessionsKnown && held.held !== null && !copiesWaiting && (totals.stats !== null || Boolean(totals.error))
      && (withKey === null || partner !== null || partnerFailed || partnerGone)));
  const partsLate = useHeldFor(!pageDrawn.current && !pageUnknown && !partsIn, LAND_TOGETHER_MS);
  const holds = !pageDrawn.current && (pageUnknown || (!partsIn && !partsLate));
  // A read that hangs past the stall time draws the page, which says which one, with its Retry.
  const waiting = useLoadingPhase(holds, { key: 'tab:LibraryTab' }) !== 'stalled' && holds;
  if (!waiting) pageDrawn.current = true;
  const savedStalled = sessions.status === 'loading' && !waiting && groups.answer !== null && listPhase !== 'stalled' && pageUnknown;

  // The example that will stand open is read while the tab still waits: the
  // one a link names, or the first, which a first visit opens by itself, once
  // nothing says that this visitor has a run.
  const noRunSeen = wide && !filtersActive && history.length === 0 && sessionsRead && sessions.sessions.every(meta => meta.pinned) && (groups.answer?.total ?? 0) === 0;
  const openingExample = !waiting ? undefined
    : selectedKey?.startsWith(EXAMPLE_PREFIX) ? selectedKey.slice(EXAMPLE_PREFIX.length)
      : selectedKey === null && noRunSeen ? examples.examples?.[0]?.id : undefined;
  // A recording never changes, so the read serves the panel however long the lists take.
  React.useEffect(() => { if (openingExample) readEarly(savedRunPath(openingExample), 60_000); }, [openingExample]);

  const linkOpen = React.useRef(new URLSearchParams(window.location.search).get('runId'));
  React.useEffect(() => {
    if (!selected || linkOpen.current === null || selected.key !== linkOpen.current && !selected.runIds?.includes(linkOpen.current)) return;
    linkOpen.current = null;
    sendEvent('library_run_open', { kind: eventKind(selected), from: 'link' });
  }, [selected]);

  // A first visit stands its example beside the list as the list stands a run: the heading in the list's column.
  const besideNow = firstVisit ? wide && (exampleOpenByItself || selected !== null) && !(choosing && !wide) : beside;
  // The list's groups and runs, in the view's layout.
  const listOf = (rows: LibraryRow[], props: { caption: string; label?: string; loading?: boolean; restart?: string; firstKey?: string | null }) => (
    <RunTable rows={rows} caption={props.caption} label={props.label} loading={props.loading} restart={props.restart} firstKey={props.firstKey}
      layout={layout} openKey={shownRun?.key ?? null} onOpen={row => openRow(row, layout)} sort={sort} onSort={onSort}
      chosen={chosen} onChoose={onChoose} />
  );

  if (waiting) {
    return (
      <div className={styles.waiting} role="status">
        <span className="sr-only">{TAB_LOADING}</span>
        <PlaceholderFrame phase="placeholder" className={styles.waiting} data-testid="library-placeholder">
          <LibraryPlaceholder opens={selectedKey !== null ? 'run' : view === 'table' ? 'table' : 'list'} />
        </PlaceholderFrame>
      </div>
    );
  }

  return (
    <div className={styles.tab} ref={tabRef} data-beside={besideNow ? 'true' : undefined} data-view={firstVisit ? undefined : view}>
      <header className={styles.header}>
        {/* h2: the page's h1 is the sr-only "Paracosm — Library" heading App.tsx renders for the tab. */}
        <h2 className={styles.title}>Library</h2>
        {/* The four figures: one line under the heading in the list's column, on the title row with the tab's width to itself. */}
        {/* The figures count the visitor's own runs: not drawn while the list shows the examples. */}
        {!firstVisit && !examplesChosen && (
          <div className={styles.figures}>
            <HeroStatsStrip
              totals={totals}
              filters={totalsFilters}
              refreshKey={totalsAttempt}
              onRetry={retryLibrary}
            />
          </div>
        )}
        {!firstVisit && (
          <div className={styles.viewToggle} role="group" aria-label="View">
            <button type="button" className={view === 'list' ? styles.viewActive : styles.viewBtn}
              onClick={() => setView('list')} aria-pressed={view === 'list'}>List</button>
            <button type="button" className={view === 'table' ? styles.viewActive : styles.viewBtn}
              onClick={() => setView('table')} aria-pressed={view === 'table'}>Table</button>
          </div>
        )}
      </header>

      {firstVisit ? (
        <FirstVisit
          wide={wide}
          examples={examples}
          stalled={examplesStalled}
          rows={exampleRows}
          selectedKey={selectedKey?.startsWith(EXAMPLE_PREFIX) ? selectedKey : null}
          explicit={selectedKey !== null && !selectedKey.startsWith(EXAMPLE_PREFIX) ? selected : null}
          problem={lookupProblem}
          closed={listClosed}
          onOpen={openRow}
          choosing={choosing}
          choosingLine={choosingLine}
          renderOpen={renderOpen}
        />
      ) : (
        <div className={styles.split} data-open={shownRun || opensSoon ? 'true' : undefined}>
          {!fullWidth && (
            <div className={styles.listColumn}>
              <ControlRow
                q={filters.q ?? ''}
                onSearch={(q) => change({ q: q || undefined })}
                range={range}
                onRange={(next) => change({ range: rangeActive(next) ? next : undefined })}
                scenario={filters.scenarioId}
                onScenario={(scenarioId) => change({ scenarioId })}
                scenarios={scenarios}
                sort={sort}
                onSort={onSort}
                carried={carried}
                phone={phone}
                sortKey={layout === 'list'}
                stacked={beside}
                inputRef={searchRef}
              />
              {layout === 'table' && chosen.length > 0 && (
                <div className={styles.chosen} data-testid="library-chosen">
                  <p role="status">{chosen.length === 1 ? '1 run chosen' : `${chosen.length} runs chosen`}</p>
                  <button type="button" className={styles.showAll} disabled={chosen.length < 2 || !online} onClick={compareChosen}>Compare</button>
                  <button type="button" className={styles.showAll} onClick={() => setChosen([])}>Clear</button>
                </div>
              )}
              <p className={styles.said} role="status">{sortSaid ? `${sortSaid}, ${(groups.answer?.total ?? 0).toLocaleString()} runs` : ''}</p>
              {choosingLine}

              {!online && (
                <p className={styles.offline} role="status">
                  {examplesChosen && examples.examples === null ? OFFLINE_EXAMPLES : !examplesChosen && groups.answer === null ? OFFLINE_KEPT : OFFLINE_LIST}
                </p>
              )}
              {online && (sessions.status === 'error' || savedStalled) && (
                <LoadProblem className={styles.error} message={savedStalled ? SAVED_STALLED : SAVED_FAILED} onRetry={sessions.refresh} />
              )}
              {lookupProblem}
              {/* A saved replays list that did not load already says so above the list, with its Retry. */}
              {!withKey?.startsWith('saved:') && partnerProblem}
              {headBrowser.length > 0 && (
                <div className={styles.group}>
                  <p className={styles.groupLine}>{`Kept in this browser only, ${headBrowser.length.toLocaleString()}`}</p>
                  {online && held.failed && <LoadProblem className={styles.note} message={'Kept in this browser. The server’s list did not load.'} onRetry={held.retry} live={false} />}
                  {listOf(headBrowser, { caption: `Kept in this browser only, ${headBrowser.length}`, label: 'Kept in this browser only' })}
                </div>
              )}
              {headSaved.length > 0 && (
                <div className={styles.group}>
                  <p className={styles.groupLine}>{`Saved replays, ${headSaved.length.toLocaleString()}`}</p>
                  {listOf(headSaved, { caption: `Saved replays, ${headSaved.length}`, label: 'Saved replays' })}
                </div>
              )}

              {!online && (examplesChosen ? examples.examples === null : groups.answer === null) ? null : examplesChosen ? (
                // The examples come from a read of their own: the visitor's own list failing does not hide them.
                online && (examples.error || examplesStalled)
                  ? <LoadProblem className={styles.error} message={examples.error ? EXAMPLES_FAILED : EXAMPLES_STALLED} onRetry={examples.retry} />
                  : examples.examples !== null && exampleRows.length === 0
                    ? <p className={styles.none}>No example run is stored on this server.</p>
                    : examples.examples !== null && shownExamples.length === 0
                      ? <NoMatch layout={layout} words={filters.q ? `No run matches “${filters.q}”.` : 'No run was made in this range.'}
                        keyWords={filters.q ? 'Clear search' : 'Show all runs'}
                        onKey={() => change(filters.q ? { q: undefined } : { range: undefined })} />
                      : listOf(shownExamples, { loading: examples.examples === null, restart: `examples:${examples.attempt}`,
                        caption: `Example runs, ${shownExamples.length.toLocaleString()}`, label: 'Example runs' })
              ) : online && (listError || listPhase === 'stalled') ? (
                <LoadProblem className={styles.error} message={listError ? RUNS_FAILED : RUNS_STALLED} onRetry={retryLibrary} />
              ) : !listLoading && ownRows.length === 0 ? (
                // Rows of the browser's own groups that match stand above: no "nothing matches" under them.
                // An empty answer to the list asked before says nothing of the one asked now.
                groups.fresh && filtersActive && headBrowser.length === 0 && headSaved.length === 0 ? (
                  <NoMatch
                    layout={layout}
                    words={filters.q ? `No run matches “${filters.q}”.` : rangeActive(range) ? 'No run was made in this range.' : 'No run matches these filters.'}
                    keyWords={filters.q ? 'Clear search' : rangeActive(range) ? 'Show all runs' : 'Show all runs'}
                    onKey={() => change(filters.q ? { q: undefined } : { range: undefined, scenarioId: undefined, mode: undefined, actorConfigHash: undefined })}
                  />
                ) : null
              ) : (
                listOf(ownRows, { loading: groups.loading, restart: listRead, caption: `Your runs, ${(groups.answer?.total ?? 0).toLocaleString()}`, firstKey: choosing?.key ?? null })
              )}
              {pastLast && pastLast.page === page && <p className={styles.said} role="status">{pastLast.words}</p>}
              {!examplesChosen && groups.answer && groups.countFresh && (
                <Pager page={page} count={groups.answer.pageCount} total={groups.answer.total} pageSize={filters.limit ?? PAGE_SIZE}
                  phone={phone} onPage={(n) => setFilters({ ...filters, offset: (n - 1) * (filters.limit ?? PAGE_SIZE) })} />
              )}

              <p className={styles.foot} role="note">
                {KEPT_FOOT}{' '}
                <a className={styles.link} href={WHERE_RUNS_ARE_KEPT_HREF} target="_blank" rel="noreferrer">{WHERE_RUNS_ARE_KEPT}</a>
              </p>
            </div>
          )}
          {/* With the open run at the full width the list is not drawn: the second run's problem stands over the run. */}
          {selected && fullWidth && partnerProblem}
          {shownRun && !(choosing && !wide) && renderOpen(shownRun, fullWidth)}
        </div>
      )}

      <p className={styles.said} role="status">{deletedSaid ? 'Run deleted.' : ''}</p>
      {deletedSaid && <p className={styles.deleted} aria-hidden="true">Run deleted.</p>}

    </div>
  );
}

/** Two rows in the order of one column, ascending. */
/** The outcomes in the order a sort by outcome reads them, as the server orders its own rows. */
const OUTCOME_RANK: Record<LibraryRow['outcome']['kind'], number> = { failed: 1, none: 2, ranked: 3, stopped: 4, verdict: 5, tie: 5 };

/**
 * Two rows of the browser's own groups in the list's order, as the server
 * orders its rows: a figure the run does not record last in either
 * direction, an outcome by its kind, its name and its turn, and the newest
 * first among equals.
 */
function compareRows(a: LibraryRow, b: LibraryRow, by: RunSortKey, order: RunSortOrder): number {
  const dir = order === 'asc' ? 1 : -1;
  const ties = b.createdAt - a.createdAt;
  const figures = (x: number | undefined, y: number | undefined) => {
    if (x === undefined || y === undefined) return x === y ? ties : x === undefined ? 1 : -1;
    return dir * (x - y) || ties;
  };
  switch (by) {
    case 'scenario': return dir * a.scenario.localeCompare(b.scenario) || ties;
    case 'leaders': return dir * (a.leaderCount - b.leaderCount) || ties;
    case 'turns': return figures(a.turns, b.turns);
    case 'cost': return figures(a.costUSD, b.costUSD);
    // A time of zero or less is none recorded, as its cell says, and comes last.
    case 'runtime': return figures(a.durationMs !== undefined && a.durationMs > 0 ? a.durationMs : undefined, b.durationMs !== undefined && b.durationMs > 0 ? b.durationMs : undefined);
    case 'outcome': {
      const name = (outcome: LibraryRow['outcome']) => ('name' in outcome ? outcome.name : '');
      const turn = (outcome: LibraryRow['outcome']) => ('turn' in outcome ? outcome.turn : 0);
      return dir * ((OUTCOME_RANK[a.outcome.kind] ?? 2) - (OUTCOME_RANK[b.outcome.kind] ?? 2)
        || name(a.outcome).localeCompare(name(b.outcome))
        || turn(a.outcome) - turn(b.outcome)) || ties;
    }
    default: return dir * (a.createdAt - b.createdAt);
  }
}

/** A list the filters left empty: the list's frame (the table's header) over one outlined row, the sentence and its key. */
function NoMatch({ words, keyWords, onKey, layout }: { words: string; keyWords: string; onKey: () => void; layout: RunTableLayout }) {
  const online = useOnline();
  return (
    <div className={styles.noMatch}>
      <RunTable rows={[]} caption="Your runs, 0" onOpen={() => undefined} layout={layout} />
      <div className={styles.outlined} aria-hidden="true" />
      <p className={styles.none} role="status">{words}</p>
      <button type="button" className={styles.showAll} disabled={!online} aria-label={online ? undefined : offlineName(keyWords, online)} onClick={onKey}>{keyWords}</button>
    </div>
  );
}

/**
 * A first visit: the sentence on how a visitor's own runs get here, the
 * server's example runs as rows, and from desktop width the first example
 * (or the one opened) open beside them. On a phone and a tablet nothing is
 * open until a row is pressed, and then the run takes the tab's width.
 */
function FirstVisit({ wide, examples, stalled, rows, selectedKey, explicit, problem, closed, onOpen, choosing, choosingLine, renderOpen }: {
  /** The tab is wide enough to show a run beside the list. */
  wide: boolean;
  examples: ReturnType<typeof useExampleRuns>;
  /** The examples' read has waited past the stall time: it gives way to Retry. */
  stalled: boolean;
  rows: LibraryRow[];
  selectedKey: string | null;
  /** A run a link names that is not an example: it opens in place of the example a first visit opens by itself. */
  explicit: LibraryRow | null;
  /** A link's run that did not load, said over the examples with its Retry. */
  problem: React.ReactNode;
  closed: boolean;
  onOpen: (row: LibraryRow) => void;
  /** The first run while a second is picked. */
  choosing: LibraryRow | null;
  /** The line over the list while a second run is picked. */
  choosingLine: React.ReactNode;
  /** The open run's panel, or the two runs side by side. */
  renderOpen: (row: LibraryRow, fullWidth: boolean) => JSX.Element;
}) {
  const navigate = useDashboardNavigation();
  const online = useOnline();
  const openKey = selectedKey ?? (wide && !closed ? rows[0]?.key ?? null : null);
  const open = explicit ?? rows.find(row => row.key === openKey) ?? null;
  // While a second run is picked the list takes the width on a phone and a tablet.
  const fullWidth = Boolean(open) && !wide && !choosing;
  const runTabHref = createDashboardTabHref(window.location.href, 'quickstart');
  const none = examples.examples !== null && rows.length === 0;
  const toRunTab = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate('quickstart');
  };
  // The key that starts a run of the visitor's own, beside the line that says what one costs and takes.
  const startKey = <a href={runTabHref} className={styles.startKey} onClick={toRunTab}>Start a run</a>;

  return (
    <div className={styles.split} data-open={open ? 'true' : undefined}>
      {!fullWidth && (
        <div className={styles.listColumn}>
          <p className={styles.sentence} data-text="body">
            Runs you start on the{' '}
            <a href={runTabHref} className={styles.link} onClick={toRunTab}>Run tab</a>{' '}are kept here.{rows.length > 0 ? ' Open one of these to see what a finished run looks like.' : ''}
          </p>
          {problem}
          {!online && <p className={styles.offline} role="status">{examples.examples === null ? OFFLINE_EXAMPLES : OFFLINE_LIST}</p>}
          {!online && examples.examples === null ? null : online && (examples.error || stalled) ? (
            <LoadProblem className={styles.error} message={examples.error ? EXAMPLES_FAILED : EXAMPLES_STALLED} onRetry={examples.retry} />
          ) : none ? (
            <div className={styles.startRow}>
              <p className={styles.none}>No example run is stored on this server.</p>
              {startKey}
            </div>
          ) : (
            <>
            {choosingLine}
            <RunTable
              rows={rows}
              loading={examples.examples === null}
              restart={`examples:${examples.attempt}`}
              caption={`Example runs, ${rows.length.toLocaleString()}`}
              label="Example runs"
              openKey={open?.key ?? null}
              onOpen={onOpen}
              firstKey={choosing?.key ?? null}
            />
            {rows[0] && (
              <div className={styles.startRow}>
                <p className={styles.runCost}>{runCostWords(rows[0])}</p>
                {startKey}
              </div>
            )}
            </>
          )}
        </div>
      )}
      {open && !(choosing && !wide) && renderOpen(open, fullWidth)}
    </div>
  );
}

/**
 * What a run costs and takes, from the first example: "A run like this
 * example takes about 4 min and costs about $0.68 in model calls."
 */
function runCostWords(example: LibraryRow): string {
  const time = example.durationMs !== undefined && Number.isFinite(example.durationMs) && example.durationMs > 0 ? timeFigure(example.durationMs) : null;
  const cost = example.costUSD !== undefined && Number.isFinite(example.costUSD) ? costWords(example.costUSD) : null;
  if (time && cost) return `A run like this example takes about ${time} and costs about ${cost} in model calls.`;
  if (time) return `A run like this example takes about ${time}.`;
  if (cost) return `A run like this example costs about ${cost} in model calls.`;
  return 'A run of your own is kept here once it ends.';
}
