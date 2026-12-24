import { sendRunEvent } from '../../analytics/send';
import { AiWritten, isAiWritten, isAiWrittenPassage } from '../shared/AiWritten';
import { useMemo, useEffect, useId, useRef, useState, useCallback, type CSSProperties, type ReactNode } from 'react';
import type { RunProvenance } from '../../../../engine/schema/index.js';
import type { RunFacts } from '../../hooks/useSSE';
import type { GameState } from '../../hooks/useGameState';
import { useCitationContext } from '../../hooks/useCitationRegistry';
import { useToolContext } from '../../hooks/useToolRegistry';
import { useBranchesContext } from '../branches/BranchesContext';
import { useDashboardNavigation, useRunStart, useScenarioContext, useScenarioReady } from '../../App';
import { useScenarioLabels } from '../../hooks/useScenarioLabels';
import { useScenarioById } from '../../hooks/useScenario';
import { turnTime } from '../shared/turnTime';
import { ForkModal, type ForkConfirmPayload } from './ForkModal';
import { canForkAtTurn, forkFinalTurn, forkParentForPost, forkRunLimits, parentRunLeaders } from './ForkModal.helpers';
import { useServerFactsIfProvided } from '../quickstart/first-screen/useServerFacts';
import { forkModelRouting, recordedRunProvider } from '../../hooks/useLastLaunchConfig';
import forkStyles from './ForkModal.module.scss';
import { Badge } from '../shared/Badge';
import { CitationPills } from '../shared/CitationPills';
import { ReferencesSection } from '../shared/ReferencesSection';
import { sendForgeEvent } from '../../analytics/forgeEvents';
import { TOOLBOX_TITLE } from '../forge/forgeWords';
import { ToolboxList } from '../forge/ToolboxList';
import toolboxStyles from '../forge/ToolboxList.module.scss';
import { VerdictPanel } from '../sim/VerdictCard';
import { CostBreakdownModal } from '../layout/CostBreakdownModal';
import { CommanderTrajectoryCard } from './CommanderTrajectoryCard';
import {
  buildReportSections,
  REPORT_ARTIFACT_LABELS,
  REPORT_FOCUS_LABELS,
  type EventReportSection,
} from './reportSections';
import { CohortVerdict } from './CohortVerdict';
import { RunStrip } from './RunStrip';
import { MetricSparklines, ReportFinalFigures, finalFigureLines } from './MetricSparklines';
import { ReportSideNav } from './ReportSideNav';
import { ReportDownloads, type ReportData } from './ReportDownloads';
import { OUTCOME_WORDS } from '../forge/forgeWords';
import { ReportRunPicker } from './ReportRunPicker';
import { isPairVerdict, pairOutcome } from '../sim/PairVerdict';
import { WatchGridPanels } from '../sim/WatchGridPanels';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { collectMetricSeries, collectMetricSeriesCohort, collectRunStripData } from './reports-shared';
import { getActorColorVar } from '../../hooks/useGameState';
import { EmptyTab } from '../layout/EmptyTab';
import { TabLoading } from '../layout/lazyTab';
import { useReveal } from '../shared/Loading';
import { runTabStart } from '../layout/runTabStart';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { TalkWithLink } from '../chat/TalkWithLink';
import styles from './ReportView.module.scss';
import { emitLaunched } from '../../scenario-sync';
import { keepTabRun, readTabRun, tabRunHeader } from '../../tab-run';

/**
 * Tiny hook for booleans persisted to localStorage. Used here to remember
 * whether the user expanded the References / Forged Toolbox sections in
 * the Reports tab, so their preference survives navigation and reloads.
 */
function usePersistedToggle(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initial : raw === '1';
    } catch { return initial; }
  });
  const set = useCallback((v: boolean) => {
    setValue(v);
    try { window.localStorage.setItem(key, v ? '1' : '0'); } catch {}
  }, [key]);
  return [value, set];
}

interface ReportViewProps {
  state: GameState;
  verdict?: Record<string, unknown> | null;
  /** Names the run the page shows. What the verdict's export key said
   *  about one run never shows on the next, the same saved file loaded
   *  again included. */
  shownRun?: string;
  runFacts?: RunFacts | null;
  replay?: string | null;
  onSave: () => void;
  provenance?: RunProvenance | null;
  onWatch?: () => void;
  reportSections: Array<'crisis' | 'departments' | 'decision' | 'outcome' | 'quotes' | 'causality'>;
  /** The page has read what run its source holds (useSSE's `feedRead`).
   *  Until then, with no run to report, Reports draws its loading shapes
   *  rather than its empty state. */
  feedRead: boolean;
  /** The page is retrying its scenario request. */
  scenarioRetrying?: boolean;
  /** The run's feed has failed and is being retried (useSSE's status 'error'). */
  feedFailed?: boolean;
  /** Opens the run's feed again: the loading view's Retry key. */
  retryFeed?: () => void;
  /** The feed identified a run and reported its starting phase. */
  runStarting?: boolean;
}

interface EventBlock {
  /** Index within the turn (0..totalEvents-1). */
  eventIndex: number;
  /** Total events in this turn. */
  totalEvents: number;
  title?: string;
  category?: string;
  emergent?: boolean;
  description?: string;
  decision?: string;
  decisionAuthorship?: { aiWrittenFields?: unknown };
  eventAuthorship?: { aiWrittenFields?: unknown };
  rationale?: string;
  policies?: string[];
  outcome?: string;
  depts: Record<string, { summary: string; aiWrittenFields?: unknown; tools: number; citations: number; citationList: Array<{ text: string; url: string; doi?: string }> }>;
}

interface TurnData {
  time?: number;
  metrics?: Record<string, unknown>;
  events: Map<number, EventBlock>;
  reactions: Array<Record<string, unknown>>;
  totalReactions: number;
}

function emptyTurn(): TurnData {
  return { events: new Map(), reactions: [], totalReactions: 0 };
}

function getEventBlock(turn: TurnData, eventIndex: number, totalEvents: number): EventBlock {
  let block = turn.events.get(eventIndex);
  if (!block) {
    block = { eventIndex, totalEvents, depts: {} };
    turn.events.set(eventIndex, block);
  }
  if (totalEvents > block.totalEvents) block.totalEvents = totalEvents;
  return block;
}

/**
 * Fold one actor's SSE events into a `Map<turn, TurnData>`. Pure helper
 * shared by the pair-mode turn map (used by RunStrip / Sparklines /
 * Trajectory) and the N-actor turn map (used by the turn-by-turn report
 * for 3+ actor runs). Refactor target: the original
 * inline implementation in the `turns` useMemo lived only in pair-mode
 * scope, which made it impossible to render any actor outside the
 * picked pair without re-walking the full event stream per actor.
 */
