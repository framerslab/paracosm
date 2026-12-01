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
import { useMemo } from 'react';
import { useScenarioContext } from '../../App';
import type { RunFacts } from '../../hooks/useSSE';
import type { GameState, LeaderInfo } from '../../hooks/useGameState';
import { AiWritten } from '../shared/AiWritten';
import { OneRowScroller } from '../shared/OneRowScroller';
import { CohortSwarmGrid } from '../viz/CohortSwarmGrid';
import { DEFAULT_GRID_SETTINGS } from '../viz/grid/GridSettingsDrawer';
import { LivingSwarmGrid } from '../viz/grid/LivingSwarmGrid';
import { toTurnSnapshot, useVizSnapshots } from '../viz/useVizSnapshots';
import { alignToNewest } from './watch-grid.helpers';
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

export function WatchGridPanels({ state, place = 0, onSelectPlace, turn, paused, startingColony }: {
  state: GameState;
  place?: number;
  turn?: number;
  paused?: boolean;
  startingColony?: RunFacts['startingColony'];
  onSelectPlace?: (place: number) => void;
}) {
  const scenario = useScenarioContext();
  const snapshotMap = useVizSnapshots(state);
  const { actorIds } = state;
  const cohort = useMemo(() => alignToNewest(actorIds, snapshotMap), [actorIds, snapshotMap]);
  const startTime = startingColony?.time ?? scenario.setup?.defaultStartTime;
  const start = useMemo(
    () => startingColony ? toTurnSnapshot(startingColony.agents, startingColony, startingColony.metrics) : undefined,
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

  const histories = actorIds.map(id => {
    const recorded = (snapshotMap[id] ?? []).filter(snapshot => turn === undefined || snapshot.turn <= turn);
    return start ? [start, ...recorded] : recorded;
  });
  const shown = histories.map(snaps => snaps.at(-1));

  return (
    <div className={styles.pair} data-watch-place={place + 1} data-testid="watch-grid">
      {onSelectPlace && <OneRowScroller label="leaders" role="group" ariaLabel="Shown colony" className={styles.placeSwitch}>
        {actorIds.map((id, index) => <button key={id} type="button" className={styles.placeKey}
          aria-pressed={place === index} onClick={() => onSelectPlace(index)}>
          <span className={styles.placeFigure}>{index + 1}</span>{' '}
          <AiWritten authored={state.actors[id]?.leader?.aiAuthorship?.fields.includes('name') === true}>{id}</AiWritten>
        </button>)}
      </OneRowScroller>}
      {PAIR_SIDES.map(({ side, color }, index) => {
        const id = actorIds[index];
        if (!id) return null;
        const snaps = histories[index];
        const leader = state.actors[id]?.leader ?? null;
        const name = leader?.name ?? id;
        const isStarting = Boolean(start && shown[index] === start);
        const bands = startingColony?.rosterDepartments.length ?? 0;
        const people = start?.population ?? 0;
        const figures = `${people} ${people === 1 ? 'person' : 'people'} in ${bands} ${bands === 1 ? 'department' : 'departments'}`;
        const morale = Math.round((start?.morale ?? 0) * 100);
        const header = isStarting ? (
          <p>
            <span data-type-role="leader-name"><AiWritten authored={leader?.aiAuthorship?.fields.includes('name') === true}>{name}</AiWritten></span>
            {' · '}<span data-type-role="label">Turn 0</span>
            {' · '}<span data-type-role="quiet">{figures}</span>
          </p>
        ) : undefined;
        const behind = (turn ?? shown[1 - index]?.turn ?? 0) - (shown[index]?.turn ?? 0);
        return (
          <div key={id} className={styles.panel} data-testid="watch-grid-panel" data-place={index + 1}>
            <LivingSwarmGrid
              snapshot={shown[index]}
              paused={paused || isStarting}
              previousSnapshot={snaps[snaps.length - 2]}
              snapshotHistory={snaps}
              actorName={isStarting ? `${name}'s colony at turn 0: ${figures}. Morale ${morale}%.` : name}
              header={header}
              nameLabels={isStarting && people <= 40 ? 'featured' : undefined}
              actorArchetype={leader?.archetype ?? ''}
              leaderUnit={leader?.unit ?? ''}
              sideColor={color}
              side={side}
              lagTurns={behind > 0 ? behind : 0}
              mode="living"
              leaderHexaco={hexacoOf(leader)}
              startTime={startTime}
            />
          </div>
        );
      })}
    </div>
  );
}
