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
import { useScenarioContext, useScenarioReady } from '../../App';
import { sendForgeEvent } from '../../analytics/forgeEvents';
import { useCitationContext } from '../../hooks/useCitationRegistry';
import type { GameState } from '../../hooks/useGameState';
import { TURN_STEP_MS, useRunPlayhead } from '../../hooks/useRunPlayhead';
import { useRunHeaderMetrics, useRunScenario } from '../../hooks/runScenario';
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
import { CohortResult } from '../result/CohortResult';
import { cohortReason, cohortTitle, readCohort, readRanking } from '../result/cohort';
import { readFates } from '../result/fates';
import { LeadMatrix } from '../result/LeadMatrix';
import { PeopleFates } from '../result/PeopleFates';
import { leadChange, leadSummary, peopleWords, possessive, type TurnWords } from '../result/resultWords';
import { changesUpTo } from '../result/runResult';
import { RunResultView, type RunResultViewProps } from '../result/RunResultView';
import { SideMark } from '../result/SideMark';
import { TurnStage } from '../result/TurnStage';
import { useRunResult } from '../result/useRunResult';
import { ReferencesSection } from '../shared/ReferencesSection';
import { runCostWords } from '../shared/runCost';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import { turnTime } from '../shared/turnTime';
import { fictionNoteOf } from '../sim/fiction-notes';
import { RunPlayBar } from '../sim/RunPlayBar';
import { traceLines, type ToolLine } from '../sim/trace';
import { useTurnClock, useTurnProgress } from '../sim/turnClock';
import { useRunView } from '../sim/useRunView';
import { isJudgedPairVerdict } from '../sim/verdict-stats';
import { runClock } from '../sim/watch-grid.helpers';
import { WatchGridPanels } from '../sim/WatchGridPanels';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { startingColonySnapshot, useVizSnapshots } from '../viz/useVizSnapshots';
import { reportPassages } from '../../exports/reportPassages';
import { CommanderTrajectoryCard } from './CommanderTrajectoryCard';
import { LeaderCharts, ReportFinalFigures, finalFigureLines } from './LeaderFigures';
import { playWords } from './playWords';
import { readReactions } from './reactions';
import { ReportDownloads } from './ReportDownloads';
import { ReportRunPicker } from './ReportRunPicker';
import { ReportSideNav, type ReportSection } from './ReportSideNav';
import { goTo, namesWhole, renameTurn, takePlace, turnInHash } from './reportAddress';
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
  /** The leader of a run that went on from a turn of an earlier one, whose verdict is not its own; null for any other run. */
  runAgain?: string | null;
}