function buildSideTurnMap(
  events: Array<{ type: string; turn?: number; data?: Record<string, unknown> }> | undefined,
): Map<number, TurnData> {
  const map = new Map<number, TurnData>();
  if (!events) return map;
  const pending = new Map<number, { decision: string; rationale: string; policies: string[]; aiWrittenFields?: unknown }>();
  for (const evt of events) {
    const turn = evt.turn;
    // Reject only events with no turn assignment. Falsy `!turn` would
    // also drop turn === 0; while the runtime currently emits turns
    // starting at 1, scenario hooks COULD legitimately emit turn 0
    // events (e.g. an opening prologue or "turn-zero" intro state),
    // and silently dropping them would surface as a missing turn row
    // in the report.
    if (typeof turn !== 'number') continue;
    let t = map.get(turn);
    if (!t) { t = emptyTurn(); map.set(turn, t); }
    const eventIndex = Number(evt.data?.eventIndex ?? 0);
    const totalEvents = Number(evt.data?.totalEvents ?? 1);

    if (evt.type === 'turn_start') {
      if (evt.data?.time != null) t.time = evt.data.time as number;
      if (evt.data?.metrics) t.metrics = evt.data.metrics as Record<string, unknown>;
      if (evt.data?.title && evt.data?.title !== 'Director generating...' && !evt.data?.totalEvents) {
        const block = getEventBlock(t, 0, 1);
        block.title = evt.data.title as string;
        block.category = evt.data.category as string | undefined;
        block.emergent = evt.data.emergent as boolean | undefined;
        block.description = (evt.data.crisis as string) || (evt.data.turnSummary as string) || '';
      }
    }
    if (evt.type === 'event_start') {
      const block = getEventBlock(t, eventIndex, totalEvents);
      block.title = evt.data?.title as string | undefined;
      block.eventAuthorship = { aiWrittenFields: evt.data?.aiWrittenFields };
      block.category = evt.data?.category as string | undefined;
      block.emergent = evt.data?.emergent as boolean | undefined;
      block.description = (evt.data?.description as string) || (evt.data?.turnSummary as string) || '';
    }
    if (evt.type === 'decision_made') {
      pending.set(eventIndex, {
        decision: String(evt.data?.decision || ''),
        rationale: String(evt.data?.rationale || ''),
        aiWrittenFields: evt.data?.aiWrittenFields,
        policies: Array.isArray(evt.data?.selectedPolicies)
          ? (evt.data.selectedPolicies as unknown[]).map(p => typeof p === 'string' ? p : JSON.stringify(p))
          : [],
      });
    }
    if (evt.type === 'outcome') {
      const block = getEventBlock(t, eventIndex, totalEvents);
      block.outcome = String(evt.data?.outcome || '');
      const p = pending.get(eventIndex);
      if (p) {
        block.decision = p.decision;
        block.rationale = p.rationale;
        block.policies = p.policies;
        block.decisionAuthorship = p;
      } else if (evt.data?._decision) {
        block.decision = String(evt.data._decision);
        block.rationale = String(evt.data._rationale || '');
        block.policies = (evt.data._policies as string[]) || [];
        block.decisionAuthorship = { aiWrittenFields: evt.data.aiWrittenFields };
        pending.delete(eventIndex);
      }
    }
    if (evt.type === 'specialist_done') {
      const block = getEventBlock(t, eventIndex, totalEvents);
      const dept = evt.data?.department as string;
      if (dept) {
        const filtered = (evt.data?._filteredTools as Array<Record<string, unknown>>) || [];
        const approvedCount = filtered.filter((tool) => tool?.approved !== false).length;
        block.depts[dept] = {
          aiWrittenFields: evt.data?.aiWrittenFields,
          // reportSummary holds the department's whole summary; runs saved
          // before it existed carry only summary, the event's one-line form.
          summary: (evt.data?.reportSummary as string) || (evt.data?.summary as string) || '',
          tools: approvedCount,
          citations: Number(evt.data?.citations ?? 0),
          citationList: (evt.data?.citationList as Array<{ text: string; url: string; doi?: string }>) || [],
        };
      }
    }
    if (evt.type === 'agent_reactions') {
      t.reactions = ((evt.data?.reactions as Array<Record<string, unknown>>) || []).slice(0, 3);
      t.totalReactions = Number(evt.data?.totalReactions ?? 0);
    }
  }
  return map;
}

