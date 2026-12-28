import type { ReactNode } from 'react';
import { Fragment, useRef, useEffect, useLayoutEffect, useState, useMemo, useCallback } from 'react';
import type { GameState } from '../../hooks/useGameState';
import type { RunFacts } from '../../hooks/useSSE';
import { TURN_STEP_MS, type RunPlayhead } from '../../hooks/useRunPlayhead';
import { RunPlayBar } from './RunPlayBar';
import { useScenarioContext } from '../../App';
import { sendEvent } from '../../analytics/send';
import { DigitalTwinPanel } from '../digital-twin/DigitalTwinPanel';
import { DigitalTwinProgress } from '../digital-twin/DigitalTwinProgress';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { useCitationContext } from '../../hooks/useCitationRegistry';
import { useToolContext } from '../../hooks/useToolRegistry';
import { ActorBar } from '../layout/ActorBar';
import { StatsBar } from '../layout/StatsBar';
import { Timeline } from './Timeline';
import { TurnGrid } from './TurnGrid';
import { MultiActorTurnGrid } from './MultiActorTurnGrid';
import { WatchGridPanels } from './WatchGridPanels';
import { runClock } from './watch-grid.helpers';
import { isAiWritten } from '../shared/AiWritten';
import { PairTurn, type TurnWords } from './PairTurn';
import { hasChoice, pairTurnAt } from './pair-turn';
import { createDashboardTabHref, createReportTurnHref, createWatchPlaceHref, watchPinFromHref, watchPlaceFromHref } from '../../tab-routing';
import { CohortFields } from './CohortFields';
import { ReferencesDialog, TraceEvidence } from './EvidenceKeys';
import { ON_STAGE, StageFigures } from './StageFigures';
import { TracePanel } from './TracePanel';
import { slotOfPin, useRunView } from './useRunView';
import { useWatchFocus } from './watchFocus';
import { startingColonySnapshot, useVizSnapshots } from '../viz/useVizSnapshots';
import { VerdictPanel } from './VerdictCard';
import { PairVerdict } from './PairVerdict';
import { VerdictKeys, type VerdictNext } from './VerdictKeys';
import type { PickSide } from '../quickstart/first-screen/runPick';
import { fictionNoteOf } from './fiction-notes';
import { useRecordedHeaderMetrics, useScenarioById } from '../../hooks/useScenario';
import { PairFigures } from './PairFigures';
import { figureValue, pairFigureRows } from './pair-figures';
import { EmptyTab } from '../layout/EmptyTab';
import { useOnePressStage, onePressWaitCarried } from '../quickstart/first-screen/onePress';
import { OnePressStatus } from './OnePressStatus';
import { TabLoading } from '../layout/lazyTab';
import { useReveal } from '../shared/Loading';
import { runTabStart } from '../layout/runTabStart';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { SimLayoutToggle, type SimLayout } from './SimLayoutToggle';
import { ConstellationView } from './ConstellationView';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { ActorTable } from './ActorTable';
import { DistributionPanel } from './DistributionPanel';
import { ActorDrillInModal } from './ActorDrillInModal';
import styles from './SimView.module.scss';

interface SimViewProps {
  state: GameState;
  playhead: RunPlayhead;
  pairTurns: readonly number[];
  stoppedPair: boolean;
  pairWatch: boolean;
  runFacts: RunFacts | null;
  readerStopped: boolean;
  onOpenReport: () => void;
  /** What the verdict's Change one thing and Share keys do for the run on screen. */
  verdictNext: VerdictNext;
  /** The visitor's pick on Run for the run on screen, with that run's key; null for a run with none. */
  pick?: { runKey: string; side: PickSide } | null;
  watchRun?: boolean;
  sseStatus?: string;
  /** The page has read what run its source holds (useSSE's `feedRead`).
   *  Until then, with no run of the page's own to draw, Watch draws its
   *  loading shapes: neither leader cards nor the empty state. */
  feedRead: boolean;
  /** The page is retrying its scenario request. */
  scenarioRetrying?: boolean;
  /** The run's feed has failed and is being retried (useSSE's status 'error'). */
  feedFailed?: boolean;
  /** Opens the run's feed again: the loading view's Retry key. */
  retryFeed?: () => void;
  /** The feed identified a run and reported its starting phase. */
  runStarting?: boolean;
  openReportTurn?: (href: string) => void;
  verdict?: Record<string, unknown> | null;
  /** Names the run the page shows. What the verdict's export key said
   *  about one run never shows on the next, the same saved file loaded
   *  again included. */
  shownRun?: string;
  retryColony?: () => void;
  /** The run on the page is live here: not a saved one, nor a file. */
  liveRun?: boolean;
  /** App-level launching flag — survives tab navigation so users can
   *  switch to viz/chat/etc. and come back to a still-loading sim. */
  launching?: boolean;
  /** Digital-twin artifact returned by /api/quickstart/simulate-intervention
   *  (or a loaded JSON file with subject + intervention). When set,
   *  SimView replaces the parallel-actor layout with DigitalTwinPanel
   *  rendered against this single artifact. */
  interventionArtifact?: RunArtifact | null;
  /** While set (and no artifact yet), SimView renders DigitalTwinProgress
   *  with subject + intervention echo plus the live SSE event log. The
   *  payload carries just the prefilled subject + intervention shapes
   *  the dashboard knew about when the user clicked Run; once the
   *  artifact lands, App.tsx clears this field and DigitalTwinPanel
   *  renders the full result. */
  interventionRunning?: {
    subject: { id: string; name: string; profile?: Record<string, unknown> };
    intervention: { id: string; name: string; description: string; duration?: { value: number; unit: string } };
  } | null;
  /** The state the Digital Twin views read: the run this page started,
   *  whichever scenario it is in. Falls back to `state`. */
  interventionState?: GameState;
  /** True when the Digital Twin views may show the run's dollar and call
   *  figures: a run on the visitor's own key that the server acknowledged
   *  under its key. Unset shows none. */
  interventionUsage?: boolean;
  /** A saved digital twin is on its way (its replay has named itself and
   *  its result has not come): SimView holds its loading shapes in place of
   *  the parallel-actor layout, which has no place for a twin. */
  interventionPending?: boolean;
  /** True once the twin the progress view shows was stopped before its last
   *  turn: the view keeps what arrived and plays it back, and no result
   *  follows. */
  interventionStopped?: boolean;
  /** Clears the intervention artifact so SimView returns to the standard
   *  parallel-actor layout. */
  onInterventionDismiss?: () => void;
  /** Downloads the twin's run file. Absent when the page holds none of the
   *  run's events to write. */
  onInterventionDownload?: () => void;
  /** A turn asked for from Chat whose row Watch is to show. Only the
   *  side-by-side layout has turn rows, so while one is asked Watch opens
   *  in it, a cohort of more than 50 included. */
  askedTurn?: number | null;
}

