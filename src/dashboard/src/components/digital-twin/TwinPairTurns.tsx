/**
 * The turns of a twin's two runs side by side on a wide screen: the run with
 * the change at the left, the run without it at the right, turn against turn.
 * The run line's turn on screen moves both.
 *
 * @module paracosm/dashboard/digital-twin/TwinPairTurns
 */
import type { Folds } from './TwinFold';
import { TwinTurnBlock } from './TwinTurnBlock';
import styles from './TwinRunView.module.scss';
import type { TwinFigure } from './twinFigures';
import { SIDES, SIDE_NAMES, type Side } from './twinPair';
import type { TwinTurn } from './twinTurns';

/** One of the two runs, as its column reads it. */
export interface TwinColumn {
  turns: readonly TwinTurn[];
  figures: readonly TwinFigure[];
  /** The run goes on no more. */
  ended: boolean;
}

/** The other run's folds, by names of their own: each block opens by itself. */
const foldsBeside = (folds: Folds): Folds => ({
  isOpen: (name, byItself) => folds.isOpen(`beside:${name}`, byItself),
  toggle: (name, byItself) => folds.toggle(`beside:${name}`, byItself),
});

const which = (side: Side): string => SIDE_NAMES[side].toLowerCase();

/**
 * One row for each turn either run has, up to the run line's turn (`upTo`);
 * with none, at the Result, every row. A run that has no turn of a row says
 * so in its place. `mine` names the run on screen: its folds are the page's
 * own, and the other run's open by themselves.
 */
export function TwinPairTurns({ columns, mine, upTo, newest, unit, folds }: {
  columns: Readonly<Record<Side, TwinColumn>>;
  /** Which of the two is the run on screen. */
  mine: Side;
  /** The run line's turn on screen; undefined at the Result, where every turn shows. */
  upTo: number | undefined;
  /** The newest turn of the run on screen. */
  newest: number | null;
  /** The world's word for one step of its time. */
  unit?: string;
  folds: Folds;
}) {
  const all = new Set(SIDES.flatMap((side) => columns[side].turns.map(({ turn }) => turn)));
  const rows = [...all].filter((turn) => upTo === undefined || turn <= upTo).sort((a, b) => a - b);
  const besideFolds = foldsBeside(folds);
  return (
    <section className={styles.pairTurns} aria-labelledby="twin-pair-turns" data-testid="twin-pair-turns">
      <h2 id="twin-pair-turns" data-type-role="section-heading">The two runs, turn by turn</h2>
      {rows.map((turn) => (
        <div key={turn} className={styles.pairRow} data-pair-row={turn}>
          {SIDES.map((side) => {
            const { turns, figures, ended } = columns[side];
            const data = turns.find((one) => one.turn === turn);
            return data
              ? <TwinTurnBlock key={side} data={data} figures={figures} unit={unit} latest={upTo !== undefined && turn === newest}
                  onScreen={turn === upTo} ended={ended} folds={side === mine ? folds : besideFolds} which={which(side)} beside={side !== mine} />
              : <p key={side} data-type-role="quiet">{`The run ${side === 'with' ? 'with the change' : 'with no change'} has no turn ${turn}.`}</p>;
          })}
        </div>
      ))}
    </section>
  );
}