export function ReportView({ state, verdict, shownRun, runFacts, replay, onSave, onWatch, provenance, reportSections, feedRead, scenarioRetrying, feedFailed = false, retryFeed, runStarting }: ReportViewProps) {
  const desktop = useMediaQuery('(width >= 1024px)');
  const [selectedTurn, setSelectedTurn] = useState<number | null>(null);
  const focusedTurn = useRef<string | null>(null);
  // Tail-to-bottom: auto-scroll on new turns only when the user is
  // already near the bottom. Releases as soon as they scroll up to
  // read an earlier turn, or when the address opens one.
  const pinnedRef = useRef(false);
  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!/^turn-\d+$/.test(hash) || focusedTurn.current === hash) return;
    const section = document.getElementById(hash);
    if (!section) return;
    focusedTurn.current = hash;
    setSelectedTurn(Number(hash.slice(5)));
    pinnedRef.current = false;
    section.focus();
    section.scrollIntoView({ block: 'start' });
  }, [state]);
  // Back and Forward between turns the picker chose move the picker and
  // the reader with the address.
  useEffect(() => {
    const onHistory = () => {
      const hash = window.location.hash.slice(1);
      if (!/^turn-\d+$/.test(hash)) return;
      focusedTurn.current = hash;
      setSelectedTurn(Number(hash.slice(5)));
      pinnedRef.current = false;
      const section = document.getElementById(hash);
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: 'start' });
    };
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, []);
  const citationRegistry = useCitationContext();
  const toolRegistry = useToolContext();
  // User's expand/collapse preference for References + Toolbox in this tab,
  // persisted across reloads. Default collapsed so the actual report
  // (turn-by-turn events) is the focus when the tab opens.
  const [refsOpen, setRefsOpen] = usePersistedToggle('paracosm-reports-refs-open', false);
  const [toolsOpen, setToolsOpen] = usePersistedToggle('paracosm-reports-tools-open', false);
  // Cost breakdown moved off the dense StatsBar; Reports is the right
  // home for the full modal since users land here to dig into the run.
  const [costOpen, setCostOpen] = useState(false);
  // Fork UX (Tier 2 Spec 2B): a per-turn "Fork at turn N" button
  // visible once the parent run is terminal and snapshots exist.
  const { state: branchesState, dispatch: branchesDispatch } = useBranchesContext();
  const navigate = useDashboardNavigation();
  const runStart = useRunStart();
  const labels = useScenarioLabels();
  const [forkModalAtTurn, setForkModalAtTurn] = useState<number | null>(null);
  const parentArtifact = branchesState.parent;
  const pageScenario = useScenarioContext();
  // The colonies' time in the run's own unit, read from its scenario; bare numbers while that is not known.
  const runScenario = useScenarioById(runFacts?.scenarioId && runFacts.scenarioId !== pageScenario.id ? runFacts.scenarioId : undefined);
  // A run that names no scenario is read in the page's, as the rest of Reports reads it.
  const runOwnScenario = !runFacts?.scenarioId || runFacts.scenarioId === pageScenario.id ? pageScenario : runScenario;
  const runLabels = runOwnScenario?.labels;
  const pageScenarioReady = useScenarioReady();
  // A fork runs in its parent's scenario, and the live feed shows a run
  // only in the page's own, so a run loaded from another scenario's file
  // is not forked from this page: its fork would never show here.
  const parentScenario = parentArtifact?.metadata?.scenario;
  const parentInOtherScenario = typeof parentScenario?.id === 'string' && parentScenario.id !== pageScenario.id;
  // The fork posts no provider key, so on the hosted demo it runs on the
  // host's keys under the demo caps (forkRunLimits).
  const serverFacts = useServerFactsIfProvided();
  const forkServer = serverFacts?.adminConfig;
  const forkLimitsKnown = forkServer?.status === 'ready' && (
    forkServer.hostedDemo === false || (forkServer.hostedDemo === true && forkServer.demoCaps?.maxTurns !== undefined)
  );
  const forkLimits = parentArtifact && forkLimitsKnown ? forkRunLimits(parentArtifact, forkServer) : undefined;
  const forkLimitsMessage = forkLimitsKnown ? undefined : forkServer?.status === 'loading'
    ? "Checking this demo's limits."
    : forkServer?.status === 'error' ? "Couldn't check this demo's limits. Retrying."
      : "Couldn't check this demo's limits. Reload the page to retry.";
  const forkLimitsMessageId = useId();
  const showsForkControl = (turnNum: number) => Boolean(
    parentArtifact && !state.isRunning && pageScenarioReady && !parentInOtherScenario
    && canForkAtTurn(parentArtifact, turnNum, forkLimitsKnown ? forkServer : undefined),
  );
  const renderForkButton = (turnNum: number) => showsForkControl(turnNum) && (
    <button
      type="button"
      className={forkStyles.forkButton}
      // Not `disabled`: the dialog asks for the limits again as it opens, and closing it before they come has to
      // return focus here.
      aria-disabled={!forkLimits || undefined}
      aria-describedby={forkLimitsMessage ? forkLimitsMessageId : undefined}
      aria-label={`Fork at ${labels.time} ${turnNum}`}
      onClick={() => {
        if (!forkLimits) return;
        serverFacts?.refreshAdminConfig();
        setForkModalAtTurn(turnNum);
      }}
    >
      &#x21B3; Fork at {labels.Time} {turnNum}
    </button>
  );
  const handleForkConfirm = useCallback(
    async (payload: ForkConfirmPayload) => {
      setForkModalAtTurn(null);
      const started = performance.now();
      const localId = `branch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      branchesDispatch({
        type: 'BRANCH_OPTIMISTIC',
        localId,
        forkedAtTurn: payload.atTurn,
        actorName: payload.leader.name,
        actorArchetype: payload.leader.archetype,
      });
      const parentTurns = forkFinalTurn(payload.parentArtifact);
      const seed = payload.seedOverride ?? payload.parentArtifact.metadata.seed ?? 42;
      try {
        const res = await fetch('/setup', {
          method: 'POST',
          // The token of the run this tab started before, which the fork replaces.
          headers: { 'Content-Type': 'application/json', ...tabRunHeader(readTabRun()?.runKey) },
          body: JSON.stringify({
            actors: [payload.leader],
            turns: parentTurns,
            seed,
            // A run on a model on this computer forks there too.
            ...forkModelRouting(payload.parentArtifact),
            captureSnapshots: true,
            customEvents: payload.customEvents,
            forkFrom: {
              parentArtifact: forkParentForPost(payload.parentArtifact),
              atTurn: payload.atTurn,
            },
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          branchesDispatch({
            type: 'BRANCH_ERROR',
            localId,
            message: errBody.error ?? `HTTP ${res.status}`,
          });
          return;
        }
        const launched = (await res.json().catch(() => ({}))) as { visitorId?: string; runKey?: string; runToken?: string };
        sendRunEvent('simulation_forked', performance.now() - started);
        // The fork opens under its own key, including when launched from playback.
        runStart(typeof launched.runKey === 'string' ? launched.runKey : undefined);
        keepTabRun(launched.runKey, launched.runToken);
        emitLaunched(window, launched);
        // Branches is a sub-tab of Studio after the merge.
        navigate('studio');
      } catch (err) {
        branchesDispatch({
          type: 'BRANCH_ERROR',
          localId,
          message: String(err),
        });
      }
    },
    [branchesDispatch, navigate, runStart],
  );
  // Actor pair selection. For 2-actor runs the picker is hidden and the
  // canonical actorIds[0]/[1] pair is used. For 3+ actor runs the user
  // can swap either side via a dropdown so they can browse the cohort
  // pairwise without ever feeling like the report is locked to the
  // first two leaders. The selected ids feed every memo below — the
  // turn map, the strip cells, the sparklines, the trajectory cards,
  // and the cost breakdown — so the whole report rotates as one.
  const defaultAId = state.actorIds[0] ?? null;
  const defaultBId = state.actorIds[1] ?? null;
  const [pickedAId, setPickedAId] = useState<string | null>(defaultAId);
  const [pickedBId, setPickedBId] = useState<string | null>(defaultBId);
  // Reset selection if the run just rotated to a different cohort.
  // Without this, switching scenarios mid-session leaves a stale id
  // that maps to nothing and the view goes blank.
  useEffect(() => {
    if (pickedAId && !state.actorIds.includes(pickedAId)) setPickedAId(defaultAId);
    if (pickedBId && !state.actorIds.includes(pickedBId)) setPickedBId(defaultBId);
  }, [state.actorIds, pickedAId, pickedBId, defaultAId, defaultBId]);
  const aId = pickedAId ?? defaultAId;
  const bId = pickedBId ?? defaultBId;
  const isNActor = state.actorIds.length > 2;

  // Per-actor turn map. One entry per actor, keyed by actor id. The
  // pair-mode `turns` derivation below picks two of these for the
  // strip/sparklines/trajectory; the N-actor turn-by-turn view
  // (`nActorTurnList`) renders all of them. Memoizing on `state` only
  // keeps the heavy fold off the picker hot path — swapping aId/bId
  // re-derives the cheap pair view but never re-walks the events.
  const perActorTurns = useMemo(() => {
    const out = new Map<string, Map<number, TurnData>>();
    for (const id of state.actorIds) {
      out.set(id, buildSideTurnMap(state.actors[id]?.events));
    }
    return out;
  }, [state]);

  const turns = useMemo(() => {
    // Pair-mode derivation: pick the user's currently selected aId/bId
    // out of the per-actor map. RunStrip + MetricSparklines +
    // CommanderTrajectoryCard pair are pair-shaped visualizations so
    // they always read from this view. For 2-actor runs aId/bId
    // collapse to actorIds[0]/[1] and behavior is unchanged.
    const aMap = (aId && perActorTurns.get(aId)) || new Map<number, TurnData>();
    const bMap = (bId && perActorTurns.get(bId)) || new Map<number, TurnData>();
    const turnNums = new Set<number>([...aMap.keys(), ...bMap.keys()]);
    return [...turnNums]
      .sort((x, y) => x - y)
      .map((t) => [t, { a: aMap.get(t) ?? emptyTurn(), b: bMap.get(t) ?? emptyTurn() }] as [number, { a: TurnData; b: TurnData }]);
  }, [perActorTurns, aId, bId]);

  // N-actor turn list: ordered by turn, then per-actor cells indexed
  // off state.actorIds so column order on screen matches the launch
  // order users already see in the SIM tab. Only consumed by the
  // 3+ actor turn-by-turn render.
  const nActorTurnList = useMemo<Array<[number, Map<string, TurnData>]>>(() => {
    if (!isNActor) return [];
    const turnSet = new Set<number>();
    for (const m of perActorTurns.values()) {
      for (const k of m.keys()) turnSet.add(k);
    }
    return [...turnSet]
      .sort((x, y) => x - y)
      .map((t) => {
        const cells = new Map<string, TurnData>();
        for (const id of state.actorIds) {
          cells.set(id, perActorTurns.get(id)?.get(t) ?? emptyTurn());
        }
        return [t, cells];
      });
  }, [isNActor, perActorTurns, state.actorIds]);

  const firstId = aId;
  const secondId = bId;
  const sideA = firstId ? state.actors[firstId] : null;
  const sideB = secondId ? state.actors[secondId] : null;
  const nameA = sideA?.leader?.name || 'Leader A';
  const nameB = sideB?.leader?.name || 'Leader B';
  const hasTrajectories = (sideA?.events.some(e => e.type === 'personality_drift') ?? false) || (sideB?.events.some(e => e.type === 'personality_drift') ?? false);
  const hasQuotes = turns.some(([, sides]) => sides.a.reactions.length > 0 || sides.b.reactions.length > 0);
  const hasCausality = turns.some(([, sides]) => (
    [...sides.a.events.values(), ...sides.b.events.values()].some(block => Boolean(block.rationale))
  ));
  const reportPlan = useMemo(() => buildReportSections({
    configuredSections: reportSections,
    hasQuotes,
    hasCausality,
    hasVerdict: Boolean(verdict),
    hasTrajectories,
    hasCost: Boolean(state.cost && state.cost.llmCalls > 0),
    hasToolbox: toolRegistry.list.length > 0,
    hasReferences: citationRegistry.list.length > 0,
  }), [
    reportSections,
    hasQuotes,
    hasCausality,
    verdict,
    hasTrajectories,
    state.cost,
    toolRegistry.list.length,
    citationRegistry.list.length,
  ]);

  // Derivations for the new top-of-report surfaces. All memoized on the
  // same inputs the existing turn map uses so they update in sync.
  // Strip + sparklines respect the picker so swapping actors rotates
  // every panel that mentions A/B in lockstep.
  const stripCells = useMemo(() => collectRunStripData(turns), [turns]);
  // The chart follows the selected pair.
  const metricSeries = useMemo(() => collectMetricSeries(state, aId, bId), [state, aId, bId]);
  // The final table keeps every leader, independent of the followed pair.
  const cohortMetricSeries = useMemo(
    () => collectMetricSeriesCohort(state, getActorColorVar),
    [state],
  );
  // All hooks must be declared before any conditional return, otherwise
  // React throws #310 ("rendered more hooks than during the previous
  // render") when the empty-state early-return branch stops taking.
  const scrollRef = useRef<HTMLDivElement>(null);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };
  useEffect(() => {
    if (!state.isRunning || !pinnedRef.current) return;
    if (scrollRef.current && turns.length > 0) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [state.isRunning, turns.length]);
  const online = useOnline();
  const noEvents = !(sideA?.events.length ?? 0) && !(sideB?.events.length ?? 0);
  // The report fades in over the placeholder when the placeholder showed.
  const reveal = useReveal('tab:ReportView', !noEvents);

  if (noEvents) {
    // Differentiate "never ran" from "currently running, no events
    // yet": during the launch + research window the SSE stream is
    // already flowing but the first turn-event hasn't arrived. Showing
    // the static "Run a simulation first" copy in that window read as
    // "the run isn't happening" even though it was. Mirror SimView's
    // launching/connecting language and surface a spinner.
    if (state.isRunning || runStarting) {
      return (
        <div className={styles.empty}>
          <div className={`${styles.emptyMsg} ${styles.emptyMsgRunning ?? ''}`} role="status" aria-live="polite">
            <span className={styles.emptySpinner} aria-hidden="true" />
            <span>Awaiting first turn — the report populates once the kernel reports an event.</span>
          </div>
        </div>
      );
    }
    // Before the page has read its source it does not know whether a run
    // is on its way: the empty state drawn then was replaced by the run.
    if (runTabStart({ runDrawn: false, feedRead, online }) === 'loading') return <TabLoading tab="ReportView" scenarioRetrying={scenarioRetrying} failed={feedFailed} onRetry={retryFeed} />;
    return <EmptyTab kind="reports" />;
  }

  const allTurns = (isNActor ? nActorTurnList : turns).map(([turn]) => turn);
  const currentTurn = selectedTurn ?? allTurns.at(-1);
  const jumpToTurn = (turn: number) => {
    setSelectedTurn(turn);
    pinnedRef.current = false;
    const url = new URL(window.location.href);
    url.hash = `turn-${turn}`;
    window.history.pushState(window.history.state, '', url);
    const target = document.getElementById(`turn-${turn}`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  };
  const finalTurn = allTurns.at(-1);
  const forkableTurns = allTurns.filter(showsForkControl);
  const forkTurn = selectedTurn !== null && forkableTurns.includes(selectedTurn) ? selectedTurn : forkableTurns[0];
  const scenarioName = runFacts?.name ?? pageScenario.labels.name;
  const leaders = state.actorIds.length;
  // A cohort verdict ranks the leaders that finished: an actor that stopped
  // or met a provider error is left out of its list.
  const rankedActors = verdict?.actors;
  const rankings = verdict?.rankings;
  const ranked = Array.isArray(rankedActors) ? rankedActors.length
    : Array.isArray(rankings) ? rankings.length : leaders;
  const runLine = [
    leaders > 2 ? `${leaders} leaders` : state.actorIds.map(id => state.actors[id]?.leader?.name ?? id).join(' and '),
    state.isRunning ? `Turn ${state.turn} of ${state.maxTurns} so far.`
      : `${finalTurn ?? state.turn} ${(finalTurn ?? state.turn) === 1 ? 'turn' : 'turns'}.`,
    runFacts?.payer === 'host' ? 'A free run.' : runFacts?.payer === 'own' ? 'On your own API key.' :
      runFacts?.payer === 'server' ? 'On this server’s API keys.' : '',
    runFacts?.startedAt === undefined ? '' : new Intl.DateTimeFormat('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
    }).format(runFacts.startedAt),
  ].filter(Boolean).join(' ');
  const outcome = state.isRunning ? '' : isPairVerdict(verdict) && verdict && !verdict.skipped
    ? pairOutcome(verdict, [nameA, nameB])
    : verdict?.mode === 'cohort' && typeof verdict.winner === 'string' && !verdict.skipped
      ? `${verdict.winner} ranks first of ${ranked}.`
      : leaders > 50 ? `${leaders} leaders, compared by their figures.` : 'No verdict came back for this run.';
  const contents = <ReportSideNav scrollRoot={scrollRef} desktop={desktop} />;
  // The download reads these whole: the page shows the tools a window at a
  // time, the sources in a fold and the end table a page at a time.
  const reportData = (): ReportData => ({
    tools: toolRegistry.list.map(tool => [
      `${tool.n}. ${tool.name}, ${tool.actorName}, ${tool.firstForgedDepartment}, turn ${tool.firstForgedTurn}.`,
      tool.description, `${OUTCOME_WORDS[tool.outcome === 'passed' ? 'passed' : 'didNotPass']}.`,
    ].filter(Boolean).join(' ')),
    sources: citationRegistry.list.map(source => `[${source.n}] ${source.text}${source.url ? `, ${source.url}` : ''}`),
    figures: finalFigureLines(cohortMetricSeries, state.actorIds),
  });

  return (
    <div className={['reports-layout', styles.layout, reveal].filter(Boolean).join(' ')}>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className={`reports-content ${styles.scroll}`}
        role="region"
        aria-label="Turn-by-turn report"
      >
      {pageScenarioReady && parentInOtherScenario && (
        <p className={styles.forkNotice} role="note">
          This run is in {parentScenario?.name ?? parentScenario?.id}, and a fork runs in its parent&apos;s scenario. Switch to {parentScenario?.name ?? parentScenario?.id} to fork it.
        </p>
      )}
      <header className={styles.reportHead} data-report-head>
        <h1 data-report-skip>{scenarioName}</h1>
        {outcome && <p className={styles.outcome}>{outcome}</p>}
        <p className={styles.runLine}>{runLine}</p>
        {/* One row of keys; each menu opens its panel over the report under the row. */}
        <div className={styles.reportActions} data-report-skip>
          <ReportDownloads report={scrollRef} title={scenarioName} onSave={onSave} verdict={verdict}
            provenance={provenance} data={reportData} />
          <ReportRunPicker replay={replay} scenarioId={runFacts?.scenarioId ?? pageScenario.id} />
          {onWatch && <button type="button" onClick={onWatch}>See it on Watch</button>}
        </div>
      </header>
      {!desktop && contents}

      <section id="summary" className={styles.reportSection}>
        <h2 tabIndex={-1}>Verdict</h2>
        {leaders > 50 && verdict?.skipped === true && verdict.reason === 'cohort_too_large' &&
          <p className={styles.runLine}>No ranking: the judge ranks up to 50 leaders.</p>}
        {verdict && !verdict.skipped &&
          <VerdictPanel verdict={verdict} shownRun={shownRun} pairTone showOutcome={false} />}
        <CohortVerdict state={state} />
      </section>

      <section id="turns" className={styles.reportSection}>
        <h2 tabIndex={-1}>Turns</h2>
        {allTurns.length > 0 && (
          <label className={styles.turnPicker}>
            Turn
            <select value={currentTurn} onChange={event => jumpToTurn(Number(event.target.value))}>
              {allTurns.map(turn => <option key={turn} value={turn}>{turn}</option>)}
            </select>
          </label>
        )}
        {stripCells.length > 0 && (
          <section id="strip">
            <RunStrip turns={stripCells} leaderAName={nameA} leaderBName={nameB} onJumpToTurn={jumpToTurn} timeUnit={runLabels?.timeUnitNoun} />
          </section>
        )}
      {costOpen && state.cost && state.cost.llmCalls > 0 && (
        <CostBreakdownModal
          combined={state.cost}
          leaderA={(firstId ? state.costByActor[firstId] : undefined) ?? { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 }}
          leaderB={(secondId ? state.costByActor[secondId] : undefined) ?? { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 }}
          leaderAName={sideA?.leader?.name}
          leaderBName={sideB?.leader?.name}
          actors={isNActor ? state.actorIds.map((id) => ({
            actorId: id,
            name: state.actors[id]?.leader?.name || id,
            cost: state.costByActor[id] ?? { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 },
          })) : undefined}
          onClose={() => setCostOpen(false)}
        />
      )}

      {/* Turn-by-turn: split rendering between pair-mode (N=2) and the
          N-actor horizontally-scrolling view (N>=3). Pair mode keeps
          the rich DiffBadge + TurnSharedFooter layout the dashboard has
          shipped since v0.5; N-actor mode mirrors the SIM tab's
          MultiActorTurnGrid pattern so all actors are visible per turn
          instead of the previous "first 2 of N" silent truncation that
          left users thinking they were looking at the wrong run. */}
      {!isNActor && turns.map(([turnNum, sides]) => {
        const a = sides.a;
        const b = sides.b;
        const time = a.time || b.time || undefined;
        // The turn's time in the run's own unit: "Week 3", "Year 2043"; nothing where it is the turn's own number.
        const when = turnTime(turnNum, time, runLabels?.timeUnitNoun);
        const eventCount = Math.max(
          ...[...a.events.values()].map(e => e.totalEvents),
          ...[...b.events.values()].map(e => e.totalEvents),
          1,
        );
        // Determine divergence by comparing event titles between A and B
        const aFirst = a.events.get(0)?.title;
        const bFirst = b.events.get(0)?.title;
        const diverged = !!(aFirst && bFirst && aFirst !== bFirst);

        return (
          <section
            key={turnNum}
            id={`turn-${turnNum}`}
            tabIndex={-1}
            className={[styles.turnSection, diverged ? styles.diverged : ''].filter(Boolean).join(' ')}
          >
            <div className={styles.turnHeader}>
              <span className={styles.turnTitle} data-report-heading>
                Turn {turnNum}{when && <> &mdash; {when}</>}
                {eventCount > 1 && (
                  <span className={styles.turnEventCount}>{eventCount} events</span>
                )}
              </span>
              <div className={styles.turnHeaderRight}>
                <span className={[styles.divergenceFlag, diverged ? styles.diverged : ''].filter(Boolean).join(' ')}>
                  {diverged ? 'DIVERGENT' : 'SHARED'}
                </span>
              </div>
            </div>

            {/* Render each event as its own row of two side-by-side blocks */}
            {Array.from({ length: eventCount }).map((_, ei) => (
              <div
                key={ei}
                className={`responsive-grid-2 ${ei < eventCount - 1 ? styles.eventGridSpaced : styles.eventGrid}`}
              >
                <EventSide block={a.events.get(ei)} eventIndex={ei} totalEvents={eventCount} name={nameA} sideColor="var(--vis)" sections={reportPlan.eventSections} runOver={!state.isRunning} />
                <EventSide block={b.events.get(ei)} eventIndex={ei} totalEvents={eventCount} name={nameB} sideColor="var(--eng)" sections={reportPlan.eventSections} runOver={!state.isRunning} />
              </div>
            ))}

            {/* Per-turn shared sections: colony state + agent voices */}
            <div className={`responsive-grid-2 ${styles.footerGrid}`}>
              <TurnSharedFooter data={a} name={nameA} sideColor="var(--vis)" showQuotes={reportPlan.footerSections.includes('quotes')} colony={0} />
              <TurnSharedFooter data={b} name={nameB} sideColor="var(--eng)" showQuotes={reportPlan.footerSections.includes('quotes')} colony={1} />
            </div>
          </section>
        );
      })}

      {isNActor && nActorTurnList.map(([turnNum, cells]) => {
        // N-actor turn section. Each row of EventSide cards lives inside
        // its own horizontal-scroll track so 3-300 columns line up
        // without forcing the page to scroll horizontally as a whole.
        // Determine divergence at the cohort level: any two actors with
        // different event-0 titles flips the badge.
        const titles: string[] = [];
        let firstTime: number | undefined;
        let maxEventCount = 1;
        for (const id of state.actorIds) {
          const td = cells.get(id);
          if (!td) continue;
          if (firstTime == null) firstTime = td.time;
          for (const ev of td.events.values()) {
            if (ev.totalEvents > maxEventCount) maxEventCount = ev.totalEvents;
          }
          const title = td.events.get(0)?.title;
          if (title) titles.push(title);
        }
        const diverged = new Set(titles).size > 1;
        const when = turnTime(turnNum, firstTime, runLabels?.timeUnitNoun);
        return (
          <section
            key={turnNum}
            id={`turn-${turnNum}`}
            tabIndex={-1}
            className={[styles.turnSection, diverged ? styles.diverged : ''].filter(Boolean).join(' ')}
          >
            <div className={styles.turnHeader}>
              <span className={styles.turnTitle} data-report-heading>
                Turn {turnNum}{when && <> &mdash; {when}</>}
                {maxEventCount > 1 && (
                  <span className={styles.turnEventCount}>{maxEventCount} events</span>
                )}
              </span>
              <div className={styles.turnHeaderRight}>
                <span className={[styles.divergenceFlag, diverged ? styles.diverged : ''].filter(Boolean).join(' ')}>
                  {diverged ? 'DIVERGENT' : 'SHARED'}
                </span>
              </div>
            </div>

            {/* One scroll track per event (so multi-event turns stack
                vertically while each event row scrolls horizontally
                across all N actors). Cell width is bound by CSS
                (--n-actor-cell-min-width) so 4 actors fill the
                viewport while 50 actors trigger horizontal scroll
                without breaking layout. */}
            {Array.from({ length: maxEventCount }).map((_, ei) => (
              <div key={ei} className={ei < maxEventCount - 1 ? styles.nActorEventTrackSpaced : styles.nActorEventTrack}>
                {state.actorIds.map((id, idx) => {
                  const td = cells.get(id);
                  const block = td?.events.get(ei);
                  const actorName = state.actors[id]?.leader?.name ?? id;
                  const sideColor = idx === 0 ? 'var(--vis)' : idx === 1 ? 'var(--eng)' : 'var(--amber)';
                  return (
                    <EventSide
                      key={id}
                      block={block}
                      eventIndex={ei}
                      totalEvents={maxEventCount}
                      name={actorName}
                      sideColor={sideColor}
                      sections={reportPlan.eventSections}
                      runOver={!state.isRunning}
                    />
                  );
                })}
              </div>
            ))}

            {/* Per-turn shared sections: colony state + agent voices,
                one per actor, in the same horizontal-scroll track. */}
            <div className={styles.nActorFooterTrack}>
              {state.actorIds.map((id, idx) => {
                const td = cells.get(id);
                if (!td) return null;
                const actorName = state.actors[id]?.leader?.name ?? id;
                const sideColor = idx === 0 ? 'var(--vis)' : idx === 1 ? 'var(--eng)' : 'var(--amber)';
                return (
                  <TurnSharedFooter
                    key={id}
                    data={td}
                    name={actorName}
                    sideColor={sideColor}
                    showQuotes={reportPlan.footerSections.includes('quotes')}
                    colony={idx}
                  />
                );
              })}
            </div>
          </section>
        );
      })}

      </section>
      <section id="leaders" className={styles.reportSection}>
        <h2 tabIndex={-1}>Leaders</h2>
      {isNActor && (
        <details className={styles.actorPairPicker}>
          <summary>Choose leaders</summary>
          <p className={styles.runLine}>Following: {nameA} and {nameB}</p>
          <div className={styles.runPicker}>
            <label>First leader
              <select value={aId ?? ''} onChange={event => setPickedAId(event.target.value)}>
                {state.actorIds.map((id, place) => <option key={id} value={id} disabled={id === bId}>
                  {place + 1} {state.actors[id]?.leader?.name ?? id}
                </option>)}
              </select>
            </label>
            <label>Second leader
              <select value={bId ?? ''} onChange={event => setPickedBId(event.target.value)}>
                {state.actorIds.map((id, place) => <option key={id} value={id} disabled={id === aId}>
                  {place + 1} {state.actors[id]?.leader?.name ?? id}
                </option>)}
              </select>
            </label>
          </div>
        </details>
      )}

      {/* A run that plays shows its newest turn, which is not its end. */}
      <h3>{state.isRunning ? `Colonies at turn ${finalTurn ?? state.turn}` : 'Colonies at the end'}</h3>
      <WatchGridPanels state={aId && bId ? { ...state, actorIds: [aId, bId] } : state}
        turn={finalTurn} paused final={!state.isRunning} layout="report" startingColony={runFacts?.startingColony}
        clock={{ unit: runLabels?.timeUnitNoun, units: runLabels?.timeUnitNounPlural, start: runOwnScenario?.setup?.defaultStartTime }} />

      <section id="sparklines">
        <MetricSparklines metrics={metricSeries} leaderAName={nameA} leaderBName={nameB}
          cohort={isNActor ? cohortMetricSeries : undefined} />
      </section>
      <ReportFinalFigures metrics={cohortMetricSeries} actorIds={state.actorIds} />

      {/* Commander personality arcs. Shown once per side once there's at
          least one turn of drift data, so the user can visually inspect
          how each commander's HEXACO evolved across the run. Data comes
          from drift SSE events emitted after every turn. */}
      {/* Trajectory cards for the two followed leaders. */}
      <section id="trajectory">
        {hasTrajectories && (
          <div className={`responsive-grid-2 ${styles.trajectoryGrid}`}>
            <CommanderTrajectoryCard
              events={sideA?.events ?? []}
              actorName={nameA}
              baselineHexaco={sideA?.leader?.hexaco}
            />
            <CommanderTrajectoryCard
              events={sideB?.events ?? []}
              actorName={nameB}
              baselineHexaco={sideB?.leader?.hexaco}
            />
          </div>
        )}
      </section>

      </section>
      <div className={styles.endSections}>
      {/* Tools and Sources fold closed until the reader opens them; the open
          state is kept for the next visit. The toolbox's rows are the forge
          view's list, the one its dialog shows. */}
      <section id="toolbox" className={styles.reportSection}>
        <h2 tabIndex={-1}>Tools</h2>
        {toolRegistry.list.length === 0 && <p>This run forged no tools.</p>}
        {toolRegistry.list.length > 0 && (
          <details
            data-report-data="tools"
            open={toolsOpen}
            onToggle={(e) => {
              const open = e.currentTarget.open;
              // A visitor opened the fold; the open state kept from an earlier visit sends nothing.
              if (open && !toolsOpen) sendForgeEvent({ name: 'forge_toolbox_open', from: 'reports' });
              setToolsOpen(open);
            }}
            className={toolboxStyles.pageFold}
          >
            <summary className={toolboxStyles.pageFoldSummary}>{TOOLBOX_TITLE}</summary>
            <ToolboxList inPage />
          </details>
        )}
      </section>

      <section id="references" className={styles.reportSection}>
        <h2 tabIndex={-1}>Sources</h2>
        {citationRegistry.list.length === 0 && <p>The reports cite no sources.</p>}
        {citationRegistry.list.length > 0 && (
          <div data-report-data="sources">
            <ReferencesSection
              registry={citationRegistry}
              title="References"
              collapsible
              defaultOpen={refsOpen}
              onToggle={setRefsOpen}
            />
          </div>
        )}
      </section>

      <section id="report-details" className={styles.reportSection}>
        <h2 tabIndex={-1}>Details</h2>
        <dl className={styles.runDetails}>
          <dt>Scenario</dt><dd>{scenarioName}</dd>
          {runFacts?.seed !== undefined && <><dt>Seed</dt><dd>{runFacts.seed}</dd></>}
          <dt>Turns</dt><dd>{finalTurn ?? state.turn}</dd>
          {typeof verdict?.verdictModel === 'string' && <><dt>Judged by</dt><dd>{verdict.verdictModel}</dd></>}
        </dl>
      {state.cost && state.cost.llmCalls > 0 && (
        <div className={styles.costBar}>
          <span className={styles.costLabel}>Run cost</span>
          <span className={styles.costAmount}>
            ${state.cost.totalCostUSD < 0.01 ? state.cost.totalCostUSD.toFixed(4) : state.cost.totalCostUSD.toFixed(2)}
          </span>
          <span className={styles.costMeta}>
            · {state.cost.llmCalls} LLM calls · {(state.cost.totalTokens / 1000).toFixed(1)}k tokens
          </span>
          <button
            type="button"
            onClick={() => setCostOpen(true)}
            className={styles.costBtn}
          >
            Per-stage breakdown ›
          </button>
        </div>
      )}
      {forkLimitsMessage && (isNActor ? nActorTurnList : turns).some(([turnNum]) => showsForkControl(turnNum)) && (
        <p id={forkLimitsMessageId} role="status" className={styles.forkNotice}>{forkLimitsMessage}</p>
      )}
        {forkTurn !== undefined && (
          <div className={styles.forkControls}>
            <label>
              Fork from a turn
              <select value={forkTurn} onChange={event => setSelectedTurn(Number(event.target.value))}>
                {forkableTurns.map(turn => <option key={turn} value={turn}>{turn}</option>)}
              </select>
            </label>
            {renderForkButton(forkTurn)}
          </div>
        )}
      <details className={styles.aboutDetails}>
        <summary className={styles.aboutSummary}>What's in this report?</summary>
        <div className={styles.aboutBody}>
          <div>
            <div className={styles.aboutBlockTitle}>Scenario focus</div>
            <div className={styles.aboutChips}>
              {reportPlan.focusSections.map(section => (
                <span key={section} className={styles.aboutChip}>
                  {REPORT_FOCUS_LABELS[section]}
                </span>
              ))}
            </div>
          </div>
          <div>
            <div className={styles.aboutBlockTitle}>This run produced</div>
            <div className={styles.aboutChips}>
              {reportPlan.artifacts.map(artifact => (
                <span key={artifact} className={styles.aboutChipNeutral}>
                  {REPORT_ARTIFACT_LABELS[artifact]}
                </span>
              ))}
            </div>
          </div>
        </div>
      </details>
      </section>
      </div>
      </div>
      {desktop && contents}
      {forkModalAtTurn !== null && parentArtifact && (
        <ForkModal
          parentArtifact={parentArtifact}
          atTurn={forkModalAtTurn}
          maxTurns={forkLimits?.finalTurn}
          onePerTurn={forkLimits?.onePerTurn}
          limitsMessage={forkLimitsMessage}
          costPreset="economy"
          provider={recordedRunProvider(parentArtifact) ?? 'openai'}
          // The leaders the forked run's artifacts record, whatever run the page shows.
          runLeaders={parentRunLeaders(parentArtifact, branchesState.parentRun)}
          onConfirm={handleForkConfirm}
          onClose={() => setForkModalAtTurn(null)}
        />
      )}
    </div>
  );
}

const moodColors: Record<string, string> = {
  positive: 'var(--green)', negative: 'var(--rust)', anxious: 'var(--amber)',
  defiant: 'var(--rust)', hopeful: 'var(--green)', resigned: 'var(--text-3)', neutral: 'var(--text-2)',
};

function EventSide({ block, eventIndex, totalEvents, name, sideColor, sections, runOver }: {
  block: EventBlock | undefined;
  eventIndex: number;
  totalEvents: number;
  name: string;
  sideColor: string;
  sections: EventReportSection[];
  /** The run has ended, so an event this leader has not met will not come. */
  runOver: boolean;
}) {
  const sideStyle = { '--side-color': sideColor } as CSSProperties;

  if (!block || !block.title) {
    return (
      <div className={styles.eventCard}>
        <h4 className={styles.eventHeading} style={sideStyle}>
          {name}
          {totalEvents > 1 && (
            <span className={styles.eventSubLabel}>Event {eventIndex + 1}/{totalEvents}</span>
          )}
        </h4>
        <span className={styles.eventAwaiting}>
          {!runOver ? 'Awaiting data...' : eventIndex > 0 ? 'No further event this turn.' : 'No event this turn.'}
        </span>
      </div>
    );
  }

  const eventSections: Record<EventReportSection, ReactNode> = {
    crisis: (
      <div key="crisis">
        <div className={styles.eventTitle}>
          <AiWritten authored={Boolean(block.title) && isAiWritten(block.eventAuthorship, "title")}>{block.title}</AiWritten>
          {block.category && <span className={styles.categoryPill}>{block.category}</span>}
          {block.emergent && <span className={styles.emergentPill}>EMERGENT</span>}
        </div>

        {block.description && (
          <AiWritten as="div" className={styles.eventDescription} authored={isAiWritten(block.eventAuthorship, "description")}>{block.description}</AiWritten>
        )}
      </div>
    ),
    decision: block.decision ? (
      <AiWritten as="div" key="decision" className={styles.eventDecision} authored={isAiWrittenPassage(block.decisionAuthorship, "decision", block.decision)}>{block.decision}</AiWritten>
    ) : null,
    outcome: block.outcome ? (
      <div key="outcome" className={styles.eventOutcomeRow}>
        <Badge outcome={block.outcome} />
        {Array.isArray(block.policies) && block.policies.length > 0 && (
          <span className={styles.eventPolicies}>
            {block.policies.map(p => String(p)).join(' / ')}
          </span>
        )}
      </div>
    ) : null,
    causality: block.rationale ? (
      <details key="causality" className={styles.eventDetails}>
        <summary className={styles.eventDetailsSummary} style={sideStyle}>Rationale</summary>
        <AiWritten as="div" className={styles.eventRationale} style={sideStyle} authored={isAiWrittenPassage(block.decisionAuthorship, "rationale", block.rationale)}>{block.rationale}</AiWritten>
      </details>
    ) : null,
    departments: Object.keys(block.depts).length > 0 ? (
      <details key="departments" className={styles.eventDetails} open>
        <summary className={styles.eventDetailsSummary} style={sideStyle}>
          Departments ({Object.keys(block.depts).length})
        </summary>
        <div className={styles.deptList}>
          {Object.entries(block.depts).map(([dept, d]) => (
            <div key={dept} className={styles.deptItem} style={sideStyle}>
              <div className={styles.deptHead}>
                <span className={styles.deptName}>{dept.charAt(0).toUpperCase() + dept.slice(1)}</span>
                <span className={styles.deptMeta}>{d.citations}c {d.tools}t</span>
              </div>
              {d.summary && <AiWritten as="div" className={styles.deptSummary} authored={isAiWrittenPassage(d, "summary", d.summary)}>{d.summary}</AiWritten>}
              <CitationPills citations={d.citationList} label="" />
            </div>
          ))}
        </div>
      </details>
    ) : null,
  };

  return (
    <div className={styles.eventCard}>
      <h4 className={styles.eventHeading} style={sideStyle}>
        {name}
        {totalEvents > 1 && (
          <span className={styles.eventSubLabel}>Event {eventIndex + 1}/{totalEvents}</span>
        )}
      </h4>

      {sections.map(section => eventSections[section]).filter(Boolean)}
    </div>
  );
}

function TurnSharedFooter({ data, name, sideColor, showQuotes, colony }: { data: TurnData; name: string; sideColor: string; showQuotes: boolean; /** The colony's place among the run's, from 0: a person's name links to Chat in it. */ colony: number }) {
  const systems = data.metrics as Record<string, number> | undefined;
  if (!systems && (!showQuotes || data.reactions.length === 0)) return <div />;

  const sideStyle = { '--side-color': sideColor } as CSSProperties;

  return (
    <div className={styles.footerCard}>
      {systems && (
        <details className={data.reactions.length ? styles.footerDetails : styles.footerDetailsLast}>
          <summary className={styles.footerSummary} style={sideStyle}>
            {name} &middot; Systems State
          </summary>
          <div className={styles.systemsRow}>
            {Object.entries(systems).map(([k, v]) => (
              <span key={k} className={styles.systemItem}>
                <span className={styles.systemKey}>{k}: </span>
                <span className={styles.systemValue}>{typeof v === 'number' ? (Number.isInteger(v) ? v : v.toFixed(2)) : String(v)}</span>
              </span>
            ))}
          </div>
        </details>
      )}

      {showQuotes && data.reactions.length > 0 && (
        <details open>
          <summary className={styles.footerSummary} style={sideStyle}>
            Agent Voices ({data.totalReactions || data.reactions.length})
          </summary>
          <div className={styles.reactionsList}>
            {data.reactions.map((r, i) => (
              <div key={i} className={styles.reactionItem}>
                <div className={styles.reactionHead}>
                  <TalkWithLink
                    agentId={typeof r.agentId === 'string' ? r.agentId : undefined}
                    name={String(r.name ?? '')}
                    colony={colony}
                    from="reports"
                    className={styles.reactionName}
                    style={sideStyle}
                  />
                  <span
                    className={styles.moodPill}
                    style={{ '--mood-color': moodColors[String(r.mood)] || 'var(--text-3)' } as CSSProperties}
                  >
                    {String(r.mood || '').toUpperCase()}
                  </span>
                </div>
                <AiWritten as="div" className={styles.reactionQuote} authored={Boolean(r.quote)}>
                  &ldquo;{String(r.quote || '')}&rdquo;
                </AiWritten>
                {!!r.role && (
                  <div className={styles.reactionRole}>
                    {String(r.role)} {r.department ? `in ${String(r.department)}` : ''}
                  </div>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
