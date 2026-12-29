/**
 * The living grid on the Sim tab: each leader's own colony, drawn from the
 * run's latest roster, above the turn rows.
 *
 * Before a run the Run tab draws the colony once, since every leader starts
 * from the same people. Once the run sends its first roster the colonies
 * are each leader's own, and this is where they show:
 *
 * The first leader's panel draws in the run view's amber and the second's in
 * its teal, side by side from a tablet up and one at a time on a phone. A run
 * of 3 to 300 leaders stands every colony as a small field beside this
 * (CohortFields.tsx), and this holds the chosen leader's, and a second one's
 * set beside it.
 *
 * Each panel is the Viz tab's own grid, playing in its LIVING mode on the
 * selected recorded turn for a pair. On Watch it draws the run view's field
 * (`fieldOf`): tiles that age turn by turn, the turn's sources and tools as
 * marks and a card on everything a person points at. While a turn is on
 * screen the two colonies, each with its crisis, four figures and its
 * decision, and the trace beside them are one stage (`stage`) that takes the
 * height the page has and ends above the fold. The Viz tab keeps the modes,
 * the turn scrubber, the search and the forge flares. Under reduced motion
 * the grid itself draws each turn as one still frame. The pair uses the
 * recorded starting colony until each leader's own first snapshot arrives.
 *
 * `layout="library"` is the Library's open run: the same fields at the run's
 * last turn, each headed by its leader and how many of its people are alive
 * ("Aria Chen · 37 of 53 alive"), with the leader's archetype, the turn, its
 * time in the scenario's unit and the departments under it, the run view's key under both, and on a
 * phone one colony at a time behind the leaders' switch.
 *
 * `layout="result"` is a run's result (result/RunResultView.tsx): the two
 * fields side by side at every width with no frame round them, each headed by
 * its leader's mark and name and what became of its people, and one plain key
 * under both.
 *
 * @module paracosm/dashboard/sim/WatchGridPanels
 */
import { useId, useMemo, type MouseEvent, type ReactNode } from 'react';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { useDashboardNavigation, useScenarioContext } from '../../App';
import { createDashboardTabHref, createWatchPlaceHref } from '../../tab-routing';
import type { RunFacts } from '../../hooks/useSSE';
import type { GameState, LeaderInfo } from '../../hooks/useGameState';
import { BrokenLinkMark } from '../quickstart/first-screen/marks';
import { AiWritten } from '../shared/AiWritten';
import { useLeaderCards } from '../shared/LeaderCard';
import { OneRowScroller } from '../shared/OneRowScroller';
import { LivingSwarmGrid, type RunField } from '../viz/grid/LivingSwarmGrid';
import type { ColonyCrowd } from '../viz/grid/fieldCrowd';
import { ResultKey, TileKey } from '../viz/grid/TileKey';
import { SideMark } from '../result/SideMark';
import { peopleWords } from '../result/result-words';
import { startingColonySnapshot, useVizSnapshots } from '../viz/useVizSnapshots';
import { aliveOnlyHere, colonyHistory, colonyStartTime, latestTurn, libraryTime, type RunClock } from './watch-grid.helpers';
import styles from './WatchGridPanels.module.scss';
import { turnTime } from '../shared/turnTime';

/** The two sides of a pair: the grid's first colour and its second. */
const PAIR_SIDES = [
  { side: 'a', color: 'var(--vis)' },
  { side: 'b', color: 'var(--eng)' },
] as const;

/** A leader's six scores as the grid reads them; a score the run did not send reads as the middle. */
function hexacoOf(leader: LeaderInfo | null | undefined) {
  const h = leader?.hexaco;
  if (!h) return undefined;
  return {
    O: h.O ?? h.openness ?? 0.5,
    C: h.C ?? h.conscientiousness ?? 0.5,
    E: h.E ?? h.extraversion ?? 0.5,
    A: h.A ?? h.agreeableness ?? 0.5,
    Em: h.Em ?? h.emotionality ?? 0.5,
    HH: h.HH ?? h.honestyHumility ?? 0.5,
  };
}

