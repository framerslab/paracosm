import { Placeholder, PlaceholderLine } from '../shared/Loading';
import simStyles from './SimView.module.scss';
import barStyles from './RunPlayBar.module.scss';
import verdictStyles from './PairVerdict.module.scss';
import gridStyles from './WatchGridPanels.module.scss';
import styles from './WatchPlaceholder.module.scss';

/**
 * Watch's placeholder: a pair run's page as a saved run opens on it, drawn
 * with the page's own layout classes so each block sits where its content
 * lands. The run bar, then the two colony cards (each with its head and
 * its field) in their column and the verdict column beside them. Each box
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
      <div className={simStyles.scrollableBody}>
        <div className={`${verdictStyles.verdict} ${styles.still}`}>
          <div className={verdictStyles.outcomeBlock} data-placeholder-box="verdict">
            <div className={styles.outcome}><PlaceholderLine width="60%" /></div>
          </div>
          <div className={verdictStyles.split}>
            <PlaceholderLine width="30%" />
            <PlaceholderLine />
            <PlaceholderLine />
            <PlaceholderLine width="70%" />
          </div>
          <div className={verdictStyles.colonies}>
            <div className={gridStyles.pair} data-final="true">
              {[1, 2].map(place => (
                <div key={place} className={gridStyles.column}>
                  <div className={gridStyles.panel} data-placeholder-box={`colony-${place}`}>
                    <div className={gridStyles.panelHead}>
                      <span className={styles.headKey}><PlaceholderLine width="18rem" /></span>
                      <span className={styles.headQuiet}><PlaceholderLine width="12rem" /></span>
                    </div>
                    <div className={styles.field}><Placeholder fill /></div>
                  </div>
                  <div className={styles.key}><PlaceholderLine width="9rem" /></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
