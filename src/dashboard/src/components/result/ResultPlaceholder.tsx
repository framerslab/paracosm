/**
 * A run's result while the run is on its way: RunResultView's own layout, with
 * the words that every result has (the judge's four scores, what a ring and a
 * square are) and quiet bars in the place of those of this run. It ends a run
 * on Watch and opens its report, as the result does, so both tabs' placeholders
 * draw it.
 *
 * The bars are as long as the hosted demo's own run makes the words, so the
 * figure, the scores and the colonies stand where they will.
 *
 * It asks nothing of the page it is drawn on, so the build can write it into
 * the page's HTML.
 *
 * @module paracosm/dashboard/result/ResultPlaceholder
 */
import type { CSSProperties, ReactNode } from 'react';
import { Placeholder } from '../shared/Loading';
import { WordShape } from '../shared/WordShape';
import gridStyles from '../sim/WatchGridPanels.module.scss';
import { ResultKey } from '../viz/grid/TileKey';
import { CHART_SIZES } from './GapChart';
import chartStyles from './GapChart.module.scss';
import { SCORES_TITLE, SCORE_LABELS } from './JudgeScores';
import scoreStyles from './JudgeScores.module.scss';
import own from './ResultPlaceholder.module.scss';
import { SIDES } from './runResult';
import styles from './RunResultView.module.scss';
import { SideMark } from './SideMark';

/** Two leaders' names, as long as the demo's. */
export const NAMES_LIKE = ['One Leader', 'Second Leader'] as const;
const TITLE_LIKE = 'Second Leader wins with more than twice the food';
const WHY_LIKE = 'Both began with the same 30 colonists. At turn 2 a risky plan failed and cost the first colony 7 months of food. The second one took no risks and led from there. The judge’s reasons.';
/** Where the figure's rules stand and its two values, in shares of its height, and the turns under it. */
const RULES = ['12%', '56%', '100%'] as const;
const VALUES = ['68%', '20%'] as const;
const TURNS = [0, 1, 2, 3, 4, 5] as const;

export function ResultPlaceholder({ className, titleBox, keys }: {
  /** The class its page sets the result's height with. */
  className?: string;
  /** The name of the box its headline lands in, for a test. */
  titleBox?: string;
  /** The keys at the end of the headline's row, where the page has them. */
  keys?: ReactNode;
}) {
  return (
    <div className={styles.root}>
      <div className={[styles.result, className].filter(Boolean).join(' ')} data-scored="">
        <div className={styles.head}>
          <div className={styles.titleRow}>
            <div className={styles.title} data-placeholder-box={titleBox}><WordShape words={TITLE_LIKE} /></div>
            {keys && <div className={styles.titleKeys}>{keys}</div>}
          </div>
          <div className={styles.why}><p><WordShape words={WHY_LIKE} /></p></div>
        </div>

        <div className={styles.chart}>
          <div className={chartStyles.chart} style={{ '--chart-height': `${CHART_SIZES.full.height}px` } as CSSProperties}>
            <div className={chartStyles.title}><WordShape words="Months of food" /></div>
            <div className={chartStyles.heads}>
              {SIDES.map(side => <p key={side}>
                <span className={chartStyles.headName}><SideMark side={side} /><span><WordShape words={NAMES_LIKE[side]} /></span></span>
                <span className={chartStyles.headValue}><WordShape words="113 months" /></span>
              </p>)}
            </div>
            <div className={chartStyles.plot}>
              {RULES.map((top, at) => <span key={top} className={chartStyles.rule} style={{ top }} data-base={at === RULES.length - 1 || undefined} />)}
              <div className={chartStyles.drawing}>
                {SIDES.map(side => <span key={side} className={chartStyles.end} style={{ left: '100%', top: VALUES[side] }}>
                  <span className={chartStyles.endValue}><WordShape words="113 months" /></span>
                  <span className={chartStyles.endName}><WordShape words={NAMES_LIKE[side]} /></span>
                </span>)}
              </div>
            </div>
            <div className={chartStyles.ticks}>
              {TURNS.map(turn => <span key={turn} className={chartStyles.tick} style={{ left: `${turn / (TURNS.length - 1) * 100}%` }}>
                <span className={chartStyles.tickTurn}><WordShape words="1" /></span>
                <span className={chartStyles.tickTime}><WordShape words="2035" /></span>
              </span>)}
            </div>
          </div>
        </div>

        <div className={styles.scores}>
          <div className={scoreStyles.scores}>
            {/* A run no judge scored has no such part: its words come with the scores. */}
            <div className={scoreStyles.title}><WordShape words={SCORES_TITLE} /></div>
            <p className={scoreStyles.names}>
              {SIDES.map(side => <span key={side}><SideMark side={side} /><span><WordShape words={NAMES_LIKE[side]} /></span></span>)}
            </p>
            <dl className={scoreStyles.rows}>
              {SCORE_LABELS.map(label => <div key={label} className={scoreStyles.row}>
                <dt><WordShape words={label} /></dt>
                {SIDES.map(side => <dd key={side}><Placeholder className={own.bar} /></dd>)}
              </div>)}
            </dl>
          </div>
        </div>

        <div className={styles.colonies}>
          <div className={gridStyles.pair} data-layout="result" data-colonies="2">
            {SIDES.map(side => (
              <div key={side} className={gridStyles.column} data-place={side + 1}>
                <div className={gridStyles.panel} data-placeholder-box={`colony-${side + 1}`}>
                  <div className={gridStyles.resultHead}>
                    <SideMark side={side} />
                    <span className={gridStyles.resultName} data-type-role="leader-name"><WordShape words={NAMES_LIKE[side]} /></span>
                    <span className={gridStyles.resultPeople}>
                      <span className={gridStyles.resultPeopleWhole}><WordShape words="37 alive, 16 died, 23 born" /></span>
                      <span className={gridStyles.resultPeopleShort}><WordShape words="37 alive, 16 died" /></span>
                    </span>
                  </div>
                  <div className={own.field} />
                </div>
              </div>
            ))}
            <ResultKey className={`${gridStyles.legend} ${own.legend}`} gap />
          </div>
        </div>
      </div>
    </div>
  );
}
