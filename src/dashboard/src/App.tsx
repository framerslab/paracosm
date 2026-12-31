import { RunExportProvenanceContext } from './components/shared/RunReportDownloads';
import { AiWrittenPage } from './components/shared/AiWritten';
import { useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef, createContext, useContext, Component, type ReactNode, type ErrorInfo, type MouseEvent as ReactMouseEvent } from 'react';
import { ThemeProvider } from './theme/ThemeProvider';
import { useScenario, type ScenarioClientPayload } from './hooks/useScenario';
import { PAGE_TITLE } from './components/quickstart/first-screen/words';
import { clearRunLaunchHandoff, readRunLaunchHandoff } from './scenario-sync';
import { ADMIN_TOKEN_HEADER, ADMIN_TOKEN_WHERE, adminTokenState, clearAdminToken, dropUnsendableAdminToken, readAdminToken, subscribeAdminToken } from './admin-token';
import { deriveLabels } from './hooks/useScenarioLabels.helpers';
import { RUN_LET_GO, useSSE, type AskToLetGo, type SimEvent } from './hooks/useSSE';
import { forkLeader, ownAbort, withoutHistoryAborts } from './hooks/forkHistory';
import { useRunPlayhead } from './hooks/useRunPlayhead';
import { usePlaybackEvents } from './hooks/usePlaybackEvents';
import { pairPlaybackIdentity, restoreAsk } from './hooks/playbackEvents';
import { runningTurnLine } from './components/sim/runLine';
import { computeGameState, useGameState, type GameState } from './hooks/useGameState';
import { useGamePersistence } from './hooks/useGamePersistence';
import { useLocalHistory } from './hooks/useLocalHistory';
import { useLoadPreview, type UseLoadPreviewApi } from './hooks/useLoadPreview';
import { inferScenarioIdentity } from './hooks/useLoadPreview.helpers';
import { useLoadFromUrl } from './hooks/useLoadFromUrl';
import { writeClipboardText } from './hooks/writeClipboardText';
import {
  parseAutoloadParam,
  parseDestinationTabParam,
  parseLoadUrlParam,
} from './hooks/useLoadFromUrl.helpers';
import {
  buildReplayShareUrl,
  findLatestSavedSessionId,
} from './hooks/shareUrl.helpers';
import { useDashboardDropZone } from './hooks/useDashboardDropZone';
import { buildReplayHref } from './components/layout/LoadMenu.helpers';
import { LoadPreviewModal } from './components/layout/LoadPreviewModal';
import { LoadFromHostModal } from './components/layout/LoadFromHostModal';
import { DropZoneOverlay } from './components/layout/DropZoneOverlay';
import { useForgeToasts } from './hooks/useForgeToasts';
import { useTerminalToast } from './hooks/useTerminalToast';
import { useSimSavedToast } from './hooks/useSimSavedToast';
import { useShareLink } from './hooks/useShareLink';
import { ShareLinkNote } from './components/shared/ShareLinkNote';
import { useLaunchState } from './hooks/useLaunchState';
import { isPairVerdict } from './components/sim/PairVerdict';
import { isJudgedPairVerdict } from './components/sim/verdict-stats';
import { pairResultWords, VerdictBanner } from './components/layout/VerdictBanner';
import { VerdictModal } from './components/layout/VerdictModal';
import { leaveReplay, ReplayBanner, ReplayNotFoundBanner, useReplayLine } from './components/layout/ReplayBanner';
// EventLogPanel + BranchesTab are now rendered inside SettingsPanel +
// StudioTab as sub-tabs; App.tsx no longer needs them at top level.
import { BranchesProvider } from './components/branches/BranchesContext';
import { BranchesSyncer } from './components/branches/BranchesSyncer';
import { FinishedCohortCompare, QuickstartView } from './components/quickstart/QuickstartView';
import type { RunEntry } from './components/quickstart/first-screen/StartBand';
import { twinUsageShown, type TwinLaunch } from './components/quickstart/first-screen/effectiveLaunch';
import { sendEvent, sendRunEvent } from './analytics/send';
import { useCitationRegistry, CitationRegistryContext } from './hooks/useCitationRegistry';
import { useToolRegistry, ToolRegistryContext } from './hooks/useToolRegistry';
import { ForgeViewProvider } from './components/forge/ForgeViewProvider';
import { runActionsAnchor, TopBar } from './components/layout/TopBar';
import { ServerFactsProvider, useServerFacts } from './components/quickstart/first-screen/useServerFacts';
import { NO_CHANGE_SAVED, OPEN_NO_CHANGE, OPEN_WITH_CHANGE } from './components/quickstart/first-screen/words';
import { withEdit, type EditRequest } from './components/studio/editScenario';
import { TAB_NAMES } from './components/layout/frameWords';
import { LibraryTab, loadTabsWhenIdle, ReportView, SettingsPanel, StudioTab, SwarmViz, tabNear } from './tabCode';
import { ProviderErrorBanner } from './components/layout/ProviderErrorBanner';
// Toolbar merged into TopBar
import { SimView } from './components/sim/SimView';
import type { RunNotOpened } from './components/sim/VerdictKeys';
import { PairRunHead, TWIN_HEAD, type RunHeadAction } from './components/sim/PairRunHead';
import { EmptyTab } from './components/layout/EmptyTab';
import { useOnline } from './components/quickstart/first-screen/useOnline';
import { useMediaQuery } from './components/viz/grid/useMediaQuery';
import type { RunArtifact } from '../../engine/schema/index.js';
import {
  entryTwinHref, forgetKeptTwin, forgetRunningTwin, isNoChange, keepRunningTwin, keepTwinForReload, noteTwinOnEntry, readRunningTwin, TWIN_FILE_KIND, twinArtifactOf, twinFileName, twinScenarioStamp,
} from './components/digital-twin/keptTwin';
import { askTwinAgain, offerTwinFields, TWIN_CHANGE_FIELD } from './components/digital-twin/twinCardAsks';
import { engineFailed, failureCause, failureLine, providerFailure, type TwinFailure } from './components/digital-twin/twinFailure';
import { baselineRefusal, baselineRun, mayHaveBaseline, otherRunOf } from './components/digital-twin/twinBaseline';
import type { TwinFailure as LaunchFailure } from './components/digital-twin/launchTwin';
import { useBaselineStart } from './components/digital-twin/useBaselineStart';
import { holdSavedTwin, useSavedTwin } from './components/digital-twin/useSavedTwin';
import { aboutParts, arrivedTurns, twinAbout, type TwinInputs } from './components/digital-twin/twinTurns';
import type { TwinOtherKey, TwinPhase, TwinRunViewProps } from './components/digital-twin/TwinRunView';
import { twinTitle } from './components/digital-twin/twinWords';
import { readTabRun } from './tab-run';
import { ChatPanel } from './components/chat/ChatPanel';
import { ChatLinksContext, type ChatLinks } from './components/chat/TalkWithLink';
import { noteLinkOrigin } from './components/chat/chatEvents';
import { namedVerdict } from './components/shared/leaderNames';
import { holdsPeople } from './components/chat/chatRun';
import { useTalkBeside, type TalkKey } from './components/chat/useTalkBeside';
import type { WipeOutcome } from './components/settings/StoredData';
import { markKeyRefused } from './components/settings/refusedKeys';
// The About tab has no panel here: setActiveTab sends it to the landing page at /
import { PageFoot } from './components/layout/PageFoot';
import { FEED_FAILURE_HOLD_MS } from './components/layout/lazyTab';
import { LoadingPlace, useHeldFor } from './components/shared/Loading';
import { RunStatusBar } from './components/layout/RunStatusBar';
import { RunStatusBarPlaceholder } from './components/layout/RunStatusBarPlaceholder';
import { ToastProvider, useToast } from './components/shared/Toast';
import { ShortcutsOverlay } from './components/shared/ShortcutsOverlay';
import { HowItWorksCard } from './components/quickstart/first-screen/HowItWorksCard';
import { RunTurnsProvider } from './components/quickstart/first-screen/runTurns';
import { askForLeaders } from './components/quickstart/first-screen/askedLeaders';
import { readRunPick } from './components/quickstart/first-screen/runPick';
import { searchWithSize } from './components/quickstart/first-screen/runSize.helpers';
import {
  createDashboardTabHref,
  createChatPlaceHref,
  createRunSectionHref,
  createScenarioLeadersHref,
  createSettingsKeyHref,
  createToolLogHref,
  createWatchPlaceHref,
  createWatchTurnHref,
  DASHBOARD_TABS,
  getDashboardTabAndSubFromHref,
  getRunSectionFromHref,
  RUN_LEADERS_REQUEST,
  withoutUnknownRunSection,
  withoutReportTurn,
  withoutWatchTurn,
  type DashboardTab,
  type RunSection,
} from './tab-routing';
import styles from './App.module.scss';
import { endOnePressWait, onePressAsked, readExamples, RUN_KEY_PRESSED_AT } from './components/quickstart/first-screen/onePress';

// Scenario context available to all components. Exported so SSR tests
// can wrap their renders with a stubbed scenario value without booting
// the full App tree.
export const ScenarioContext = createContext<ScenarioClientPayload | null>(null);
export function useScenarioContext() {
  const ctx = useContext(ScenarioContext);
  if (!ctx) throw new Error('useScenarioContext must be used within App');
  return ctx;
}

const ScenarioReadyContext = createContext(true);

/**
 * True once GET /scenario has answered and ScenarioContext holds the server's
 * active scenario, not the Mars fallback the page starts on. A control that
 * starts a run waits for it. A render given a scenario directly, outside App,
 * has it ready.
 */
export function useScenarioReady() {
  return useContext(ScenarioReadyContext);
}

/** Whether GET /scenario has failed since its last answer, and a way to ask again at once. */
export interface ScenarioLoad {
  failed: boolean;
  /** Asks for the scenario now; settles when that answer is in. */
  retryNow(): Promise<void>;
}
const ScenarioLoadContext = createContext<ScenarioLoad>({ failed: false, retryNow: () => Promise.resolve() });

/**
 * The scenario's load state: `failed` is true from a failed GET /scenario
 * until one succeeds, while the page retries by itself. Outside App the
 * scenario never failed.
 */
export function useScenarioLoad(): ScenarioLoad {
  return useContext(ScenarioLoadContext);
}

/**
 * Where a navigation lands. `logTool` opens the Settings tab's Event Log
 * filtered to that forged tool's events by its whole name (a trace's Show
 * in Event Log); `logActor` keeps the log to
 * that actor's events, since two actors of a run can forge tools of one name.
 * `edit` opens Studio's creator on a scenario (Edit this scenario), as a step
 * of its own in the page's history.
 */
export interface DashboardNavigationOptions {
  logTool?: string;
  logActor?: string;
  edit?: EditRequest;
}
type DashboardNavigate = (tab: Exclude<DashboardTab, 'about'>, options?: DashboardNavigationOptions) => void;
const DashboardNavigationContext = createContext<DashboardNavigate | null>(null);
export function useDashboardNavigation() {
  const ctx = useContext(DashboardNavigationContext);
  if (!ctx) throw new Error('useDashboardNavigation must be used within App');
  return ctx;
}

const RunStartContext = createContext<(runKey?: string) => void>(() => {});
/**
 * What a Run control calls once the server has taken its run (the /setup
 * answer carries a redirect, or its status is ok): App leaves the Digital
 * Twin views, which the new run replaces on the SIM tab. A run the server
 * refuses replaces nothing, so the control does not call it then. A fork,
 * which opens in this page, passes its run key for the finish notices.
 */
export function useRunStart() {
  return useContext(RunStartContext);
}

/**
 * Decide whether a generic sim-error toast should be suppressed because
 * the persistent provider-error banner already describes the same issue.
 *
 * Quota / auth exhaustion can produce multiple sim_error SSE events as
 * downstream calls reject after the banner already fired. Without this
 * filter, users saw one banner plus 5-10 red "Simulation Error" toasts
 * for the same underlying problem.
 */
function isRedundantProviderErrorToast(
  errMessage: string,
  bannerKind: 'quota' | 'auth' | 'rate_limit' | 'network' | 'unknown',
): boolean {
  const lower = errMessage.toLowerCase();
  // Signals that the toast text is about a provider/HTTP failure. If it
  // matches ANY of these AND the banner is one of the terminal kinds,
  // suppress — otherwise let it through (could be a real unrelated bug).
  const isProviderShaped =
    /\b(401|402|403|429|500|502|503|504)\b/.test(errMessage) ||
    lower.includes('exceeded your current quota') ||
    lower.includes('insufficient_quota') ||
    lower.includes('credit_balance_too_low') ||
    lower.includes('quota_exceeded') ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('overloaded_error') ||
    lower.includes('invalid_api_key') ||
    lower.includes('authentication_error') ||
    lower.includes('too many requests') ||
    lower.includes('api key') ||
    lower.includes('provider error') ||
    lower.includes('openai') ||
    lower.includes('anthropic');
  const bannerCoversIt = bannerKind === 'quota' || bannerKind === 'auth' || bannerKind === 'rate_limit';
  return isProviderShaped && bannerCoversIt;
}

/**
 * Read the `?replay=<id>` query param. Used to switch the SSE source
 * from the live /events feed to /sessions/:id/replay so the dashboard
 * can show a stored sim instead of triggering a new one. Re-runs on
 * popstate so back/forward navigation toggles replay mode without a
 * full page reload. `onHistoryStep` is told each step of the browser's own
 * Back and Forward first, before the page shows what the address names.
 */
function useReplaySessionId(onHistoryStep: { readonly current: () => void }): string | null {
  const [id, setId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('replay');
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = (event: PopStateEvent) => {
      if (event.isTrusted) onHistoryStep.current();
      setId(new URLSearchParams(window.location.search).get('replay'));
    };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [onHistoryStep]);
  return id;
}

/**
 * Brings a turn's row of Watch's grid into view and moves focus to its
 * heading, for a run of three colonies or more: such a run has no playhead,
 * and its grid draws every turn. Watch draws the grid when its tab opens
 * (its code may still be on its way), so the row is looked for over the
 * next frames, about a second of them.
 *
 * @param turn The turn whose row is shown.
 * @param done Called once the row is shown, or when it never came.
 */
function showWatchTurnRow(turn: number, done: () => void, frames = 60): void {
  requestAnimationFrame(() => {
    const heading = document.getElementById(`turn-row-${turn}-h`);
    if (!heading || heading.getClientRects().length === 0) {
      if (frames > 0) showWatchTurnRow(turn, done, frames - 1);
      else done();
      return;
    }
    document.getElementById(`turn-row-${turn}`)?.scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
    done();
  });
}

/** The events of a page that holds no run of its own in another scenario. */
const NO_EVENTS: SimEvent[] = [];
/** A failed read of /admin-config for the server data gate is asked again after this long, then at twice the gap each time. */
const ADMIN_CONFIG_RETRY_FIRST_MS = 2_000;
/** The longest gap between two reads of /admin-config for that gate. */
const ADMIN_CONFIG_RETRY_MAX_MS = 15_000;
/** A digital twin's run the page holds nothing of: it is yet to open, or never did. */
const NO_TWIN_STATE = computeGameState([], false);
/** A read of the visitor's saved runs that failed while a saved twin is on screen is asked again at this gap. */
const SAVED_LIST_RETRY_MS = 5_000;
/** How many frames the page waits for a field of a tab that is opening: its code can be on its way. */
const FOCUS_FRAMES = 240;

/** Focuses a field of a tab that is about to open, once it stands there; a person who has moved on meanwhile keeps their place. */
function focusWhenShown(id: string, frames = FOCUS_FRAMES): void {
  requestAnimationFrame(() => {
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest('#tabpanel-sim')) return;
    const field = document.getElementById(id);
    if (field && field.getClientRects().length > 0) field.focus();
    else if (frames > 0) focusWhenShown(id, frames - 1);
  });
}

/** What the verdict banner reads for a fork that ran to its end: a fork runs one leader and gets no verdict. */
const FORK_ENDED: Record<string, unknown> = { skipped: true, reason: 'single_actor_fork' };