export function ReportView({ state, verdict, shownRun, runFacts, replay, onSave, onWatch, shareUrl = null, provenance, reportSections, feedRead, scenarioRetrying, feedFailed = false, retryFeed, runStarting, runAgain = null }: ReportViewProps) {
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

  // The run's own scenario, for its words and its clock; the page's where the run names none. A saved run comes with its
  // scenario (runScenario.ts), which it is read by until the page's own has answered.
  const pageScenario = useScenarioContext();
  const pageReady = useScenarioReady();
  const ofPage = !runFacts?.scenarioId || runFacts.scenarioId === pageScenario.id;
  const otherScenario = useRunScenario(ofPage && pageReady ? undefined : runFacts?.scenarioId);
  const scenario = ofPage && pageReady ? pageScenario : otherScenario ?? (ofPage ? pageScenario : undefined);
  const unit = scenario?.labels.timeUnitNoun;
  const clockOfRun = useMemo(() => runClock(runFacts?.scenarioId ?? pageScenario.id, scenario), [runFacts?.scenarioId, pageScenario.id, scenario]);
  const headers = useRunHeaderMetrics(runFacts?.scenarioId, runFacts?.headerMetrics) ?? scenario?.ui.headerMetrics;

  // The two leaders the report follows. A pair is both of its own; a larger run's first two until others are chosen.
  const { actorIds } = state;
  const [picked, setPicked] = useState<readonly [string | null, string | null]>([null, null]);
  const cohort = actorIds.length > 2;
  // A run again under a new leader stands beside the two of the run it went on from: its own leader comes first.
  const againId = cohort && runAgain !== null ? actorIds.find(id => state.actors[id]?.leader?.name === runAgain) : undefined;
  const aId = picked[0] !== null && actorIds.includes(picked[0]) ? picked[0] : againId ?? actorIds[0] ?? null;
  const bId = picked[1] !== null && actorIds.includes(picked[1]) ? picked[1] : actorIds.find(id => id !== aId) ?? null;
  const places = useMemo((): readonly [number, number] => [Math.max(0, actorIds.indexOf(aId ?? '')), Math.max(0, actorIds.indexOf(bId ?? ''))], [actorIds, aId, bId]);
  const followed = useMemo(() => ({ ...state, actorIds: [aId, bId].filter((id): id is string => id !== null) }), [state, aId, bId]);
  const authored = useMemo((): readonly [boolean, boolean] => [aId, bId].map(id => (
    id !== null && state.actors[id]?.leader?.aiAuthorship?.fields?.includes('name') === true)) as [boolean, boolean], [state.actors, aId, bId]);

  // Nobody judges a run that went on from a turn of another: the verdict it still holds is that other run's, and
  // nothing the report says or downloads as this run's reads it.
  const ownVerdict = runAgain === null ? verdict ?? null : null;
  const judged = !cohort && isJudgedPairVerdict(ownVerdict) ? ownVerdict : null;
  const hasEvents = followed.actorIds.some(id => (state.actors[id]?.events.length ?? 0) > 0);
  const reading = useRunResult({
    wanted: hasEvents, state: followed, headers, measures: scenario?.ui.measures, start: runFacts?.startingColony,
    verdict: judged, over: !state.isRunning, stopped: state.isAborted === true, scenario, again: runAgain,
  });
  const result = reading?.result;
  const turnNumbers = useMemo(() => result?.turns.map(one => one.turn) ?? [], [result]);
  const change = reading?.figure ? leadChange(reading.figure) : null;

  // The report's own playhead: opening it, or a turn in it, moves nothing on Watch.
  const over = !state.isRunning && turnNumbers.length > 0;
  // A run that stopped has no end of its own to open: its last turn is as far as it came.
  const stopped = !state.isRunning && state.isAborted === true;
  const identity = `report:${shownRun ?? ''}`;
  const playhead = useRunPlayhead(identity, turnNumbers, over && !stopped, over, false);
  /** The run as far as it has come is on screen, not one of its turns. */
  const whole = playhead.selected === 'end' || playhead.mode === 'follow';
  const failed = result?.turns.find(one => one.sides.some(side => side.plans.some(plan => plan.worked === false)))?.turn;
  // The turn in full is then the one where the run turned, or a live run's newest.
  const newest = turnNumbers.at(-1) ?? 1;
  const turn = !whole && typeof playhead.selected === 'number' ? playhead.selected : state.isRunning ? newest : change?.turn ?? failed ?? newest;
  const replaying = playhead.mode === 'replay' && !whole;
  const paused = !replaying;
  const shownAt = turnNumbers.indexOf(turn);
  const turnWords = reading?.turns ?? [];

  // What the fields share: where each person stands, and the card a press on one opens.
  const snapshots = useVizSnapshots(followed);
  const start = useMemo(() => runFacts?.startingColony && startingColonySnapshot(runFacts.startingColony), [runFacts?.startingColony]);
  const names = result?.names ?? ['Leader 1', 'Leader 2'] as const;
  const runView = useRunView({
    state: followed, slots: places, run: hasEvents ? `${identity}:${aId ?? ''}:${bId ?? ''}` : null, playhead, turn, paused, snapshots, start, names,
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
  const rosters = [aId, bId].every(id => (snapshots[id ?? '']?.length ?? 0) > 0);
  // How every leader stands, and the end table, whichever two the report follows.
  const compared = useMemo(() => (cohort ? readCohort(state, headers, scenario?.ui.measures) : null), [state, cohort, headers, scenario?.ui.measures]);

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

  /** A turn the address asked for that has not come yet. A reader who goes elsewhere first is not pulled back to it. */
  const asked = useRef<number | null>(typeof window === 'undefined' ? null : turnInHash());
  /** The turn on screen is one the address named: Back past it goes to the whole run. */
  const byAddress = useRef(false);
  /** Opens a turn from the page: the address names it, so Back returns to the one before and a copied address opens it. */
  const openTurn = (next: number, go: 'stay' | 'stage' = 'stay') => {
    asked.current = null;
    byAddress.current = true;
    playhead.select(next);
    goTo(`turn-${next}`, scroller.current);
    if (go === 'stage') toStage(true);
  };

  // The address keeps the turn on screen: a step of the bar, its playing and its end take the place of the turn a press
  // or an address named, with no entry of their own for Back. A reader who has gone elsewhere is not pulled back to a
  // turn the address asked for that has not come.
  const onScreen = whole ? null : turn;
  const stood = useRef(onScreen);
  useEffect(() => {
    if (stood.current === onScreen) return;
    stood.current = onScreen;
    asked.current = null;
    const named = turnInHash();
    if (named !== null && named !== onScreen) renameTurn(onScreen);
  }, [onScreen]);

  // The address names a turn as the report opens, once that turn is here, and as Back and Forward move between them.
  const { select, latest: toWhole } = playhead;
  useEffect(() => {
    const wanted = asked.current;
    if (wanted === null || !turnNumbers.includes(wanted)) return;
    asked.current = null;
    // The page takes the turn out of the address when another run comes in place of the one it was a turn of.
    if (turnInHash() !== wanted) return;
    select(wanted);
    byAddress.current = true;
    toStage(true);
  }, [turnNumbers, toStage]);
  const latest = useRef({ select, toWhole, turnNumbers });
  latest.current = { select, toWhole, turnNumbers };
  useEffect(() => {
    let handled = { href: '', at: 0 };
    const onHistory = (event: Event) => {
      // One move between two addresses fires both events, `popstate` first.
      const now = performance.now();
      if (event.type === 'hashchange' && handled.href === window.location.href && now - handled.at < 1_000) return;
      handled = { href: window.location.href, at: now };
      const named = turnInHash();
      asked.current = null;
      if (named !== null && latest.current.turnNumbers.includes(named)) {
        byAddress.current = true;
        latest.current.select(named);
        toStage(true);
        return;
      }
      // Back past the turns opened, to the report or to a part of it: the run whole, as that address opens it.
      if (byAddress.current && namesWhole()) {
        byAddress.current = false;
        latest.current.toWhole();
      }
      // The place the reader had left, or else the part the address names, once the page has drawn it.
      const top = takePlace();
      const part = namesWhole() ? window.location.hash : '';
      requestAnimationFrame(() => {
        const root = scroller.current;
        const section = part ? root?.querySelector(part) : null;
        if (root && top !== null) root.scrollTop = top;
        else if (root && section) root.scrollTop += section.getBoundingClientRect().top - root.getBoundingClientRect().top - 8;
      });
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
    if (runTabStart({ runDrawn: false, feedRead, online, savedRun: replay != null }) === 'loading') return <TabLoading tab="ReportView" scenarioRetrying={scenarioRetrying} failed={feedFailed} onRetry={retryFeed} />;
    return <EmptyTab kind="reports" />;
  }

  const { nouns, figure, timeOf } = reading;
  const scenarioName = runFacts?.name ?? pageScenario.labels.name;
  const lastTurn = turnNumbers.at(-1);
  const stageTurn = result.turns[shownAt];
  const longTime = (one: number) => turnTime(one, result.turns.find(other => other.turn === one)?.time, unit);
  const leaders = actorIds.length;

  const everyoneTitle = cohortTitle({ verdict: ownVerdict, leaders, turn: state.turn, maxTurns: state.maxTurns, playing: state.isRunning, stopped,
    again: runAgain === null ? null : `${possessive(runAgain)} ${nouns.settlement}` });
  const title = cohort ? `${names[0]} and ${names[1]}` : reading.title;
  const why = cohort ? leadSummary(result, nouns, state.isRunning) : reading.why;

  /** The run ends on a verdict: the judge's on these two, or its ranking of them all. */
  const ends = judged !== null || cohort && readRanking(ownVerdict).length > 0;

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
  const compares = !result.alone && (result.figures.length > 0 || (compared?.figures.length ?? 0) > 0);
  const sections: ReportSection[] = [
    ['summary', 'Result'], ...(compares ? [['led', 'Who led'] as const] : []), ['turns', 'Turns'],
    ...(result.alone ? [] : [['people', 'People'] as const]), ['toolbox', 'Tools'], ['references', 'Sources'], ['report-details', 'Details'],
  ];

  const started = runFacts?.startedAt === undefined ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(runFacts.startedAt);
  const payer = runFacts?.payer === 'host' ? 'A free run' : runFacts?.payer === 'own' ? 'Your own API key' : runFacts?.payer === 'server' ? 'This server’s API keys' : '';
  const [from, to] = [result.turns[0], result.turns.at(-1)].map(one => one && timeOf(one.turn));
  const years = from && lastTurn !== undefined ? `${longTime(result.turns[0].turn)}${to && to !== from ? ` to ${to}` : ''}` : '';
  const details: Array<[string, string]> = ([
    ['Scenario', scenarioName],
    ['Leaders', leaders > 2 ? String(leaders) : result.alone ? names[0] : `${names[0]} and ${names[1]}`],
    ['Turns', `${lastTurn ?? state.turn}${years ? `, ${years}` : ''}`],
    ['Seed', runFacts?.seed === undefined ? '' : String(runFacts.seed)],
    ['Run on', started], ['Paid by', payer],
    ['Judged by', typeof ownVerdict?.verdictModel === 'string' ? ownVerdict.verdictModel : ''],
  ] as Array<[string, string]>).filter(([, said]) => said !== '');
  const fiction = fictionNoteOf(runFacts?.fictionNote, runFacts?.scenarioId);
  // The verdict a run again still holds is that of the run it went on from: said as that, and under its own line.
  const before = runAgain !== null && isJudgedPairVerdict(verdict) && verdict ? verdict.winner === 'tie' ? 'The run it went on from was judged a tie.'
    : typeof verdict.winnerName === 'string' && verdict.winnerName.trim() ? `The run it went on from was judged: ${verdict.winnerName.trim()} won.` : '' : '';
  /** The notes under the result, on the page and in a download. */
  const notes = [
    leaders > 50 && ownVerdict?.skipped === true && ownVerdict.reason === 'cohort_too_large' ? 'No ranking: the judge ranks up to 50 leaders.' : '',
    before, fiction ?? '',
  ].filter(note => note !== '');

  const passages = () => reportPassages({
    reading, title: cohort ? everyoneTitle : title, why: compared ? cohortReason(compared, nouns, state.isRunning) : why, notes, authored, verdict: ownVerdict, judged, cohort, fates, rosters, details,
    said: (side, one) => reactions[side]?.get(one) ?? [],
    tools: toolbox.list.map(tool => [
      `${tool.n}. ${tool.name}, ${tool.actorName}, ${tool.firstForgedDepartment}, turn ${tool.firstForgedTurn}.`,
      tool.description, `${OUTCOME_WORDS[tool.outcome === 'passed' ? 'passed' : 'didNotPass']}.`,
    ].filter(Boolean).join(' ')),
    sources: citations.list.map(source => `[${source.n}] ${source.text}${source.url ? `, ${source.url}` : ''}`),
    figures: compared ? finalFigureLines(compared, nouns) : [],
    sourceNumber: address => citations.getNumber(address),
  });

  const keys = <>
    {shareUrl && <button ref={shareKey} type="button" className={styles.edgeKey} onClick={() => share(shareUrl)}>Share</button>}
    <ReportDownloads title={scenarioName} onSave={onSave} verdict={ownVerdict} provenance={provenance} passages={passages} />
  </>;
  const shareNote = shared && <ShareLinkNote shared={shared} onClose={() => {
    clear();
    shareKey.current?.focus();
  }} />;
  const underResult = (shareNote || notes.length > 0) && <>{shareNote}{notes.map(note => <p key={note} className={styles.quiet}>{note}</p>)}</>;
  const hasArcs = followed.actorIds.some(id => state.actors[id]?.events.some(event => event.type === 'personality_drift'));

  return (
    <div className={`reports-layout ${styles.layout}`}>
      <ReportSideNav scrollRoot={scroller} sections={sections} />
      <div ref={scroller} className={`reports-content ${styles.scroll}`} role="region" aria-label="Turn-by-turn report" data-report-turn={whole ? 'end' : turn}>
        {again.notice}

        <section id="summary" aria-label="Result" className={styles.summary}>
          {compared && <CohortResult title={everyoneTitle} as="h1" headingId="report-cohort" verdict={ownVerdict} cohort={compared} nouns={nouns} keys={<div className={styles.keys}>{keys}</div>}
            marked={places} playing={state.isRunning} at={whole || !compared.turns.includes(turn) ? undefined : compared.turns.indexOf(turn)}
            note={underResult}>
            <LeaderPicker actorIds={actorIds} state={state} picked={[aId, bId]} onPick={setPicked} />
          </CohortResult>}
          <PlayingResult clockKey={`${identity}:${playhead.selected ?? 0}`} playing={replaying} speed={playhead.speed}
            words={!whole && shownAt >= 0 ? turnWords[shownAt] : null} from={turnNumbers[shownAt - 1] ?? turn} result={result} title={title} why={why} figure={figure} nouns={nouns} authored={authored} verdict={judged}
            as={cohort ? 'h2' : 'h1'} headingId="report-result" keys={cohort ? undefined : keys}
            note={cohort ? undefined : underResult || undefined}
            turnWords={turnWords} timeOf={timeOf} onTurn={next => openTurn(next)} draws={draws} copyAs="markdown" colonies={colonies('result')} className={styles.result} />
        </section>

        {compares && <section id="led" className={styles.section}>
          <h2 tabIndex={-1}>{cohort ? `Who led, ${names[0]} or ${names[1]}` : 'Who led, turn by turn'}</h2>
          {!cohort && <p className={styles.lead}>{leadSummary(result, nouns, state.isRunning).join(' ')}</p>}
          <LeadMatrix figures={result.figures} names={names} authored={authored} nouns={nouns} turn={turn} timeOf={timeOf} onTurn={next => openTurn(next)} />
          {compared && <>
            <LeaderCharts cohort={compared} places={places} nouns={nouns} />
            <ReportFinalFigures cohort={compared} places={places} nouns={nouns} />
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
          <PeopleFates fates={fates} recorded={rosters} result={result} nouns={nouns} authored={authored} places={places} />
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
        stopped={stopped} verdict={ends} endName={ends ? 'Verdict' : 'End'}
        turnTitle={one => ({ label: [`Turn ${one}${timeOf(one) ? `, ${timeOf(one)}` : ''}`, turnWords[turnNumbers.indexOf(one)]?.finding].filter(Boolean).join(': '), authored: authored[0] || authored[1] })}
        focusTurn={() => undefined} focusVerdict={() => scroller.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })} onPlay={() => {
          asked.current = null;
          showPlaying();
        }}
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

/**
 * The result as the run plays through it: its lines run on to the turn on screen. The clock of that motion is held here,
 * so a frame of it draws the result's own lines again and nothing else of the report, however many leaders it holds.
 */
function PlayingResult({ clockKey, playing, speed, words, from, ...view }: Omit<RunResultViewProps, 'at'> & {
  clockKey: string;
  playing: boolean;
  speed: number;
  /** What the turn on screen says; null while the run stands whole. */
  words: TurnWords | null;
  /** The turn the lines run on from. */
  from: number;
}): ReactNode {
  const clock = useTurnClock(clockKey, playing, speed);
  const progress = useTurnProgress(clock, LINE_MS, playing);
  return <RunResultView {...view} at={words && { words, upTo: playing ? from + (words.turn - from) * progress : words.turn }} />;
}

/** The two leaders a larger run's report follows, chosen by name, each beside the mark they are drawn with. */
function LeaderPicker({ actorIds, state, picked, onPick }: {
  actorIds: readonly string[];
  state: GameState;
  picked: readonly [string | null, string | null];
  onPick: (next: readonly [string | null, string | null]) => void;
}): ReactNode {
  const nameOf = (id: string) => state.actors[id]?.leader?.name ?? id;
  return (
    <div className={styles.leaderPicker} role="group" aria-label="The two leaders this report follows">
      <span>Marked here, and followed below:</span>
      <div>
        {(['First leader', 'Second leader'] as const).map((label, side) => <label key={label}>
          <SideMark side={side as 0 | 1} /><span className="sr-only">{label}</span>
          <select value={picked[side] ?? ''} onChange={event => onPick(side === 0 ? [event.target.value, picked[1]] : [picked[0], event.target.value])}>
            {actorIds.map((id, place) => <option key={id} value={id} disabled={id === picked[1 - side]}>{place + 1} {nameOf(id)}</option>)}
          </select>
        </label>)}
      </div>
    </div>
  );
}
