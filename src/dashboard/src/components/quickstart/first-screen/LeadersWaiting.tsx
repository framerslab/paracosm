/**
 * The pair of leaders while the scenario is on its way: the two cards' size,
 * with a bar in place of each word, side by side from 1,100 px and one card
 * under the switch below it. The parts the cards themselves are drawn with
 * and the bars share, a mark and the table of scores, stand here too.
 *
 * Pure: LeaderPair draws the one its width asks for, and the Run tab's
 * placeholder both, of which the stylesheet shows one.
 *
 * @module paracosm/dashboard/quickstart/first-screen/LeadersWaiting
 */
import { useId } from 'react';
import { SectionMark } from './marks';
import { ScoreBar, ScoreRows, TRAIT_ORDER, scoreFigure, traitShown, type HexacoTrait } from './ScoreRows';
import { HEXACO_NOTE, LOADING_LEADER, MIDDLE_BAND, ORDERS_MARK, SCORES_MARK } from './words';
import styles from './LeaderPair.module.scss';

/** One of the pair, as its card shows it. */
export interface PairLeader {
  /** Its place in the run, from 1. */
  place: number;
  name: string;
  /** False for a leader the scenario does not write: the name is its place, and it has no title, scores or orders. */
  written: boolean;
  title: string;
  scores: Partial<Record<HexacoTrait, number>> | null;
  orders: string;
  ordersAuthored?: boolean;
  /** Whether the visitor changed it. */
  changed?: boolean;
}

/** A short capital mark over a block, led by the section triangle. */
export function Mark({ id, children }: { id?: string; children: string }) {
  return (
    <h3 id={id} className={styles.mark}>
      <SectionMark className={styles.triangle} />
      <span>{children}</span>
    </h3>
  );
}

/**
 * Both leaders' six scores in one table under 1,100 px: a row a score, a
 * column a leader. As a loading shape (`shape`), the same table with every
 * word drawn over, so it keeps the table's size.
 */
export function PairScoreTable({ pair, shape = false }: { pair: PairLeader[]; shape?: boolean }) {
  const markId = useId();
  const word = (text: string) => (shape ? <span className={styles.shape} data-shape>{text}</span> : text);
  return (
    <div className={styles.scores}>
      {shape ? <p className={styles.mark}>{word(SCORES_MARK)}</p> : <Mark id={markId}>{SCORES_MARK}</Mark>}
      <p className={styles.band} data-testid={shape ? undefined : 'middle-band'}>{word(MIDDLE_BAND)}</p>
      <table className={styles.table} aria-labelledby={shape ? undefined : markId}>
        <thead>
          <tr>
            <td className={styles.corner} />
            {pair.map((leader) => (
              <th key={leader.place} scope="col" className={styles.colHead}>
                {!shape && leader.written && <span className={styles.headPlace}>{leader.place}</span>}
                {!shape && leader.written && ' '}
                <span translate="no">{word(leader.name)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TRAIT_ORDER.map((trait) => (
            <tr key={trait} data-score={trait}>
              <th scope="row" className={styles.rowHead}>{word(traitShown(trait))}</th>
              {pair.map((leader) => {
                const score = leader.scores?.[trait];
                return (
                  <td key={leader.place} className={styles.cell}>
                    <span className={styles.cellInner}>
                      {score !== undefined && <span className={styles.cellFigure} data-testid="score-figure">{scoreFigure(score)}</span>}
                      {score === undefined && shape && <span className={styles.cellFigure}>{word('0.00')}</span>}
                      <ScoreBar score={score} short />
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The pair the loading shapes are drawn over: two leaders of no name yet. */
const SHAPE_PAIR: PairLeader[] = [1, 2].map((place) => ({
  place,
  name: LOADING_LEADER.name,
  written: false,
  title: LOADING_LEADER.title,
  scores: null,
  orders: '',
}));

/** The loading shape of one card: a mark, the lines of text and six empty tracks, at the card's size. */
function CardShape({ sideBySide }: { sideBySide: boolean }) {
  const shape = (words: string) => <span className={styles.shape} data-shape>{words}</span>;
  return (
    <div className={`${styles.card} ${sideBySide ? '' : styles.shown}`} data-leader-shape aria-hidden="true">
      <div className={styles.head}>
        {sideBySide && <span className={styles.place}>{shape('0')}</span>}
        {sideBySide && <p className={styles.name}>{shape(LOADING_LEADER.name)}</p>}
        <p className={styles.title}>{shape(LOADING_LEADER.title)}</p>
      </div>
      {sideBySide
        ? (
          <div className={styles.scores}>
            <p className={styles.mark}>{shape(SCORES_MARK)}</p>
            <p className={styles.band}>{shape(MIDDLE_BAND)}</p>
            <ScoreRows scores={null} label="" stackWide />
          </div>
        )
        : <PairScoreTable pair={SHAPE_PAIR} shape />}
      <div className={styles.orders}>
        <p className={styles.mark}>{shape(ORDERS_MARK)}</p>
        <p className={styles.ordersText}>{shape(LOADING_LEADER.orders)}</p>
        <p className={styles.note}>{shape(HEXACO_NOTE)}</p>
      </div>
    </div>
  );
}

/** The leaders' part of the screen as bars: two cards, or one under its switch. */
export function LeadersShape({ sideBySide }: { sideBySide: boolean }) {
  if (sideBySide) {
    return (
      <div className={styles.pair}>
        <CardShape sideBySide />
        <CardShape sideBySide />
      </div>
    );
  }
  return (
    <>
      <div className={styles.switch} aria-hidden="true">
        <span className={styles.key}><span className={styles.shape} data-shape>{LOADING_LEADER.name}</span></span>
        <span className={styles.key}><span className={styles.shape} data-shape>{LOADING_LEADER.name}</span></span>
      </div>
      <CardShape sideBySide={false} />
    </>
  );
}