/** What a turn on screen puts round the fields, each list by the leaders' places. */
export interface WatchStage {
  /** The turn's heading: over the trace on a wide screen, over the fields on a narrower one. */
  heading: ReactNode;
  /** Each colony's crisis, over its field. */
  crises: readonly ReactNode[];
  /** Each colony's four figures, under its field. */
  figures: readonly ReactNode[];
  /** Each leader's decision, under its figures. */
  decisions: readonly ReactNode[];
  /** The trace, beside the fields. */
  trace: ReactNode;
}

/** What stands in a chosen leader's place when the run's replay holds no colony of theirs. */
export const COLONY_NOT_IN_REPLAY = 'This leader\u2019s colony is not in this run\u2019s replay.';

export function WatchGridPanels({
  state, place = 0, onSelectPlace, turn, paused, startingColony, final,
  onLeader, onRetry, stage, fieldOf, crowd, anyRejected = false, slots, layout, absent, clock, vizLinks = true, motion = false, runGetsScreen = false, turnHoldMs, changes, headed = true,
}: {
  state: GameState;
  place?: number;
  turn?: number;
  paused?: boolean;
  /** The turn comes by playback after the turn before it: each colony's people move in from their places then. */
  motion?: boolean;
  /**
   * A phone while the run plays (#581): each drawn colony's card head keeps only
   * its people line (the leader's tab and the turn's heading say the rest) and
   * its map is at least 420 px tall.
   */
  runGetsScreen?: boolean;
  /** How long a turn holds at the playback's speed, in milliseconds: each colony's move ends inside it. */
  turnHoldMs?: number;
  startingColony?: RunFacts['startingColony'];
  onSelectPlace?: (place: number) => void;
  final?: boolean;
  onLeader?: (id: string) => void;
  onRetry?: () => void;
  stage?: WatchStage;
  /** The run view's field for the colony at a place; without it the panel draws Visualization's tiles. */
  fieldOf?: (place: number) => RunField;
  /** With `fieldOf`: each colony's people, and who is named. */
  crowd?: readonly ColonyCrowd[];
  /** With `fieldOf`: the judge turned down one of the run's tools, for the key. */
  anyRejected?: boolean;
  /** The leaders' places in launch order, for their numbers: a larger run's stage holds one or two of them. */
  slots?: readonly number[];
  /** `report`: Reports' grids. `library`: the Library's open run. `result`: a run's result, and a turn of its report (see the module's note). */
  layout?: 'report' | 'library' | 'result';
  /** With `layout="result"`: how many were born and died in each colony up to the turn on screen. */
  changes?: ReadonlyArray<{ born: number; died: number }>;
  /** With `layout="result"`: false where the leaders and their people are named right over the fields, from a tablet's width up. */
  headed?: boolean;
  /**
   * With `layout="library"` and one colony in `state`: the chosen leader the
   * replay does not hold, and the place (0 or 1) they were chosen for. That
   * place says so, and the one colony keeps the other place and its colours.
   */
  absent?: { place: number; name: string };
  /**
   * How the run's own scenario counts time: its unit ("year", "years") and
   * where it starts (`runClock`). Without a unit the fields say the bare time.
   * Left out where the run's scenario is unknown: the colonies then count from
   * the page's scenario's start.
   */
  clock?: RunClock;
  /** Each colony links to itself in Visualization. A run of 3 or more leaders cannot open Visualization on one of them, so it has no such link. */
  vizLinks?: boolean;
}) {
  const scenario = useScenarioContext();
  const navigate = useDashboardNavigation();
  const gridId = useId();
  const phone = useMediaQuery('(width < 600px)');
  const snapshotMap = useVizSnapshots(state);
  const { actorIds } = state;
  const startTime = colonyStartTime(startingColony?.time, clock, scenario.setup?.defaultStartTime);
  const start = useMemo(
    () => startingColony ? startingColonySnapshot(startingColony) : undefined,
    [startingColony],
  );

  // The colonies' turns up to the one on screen, the same lists until the run or the turn changes.
  const [first, second] = [snapshotMap[actorIds[0]], snapshotMap[actorIds[1]]];
  const colonies = Math.min(actorIds.length, 2);
  const histories = useMemo(() => [first, second].slice(0, colonies).map((recorded, index) => {
    const history = colonyHistory(recorded ?? [], turn, start);
    return crowd?.[index] ? history.map(crowd[index].marked) : history;
  }), [first, second, colonies, turn, start, crowd]);
  const gaps = useMemo(() => [
    aliveOnlyHere(histories[0]?.at(-1), histories[1]?.at(-1)), aliveOnlyHere(histories[1]?.at(-1), histories[0]?.at(-1)),
  ], [histories]);
  // The key says it where any turn of the run has one: it stays as it is from turn to turn.
  const anyGap = useMemo(() => (first ?? []).some(one => {
    const other = second?.find(candidate => candidate.turn === one.turn);
    return aliveOnlyHere(one, other).size > 0 || aliveOnlyHere(other, one).size > 0;
  }), [first, second]);

  // On Watch each leader's name, on its tab and over its colony, opens the leader's card. The cards are kept
  // here, over the columns, so one stays open while the run plays and each turn draws its columns again.
  const onWatch = !layout || layout === 'result' && onLeader !== undefined;
  const leaderCards = useLeaderCards(onWatch ? actorIds.slice(0, colonies).map((id, index) => ({
    key: String(index), leader: state.actors[id]?.leader, name: state.actors[id]?.leader?.name ?? id, color: PAIR_SIDES[index].color,
  })) : []);

  // One leader alone shows once its roster has arrived; a pair stands from its starting colony on.
  if (!stage && actorIds.length !== 2 && !actorIds.some(id => (snapshotMap[id]?.length ?? 0) > 0)) return null;

  const newest = Math.max(...actorIds.map(id => latestTurn(snapshotMap[id])));
  const chooseViz = (event: MouseEvent<HTMLAnchorElement>, index: number) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onSelectPlace?.(index);
    navigate('viz');
  };

  return (
    <div className={styles.pair} data-watch-place={layout === 'report' || layout === 'result' || layout === 'library' && !onSelectPlace ? undefined : place + 1} data-layout={layout} data-final={final}
      data-stage={stage ? '' : undefined} data-unheaded={headed ? undefined : ''} data-colonies={stage || layout === 'result' ? actorIds.length : undefined} data-run-gets-screen={phone && runGetsScreen || undefined} data-testid="watch-grid">
      {onSelectPlace && <OneRowScroller label="leaders" role="tablist" ariaLabel="Shown colony" className={styles.placeSwitch} rowClassName={styles.placeRow}>
        {actorIds.map((id, index) => {
          const leader = state.actors[id]?.leader;
          const select = () => onSelectPlace(index);
          const card = onWatch && index < colonies ? leaderCards.nameProps(String(index), 'tab', 'shared', select) : null;
          return <button key={id} type="button" role="tab" id={`${gridId}-tab-${index}`} className={styles.placeKey}
            aria-controls={`${gridId}-panel-${index}`} aria-selected={place === index}
            {...(card ?? { onClick: select })}
            tabIndex={place === index ? 0 : -1}
            onKeyDown={event => {
              // The arrow keys move between the tabs; Up, Down and the page keys scroll an open leader's card.
              if (card && !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) card.onKeyDown(event);
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
              onSelectPlace(next);
              document.getElementById(`${gridId}-tab-${next}`)?.focus();
            }}>
            <span className={styles.placeFigure} data-type-role="label">{(slots?.[index] ?? index) + 1}</span>{' '}
            <span data-type-role="leader-name"><AiWritten authored={leader?.aiAuthorship?.fields.includes('name') === true}>{leader?.name ?? id}</AiWritten></span>
          </button>;
        })}
      </OneRowScroller>}
      {stage && <div className={styles.heading}>{stage.heading}</div>}
      {PAIR_SIDES.map(({ side, color }, at) => {
        if (absent?.place === at) {
          return <div key="absent" className={styles.column} data-place={at + 1} data-colony-absent>
            <p className={styles.colonyHead}><span data-type-role="leader-name">{absent.name}</span></p>
            <p className={styles.colonyFacts} data-type-role="quiet">{COLONY_NOT_IN_REPLAY}</p>
          </div>;
        }
        // A colony stands at its own place on screen; its place in the run's lists counts only the colonies there are.
        const index = absent && absent.place < at ? at - 1 : at;
        const id = actorIds[index];
        if (!id) return null;
        const snaps = histories[index];
        const candidate = snaps.at(-1);
        const finishedTurn = state.actors[id]?.events.some(event => event.type === 'turn_done' && event.turn === turn);
        const failed = (!candidate || candidate.turn === 0 && turn !== undefined && turn > 0) &&
          Boolean(finishedTurn || state.isComplete);
        const shown = failed ? undefined : candidate;
        const leader = state.actors[id]?.leader ?? null;
        const name = leader?.name ?? id;
        const alive = shown?.cells.filter(cell => cell.alive) ?? [];
        const bands = start && startingColony && shown === (crowd?.[index]?.marked(start) ?? start)
          ? startingColony.rosterDepartments.length : new Set(alive.map(cell => cell.department)).size;
        const people = alive.length;
        const figures = `${people} ${people === 1 ? 'person' : 'people'} in ${bands} ${bands === 1 ? 'department' : 'departments'}`;
        const named = <AiWritten authored={leader?.aiAuthorship?.fields.includes('name') === true}>{name}</AiWritten>;
        // The colony's own time in the run's unit, "Year 2035", kept short so the head stays one line.
        // A scenario that counts its time by the turn says the turn alone.
        const when = shown && shown.turn > 0 ? turnTime(shown.turn, shown.time, clock?.unit) : undefined;
        // A colony that could not be drawn keeps its full head and no tall field, so its line and Try again
        // stand under the head (#581).
        const mapGetsScreen = phone && runGetsScreen && shown !== undefined;
        // On the stage the turn's heading says the turn: a colony says its own only where it lags.
        const ownTurn = !stage || shown?.turn !== turn;
        const header = layout === 'result' ? (
          <div className={styles.resultHead} data-colony-head>
            <SideMark side={at === 0 ? 0 : 1} />
            {onLeader ? <button type="button" className={styles.resultName} data-type-role="leader-name"
              {...leaderCards.nameProps(String(index), 'head', 'own', () => onLeader(id))}>{named}</button>
              : <span className={styles.resultName} data-type-role="leader-name">{named}</span>}
            <span className={styles.resultPeople}>
              <span className={styles.resultPeopleWhole}>{peopleWords(shown && people, changes?.[index]?.born ?? 0, changes?.[index]?.died ?? 0)}</span>
              {/* A phone's half has room for the living and the dead. */}
              <span className={styles.resultPeopleShort} aria-hidden="true">{peopleWords(shown && people, 0, changes?.[index]?.died ?? 0)}</span>
            </span>
          </div>
        ) : layout === 'library' ? (<>
          <p className={styles.colonyHead} data-colony-head>
            <span data-type-role="leader-name">{named}</span>
            {shown && <span data-type-role="quiet">{` · ${people} of ${shown.cells.length} alive`}</span>}
          </p>
          {shown && <p className={styles.colonyFacts} data-type-role="quiet" data-colony-facts>
            {leader?.archetype && <><AiWritten authored={leader.aiAuthorship?.fields.includes('archetype') === true}>{leader.archetype}</AiWritten>{' · '}</>}
            {/* No-break spaces hold "Turn 6", "Year 2075", "40 years in" and "5 departments" together where the line wraps. */}
            {[`Turn\u00a0${shown.turn}`, shown.turn === 0 ? undefined : libraryTime(shown.turn, shown.time, clock)].filter(Boolean).join(' · ')}
            {` · ${bands}\u00a0${bands === 1 ? 'department' : 'departments'}`}
          </p>}
        </>) : mapGetsScreen ? (
          <div className={styles.panelHead}>
            <span data-type-role="quiet">{figures}</span>
          </div>
        ) : (<>
          <div className={styles.panelHead}>
            <span data-type-role="label">{(slots?.[index] ?? index) + 1}</span>
            {onLeader ? <button type="button" className={styles.leaderKey} data-type-role="leader-name"
              {...(onWatch ? leaderCards.nameProps(String(index), 'head', 'own', () => onLeader(id)) : { onClick: () => onLeader(id) })}>{named}</button>
              : onWatch ? <span className={styles.leaderName} data-type-role="leader-name" tabIndex={0}
                {...leaderCards.nameProps(String(index), 'head', 'card')}>{named}</span>
                : <span data-type-role="leader-name">{named}</span>}
            {/* A colony that lags says its own turn in the archetype's place. */}
            {leader?.archetype && !(stage && shown && ownTurn) && <AiWritten authored={leader.aiAuthorship?.fields.includes('archetype') === true}>
              <span className={styles.archetype} data-type-role={stage ? 'quiet' : 'label'} title={leader.archetype}>{leader.archetype}</span>
            </AiWritten>}
            {shown && ownTurn && <span data-type-role="label">{shown.turn === 0 ? 'Turn 0' : [`T${shown.turn}`, when].filter(Boolean).join(' · ')}</span>}
            {shown && <span className={styles.people} data-type-role="quiet">{figures}</span>}
          </div>
          {stage && !phone && stage.crises[index]}
        </>);
        const href = createDashboardTabHref(createWatchPlaceHref(window.location.href, index), 'viz');
        return (
          <div key={stage ? `${id}:${turn}` : id} className={styles.column} data-place={at + 1} data-failed={failed || undefined}
            id={`${gridId}-panel-${index}`} role={phone && onSelectPlace ? 'tabpanel' : undefined}
            aria-labelledby={phone && onSelectPlace ? `${gridId}-tab-${index}` : undefined}>
            <div className={styles.panel} data-testid="watch-grid-panel" data-place={at + 1}
              data-map-gets-screen={mapGetsScreen || undefined}>
              <LivingSwarmGrid
                snapshot={shown}
                paused={paused || !fieldOf && shown?.turn === 0}
                enterMotion={motion}
                turnHoldMs={turnHoldMs}
                previousSnapshot={snaps.at(-2)}
                snapshotHistory={snaps}
                actorName={shown ? `${name}'s colony at turn ${shown.turn}: ${figures}. Morale ${Math.round(shown.morale * 100)}%.` : `${name}'s colony, waiting for its roster.`}
                header={header}
                nameLabels="featured"
                maxAlwaysOnNames={3}
                actorArchetype={leader?.archetype ?? ''}
                leaderUnit={leader?.unit ?? ''}
                sideColor={color}
                side={side}
                divergedIds={fieldOf && gaps[index]}
                lostIds={fieldOf && gaps[1 - index]}
                run={fieldOf?.(index)}
                mode="living"
                leaderHexaco={hexacoOf(leader)}
                startTime={startTime}
              />
            </div>
            {stage?.figures[index]}
            <div className={styles.below}>
              {stage?.decisions[index]}
              {shown && !start && final !== true && layout !== 'result' && shown.turn === snapshotMap[id]?.[0]?.turn && <p data-type-role="quiet">The starting colony was not recorded.</p>}
              {/* On the stage the run line over it says both. */}
              {(!stage || phone) && layout !== 'result' && shown && shown.turn < newest && shown.turn > 0 && <p data-type-role="quiet">
                Turn {shown.turn} on screen. Turn {newest} is the newest.
              </p>}
              {!shown && (failed ? <p className={styles.failed} data-type-role="quiet">
                <BrokenLinkMark /><span>This colony could not be drawn.</span>
              </p>
                : <p data-type-role="quiet">The colony shows when turn 1 arrives.</p>)}
              {!layout && (vizLinks || failed && onRetry) && <OneRowScroller label="colony actions" className={styles.actions} rowClassName={styles.panelActions}>
                {failed && onRetry && <button type="button" onClick={onRetry}>Try again</button>}
                {vizLinks && <a href={href} title="See this colony in Viz" onClick={event => chooseViz(event, index)}>
                  <svg className={styles.vizGlyph} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path d="M11 2h5v5M16 2l-6 6M7 16H2v-5M2 16l6-6" /></svg>
                  <span className={styles.vizWords}>See this colony in Viz</span>
                </a>}
              </OneRowScroller>}
            </div>
          </div>
        );
      })}
      {layout === 'result' ? <ResultKey className={styles.legend} gap={anyGap} /> : fieldOf ? <TileKey className={styles.legend} gap={anyGap} lost={anyGap} rejected={anyRejected} higher={colonies > 1 && stage !== undefined}
        featured={histories.some(history => history.at(-1)?.cells.some(cell => cell.alive && cell.featured))} /> : <p className={styles.legend} data-type-role="quiet">
        <span><span aria-hidden="true">▦</span> Department</span>
        <span><span aria-hidden="true">○</span> Person</span>
        <span><span aria-hidden="true">◎</span> Featured person</span>
      </p>}
      {stage && <div className={styles.traceSlot}>{stage.trace}</div>}
      {leaderCards.cards}
    </div>
  );
}
