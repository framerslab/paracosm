/**
 * Where every leader of a run of three or more stands on each of its figures:
 * a line from the lowest of them to the highest, with the leaders heaped along
 * it, the middle one marked and the two the page follows under it. As the run
 * plays, the heaps are those of the turn on screen.
 *
 * @module paracosm/dashboard/result/LeaderSpread
 */
import type { CSSProperties, ReactNode } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { columnsOf, standingAt, type Cohort, type CohortFigure } from './cohort';
import { figureTitle, listed, valueWords, type ResultNouns } from './result-words';
import { SIDES } from './run-result';
import { SideMark } from './SideMark';
import styles from './LeaderSpread.module.scss';

/** The most leaders in a column that are drawn one square each; a taller column is a bar. */
const SQUARES = 4;

const nameOf = (figure: CohortFigure, nouns: ResultNouns): string => (figure.metric.id === 'population' ? figureTitle(figure, nouns) : figure.label);

/** The leaders a cell names: two at most, and the first alone where there are more. */
const named = (places: readonly number[]): readonly number[] => places.slice(0, places.length > 2 ? 1 : 2);

/** "Leader 6", "Leader 6 and Leader 9", "Leader 6 and 4 more". */
function whoWords(places: readonly number[], names: readonly string[]): string {
  if (places.length === 0) return 'all level';
  const said = named(places).map(place => names[place]);
  return places.length <= 2 ? listed(said) : `${said[0]} and ${places.length - 1} more`;
}

export function LeaderSpread({ cohort, nouns, marked, at, children }: {
  cohort: Cohort;
  nouns: ResultNouns;
  /** The places of the two leaders the page follows. */
  marked?: readonly [number, number];
  /** The turn on screen, by its place among the cohort's turns; the last when left out. */
  at?: number;
  /** What stands at the start of the row that says how to read the lines: the choice of the two. */
  children?: ReactNode;
}) {
  const rows = cohort.figures.flatMap(figure => {
    const standing = standingAt(figure, at);
    return standing ? [{ figure, standing, ...columnsOf(standing) }] : [];
  });
  if (rows.length === 0) return null;
  const tallest = Math.max(...rows.flatMap(row => row.columns.map(column => column.length)));
  const squares = tallest <= SQUARES;

  return (
    <div className={styles.spread} data-testid="leader-spread">
      <div className={styles.over}>
        {children}
        <p className={styles.key}>
          <span><i className={styles.keySquare} aria-hidden="true" />{squares ? 'One square is one leader,' : 'The taller, the more leaders,'}</span>
          <span><i className={styles.keyMiddle} aria-hidden="true" />the middle one.</span>
        </p>
      </div>
      <table role="table" className={styles.table}>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader"><span className="sr-only">Figure</span></th>
            <th scope="col" role="columnheader" className={styles.low}>Lowest</th>
            <th scope="col" role="columnheader"><span className="sr-only">Where the leaders stand</span></th>
            <th scope="col" role="columnheader">Highest</th>
            <th scope="col" role="columnheader">Middle</th>
            <th scope="col" role="columnheader">Best</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map(({ figure, standing, columns, centre }) => {
            const { metric } = figure;
            const most = Math.max(...columns.map(column => column.length));
            return (
              <tr role="row" key={metric.id} data-figure={metric.id}>
                <th scope="row" role="rowheader" className={styles.name}>{nameOf(figure, nouns)}</th>
                <td role="cell" className={styles.low}>{valueWords(standing.low, metric)}</td>
                <td role="cell" className={styles.where}>
                  <div className={styles.line} aria-hidden="true" style={{ '--columns': columns.length } as CSSProperties}>
                    {columns.map((places, column) => (
                      <span key={column} className={styles.column} title={places.length > 0 ? `${places.length === 1 ? '1 leader' : `${places.length} leaders`}: ${whoWords(places, cohort.names)}` : undefined}>
                        {squares ? places.map(place => <i key={place} className={styles.square} />)
                          : <i className={styles.bar} data-none={places.length === 0 || undefined} style={{ '--share': places.length / most } as CSSProperties} />}
                      </span>
                    ))}
                    <i className={styles.middle} style={{ left: `${centre(standing.middle)}%` }} />
                    {marked && SIDES.map(side => {
                      const [value, other] = [standing.values[marked[side]], standing.values[marked[1 - side]]];
                      return value !== undefined && <span key={side} className={styles.mark} style={{ left: `${centre(value)}%` }}
                        data-beside={other !== undefined && centre(other) === centre(value) ? side : undefined}><SideMark side={side} /></span>;
                    })}
                  </div>
                  {marked && <span className="sr-only">
                    {SIDES.flatMap(side => {
                      const value = standing.values[marked[side]];
                      return value === undefined ? [] : [`${cohort.names[marked[side]]} ${valueWords(value, metric)}`];
                    }).join(', ')}
                  </span>}
                </td>
                <td role="cell" className={styles.high}>{valueWords(standing.high, metric)}</td>
                <td role="cell" className={styles.halfway}>{valueWords(standing.middle, metric)}</td>
                <td role="cell" className={styles.best}>
                  <AiWritten authored={named(standing.best).some(place => cohort.authored[place])}>{whoWords(standing.best, cohort.names)}</AiWritten>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
