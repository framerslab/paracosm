/**
 * A run's report: its result, who led on what turn by turn, one turn at a
 * time in full, what became of the people, and the run's tools, sources and
 * details. One clock drives it. The bar at its foot plays the run through the
 * page: the lines run on, the table frames the turn, the colonies live
 * through it and the words are that turn's.
 *
 * It opens on the run's end, and its turn in full on the one where the lead
 * changed for good; an address that names a turn (`#turn-3`) opens on that
 * one. A run of three leaders or more opens on its ranking, and the rest of
 * the report follows two of them, the first two until others are chosen.
 *
 * @module paracosm/dashboard/reports/ReportView
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RunProvenance } from '../../../../engine/schema/index.js';
import { useScenarioContext } from '../../App';
import { sendForgeEvent } from '../../analytics/forgeEvents';
import { useCitationContext } from '../../hooks/useCitationRegistry';
import { getActorColorVar, type GameState } from '../../hooks/useGameState';
import { TURN_STEP_MS, useRunPlayhead } from '../../hooks/useRunPlayhead';
import { useRecordedHeaderMetrics, useScenarioById } from '../../hooks/useScenario';
import type { RunFacts } from '../../hooks/useSSE';
import { useShareLink } from '../../hooks/useShareLink';
import { useToolContext } from '../../hooks/useToolRegistry';
import { OUTCOME_WORDS } from '../forge/forgeWords';
import { ToolboxList } from '../forge/ToolboxList';
import { CostBreakdownModal } from '../layout/CostBreakdownModal';
import { EmptyTab } from '../layout/EmptyTab';
import { TabLoading } from '../layout/lazyTab';
import { runTabStart } from '../layout/runTabStart';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { readFates } from '../result/fates';
import { LeadMatrix } from '../result/LeadMatrix';
import { PeopleFates } from '../result/PeopleFates';
import { leadChange, leadSummary, peopleWords } from '../result/result-words';
import { changesUpTo } from '../result/run-result';
import { RunResultView } from '../result/RunResultView';
import { TurnStage } from '../result/TurnStage';
import { useRunResult } from '../result/useRunResult';
import { useReveal } from '../shared/Loading';
import { ReferencesSection } from '../shared/ReferencesSection';
import { runCostWords } from '../shared/runCost';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import { turnTime } from '../shared/turnTime';
import { fictionNoteOf } from '../sim/fiction-notes';
import { RunPlayBar } from '../sim/RunPlayBar';
import { traceLines, type ToolLine } from '../sim/trace';
import { useTurnClock, useTurnProgress } from '../sim/turnClock';
import { useRunView } from '../sim/useRunView';
import { VerdictPanel } from '../sim/VerdictCard';
import { isJudgedPairVerdict } from '../sim/verdict-stats';
import { runClock } from '../sim/watch-grid.helpers';
import { WatchGridPanels } from '../sim/WatchGridPanels';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { startingColonySnapshot, useVizSnapshots } from '../viz/useVizSnapshots';
import { reportPassages } from '../../exports/report-passages';
import { CohortVerdict } from './CohortVerdict';
import { CommanderTrajectoryCard } from './CommanderTrajectoryCard';
import { MetricSparklines, ReportFinalFigures, finalFigureLines } from './MetricSparklines';
import { playWords } from './playWords';
import { readReactions } from './reactions';
import { ReportDownloads } from './ReportDownloads';
import { ReportRunPicker } from './ReportRunPicker';
import { ReportSideNav, type ReportSection } from './ReportSideNav';
import { collectMetricSeries, collectMetricSeriesCohort } from './reports-shared';
import { useRunAgain } from './useRunAgain';
import styles from './ReportView.module.scss';

/** How long the lines take to run on to a turn's values, at 1x; they stand while the reader reads the turn. */
const LINE_MS = 1_500;

/** A fold of the report that stands as the reader left it on their last visit. */
function usePersistedToggle(key: string, initial: boolean): [boolean, (open: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? initial : raw === '1';
    } catch { return initial; }
  });
  const set = useCallback((open: boolean) => {
    setValue(open);
    try { window.localStorage.setItem(key, open ? '1' : '0'); } catch { /* A browser that keeps nothing opens it anew. */ }
  }, [key]);
  return [value, set];
}

