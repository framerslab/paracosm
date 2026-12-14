/**
 * The four figures under a colony's field on Watch: the first four the run's
 * scenario names, each with its change since the turn before and the mark of
 * the higher of the two leaders. Every figure, with its history, stands in the
 * full table under the fields (PairFigures.tsx).
 *
 * @module paracosm/dashboard/sim/StageFigures
 */
import { useState } from 'react';
import { figureChange, figureSent, type PairFigureRow } from './pair-figures';
import { FigureNumber, HigherMark } from './PairFigures';
import styles from './WatchGridPanels.module.scss';

/** How many figures stand under a field. */
export const ON_STAGE = 4;

/** A change as an arrow and its amount, which a screen reader hears as "down 15.25 points". */
function ChangeWords({ change }: { change: string }) {
  const [, way, amount] = /^(up|down) (.+)$/.exec(change) ?? [];
  if (!way) return <>{change}</>;
  return <><span aria-hidden="true">{way === 'up' ? '↑' : '↓'} </span><span className="sr-only">{way} </span>{amount}</>;
}

export function StageFigures({ rows, place, name, turn, count, paused }: {
  rows: readonly PairFigureRow[];
  place: 0 | 1;
  name: string;
  turn: number;
  /** The turn comes by playback: each figure counts from its value at the turn before. Read once. */
  count: boolean;
  paused: boolean;
}) {
  const [counting] = useState(count);
  const [entered] = useState(() => performance.now());
  // A pause ends the count for good, as it does in the full table.
  const [stilled, setStilled] = useState(paused);
  if (paused && !stilled) setStilled(true);
  if (rows.length === 0) return null;
  return (
    <dl className={styles.stageFigures} aria-label={`${name}, turn ${turn}, in ${Math.min(rows.length, ON_STAGE)} figures`} data-testid="watch-stage-figures">
      {rows.slice(0, ON_STAGE).map(({ metric, label, sides, higher }) => {
        const reading = sides[place];
        const change = figureChange(reading, metric, turn);
        return (
          <div key={metric.id} data-stage-figure={metric.id}>
            <dt data-type-role="quiet">{label}</dt>
            <dd>
              {reading.loading ? <span className={styles.figureWaits} aria-label="Loading figure" />
                : <FigureNumber reading={reading} metric={metric} count={counting && !stilled} turn={turn} entered={entered} unitClassName={styles.figureUnit} />}
              {higher === place && <HigherMark />}
            </dd>
            <dd data-type-role="quiet">{change ? <ChangeWords change={change} /> : figureSent(reading) ? '' : 'not sent'}</dd>
          </div>
        );
      })}
    </dl>
  );
}
