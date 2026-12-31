/**
 * What stands round a saved run's page while the run is on its way: the
 * saved-run line under the header and the run's status line at the foot, each
 * in the box it keeps once the run is in (ReplayBanner.tsx, RunStatusBar.tsx).
 * The status line says nothing of the run: it is over, and it has not come.
 *
 * They ask nothing of the page they are drawn on, so the build can write them
 * into the page's HTML.
 *
 * @module paracosm/dashboard/layout/SavedRunFrame
 */
import { PlaceholderLine } from '../shared/Loading';
import { WordsWait } from '../shared/WordsWait';
import watchStyles from '../sim/SimView.module.scss';
import lineStyles from './ReplayBanner.module.scss';
import barStyles from './RunStatusBar.module.scss';
import styles from './SavedRunFrame.module.scss';

/** What a waiting line keeps room for: a name, a day and the line's last words, as long as they are. */
export const SAVED_RUN_LIKE = ': One Leader and Second Leader on Mars Genesis, saved Nov 18, 6:14 PM. No model is called.';
/** The same on a phone, whose one row names the run's scenario. */
export const SAVED_RUN_SHORT_LIKE = ' of Mars Genesis';

/** The saved-run line, as wide windows and as phones show it: the page's own width picks one. */
export function ReplayLinePlaceholder() {
  return (
    <div className={styles.line}>
      <div className={`${watchStyles.runHead} ${styles.wide}`}>
        <div className={watchStyles.savedRun}>
          <p>Watching a saved run<WordsWait like={SAVED_RUN_LIKE} /></p>
          <div className={lineStyles.actions}>
            <span className={watchStyles.runKey}>Leave the replay</span>
            <span className={`${lineStyles.bannerKey} ${styles.mark}`}>−</span>
            <span className={`${lineStyles.bannerKey} ${styles.mark}`}>×</span>
          </div>
        </div>
      </div>
      <div className={`${watchStyles.runHead} ${styles.phone}`} data-compact="">
        <div className={lineStyles.compactRow}>
          <span className={`${lineStyles.compactLine} ${styles.words}`}>Saved run<WordsWait like={SAVED_RUN_SHORT_LIKE} className={lineStyles.compactWaits} /></span>
          <div className={lineStyles.actions}>
            <span className={watchStyles.runKey}>Leave</span>
            <span className={`${lineStyles.bannerKey} ${styles.mark}`}>×</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The run's status line: its height, its rule and its padding, with the status and the run's progress as still blocks. */
export function RunStatusLinePlaceholder() {
  return (
    <div className={`shrink-0 ${barStyles.bar}`} data-placeholder-box="run-status">
      <PlaceholderLine width="9rem" />
      <PlaceholderLine width="12rem" />
    </div>
  );
}