/** The turn an address opens the report on (`#turn-3`), or null. */
const turnInHash = (): number | null => {
  const match = /^#turn-(\d+)$/.exec(window.location.hash);
  return match ? Number(match[1]) : null;
};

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
  /** The address that opens this report for anyone; null for a run the server did not keep, which has no Share key. */
  shareUrl?: string | null;
  /** The parts of a turn the run's scenario reports on. */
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

export function ReportView({ state, verdict, shownRun, runFacts, replay, onSave, onWatch, shareUrl = null, provenance, reportSections, feedRead, scenarioRetrying, feedFailed = false, retryFeed, runStarting }: ReportViewProps) {
  const citations = useCitationContext();
  const toolbox = useToolContext();
  const [refsOpen, setRefsOpen] = usePersistedToggle('paracosm-reports-refs-open', false);
  const [toolsOpen, setToolsOpen] = usePersistedToggle('paracosm-reports-tools-open', false);
  const [costOpen, setCostOpen] = useState(false);
  const { shared, share, clear } = useShareLink();
  const shareKey = useRef<HTMLButtonElement>(null);
  const again = useRunAgain(state);
  const online = useOnline();
  const narrow = useMediaQuery('(width < 1100px)');

  // The run's own scenario, for its words and its clock; the page's where the run names none.
  const pageScenario = useScenarioContext();
  const otherScenario = useScenarioById(runFacts?.scenarioId && runFacts.scenarioId !== pageScenario.id ? runFacts.scenarioId : undefined);
  const scenario = !runFacts?.scenarioId || runFacts.scenarioId === pageScenario.id ? pageScenario : otherScenario;
  const unit = scenario?.labels.timeUnitNoun;
  const clockOfRun = useMemo(() => runClock(runFacts?.scenarioId ?? pageScenario.id, scenario), [runFacts?.scenarioId, pageScenario.id, scenario]);
  const headers = useRecordedHeaderMetrics(runFacts?.scenarioId, runFacts?.headerMetrics) ?? scenario?.ui.headerMetrics;

  // The two leaders the report follows. A pair is both of its own; a larger run's first two until others are chosen.
  const { actorIds } = state;
  const [picked, setPicked] = useState<readonly [string | null, string | null]>([null, null]);
  const aId = picked[0] !== null && actorIds.includes(picked[0]) ? picked[0] : actorIds[0] ?? null;
  const bId = picked[1] !== null && actorIds.includes(picked[1]) ? picked[1] : actorIds.find(id => id !== aId) ?? null;
  const cohort = actorIds.length > 2;
  const places = useMemo((): readonly [number, number] => [Math.max(0, actorIds.indexOf(aId ?? '')), Math.max(0, actorIds.indexOf(bId ?? ''))], [actorIds, aId, bId]);
  const followed = useMemo(() => ({ ...state, actorIds: [aId, bId].filter((id): id is string => id !== null) }), [state, aId, bId]);
  const authored = useMemo((): readonly [boolean, boolean] => [aId, bId].map(id => (
    id !== null && state.actors[id]?.leader?.aiAuthorship?.fields.includes('name') === true)) as [boolean, boolean], [state.actors, aId, bId]);

  const judged = !cohort && isJudgedPairVerdict(verdict) ? verdict ?? null : null;
  const hasEvents = followed.actorIds.some(id => (state.actors[id]?.events.length ?? 0) > 0);
  const reading = useRunResult({
    wanted: hasEvents, state: followed, headers, measures: scenario?.ui.measures, start: runFacts?.startingColony,
    verdict: judged, over: !state.isRunning, stopped: state.isAborted === true, scenario,
  });
  const result = reading?.result;
  const turnNumbers = useMemo(() => result?.turns.map(one => one.turn) ?? [], [result]);
  const change = reading?.figure ? leadChange(reading.figure) : null;

  // The report's own playhead: opening it, or a turn in it, moves nothing on Watch.
  const over = !state.isRunning && turnNumbers.length > 0;
  // A run that stopped has no end of its own to open: its last turn is as far as it came.
  const stopped = !state.isRunning && state.isAborted === true;
  const identity = `report:${shownRun ?? ''}:${aId ?? ''}:${bId ?? ''}`;
  const playhead = useRunPlayhead(identity, turnNumbers, over && !stopped, over, false);
  /** The run as far as it has come is on screen, not one of its turns. */
  const whole = playhead.selected === 'end' || playhead.mode === 'follow';
  const failed = result?.turns.find(one => one.sides.some(side => side.plans.some(plan => plan.worked === false)))?.turn;
  // The turn in full is then the one where the run turned, or a live run's newest.
  const newest = turnNumbers.at(-1) ?? 1;
  const turn = !whole && typeof playhead.selected === 'number' ? playhead.selected : state.isRunning ? newest : change?.turn ?? failed ?? newest;
  const replaying = playhead.mode === 'replay' && !whole;
  const paused = !replaying;
  const clock = useTurnClock(`${identity}:${playhead.selected ?? 0}`, replaying, playhead.speed);
  const progress = useTurnProgress(clock, LINE_MS, replaying);
  const shownAt = turnNumbers.indexOf(turn);
  const turnWords = reading?.turns ?? [];
  const at = !whole && over && shownAt >= 0 ? {
    words: turnWords[shownAt], upTo: replaying ? (turnNumbers[shownAt - 1] ?? turn) + (turn - (turnNumbers[shownAt - 1] ?? turn)) * progress : turn,
  } : null;

  // What the fields share: where each person stands, and the card a press on one opens.
  const snapshots = useVizSnapshots(followed);
  const start = useMemo(() => runFacts?.startingColony && startingColonySnapshot(runFacts.startingColony), [runFacts?.startingColony]);
  const names = result?.names ?? ['Leader 1', 'Leader 2'] as const;
  const runView = useRunView({
    state: followed, slots: places, run: hasEvents ? identity : null, playhead, turn, paused, snapshots, start, names,
    embedded: true, links: true, from: 'reports',
  });
  /** Where the card of a pressed person opens: under the field they stand in. */
  const [cardIn, setCardIn] = useState<'result' | 'stage'>('stage');
  const fieldIn = (where: 'result' | 'stage') => (place: number) => {
    const field = runView.fieldOf(place);
    return {
      ...field, marks: [],
      onPinPerson: (...pressed: Parameters<NonNullable<typeof field.onPinPerson>>) => {
        setCardIn(where);
        field.onPinPerson?.(...pressed);
      },
    };
  };

  const reactions = useMemo(() => followed.actorIds.map(id => readReactions(state.actors[id]?.events ?? [])), [followed, state.actors]);
  const tools = useMemo(() => traceLines(followed, places).filter((line): line is ToolLine => line.kind === 'tool'), [followed, places]);
  const fates = useMemo(() => readFates([snapshots[aId ?? ''], snapshots[bId ?? '']]), [snapshots, aId, bId]);
  // The end table keeps every leader, whichever two the report follows.
  const everyone = useMemo(() => (cohort ? collectMetricSeriesCohort(state, getActorColorVar) : []), [state, cohort]);
  const followedSeries = useMemo(() => (cohort ? collectMetricSeries(state, aId, bId) : []), [state, cohort, aId, bId]);

  const scroller = useRef<HTMLDivElement>(null);
  const toStage = useCallback((focus: boolean) => {
    requestAnimationFrame(() => {
      const root = scroller.current;
      const heading = root?.querySelector<HTMLElement>('[data-turn-heading]');
      if (!root || !heading) return;
      // The report's own box scrolls to it; the page round it keeps its place.
      root.scrollTop += heading.getBoundingClientRect().top - root.getBoundingClientRect().top - 12;
      if (focus) heading.focus({ preventScroll: true });
    });
  }, []);

  /** Opens a turn from the page: the address names it, so Back returns to the one before and a copied address opens it. */
  const openTurn = (next: number, go: 'stay' | 'stage' = 'stay') => {
    playhead.select(next);
    const url = new URL(window.location.href);
    url.hash = `turn-${next}`;
    window.history.pushState(window.history.state, '', url);
    if (go === 'stage') toStage(true);
  };

  // The address names a turn as the report opens, once that turn is here, and as Back and Forward move between them.
  const asked = useRef<number | null>(typeof window === 'undefined' ? null : turnInHash());
  const { select } = playhead;
  useEffect(() => {
    if (asked.current === null || !turnNumbers.includes(asked.current)) return;
    select(asked.current);
    asked.current = null;
    toStage(true);
  }, [turnNumbers, toStage]);
  const latest = useRef({ select, turnNumbers });
  latest.current = { select, turnNumbers };
  useEffect(() => {
    const onHistory = () => {
      const named = turnInHash();
      if (named === null || !latest.current.turnNumbers.includes(named)) return;
      latest.current.select(named);
      toStage(true);
    };
    window.addEventListener('popstate', onHistory);
    window.addEventListener('hashchange', onHistory);
    return () => {
      window.removeEventListener('popstate', onHistory);
      window.removeEventListener('hashchange', onHistory);
    };
  }, [toStage]);

  /** Play starts where the reader can see it: the result, unless the turn in full is on screen. */
  const showPlaying = () => {
    const root = scroller.current;
    if (!root) return;
    const view = root.getBoundingClientRect();
    const seen = [...root.querySelectorAll('[data-figure], [data-testid="turn-stage"]')].some(part => {
      const box = part.getBoundingClientRect();
      return Math.min(box.bottom, view.bottom) - Math.max(box.top, view.top) > Math.min(120, box.height / 2);
    });
    if (!seen) root.scrollTo({ top: 0 });
  };

  // The report fades in over the placeholder when the placeholder showed.
  const reveal = useReveal('tab:ReportView', hasEvents);
  // The lines draw themselves the first time the report opens on a run, never again as the reader comes back to its end.
  const [draws, setDraws] = useState(true);
  useEffect(() => {
    if (!hasEvents) return undefined;
    const timer = window.setTimeout(() => setDraws(false), 2_500);
    return () => window.clearTimeout(timer);
  }, [hasEvents]);

  if (!hasEvents || !reading || !result) {
    // A run that is under way and has recorded nothing yet says so; before the page has read its source it does not
    // know whether a run is on its way.
    if (state.isRunning || runStarting) {
      return (
        <div className={styles.empty}>
          <p role="status" aria-live="polite"><span className={styles.emptySpinner} aria-hidden="true" />The report starts when the run’s first turn begins.</p>
        </div>
      );
    }
    if (runTabStart({ runDrawn: false, feedRead, online }) === 'loading') return <TabLoading tab="ReportView" scenarioRetrying={scenarioRetrying} failed={feedFailed} onRetry={retryFeed} />;
    return <EmptyTab kind="reports" />;
  }

  const { nouns, figure, timeOf } = reading;
  const scenarioName = runFacts?.name ?? pageScenario.labels.name;
  const lastTurn = turnNumbers.at(-1);
  const stageTurn = result.turns[shownAt];
  const longTime = (one: number) => turnTime(one, result.turns.find(other => other.turn === one)?.time, unit);
  const leaders = actorIds.length;

  // A cohort verdict ranks the leaders that finished: one that stopped or met a provider error is left out of its list.
  const rankedActors = verdict?.actors;
  const rankings = verdict?.rankings;
  const ranked = Array.isArray(rankedActors) ? rankedActors.length : Array.isArray(rankings) ? rankings.length : leaders;
  const cohortTitle = state.isRunning ? `${leaders} leaders, turn ${state.turn} of ${state.maxTurns}`
    : verdict?.mode === 'cohort' && typeof verdict.winner === 'string' && !verdict.skipped ? `${verdict.winner} ranks first of ${ranked}`
      : leaders > 50 ? `${leaders} leaders, compared by their figures` : 'No verdict came back for this run';
  const title = cohort ? `${names[0]} and ${names[1]}` : reading.title;
  const why = cohort ? leadSummary(result, nouns) : reading.why;

  const hold = () => { if (replaying) playhead.toggle(); };
  const colonies = (where: 'result' | 'stage') => {
    const shown = where === 'result' && whole ? lastTurn : turn;
    const live = where === 'stage' ? stageTurn && stageTurn.sides.map(side => ({ born: side.born, died: side.died })) : changesUpTo(result, shown);
    return <>
      <WatchGridPanels layout="result" state={followed} slots={places} turn={shown} paused={paused} motion={replaying && shownAt > 0} turnHoldMs={TURN_STEP_MS / playhead.speed}
        final={!state.isRunning} startingColony={runFacts?.startingColony} clock={clockOfRun}
        fieldOf={fieldIn(where)} crowd={runView.crowd} changes={live} headed={where === 'result'} />
      {runView.card && cardIn === where && <div className={styles.fieldCard}>{runView.card}</div>}
    </>;
  };

  // Who led is asked of two leaders with figures; a pair recorded without any has none to compare.
  const compares = !result.alone && (cohort || result.figures.length > 0);
  const sections: ReportSection[] = [
    ['summary', 'Result'], ...(compares ? [['led', 'Who led'] as const] : []), ['turns', 'Turns'],
    ...(result.alone ? [] : [['people', 'People'] as const]), ['toolbox', 'Tools'], ['references', 'Sources'], ['report-details', 'Details'],
  ];

  const started = runFacts?.startedAt === undefined ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(runFacts.startedAt);
  const payer = runFacts?.payer === 'host' ? 'A free run' : runFacts?.payer === 'own' ? 'Your own API key' : runFacts?.payer === 'server' ? 'This server’s API keys' : '';
  const years = result.turns.length > 0 && timeOf(result.turns[0].turn) ? `${longTime(result.turns[0].turn)} to ${timeOf(result.turns[result.turns.length - 1].turn)}` : '';
  const details: Array<[string, string]> = ([
    ['Scenario', scenarioName],
    ['Leaders', leaders > 2 ? String(leaders) : result.alone ? names[0] : `${names[0]} and ${names[1]}`],
    ['Turns', `${lastTurn ?? state.turn}${years ? `, ${years}` : ''}`],
    ['Seed', runFacts?.seed === undefined ? '' : String(runFacts.seed)],
    ['Run on', started], ['Paid by', payer],
    ['Judged by', typeof verdict?.verdictModel === 'string' ? verdict.verdictModel : ''],
  ] as Array<[string, string]>).filter(([, said]) => said !== '');
  const fiction = fictionNoteOf(runFacts?.fictionNote, runFacts?.scenarioId);

  const passages = () => reportPassages({
    reading, title: cohort ? cohortTitle : title, why, authored, verdict: verdict ?? null, judged, cohort, fates, details,
    said: (side, one) => reactions[side]?.get(one) ?? [],
    tools: toolbox.list.map(tool => [
      `${tool.n}. ${tool.name}, ${tool.actorName}, ${tool.firstForgedDepartment}, turn ${tool.firstForgedTurn}.`,
      tool.description, `${OUTCOME_WORDS[tool.outcome === 'passed' ? 'passed' : 'didNotPass']}.`,
    ].filter(Boolean).join(' ')),
    sources: citations.list.map(source => `[${source.n}] ${source.text}${source.url ? `, ${source.url}` : ''}`),
    figures: cohort ? finalFigureLines(everyone, actorIds) : [],
    sourceNumber: address => citations.getNumber(address),
  });

  const keys = <>
    {shareUrl && <button ref={shareKey} type="button" className={styles.edgeKey} onClick={() => share(shareUrl)}>Share</button>}
    <ReportDownloads title={scenarioName} onSave={onSave} verdict={verdict} provenance={provenance} passages={passages} />
  </>;
  const shareNote = shared && <ShareLinkNote shared={shared} onClose={() => {
    clear();
    shareKey.current?.focus();
  }} />;
  const hasArcs = followed.actorIds.some(id => state.actors[id]?.events.some(event => event.type === 'personality_drift'));

  return (
    <div className={['reports-layout', styles.layout, reveal].filter(Boolean).join(' ')}>
      <ReportSideNav scrollRoot={scroller} sections={sections} />
      <div ref={scroller} className={`reports-content ${styles.scroll}`} role="region" aria-label="Turn-by-turn report" data-report-turn={whole ? 'end' : turn}>
        {again.notice}

        <section id="summary" aria-label="Result" className={styles.summary}>
          {cohort && <>
            <div className={styles.cohortHead}>
              <h1 tabIndex={-1} className={styles.cohortTitle}>{cohortTitle}</h1>
              <div className={styles.keys}>{keys}</div>
            </div>
            {shareNote}
            {leaders > 50 && verdict?.skipped === true && verdict.reason === 'cohort_too_large' &&
              <p className={styles.quiet}>No ranking: the judge ranks up to 50 leaders.</p>}
            {verdict && !verdict.skipped && <VerdictPanel verdict={verdict} shownRun={shownRun} pairTone showOutcome={false} />}
            <CohortVerdict state={state} />
            <LeaderPicker actorIds={actorIds} state={state} picked={[aId, bId]} onPick={setPicked} />
          </>}
          <RunResultView result={result} title={title} why={why} figure={figure} nouns={nouns} authored={authored} verdict={judged}
            as={cohort ? 'h2' : 'h1'} headingId="report-result" keys={cohort ? undefined : keys}
            note={!cohort && (shareNote || fiction) ? <>{shareNote}{fiction && <p className={styles.quiet}>{fiction}</p>}</> : undefined}
            at={at} turnWords={turnWords} timeOf={timeOf} onTurn={next => openTurn(next)} draws={draws} copyAs="markdown" colonies={colonies('result')} className={styles.result} />
        </section>

        {compares && <section id="led" className={styles.section}>
          <h2 tabIndex={-1}>Who led, turn by turn</h2>
          {!cohort && <p className={styles.lead}>{leadSummary(result, nouns).join(' ')}</p>}
          <LeadMatrix figures={result.figures} names={names} authored={authored} nouns={nouns} turn={turn} timeOf={timeOf} onTurn={next => openTurn(next)} />
          {cohort && <>
            <MetricSparklines metrics={followedSeries} leaderAName={names[0]} leaderBName={names[1]} cohort={everyone} />
            <ReportFinalFigures metrics={everyone} actorIds={actorIds} />
          </>}
        </section>}

        <section id="turns" className={styles.section}>
          {stageTurn ? <TurnStage turn={stageTurn} words={turnWords[shownAt]} before={turnWords[shownAt - 1]} after={turnWords[shownAt + 1]}
            names={names} authored={authored} nouns={nouns} figure={figure} alone={result.alone} timeOf={longTime}
            colonies={colonies('stage')} places={places} records={reportSections}
            people={[0, 1].map(side => peopleWords(stageTurn.sides[side].people, stageTurn.sides[side].born, stageTurn.sides[side].died)) as [string, string]}
            said={[reactions[0]?.get(turn) ?? [], reactions[1]?.get(turn) ?? []]}
            tools={[0, 1].map(side => tools.filter(tool => tool.place === side && tool.turn === turn)) as [ToolLine[], ToolLine[]]}
            again={again.keyFor(turn)} onTurn={next => openTurn(next, 'stage')} onTab={hold} />
            : <><h2 tabIndex={-1}>Turns</h2><p>The report shows a turn once it has ended.</p></>}
        </section>

        {!result.alone && <section id="people" className={styles.section}>
          <h2 tabIndex={-1}>People</h2>
          <PeopleFates fates={fates} result={result} nouns={nouns} authored={authored} places={places} />
        </section>}

        {/* Tools and Sources fold closed until the reader opens them; the open state is kept for the next visit. The
            toolbox's rows are the forge view's list, the one its dialog shows. */}
        <section id="toolbox" className={styles.section}>
          <h2 tabIndex={-1}>Tools</h2>
          {toolbox.list.length === 0 ? <p>This run forged no tools.</p> : (
            <details open={toolsOpen} className={styles.fold} onToggle={event => {
              const { open } = event.currentTarget;
              // A visitor opened the fold; the open state kept from an earlier visit sends nothing.
              if (open && !toolsOpen) sendForgeEvent({ name: 'forge_toolbox_open', from: 'reports' });
              setToolsOpen(open);
            }}>
              <summary>{toolbox.list.length} {toolbox.list.length === 1 ? 'tool' : 'tools'} the departments made</summary>
              <ToolboxList inPage />
            </details>
          )}
        </section>

        <section id="references" className={styles.section}>
          <h2 tabIndex={-1}>Sources</h2>
          {citations.list.length === 0 ? <p>The reports cite no sources.</p>
            : <details open={refsOpen} className={styles.fold} onToggle={event => setRefsOpen(event.currentTarget.open)}>
              <summary>{citations.list.length} {citations.list.length === 1 ? 'source' : 'sources'} the reports cite</summary>
              <ReferencesSection registry={citations} />
            </details>}
        </section>

        <section id="report-details" className={styles.section}>
          <h2 tabIndex={-1}>Details</h2>
          <dl className={styles.runDetails}>
            {details.map(([name, said]) => <div key={name}><dt>{name}</dt><dd>{said}</dd></div>)}
            {state.cost && state.cost.llmCalls > 0 && <div>
              <dt>Cost</dt>
              <dd>{runCostWords(state.cost.totalCostUSD)}{' '}
                <button type="button" className={styles.wordKey} onClick={() => setCostOpen(true)}>Cost breakdown</button>
              </dd>
            </div>}
          </dl>
          {hasArcs && <details className={styles.fold}>
            <summary>How the leaders changed</summary>
            <div className={styles.arcPair}>
              {followed.actorIds.map((id, side) => <CommanderTrajectoryCard key={id} events={state.actors[id]?.events ?? []}
                actorName={names[side]} baselineHexaco={state.actors[id]?.leader?.hexaco} />)}
            </div>
          </details>}
          <div className={styles.keys}>
            {onWatch && <button type="button" className={styles.edgeKey} onClick={onWatch}>See it on Watch</button>}
            <ReportRunPicker replay={replay} scenarioId={runFacts?.scenarioId ?? pageScenario.id} />
          </div>
        </section>
      </div>

      {turnNumbers.length > 0 && <RunPlayBar key={identity} playhead={playhead} arrivedTurns={turnNumbers} maxTurns={state.isRunning ? state.maxTurns : lastTurn ?? 1}
        stopped={stopped} verdict={judged !== null} endName={judged ? 'Verdict' : 'End'}
        turnTitle={one => ({ label: [`Turn ${one}${timeOf(one) ? `, ${timeOf(one)}` : ''}`, turnWords[turnNumbers.indexOf(one)]?.finding].filter(Boolean).join(': '), authored: authored[0] || authored[1] })}
        focusTurn={() => undefined} focusVerdict={() => undefined} onPlay={showPlaying}
        report={{ startLabel: narrow ? 'Play the run' : playWords(turnNumbers.length, playhead.speed), note: change ? { turn: change.turn, words: 'The lead changed' } : undefined }} />}

      {costOpen && state.cost && state.cost.llmCalls > 0 && (
        <CostBreakdownModal
          combined={state.cost}
          leaderA={(aId ? state.costByActor[aId] : undefined) ?? { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 }}
          leaderB={(bId ? state.costByActor[bId] : undefined) ?? { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 }}
          leaderAName={aId ? state.actors[aId]?.leader?.name : undefined}
          leaderBName={bId ? state.actors[bId]?.leader?.name : undefined}
          actors={cohort ? actorIds.map(id => ({
            actorId: id,
            name: state.actors[id]?.leader?.name || id,
            cost: state.costByActor[id] ?? { totalTokens: 0, totalCostUSD: 0, llmCalls: 0 },
          })) : undefined}
          onClose={() => setCostOpen(false)}
        />
      )}
      {again.dialog}
    </div>
  );
}

/** The two leaders a larger run's report follows, chosen by name. */
function LeaderPicker({ actorIds, state, picked, onPick }: {
  actorIds: readonly string[];
  state: GameState;
  picked: readonly [string | null, string | null];
  onPick: (next: readonly [string | null, string | null]) => void;
}): ReactNode {
  const nameOf = (id: string) => state.actors[id]?.leader?.name ?? id;
  return (
    <div className={styles.leaderPicker} role="group" aria-label="The two leaders this report follows">
      {(['First leader', 'Second leader'] as const).map((label, side) => <label key={label}>{label}
        <select value={picked[side] ?? ''} onChange={event => onPick(side === 0 ? [event.target.value, picked[1]] : [picked[0], event.target.value])}>
          {actorIds.map((id, place) => <option key={id} value={id} disabled={id === picked[1 - side]}>{place + 1} {nameOf(id)}</option>)}
        </select>
      </label>)}
    </div>
  );
}
