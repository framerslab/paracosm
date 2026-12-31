/**
 * Reports while its run is on its way: the first screen a finished run's
 * report opens on, drawn with the report's own layout classes, so each part
 * stands where its content lands. The row of the report's parts, its two keys,
 * the names of the judge's scores and the bar's key are there from the first
 * frame, and a quiet bar stands for each of the run's own words
 * (result/ResultPlaceholder.tsx).
 *
 * It asks nothing of the page it is drawn on, so the build can write it into
 * the page's HTML. Each box carries `data-placeholder-box` with the name of the
 * content box that takes its place.
 *
 * @module paracosm/dashboard/reports/ReportsPlaceholder
 */
import type { CSSProperties } from 'react';
import { ResultPlaceholder } from '../result/ResultPlaceholder';
import rowStyles from '../shared/OneRowScroller.module.scss';
import barStyles from '../sim/RunPlayBar.module.scss';
import styles from './ReportView.module.scss';
import own from './ReportsPlaceholder.module.scss';

/** A pair's report, part by part, as ReportView.tsx names them. */
const PARTS = ['Result', 'Who led', 'Turns', 'People', 'Tools', 'Sources', 'Details'] as const;
/** As many turns as the demo's run has: the bar's line starts and ends where theirs does. */
const TURNS_LIKE = 6;

export function ReportsPlaceholder() {
  return (
    <div className={`reports-layout ${styles.layout} ${own.root}`}>
      <div className={styles.words} data-placeholder-box="report-words">
        <div className={rowStyles.scroller}>
          {/* A phone's row is longer than its screen, and has a key at each end. */}
          <span className={`${rowStyles.arrow} ${own.arrow}`}>‹</span>
          <div className={`${rowStyles.row} ${styles.wordRow}`}>
            {PARTS.map((part, at) => <a key={part} aria-current={at === 0 ? 'location' : undefined}>{part}</a>)}
          </div>
          <span className={`${rowStyles.arrow} ${own.arrow}`}>›</span>
        </div>
      </div>
      <div className={`reports-content ${styles.scroll}`} data-placeholder-box="report">
        <div className={styles.summary}>
          <ResultPlaceholder className={styles.result} titleBox="report-title" keys={<>
            <span className={`${styles.edgeKey} ${own.key}`}>Share</span>
            <span className={`${styles.edgeKey} ${own.key}`}>Download <span className={own.arrowMark}>▾</span></span>
          </>} />
        </div>
      </div>
      <div className={barStyles.bar} data-report="">
        <div className={barStyles.controls}>
          <div className={barStyles.line} style={{ '--play-turn-count': TURNS_LIKE } as CSSProperties}>
            <div className={barStyles.track} />
          </div>
          <div className={barStyles.keys}>
            <span className={`${barStyles.key} ${barStyles.toggle}`}>
              <span aria-hidden="true">▶</span>
              {/* How long it plays comes with the run's turns, in room the key has kept for it. */}
              <span className={barStyles.restart}>Play the run<span className={own.seconds}>, 36 seconds</span></span>
            </span>
            <span className={barStyles.speed}><span className={`${barStyles.key} ${own.key}`}>1x</span></span>
          </div>
        </div>
      </div>
    </div>
  );
}
