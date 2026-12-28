/**
 * "Who do you think will win?": the one optional question of a pair, over
 * Start, with the two leaders' names as its two keys.
 *
 * A press picks a leader, a press on the other moves the pick, and a second
 * press on the same one clears it. The pick is kept in this browser tab by
 * the leader's place (runPick.ts); no request carries it, and the run is the
 * same with or without it. Watch says at that run's verdict whether the judge
 * chose the same leader. From the press of Start the pick stands as it is, so
 * the run takes the one it was started with. The two keys share one row with
 * the question.
 *
 * @module paracosm/dashboard/quickstart/first-screen/WinnerPick
 */
import { useId, useState } from 'react';
import { sendEvent } from '../../../analytics/send';
import { readPendingPick, writePendingPick, type PickSide } from './runPick';
import { CLEAR_PICK, WHO_WINS } from './words';
import styles from './WinnerPick.module.scss';

const SIDES: readonly PickSide[] = ['A', 'B'];

/** What the question needs of the pair it asks about. */
export interface WinnerPickProps {
  /** The scenario on screen: the pick stands for its next pair alone. */
  scenarioId: string;
  /** The two leaders' names, by place, as their cards show them. */
  names: readonly [string, string];
  /** Holds the row's room unseen, while the page cannot say whether a run can start. */
  waiting?: boolean;
  /** Start was pressed: the pick is held until the run opens or fails. */
  locked?: boolean;
}

/** The question and its two keys. Keyed by the scenario where it is drawn, so each scenario shows its own pick. */
export function WinnerPick({ scenarioId, names, waiting = false, locked = false }: WinnerPickProps) {
  const questionId = useId();
  const [picked, setPicked] = useState<PickSide | null>(() => readPendingPick(scenarioId));
  const press = (side: PickSide) => {
    const next = picked === side ? null : side;
    setPicked(next);
    writePendingPick(scenarioId, next);
    sendEvent('qs_pick', { pick: next === null ? 'cleared' : next === 'A' ? 'left' : 'right' });
  };
  return (
    <div className={waiting ? `${styles.pick} ${styles.room}` : styles.pick} role="group" aria-labelledby={questionId}
      data-testid={waiting ? undefined : 'winner-pick'} data-row={waiting ? undefined : 'who will win'}>
      <p id={questionId} className={styles.question}>{WHO_WINS}</p>
      <div className={styles.choice} data-row="the pair's names">
        {SIDES.map((side, index) => (
          <button key={side} type="button" className={styles.key} translate="no" aria-pressed={picked === side} disabled={locked}
            title={picked === side && !locked ? CLEAR_PICK : undefined} onClick={() => press(side)}>{names[index]}</button>
        ))}
      </div>
    </div>
  );
}