function AppContent() {
  const { scenario, ready: scenarioReady, failed: scenarioFailed, retryNow: retryScenario } = useScenario();
  const scenarioLoad = useMemo<ScenarioLoad>(() => ({ failed: scenarioFailed, retryNow: retryScenario }), [scenarioFailed, retryScenario]);
  // What the page does on a step of the browser's Back and Forward. Set below, where the Digital Twin's state is.
  const historyStepRef = useRef<() => void>(() => {});
  const replaySessionId = useReplaySessionId(historyStepRef);
  // The live feed shows a run only in the page's scenario: the server holds
  // one run for every visitor, whichever scenario each one picked.
  // What the page does when the server says it let go of the run the page
  // shows (run_cleared). Set below, where the Digital Twin's state is.
  const runClearedRef = useRef<(runKey: string) => void>(() => {});
  const handleRunCleared = useCallback((runKey: string) => runClearedRef.current(runKey), []);
  const [launchedRun, setLaunchedRun] = useState(readRunLaunchHandoff);
  const launchedRunKey = launchedRun?.runKey ?? null;
  // The Digital Twin this tab was running when the page was loaded again, read once: its run comes back on the feed.
  const [twinTakenUp] = useState(() => readRunningTwin(window.location.href, readTabRun()?.runKey ?? null));
  const sse = useSSE({
    replaySessionId, scenarioId: scenarioReady ? scenario.id : null, onRunCleared: handleRunCleared, launchedRunKey,
    ownRunKey: twinTakenUp?.runKey ?? null, ownRunCounted: twinTakenUp?.failure !== undefined,
  });
  const { reset: resetRun, followRun, leaveOwnRun } = sse;
  useEffect(() => {
    if (launchedRunKey !== null) clearRunLaunchHandoff(launchedRunKey);
  }, [launchedRunKey]);
  // The How it works card: the header's key opens and closes it on every
  // tab. Nothing opens it by itself.
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);
  // A turn Chat asked Watch to show in a run of three colonies or more,
  // until its row is shown: Watch opens such a run in the layout that has
  // turn rows, a run of more than 50 colonies included.
  const [watchTurnAsked, setWatchTurnAsked] = useState<number | null>(null);
  const howItWorksKeyRef = useRef<HTMLButtonElement | null>(null);
  const toggleHowItWorks = useCallback(() => {
    if (!howItWorksOpen) sendEvent('qs_how_open', {});
    setHowItWorksOpen(!howItWorksOpen);
  }, [howItWorksOpen]);
  const closeHowItWorks = useCallback(() => setHowItWorksOpen(false), []);

  // Global verdict banner. Closable by the user; a dismissal belongs to
  // the run it was made on, so the next run's banner shows, the same
  // winner and headline included.
  const [verdictDismissedKey, setVerdictDismissedKey] = useState<string | null>(null);
  const [verdictModalOpen, setVerdictModalOpen] = useState(false);

  // Escape closes the verdict modal. All other dashboard modals
  // (CostBreakdown, ShortcutsOverlay, ToolDetail, VerdictCard inline
  // modal) already have the same handler; this keeps keyboard
  // dismissal consistent across every overlay.
  useEffect(() => {
    if (!verdictModalOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setVerdictModalOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [verdictModalOpen]);

  // The page's title says what the page does, in the words of its
  // description (src/dashboard/index.html), whichever scenario is loaded.
  useEffect(() => {
    document.title = PAGE_TITLE;
  }, []);

  // The shown run's own end. A fork keeps its parent's finish in the page's
  // state, so a fork of a reopened or ended run is live until its own end.
  // A loaded file has neither key, and its finish is its own.
  const shownRunComplete = sse.isComplete && sse.finishRunKey === sse.runKey;
  // The verdict of the run the page shows. A fork that ran to its end has
  // none of its own: its banner says so, and `sse.verdict` stays its
  // parent's for Reports, the SIM tab and a saved file.
  const recordedVerdict = sse.verdictRunKey === sse.runKey ? sse.verdict : null;
  // The page reads a verdict with the leaders' names in the judge's words; a saved file and this browser's copy keep it as recorded.
  const readVerdict = useMemo(() => namedVerdict(sse.verdict), [sse.verdict]);
  const ownVerdict = recordedVerdict && readVerdict;
  /** The leader of a run that went on from a turn of an earlier one, whose verdict the page still holds; null for any other run. */
  const runAgain = useMemo(() => (recordedVerdict ? null : forkLeader(sse.events)), [recordedVerdict, sse.events]);
  const gameState = useGameState(sse.events, shownRunComplete, sse.results, ownVerdict);
  const runStarting = sse.runKey !== null && !shownRunComplete &&
    sse.events.some(event => event.type === 'status' && event.data?.phase === 'starting');
  // A run key's wait, handed on to the run's page, ends once that run draws, whichever tab is open,
  // so a later launch from the page shows its own wait and clock. The page a run key opened keeps
  // its wait to hand on: a run it held before the press is not the press's.
  const runDrawn = gameState.actorIds.length > 0 || gameState.isComplete;
  useEffect(() => { if (runDrawn && !onePressAsked()) endOnePressWait(); }, [runDrawn]);
  // Names the run the page shows, the same saved file loaded twice as two
  // runs. The Chat tab's threads start afresh for each run, and the
  // verdict's export key drops what it said about the run before.
  const shownRun = `${sse.runKey ?? ''}:${sse.loadedRuns}`;
  // A turn in the report's address is a turn of the run on screen. Another run that takes its place opens its own report
  // whole, unless the address names that run as a saved one, as Back and Forward do.
  const drawnRun = useRef<{ run: string; replay: string | null } | null>(null);
  useLayoutEffect(() => {
    const replay = new URL(window.location.href).searchParams.get('replay');
    const before = drawnRun.current;
    if (before !== null && before.run !== shownRun) {
      drawnRun.current = null;
      if (replay === null || replay === before.replay) {
        const whole = withoutReportTurn(window.location.href);
        if (whole !== window.location.href) window.history.replaceState(window.history.state, '', whole);
      }
    }
    if (runDrawn) drawnRun.current ??= { run: shownRun, replay };
  }, [shownRun, runDrawn]);
  // What the Digital Twin views read: the run this page started when the
  // page's own state is not it, and the page's state otherwise.
  const ownRunState = useGameState(sse.ownRun?.events ?? NO_EVENTS, sse.ownRun?.isComplete ?? false);
  const interventionState = sse.ownRun ? ownRunState : gameState;

  // Forge-attempt toast pipeline (sessionStorage + watermark + toasted-key
  // set). Three-layer gating extracted to hooks/useForgeToasts.ts; see
  // that file for the rationale.
  const { toast } = useToast();
  const serverFacts = useServerFacts();
  // The run actions menu's share note: the link, what became of the copy
  // and who can open it. It names one run's link, so whatever replaces the
  // run on screen clears it.
  const shareLink = useShareLink();
  const shareRunLink = shareLink.share;
  const clearShareLink = shareLink.clear;
  useForgeToasts({
    events: sse.events,
    replayDone: sse.replayDone,
    liveEventStart: sse.liveEventStart,
  });

  const citationRegistry = useCitationRegistry(gameState);
  const toolRegistry = useToolRegistry(gameState);
  const persistence = useGamePersistence(scenario.labels.shortName, {
    id: scenario.id,
    version: scenario.version,
    shortName: scenario.labels.shortName,
  });
  const history = useLocalHistory({ scenarioShortName: scenario.labels.shortName });
  // Initial tab + sub-tab from URL. Legacy ?tab=branches and ?tab=log
  // resolve to studio/settings with the matching sub-tab pre-selected
  // so old deep links keep working.
  const initialRoute = getDashboardTabAndSubFromHref(window.location.href);
  const [activeTab, setActiveTabState] = useState<DashboardTab>(initialRoute.tab);
  const [initialRunEntry] = useState<RunEntry>(() => {
    try {
      const from = new URL(document.referrer);
      if (from.origin === window.location.origin && (from.pathname === '/' || from.pathname === '/index.html')) {
        return 'from_landing';
      }
    } catch {
      // Direct navigation can have an empty referrer.
    }
    return 'direct';
  });
  const visitedOtherTab = useRef(initialRoute.tab !== 'quickstart');
  const runEntry = activeTab === 'quickstart' ? (visitedOtherTab.current ? 'from_tab' : initialRunEntry) : null;
  const pageRef = useRef<HTMLDivElement>(null);
  const tabHeadingRef = useRef<HTMLHeadingElement>(null);
  const focusTabHeading = useRef<DashboardTab | null>(null);
  useLayoutEffect(() => {
    if (activeTab !== 'quickstart') visitedOtherTab.current = true;
    if (pageRef.current) pageRef.current.scrollTop = 0;
    if (activeTab === focusTabHeading.current) {
      focusTabHeading.current = null;
      tabHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [activeTab]);
  const [studioInitialSubTab] = useState<'author' | 'branches'>(
    initialRoute.tab === 'studio' && initialRoute.sub === 'branches' ? 'branches' : 'author',
  );
  // Whether the page was loaded on an address that names Studio, read once:
  // the address names the tab in hand after every later change of tab.
  const [openedOnStudio] = useState(() => initialRoute.tab === 'studio');
  // The sub-tab the Settings tab opens on: its settings unless the URL
  // or a forged tool's Show in Event Log asks for the Event Log.
  const [settingsInitialSubTab, setSettingsInitialSubTab] = useState<'config' | 'log'>(
    initialRoute.tab === 'settings' && initialRoute.sub === 'log' ? 'log' : 'config',
  );
  // The Run tab's section, Simulation or Digital twin: the address names it
  // while Run is open, and the page keeps it while another tab is, so Run
  // opens the section it last showed. An address with a `make` that names
  // no section loses it and keeps the rest.
  const [runSection, setRunSectionState] = useState<RunSection>(() => getRunSectionFromHref(window.location.href));
  const runSectionRef = useRef(runSection);
  useEffect(() => {
    const cleaned = withoutUnknownRunSection(window.location.href);
    if (cleaned) window.history.replaceState(window.history.state, '', cleaned);
  }, []);
  const chooseRunSection = useCallback((section: RunSection) => {
    runSectionRef.current = section;
    setRunSectionState(section);
    window.history.replaceState(window.history.state, '', createRunSectionHref(window.location.href, section));
  }, []);
  const setActiveTab = useCallback((tab: DashboardTab) => {
    if (tab === 'about') {
      window.location.href = '/about';
      return;
    }
    if (tab === 'settings') setSettingsInitialSubTab('config');
    setActiveTabState(tab);
    const href = createDashboardTabHref(window.location.href, tab);
    window.history.replaceState(window.history.state, '', tab === 'quickstart' && runSectionRef.current === 'twin' ? createRunSectionHref(href, 'twin') : href);
  }, []);
  // The other tabs' code is asked for once this one is up, so a press shows its tab at once.
  useEffect(() => loadTabsWhenIdle(), []);
  // The back and forward keys can reach an entry another tab wrote (Chat
  // keeps one an opened person): the tab follows the address, which is left
  // as it is for that tab to read. Only the browser's own steps count; the
  // page's own nudges after it rewrote the replay leave the tab as it is.
  useEffect(() => {
    const onHistory = (event: PopStateEvent) => {
      if (!event.isTrusted) return;
      const { tab } = getDashboardTabAndSubFromHref(window.location.href);
      if (tab !== 'about') setActiveTabState(tab);
    };
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, []);
  const openReportTurn = useCallback((href: string) => {
    setActiveTabState('reports');
    window.history.replaceState(window.history.state, '', href);
  }, []);
  const changeFrameTab = useCallback((tab: DashboardTab) => {
    if (tab !== activeTab) {
      focusTabHeading.current = tab === 'settings' ? 'settings' : null;
      sendEvent('tab_change', { to: tab });
    }
    setActiveTab(tab);
  }, [activeTab, setActiveTab]);

  // The navigation components get. A trace's Show in Event Log opens the
  // Event Log with the tool's filter, and a toolbox actor's with that actor's:
  // the URL is written before the panel mounts, so EventLogPanel reads the
  // filter from it on its first render.
  const navigateTab = useCallback<DashboardNavigate>((tab, options) => {
    if (options?.logTool || options?.logActor) {
      setSettingsInitialSubTab('log');
      setActiveTabState('settings');
      window.history.replaceState(window.history.state, '', createToolLogHref(window.location.href, options.logTool ?? '', options.logActor));
      return;
    }
    if (options?.edit) {
      // In this page, so Back finds the run as it was left: one opened from
      // a file, or a file waiting for a live run to end, is held here alone.
      window.history.pushState(window.history.state, '', withEdit(createDashboardTabHref(window.location.href, 'studio'), options.edit));
      setActiveTabState('studio');
      return;
    }
    setActiveTab(tab);
  }, [setActiveTab]);
  // A trace's Show in Event Log: the Event Log on one actor's tool, or on
  // the actor's events alone when the tool's name is empty.
  const showToolLog = useCallback((toolName: string, actorName: string) => {
    navigateTab('settings', { logTool: toolName, logActor: actorName });
  }, [navigateTab]);

  // Direct deep-link to /sim?tab=about lands the user on the dashboard
  // with activeTab='about' but no rendering branch handles it (the
  // setActiveTab redirect only fires on user click). Without this
  // effect, the page renders blank below the topbar/tab-bar — caught
  // by the post-deploy click-through audit.
  useEffect(() => {
    if (activeTab === 'about') {
      window.location.href = '/about';
    }
  }, [activeTab]);

  const savedStop = sse.stoppedByReader && sse.finishRunKey === sse.runKey;
  // A run a provider error cut short ends on an aborted end frame, with no
  // sim_aborted of its own, so the file records that stop as well.
  const savedCut = sse.runKey !== null && sse.isAborted && sse.finishRunKey === sse.runKey;
  const cutReason = sse.providerError ? 'provider_error' : sse.abortReason?.reason ?? 'unknown';
  const handleSave = useCallback(() => {
    const started = performance.now();
    // The server drops a run the reader stopped with its later frames, so
    // the file records the Stop itself and reopens as a stopped run. A
    // fork's file keeps its history without the stop of the run it branched
    // from, which stays in that run's file, and carries the fork's own stop
    // alone. The page's own events stay as they came.
    const kept = withoutHistoryAborts(sse.events);
    const reason = savedStop ? 'user_aborted' : savedCut ? cutReason : null;
    const events: SimEvent[] = reason !== null && !ownAbort(kept)
      ? [...kept, { type: 'sim_aborted', leader: '', data: { reason } }]
      : kept;
    // Include verdict in the export so reload restores the end-of-sim
    // judgment (previously dropped — saves looked incomplete on load).
    // The version of the scenario the run played, as its first frame named
    // it, goes beside the file's scenario, so Edit this scenario can compare
    // it once the file is opened again.
    const played = sse.runFacts?.scenarioId === scenario.id ? sse.runFacts.sourceDigest : undefined;
    persistence.save(events, sse.results, sse.verdict, sse.provenance, played
      ? { id: scenario.id, version: scenario.version, shortName: scenario.labels.shortName, sourceDigest: played }
      : undefined);
    const usage = Object.keys(gameState.costByActor).length ? gameState.cost : undefined;
    sendRunEvent('simulation_saved', performance.now() - started, usage);
    toast('success', 'Saved', `${events.length} events${sse.verdict ? ' + verdict' : ''} saved to file.`);
  }, [savedStop, savedCut, cutReason, sse.events, sse.results, sse.verdict, sse.provenance, sse.runFacts, scenario, persistence, gameState.costByActor, gameState.cost, toast]);

  // Deep-link intent captured once at mount via useState lazy init.
  // Only populated when the initial URL has a valid `?load=<url>` param
  // — picker / DnD flows leave this empty so they retain their "always
  // land on sim" default. `destinationTab` lets a share link target a
  // non-sim tab (most commonly viz for r/dataisbeautiful-style social
  // shares); `autoload` skips the F9 preview modal so the share is
  // one-click. Setter unused — value is immutable for the session.
  const [deepLinkIntent] = useState<{
    destinationTab: DashboardTab | null;
    autoload: boolean;
  }>(() => {
    if (typeof window === 'undefined') return { destinationTab: null, autoload: false };
    const parsed = parseLoadUrlParam(window.location.href);
    if (!parsed.ok) return { destinationTab: null, autoload: false };
    return {
      destinationTab: parseDestinationTabParam(window.location.href, DASHBOARD_TABS),
      autoload: parseAutoloadParam(window.location.href),
    };
  });
  // Digital-twin artifact returned by /api/quickstart/simulate-intervention.
  // When set, Watch shows the twin's Result in the twin's own view
  // (TwinRunView.tsx) instead of the parallel-actor layout: a twin has one
  // leader, and no pair's or cohort's layout has a place for it. Cleared by
  // the Result's Clear key, and by leaveDigitalTwin.
  const [interventionArtifact, setInterventionArtifact] = useState<RunArtifact | null>(null);
  // While set, and with no artifact yet, Watch shows the twin's run as its
  // events arrive. It holds the subject and the change the run was started
  // with, which the view names before any of the run has come, and stays while
  // a stopped or a failed run stands there. Cleared when the artifact
  // arrives, when the visitor clears it, and by leaveDigitalTwin.
  const [interventionRunning, setInterventionRunning] = useState<(TwinInputs & { startedAt: number }) | null>(() => (twinTakenUp
    ? { subject: twinTakenUp.subject, intervention: twinTakenUp.intervention, startedAt: twinTakenUp.startedAt } : null));
  // The key of the Digital Twin run whose answer the page waits for, null
  // when it waits for none. The answer of a run the page has left (the
  // server took another run from the page, or the views were dismissed) is
  // dropped: the server goes on with the twin and still answers, and that
  // late answer would put the panel back over what the page shows since.
  const twinRunKeyRef = useRef<string | null>(twinTakenUp && !twinTakenUp.failure ? twinTakenUp.runKey : null);
  // The key of the run whose result the panel shows, null when it shows
  // none. The result is a view of that run. When the server says it let go
  // of the run (run_cleared: Delete server data, the visitor's Clear local
  // data in another tab, the server's held-run caps), the result leaves the
  // page with the feed's other views of the run: the server holds nothing
  // of it to show again.
  const twinResultKeyRef = useRef<string | null>(twinTakenUp?.failure ? twinTakenUp.runKey : null);
  // The launch of the twin the page shows: its run key and who pays, read
  // from the provider keys its request posted and never from what Settings
  // holds since. And the run key the server has named for that launch: the
  // stream's while the run is in flight, the answer's once it has come.
  // The twin's dollar, token and call figures show only for a launch on the
  // visitor's own key whose key the server named (twinUsageShown), on Watch,
  // at its result and in the status bar alike.
  const [twinLaunchHeld, setTwinLaunchHeld] = useState<TwinLaunch | null>(() => (twinTakenUp ? { runKey: twinTakenUp.runKey, payer: twinTakenUp.payer } : null));
  const [twinAcknowledged, setTwinAcknowledged] = useState<string | null>(null);
  // The key of the twin launched last until the server's stream names its
  // run. Kept when the page leaves the twin's views (a clear, a run loaded
  // from a file): its request is still out, and the run it opens replaces
  // the visitor's current one, so the Run tab's row stays locked until it
  // opens or its request settles.
  const [openingTwinKey, setOpeningTwinKey] = useState<string | null>(null);
  // The Digital Twin on Watch that stopped before its last turn, by its run
  // key: the reader's Stop that the server answered, or an answer that came
  // back cut short (the visitor's next run in another tab took the twin's
  // place, or the server ended it). Watch keeps the progress view with the
  // turns and events that arrived and says at which turn it stopped. A
  // stopped twin has no result: its answer holds what the engine had, not a
  // finished run's figures, so the page shows none of it. It holds for the
  // twin launched last alone (twinLaunchHeld).
  const [twinStop, setTwinStop] = useState<{ runKey: string; by: 'reader' | 'other' } | null>(null);
  // The Digital Twin on Watch that failed, and why: its request was refused
  // or never reached the server, its engine threw, or its model provider
  // ended it. Watch keeps what the run was given and the turns that arrived,
  // and writes the cause where the run was, with the way back and Try again.
  // `record` is what a run its provider ended answered with.
  const [twinFailure, setTwinFailure] = useState<(TwinFailure & { record?: RunArtifact }) | null>(
    () => (twinTakenUp?.failure ? { runKey: twinTakenUp.runKey, opened: true, ...twinTakenUp.failure } : null));
  const twinFailureNow = useRef(twinFailure);
  twinFailureNow.current = twinFailure;
  // The saved replay a twin's launch left for the live feed, put back if
  // that launch fails, so the visitor's replay address is not lost.
  const twinLeftReplayRef = useRef<string | null>(twinTakenUp?.baselineOf ?? null);
  // The saved run the page's own run is a baseline for: the same subject with
  // its change left out, started from that run's Result. It stands beside the
  // new run, and comes back where the server refuses that one.
  const [baselineOf, setBaselineOf] = useState<string | null>(twinTakenUp?.baselineOf ?? null);
  const baselineOfNow = useRef(baselineOf);
  const nameFirstRun = useCallback((id: string | null) => {
    baselineOfNow.current = id;
    setBaselineOf(id);
  }, []);
  const forgetTwinLaunch = useCallback(() => {
    setTwinLaunchHeld(null);
    setTwinAcknowledged(null);
    nameFirstRun(null);
    // The twin's result is leaving the page, or never came: a reload opens it no more, and this entry names it no more.
    forgetKeptTwin();
    noteTwinOnEntry(null);
  }, [nameFirstRun]);
  runClearedRef.current = (runKey: string) => {
    if (runKey !== twinResultKeyRef.current) return;
    twinResultKeyRef.current = null;
    setInterventionRunning(null);
    setInterventionArtifact(null);
    setTwinFailure(null);
    setTwinStop(stop => (stop?.runKey === runKey ? null : stop));
    forgetTwinLaunch();
  };
  // Leaves the Digital Twin views on the SIM tab for what replaces them: a
  // run the server took from one of the page's Run controls, a Quickstart
  // launch, a run loaded from a file or from history, or a clear of the
  // page's local data. A run the server refuses replaces nothing. The feed
  // stops showing the twin's run as the page's own, as a dismiss does.
  const leaveDigitalTwin = useCallback(() => {
    twinRunKeyRef.current = null;
    twinResultKeyRef.current = null;
    setInterventionRunning(null);
    setInterventionArtifact(null);
    setTwinFailure(null);
    forgetTwinLaunch();
    leaveOwnRun();
  }, [leaveOwnRun, forgetTwinLaunch]);
  // Back or Forward to an entry of a saved run, with a twin of the page's own on top: the page shows that run alone, so
  // its turns are never drawn as the twin's. Forward to the entry of a twin's Result opens it from its saved run.
  historyStepRef.current = () => {
    const twinHere = interventionRunning !== null || interventionArtifact !== null;
    if (new URL(window.location.href).searchParams.has('replay')) {
      if (twinHere) leaveDigitalTwin();
      return;
    }
    const saved = twinHere ? null : entryTwinHref(window.location.href, window.history.state);
    if (saved === null) return;
    noteTwinOnEntry(null);
    window.history.replaceState(window.history.state, '', saved);
  };

  // An accepted launch takes the visitor from saved playback to their
  // own live stream. Other tab changes keep the replay address intact.
  const showNewRun = useCallback((runKey?: string) => {
    // The new run waits on its own, not on a run key's wait the page was handed.
    endOnePressWait();
    leaveDigitalTwin();
    setLaunchedRun(runKey ? { runKey, usedVisitorKey: false } : null);
    const url = new URL(window.location.href);
    const wasReplay = url.searchParams.has('replay');
    url.searchParams.delete('replay');
    window.history.replaceState(window.history.state, '', createWatchTurnHref(url.toString(), null));
    if (wasReplay) window.dispatchEvent(new PopStateEvent('popstate'));
  }, [leaveDigitalTwin]);

  // A run on this page's feed is running. A kept run or a run file loaded
  // now would take the stream's next events into it, so loading waits until
  // the run ends. A launch whose first frame has not come is not held: that
  // frame opens a new run, which replaces what the page shows.
  const runLive = gameState.isRunning;
  const runLiveRef = useRef(runLive);
  runLiveRef.current = runLive;

  // A run loaded from a file, or restored from this browser's history, while
  // the address names a saved replay: the address keeps that replay's id,
  // and the events on screen are no longer its events. Chat asks a saved run
  // by its id, so it is told the id only while the replay is what the page
  // shows. A load is the feed's next loaded run; a source the feed takes
  // after it (the replay read again) is one more, and the id holds again.
  const [loadedOverReplay, setLoadedOverReplay] = useState<{ replay: string; runs: number } | null>(null);
  const replayNow = useRef(replaySessionId);
  replayNow.current = replaySessionId;
  const loadedRunsNow = useRef(sse.loadedRuns);
  loadedRunsNow.current = sse.loadedRuns;
  const noteLoadedRun = useCallback(() => {
    setLoadedOverReplay(replayNow.current ? { replay: replayNow.current, runs: loadedRunsNow.current + 1 } : null);
  }, []);
  const replayOnScreen = replaySessionId !== null
    && !(loadedOverReplay?.replay === replaySessionId && loadedOverReplay.runs === sse.loadedRuns)
    ? replaySessionId
    : null;
  // A finished digital twin whose answer the page does not hold: a saved
  // replay, a run loaded from a file or from this browser's history, or the
  // feed's own run where its first frame names it a twin's (one that ended in
  // the page's scenario before a reload, or in another tab). Its results hold
  // the twin's artifact, and Watch shows it in the twin's own view, as it
  // shows the result of a twin the page ran, and plays the run's own turns.
  const liveTwin = interventionRunning !== null || interventionArtifact !== null;
  const keptRunShown = replayOnScreen !== null || sse.runKey === null || sse.runFacts?.kind === 'intervention';
  const keptTwinArtifact = useMemo(
    () => (!liveTwin && keptRunShown ? twinArtifactOf(sse.results) : null),
    [liveTwin, keptRunShown, sse.results],
  );
  // A saved twin's replay says what it is in its first frame. Until its
  // result has come, Watch holds its loading shapes: the two-column layout
  // has no place for a twin.
  const twinPending = !liveTwin && replayOnScreen !== null && keptTwinArtifact === null
    && sse.runFacts?.kind === 'intervention' && !sse.feedRead;
  // The twin's artifact on Watch: the answer to the run the page made, else the kept twin's.
  const twinArtifactShown = interventionArtifact ?? keptTwinArtifact;
  // The events of the twin the page ran, as its own stream brought them: the
  // run's own state when it is in another scenario than the page's, else the
  // page's while the feed is on that run.
  const twinFeedShown = sse.ownRun !== null || (twinLaunchHeld !== null && sse.runKey === twinLaunchHeld.runKey);
  const twinFeedEvents = !twinFeedShown ? NO_EVENTS : sse.ownRun ? sse.ownRun.events : sse.events;
  const twinFeedNow = useRef<GameState>(NO_TWIN_STATE);
  twinFeedNow.current = twinFeedShown ? interventionState : NO_TWIN_STATE;
  // The saved run of the twin whose result stands on the page, once the
  // server has saved it (`sim_saved` on the run's stream). The tab keeps its
  // id while the result stands, so a reload opens the twin again by its saved
  // run's address (keptTwin.ts). Every way the result leaves the page forgets
  // it (forgetTwinLaunch).
  const twinSavedId = interventionArtifact !== null ? findLatestSavedSessionId(twinFeedEvents) : null;
  useEffect(() => {
    if (twinSavedId === null) return;
    keepTwinForReload(twinSavedId);
    noteTwinOnEntry(twinSavedId);
  }, [twinSavedId]);
  // The line over a saved run, one state for its place on every tab and the run actions menu that shows it again.
  const { shown: replayLineShown, change: changeReplayLine } = useReplayLine(replaySessionId);
  const showReplayLine = useCallback(() => changeReplayLine('open'), [changeReplayLine]);

  // Hold a Studio file until the live feed ends. A subsequent file
  // selection clears the queue before it reads or opens the new file.
  const queuedStudioRun = useRef<File | null>(null);
  const localFileSelection = useRef(0);
  const studioFileOpener = useRef<HTMLButtonElement | undefined>(undefined);
  const loadPreview: UseLoadPreviewApi = useLoadPreview({
    pickFile: async () => {
      const file = await persistence.pickFile();
      if (file) beginLocalFile();
      return file;
    },
    parseFile: persistence.parseFile,
    currentScenario: { id: scenario.id, name: scenario.labels.name },
    onConfirm: ({ events, results, verdict, provenance, file, source }) => {
      if (runLiveRef.current) {
        if (source === 'studio') queuedStudioRun.current = file;
        toast('info', 'Run in progress', 'A run file opens once the run on screen ends.');
        return;
      }
      leaveDigitalTwin();
      const fileScenario = loadPreview.state.kind === 'preview' ? inferScenarioIdentity(loadPreview.state.data).id : undefined;
      // A file Watch saved names the version its run played beside its scenario.
      const stamp = loadPreview.state.kind === 'preview' ? (loadPreview.state.data as { scenario?: { sourceDigest?: unknown } } | null)?.scenario : undefined;
      const fileFacts = fileScenario && typeof stamp?.sourceDigest === 'string'
        ? { payer: 'unknown' as const, scenarioId: fileScenario, sourceDigest: stamp.sourceDigest }
        : null;
      noteLoadedRun();
      sse.loadEvents(events, results, verdict, provenance, fileScenario, fileFacts);
      clearShareLink();
      toast('info', 'Loaded', `${events.length} events loaded.`);
      // Respect the share-link's `?tab=` when it was specified alongside
      // `?load=` — falls back to 'sim' for picker / DnD loads and for
      // share links that didn't pin a tab. 'about' is excluded because
      // landing on / would discard the just-loaded sim state.
      const target = source === 'link' ? deepLinkIntent.destinationTab : null;
      if (source === 'studio') {
        if (activeTab === 'sim') tabHeadingRef.current?.focus({ preventScroll: true });
        else focusTabHeading.current = 'sim';
      }
      setActiveTab(target && target !== 'about' ? target : 'sim');
    },
    onError: (reason) => {
      toast('error', 'Load Failed', reason);
    },
  });
  function beginLocalFile(opener?: HTMLButtonElement) {
    studioFileOpener.current = opener;
    const selection = ++localFileSelection.current;
    queuedStudioRun.current = null;
    loadPreview.cancel();
    return () => selection === localFileSelection.current;
  }

  const previewStudioRun = useCallback(async (file: File) => {
    let reason: string | undefined;
    await loadPreview.openFromFile(file, { source: 'studio', onError: detail => { reason = detail; } });
    return reason;
  }, [loadPreview.openFromFile]);

  const openStudioRun = async (file: File) => {
    if (runLiveRef.current) {
      queuedStudioRun.current = file;
      return;
    }
    return previewStudioRun(file);
  };

  useEffect(() => {
    const file = queuedStudioRun.current;
    if (runLive || !file) return;
    queuedStudioRun.current = null;
    void previewStudioRun(file).then((reason) => {
      if (reason) toast('error', 'Load Failed', reason);
    });
  }, [runLive, previewStudioRun, toast]);

  // A URL fetch can finish after the visitor has picked or dropped a
  // one-off file. The visitor's selection takes precedence over the link.
  const loadFromUrl = useLoadFromUrl({
    openFromFile: (file) => {
      if (localFileSelection.current === 0) return loadPreview.openFromFile(file, { source: 'link' });
    },
    onInfo: (title, body) => toast('info', title, body),
    onError: (title, body) => toast('error', title, body),
  });

  // ?autoload=1 share-link path: when the F9 preview is ready AND the
  // initial URL asked for auto-confirm, fire confirm once and clear the
  // flag. Without this, social-share viewers would see a "Load run?"
  // modal asking them to click before the viz appears — defeats the
  // one-click share. `consumed` guards against re-firing if state ever
  // cycles back through 'preview' for a subsequent picker / DnD load,
  // and `linkFileRef` confirms only the file the link fetched.
  const autoloadConsumedRef = useRef(false);
  useEffect(() => {
    if (autoloadConsumedRef.current) return;
    if (!deepLinkIntent.autoload) return;
    if (loadPreview.state.kind !== 'preview') return;
    if (loadPreview.state.source !== 'link') return;
    autoloadConsumedRef.current = true;
    loadPreview.confirm();
  }, [deepLinkIntent.autoload, loadPreview.state.kind, loadPreview]);

  // Drag-and-drop a .json save file anywhere on the dashboard. Uses the
  // same preview + parse pipeline as the file-picker flow.
  const dropZone = useDashboardDropZone({
    onFile: (file) => {
      beginLocalFile();
      return loadPreview.openFromFile(file);
    },
    onError: () => {
      toast('error', 'Unsupported file', 'Only .json simulation files supported.');
    },
    onMultipleFiles: (totalCount) => {
      toast('info', 'Multi-file drop', `Loaded first of ${totalCount} files; ignoring the rest.`);
    },
  });

  const handleClear = useCallback(() => {
    // Clears every browser-side cache the dashboard owns (localStorage
    // event cache, SSE in-memory state, the user-triggered-run gate), with
    // an admin token saved or not. On the server it touches only this
    // browser's own run: POST /clear lets go of it, and stops it when it
    // is running, so a reload does not replay the events just
    // cleared. The question says so. Run history, saved sessions and
    // output files are Delete server data's, a separate item in the same
    // menu (handleWipeServer below). Settings asks in its own row and calls
    // clearRunOnScreen.
    if (!confirm(
      'Clear local data? This wipes the in-browser simulation buffer + cached events for this dashboard.\n\n' +
      "It also lets go of this browser's run on the server, and stops it if it is running.\n\n" +
      'Run history, saved sessions, and on-disk artifact files are kept.\n\n' +
      'Cannot be undone.',
    )) return;
    persistence.clearCache();
    // Before the twin's views go: the reset names the twin the page waits for.
    sse.reset();
    leaveDigitalTwin();
    setUserTriggeredRun(false);
    setLaunchedRun(null);
    toast('info', 'Local data cleared', 'In-browser caches wiped. Server-stored runs are unchanged.');
    setActiveTab('settings');
  }, [persistence, sse, toast, leaveDigitalTwin]);

  // Clear on the run on screen, in Settings: the row has asked, and says what
  // became of it, so there is no dialog and no toast here. The page's view
  // empties now; the answer is the one request to the server, for the row to
  // send, and to send again when it was not answered.
  const clearRunOnScreen = useCallback((): AskToLetGo => {
    persistence.forgetCache();
    // Before the twin's views go: it names the twin the page waits for.
    const letGo = sse.emptyPage();
    leaveDigitalTwin();
    setUserTriggeredRun(false);
    setLaunchedRun(null);
    return letGo;
  }, [persistence, sse.emptyPage, leaveDigitalTwin]);

  // Delete server data shows only where the server takes admin writes and
  // this browser holds an admin token. The token is watched (Settings saves
  // and clears it, a refused call clears it); /admin-config is asked once a
  // token is there, so a browser without one sends no extra request.
  const [adminTokenSaved, setAdminTokenSaved] = useState(() => adminTokenState() !== 'none');
  useEffect(() => subscribeAdminToken(() => setAdminTokenSaved(adminTokenState() !== 'none')), []);
  // A request that fails, or is answered with an error, is asked again
  // after 2 seconds, then at twice the gap up to 15, and at once when the
  // run actions menu or the Settings controls open, so one failed request
  // does not hide the item for the rest of the page load.
  const [serverAdminWrite, setServerAdminWrite] = useState<boolean | null>(null);
  const [adminConfigAsk, setAdminConfigAsk] = useState(0);
  const adminConfigFailedRef = useRef(false);
  const adminConfigGapRef = useRef(ADMIN_CONFIG_RETRY_FIRST_MS);
  useEffect(() => {
    if (!adminTokenSaved || serverAdminWrite !== null) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const failed = () => {
      if (!live) return;
      adminConfigFailedRef.current = true;
      const gap = adminConfigGapRef.current;
      adminConfigGapRef.current = Math.min(gap * 2, ADMIN_CONFIG_RETRY_MAX_MS);
      retry = setTimeout(() => {
        adminConfigFailedRef.current = false;
        setAdminConfigAsk(n => n + 1);
      }, gap);
    };
    adminConfigFailedRef.current = false;
    fetch('/admin-config')
      .then(res => (res.ok ? res.json() : null))
      .then((config: { adminWrite?: unknown } | null) => {
        if (!live) return;
        if (!config) return failed();
        adminConfigGapRef.current = ADMIN_CONFIG_RETRY_FIRST_MS;
        setServerAdminWrite(config.adminWrite === true);
      })
      .catch(failed);
    return () => {
      live = false;
      if (retry !== undefined) clearTimeout(retry);
    };
  }, [adminTokenSaved, serverAdminWrite, adminConfigAsk]);
  const handleRunActionsOpen = useCallback(() => {
    if (!adminConfigFailedRef.current) return;
    adminConfigFailedRef.current = false;
    setAdminConfigAsk(n => n + 1);
  }, []);

  /**
   * The server wipe, POST /admin/data/wipe with the admin token: the
   * server's stored runs, saved sessions and run output files, for every
   * visitor. It also drops every finished run the server holds for the
   * live feed, and tells each page showing one (run_cleared), this page
   * included, so those views empty: a page left showing a run the server
   * has deleted would show data the wipe was asked to remove, and could
   * not reload it. Runs in progress are kept. Answers what became of it, in
   * words, for the menu's toast and for the row in Settings; the question is
   * asked before.
   */
  const wipeServerData = useCallback(async (adminToken: string): Promise<WipeOutcome> => {
    const kept = (words: string, refused = false): WipeOutcome => ({ tone: 'info', title: 'Server data kept', words, refused });
    const unsendable = dropUnsendableAdminToken(adminToken);
    if (unsendable) return kept(unsendable);
    try {
      const res = await fetch('/admin/data/wipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [ADMIN_TOKEN_HEADER]: adminToken },
        body: JSON.stringify({ wipeRuns: true, wipeSessions: true, wipeOutput: true }),
      });
      if (res.ok) {
        const body = await res.json() as { wiped: { runs: number; sessions: number; outputFiles: number } };
        return {
          tone: 'info',
          title: 'Server data deleted',
          words: `${body.wiped.runs} runs, ${body.wiped.sessions} sessions and ${body.wiped.outputFiles} files deleted on the server.`,
        };
      }
      if (res.status === 401) {
        // The token no longer matches the server's ADMIN_TOKEN: drop it and
        // say where it is entered. A token entered since the request went
        // out is not the refused one, and stays; the words say which.
        clearAdminToken(adminToken);
        return readAdminToken()
          ? kept('Server data not deleted: the server refused the admin token this request was sent with. A newer token is saved in this browser; choose Delete server data again to try with it.')
          : kept(`Server data not deleted: the admin token was refused and has been cleared. ${ADMIN_TOKEN_WHERE}`, true);
      }
      if (res.status === 403) return kept('Admin writes are off on this server.');
      if (res.status === 503) return kept('Admin writes are on but no ADMIN_TOKEN is set on the server.');
      const err = await res.json().catch(() => ({} as { error?: string }));
      const detail = err.error ?? `HTTP ${res.status}`;
      // An error of the server's own. The wipe deletes store by store
      // and restores nothing, so what it deleted before the error
      // stays deleted: the data is not reported as kept.
      return res.status >= 500
        ? {
          tone: 'error',
          title: 'Server error while deleting',
          words: `The server reported an error while deleting (${detail}). It may have deleted some of its data before the error.`,
        }
        : kept(`Server data not deleted: ${detail}`);
    } catch (err) {
      // The request did not complete, or its answer could not be read. The
      // server may have deleted its data all the same, so neither outcome
      // is claimed.
      return {
        tone: 'info',
        title: 'Deletion not confirmed',
        words: `Whether the server's data was deleted is not known: its answer did not arrive or could not be read (${err instanceof Error ? err.message : String(err)}).`,
      };
    }
  }, []);

  const sayWiped = useCallback(({ tone, title, words }: WipeOutcome) => toast(tone, title, words), [toast]);

  // Delete server data in the run actions menu: asked in a dialog, answered in a toast.
  const handleWipeServer = useCallback(async () => {
    const adminToken = readAdminToken();
    if (!adminToken) return;
    if (!confirm(
      'Delete server data? This asks the server to delete its stored runs, saved sessions and run output files, for every visitor of this server, not only this browser.\n\n' +
      'Pages showing a finished run this server holds, this one included, empty their view of it. A run in progress keeps running.\n\n' +
      "Clear local data, a separate item, clears this browser's cached data.\n\n" +
      'Cannot be undone.',
    )) return;
    sayWiped(await wipeServerData(adminToken));
    setActiveTab('settings');
  }, [sayWiped, wipeServerData]);

  // Local dismiss flag for the provider-error banner. Lives outside useSSE
  // so dismissing hides the current banner without clearing the underlying
  // sse.providerError state (which stays available to programmatic readers
  // and any later "why did my run fail?" logic). Reset when the error
  // resolves (e.g. key fixed, sim re-run successfully).
  const [bannerDismissed, setBannerDismissed] = useState(false);
  useEffect(() => {
    // If the error state clears (sim reset), also clear the dismiss flag
    // so the banner reappears on a fresh problem.
    if (!sse.providerError) setBannerDismissed(false);
  }, [sse.providerError]);

  // Show simulation errors as toasts — but suppress toasts that are
  // already covered by the persistent provider-error banner. Quota /
  // auth exhaustion fires ONE banner but CAN emit follow-up generic
  // sim_error messages (e.g. when a leader's run promise eventually
  // rejects after provider_error fired). Without dedup, users saw the
  // banner AND a flurry of "Simulation Error: 429 ... exceeded your
  // current quota" toasts for the same underlying issue, which they
  // correctly read as spam.
  //
  // Heuristic: if the banner is active, silently swallow any toast
  // whose text clearly describes the same class of failure (quota,
  // auth, rate-limit, or provider/HTTP wording). Real non-provider
  // errors (validation, runtime JS errors) still toast through.
  const lastErrorCount = useRef(0);
  useEffect(() => {
    if (sse.errors.length <= lastErrorCount.current) return;
    const newErrors = sse.errors.slice(lastErrorCount.current);
    lastErrorCount.current = sse.errors.length;
    // A digital twin's failure is said on Watch, where its run was, and by a notice of its own on any other tab.
    if (twinLaunchHeld !== null && sse.runKey === twinLaunchHeld.runKey) return;
    const banner = sse.providerError;
    for (const err of newErrors) {
      if (banner && isRedundantProviderErrorToast(err, banner.kind)) {
        // Skip — the sticky banner already tells the user about this.
        continue;
      }
      const short = err.length > 120 ? err.slice(0, 120) + '...' : err;
      toast('error', 'Simulation Error', short);
    }
  }, [sse.errors, sse.providerError, sse.runKey, twinLaunchHeld, toast]);

  // Narrative event/outcome toasts were removed. Event titles, descriptions,
  // and per-leader outcome verdicts are already shown in the sim flow column
  // and the stats bar. Surfacing them again as transient pop-ups produced
  // walls of jargon ("Safe Success", "Safe Failure") and narrative text
  // that read as alerts but carried no actionable signal. Toasts are now
  // reserved for operational UX only: save, load, clear, copy, launch,
  // launch-stalled, rate-limited, and simulation errors. The server's
  // `replay_done` SSE marker stays in place for future transient UX.

  const handleCopySummary = useCallback(() => {
    // Generalised to N actors. Pair runs render the existing two-actor
    // summary with an inline "Key Divergence" callout when both actors
    // share an event; cohort runs (3+ actors) render one section per
    // actor with no divergence note (pairwise divergence isn't
    // meaningful across N).
    const actorTitle = (scenario.labels.actorNoun ?? 'actor').replace(/^./, (c: string) => c.toUpperCase());
    const labels = deriveLabels(scenario);
    const lines: string[] = [
      `## ${scenario.labels.name} — Simulation Report`,
      `**Turns**: ${gameState.turn}/${gameState.maxTurns} | **Seed**: ${gameState.seed} | **${labels.Time}**: ${gameState.time}`,
    ];

    for (let i = 0; i < gameState.actorIds.length; i++) {
      const actorId = gameState.actorIds[i];
      const side = gameState.actors[actorId];
      // Use 1-based index for the fallback so cohorts past 26 actors
      // don't get non-letter ASCII characters where the slot letter
      // should go. Pair runs still read "Commander A / B" because the
      // ActorBar / leader-detail panels carry the alphabetic slot
      // label separately.
      const name = side?.leader?.name || `${actorTitle} ${i + 1}`;
      const archetype = side?.leader?.archetype || '';
      const unit = side?.leader?.unit || '';
      lines.push(
        '',
        `### ${name}${archetype ? ` (${archetype})` : ''}`,
        `Unit: ${unit} | Pop: ${side?.metrics?.population ?? '?'} | Morale: ${side?.metrics ? Math.round(side.metrics.morale * 100) : '?'}% | Deaths: ${side?.deaths ?? 0}`,
        `Tools forged: ${side?.tools ?? 0} | Citations: ${side?.citations ?? 0} | Decisions: ${side?.decisions ?? 0}`,
      );
    }

    if (gameState.actorIds.length === 2) {
      const a = gameState.actors[gameState.actorIds[0]];
      const b = gameState.actors[gameState.actorIds[1]];
      if (a?.event && b?.event && a.event.turn === b.event.turn) {
        lines.push('', '### Key Divergence');
        lines.push(`Same event "${a.event.title}" at T${a.event.turn}.`);
      }
    }

    lines.push('', `Generated by Paracosm (paracosm.sh)`);

    // A page with no clipboard (plain http at a network address) gets the
    // same failure toast as a refused one.
    writeClipboardText(lines.join('\n')).then(() => {
      toast('success', 'Copied', 'Simulation summary copied to clipboard.');
    }).catch(() => {
      toast('error', 'Copy Failed', 'Clipboard access denied.');
    });
  }, [gameState, scenario, toast]);

  // Sharable session id for the currently visible run. Two sources:
  //   1. The replay query param when the user landed via a share link,
  //      while that replay is what the page shows.
  //   2. The latest `sim_saved` event with status='saved' from the
  //      server's autoSaveOnComplete pass.
  // Stays null until one of those exists so the TopBar's Share menu
  // item stays hidden for fresh / in-flight sims that haven't yet
  // produced a sharable id.
  const currentSessionId = replayOnScreen ?? findLatestSavedSessionId(sse.events);
  // The run actions menu acts on a digital twin where the run the page holds
  // is a twin's (a kept one, or one just run in the page's scenario), and on
  // Watch while a twin's result stands there. Its link then opens the twin on
  // Watch, where its result is, and its Save writes the twin's own file: the
  // run a page holds beside a twin of another scenario is not what is on
  // Watch.
  const pageRunIsTwin = keptTwinArtifact !== null || twinPending
    || (interventionArtifact !== null && sse.ownRun === null && twinFeedShown);
  const menuOnTwin = pageRunIsTwin || (interventionArtifact !== null && activeTab === 'sim');
  // Reports sets a run's leaders side by side under a verdict. A twin has one
  // leader and no judge, running or finished, so Reports says where it is.
  const reportsOnTwin = pageRunIsTwin || (interventionRunning !== null && sse.ownRun === null && twinFeedShown);
  // The saved run a twin's Copy link names: the one the page ran, once the server has kept it, or the one the address
  // replays. A twin opened from a file has none the server is known to hold.
  const twinLinkId = interventionArtifact !== null ? twinSavedId
    : replayOnScreen ?? (sse.runKey !== null ? findLatestSavedSessionId(sse.events) : null);
  const sharedSessionId = menuOnTwin ? twinLinkId : currentSessionId;

  // Copy a deep link that opens the current run on the viz tab. Used
  // for social shares (r/dataisbeautiful etc.) where viewers click
  // straight through to the swarm visualization with no upload step.
  // The note names one run's link: it goes when the run on screen is
  // another one or none (a new run, a cleared page, leaving a replay).
  useEffect(() => {
    clearShareLink();
  }, [sharedSessionId, clearShareLink]);
  // A reset (RUN, Clear local data, clearing history) empties the page's
  // events and can keep the replay parameter, so the session id above
  // does not change; an empty page clears the note too.
  const pageHoldsEvents = sse.events.length > 0;
  useEffect(() => {
    if (!pageHoldsEvents) clearShareLink();
  }, [pageHoldsEvents, clearShareLink]);
  const handleShareViz = useCallback(() => {
    if (!sharedSessionId) return;
    shareRunLink(buildReplayShareUrl(window.location.origin, sharedSessionId, menuOnTwin ? 'sim' : 'viz'));
  }, [sharedSessionId, menuOnTwin, shareRunLink]);

  // App-level "launching" state: persists across tab navigation so the
  // user can submit /setup, switch to viz/chat/etc., come back to sim,
  // and still see the spinner instead of the empty-state Run button.
  // Local SimView state was being lost on unmount, which made the user
  // think nothing happened and click Run again.
  //
  // Initial value reads a localStorage handoff flag set by Quickstart
  // (and any other launch path that uses window.location.href to
  // navigate to /sim). Without this, a Quickstart Run → page reload →
  // /sim?tab=sim mount has launching=false, no events yet, and SSE
  // already connected → SimView falls into the empty Watch state for 2-5s while the server queues + emits the first
  // event. The flag clears in a useEffect once the first event lands
  // OR after a 30s safety timeout so a stuck launch doesn't pin the
  // spinner forever. A saved run's page opens on that run, whatever launch the flag was left by.
  const [launching, setLaunching] = useState(() => {
    if (typeof window === 'undefined' || replaySessionId !== null) return false;
    try { return window.localStorage.getItem('paracosm:launchPending') === '1'; }
    catch { return false; }
  });

  // Accumulator for /chat turn cost + tokens. Folded into the run status bar's
  // `cost` prop so users see the real run-plus-chat total spend. Prior
  // behaviour: footer only counted simulation cost, chat turns billed
  // invisibly. Reset to zero whenever the sim event list empties —
  // that is the canonical "fresh session" signal (both handleClear and
  // fresh-mount routes through it).
  const [chatUsage, setChatUsage] = useState<{ totalTokens: number; costUSD: number; calls: number }>({
    totalTokens: 0,
    costUSD: 0,
    calls: 0,
  });
  const handleChatUsage = useCallback((usage: { totalTokens: number; costUSD: number }) => {
    setChatUsage(prev => ({
      totalTokens: prev.totalTokens + (usage.totalTokens || 0),
      costUSD: Math.round((prev.costUSD + (usage.costUSD || 0)) * 10000) / 10000,
      calls: prev.calls + 1,
    }));
  }, []);
  // Zero the chat-usage accumulator when the sim is cleared. Detecting
  // a clear via events.length going to zero keeps this decoupled from
  // the specific handleClear implementation — if Clear gains new side
  // effects or a new code path empties the buffer, chatUsage still
  // resets correctly without additional wiring.
  const prevEventsLenRef = useRef(sse.events.length);
  useEffect(() => {
    const prev = prevEventsLenRef.current;
    const curr = sse.events.length;
    prevEventsLenRef.current = curr;
    if (prev > 0 && curr === 0) {
      setChatUsage({ totalTokens: 0, costUSD: 0, calls: 0 });
    }
  }, [sse.events.length]);

  useLaunchState({
    launching,
    setLaunching,
    isRunning: gameState.isRunning,
    isComplete: sse.isComplete,
    sseStatus: sse.status,
    eventsCount: sse.events.length,
  });

  const [runStartedInPage, setUserTriggeredRun] = useState(false);
  // The hand-off and a fork both name the exact live run that may
  // show finish notices. A cold load, a saved replay or a replacement run
  // from another tab does not inherit that permission.
  const userTriggeredRun = runStartedInPage || (
    replaySessionId === null && launchedRunKey !== null && launchedRunKey === sse.runKey
  );

  // Handlers for the digital-twin intervention path: declared here so
  // setUserTriggeredRun is in scope.
  //
  // Start: fires the moment the visitor runs a twin. We reset prior SSE
  // state, follow the run by its key and token so its events show whichever
  // scenario it is in and whichever visitor id the browser holds when it
  // opens, switch to Watch at once (so its turns show as they arrive), and
  // keep the subject and the change it was started with, which the twin's
  // view names before the run has sent anything. It returns the reset's
  // /clear, which the card awaits before it starts the run: a /clear that
  // landed after the run opened would stop it.
  //
  // Result: the artifact landed, and the view turns to its Result (single
  // render pass; the artifact carries the subject and the change, so the
  // Result does not need what the run was started with).
  //
  // `firstRun` is the saved run this one is a baseline for: the page comes
  // back to it, whether or not the address held it, where this one does not start.
  const focusTwinHead = useRef(false);
  const handleInterventionStart = useCallback((payload: {
    runKey: string;
    runToken: string;
  } & TwinInputs, firstRun: string | null = null): Promise<void> => {
    endOnePressWait();
    const cleared = followRun(payload.runKey, payload.runToken, resetRun());
    twinRunKeyRef.current = payload.runKey;
    twinResultKeyRef.current = null;
    setInterventionArtifact(null);
    setInterventionRunning({ subject: payload.subject, intervention: payload.intervention, startedAt: Date.now() });
    setOpeningTwinKey(payload.runKey);
    focusTwinHead.current = true;
    // A launch takes the visitor from saved playback to their own live
    // stream, as a pair's does (showNewRun): the twin's frames come there.
    // The same twin tried again after a failure keeps the replay its first
    // launch left.
    const address = new URL(window.location.href);
    const leftReplay = address.searchParams.get('replay');
    if (firstRun !== null) twinLeftReplayRef.current = firstRun;
    else if (leftReplay !== null || twinFailureNow.current === null) twinLeftReplayRef.current = leftReplay;
    setTwinFailure(null);
    if (leftReplay !== null) {
      address.searchParams.delete('replay');
      window.history.replaceState(window.history.state, '', address.toString());
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    // A new run: who pays for it is not known until its request goes out.
    forgetTwinLaunch();
    nameFirstRun(firstRun);
    setUserTriggeredRun(true);
    setActiveTab('sim');
    return cleared;
  }, [resetRun, followRun, setActiveTab, forgetTwinLaunch, nameFirstRun]);
  // The launch of the run the page waits for, as its request goes out. The
  // launch of a run the page has left is dropped, as its answer is.
  const handleInterventionLaunch = useCallback((launch: TwinLaunch) => {
    if (launch.runKey !== twinRunKeyRef.current) return;
    setTwinLaunchHeld(launch);
    setTwinAcknowledged(null);
  }, []);
  // From Start's press on Simulation until its run opens or is refused. A
  // Start pressed while a twin shows keeps the twin's views; the twin's answer
  // or failure that comes meanwhile is kept where it is, and the page stays
  // on Simulation, where Start answers.
  const simulationStartingRef = useRef(false);
  const handleSimulationStarting = useCallback((starting: boolean) => {
    simulationStartingRef.current = starting;
  }, []);
  // A twin that ended before its last turn has no result: Watch keeps the
  // turns that arrived, stopped, and the page stays on the tab it is on.
  const keepTwinStopped = useCallback((runKey: string) => {
    twinRunKeyRef.current = null;
    twinResultKeyRef.current = runKey;
    twinLeftReplayRef.current = null;
    setTwinStop(stop => (stop?.runKey === runKey ? stop : { runKey, by: 'other' }));
  }, []);
  const feedRunKeyRef = useRef(sse.runKey);
  feedRunKeyRef.current = sse.runKey;
  const activeTabNow = useRef(activeTab);
  activeTabNow.current = activeTab;
  // A twin that failed stays on Watch with its cause, the turns that arrived
  // and what it was given. A run that never opened is waited for no more. On
  // another tab a notice says it in the words Watch has, and Watch holds the
  // rest.
  const failTwin = useCallback((runKey: string, failure: Omit<TwinFailure, 'runKey' | 'opened'> & { record?: RunArtifact }, opened: boolean) => {
    twinRunKeyRef.current = null;
    if (opened) twinResultKeyRef.current = runKey;
    else leaveOwnRun();
    setTwinFailure({ runKey, opened, ...failure });
    if (activeTabNow.current === 'sim') return;
    const lastTurn = arrivedTurns(twinFeedNow.current, failure.record ?? null).at(-1) ?? 0;
    toast('error', 'Digital twin failed', failureLine({ opened, cause: failure.cause }, lastTurn));
  }, [leaveOwnRun, toast]);
  // The Result of a run that ends while its visitor is on another tab takes focus as the page opens Watch on it.
  const focusTwinResult = useRef(false);
  const handleInterventionResult = useCallback((artifact: RunArtifact, runKey: string, acknowledged: string | null) => {
    if (runKey !== twinRunKeyRef.current) return;
    const cut = artifact as RunArtifact & { aborted?: unknown; providerError?: { kind?: unknown; provider?: unknown; message?: unknown } | null };
    // A twin its provider ended has no result to show: its answer holds what
    // the engine had when the provider stopped answering.
    if (cut.providerError) {
      setTwinAcknowledged(acknowledged);
      failTwin(runKey, { ...providerFailure(cut.providerError), record: artifact }, true);
      return;
    }
    // A twin that was stopped answers with what its engine had, marked
    // aborted.
    if (cut.aborted === true) {
      keepTwinStopped(runKey);
      return;
    }
    twinRunKeyRef.current = null;
    twinResultKeyRef.current = runKey;
    twinLeftReplayRef.current = null;
    setInterventionRunning(null);
    setInterventionArtifact(artifact);
    // The result is shown under the run key its answer names: one that
    // names none, or another run's, shows none of the run's spend.
    setTwinAcknowledged(acknowledged);
    setUserTriggeredRun(true);
    // The result waits on Watch while a Start pressed on Simulation is out.
    if (simulationStartingRef.current) return;
    focusTwinResult.current = activeTabNow.current !== 'sim';
    setActiveTab('sim');
  }, [setActiveTab, keepTwinStopped, failTwin]);
  // Run's Digital twin tab, whose card keeps its fields, with focus on the name of the change where it is asked for.
  const openTwinTab = useCallback((onChange: boolean) => {
    runSectionRef.current = 'twin';
    setRunSectionState('twin');
    setActiveTab('quickstart');
    if (onChange) focusWhenShown(TWIN_CHANGE_FIELD);
  }, [setActiveTab]);
  // A saved replay a launch left for the live feed goes back into the address, once nothing of the twin that failed shows.
  const giveBackReplay = useCallback(() => {
    const replay = twinLeftReplayRef.current;
    if (replay === null) return;
    twinLeftReplayRef.current = null;
    const back = new URL(window.location.href);
    back.searchParams.set('replay', replay);
    window.history.replaceState(window.history.state, '', back.toString());
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, []);
  const handleInterventionNoneLeft = useCallback(() => openTwinTab(false), [openTwinTab]);
  const handleInterventionDismiss = useCallback(() => {
    twinRunKeyRef.current = null;
    twinResultKeyRef.current = null;
    setInterventionRunning(null);
    setInterventionArtifact(null);
    setTwinFailure(null);
    forgetTwinLaunch();
    leaveOwnRun();
    // The saved run stays in Library; the twin's card is where another one is run.
    openTwinTab(false);
    giveBackReplay();
  }, [leaveOwnRun, openTwinTab, forgetTwinLaunch, giveBackReplay]);
  // Answers whether the page took the failure: the failure of a run it has
  // left says nothing, here or on the Digital twin tab.
  //
  // A run the server would not start (`refused`) leaves Watch, and the tab
  // says why above its Start, beside the fields, as Simulation's Start does.
  // A visitor who has gone elsewhere meanwhile stays there, with a notice. Any
  // other failure stands on Watch: the engine's own is of a run the server had
  // opened, whether or not its stream has named it here yet.
  //
  // A baseline that did not open leaves Watch to its first run, whose key says
  // why; one the server holds already is opened in its place.
  const showSavedBaseline = useRef<(savedId: string) => void>(() => undefined);
  const handleInterventionError = useCallback((message: string, runKey: string, refused = false, launch?: LaunchFailure): boolean => {
    if (runKey !== twinRunKeyRef.current) return false;
    const opened = runKey === feedRunKeyRef.current || engineFailed(message);
    if (baselineOfNow.current !== null && (refused || !opened)) {
      const savedId = launch?.baseline?.savedId;
      // Its first run was deleted meanwhile: there is no Result to come back to, nor a key to say why by.
      const firstGone = twinLeftReplayRef.current === null;
      const onWatch = activeTabNow.current === 'sim';
      leaveDigitalTwin();
      giveBackReplay();
      if (savedId) {
        showSavedBaseline.current(savedId);
        return true;
      }
      if (firstGone && onWatch) openTwinTab(false);
      if (firstGone || !onWatch) toast('error', 'The run with no change did not start', launch ? baselineRefusal(launch) : message);
      return true;
    }
    if (refused) {
      const tab = activeTabNow.current;
      leaveDigitalTwin();
      if (tab === 'sim') openTwinTab(false);
      else if (tab !== 'quickstart' || runSectionRef.current !== 'twin') toast('error', 'Digital twin did not start', message);
      giveBackReplay();
      return true;
    }
    failTwin(runKey, { cause: failureCause(message), again: true }, opened);
    return true;
  }, [failTwin, leaveDigitalTwin, openTwinTab, giveBackReplay, toast]);
  // A launch that left a saved replay and failed gives the replay back once the visitor leaves the failure on Watch: one
  // that failed while they were on another tab waits there until they have seen it.
  const failureSeen = useRef(false);
  useEffect(() => {
    if (twinFailure === null || activeTab === 'sim') {
      failureSeen.current = twinFailure !== null;
      return;
    }
    if (!failureSeen.current || twinLeftReplayRef.current === null) return;
    leaveDigitalTwin();
    giveBackReplay();
  }, [twinFailure, activeTab, leaveDigitalTwin, giveBackReplay]);
  // Leaves a twin the server has let go of while the page was loaded again. The first run of a baseline is what the page
  // has to show then.
  const leaveGoneTwin = useCallback(() => {
    leaveDigitalTwin();
    giveBackReplay();
  }, [leaveDigitalTwin, giveBackReplay]);
  // One that failed before the page was loaded again stands while the server holds its run, whose turns come back with it.
  useEffect(() => {
    if (!twinTakenUp?.failure || twinFailure?.runKey !== twinTakenUp.runKey) return;
    if (sse.feedRead && sse.runKey !== twinTakenUp.runKey && sse.ownRun === null) leaveGoneTwin();
  }, [twinTakenUp, twinFailure, sse.feedRead, sse.runKey, sse.ownRun, leaveGoneTwin]);
  // A twin that never opened leaves Watch to the next run the feed names: one another tab of this browser started.
  const feedRuns = gameState.isRunning;
  useEffect(() => {
    if (twinFailure === null || twinFailure.opened || !feedRuns) return;
    if (sse.runKey !== null && sse.runKey !== twinFailure.runKey) leaveDigitalTwin();
  }, [twinFailure, feedRuns, sse.runKey, leaveDigitalTwin]);
  // The twin whose answer was lost on its way here while the server went on
  // with the run, by its run key: the phone slept, the network changed, or a
  // proxy in front of the server gave up waiting for a long run. The run's
  // stream, which comes back by itself, brings the result its answer would
  // have, or says how the run ended, and Watch keeps the turns that arrived
  // meanwhile. A run the stream has not named may never have opened, so its
  // lost answer is a failure. The Digital twin tab's Start waits for the end
  // the stream brings: `ended` is told it, with the words of a failure.
  //
  // A page loaded again while its twin runs has no answer to wait for either,
  // and goes on with the run the same way: until the feed has said what run
  // it holds, the twin's view waits, and a run the server has let go of
  // meanwhile leaves the page.
  const [twinAnswerLost, setTwinAnswerLost] = useState<{ runKey: string; ended: (failure: string | null) => void } | null>(
    () => (twinTakenUp && !twinTakenUp.failure ? { runKey: twinTakenUp.runKey, ended: () => undefined } : null));
  const handleInterventionAnswerLost = useCallback((runKey: string): Promise<string | null> | null => {
    if (runKey !== twinRunKeyRef.current || runKey !== feedRunKeyRef.current) return null;
    return new Promise(ended => { setTwinAnswerLost({ runKey, ended }); });
  }, []);
  useEffect(() => {
    if (twinAnswerLost === null) return;
    const { runKey, ended } = twinAnswerLost;
    // The page stopped that run, left it, or started another since.
    if (twinRunKeyRef.current !== runKey) {
      setTwinAnswerLost(null);
      ended(null);
      return;
    }
    const onFeed = sse.runKey === runKey;
    const takenUp = twinTakenUp?.runKey === runKey;
    if (takenUp && !onFeed && sse.ownRun === null) {
      if (!sse.feedRead) return;
      setTwinAnswerLost(null);
      leaveGoneTwin();
      return;
    }
    const run = sse.ownRun ?? (onFeed ? { results: sse.results, errors: sse.errors, isComplete: shownRunComplete } : null);
    const artifact = twinArtifactOf(run?.results);
    if (!artifact && onFeed && run !== null && !run.isComplete) return;
    setTwinAnswerLost(null);
    const failure = !artifact && run?.errors.length ? `Intervention run failed: ${run.errors[0]}` : null;
    if (artifact) handleInterventionResult(artifact, runKey, runKey);
    else if (failure) handleInterventionError(failure, runKey);
    else if (onFeed && sse.providerError) failTwin(runKey, providerFailure(sse.providerError), true);
    // Another run took its place, or the server let it go.
    else keepTwinStopped(runKey);
    ended(failure);
    // `interventionRunning` and `twinStop` change when the page leaves the run or stops it, which ends the wait as well.
  }, [twinAnswerLost, twinTakenUp, interventionRunning, twinStop, sse.runKey, sse.feedRead, sse.ownRun, sse.results, sse.errors, sse.providerError, shownRunComplete, handleInterventionResult, handleInterventionError, keepTwinStopped, leaveGoneTwin, failTwin]);
  // While the twin runs, the stream names its run: the run's own frame
  // carries the key the launch was posted under.
  const streamRunKey = sse.runKey;
  useEffect(() => {
    if (interventionRunning !== null && twinLaunchHeld !== null && streamRunKey === twinLaunchHeld.runKey) {
      setTwinAcknowledged(streamRunKey);
    }
  }, [interventionRunning, twinLaunchHeld, streamRunKey]);
  // While a twin runs, and while one that failed stands on Watch, the tab keeps what it was started with and why it
  // failed, for a page loaded again meanwhile.
  const twinUnderWay = interventionRunning !== null && interventionArtifact === null && twinFailure === null
    && twinLaunchHeld !== null && twinStop?.runKey !== twinLaunchHeld.runKey;
  const twinFailedThere = twinFailure?.opened ? twinFailure : null;
  useEffect(() => {
    if (!twinUnderWay && twinFailedThere === null || interventionRunning === null || twinLaunchHeld === null) {
      forgetRunningTwin();
      return;
    }
    const failure = twinFailedThere && {
      cause: twinFailedThere.cause, again: twinFailedThere.again,
      ...(twinFailedThere.providerError ? { providerError: twinFailedThere.providerError } : {}),
    };
    keepRunningTwin({
      runKey: twinLaunchHeld.runKey, payer: twinLaunchHeld.payer, ...interventionRunning,
      ...(failure ? { failure } : {}), ...(baselineOf === null ? {} : { baselineOf }),
    });
  }, [twinUnderWay, twinFailedThere, interventionRunning, twinLaunchHeld, baselineOf]);
  // A first run deleted while its baseline is on the page is come back to no more: its address would show no run.
  const { rows: savedRows, status: savedRowsStatus } = serverFacts.sessions;
  const firstRunHeld = baselineOf !== null && (savedRowsStatus !== 'ready' || savedRows.some(row => row.id === baselineOf));
  useEffect(() => {
    if (baselineOf !== null && !firstRunHeld) twinLeftReplayRef.current = null;
  }, [baselineOf, firstRunHeld]);
  // A baseline that was stopped is kept nowhere: a page loaded again shows its first run.
  const stoppedBaselineOf = firstRunHeld && twinLaunchHeld !== null && twinStop?.runKey === twinLaunchHeld.runKey ? baselineOf : null;
  useEffect(() => {
    if (stoppedBaselineOf !== null) keepTwinForReload(stoppedBaselineOf);
  }, [stoppedBaselineOf]);
  // The twin launched last is open on the server once its stream names its run.
  useEffect(() => {
    if (openingTwinKey !== null && streamRunKey === openingTwinKey) setOpeningTwinKey(null);
  }, [openingTwinKey, streamRunKey]);
  const cohortResultIds = shownRunComplete && !sse.isAborted
    ? [...new Set(sse.results.flatMap(result => result?.artifact?.metadata?.runId ? [result.artifact.metadata.runId] : []))]
    : [];
  const cohortRunId = cohortResultIds.length > 2 ? cohortResultIds[0] : undefined;
  const forkEnded = sse.forkOutcome !== null && sse.forkOutcome.runKey === sse.runKey;
  const shownRunVerdict = ownVerdict ?? (forkEnded ? FORK_ENDED : null);
  // A Digital Twin can run in a different scenario and use its own event feed.
  // A kept twin (a saved replay, a file) is the page's own run, and reads the page's state.
  const showsDigitalTwin = liveTwin || keptTwinArtifact !== null || twinPending;
  // A twin the page runs or ran shows its own events alone: until its stream has named it, and for one that never
  // opened, the page's feed can hold another run of this browser's.
  const twinState = !liveTwin ? gameState : twinFeedShown && (twinFailure === null || twinFailure.opened) ? interventionState : NO_TWIN_STATE;
  // The conversation beside the run: on Watch and Visualization the one Chat
  // panel opens at the side of the colonies, over a run that has people (#728).
  // Chat reads the page's own state, so a digital twin that runs in a state of
  // its own, in another scenario than the page's, has nobody it can reach.
  const runHoldsPeople = useMemo(() => gameState.actorIds.some(id => holdsPeople(gameState.actors[id]?.events ?? [])), [gameState]);
  const talkFits = runHoldsPeople && (activeTab === 'viz' || activeTab === 'sim' && (!showsDigitalTwin || twinState === gameState));
  const talk = useTalkBeside(shownRun, talkFits);
  const talkKey: TalkKey | undefined = talkFits ? { open: talk.shown, toggle: talk.toggle, close: talk.close } : undefined;

  // A person's name on Watch, in Reports and on Visualization's person card
  // opens the conversation with them. Beside the run on Watch and
  // Visualization, where the address stays as it is, and on the Chat page from
  // Reports, whose address names the colony and the person, as choosing them
  // in Chat does: Chat reads it as it becomes the open tab. The link's own
  // address is the Chat page's on every tab. A saved run keeps the name it was
  // opened by, and the visitor's own live run is named `live`.
  const chatRunName = replaySessionId ? null : sse.runKey ? 'live' : null;
  // A run loaded from a file or restored from this browser's history has no
  // address of its own, and the address may still name the replay it
  // replaced: its names open the conversation in the page, and are no links to
  // open elsewhere, where another run would answer to the same id.
  const chatRunDetached = replayOnScreen === null && (replaySessionId !== null || !sse.runKey);
  const chatPlaceOf = useCallback((agentId: string | null, colony: number) => (
    createChatPlaceHref(window.location.href, { run: chatRunName, colony, agent: agentId })
  ), [chatRunName]);
  const openChatPage = useCallback((agentId: string | null, colony: number) => {
    window.history.replaceState(window.history.state, '', chatPlaceOf(agentId, colony));
    setActiveTab('chat');
  }, [chatPlaceOf, setActiveTab]);
  const openTalk = talk.open;
  const chatLinks = useMemo<ChatLinks>(() => ({
    hrefFor: (agentId, colony) => (chatRunDetached ? null : chatPlaceOf(agentId, colony)),
    open: (agentId, colony, from = null) => {
      if (talkFits) openTalk(from, { agentId, colony });
      else openChatPage(agentId, colony);
    },
    beside: talk.press,
    leaderOf: colony => {
      const id = gameState.actorIds[colony];
      return id === undefined ? undefined : gameState.actors[id]?.leader?.name || id;
    },
    settlement: scenario.labels.settlementNoun || 'colony',
  }), [chatPlaceOf, chatRunDetached, talkFits, openTalk, openChatPage, talk.press, gameState.actorIds, gameState.actors, scenario.labels.settlementNoun]);

  // Visualization's older person card: by the person's id and colony where the
  // card knows them, as any link does, else by name on the Chat page. That
  // address carries the name in its hash (`#chat=Name`), as links to older
  // runs do, and ChatPanel reads it as it changes.
  const navigateToChat = useCallback((colonistName: string, agentId?: string, colony?: number) => {
    noteLinkOrigin('viz');
    if (agentId && colony !== undefined) {
      chatLinks.open(agentId, colony);
      return;
    }
    window.location.hash = `chat=${encodeURIComponent(colonistName)}`;
    setActiveTab('chat');
  }, [chatLinks, setActiveTab]);
  // Clear on a kept twin's result. The run goes from the page alone, and a
  // saved replay is left as Leave the replay leaves it. The server is asked
  // for nothing, so the saved run stays in Library; the Run tab opens on
  // Digital twin, where the next one is run.
  const handleKeptTwinDismiss = useCallback(() => {
    sse.dropRun();
    if (replaySessionId !== null) leaveReplay();
    openTwinTab(false);
  }, [replaySessionId, sse.dropRun, openTwinTab]);
  // The twin's run file: the file Save writes (the run's events, and its
  // artifact among its results), marked a digital twin's and stamped with the
  // twin's own scenario. It opens again from Studio's Choose a file and from
  // a drop on the dashboard, in this view. With none of the run's events on
  // the page there is no file to write, and the key is not shown.
  const twinFileEvents = liveTwin ? twinFeedEvents : sse.events;
  const twinFileLeader = twinState.actorIds[0] ?? '';
  const handleTwinDownload = useCallback(() => {
    if (!twinArtifactShown || twinFileEvents.length === 0) return;
    // A kept twin's result is the run's own, written once however often a
    // reconnect replayed it; the result of a twin the page ran is the answer it holds.
    const results: unknown[] = keptTwinArtifact
      ? sse.results.filter(result => result.artifact === keptTwinArtifact)
      : [{ leader: twinFileLeader, summary: {}, fingerprint: twinArtifactShown.fingerprint ?? null, artifact: twinArtifactShown }];
    persistence.save(twinFileEvents, results, null, keptTwinArtifact ? sse.provenance : null,
      twinScenarioStamp(twinArtifactShown),
      { kind: TWIN_FILE_KIND, fileName: twinFileName(twinArtifactShown, twinFileEvents.length) });
    toast('success', 'Saved', `${twinFileEvents.length} events saved to file.`);
  }, [twinArtifactShown, twinFileEvents, twinFileLeader, keptTwinArtifact, sse.results, sse.provenance, persistence, toast]);
  // Change one thing on a twin's Result: the Digital twin tab, on the name of the change. The twin the page ran left its
  // fields there; one opened from its record gives them, unless the visitor has written a twin of their own meanwhile.
  const changeTwin = () => {
    if (twinArtifactShown !== null && offerTwinFields(twinArtifactShown) === 'others') {
      toast('info', 'Your own twin is on the tab', 'It was not replaced. Clear it there to start from the twin you were watching.');
    }
    openTwinTab(true);
  };
  const twinLinkNow = useRef(twinLinkId);
  twinLinkNow.current = twinLinkId;
  // The two runs of one subject, with its change and without it. The visitor's list names the other run of a saved one,
  // and while a run with no change is under way the page knows its first run itself. Somebody else's list holds neither,
  // so a link shows them the one it names. The other run is read whole and stands beside the one on screen, whose state
  // it never enters.
  const besideId = !showsDigitalTwin ? null
    : otherRunOf(savedRows, twinLinkId) ?? (firstRunHeld ? baselineOf : null);
  const { twin: besideRead, gone: besideGone } = useSavedTwin(besideId);
  const otherRunId = besideGone ? null : besideId;
  const withNoChange = twinArtifactShown !== null ? !twinArtifactShown.intervention
    : interventionRunning !== null && isNoChange(interventionRunning.intervention);
  // One of the two has the change and the other has none: a page on its way from one to the other can hold the same run twice.
  const besideTwin = besideRead !== null && !besideRead.artifact.intervention !== withNoChange ? besideRead : null;
  // A list that did not load is asked for again: it is what says the twin on screen is the visitor's own, and names the other run.
  const refreshSaved = serverFacts.sessions.refresh;
  const savedRowsOwed = twinLinkId !== null && savedRowsStatus === 'error';
  useEffect(() => {
    if (!savedRowsOwed) return undefined;
    let left = false;
    let timer: number | undefined;
    // Each request waits for the one before it: a newer one would make the answer of a slow one void.
    const askLater = () => {
      timer = window.setTimeout(() => { void refreshSaved().finally(() => { if (!left) askLater(); }); }, SAVED_LIST_RETRY_MS);
    };
    askLater();
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [savedRowsOwed, refreshSaved]);
  // Opens a saved twin in this page, with focus on its Result. The entry it leaves names the saved run it showed, so Back
  // finds it; one that showed a run kept nowhere is replaced.
  const arrivingTwin = useRef<{ id: string; after: number } | null>(null);
  const openSavedTwin = (id: string) => {
    const here = new URL(window.location.href);
    if (twinLinkNow.current !== null) here.searchParams.set('replay', twinLinkNow.current);
    const leaves = here.searchParams.has('replay');
    if (leaves) window.history.replaceState(window.history.state, '', here.toString());
    const there = createWatchTurnHref(buildReplayHref(here.toString(), id), null);
    if (leaves) window.history.pushState({}, '', there);
    else window.history.replaceState({}, '', there);
    arrivingTwin.current = { id, after: loadedRunsNow.current };
    leaveDigitalTwin();
    window.dispatchEvent(new PopStateEvent('popstate'));
    setActiveTab('sim');
  };
  useEffect(() => {
    // The address names the new run one step before the feed lets go of the old one: the feed's next load is the new one's.
    const arriving = arrivingTwin.current;
    if (arriving === null || arriving.id !== twinLinkId || sse.loadedRuns <= arriving.after || !sse.feedRead || twinArtifactShown === null) return;
    arrivingTwin.current = null;
    focusWhenShown('twin-result-heading');
  }, [twinLinkId, sse.loadedRuns, sse.feedRead, twinArtifactShown]);
  showSavedBaseline.current = (savedId) => {
    openSavedTwin(savedId);
    toast('info', NO_CHANGE_SAVED.title, NO_CHANGE_SAVED.words);
  };
  // The run of the same subject with no change, from the Result of the visitor's own saved twin: its inputs are read from
  // that run's record, never from the card, and it is started and followed as any twin's.
  const firstRun = useMemo(() => {
    if (twinArtifactShown === null || twinLinkId === null || otherRunId !== null || !mayHaveBaseline(savedRows, twinLinkId)) return null;
    const run = baselineRun(twinArtifactShown, twinLinkId);
    return run && { id: twinLinkId, run };
  }, [twinArtifactShown, twinLinkId, otherRunId, savedRows]);
  const firstFacts = liveTwin && !twinFeedShown ? null : sse.ownRun?.runFacts ?? sse.runFacts;
  const firstPayer = firstFacts && firstFacts.payer !== 'unknown' ? firstFacts.payer : liveTwin ? twinLaunchHeld?.payer : undefined;
  const { start: startBaseline, key: baselineKey } = useBaselineStart({
    runs: first => ({
      onRunStart: payload => handleInterventionStart(payload, first),
      onLaunch: handleInterventionLaunch,
      onResult: handleInterventionResult,
      onError: handleInterventionError,
      onAnswerLost: handleInterventionAnswerLost,
    }),
    notStarted: (first) => {
      // A press on a failed one's Try again: its first run comes back, with the words by its key.
      if (baselineOfNow.current !== first) return;
      leaveDigitalTwin();
      twinLeftReplayRef.current = first;
      giveBackReplay();
    },
    saved: savedId => showSavedBaseline.current(savedId),
    isOn: first => twinLinkNow.current === first || twinFailureNow.current !== null && baselineOfNow.current === first,
  }, firstRun !== null && firstPayer !== undefined && firstPayer !== 'unknown' ? { id: firstRun.id, payer: firstPayer } : null);
  const twinOther: TwinOtherKey | null = otherRunId !== null
    ? { does: 'open', words: withNoChange ? OPEN_WITH_CHANGE : OPEN_NO_CHANGE, onPress: () => openSavedTwin(otherRunId) }
    : firstRun !== null && twinArtifactShown !== null && baselineKey !== null
      ? {
        does: 'run', ...baselineKey,
        onPress: () => {
          // What this page shows stands beside the new run from its first moment.
          holdSavedTwin(firstRun.id, { state: twinState, artifact: twinArtifactShown });
          void startBaseline(firstRun);
        },
      }
      : null;
  // A baseline that failed is tried again from its first run's record, as its key ran it.
  const againFirst = twinFailure?.again === true && baselineOf !== null && besideTwin !== null ? baselineRun(besideTwin.artifact, baselineOf) : null;
  // Save in the run actions menu: a twin's own file where the menu acts on a twin, else the run the page holds.
  const twinSave = twinArtifactShown !== null && twinFileEvents.length > 0 ? handleTwinDownload : undefined;
  const menuSave = menuOnTwin ? twinSave : handleSave;
  useTerminalToast({
    runKey: sse.runKey,
    isComplete: shownRunComplete,
    isAborted: sse.isAborted && sse.finishRunKey === sse.runKey,
    abortReason: sse.abortReason,
    resultsCount: sse.results.length,
    replayDone: sse.replayDone,
    // Watch announces a confirmed Stop in its run status.
    userTriggeredRun: userTriggeredRun && !sse.stoppedByReader,
    onWatch: activeTab === 'sim' && !showsDigitalTwin,
  });

  // Local cache fallback: write completed runs to localStorage keyed
  // by scenario shortName so Library can show them even when
  // the server-side /sessions save was skipped (e.g. hosted container
  // lost the SQLite volume, or the run took a path that tripped one
  // of autoSaveOnComplete's guards). Dedup via the same fingerprint
  // the terminal-toast effect uses so a remount doesn't rewrite the
  // same data; bounded by the scenarioShortName key so switching
  // scenarios doesn't trample prior scenario caches.
  useEffect(() => {
    if (!shownRunComplete) return;
    if (sse.events.length === 0) return;
    const fingerprint = JSON.stringify([
      scenario.labels.shortName, sse.runKey ?? replaySessionId, sse.events.length, sse.isAborted, sse.provenance,
    ]);
    const storageKey = 'paracosm:lastCachedRunFingerprint';
    // Notes the run as handled, unless it already was: true when it was.
    // Storage that cannot be read handles every run.
    const handledBefore = (): boolean => {
      try {
        if (sessionStorage.getItem(storageKey) === fingerprint) return true;
        sessionStorage.setItem(storageKey, fingerprint);
      } catch {
        /* silent */
      }
      return false;
    };
    const copy = {
      events: sse.events,
      results: sse.results,
      verdict: recordedVerdict,
      provenance: sse.provenance,
      runFacts: sse.runFacts,
      // The Library joins the copy with the run's records and saved replay by this key.
      runKey: sse.runKey,
      // The saved replay on screen: none for a file opened over a replay, whose address still names it.
      replayId: replayOnScreen,
    };
    if (replayOnScreen === null) {
      if (!handledBefore()) history.push(copy);
      return;
    }
    // A replay of one of the server's example runs (GET /sessions/examples),
    // watched or played in place of a run, is no run of the visitor's: no
    // copy of it is kept. When the examples cannot be read the copy is kept,
    // and the Library lets it go once it reads them. The run is noted as
    // handled only once that is known, so a reload during the read still
    // keeps the copy of a replay that is no example.
    try {
      if (sessionStorage.getItem(storageKey) === fingerprint) return;
    } catch {
      /* silent */
    }
    const replayed = replayOnScreen;
    readExamples().then(
      examples => { if (!handledBefore() && !examples.some(example => example.id === replayed)) history.push(copy); },
      () => { if (!handledBefore()) history.push(copy); },
    );
  }, [
    sse.isComplete,
    sse.runKey,
    replaySessionId,
    replayOnScreen,
    sse.provenance,
    sse.isAborted,
    sse.events,
    sse.results,
    recordedVerdict,
    sse.runFacts,
    scenario.labels.shortName,
    history,
  ]);

  useSimSavedToast({ savedEvent: sse.simSaved, runKey: sse.runKey, userTriggeredRun });

  // The run whose scenario Edit this scenario opens: on Watch, the twin it shows, which may play another scenario than the page's.
  // A twin's result names its scenario in its own file, which comes over HTTP with or without its first frame on the
  // stream: the menu reads that, and never a run on the page's stream the result did not come from.
  const twinScenario = twinArtifactShown?.metadata?.scenario;
  const editFacts: { scenarioId?: string; sourceDigest?: string } | null = activeTab === 'sim' && showsDigitalTwin
    ? twinScenario
      ? { scenarioId: twinScenario.id, sourceDigest: twinScenario.sourceDigest }
      : sse.ownRun?.runFacts ?? sse.runFacts
    : sse.runFacts;
  // A twin the provider stopped, or a signal cancelled, returns its partial
  // artifact marked as the server marks its stream: aborted.
  const stoppedArtifact = twinArtifactShown as (RunArtifact & { aborted?: unknown; providerError?: unknown }) | null;
  const twinStopped = stoppedArtifact !== null && (stoppedArtifact.aborted === true || !!stoppedArtifact.providerError);
  const runExists = (sse.runFacts?.leaders === 2 && sse.runKey !== null) || sse.events.length > 0 || sse.isComplete || launching || showsDigitalTwin;
  const canRecoverVisitorKey = activeTab === 'sim'
    && replaySessionId === null
    && launchedRun?.usedVisitorKey === true
    && launchedRun.runKey === sse.runKey
    && sse.providerError?.kind === 'auth';
  // The provider that refused the visitor's own key, on the run or the twin this tab started: Settings says so in the
  // key's row. Marked once a run, since the feed sends a run's frames again when it reconnects, and by then the tab may
  // hold another key.
  const markedRun = useRef<string | null>(null);
  const refusedRun = launchedRun?.usedVisitorKey === true && launchedRun.runKey === sse.runKey && sse.providerError?.kind === 'auth'
    ? { runKey: launchedRun.runKey, provider: sse.providerError.provider } : null;
  const twinRefusal = (twinFailure?.providerError ?? stoppedArtifact?.providerError) as { kind?: unknown; provider?: unknown } | undefined;
  const refusedTwin = twinLaunchHeld?.payer === 'own' && twinRefusal?.kind === 'auth'
    ? { runKey: twinLaunchHeld.runKey, provider: typeof twinRefusal.provider === 'string' ? twinRefusal.provider : undefined } : null;
  const refusal = refusedTwin ?? refusedRun;
  useEffect(() => {
    if (!refusal || markedRun.current === refusal.runKey) return;
    markedRun.current = refusal.runKey;
    markKeyRefused(refusal.provider);
  }, [refusal?.runKey]);
  // The status bar's spend is the run its progress shows: a Digital Twin's
  // own when the page shows one.
  const shownRunCost = (showsDigitalTwin ? twinState : gameState).cost;
  const pairWatch = !showsDigitalTwin && (gameState.actorIds.length === 2 ||
    gameState.actorIds.length === 0 && isPairVerdict(ownVerdict));
  // A run loaded over a saved replay is a run of its own, although the address still names the replay.
  const pairIdentity = pairWatch ? pairPlaybackIdentity(sse.runKey, replayOnScreen, sse.loadedRuns) : null;
  // A saved run of three colonies or more has no pair playhead to play it: the address's ask to open it on
  // turn 1 and play (`watchTurn` with `watchPlay`, added before the run was known, main.tsx) leaves once its
  // colonies are in, so the address and a link copied from it say what Watch shows. An address with no ask to
  // play keeps its turn as it was given.
  const manyColonies = !showsDigitalTwin && gameState.actorIds.length > 2;
  useEffect(() => {
    if (!manyColonies || !new URL(window.location.href).searchParams.has('watchPlay')) return;
    window.history.replaceState(window.history.state, '', withoutWatchTurn(window.location.href));
  }, [manyColonies]);
  // A saved digital twin opens on its Result, and its run line plays its turns. The same ask leaves once the twin is
  // known, so its address, and a link copied from it, name the saved run and nothing more.
  const keptTwinReplayed = keptTwinArtifact !== null && replayOnScreen !== null;
  useEffect(() => {
    if (!keptTwinReplayed || !new URL(window.location.href).searchParams.has('watchPlay')) return;
    window.history.replaceState(window.history.state, '', withoutWatchTurn(window.location.href));
  }, [keptTwinReplayed]);
  const pairTurns = useMemo(() => {
    if (!pairWatch) return [];
    const turns = new Set<number>();
    for (const id of gameState.actorIds) {
      if (gameState.actors[id].opening) turns.add(1);
      for (const event of gameState.actors[id].events) {
        if (event.turn !== undefined && event.turn > 0) turns.add(event.turn);
      }
    }
    return [...turns].sort((a, b) => a - b);
  }, [gameState, pairWatch]);
  // Turn 1 of the live run this page launched has reached Watch: its time
  // from the home page's press, which assets/landing-replay.js keeps for this
  // tab and a press that ended in no run forgets (onePress.ts). A previous
  // run's frames, a saved run and a run another page started count nothing,
  // and the turn counts once Watch shows it.
  const firstTurnIn = pairTurns.length > 0 && replaySessionId === null && userTriggeredRun && activeTab === 'sim';
  useEffect(() => {
    if (!firstTurnIn) return;
    let pressedAt = Number.NaN;
    try {
      pressedAt = Number(window.sessionStorage.getItem(RUN_KEY_PRESSED_AT));
      window.sessionStorage.removeItem(RUN_KEY_PRESSED_AT);
    } catch {
      return;
    }
    const took = Date.now() - pressedAt;
    if (Number.isFinite(took) && took >= 0 && took < 10 * 60_000) sendRunEvent('first_turn_seen', took);
  }, [firstTurnIn]);
  const stoppedPair = pairWatch && (gameState.isAborted || sse.isAborted);
  // Older saved streams can finish without sending a verdict or the live
  // feed's replay marker. Their recorded completion still ends playback.
  // A live pair can finish without a verdict too: its economics profile
  // skips the verdict (complete carries verdictSkipped alone), or the
  // verdict call failed. The run's own completion ends playback; a verdict
  // the run sends comes before it. A fork under a parent leader's name keeps
  // the parent pair's history and verdict: its end never opens the pair's.
  const pairEndReady = pairWatch && !stoppedPair && sse.isComplete &&
    Boolean(ownVerdict?.winner || ownVerdict?.skipped ||
      replaySessionId || sse.loadedRuns && !sse.runKey && sse.replayDone ||
      sse.runKey !== null && shownRunComplete && !forkEnded);
  // The whole run is in: its end is ready, or it stopped and every turn it played is here (a stopped run
  // restored or loaded comes whole; a saved replay sends its stop after its turns). A run asked to play from its
  // start (a saved run's address, a run kept in this browser opened by the Library) plays then, and a stopped
  // one stops on its last turn.
  const pairRunIn = pairEndReady || stoppedPair && sse.isComplete;
  const playhead = useRunPlayhead(pairIdentity, pairTurns, pairEndReady, pairRunIn);
  // A run of 3 or more leaders plays its turns on Watch too, on a playhead of its own that the address does not
  // keep. It has no end to open (its ranking stands under the fields): it opens on its newest turn.
  const cohortWatch = !showsDigitalTwin && !pairWatch && gameState.actorIds.length >= 3;
  const cohortTurns = useMemo(() => {
    const turns = new Set<number>();
    if (cohortWatch) for (const id of gameState.actorIds) {
      for (const event of gameState.actors[id].events) if (event.turn !== undefined && event.turn > 0) turns.add(event.turn);
    }
    return [...turns].sort((a, b) => a - b);
  }, [gameState, cohortWatch]);
  const cohortPlayhead = useRunPlayhead(cohortWatch ? pairPlaybackIdentity(sse.runKey, replayOnScreen, sse.loadedRuns) : null,
    cohortTurns, false, gameState.isComplete, false);
  const watchPlayhead = pairWatch ? playhead : cohortPlayhead;
  // A digital twin's turns, on a playhead of their own that the address does not keep, as a larger run's: it follows the
  // run, opens on the Result once the run is over, and holds the reader's place while another tab is open.
  const twinPhase: TwinPhase = twinFailure !== null ? 'failed' : interventionRunning === null ? 'over'
    : twinStop !== null && twinStop.runKey === twinLaunchHeld?.runKey ? 'stopped' : 'running';
  const twinRecord = twinArtifactShown ?? twinFailure?.record ?? null;
  const twinRunId = !showsDigitalTwin || twinPending ? null
    : liveTwin ? twinLaunchHeld?.runKey ?? twinFailure?.runKey ?? openingTwinKey ?? 'twin'
      : pairPlaybackIdentity(sse.runKey, replayOnScreen, sse.loadedRuns);
  const twinTurnsIn = useMemo(() => (twinRunId === null ? [] : arrivedTurns(twinState, twinRecord)), [twinRunId, twinState, twinRecord]);
  const twinPlayhead = useRunPlayhead(twinRunId === null ? null : `twin:${twinRunId}`, twinTurnsIn, twinPhase === 'over', twinPhase !== 'running', false);
  const pairReturn = pairEndReady && isPairVerdict(ownVerdict);
  function seePairVerdict() {
    playhead.select('end');
    changeFrameTab('sim');
    requestAnimationFrame(() => document.getElementById('watch-verdict-outcome')?.focus());
  }
  // The leader the visitor picked on Run for this pair, read at its verdict. A saved run, a file and a run this tab
  // did not start have none.
  const runPick = useMemo(() => {
    const side = replaySessionId === null ? readRunPick(sse.runKey) : null;
    return side !== null && sse.runKey !== null ? { runKey: sse.runKey, side } : null;
  }, [replaySessionId, sse.runKey]);
  // The saved run a verdict's Share this run links to: the one the address replays, or this live run once the server
  // has kept it: by its own save, since a fork's page keeps its parent's events. A run opened from a file or from this
  // browser's history has none the server is known to hold.
  const verdictRunId = replayOnScreen
    ?? (replaySessionId === null && sse.runKey !== null && sse.simSaved ? findLatestSavedSessionId([sse.simSaved]) : null);
  // Change one thing and run it again: Run opens on the leaders of the run on screen, at its size, and starts nothing.
  // A run of another scenario than the page's opens that scenario first, by the server's own link, once the server says
  // this visitor can run it: a brief another visitor compiled for themselves answers 404, and Run would open on a
  // scenario that is not the run's.
  async function changeOneThing(): Promise<RunNotOpened | null> {
    const leaders = Math.max(2, gameState.actorIds.length);
    const run = gameState.actorIds.map(id => gameState.actors[id]?.leader);
    const played = sse.runFacts?.scenarioId;
    if (played && played !== scenario.id) {
      try {
        const answer = await fetch(`/scenario?${new URLSearchParams({ id: played })}`, { cache: 'no-store' });
        if (answer.status === 404) return 'missing';
        // A 503 is a scenario still loading, and its link answers with a page that asks again.
        if (!answer.ok && answer.status !== 503) return 'unreachable';
      } catch {
        return 'unreachable';
      }
      askForLeaders(played, run);
      window.location.assign(createScenarioLeadersHref(played, leaders));
      return null;
    }
    askForLeaders(scenario.id, run);
    chooseRunSection('simulation');
    setActiveTab('quickstart');
    const url = new URL(window.location.href);
    const sized = searchWithSize(url.search, leaders);
    if (sized !== url.search) {
      url.search = sized;
      window.history.replaceState(window.history.state, '', url.toString());
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
    window.dispatchEvent(new Event(RUN_LEADERS_REQUEST));
    return null;
  }
  const showRunHead = activeTab === 'sim' && !showsDigitalTwin && replaySessionId === null &&
    (pairWatch || sse.runFacts?.leaders === 2) && runExists;
  const showPairUsage = sse.runFacts?.payer === 'own';
  // A twin's figures follow its own launch, never the pair's payer or the keys Settings holds now.
  const showTwinUsage = showsDigitalTwin && twinUsageShown(twinLaunchHeld, twinAcknowledged);
  const showStatusCost = showsDigitalTwin ? showTwinUsage : showPairUsage;
  const phoneHead = useMediaQuery('(width < 600px)');
  // The feed has failed long enough for the tab to say so: nothing else on the page waits for its run then.
  const feedFailing = useHeldFor(sse.status === 'error', FEED_FAILURE_HOLD_MS);
  /** Whether the tab in view shows the run, and says itself when the run does not come. */
  const tabTellsOfRun = activeTab === 'sim' || activeTab === 'reports' || activeTab === 'viz' || activeTab === 'chat';
  // On a phone the conversation covers the run whole, so no key and no screen reader reaches the run under it.
  const runCovered = talk.shown && phoneHead;
  // On a phone a saved run's result stands in its saved-run line, so one line stands over the field and not two (#594).
  // Only the replay's own result: a run opened over it leaves its address there and is another run.
  const savedRunResult = phoneHead && replayOnScreen !== null && sse.status !== 'replay_not_found' && pairReturn && ownVerdict
    ? pairResultWords(ownVerdict) : null;
  const online = useOnline();
  const offline = !online || sse.status === 'error';
  const [recovered, setRecovered] = useState(false);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!showRunHead) {
      wasOffline.current = false;
      setRecovered(false);
      return;
    }
    if (offline) {
      wasOffline.current = true;
      setRecovered(false);
    } else if (wasOffline.current && sse.status === 'connected') {
      wasOffline.current = false;
      setRecovered(true);
    }
  }, [offline, showRunHead, sse.status]);

  const [runHeadPanel, setRunHeadPanel] = useState<{ identity: string; action: RunHeadAction } | null>(null);
  const [stopFeedback, setStopFeedback] = useState<{ identity: string; text: string } | null>(null);
  const stoppingKey = useRef<string | null>(null);
  const [stopping, setStopping] = useState<string | null>(null);
  const action = runHeadPanel?.identity === shownRun ? runHeadPanel.action : null;
  const stopMessage = stopFeedback?.identity === shownRun ? stopFeedback.text : null;
  const turns = sse.runFacts?.turns ?? gameState.maxTurns;
  const newest = playhead.newest;
  // Each colony's turn_done for the newest turn has arrived: that turn is over.
  const newestDone = newest !== null && gameState.actorIds.length > 0 && gameState.actorIds.every(id =>
    gameState.actors[id]?.events.some(event => event.type === 'turn_done' && event.turn === newest));
  const lastTurn = newest ?? Math.max(gameState.turn, 1);
  // The shown run's own end: a fork keeps its parent's finish in the page's
  // state, and a fork of a reopened recording runs and can be stopped.
  const canStop = showRunHead && sse.runKey !== null && !shownRunComplete && !sse.isAborted;
  // A Digital Twin on Watch carries the run head a pair carries, with the
  // same Stop: its subject and its change, its world and who decides in it,
  // the turns its first frame names, and who pays as its own launch says. A
  // saved twin's line stands in the head's place, as a saved pair's does.
  const twinOnWatch = activeTab === 'sim' && twinRunId !== null;
  const showTwinHead = twinOnWatch && replaySessionId === null;
  const twinKey = interventionRunning !== null ? twinLaunchHeld?.runKey ?? null : null;
  const shownTwinStop = twinStop !== null && twinKey === twinStop.runKey ? twinStop : null;
  // The twin's run as the feed holds it: over once its last frame came, which is before its answer.
  const twinFeedEnded = sse.ownRun ? sse.ownRun.isComplete : shownRunComplete;
  // Stop is offered once the stream has named the twin's run, which is the
  // run its key reaches, until that run ends or is stopped. A run that took
  // the feed from the twin leaves it no Stop: the server stopped the twin as
  // that run opened.
  const canStopTwin = showTwinHead && twinPhase === 'running' && twinKey !== null && sse.runKey === twinKey && !twinFeedEnded;
  // Who pays for the run the head is of: a twin's own launch says so.
  const headPayer = showTwinHead && liveTwin ? twinLaunchHeld?.payer : sse.runFacts?.payer;
  const openRunHeadPanel = (nextAction: RunHeadAction) => {
    setRunHeadPanel({ identity: shownRun, action: nextAction });
  };
  const askStop = () => {
    sendEvent('watch_stop', { step: 'asked' });
    setStopFeedback(null);
    openRunHeadPanel('stop');
  };
  const keepWatching = () => {
    sendEvent('watch_stop', { step: 'kept_watching' });
    openRunHeadPanel(null);
  };
  const confirmStop = async () => {
    const key = sse.runKey;
    if (key === null || stoppingKey.current === key) return;
    // The run this press stops is the twin on Watch.
    const stopsTwin = canStopTwin;
    stoppingKey.current = key;
    setStopping(key);
    sendEvent('watch_stop', { step: 'confirmed' });
    const result = await sse.stopRun(key);
    if (stoppingKey.current !== key) return;
    stoppingKey.current = null;
    setStopping(null);
    if (result === 'stale') return;
    openRunHeadPanel(null);
    if (result === 'stopped' && stopsTwin) {
      // The server let the twin go: the page waits for no answer of it, so
      // what its request brings back later (what the engine had, or a
      // failure) changes nothing here.
      if (twinRunKeyRef.current === key) twinRunKeyRef.current = null;
      setTwinStop({ runKey: key, by: 'reader' });
    }
    const messages = {
      ended: 'The run has already ended.',
      replaced: 'Another run replaced this one.',
      failed: 'Stop did not reach the server.',
    };
    if (result !== 'stopped') setStopFeedback({ identity: shownRun, text: messages[result] });
    if (result === 'failed') requestAnimationFrame(() => {
      const retry = phoneHead && headPayer !== 'own'
        ? runActionsAnchor() : document.getElementById('watch-stop-key');
      retry?.focus();
    });
  };
  const reason = sse.abortReason?.reason;
  // A reader's Stop, on this page or in a file saved after it.
  const readerStopped = sse.stoppedByReader || sse.isAborted && reason === 'user_aborted';
  let runState = 'Starting the run. Turn 1 is on its way.';
  if (readerStopped) runState = `You stopped the run at turn ${sse.abortReason?.completedTurns ?? lastTurn}.`;
  else if (sse.isAborted) {
    const explanation = sse.providerError || reason === 'provider_error' ? 'the model provider returned an error'
      : reason === 'another_run_started' ? 'you started another run'
      : reason === 'server_restarted' ? 'the server restarted before the run finished'
      : reason === RUN_LET_GO ? 'the server let it go'
      : reason === 'quota_exhausted' ? 'the provider ran out of credits'
      : reason === 'client_disconnected' ? 'the browser disconnected before the run finished'
      : 'the server interrupted it';
    runState = `The run stopped at turn ${sse.abortReason?.completedTurns ?? lastTurn}: ${explanation}.`;
  } else if (shownRunComplete) runState = 'The run is over.';
  else if (offline) runState = 'You are offline. Turns that arrive while you are away show when you are back.';
  // Watch says which turn is running: a turn arrives with its crisis and runs until each colony's
  // turn_done for it is in, so the newest turn is running until then and the turn after it once it is done.
  else if (newest !== null) runState = runningTurnLine(newest, newestDone, turns);
  // The twin head's line, in the words a pair's head has. A stopped twin
  // names the turn that was running, the newest the page holds, or notes that
  // it stopped before the first turn if no turn had started yet. A failed
  // one's line stands in its view, with its keys.
  const twinTurn = twinState.turn;
  const twinLeader = twinState.actorIds[0];
  // The run's turns come with its leader, in the run's first status frame.
  // Until then the head names the ones it was asked for: the page's state
  // starts at a count of its own, which is no fact of this run.
  const twinTurns = twinPhase === 'over' ? twinTurnsIn.length
    : twinLeader !== undefined ? twinState.maxTurns : interventionRunning?.intervention.run?.turns ?? 0;
  const twinTurnDone = twinLeader !== undefined && twinState.actors[twinLeader]?.events.some(event =>
    event.type === 'turn_done' && event.turn === twinState.turn) === true;
  // What a stopped twin leaves: the card with its fields, or, for a run with no change, the run it was started from.
  const backToFirst = baselineOf !== null ? otherRunId : null;
  const stopLeaves = backToFirst !== null ? 'The run with the change is as it was.' : 'The twin’s fields are kept on Run.';
  let twinRunState = 'Starting the run. Turn 1 is on its way.';
  if (twinPhase === 'over') twinRunState = 'The run is over.';
  else if (twinPhase === 'failed') twinRunState = '';
  else if (shownTwinStop?.by === 'reader') {
    twinRunState = twinTurn > 0
      ? `You stopped the run at turn ${twinTurn}. ${stopLeaves}`
      : `You stopped the run before the first turn. ${stopLeaves}`;
  } else if (shownTwinStop) {
    // The feed is on another run: the visitor's next run took the twin's place.
    const explanation = sse.runKey !== null && sse.runKey !== shownTwinStop.runKey ? 'you started another run' : 'the server interrupted it';
    twinRunState = twinTurn > 0
      ? `The run stopped at turn ${twinTurn}: ${explanation}. ${stopLeaves}`
      : `The run stopped before the first turn: ${explanation}. ${stopLeaves}`;
  } else if (offline) twinRunState = 'You are offline. Turns that arrive while you are away show when you are back.';
  else if (twinTurn > 0) twinRunState = runningTurnLine(twinTurn, twinTurnDone, twinState.maxTurns);
  // The way back from a stopped twin: Run's Digital twin tab, whose card kept the fields, with the twin's views left on
  // Watch; from a stopped run with no change, the run it was started from.
  const backFromStop = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (backToFirst !== null) openSavedTwin(backToFirst);
    else openTwinTab(false);
  };
  // As a twin's run opens, focus goes to its head.
  useEffect(() => {
    if (!showTwinHead || !focusTwinHead.current) return;
    focusTwinHead.current = false;
    document.getElementById(TWIN_HEAD)?.focus({ preventScroll: true });
  }, [showTwinHead, interventionRunning]);
  // The view reads the ask as it comes on the page, and it is spent then.
  useEffect(() => {
    if (twinOnWatch) focusTwinResult.current = false;
  }, [twinOnWatch]);
  const twinAboutShown = twinAbout(interventionRunning, twinRecord);
  const twinView: TwinRunViewProps | null = twinRunId === null ? null : {
    run: twinRunId,
    phase: twinPhase,
    state: twinState,
    artifact: twinRecord,
    inputs: interventionRunning,
    playhead: twinPlayhead,
    turns: twinTurnsIn,
    total: twinTurns,
    headed: showTwinHead,
    failure: twinFailure === null ? null : failureLine(twinFailure, twinTurnsIn.at(-1) ?? 0),
    opened: twinFailure === null || twinFailure.opened,
    takesFocus: focusTwinResult.current,
    showUsage: showTwinUsage,
    startedAt: interventionRunning?.startedAt,
    live: liveTwin,
    keys: {
      onChangeOne: changeTwin,
      onDownload: twinFileEvents.length > 0 ? handleTwinDownload : undefined,
      onCopyLink: twinLinkId === null ? undefined : () => shareRunLink(buildReplayShareUrl(window.location.origin, twinLinkId, 'sim')),
      onClear: liveTwin ? handleInterventionDismiss : handleKeptTwinDismiss,
      onBack: () => openTwinTab(true),
      // The card that ran it runs it once more. Where it cannot, its fields say why.
      onAgain: !twinFailure?.again ? undefined
        : baselineOf === null ? () => { if (!askTwinAgain()) openTwinTab(true); }
          : againFirst === null ? undefined : () => { void startBaseline({ id: baselineOf, run: againFirst }); },
    },
    beside: besideTwin,
    other: twinOther,
    talk: talkKey,
  };
  const watchEntered = useRef<string | null>(null);
  const watchEndSeen = useRef(new Set<string>());
  const viewingPair = activeTab === 'sim' && (showRunHead || pairWatch);
  useEffect(() => {
    if (!viewingPair) {
      watchEntered.current = null;
      return;
    }
    const identity = replaySessionId ?? pairIdentity ?? sse.runKey;
    if (!identity || watchEntered.current === identity) return;
    watchEntered.current = identity;
    sendEvent('watch_view', { size: 'pair', state: replaySessionId ? 'saved' : sse.isComplete ? 'ended' : 'running' });
  }, [viewingPair, replaySessionId, pairIdentity, sse.runKey, sse.isComplete]);
  useEffect(() => {
    if (!viewingPair || !pairIdentity || watchEndSeen.current.has(pairIdentity)) return;
    if (playhead.selected !== 'end' && !sse.stoppedByReader) return;
    watchEndSeen.current.add(pairIdentity);
    sendEvent('watch_end_seen', {
      kind: sse.stoppedByReader ? 'stopped' : ownVerdict?.winner ? 'pair' : 'skipped',
      reached: sse.stoppedByReader ? 'key' : playhead.reached,
    });
  }, [viewingPair, pairIdentity, playhead.selected, playhead.reached, ownVerdict, sse.stoppedByReader]);
  // A run kept in this browser, opened by the Library's Watch key, plays from turn 1 once it is in, as a
  // saved run's address does (#581). `restoredToPlay` is the feed's count of loaded runs the restore brings.
  const [restoredToPlay, setRestoredToPlay] = useState<number | null>(null);
  const playbackSource = useRef<'library' | null>(null);
  // Before the restored run's first paint, so its verdict never shows before turn 1. The ask ends with the
  // restored run: a run loaded after it or a live run that takes its place plays as its own.
  useLayoutEffect(() => {
    if (restoredToPlay === null) return;
    const ask = restoreAsk(restoredToPlay, sse.loadedRuns, sse.runKey, pairRunIn, playhead.selected !== null);
    if (ask === 'wait') return;
    setRestoredToPlay(null);
    if (ask === 'end') return;
    playbackSource.current = 'library';
    playhead.restart();
  }, [restoredToPlay, sse.loadedRuns, sse.runKey, pairRunIn, playhead]);
  // A run playing on Watch: how its playback started, each turn it reached and its verdict.
  // Its milestones last while Watch is hidden, and nothing the playhead holds before a restore's turn 1 counts.
  usePlaybackEvents(playhead, pairIdentity, viewingPair, isJudgedPairVerdict(ownVerdict), playbackSource, restoredToPlay !== null);
  const wipesServer = adminTokenSaved && serverAdminWrite === true;
  // The run on screen as Settings names it: a Digital Twin by the one it is of, and its turn once one has begun.
  const twinName = interventionRunning?.subject.name ?? twinArtifactShown?.subject?.name;
  const screenState = showsDigitalTwin ? twinState : gameState;
  // A run file can be of another scenario than the page's, and names it by its id alone.
  const fileScenarioId = sse.runFacts?.scenarioId;
  const scenarioName = fileScenarioId && fileScenarioId !== scenario.id ? fileScenarioId : scenario.labels.name;
  const runNamed = runExists ? {
    key: sse.runKey ?? replaySessionId ?? '',
    name: showsDigitalTwin ? `Digital twin${twinName ? `, ${twinName}` : ''}` : sse.runFacts?.name ?? scenarioName,
    turn: screenState.turn,
    turns: (showsDigitalTwin ? sse.ownRun?.runFacts : sse.runFacts)?.turns ?? screenState.maxTurns,
  } : null;

  return (
    <BranchesProvider>
    <LoadingPlace.Provider value={activeTab}>
    <DashboardNavigationContext.Provider value={navigateTab}>
     <RunStartContext.Provider value={showNewRun}>
      <ScenarioContext.Provider value={scenario}>
      <ChatLinksContext.Provider value={chatLinks}>
      <ScenarioReadyContext.Provider value={scenarioReady}>
      <ScenarioLoadContext.Provider value={scenarioLoad}>
       <CitationRegistryContext.Provider value={citationRegistry}>
        <ToolRegistryContext.Provider value={toolRegistry}>
        <RunExportProvenanceContext.Provider value={sse.provenance}>
        <ForgeViewProvider state={gameState} runKey={sse.runKey ?? null} sessionId={currentSessionId} showToolLog={showToolLog}>
        <BranchesSyncer sse={sse} />
        <div className={`scanline-overlay ${styles.shell} ${activeTab === 'viz' ? styles.vizShortScroll : ''}`}
          data-inline-watch-notices={activeTab === 'sim' && pairEndReady || undefined}>
          {sse.providerError && !bannerDismissed ? (
            <ProviderErrorBanner
              providerError={sse.providerError}
              settingsKeyHref={canRecoverVisitorKey ? createSettingsKeyHref(window.location.href, sse.providerError?.provider) : undefined}
              onDismiss={() => setBannerDismissed(true)}
            />
          ) : null}
          {/* Watch and Visualization say it in their own panels. */}
          {activeTab !== 'sim' && activeTab !== 'viz' && replaySessionId && sse.status === 'replay_not_found' ? (
            <ReplayNotFoundBanner replaySessionId={replaySessionId} />
          ) : null}
          <TopBar
            activeTab={activeTab}
            onTabChange={changeFrameTab}
            onTabNear={tab => tabNear(tab, { ownRun: runExists })}
            scenario={scenario}
            hasEvents={Object.values(gameState.actors).some(actor => actor.events.length > 0)}
            onSave={menuSave}
            onClear={handleClear}
            onWipeServer={wipesServer ? handleWipeServer : undefined}
            onRunActionsOpen={handleRunActionsOpen}
            onWatchStop={(canStop || canStopTwin) && action !== 'stop' && phoneHead && headPayer !== 'own' ? askStop : undefined}
            onRunDetails={showRunHead && sse.runKey ? () => openRunHeadPanel('details') : undefined}
            onEditScenario={(activeTab === 'sim' || activeTab === 'reports') && editFacts?.scenarioId
              ? () => navigateTab('studio', { edit: {
                id: editFacts.scenarioId!,
                from: activeTab === 'reports' ? 'reports' : 'watch',
                played: editFacts.sourceDigest ?? null,
              } })
              : undefined}
            onHowItWorks={toggleHowItWorks}
            howItWorksOpen={howItWorksOpen}
            howItWorksKeyRef={howItWorksKeyRef}
            onCopy={handleCopySummary}
            onShareViz={sharedSessionId ? handleShareViz : undefined}
            sharesTwin={menuOnTwin}
            runExists={runExists}
            canRunAgain={gameState.isComplete && !gameState.isRunning && !showsDigitalTwin}
            replayLine={replaySessionId && sse.status !== 'replay_not_found' && replayLineShown !== 'open'
              ? { onShow: showReplayLine, onLeave: leaveReplay } : undefined}
          />
          {/* The saved-run line under the header: Watch's own on every tab (Watch sets it in its panel), one row on a phone. */}
          {activeTab !== 'sim' && replaySessionId && sse.status !== 'replay_not_found' ? (
            <ReplayBanner watch replaySessionId={replaySessionId} compact={phoneHead}
              shown={replayLineShown} onShown={changeReplayLine}
              // Reports opens on the result itself.
              result={savedRunResult && activeTab !== 'reports' ? { ...savedRunResult, onSeeOnWatch: seePairVerdict } : null} />
          ) : null}
          {/* In the page's flow under the tabs, so it covers none of the top bar's keys. */}
          {shareLink.shared && (
            <ShareLinkNote shared={shareLink.shared} onClose={shareLink.clear} />
          )}
          {/* The banner and finish notices share the launch gate. */}
          {activeTab !== 'reports' && !savedRunResult && (pairReturn ? activeTab !== 'sim' : userTriggeredRun && !(activeTab === 'sim' && pairWatch)) && (
            <VerdictBanner
              verdict={shownRunVerdict}
              onSeeOnWatch={pairReturn ? seePairVerdict : undefined}
              runIdentity={shownRun}
              currentTurn={gameState.turn}
              maxTurns={gameState.maxTurns}
              dismissedKey={verdictDismissedKey}
              onOpenModal={() => setVerdictModalOpen(true)}
              onDismiss={setVerdictDismissedKey}
              onNavigateTab={setActiveTab}
            />
          )}

          <div className={styles.page} ref={pageRef}>
            <main
              id="main-content"
              // tabIndex={-1} so the skip link's #main-content anchor
              // actually translates focus into the main region. Without
              // this, browsers scroll to the target but leave focus on
              // the <a> itself, defeating the skip-link purpose.
              tabIndex={-1}
              className={styles.main}
              role="main"
              data-run-connection={sse.status}
              data-chat-beside={talk.shown || undefined}
              aria-label={TAB_NAMES[activeTab]}
            >
              {/* SR-only h1 anchors the heading hierarchy per tab. Sighted
                  users see the visible TabBar + view chrome; AT users
                  land on a real <h1> on every tab so the page outline
                  reads the tab name instead of "no h1 found".
                  Per-tab views can still emit their own h2/h3 for
                  section structure. */}
              {/* The Run tab's first screen shows its own visible h1, the
                  scenario's name, so the page keeps one h1 there. */}
              {activeTab !== 'quickstart' && (
                <h1 ref={tabHeadingRef} tabIndex={activeTab === 'settings' || activeTab === 'sim' ? -1 : undefined} className="sr-only">
                  {TAB_NAMES[activeTab]}
                </h1>
              )}
              {/* QuickstartView stays mounted across tab switches so an in-
                  flight compile/research/actors run survives navigation. The
                  handleSeedReady pipeline is a chain of long fetches (compile
                  up to 5 min on first-paste, ground-scenario, generate-actors,
                  /setup) that drive local Phase state via setState — unmount
                  during any of those would silently drop the user back on the
                  input form when they returned, even though the server-side
                  work was still in progress. Hidden via display:none + the
                  `hidden` attribute so the panel exits layout AND the a11y
                  tree on inactive tabs while preserving every promise + state
                  slot. ChatPanel uses the same pattern to keep per-agent
                  threads alive. */}
              <section
                id="tabpanel-quickstart"
                aria-label={TAB_NAMES.quickstart}
                hidden={activeTab !== 'quickstart'}
                // tabIndex={-1}: panel contains its own focusable
                // descendants (buttons, inputs, etc.), so per ARIA APG
                // we don't insert an extra Tab stop on the panel
                // itself. -1 keeps it programmatically focusable for
                // skip-link / future activation handlers.
                tabIndex={-1}
                className={activeTab === 'quickstart' ? styles.tabPanel : styles.tabPanelHidden}
              >
                <QuickstartView
                  entry={runEntry}
                  section={runSection}
                  onSection={chooseRunSection}
                  resetRun={resetRun}
                  onRunStarted={leaveDigitalTwin}
                  showsDigitalTwin={showsDigitalTwin}
                  onInterventionStart={handleInterventionStart}
                  onInterventionResult={handleInterventionResult}
                  onInterventionLaunch={handleInterventionLaunch}
                  onInterventionError={handleInterventionError}
                  onInterventionNoneLeft={handleInterventionNoneLeft}
                  onInterventionAnswerLost={handleInterventionAnswerLost}
                  twinOpening={openingTwinKey !== null}
                  twinUnderWay={twinUnderWay}
                  twinHeld={interventionRunning !== null}
                  onSimulationStarting={handleSimulationStarting}
                />
              </section>

              {activeTab === 'sim' && (
                <section
                  id="tabpanel-sim"
                  aria-label={TAB_NAMES.sim}
                  inert={runCovered}
                  data-pair-typography={pairWatch || cohortWatch || showRunHead || twinOnWatch || undefined}
                  // tabIndex={-1}: panel contains its own focusable
                  // descendants (buttons, inputs, etc.), so per ARIA APG
                  // we don't insert an extra Tab stop on the panel
                  // itself. -1 keeps it programmatically focusable for
                  // skip-link / future activation handlers.
                  tabIndex={-1}
                  className={styles.tabPanel}
                >
                  {replaySessionId && sse.status !== 'replay_not_found' &&
                    <ReplayBanner watch replaySessionId={replaySessionId}
                      compact={phoneHead} shown={replayLineShown} onShown={changeReplayLine}
                      // Watch names the result once the reader is at it, never over a turn before it.
                      result={watchPlayhead.selected === 'end' ? savedRunResult : null} />}
                  {showRunHead &&
                    <PairRunHead facts={sse.runFacts} scenario={scenario.labels.name} turns={turns}
                      status={runState} warning={offline || (sse.isAborted && !readerStopped)}
                      recoveryHref={sse.isAborted && !readerStopped ? '/sim?tab=quickstart' : undefined}
                      recovered={recovered} models={sse.provenance?.models} toolCount={toolRegistry.counts.tools}
                      spend={gameState.cost?.totalCostUSD ?? 0} canStop={canStop} action={action}
                      stopping={stopping !== null && stopping === sse.runKey}
                      stopMessage={stopMessage}
                      onAskStop={askStop} onKeepWatching={keepWatching} onConfirmStop={confirmStop}
                      onCloseDetails={() => openRunHeadPanel(null)} />}
                  {/* A Digital Twin's head: the pair's, with its Stop. A stopped twin offers the way back to its fields. */}
                  {showTwinHead &&
                    <PairRunHead
                      facts={{
                        ...(sse.ownRun?.runFacts ?? sse.runFacts ?? {}),
                        name: twinTitle(twinAboutShown.names),
                        payer: headPayer ?? 'unknown',
                      }}
                      scenario={scenario.labels.name} twin={aboutParts(twinAboutShown)} turns={twinTurns}
                      status={twinRunState} warning={twinPhase === 'running' && offline || shownTwinStop?.by === 'other'}
                      recoveryHref={!shownTwinStop ? undefined
                        : backToFirst !== null ? buildReplayHref(window.location.href, backToFirst) : '/sim?tab=quickstart&make=twin'}
                      recoveryWords={backToFirst !== null ? OPEN_WITH_CHANGE : undefined}
                      onRecovery={backFromStop}
                      recovered={false} toolCount={toolRegistry.counts.tools}
                      // A twin's spend shows once the server has named its run under the visitor's key, as its other figures do.
                      // At its Result the run's own counts say it.
                      spend={showTwinUsage && twinPhase !== 'over' ? twinState.cost?.totalCostUSD ?? 0 : null}
                      canStop={canStopTwin} action={action === 'stop' ? action : null}
                      stopping={stopping !== null && stopping === sse.runKey}
                      stopMessage={stopMessage}
                      onAskStop={askStop} onKeepWatching={keepWatching} onConfirmStop={confirmStop}
                      onCloseDetails={() => openRunHeadPanel(null)} />}
                  {cohortRunId && !showsDigitalTwin && <FinishedCohortCompare key={cohortRunId}
                    runId={cohortRunId} count={cohortResultIds.length}
                    showUsage={sse.runFacts?.payer === 'own' || (launchedRun?.runKey === sse.runKey && launchedRun?.usedVisitorKey === true)}
                    onReports={() => setActiveTab('reports')} />}
                  {sse.status === 'replay_not_found' ? <EmptyTab kind="watch" missingReplay /> : <SimView
                    // The twin's views return before the run view's own state: each is a view of its own.
                    key={showsDigitalTwin ? 'twin' : 'run'}
                    liveRun={sse.runKey !== null && replaySessionId === null}
                    retryColony={sse.runKey !== null || replaySessionId !== null ? sse.reconnect : undefined}
                    state={gameState}
                    sseStatus={sse.status}
                    feedRead={sse.feedRead}
                    scenarioRetrying={scenarioFailed}
                    feedFailed={sse.status === 'error'}
                    retryFeed={sse.reconnect}
                    runStarting={runStarting}
                    openReportTurn={openReportTurn}
                    playhead={watchPlayhead}
                    pairTurns={pairWatch ? pairTurns : cohortTurns}
                    stoppedPair={stoppedPair}
                    verdict={pairWatch ? ownVerdict : readVerdict}
                    runAgain={runAgain}
                    pairWatch={pairWatch}
                    runFacts={sse.runFacts}
                    readerStopped={readerStopped}
                    onOpenReport={() => changeFrameTab('reports')}
                    verdictNext={{
                      onChangeOne: changeOneThing,
                      shareUrl: verdictRunId === null ? null : buildReplayShareUrl(window.location.origin, verdictRunId, 'sim'),
                    }}
                    pick={runPick}
                    shownRun={shownRun}
                    launching={launching}
                    twin={twinView}
                    twinPending={twinPending}
                    watchRun={showRunHead}
                    askedTurn={watchTurnAsked}
                    talk={talkKey}
                  />}
                </section>
              )}

              {activeTab === 'viz' && (
                <section
                  id="tabpanel-viz"
                  aria-label={TAB_NAMES.viz}
                  inert={runCovered}
                  // tabIndex={-1}: panel contains its own focusable
                  // descendants (buttons, inputs, etc.), so per ARIA APG
                  // we don't insert an extra Tab stop on the panel
                  // itself. -1 keeps it programmatically focusable for
                  // skip-link / future activation handlers.
                  tabIndex={-1}
                  className={styles.tabPanel}
                >
                  <SwarmViz key={shownRun} state={gameState} feed={{ read: sse.feedRead, failed: sse.status === 'error', missing: sse.status === 'replay_not_found', retry: sse.reconnect }} startingColony={pairWatch || cohortWatch ? sse.runFacts?.startingColony : undefined} playhead={pairWatch || cohortWatch ? watchPlayhead : undefined} stoppedPair={stoppedPair} isReplay={replaySessionId !== null} onNavigateToChat={navigateToChat} talk={talkKey} />
                </section>
              )}

              {activeTab === 'settings' && (
                <section
                  id="tabpanel-settings"
                  aria-label={TAB_NAMES.settings}
                  // tabIndex={-1}: panel contains its own focusable
                  // descendants (buttons, inputs, etc.), so per ARIA APG
                  // we don't insert an extra Tab stop on the panel
                  // itself. -1 keeps it programmatically focusable for
                  // skip-link / future activation handlers.
                  tabIndex={-1}
                  className={styles.tabPanel}
                >
                  <SettingsPanel
                    events={sse.events}
                    logFeed={{ read: sse.feedRead, failed: sse.status === 'error', missing: sse.status === 'replay_not_found', retry: sse.reconnect }}
                    initialSubTab={settingsInitialSubTab}
                    storedData={{
                      kept: history,
                      runOnScreen: runNamed,
                      onClearRun: clearRunOnScreen,
                      onWipeServer: wipesServer ? () => wipeServerData(readAdminToken()) : undefined,
                      onWipedAway: sayWiped,
                      onOpen: handleRunActionsOpen,
                    }}
                    // What a run cost shows as Reports shows it: to the visitor whose key paid, and on a server of one's own.
                    // A digital twin has no report: its own views say what it cost.
                    runOnScreen={!showsDigitalTwin && (showPairUsage || sse.runFacts?.payer === 'server')
                      ? { cost: gameState.cost, models: sse.provenance?.models, verdict: ownVerdict } : null}
                  />
                </section>
              )}

              {activeTab === 'reports' && (
                <section
                  id="tabpanel-reports"
                  aria-label={TAB_NAMES.reports}
                  // tabIndex={-1}: panel contains its own focusable
                  // descendants (buttons, inputs, etc.), so per ARIA APG
                  // we don't insert an extra Tab stop on the panel
                  // itself. -1 keeps it programmatically focusable for
                  // skip-link / future activation handlers.
                  tabIndex={-1}
                  className={styles.tabPanel}
                >
                  {reportsOnTwin ? <EmptyTab kind="twin" /> : <ReportView key={shownRun} state={showPairUsage || sse.runFacts?.payer === 'server' ? gameState : {
                    ...gameState, cost: { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 }, costByActor: {},
                  }} verdict={ownVerdict ?? readVerdict} shownRun={shownRun} runFacts={sse.runFacts}
                    replay={replaySessionId} onSave={menuSave ?? handleSave} onWatch={pairReturn ? seePairVerdict : undefined}
                    shareUrl={verdictRunId === null ? null : buildReplayShareUrl(window.location.origin, verdictRunId, 'reports')}
                    provenance={sse.provenance} reportSections={scenario.ui.reportSections} feedRead={sse.feedRead}
                    scenarioRetrying={scenarioFailed} feedFailed={sse.status === 'error'} retryFeed={sse.reconnect}
                    runStarting={runStarting} runAgain={runAgain} />}
                </section>
              )}

              {activeTab === 'library' && (
                <section
                  id="tabpanel-library"
                  aria-label={TAB_NAMES.library}
                  // tabIndex={-1}: panel contains its own focusable
                  // descendants (buttons, inputs, etc.), so per ARIA APG
                  // we don't insert an extra Tab stop on the panel
                  // itself. -1 keeps it programmatically focusable for
                  // skip-link / future activation handlers.
                  tabIndex={-1}
                  className={styles.tabPanel}
                >
                  <LibraryTab savedRuns={{
                    history: history.entries,
                    // A started run whose first frame has not come is open too.
                    runOpen: sse.events.length > 0 || launching,
                    runLive,
                    onRestore: (entry) => {
                      leaveDigitalTwin();
                      clearShareLink();
                      noteLoadedRun();
                      setRestoredToPlay(loadedRunsNow.current + 1);
                      history.restore(entry, sse.loadEvents);
                      setActiveTab('sim');
                    },
                    // A run kept in this browser only leaves it as the run file Studio opens,
                    // stamped with the scenario on screen only when the run was made under it.
                    // A digital twin's copy leaves as a twin's run file, marked, named and stamped as the result's Download file
                    // writes it: with the scenario the twin ran in, whichever one the page was on when the copy was kept.
                    onExport: (entry) => {
                      const twin = twinArtifactOf(entry.results);
                      persistence.save(entry.events, entry.results, entry.verdict ?? null, entry.provenance ?? null,
                        twin ? twinScenarioStamp(twin) : entry.scenarioShortName === scenario.labels.shortName ? undefined : null,
                        twin ? { kind: TWIN_FILE_KIND, fileName: twinFileName(twin, entry.events.length) } : undefined);
                    },
                    // Delete of a run removes its copy in this browser too.
                    onRemove: (entry) => history.remove(entry.id),
                    onClear: () => {
                      history.clear();
                      persistence.clearCache();
                      void sse.reset();
                      leaveDigitalTwin();
                      setUserTriggeredRun(false);
                      setLaunchedRun(null);
                    },
                  }} />
                </section>
              )}

              {activeTab === 'studio' && (
                <section
                  id="tabpanel-studio"
                  aria-label={TAB_NAMES.studio}
                  // tabIndex={-1}: panel contains its own focusable
                  // descendants (buttons, inputs, etc.), so per ARIA APG
                  // we don't insert an extra Tab stop on the panel
                  // itself. -1 keeps it programmatically focusable for
                  // skip-link / future activation handlers.
                  tabIndex={-1}
                  className={styles.tabPanel}
                >
                  <StudioTab
                    initialSubTab={studioInitialSubTab}
                    openedByAddress={openedOnStudio}
                    beginFile={beginLocalFile}
                    openRun={openStudioRun}
                    runLive={runLive}
                    openingRun={loadPreview.state.kind === 'preview' && loadPreview.state.source === 'studio'}
                  />
                </section>
              )}

              {/* ChatPanel stays mounted across tab switches so per-agent
                  message threads survive when the user jumps to Sim / Reports
                  / Viz and comes back. ChatPanel owns the `threads` Map in
                  local state; unmounting on tab change dropped every
                  conversation the moment the user navigated away. Other tabs
                  (Sim, Viz, Settings, Reports, Log) have no user-generated
                  state at risk and stay on the unmount-on-switch pattern.

                  Hide path: `display: none` via .chatSurfaceHidden — that
                  alone removes the subtree from layout, the a11y tree, and
                  tab order. Do NOT switch to visibility/opacity hiding
                  without auditing chat input + send button focus order
                  (would create a hidden-but-focusable trap).

                  Keyed on the run the page shows (its key, or which run
                  loaded from a file or from history it is): a new run, the
                  same scenario with the same people included, mounts a fresh
                  panel, so no thread and no history from the last run shows
                  or goes to /chat. A reconnect replays the same key and keeps
                  the threads.

                  The panel lists the people of the run on screen, a saved
                  run included, and with no run the example run's people, so
                  it is mounted whatever the page shows.

                  It is the one panel in both its places, as this tab and
                  beside the run on Watch and Visualization (`talk`), so both
                  hold the same conversations. `data-chat-place` says where it
                  stands: its styles follow the place and not the window's
                  width alone (ChatPanel.module.scss). */}
              <section
                id="tabpanel-chat"
                aria-label={TAB_NAMES.chat}
                tabIndex={-1}
                data-chat-place={activeTab === 'chat' ? 'page' : talk.shown ? 'beside' : undefined}
                className={activeTab === 'chat' ? styles.chatSurfaceVisible : talk.shown ? styles.chatBeside : styles.chatSurfaceHidden}
              >
                <ChatPanel
                  key={shownRun}
                  state={gameState}
                  active={activeTab === 'chat'}
                  beside={talk.shown}
                  opened={talk.press}
                  ask={talk.ask}
                  onClose={talk.close}
                  onOpenPage={openChatPage}
                  savedRun={replayOnScreen}
                  liveRunKey={replaySessionId ? null : sse.runKey}
                  savedRunMissing={sse.status === 'replay_not_found'}
                  savedRunRead={sse.replayDone}
                  savedRunFailed={replayOnScreen !== null && feedFailing}
                  onRetrySavedRun={sse.reconnect}
                  feedRead={sse.feedRead}
                  onChatUsage={handleChatUsage}
                  onStartRun={() => setActiveTab('quickstart')}
                  onAddKey={() => {
                    // Settings reads the field to focus from the address as it opens.
                    setActiveTab('settings');
                    window.history.replaceState(window.history.state, '', createSettingsKeyHref(window.location.href));
                  }}
                  onOpenWatchTurn={(turn, place) => {
                    if (phoneHead) {
                      // On a phone the conversation covers the run, also one left open there before the Chat page: it makes
                      // way for the turn it opens, which takes the focus.
                      talk.close('leave');
                      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
                      focusWhenShown('watch-turn-heading');
                    }
                    // Watch reads the colony a phone shows from the address, and the turn from the run's playhead.
                    window.history.replaceState(window.history.state, '', createWatchPlaceHref(window.location.href, place));
                    if (pairWatch) playhead.select(turn);
                    // A run of three colonies or more has no playhead: its grid shows the turn's row.
                    else {
                      setWatchTurnAsked(turn);
                      showWatchTurnRow(turn, () => setWatchTurnAsked(null));
                    }
                    setActiveTab('sim');
                  }}
                />
              </section>

              {/* LOG moved into SETTINGS as a sub-tab; EventLogPanel is now
                  rendered inside SettingsPanel when its sub-tab is 'log'. */}

              {/* About tab redirects to the landing page */}
            </main>
            <PageFoot />
          </div>
          {/* A saved run brings the run status line with it, under every tab:
              while the run loads, the line's box holds its place, so the
              panel above keeps its height when the run arrives. A run that
              fails or is slow is told by the tab that shows it, else here. */}
          {!runExists && replaySessionId !== null && sse.status !== 'replay_not_found' && !(feedFailing && tabTellsOfRun) && !sse.feedRead &&
            <RunStatusBarPlaceholder failed={feedFailing} onRetry={tabTellsOfRun ? undefined : sse.reconnect} />}
          {runExists && <RunStatusBar
            progress={{
              gameState: showsDigitalTwin ? twinState : gameState,
              worldId: showsDigitalTwin ? twinAboutShown.worldId : sse.runFacts?.scenarioId,
              hideTrack: pairWatch && activeTab === 'sim',
              // The twin's progress counts the twin's own fallbacks.
              validationFallbacks: showsDigitalTwin && sse.ownRun ? sse.ownRun.validationFallbacks : sse.validationFallbacks,
            }}
            cost={showStatusCost ? {
              totalTokens: (shownRunCost?.totalTokens ?? 0) + chatUsage.totalTokens,
              totalCostUSD: Math.round(((shownRunCost?.totalCostUSD ?? 0) + chatUsage.costUSD) * 10000) / 10000,
              llmCalls: (shownRunCost?.llmCalls ?? 0) + chatUsage.calls,
            } : undefined}
            costBreakdown={{
              simUSD: shownRunCost?.totalCostUSD ?? 0,
              simCalls: shownRunCost?.llmCalls ?? 0,
              chatUSD: chatUsage.costUSD,
              chatCalls: chatUsage.calls,
            }}
            simStatus={{
              isRunning: showsDigitalTwin ? interventionRunning !== null && twinPhase === 'running' : gameState.isRunning || launching,
              isComplete: showsDigitalTwin ? twinArtifactShown !== null : shownRunComplete,
              isAborted: showsDigitalTwin ? twinStopped || shownTwinStop !== null || twinFailure !== null : sse.isAborted,
              connectionStatus: sse.status,
              // A stopped twin says who stopped it; the feed's own reason is another run's.
              abortReason: shownTwinStop
                ? { reason: shownTwinStop.by === 'reader' ? 'user_aborted' : sse.runKey !== null && sse.runKey !== shownTwinStop.runKey ? 'another_run_started' : 'unknown' }
                : sse.abortReason,
              providerError: sse.providerError,
            }}
          />}
          {verdictModalOpen && sse.verdict && (
            <VerdictModal
              verdict={readVerdict as Record<string, unknown>}
              onClose={() => setVerdictModalOpen(false)}
            />
          )}
          {loadFromUrl.pendingHost && (
            <LoadFromHostModal
              host={loadFromUrl.pendingHost}
              onLoad={loadFromUrl.confirmPending}
              onCancel={loadFromUrl.cancelPending}
            />
          )}
          {loadPreview.metadata && (
            <LoadPreviewModal
              metadata={loadPreview.metadata}
              opener={loadPreview.state.kind === 'preview' && loadPreview.state.source === 'studio'
                ? studioFileOpener.current
                : undefined}
              showOverwriteWarning={sse.events.length > 0 && !replaySessionId}
              currentEventCount={sse.events.length}
              onConfirm={loadPreview.confirm}
              onCancel={loadPreview.cancel}
            />
          )}
          <DropZoneOverlay active={dropZone.isDragging} />
          <ShortcutsOverlay />
          <HowItWorksCard open={howItWorksOpen} onClose={closeHowItWorks} anchor={howItWorksKeyRef} />
        </div>
        </ForgeViewProvider>
        </RunExportProvenanceContext.Provider>
        </ToolRegistryContext.Provider>
       </CitationRegistryContext.Provider>
      </ScenarioLoadContext.Provider>
      </ScenarioReadyContext.Provider>
      </ChatLinksContext.Provider>
      </ScenarioContext.Provider>
     </RunStartContext.Provider>
    </DashboardNavigationContext.Provider>
    </LoadingPlace.Provider>
    </BranchesProvider>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Paracosm] Uncaught error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className={styles.errorBoundary}>
          <div className={styles.errorTitle}>SIMULATION ERROR</div>
          <div className={styles.errorMessage}>{this.state.error.message}</div>
          <button
            onClick={() => { this.setState({ error: null }); window.location.reload(); }}
            className={styles.errorReload}
          >
            Reload Dashboard
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <RunTurnsProvider>
            <ServerFactsProvider>
              <AiWrittenPage><AppContent /></AiWrittenPage>
            </ServerFactsProvider>
          </RunTurnsProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