// LeaderColumn (the per-leader scrolling-column helper) was removed
// when SimView switched to TurnGrid for the side-by-side layout. The
// turn-aligned grid groups events by turn across both leaders so the
// per-leader column is no longer a meaningful unit.

export function SimView({ state, playhead, pairTurns, stoppedPair, pairWatch: pair, runFacts, readerStopped, onOpenReport, verdictNext, pick = null, watchRun = false, sseStatus, feedRead, scenarioRetrying, feedFailed = false, retryFeed, runStarting, openReportTurn, verdict, shownRun, retryColony, liveRun = false, launching = false, interventionArtifact, interventionRunning, interventionPending = false, interventionState = state, interventionUsage = false, interventionStopped = false, onInterventionDismiss, onInterventionDownload, askedTurn = null }: SimViewProps) {
  const scenario = useScenarioContext();
  // Digital-twin short-circuit: when the dashboard receives an artifact
  // produced by simulateIntervention (subject + intervention populated),
  // we replace the entire SIM body with DigitalTwinPanel. Single-actor
  // intervention runs do not slot into the parallel-actor layout, so
  // mixing the two would just confuse the read.
  if (interventionArtifact) {
    return (
      <div className={styles.root}>
        <div className={styles.scrollableBody}>
          <DigitalTwinPanel artifact={interventionArtifact} state={interventionState} onDismiss={onInterventionDismiss} onDownload={onInterventionDownload} showUsage={interventionUsage} />
        </div>
      </div>
    );
  }
  // A saved twin whose result is still on its way: the tab's loading shapes,
  // with the feed's own Retry when the saved run stopped arriving.
  if (interventionPending) {
    return <TabLoading tab="SimView" scenarioRetrying={scenarioRetrying} failed={feedFailed} onRetry={retryFeed} />;
  }
  // Live phase: server is still streaming SSE events for this run. We
  // know the prefilled subject + intervention from the click that
  // initiated it, so we can render their cards immediately and let the
  // event log + counters fill in as broadcast() pushes events through.
  if (interventionRunning) {
    return (
      <div className={styles.root}>
        <div className={styles.scrollableBody}>
          <DigitalTwinProgress state={interventionState} subject={interventionRunning.subject} intervention={interventionRunning.intervention} showUsage={interventionUsage} stopped={interventionStopped} />
        </div>
      </div>
    );
  }
  const citationRegistry = useCitationContext();
  const toolRegistry = useToolContext();

  // Layout state. Default to side-by-side because the N-actor surface
  // (`MultiActorTurnGrid`) renders feature parity with the 2-actor
  // TurnGrid via a horizontally-scrolling track of per-actor cells.
  // For large cohorts (50+ actors) the side-by-side track turns into
  // a 50+ column DOM that the browser struggles to keep at 60fps —
  // we soft-default such runs to constellation, which scales much
  // better. The user can still flip back via the layout toggle, and
  // userPickedLayoutRef pins their explicit choice across SSE updates
  // so the auto-default never overrides them mid-run.
  const SIDE_BY_SIDE_AUTO_LIMIT = 50;
  const [layoutState, setLayoutState] = useState<SimLayout>('side-by-side');
  // A turn asked for from Chat counts as a pick of the layout that shows it.
  const userPickedLayoutRef = useRef(askedTurn !== null);
  const setLayoutWithOverride = useCallback((next: SimLayout) => {
    userPickedLayoutRef.current = true;
    setLayoutState(next);
  }, []);
  useEffect(() => {
    if (askedTurn !== null) setLayoutWithOverride('side-by-side');
  }, [askedTurn, setLayoutWithOverride]);
  // Auto-default to constellation once a large cohort lands. Only
  // applies if the user hasn't explicitly chosen a layout this session.
  useEffect(() => {
    if (userPickedLayoutRef.current) return;
    if (state.actorIds.length > SIDE_BY_SIDE_AUTO_LIMIT && layoutState !== 'constellation') {
      setLayoutState('constellation');
    }
  }, [state.actorIds.length, layoutState]);
  const layout = layoutState;

  const [drillInActor, setDrillInActor] = useState<string | null>(null);
  const closeDrillIn = useCallback(() => setDrillInActor(null), []);
  const drillInIndex = drillInActor ? state.actorIds.indexOf(drillInActor) : 0;

  // A run of 3 or more leaders watches one of them, the first until another is chosen or a pinned card's address
  // names one, and a second one set beside it. A pair watches both.
  const cohort = !pair && state.actorIds.length >= 3;
  const [chosenSlots, setChosenSlots] = useState<readonly number[]>(() =>
    [typeof window === 'undefined' ? 0 : slotOfPin(watchPinFromHref(window.location.href)) ?? 0]);
  const slots = useMemo(() => {
    if (!cohort) return [0, 1];
    const there = chosenSlots.filter(slot => slot < state.actorIds.length);
    return there.length > 0 ? there : [0];
  }, [cohort, chosenSlots, state.actorIds.length]);
  const chooseLeader = useCallback((slot: number) => setChosenSlots(now => [slot, ...now.slice(1).filter(other => other !== slot)]), []);
  const setBeside = useCallback((slot: number) => setChosenSlots(now => now[1] === slot ? now.slice(0, 1) : [now[0] ?? 0, slot]), []);
  /** The run as the stage, its figures and its trace read it: the leaders on screen alone. */
  const watched = useMemo(() => cohort ? { ...state, actorIds: slots.map(slot => state.actorIds[slot]) } : state, [cohort, state, slots]);

  const firstId = watched.actorIds[0];
  const secondId = watched.actorIds[1];
  const sideA = firstId ? state.actors[firstId] : null;
  const sideB = secondId ? state.actors[secondId] : null;
  const hasEvents = Object.values(state.actors).some(s => s.events.length > 0);
  const showLoading = state.isRunning && !hasEvents;

  const [place, setPlace] = useState(() => typeof window === 'undefined' ? 0 : watchPlaceFromHref(window.location.href));
  const selectPlace = (next: number) => {
    setPlace(next);
    window.history.replaceState(window.history.state, '', createWatchPlaceHref(window.location.href, next));
  };
  const [stack, setStack] = useState<string | null>(null);
  const showingStack = stack === (shownRun ?? '');
  const atEnd = pair && playhead.selected === 'end';
  const turn = typeof playhead.selected === 'number' ? playhead.selected : playhead.newest ?? 1;
  const paused = playhead.mode === 'hold' || atEnd || (stoppedPair && playhead.mode !== 'replay');
  // On a phone a playing run gets the screen (#581): while a pair's turns play, the trace shows one
  // line at a time, its keys fold away and each colony's card shows its map at full height. Paused on a turn, at
  // the verdict and from 600 px they stand as they are.
  const phone = useMediaQuery('(width < 600px)');
  const runGetsScreen = phone && (pair || cohort) && playhead.mode === 'replay' && typeof playhead.selected === 'number';
  // What was on screen at the last render: a turn that follows the turn before it while the run plays (by
  // playback or as a live turn arrives) moves in, and so does the verdict after a turn; a page that opens on a
  // turn, a turn jumped to by its mark and a held turn do not (#581).
  const lastShown = useRef<{ run: string | null | undefined; position: typeof playhead.selected } | null>(null);
  const followsOnScreen = lastShown.current !== null && lastShown.current.run === shownRun;
  const turnFollows = followsOnScreen && typeof playhead.selected === 'number' && lastShown.current?.position === playhead.selected - 1;
  const verdictFollows = followsOnScreen && atEnd && typeof lastShown.current?.position === 'number';
  useEffect(() => {
    lastShown.current = { run: shownRun, position: playhead.selected };
  });
  const focusTurn = () => {
    setStack(null);
    requestAnimationFrame(() => document.getElementById('watch-turn-heading')?.focus({ preventScroll: true }));
  };
  const focusVerdict = () => {
    setStack(null);
    requestAnimationFrame(() => document.getElementById('watch-verdict-outcome')?.focus());
  };
  const turnTitle = (number: number) => {
    // The run line announces the turn once, as soon as Watch opens it.
    const event = sideA?.events.find(event => event.turn === number && event.type === 'event_start') ??
      sideB?.events.find(event => event.turn === number && event.type === 'event_start') ??
      (number === 1 ? sideA?.opening ?? sideB?.opening : undefined);
    const when = event?.time === undefined || event.time === number ? '' : `, ${event.time}`;
    const title = typeof event?.data.title === 'string' ? `: ${event.data.title}` : '';
    return { label: `Turn ${number}${when}${title}`, authored: isAiWritten(event?.data, 'title') };
  };
  // The run on Watch may be of another scenario than the page's pick: its turns read in its own unit, or as bare numbers until that is known.
  const runScenarioId = runFacts?.scenarioId;
  const otherScenario = useScenarioById(runScenarioId === scenario.id ? undefined : runScenarioId);
  const runScenario = runScenarioId === scenario.id ? scenario : otherScenario;
  const runLabels = runScenario?.labels;
  const timeUnit = runLabels?.timeUnitNoun;
  // A run that names no scenario has no clock of its own: its colonies count from the page's scenario's start.
  const clock = useMemo(() => runClock(runScenarioId, runScenario), [runScenarioId, runScenario]);
  const headerMetrics = useRecordedHeaderMetrics(pair || cohort ? runFacts?.scenarioId : undefined, runFacts?.headerMetrics);
  const figureTurn = playhead.selected === null ? 0 : turn;
  const figureRows = useMemo(() => pair || cohort ? pairFigureRows(watched, figureTurn, headerMetrics, runFacts?.startingColony) : [],
    [pair, cohort, watched, figureTurn, headerMetrics, runFacts?.startingColony]);
  const [figureSelection, setFigureSelection] = useState<{ run: string | null | undefined; id: string }>();
  const data = useMemo(() => pairTurnAt(watched, turn), [watched, turn]);
  const [firstEvidence, setFirstEvidence] = useState<{ run: string | undefined; turn: number } | null>(null);
  useEffect(() => {
    if (!pair || firstEvidence?.run === shownRun && firstEvidence?.turn !== undefined) return;
    if (data.crises.some(crisis => crisis.sides.some(side => side?.outcome && hasChoice(side.choice)))) {
      setFirstEvidence({ run: shownRun, turn });
    }
  }, [pair, shownRun, firstEvidence, turn, data.crises]);
  // What the fields and the trace share: the lines as they come, the marks, and the pinned card.
  const snapshots = useVizSnapshots(useMemo(() => pair || cohort ? state : { ...state, actorIds: [] }, [state, pair, cohort]));
  const startingColony = runFacts?.startingColony;
  const startSnapshot = useMemo(() => startingColony && startingColonySnapshot(startingColony), [startingColony]);
  const leaderNames = useMemo(() => watched.actorIds.map(id => watched.actors[id]?.leader?.name ?? id), [watched]);
  const runView = useRunView({
    state: watched, slots, run: pair && state.actorIds.length > 0 || cohort ? shownRun ?? '' : null, playhead,
    turn: playhead.selected === null ? 0 : turn, paused: paused || playhead.waitingToPlay, snapshots, start: startSnapshot, names: leaderNames, strip: runGetsScreen,
  });
  // The focus view: the fields fill the screen with the play bar alone at their foot (#615).
  const body = useRef<HTMLDivElement>(null);
  const readFrom = useRef(0);
  const keepPlace = useCallback(() => { readFrom.current = body.current?.scrollTop ?? 0; }, []);
  const focus = useWatchFocus(pair || cohort, keepPlace);
  // Leaving the view brings the reader back to where they were reading.
  const wasFocused = useRef(focus.on);
  useLayoutEffect(() => {
    if (wasFocused.current && !focus.on && body.current) body.current.scrollTop = readFrom.current;
    wasFocused.current = focus.on;
  }, [focus.on]);
  // The strip's key holds the turn, which gives the trace its whole list, and takes the reader to it.
  const openTrace = () => {
    playhead.toggle();
    requestAnimationFrame(() => {
      const whole = document.getElementById('watch-trace');
      whole?.focus({ preventScroll: true });
      // Watch's own body scrolls to it; the page keeps its place, the play bar at the foot of the screen.
      const body = whole?.closest<HTMLElement>('[data-watch-body]');
      if (whole && body) body.scrollTop += whole.getBoundingClientRect().top - body.getBoundingClientRect().top;
    });
  };
  const [referencesOpen, setReferencesOpen] = useState(false);
  const closeReferences = useCallback(() => setReferencesOpen(false), []);
  const openReferences = useCallback(() => setReferencesOpen(true), []);
  const reportHref = typeof window === 'undefined' ? `/sim?tab=reports#turn-${turn}` : createReportTurnHref(window.location.href, turn);

  // Build turn-event text for the shared stats bar
  const eventA = sideA?.event;
  const crisisText = eventA
    ? `T${eventA.turn} \u2014 ${eventA.time}: ${eventA.title}`
    : '';

  const verdictPlacementFor = useMemo(() => {
    const w = verdict && typeof verdict === 'object' ? (verdict as Record<string, unknown>).winner : null;
    return (side: 'A' | 'B'): 'winner' | 'second' | 'tie' | null => {
      if (w === 'tie') return 'tie';
      if (w === side) return 'winner';
      if (w === 'A' || w === 'B') return 'second';
      return null;
    };
  }, [verdict]);

  const progressPercent = state.maxTurns > 0
    ? Math.min(100, Math.max(0, (state.turn / state.maxTurns) * 100))
    : 0;

  const online = useOnline();
  const replayRequested = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('replay');
  // Before the page has read its source, a page with no run of its own to
  // draw shows the loading shapes. The page below drew the two leader cards
  // then, named from the scenario's preset or from the last launch this
  // browser stored, a run the feed may not hold.
  const hasRoster = state.actorIds.length > 0;
  const runDrawn = hasRoster || state.isComplete;
  const start = runTabStart({ runDrawn, feedRead, online });
  const waiting = start === 'loading' || Boolean(runStarting && !hasRoster);
  // The run's page fades in over the placeholder when the placeholder showed.
  const reveal = useReveal('tab:SimView', !waiting);
  // From a run key's press until its run's page opens, the stage the press is at, or why the run did not start.
  // A run this page held before the press (a previous run's frames) stays out of view meanwhile: the press's
  // run opens on a page of its own.
  const onePress = useOnePressStage();
  if (onePress.kind !== 'idle') return <OnePressStatus stage={onePress} />;
  if (launching && !hasRoster && !state.isComplete) {
    // A run key's launch goes on in the words its press began with, from one page to the next, until turn 1.
    // App ends that wait once its run draws, or a later launch from the page starts.
    if (onePressWaitCarried()) {
      return <OnePressStatus stage={{ kind: 'starting' }} />;
    }
    return (
      <div className={styles.centerState}>
        <div className={styles.centerStateWords} role="status" aria-live="polite">
          <span className={`spinner ${styles.centerStateSpinnerLarge}`} aria-hidden="true" />
          <div className={styles.centerStateHeadingAmber}>Launching Simulation...</div>
          <div className={styles.centerStateCopy}>
            Initializing the Event Director, departments, and agent personalities. First events will appear shortly.
          </div>
        </div>
      </div>
    );
  }

  if (waiting) {
    return <TabLoading tab="SimView" scenarioRetrying={scenarioRetrying} failed={feedFailed} onRetry={retryFeed} />;
  }
  if (start === 'empty' && !replayRequested) return <EmptyTab kind="watch" />;

  const columnsVisible = hasRoster;
  // A run of one leader, as a fork is: its colony's field stands in the body, which marks itself so its rows keep their height.
  const oneLeader = !pair && !cohort && columnsVisible;

  const verdictPanel = !pair && state.isComplete && verdict?.winner
    ? <Fragment key="verdict">
      <VerdictPanel verdict={verdict} shownRun={shownRun} />
      <VerdictKeys key={shownRun} {...verdictNext} className={styles.verdictKeys} />
    </Fragment>
    : null;
  const trace = <TracePanel lines={runView.lines} arriving={runView.arriving} turn={playhead.selected === null ? 0 : turn}
    lit={runView.lit} onPoint={runView.point} onPin={runView.pinLine} card={runView.card} ofTurn={runView.ofTurn}
    strip={runGetsScreen ? { line: runView.stripLine, count: runView.ofTurn, onAll: openTrace } : undefined} over={state.isComplete || stoppedPair}
    evidence={<TraceEvidence citationRegistry={citationRegistry} toolRegistry={toolRegistry} onReferences={openReferences}
      referencesOpen={referencesOpen} folded={runGetsScreen} />} />;
  const grid = (words?: TurnWords, focused = false) => <WatchGridPanels
    state={watched} slots={slots} place={watched.actorIds.length > 1 ? place : 0} onSelectPlace={watched.actorIds.length > 1 ? selectPlace : undefined} turn={playhead.selected === null ? 0 : turn} paused={paused}
    motion={!paused && turnFollows} runGetsScreen={runGetsScreen} turnHoldMs={TURN_STEP_MS / playhead.speed}
    // At the verdict the fields stand one over the other beside the verdict; in focus they stay side by side.
    final={!focused && atEnd && !showingStack} startingColony={runFacts?.startingColony} clock={clock}
    fieldOf={runView.fieldOf} crowd={runView.crowd} anyRejected={runView.anyRejected} vizLinks={!cohort} stage={words && {
      ...words, trace,
      figures: names.slice(0, Math.max(1, watched.actorIds.length)).map((name, side) => <StageFigures key={`${shownRun}:${turn}:${slots[side]}`} rows={figureRows} place={side === 0 ? 0 : 1} name={name}
        turn={figureTurn} count={motion} paused={paused} />),
    }} onRetry={retryColony}
    onLeader={id => {
      sendEvent('watch_leader_open', { from: 'name' });
      setDrillInActor(id);
    }} />;
  const nameFor = (leader: unknown, fallback: string | undefined, placeName: string): string => {
    const name = (leader as { name?: unknown } | undefined)?.name;
    return typeof name === 'string' && name.trim() ? name : fallback || placeName;
  };
  const names = [
    nameFor(pair ? verdict?.leaderA : undefined, sideA?.leader?.name ?? firstId, 'Leader 1'),
    nameFor(pair ? verdict?.leaderB : undefined, sideB?.leader?.name ?? secondId, 'Leader 2'),
  ] as const;
  const authoredNames = [
    sideA?.leader?.aiAuthorship?.fields.includes('name') === true,
    sideB?.leader?.aiAuthorship?.fields.includes('name') === true,
  ] as const;
  const lastFigures = atEnd && !verdict?.winner ? figureRows.slice(0, 6).map(row => ({
    label: row.label,
    a: figureValue(row.sides[0], row.metric),
    b: figureValue(row.sides[1], row.metric),
  })) : [];
  // A turn that comes by playback moves: its people, its figures and its crises (#581). A turn jumped to by its
  // mark, a held turn and the verdict opened at once do not.
  const motion = !paused && turnFollows;
  const figures = <PairFigures rows={figureRows} names={names} authored={authoredNames} turn={figureTurn} count={motion} paused={paused} onStage={atEnd ? 0 : ON_STAGE}
    place={place} chosen={figureSelection?.run === shownRun ? figureSelection?.id : undefined}
    choose={id => setFigureSelection({ run: shownRun, id })}
    reportHref={createDashboardTabHref(window.location.href, 'reports')}
    onReport={onOpenReport} />;
  const verdictPending = !atEnd && !stoppedPair && !state.isComplete && state.maxTurns > 0 &&
    turn === state.maxTurns && [sideA, sideB].every(side => side?.events.some(event =>
      event.type === 'turn_done' && event.turn === turn));
  const pairVerdict = (pending = false) => <PairVerdict
    key={shownRun}
    verdict={verdict ?? null}
    names={names}
    authoredNames={authoredNames}
    fictionNote={fictionNoteOf(runFacts?.fictionNote, runFacts?.scenarioId)}
    turns={playhead.newest ?? 0}
    arrived={pairTurns.length}
    lastFigures={lastFigures}
    grid={pending ? undefined : grid()}
    trace={pending ? undefined : trace}
    figures={pending ? undefined : figures}
    pending={pending}
    reveal={playhead.mode !== 'hold' && verdictFollows}
    onReport={onOpenReport}
    next={verdictNext}
    pick={pick}
    onAllTurns={() => {
      setStack(shownRun ?? '');
      requestAnimationFrame(() => document.getElementById('watch-back-to-one')?.focus());
    }} />;

  const pairBody = (
    <Fragment key="pair">
      {!showingStack && atEnd && pairVerdict()}
      {!showingStack && verdictPending && pairVerdict(true)}
      {showingStack ? <>
        {grid()}
        <div className={styles.watchTraceBlock}>{trace}</div>
        <button type="button" id="watch-back-to-one" className={styles.watchKey} onClick={atEnd ? focusVerdict : focusTurn}>
          Back to one turn at a time
        </button>
        <div className={`leaders-row ${styles.leadersRow} ${styles.watchHistoryLeaders}`}>
          {[sideA, sideB].map((side, index) => <ActorBar
            key={index} actorIndex={index} leader={side?.leader ?? null}
            popHistory={side?.popHistory ?? []} moraleHistory={side?.moraleHistory ?? []}
          />)}
        </div>
        <div className={`${styles.turnRows} ${styles.watchHistory}`}><TurnGrid state={state} /></div>
      </> : (!atEnd || !verdict) && <PairTurn
        // The verdict stands beside it under the run's own key.
        key={`turns:${shownRun}`}
        turn={turn} maxTurns={state.maxTurns} timeUnit={timeUnit} data={data} place={place}
        noun={scenario.labels.eventNounSingular ?? 'crisis'}
        metrics={headerMetrics ?? []}
        reportHref={reportHref}
        firstEvidence={!firstEvidence || firstEvidence.run !== shownRun || firstEvidence.turn === turn}
        stopped={stoppedPair}
        motion={motion}
        openReport={openReportTurn ? event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          openReportTurn(reportHref);
        } : undefined}
        stage={atEnd ? undefined : grid}
        figures={atEnd ? undefined : <div className={styles.watchFigures}>{figures}</div>}
      />}
      {!showingStack && !atEnd && readerStopped && <button type="button" className={styles.watchKey} onClick={() => {
        sendEvent('watch_report_open', { from: 'verdict' });
        onOpenReport();
      }}>See the full report</button>}
      {!showingStack && !atEnd && pairTurns.length >= 2 && <button type="button" className={styles.watchKey}
        onClick={() => setStack(shownRun ?? '')}>Read all {pairTurns.length} turns at once</button>}
    </Fragment>
  );

  const cohortStopped = state.isAborted;
  const cohortBody = (
    <Fragment key="cohort">
      {cohort && <PairTurn
        key={`turns:${shownRun}`}
        turn={turn} maxTurns={state.maxTurns} timeUnit={timeUnit} data={data} place={watched.actorIds.length > 1 ? place : 0}
        noun={scenario.labels.eventNounSingular ?? 'crisis'}
        metrics={headerMetrics ?? []}
        reportHref={reportHref}
        firstEvidence={false}
        stopped={cohortStopped}
        motion={motion}
        openReport={openReportTurn ? event => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          openReportTurn(reportHref);
        } : undefined}
        stage={words => <CohortFields state={state} snapshots={snapshots} turn={figureTurn} slots={slots}
          metrics={figureRows.map(row => row.metric)} running={!paused} speed={playhead.speed} onChoose={chooseLeader} onBeside={setBeside}>
          {grid(words)}
        </CohortFields>}
      />}
      {verdictPanel}
      <div className={styles.layoutRow}>
        <SimLayoutToggle layout={layout} actorCount={state.actorIds.length} onChange={setLayoutWithOverride} />
        <p>Click any inline [N] pill to jump to its source.</p>
      </div>
      {layout === 'constellation' ? (
        <>
          <ConstellationView
            state={state}
            onActorClick={(name) => setDrillInActor(name)}
          />
          {/* N-way distribution: quantile bands across all actors per
              turn (median + IQR + min-max envelope) for morale and
              population. Replaces the A-vs-B DivergenceRail story
              with "where does the variance live across the cohort." */}
          <DistributionPanel state={state} />
          {/* Sortable actor roster — the constellation is the visual
              overview, the table is the data view for ranking by
              morale, deaths, forges, or turn progress. Click a row to
              open the same drill-in modal the constellation uses. */}
          <ActorTable
            state={state}
            onActorClick={(id) => setDrillInActor(id)}
          />
        </>
      ) : state.actorIds.length >= 3 ? (
        // N-actor side-by-side: skip the standalone leaders-row that the
        // 2-actor mode renders. `MultiActorTurnGrid` (rendered below)
        // carries its own sticky compact-ActorBar header that already
        // shows every actor's name + archetype + POP + morale + event +
        // Deciding pill. Rendering both at the same time produced two
        // visually-redundant rows of leader cards stacked on top of
        // each other (user-reported regression). StatsBar still pins
        // the global crisis text + tool counts above the grid.
        <StatsBar
          actors={state.actorIds.map(id => ({ id, state: state.actors[id] }))}
          crisisText={crisisText}
          toolRegistry={toolRegistry}
        />
      ) : hasRoster && (
        <>
          {/* Shared leaders row. Winner/tie/second chip on each card
              surfaces the verdict even before the user scrolls down to
              the banner card. */}
          <div className={`leaders-row ${styles.leadersRow}`}>
            <ActorBar
              actorIndex={0}
              leader={sideA?.leader ?? null}
              popHistory={sideA?.popHistory || []}
              moraleHistory={sideA?.moraleHistory || []}
              verdictPlacement={verdictPlacementFor('A')}
              event={sideA?.event}
              statuses={sideA?.statuses}
              pendingDecision={sideA?.pendingDecision}
            />
            <ActorBar
              actorIndex={1}
              leader={sideB?.leader ?? null}
              popHistory={sideB?.popHistory || []}
              moraleHistory={sideB?.moraleHistory || []}
              verdictPlacement={verdictPlacementFor('B')}
              event={sideB?.event}
              statuses={sideB?.statuses}
              pendingDecision={sideB?.pendingDecision}
            />
          </div>

          <StatsBar
            actors={state.actorIds.slice(0, 2).map(id => ({ id, state: state.actors[id] }))}
            crisisText={crisisText}
            toolRegistry={toolRegistry}
          />
        </>
      )}

      {/* Slim sim-progress bar. Visible while the run is active and
          hides on completion. */}
      {state.isRunning && !state.isComplete && state.maxTurns > 0 && (
        <div className={styles.progressBar}>
          <span className={styles.progressLabel}>
            Turn {Math.max(1, state.turn)} / {state.maxTurns}
          </span>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${progressPercent}%` }} />
          </div>
          <span className={styles.progressPercent}>
            {Math.round(progressPercent)}%
          </span>
        </div>
      )}


      {/* DivergenceRail used to render here as its own full-width row.
          Per-turn divergence is already badged on each TurnRow header
          (the DiffBadge inline pill), so the dedicated rail just ate
          a row of vertical space repeating the same signal. The
          constellation layout has its own divergence story via
          DistributionPanel; the side-by-side flow now relies on the
          per-turn DiffBadges alone. */}

      {/* Loading state: connected but no events after 2s grace period.
          role="status" + aria-live polite so SR users hear the heading
          when this state mounts. Spinner is aria-hidden — purely
          decorative, the visible "Simulation starting..." text is the
          accessible signal. */}
      {!watchRun && showLoading && !hasEvents && !state.isComplete && state.turn === 0 && (
        <div className={styles.centerState} role="status" aria-live="polite">
          <span className={`spinner ${styles.centerStateSpinnerSmall}`} aria-hidden="true" />
          <div className={styles.centerStateHeading}>Simulation starting...</div>
          <div className={styles.centerStateCopy}>
            The Event Director is reading simulation state and generating the first event. Departments will analyze and forge tools once it arrives.
          </div>
        </div>
      )}

      {/* Connecting state: SSE not yet connected, no events, show spinner */}
      {!hasEvents && !state.isComplete && !launching && sseStatus === 'connecting' && (
        <div className={styles.centerState} role="status" aria-live="polite">
          <span className={`spinner ${styles.centerStateSpinnerSmall}`} aria-hidden="true" />
          <div className={styles.centerStateHeading}>Connecting...</div>
          <div className={styles.centerStateCopy}>
            Loading simulation state from the server. If a simulation is running, events will appear shortly.
          </div>
        </div>
      )}

      {/* Replay-aware empty state: ?replay=<id> in the URL means the user
          just clicked Load Prior Run; the cached events stream in
          shortly. Showing the generic "No simulation running" copy here
          reads as a broken load. Mirror the SwarmViz fix from 147d55055
          (instant cached-run replay + replay-aware empty state). */}
      {!state.isRunning && !state.isComplete && !hasEvents && sseStatus === 'connected' && !launching && replayRequested && (
        <div className={styles.centerState} role="status" aria-live="polite">
          <span className={`spinner ${styles.centerStateSpinnerSmall}`} aria-hidden="true" />
          <div className={styles.centerStateHeading}>Loading replay…</div>
          <div className={styles.centerStateCopy}>
            Streaming the cached run back from the server. Turns and events will populate as they arrive.
          </div>
        </div>
      )}

      {/* A run of one leader, as a fork is, has no stage: its colony's field stands here, with the keys to the
          run's references and forged toolbox over it. */}
      {oneLeader && <div className={styles.oneLeader}>
        <TraceEvidence citationRegistry={citationRegistry} toolRegistry={toolRegistry} onReferences={openReferences}
          referencesOpen={referencesOpen} />
        <WatchGridPanels state={state} />
      </div>}

      {/* Turn-aligned grid. The pair-mode `TurnGrid` carries the diff
          classification (different-event / different-outcome) which is
          only meaningful for two columns, so we keep it for actorIds=2.
          For N>=3 we render `MultiActorTurnGrid`, which generalises
          the same shape (sticky compact-ActorBar header + per-turn
          rows of N cells) and adds a horizontal scroll track so every
          actor's events stay visible side-by-side. Both gate on
          `columnsVisible` so the grid doesn't render in the empty /
          launching state. Side-by-side layout only — constellation
          mode handles its own surface above. */}
      {columnsVisible && layout === 'side-by-side' && state.actorIds.length >= 3 && (
        <div className={styles.turnRows}>
          <MultiActorTurnGrid state={state} />
        </div>
      )}

      {/* Timeline takes the room below the comparison. */}
      <Timeline state={state} />
    </Fragment>
  );

  // In focus the fields stand alone: no trace, figures or decisions. A card pinned from a field stands over them.
  const focusBody = (
    <div key="focus" className={styles.focusBody}>
      {grid(undefined, true)}
      <div className={styles.focusCard}>{runView.card}</div>
    </div>
  );

  return (
    <div className={[styles.root, reveal].filter(Boolean).join(' ')} data-watch-pair={pair || undefined} data-watch-root=""
      data-watch-focus={focus.on || undefined}>
      <p className="sr-only" role="status">{focus.on ? 'Focus view. Press Escape to leave.' : ''}</p>
      {(pair || cohort) && <RunPlayBar key={shownRun ?? 'none'} playhead={playhead} arrivedTurns={pairTurns} maxTurns={state.maxTurns}
        stopped={pair ? stoppedPair : state.isComplete || cohortStopped} interrupted={pair ? stoppedPair : cohortStopped} verdict={Boolean(verdict?.winner)} turnTitle={turnTitle} focusTurn={focusTurn}
        focusVerdict={focusVerdict} onPlay={() => setStack(null)} announces={liveRun}
        focus={{ on: focus.on, toggle: () => focus.on ? focus.close('key') : focus.open('key') }} />}
      {/* The evidence keys stand in the trace, and Run again in the header's run actions menu: nothing covers the
          foot of the screen. */}
      <div ref={body} className={styles.scrollableBody} data-watch-body={pair || cohort || undefined} data-one-leader={oneLeader || undefined}>
        {focus.on ? focusBody : pair ? pairBody : cohortBody}
      </div>
      {referencesOpen && <ReferencesDialog registry={citationRegistry} onClose={closeReferences} />}

      {/* Drill-in surface for constellation / actor-table clicks. For
          5+ actor runs a dock beside the page with no focus trap; for
          smaller runs a modal overlay. Both close by Escape, a press
          outside and their Close key. Renders nothing when actorName
          is null. */}
      <ActorDrillInModal
        actorName={drillInActor}
        actorIndex={drillInIndex >= 0 ? drillInIndex : 0}
        state={state}
        onClose={closeDrillIn}
        mode={state.actorIds.length >= 5 ? 'dock' : 'modal'}
      />
    </div>
  );
}
