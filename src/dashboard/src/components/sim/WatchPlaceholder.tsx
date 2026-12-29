import { Placeholder, PlaceholderLine } from '../shared/Loading';
import simStyles from './SimView.module.scss';
import barStyles from './RunPlayBar.module.scss';
import verdictStyles from './PairVerdict.module.scss';
import gridStyles from './WatchGridPanels.module.scss';
import resultStyles from '../result/RunResultView.module.scss';
import styles from './WatchPlaceholder.module.scss';

/**
 * Watch's placeholder: a pair run's page as a saved run opens on it, drawn
 * with the page's own layout classes so each block sits where its content
 * lands. The run bar, then the result: its headline and reason, the figure
 * with the scores beside it, and the two colonies side by side. Each box
 * carries `data-placeholder-box` with the name of the content box that
 * replaces it.
 */
export function WatchPlaceholder() {
  return (
    <div className={simStyles.root}>
      <div className={barStyles.bar} data-placeholder-box="run-bar">
        <div className={`${barStyles.controls} ${styles.barControls}`}>
          <PlaceholderLine width="9rem" />
          <PlaceholderLine />
        </div>
      </div>
      <div className={simStyles.scrollableBody} data-watch-body>
        <div className={verdictStyles.verdict}>
          <div className={resultStyles.root}><div className={`${resultStyles.result} ${verdictStyles.result}`} data-scored>
            <div className={resultStyles.head}>
              <div className={resultStyles.title} data-placeholder-box="verdict"><PlaceholderLine width="70%" /></div>
              <div className={`${resultStyles.why} ${styles.why}`}><div>
                <PlaceholderLine width="96%" />
                <PlaceholderLine width="64%" />
              </div></div>
            </div>
            <div className={resultStyles.chart}>
              <div className={styles.chart}><PlaceholderLine width="9rem" /><Placeholder fill /></div>
            </div>
            <div className={resultStyles.scores}>
              <div className={styles.scores}><PlaceholderLine width="14rem" /><Placeholder fill /></div>
            </div>
            <div className={resultStyles.colonies}>
              <div className={gridStyles.pair} data-layout="result">
                {[1, 2].map(place => (
                  <div key={place} className={gridStyles.column}>
                    <div className={gridStyles.panel} data-placeholder-box={`colony-${place}`}>
                      <div className={gridStyles.resultHead}><PlaceholderLine width="9rem" /></div>
                      <div className={styles.field}><Placeholder fill /></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div></div>
        </div>
      </div>
    </div>
  );
}
