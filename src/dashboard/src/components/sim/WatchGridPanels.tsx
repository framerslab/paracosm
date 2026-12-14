/**
 * The living grid on the Sim tab: each leader's own colony, drawn from the
 * run's latest roster, above the turn rows.
 *
 * Before a run the Run tab draws the colony once, since every leader starts
 * from the same people. Once the run sends its first roster the colonies
 * are each leader's own, and this is where they show:
 *
 * - A pair: two panels, the first leader's in the grid's amber (`--vis`)
 *   and the second's in its teal (`--eng`), side by side from a tablet up
 *   and stacked on a phone.
 * - 3 to 300 leaders: the track of one compact panel a leader, which mounts
 *   a panel's grid when the panel first comes into view.
 *
 * Each panel is the Viz tab's own grid, playing in its LIVING mode on the
 * selected recorded turn for a pair, with the figures strip over it. The
 * Viz tab keeps the modes, the turn scrubber, the search and the forge
 * flares. Under reduced motion the grid itself draws each turn as one still
 * frame. The pair uses the recorded starting colony until each leader's
 * own first snapshot arrives.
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
import { OneRowScroller } from '../shared/OneRowScroller';
import { CohortSwarmGrid } from '../viz/CohortSwarmGrid';
import { DEFAULT_GRID_SETTINGS } from '../viz/grid/GridSettingsDrawer';
import { LivingSwarmGrid } from '../viz/grid/LivingSwarmGrid';
import { startingColonySnapshot, useVizSnapshots } from '../viz/useVizSnapshots';
import { alignToNewest, colonyHistory, latestTurn } from './watch-grid.helpers';
import styles from './WatchGridPanels.module.scss';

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

export function WatchGridPanels({
  state, place = 0, onSelectPlace, turn, paused, startingColony, final,
  onLeader, onRetry, heading, decisions, layout, motion = false, runGetsScreen = false, turnHoldMs,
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
  heading?: ReactNode;
  decisions?: readonly ReactNode[];
  layout?: 'report';
}) {
  const scenario = useScenarioContext();
  const navigate = useDashboardNavigation();
  const gridId = useId();
  const phone = useMediaQuery('(width < 600px)');
  const snapshotMap = useVizSnapshots(state);
  const { actorIds } = state;
  const cohort = useMemo(() => alignToNewest(actorIds, snapshotMap), [actorIds, snapshotMap]);
  const startTime = startingColony?.time ?? scenario.setup?.defaultStartTime;
  const start = useMemo(
    () => startingColony ? startingColonySnapshot(startingColony) : undefined,
    [startingColony],
  );

  // Nothing until a roster has arrived.
  if (actorIds.length !== 2 && !actorIds.some(id => (snapshotMap[id]?.length ?? 0) > 0)) return null;

  if (actorIds.length >= 3) {
    return (
      <div className={styles.track} data-testid="watch-grid-track">
        <CohortSwarmGrid
          state={state}
          snapshotMap={cohort.aligned}
          currentTurn={cohort.newest}
          gridMode="living"
          palette={0}
          gridSettings={DEFAULT_GRID_SETTINGS}
          searchQuery=""
          chronicleFilter="all"
          chronicleHover={null}
          startTime={startTime}
        />
      </div>
    );
  }

  const histories = actorIds.map(id => colonyHistory(snapshotMap[id] ?? [], turn, start));
  const newest = Math.max(...actorIds.map(id => latestTurn(snapshotMap[id])));
  const chooseViz = (event: MouseEvent<HTMLAnchorElement>, index: number) => {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onSelectPlace?.(index);
    navigate('viz');
  };

  return (
    <div className={styles.pair} data-watch-place={layout === 'report' ? undefined : place + 1} data-layout={layout} data-final={final}
      data-run-gets-screen={phone && runGetsScreen || undefined} data-testid="watch-grid">
      {onSelectPlace && <OneRowScroller label="leaders" role="tablist" ariaLabel="Shown colony" className={styles.placeSwitch} rowClassName={styles.placeRow}>
        {actorIds.map((id, index) => {
          const leader = state.actors[id]?.leader;
          return <button key={id} type="button" role="tab" id={`${gridId}-tab-${index}`} className={styles.placeKey}
            aria-controls={`${gridId}-panel-${index}`} aria-selected={place === index}
            tabIndex={place === index ? 0 : -1} onClick={() => onSelectPlace(index)}
            onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
              event.preventDefault();
              const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
              onSelectPlace(next);
              document.getElementById(`${gridId}-tab-${next}`)?.focus();
            }}>
            <span className={styles.placeFigure} data-type-role="label">{index + 1}</span>{' '}
            <span data-type-role="leader-name"><AiWritten authored={leader?.aiAuthorship?.fields.includes('name') === true}>{leader?.name ?? id}</AiWritten></span>
          </button>;
        })}
      </OneRowScroller>}
      {heading && <div className={styles.heading}>{heading}</div>}
      {PAIR_SIDES.map(({ side, color }, index) => {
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
        const bands = shown === start && startingColony
          ? startingColony.rosterDepartments.length : new Set(alive.map(cell => cell.department)).size;
        const people = alive.length;
        const figures = `${people} ${people === 1 ? 'person' : 'people'} in ${bands} ${bands === 1 ? 'department' : 'departments'}`;
        const named = <AiWritten authored={leader?.aiAuthorship?.fields.includes('name') === true}>{name}</AiWritten>;
        const year = shown && startTime !== undefined ? ` · Year ${shown.time - startTime}` : '';
        // A colony that could not be drawn keeps its full head and no tall field, so its line and Try again
        // stand under the head (#581).
        const mapGetsScreen = phone && runGetsScreen && shown !== undefined;
        const header = mapGetsScreen ? (
          <div className={styles.panelHead}>
            <span data-type-role="quiet">{figures}</span>
          </div>
        ) : (
          <div className={styles.panelHead}>
            <span data-type-role="label">{index + 1}</span>
            {onLeader ? <button type="button" className={styles.leaderKey} data-type-role="leader-name"
              onClick={() => onLeader(id)}>{named}</button> : <span data-type-role="leader-name">{named}</span>}
            {leader?.archetype && <AiWritten authored={leader.aiAuthorship?.fields.includes('archetype') === true}>
              <span data-type-role="label">{leader.archetype}</span>
            </AiWritten>}
            {shown && <span data-type-role="label">{shown.turn === 0 ? 'Turn 0' : `T${shown.turn} · ${shown.time}${year}`}</span>}
            {shown && <span data-type-role="quiet">{figures}</span>}
          </div>
        );
        const href = createDashboardTabHref(createWatchPlaceHref(window.location.href, index), 'viz');
        return (
          <div key={id} className={styles.column} data-place={index + 1}
            id={`${gridId}-panel-${index}`} role={phone && onSelectPlace ? 'tabpanel' : undefined}
            aria-labelledby={phone && onSelectPlace ? `${gridId}-tab-${index}` : undefined}>
            <div className={styles.panel} data-testid="watch-grid-panel" data-place={index + 1}
              data-map-gets-screen={mapGetsScreen || undefined}>
              <LivingSwarmGrid
                snapshot={shown}
                paused={paused || shown?.turn === 0}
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
                mode="living"
                leaderHexaco={hexacoOf(leader)}
                startTime={startTime}
              />
            </div>
            {shown && !start && final !== true && shown === snapshotMap[id]?.[0] && <p data-type-role="quiet">The starting colony was not recorded.</p>}
            {shown && shown.turn < newest && shown.turn > 0 && <p data-type-role="quiet">
              Turn {shown.turn} on screen. Turn {newest} is the newest.
            </p>}
            {!shown && (failed ? <p className={styles.failed} data-type-role="quiet">
              <BrokenLinkMark /><span>This colony could not be drawn.</span>
            </p>
              : <p data-type-role="quiet">The colony shows when turn 1 arrives.</p>)}
            {decisions?.[index]}
            {layout !== 'report' && <OneRowScroller label="colony actions" rowClassName={styles.panelActions}>
              {failed && onRetry && <button type="button" onClick={onRetry}>Try again</button>}
              <a href={href} onClick={event => chooseViz(event, index)}>See this colony in Viz</a>
            </OneRowScroller>}
          </div>
        );
      })}
      <p className={styles.legend} data-type-role="quiet">
        <span><span aria-hidden="true">▦</span> Department</span>
        <span><span aria-hidden="true">○</span> Person</span>
        <span><span aria-hidden="true">◎</span> Featured person</span>
      </p>
    </div>
  );
}
