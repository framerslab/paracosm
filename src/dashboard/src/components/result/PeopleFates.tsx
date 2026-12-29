/**
 * What the gap between two leaders meant for people: whoever is alive under
 * one and dead under the other, one row a person, with the turn they died.
 * Under them, how many were born and died in each colony.
 *
 * @module paracosm/dashboard/result/PeopleFates
 */
import { useState } from 'react';
import { TalkWithLink } from '../chat/TalkWithLink';
import { AiWritten } from '../shared/AiWritten';
import { departmentName } from '../sim/trace';
import type { Fate } from './fates';
import { beganWith, figureNoun, peopleWords, type ResultNouns } from './result-words';
import { SIDES, lastTogether, type RunResult } from './run-result';
import { SideMark } from './SideMark';
import styles from './PeopleFates.module.scss';

/** How many people stand before the rest are asked for. */
const FIRST = 8;

/** The sentence over the list: how many lived under one leader and died under the other. `recorded` is false for a run that kept no roster of its people. */
export function fatesLine(fates: readonly Fate[], result: RunResult, nouns: ResultNouns, recorded = true): string {
  if (result.alone) return '';
  const start = result.startedWith === null ? '' : `${beganWith(result.startedWith, nouns)} `;
  if (!recorded) return `${start}The run did not record who they were.`;
  if (fates.length === 0) return `${start}Nobody who lived under one leader died under the other.`;
  // The leader more of them live under comes first.
  const only = SIDES.map(side => fates.filter(fate => fate.died[side] === null).length);
  const first = only[1] > only[0] ? 1 : 0;
  const [more, fewer] = [only[first], only[1 - first]];
  const who = `${more}${start ? ' of them' : ` ${more === 1 ? 'person' : 'people'}`} ${more === 1 ? 'is' : 'are'}`;
  return `${start}${who} alive under ${result.names[first]} and dead under ${result.names[1 - first]}${fewer > 0 ? `, ${fewer} the other way round` : ''}.`;
}

export function PeopleFates({ fates, recorded, result, nouns, authored, places }: {
  fates: readonly Fate[];
  /** The run kept both colonies' rosters. */
  recorded: boolean;
  result: RunResult;
  nouns: ResultNouns;
  authored: readonly [boolean, boolean];
  /** The leaders' places among the run's, from 0, for the links to its people. */
  places: readonly [number, number];
}) {
  const [all, setAll] = useState(false);
  const people = result.figures.find(figure => figure.metric.id === 'population');
  const behind = lastTogether(result);
  const sides = result.alone ? [0 as const] : SIDES;
  return (
    <div className={styles.people}>
      {!result.alone && <p>{fatesLine(fates, result, nouns, recorded)}</p>}
      {fates.length > 0 && <table role="table" className={styles.table}>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">{people ? 'Who' : 'Person'}</th>
            {SIDES.map(side => <th key={side} scope="col" role="columnheader"><SideMark side={side} /><AiWritten authored={authored[side]}>{result.names[side]}</AiWritten></th>)}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {(all ? fates : fates.slice(0, FIRST)).map(fate => (
            <tr role="row" key={fate.agentId}>
              <th scope="row" role="rowheader">
                <TalkWithLink agentId={fate.agentId} name={fate.name} colony={places[fate.died[0] === null ? 0 : 1]} from="reports" className={styles.name} />
                <span className={styles.role}>{[fate.role, departmentName(fate.department)].filter(Boolean).join(', ')}</span>
              </th>
              {SIDES.map(side => <td role="cell" key={side} data-died={fate.died[side] !== null || undefined}>
                {fate.died[side] === null ? 'Alive' : <><span className={styles.cross} aria-hidden="true">✕</span>Died, turn {fate.died[side]}</>}
              </td>)}
            </tr>
          ))}
        </tbody>
      </table>}
      {fates.length > FIRST && <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show the first ${FIRST}` : `Show all ${fates.length}`}</button>}
      <ul className={styles.counts}>
        {sides.map(side => <li key={side}>
          <SideMark side={side} /><span><AiWritten authored={authored[side]}>{result.names[side]}</AiWritten>: {peopleWords(result.alive[side], result.born[side], result.died[side]) || `no ${people ? figureNoun(people, nouns) : 'people'} recorded`}{behind && result.finished[side] > 0 && `, at turn ${result.finished[side]}`}</span>
        </li>)}
      </ul>
    </div>
  );
}
