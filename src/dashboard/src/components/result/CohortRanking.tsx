/**
 * The judge's ranking of a run of three leaders or more: each leader's rank,
 * its four scores out of 10 and why it stands there. The first five show, and
 * a key at the head shows the rest.
 *
 * @module paracosm/dashboard/result/CohortRanking
 */
import { useId, useState, type CSSProperties } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { RANKED_ON, type RankedLeader } from './cohort';
import { scoreWords } from './JudgeScores';
import styles from './CohortRanking.module.scss';

/** How many show before the key is pressed. */
const FIRST = 5;

export function CohortRanking({ ranking, authored = [] }: {
  ranking: readonly RankedLeader[];
  /** Whether a model wrote each leader's name, by their place in the run. */
  authored?: readonly boolean[];
}) {
  const [all, setAll] = useState(false);
  const tableId = useId();
  if (ranking.length === 0) return null;
  const shown = all ? ranking : ranking.slice(0, FIRST);
  return (
    <div className={styles.ranking} data-testid="cohort-ranking">
      <div className={styles.head}>
        <h2 className={styles.title}>The judge’s ranking, each score out of 10</h2>
        {ranking.length > FIRST && <button type="button" className={styles.allKey} aria-expanded={all} aria-controls={tableId} onClick={() => setAll(!all)}>
          {all ? `Show the first ${FIRST}` : `Show all ${ranking.length}`}
        </button>}
      </div>
      <table role="table" id={tableId} className={styles.table}>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">Rank</th>
            <th scope="col" role="columnheader">Leader</th>
            {RANKED_ON.map(([id, label]) => <th key={id} scope="col" role="columnheader" className={styles.score}>{label}</th>)}
            <th scope="col" role="columnheader">Why</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {shown.map(one => (
            <tr role="row" key={`${one.rank}:${one.place}:${one.name}`}>
              <td role="cell" className={styles.rank}>{one.rank}</td>
              <th scope="row" role="rowheader" className={styles.name}><AiWritten authored={authored[one.place] === true}>{one.name}</AiWritten></th>
              {RANKED_ON.map(([id, label], i) => (
                <td key={id} role="cell" className={styles.score} data-score={label}>
                  <span>{scoreWords(one.scores[i])}</span>
                  <i style={{ '--score': (one.scores[i] ?? 0) / 10 } as CSSProperties} aria-hidden="true" />
                </td>
              ))}
              <td role="cell" className={styles.why}><AiWritten authored={one.why !== ''}>{one.why}</AiWritten></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
